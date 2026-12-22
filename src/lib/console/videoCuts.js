// The cuts of a video that carries the lyrics (owner 2026-12-16, mockup
// "Marcas sem IA", quadro D; D1 = C, D2 = B): where its picture changes at
// once, read by the installer's ffmpeg (electron/videoCuts.cjs) when the
// operator presses "Achar os cortes da letra" in Marcar os tempos. Pure rules
// of the page (tested in videoCuts.test.mjs):
//   - Espaço while recording, and a marker dragged, SNAP to the nearest cut
//     within half a second (`snapToCut`); Alt marks exactly;
//   - "Usar os cortes" turns the cuts into the slides' marks (`cutsPlan`):
//     as many cuts as slides, one each in order; more, the strongest ones,
//     in order, the doubtful in orange; fewer, the missing slides by
//     estimate, in orange;
//   - the band that offers it says what was found (`cutsBand`), and only a
//     count that does not match offers the band of the text (D1 = C).
// A cut is { t, score }: seconds in the FILE's time, as the marks.

export const SNAP = 0.5;

const fmt = (v) => Math.abs(v).toFixed(2).replace(".", ",");

// The nearest cut within `within` seconds of `t` -> { t, delta } (delta =
// where it went minus where it was pressed), or null.
export function snapToCut(t, cuts, within = SNAP) {
    if (!Number.isFinite(t) || !cuts?.length) return null;
    let best = null;
    for (const c of cuts) {
        const d = Math.abs(c.t - t);
        if (d <= within + 1e-9 && (!best || d < Math.abs(best.t - t))) best = c;
    }
    return best ? { t: best.t, delta: Math.round((best.t - t) * 100) / 100 } : null;
}

// The tip over the lane after a snap: "grudou no corte · −0,35 s".
export const snapWord = (delta) => `grudou no corte · ${delta < 0 ? "−" : "+"}${fmt(delta)} s`;

// Only the cuts between the Início and the Fim (when marked): before or
// after them nothing goes on air.
export function cutsInRange(cuts, { from = null, to = null } = {}) {
    return (cuts || []).filter((c) => (!Number.isFinite(from) || c.t >= from - 0.05) && (!Number.isFinite(to) || c.t <= to));
}

const median = (v) => {
    if (!v.length) return 0;
    const s = [...v].sort((a, b) => a - b);
    const m = Math.floor(s.length / 2);
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const round2 = (v) => Math.round(v * 100) / 100;

// Fewer cuts than slides: which slide each cut starts, so the slides left
// between share their gap evenly and every slide lasts as near as possible
// the video's usual slide (the median gap between its cuts) — a dynamic
// programme over (cut, slide). Slides before the first cut end at it, at that
// pace (squeezed after `left` if they must); slides after the last follow it
// the same way, before `right`.
function assignFew(times, count, left, right) {
    const K = times.length;
    const gaps = times.slice(1).map((t, i) => t - times[i]).filter((g) => g > 0);
    const E = gaps.length ? median(gaps) : Math.max(1, (right - left) / count);
    const sq = (d) => (d - E) * (d - E);
    const lead = (i) => (i === 0 ? 0 : i * sq(Math.min(E, (times[0] - left) / i)));
    const tail = (i) => {
        const m = count - 1 - i;
        return m <= 0 ? 0 : m * sq(Math.min(E, (right - times[K - 1]) / (m + 1)));
    };
    // f[j][i]: the least cost with cut j on slide i; from[j][i] the slide of cut j-1.
    const f = Array.from({ length: K }, () => new Array(count).fill(Infinity));
    const from = Array.from({ length: K }, () => new Array(count).fill(-1));
    for (let i = 0; i <= count - K; i++) f[0][i] = lead(i);
    for (let j = 1; j < K; j++) {
        const gap = times[j] - times[j - 1];
        for (let i = j; i <= count - K + j; i++) {
            for (let a = j - 1; a < i; a++) {
                if (!Number.isFinite(f[j - 1][a])) continue;
                const c = f[j - 1][a] + (i - a) * sq(gap / (i - a));
                if (c < f[j][i]) { f[j][i] = c; from[j][i] = a; }
            }
        }
    }
    let end = -1;
    let best = Infinity;
    for (let i = K - 1; i < count; i++) {
        const c = f[K - 1][i] + tail(i);
        if (c < best) { best = c; end = i; }
    }
    const at = new Array(K);
    for (let j = K - 1, i = end; j >= 0; i = from[j][i], j--) at[j] = i;
    const values = new Array(count).fill(null);
    const low = new Array(count).fill(true);
    at.forEach((i, j) => { values[i] = times[j]; low[i] = false; });
    // Between two cuts: evenly.
    for (let j = 1; j < K; j++) {
        const a = at[j - 1], b = at[j];
        for (let i = a + 1; i < b; i++) values[i] = times[j - 1] + ((times[j] - times[j - 1]) * (i - a)) / (b - a);
    }
    // Before the first and after the last: at the usual pace, inside the file.
    const d0 = at[0] > 0 ? Math.min(E, (times[0] - left) / at[0]) : E;
    for (let i = 0; i < at[0]; i++) values[i] = times[0] - (at[0] - i) * d0;
    const m = count - 1 - at[K - 1];
    const d1 = m > 0 ? Math.min(E, (right - times[K - 1]) / (m + 1)) : E;
    for (let i = at[K - 1] + 1; i < count; i++) values[i] = times[K - 1] + (i - at[K - 1]) * d1;
    return { values: values.map(round2), low };
}

// "Usar os cortes": the cuts -> one mark per slide (`count` of them).
//   equal: each slide on its cut, in order, none doubtful;
//   more:  the `count` strongest cuts, in order; doubtful (orange) the ones
//          not clearly stronger than the strongest left out (under twice it);
//   less:  the cuts on the slides that make the most even slides, the
//          missing slides by estimate, doubtful;
//   none:  no cut (or no slide): nothing to use.
// `left`/`right` bound the estimates (the Início or 0, the Fim or the length).
// -> { kind, values: number[count], low: boolean[count] }
export function cutsPlan(cuts, count, { left = 0, right = null } = {}) {
    const list = [...(cuts || [])].filter((c) => Number.isFinite(c.t)).sort((a, b) => a.t - b.t);
    if (!count || !list.length) return { kind: "none", values: [], low: [] };
    if (list.length === count) return { kind: "equal", values: list.map((c) => c.t), low: list.map(() => false) };
    if (list.length > count) {
        const strong = [...list].sort((a, b) => b.score - a.score || a.t - b.t);
        const kept = strong.slice(0, count).sort((a, b) => a.t - b.t);
        const out = strong[count].score;
        return { kind: "more", values: kept.map((c) => c.t), low: kept.map((c) => c.score < 2 * out) };
    }
    const lastT = list[list.length - 1].t;
    const end = Number.isFinite(right) && right > lastT ? right : lastT + 60;
    const start = Number.isFinite(left) && left < list[0].t ? left : 0;
    return { kind: "less", ...assignFew(list.map((c) => c.t), count, start, end) };
}

const times = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// The band after the cuts were read (quadro D): its look (`warn` when the
// count does not match), its words, the buttons it offers (`use`: the main
// action's label; `crop`: Marcar a faixa do texto…). `found`: the cuts Usar
// os cortes would use, the ones cutsInRange leaves (DEZ-124: it counted the
// whole file's, and promised what the plan did not do); `read`: all of them.
export function cutsBand(found, count, { cropped = false, read = found } = {}) {
    const where = cropped ? " na faixa do texto" : "";
    if (!found && read) {
        return {
            kind: "none", warn: true, use: "", crop: false,
            title: "Nenhum corte entre o Início e o Fim",
            text: `O vídeo tem ${cutsCount(read)}${where}, fora desse trecho. Confira o Início e o Fim, ou marque os slides com Espaço.`,
        };
    }
    if (!found) {
        return {
            kind: "none", warn: true, use: "", crop: true,
            title: `O vídeo não troca a imagem de repente${where}`,
            text: cropped ? "Nenhum corte nessa faixa. Mude a faixa para onde a letra aparece, ou marque os slides com Espaço." : "Talvez a letra entre devagar, ou o vídeo não traga a letra. Marque a faixa do texto para ler só ali, ou marque os slides com Espaço.",
        };
    }
    if (found === count) {
        return {
            kind: "equal", warn: false, use: "Usar os cortes", crop: false,
            title: `O vídeo troca a letra ${times(found, "vez", "vezes")}${where}, e a música tem ${times(count, "slide", "slides")}`,
            text: "Cada slide entra num corte, na ordem. As marcas vêm tracejadas para você conferir.",
        };
    }
    if (found > count) {
        return {
            kind: "more", warn: true, use: "Usar mesmo assim", crop: true,
            title: `O vídeo troca a imagem ${times(found, "vez", "vezes")}${where} para ${times(count, "slide", "slides")}`,
            text: `Pode ser o fundo se mexendo, ou o vídeo dividindo uma estrofe em duas. Usando, as ${times(count, "troca mais forte vira marca", "trocas mais fortes viram marcas")}, na ordem; as duvidosas ficam em laranja.`,
        };
    }
    const missing = count - found;
    return {
        kind: "less", warn: true, use: "Usar mesmo assim", crop: false,
        title: `O vídeo troca a imagem ${times(found, "vez", "vezes")}${where} para ${times(count, "slide", "slides")}`,
        text: `Talvez o vídeo junte dois slides da letra num só. Usando, ${missing === 1 ? "o 1 que falta entra" : `os ${missing} que faltam entram`} por estimativa, em laranja.`,
    };
}

// The header's count after a reading: "18 cortes".
export const cutsCount = (n) => times(n, "corte", "cortes");

// Why "Achar os cortes da letra" cannot run on this page ("" when it can).
export function cutsWhy({ video, youtube = false, mediaOnly = false, slides = 0, bridge = true, ffmpeg = true, failed = false }) {
    if (mediaOnly || !slides) return "Os cortes servem para marcar os slides de uma letra";
    if (!video) return "Só um vídeo tem os cortes da imagem";
    if (youtube) return "Um link do YouTube não dá para ler: baixe-o para a Mídia";
    if (!bridge) return "Os cortes são lidos pelo KERYX do computador";
    if (failed) return "Não foi possível reproduzir este arquivo";
    if (!ffmpeg) return "Este KERYX não trouxe o ffmpeg: os cortes não podem ser lidos aqui";
    return "";
}

// The band of the text (D1 = C), fractions of the frame: the lower third at
// first, never folded under CROP_MIN and never out of the picture.
export const CROP_START = { x: 0.1, y: 0.58, w: 0.8, h: 0.28 };
export const CROP_MIN = 0.06;
const clamp01 = (v) => Math.max(0, Math.min(1, v));

// The band dragged by dx, dy from where it was held: its body ("move") or a
// corner (nw | ne | sw | se), the opposite one staying.
export function cropDrag(from, part, dx, dy) {
    let { x, y, w, h } = from;
    if (part === "move") return { x: clamp01(Math.min(1 - w, x + dx)), y: clamp01(Math.min(1 - h, y + dy)), w, h };
    const right = x + w, bottom = y + h;
    if (part.includes("w")) { x = clamp01(Math.min(right - CROP_MIN, x + dx)); w = right - x; }
    if (part.includes("e")) w = Math.max(CROP_MIN, Math.min(1 - x, w + dx));
    if (part.includes("n")) { y = clamp01(Math.min(bottom - CROP_MIN, y + dy)); h = bottom - y; }
    if (part.includes("s")) h = Math.max(CROP_MIN, Math.min(1 - y, h + dy));
    return { x, y, w, h };
}

// The same from the keyboard: the arrows move it 1 % (Shift 5 %), Alt + the
// arrows change its width and height from the top left corner (DEZ-221). null = not
// one of its keys.
export function cropKey(e, value) {
    if (e.ctrlKey || e.metaKey) return null;
    const step = e.shiftKey ? 0.05 : 0.01;
    const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    return d ? cropDrag(value, e.altKey ? "se" : "move", d[0], d[1]) : null;
}

// Where it is, for a screen reader: "10 % da esquerda, 58 % do alto, …".
export const cropWords = ({ x, y, w, h }) => {
    const pct = (v) => `${Math.round(v * 100)} %`;
    return `${pct(x)} da esquerda, ${pct(y)} do alto, largura ${pct(w)}, altura ${pct(h)}`;
};
