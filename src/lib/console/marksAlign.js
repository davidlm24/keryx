// Marcar os tempos › the marks of another recording (owner 2026-12-16,
// mockup "Marcas sem IA", A1 = B, B1 = B, C1 = A): what the page and its
// dialog decide, pure. The harmony itself is audioAlign.js (in a worker);
// the page is SyncView.jsx, the dialog AlignDialog.jsx.
// `aligned` is the result while it waits on the page, dashed as the LRCLIB
// marks are: { from, url, door: "swap" | "other" | "cuts", dashed: [line],
// low: [line], match, held, stayed, before } — `dashed` the marks not used yet
// (a mark the operator touches leaves it, and orange with it), `low` the ones
// to check ("confira"), `before` the marks there were (Desfazer; the page's
// whole draft, slideDraft.js, which also carries these over its undo and a swap).
import { mediaIcon, mmss } from "./libraryRows.js";
import { getYouTubeId } from "../../utils/youtube.js";
import { MAX_SOUND_S } from "./waveform.js";
import { takesOf } from "./mediaTakes.js";

const isMark = (v) => Number.isFinite(v);
const fold = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

// A file KERYX can hear (decode): a file of the computer, never a YouTube
// link that was not downloaded, nor the live clock, nor one of an hour (by its
// length in the Mídia's `rows`; readSound measures the ones with none).
const longRow = (url, rows) => (rows || []).some((m) => (m.file_url === url ? m.duration : takesOf(m).find((t) => t.file_url === url)?.duration) > MAX_SOUND_S);
export const hearable = (url, rows = []) => Boolean(url) && !getYouTubeId(String(url)) && !longRow(url, rows);

// The name a file goes by on the page: its Mídia title, else its file name.
export function fileName(url, media = []) {
    const row = (media || []).find((m) => m.file_url === url);
    if (row?.title) return row.title;
    const tail = String(url || "").split(/[\\/]/).pop().split("?")[0];
    try { return decodeURIComponent(tail) || "o arquivo"; } catch { return tail || "o arquivo"; }
}

// A row of the Mídia as the dialog lists it, with why it cannot be the
// reference (`off`): the song's own file, a YouTube link, a file that is
// not here, one too long to be heard whole.
// -> { id, row, title, sub, icon, off, like }
const refRow = (m, current, like) => {
    const off = m.file_url && m.file_url === current ? "é o arquivo desta música"
        : getYouTubeId(String(m.file_url || "")) ? "link do YouTube · baixe para a Mídia"
        : m.missing ? "o arquivo não está neste computador"
        : m.syncing ? "o arquivo ainda está chegando"
        : !m.file_url ? "sem arquivo"
        : m.duration > MAX_SOUND_S ? "longo demais para comparar" : "";
    const sub = [m.duration > 0 ? mmss(m.duration) : "", m.category || ""].filter(Boolean).join(" · ");
    return { id: m.id, row: m, title: m.title || "Sem título", sub, icon: mediaIcon(m), off, like: Boolean(like) && fold(m.title).includes(like) };
};
const isRef = (m) => m.type === "video" || m.type === "audio";

// The dialog's list: the Mídia's videos and audios (tab "all" | "video" |
// "audio", searched without accents). The ones that can come first, and
// among them the file the marks were made against (`was`), then the ones
// named like the song (`prefer`: its title). At most `limit`: what is
// chosen is never looked for here (refRowOf).
export function refRows(media, { current = "", tab = "all", query = "", prefer = "", was = "", limit = 60 } = {}) {
    const want = fold(query);
    const like = fold(prefer);
    const first = (r) => (was && r.row.file_url === was ? 2 : r.like ? 1 : 0);
    return (media || []).filter((m) => isRef(m) && (tab === "all" || m.type === tab) && (!want || fold(m.title).includes(want)))
        .map((m) => refRow(m, current, like))
        .sort((a, b) => (Boolean(a.off) - Boolean(b.off)) || (first(b) - first(a))).slice(0, limit);
}

// The recording chosen, by its id in the whole Mídia (DEZ-120: it was looked
// for in a list of 60, so an older one clicked in the list was "none").
// null = none, or one that cannot be the reference.
export function refRowOf(media, id, { current = "" } = {}) {
    const m = id ? (media || []).find((x) => x.id === id && isRef(x)) : null;
    const row = m && refRow(m, current, "");
    return row && !row.off ? row : null;
}

// The one chosen when the dialog opens: the file the marks were made
// against, else the first of the list that can be used.
export const firstRef = (media, opts = {}) => refRows(media, opts).find((r) => !r.off) || null;

// The file the marks belong to (DEZ-121: it was always the file just left,
// so after a wrong playback the marks were adjusted from that one).
// `owner` = { url, kept }: their file, and the marks as they were when the
// one on the page now came in. While any of those is still there they are
// `url`'s; all made anew, or moved together, they are this file's.
export function marksOwner(owner, { media, starts }) {
    if (owner.url === media) return media;
    const kept = new Set((owner.kept || []).filter(isMark));
    const here = (starts || []).filter(isMark);
    return here.length && !here.some((v) => kept.has(v)) ? media : owner.url;
}

// Whose the marks are when the page opens: the file on it, unless the song
// linked has another recording of its own (`was`): they were made there.
export const firstOwner = ({ media, was = "", starts }) => (was && was !== media ? { url: was, kept: starts.slice() } : { url: media, kept: [] });

// Whose they are after "Usar as marcas": this file's; but a pair that does
// not match moved none (`held`): the page's own (`stayed`) are still whose
// they were, the ones brought in are the other recording's.
export function usedOwner(aligned, { owner, media, starts }) {
    if (!aligned?.held) return { url: media, kept: [] };
    return aligned.stayed ? owner : { url: aligned.url, kept: starts.filter((_, i) => aligned.dashed.includes(i)) };
}

// The marks Desfazer goes back to: never the ones of a result still waiting.
export const marksBefore = (starts, aligned) => (aligned ? aligned.before : starts);

// Another file comes in ("" = the media goes): the marks that stay, whose
// they are, and the file to offer the adjustment from ("" = none).
// `placing`: LRCLIB marks still to be placed on the file (`sug`), which are
// of no file of the Mídia; `rows`: the Mídia's, a file too long is never
// offered (hearable). A result waiting (`aligned`) was made for the file that
// goes, so it goes too: the marks before it come back.
// -> { starts, aligned: null, owner, offer }
export function swapMarks({ owner, starts, aligned = null, from, to, placing = false, rows = [] }) {
    const back = marksBefore(starts, aligned);
    if (placing) return { starts: back, aligned: null, owner: { url: to, kept: [] }, offer: "" };
    const url = marksOwner(owner, { media: from, starts: back });
    const offer = back.some(isMark) && url !== to && hearable(url, rows) && hearable(to, rows) ? url : "";
    return { starts: back, aligned: null, owner: { url, kept: back.slice() }, offer };
}

// The marks that differ between two lists (indexes).
export function changedMarks(a, b) {
    const out = [];
    const n = Math.max(a?.length || 0, b?.length || 0);
    for (let i = 0; i < n; i++) {
        const x = a?.[i] ?? null;
        const y = b?.[i] ?? null;
        if (x !== y && !(isMark(x) && isMark(y) && Math.abs(x - y) < 1e-6)) out.push(i);
    }
    return out;
}

// Whether the page is still the one an adjustment was started for ({ starts,
// lineRows, repeats, media }, lineRows what the lines are, draftShape, repeats the
// repetitions' times, repeatStarts; DEZ-122): its result is one time per line of then, so
// with a part inserted, a mark or a repetition undone or another file it is not put there.
export const sameRun = (run, now) => run.media === now.media && run.lineRows === now.lineRows && !changedMarks(run.starts, now.starts).length
    && JSON.stringify(run.repeats) === JSON.stringify(now.repeats);

// A mark the operator touched leaves the dashed (and the orange); with none
// dashed any more the result is ordinary marks (null). The repetitions of a
// slide (`reps`, [its first line, i]; owner 2026-12-26) wait on their own: a slide
// touched leaves them dashed, one touched (`reps` here) or gone leaves.
const sameRep = (a, b) => a[0] === b[0] && a[1] === b[1];
export const hasRep = (list, line, i) => (list || []).some((r) => sameRep(r, [line, i]));
export function touchAligned(aligned, lines, touched = []) {
    if (!aligned || !(lines?.length || touched.length)) return aligned;
    const out = new Set(lines);
    const dashed = aligned.dashed.filter((i) => !out.has(i));
    const stay = (list) => (list || []).filter((r) => !touched.some((x) => sameRep(x, r)));
    const reps = stay(aligned.reps);
    if (!dashed.length && !reps.length) return null;
    return { ...aligned, dashed, low: aligned.low.filter((i) => !out.has(i)), ...(aligned.reps ? { reps, repsLow: stay(aligned.repsLow) } : {}) };
}

// The waiting result after a part with no lyrics went in at line `at`:
// the lines from there on move one down (`before` is a draft: insertSlide,
// slideDraft.js).
export function shiftAligned(aligned, at, by = 1) {
    if (!aligned) return aligned;
    const move = (i) => (i >= at ? i + by : i);
    const reps = (list) => list.map(([line, i]) => [move(line), i]);
    return { ...aligned, dashed: aligned.dashed.map(move), low: aligned.low.map(move), ...(aligned.reps ? { reps: reps(aligned.reps), repsLow: reps(aligned.repsLow) } : {}) };
}

// The result of audioAlign's mapMarks as it waits on the page (`url`: the
// recording the marks came from; `stayed`: they are the ones the page had,
// `now`). When the two files do not match (C1 = A) every mark is orange.
// `keys`: innerKeys (slideDraft.js), which of `res.inner` are repetitions.
export function alignedFrom(res, { from, url = "", door, before, now = before, keys = null }) {
    const dashed = (res.starts || []).flatMap((v, i) => (isMark(v) ? [i] : []));
    const low = res.match ? dashed.filter((i) => res.low[i]) : dashed.slice();
    const reps = (keys || []).flatMap((key, x) => (key && isMark(res.inner?.[x]) ? [{ key, low: !res.match || res.innerLow?.[x] }] : []));
    return { from, url, door, dashed, low, ...(reps.length ? { reps: reps.map((r) => r.key), repsLow: reps.filter((r) => r.low).map((r) => r.key) } : {}), match: Boolean(res.match), held: Boolean(res.held), stayed: !changedMarks(res.starts, now).length, before: (before || []).slice() };
}

// Why the page cannot save yet ("" when it can): the marks brought in are
// still waiting (LRCLIB's `sug`, a result's `aligned`), an adjustment runs,
// or the host says no (`blocked`). One rule for every Salvar of the page: the
// bar's, Ctrl+S and "Tudo marcado" (DEZ-126: that one saved the
// orange marks nobody had checked).
export function saveWhy({ sug = null, aligned = null, align = null, blocked = "" } = {}) {
    if (sug) return "Marque o 1º slide com Espaço, ou Pular";
    if (aligned) return "Use ou desfaça as marcas tracejadas";
    if (align?.phase === "run") return "Espere o ajuste das marcas terminar";
    return blocked || "";
}

// "Conferir a próxima": the next orange mark still dashed after `t` (from
// the first again after the last), and where to play from: 3 s before it.
// `repAt(line, i)`: when a slide's repetition comes. -> { i, rep?, at } | null
export function nextToCheck(starts, aligned, t = 0, repAt = () => null) {
    if (!aligned) return null;
    const low = new Set(aligned.low);
    const list = [...aligned.dashed.filter((i) => low.has(i)).map((i) => ({ i, v: starts[i] })), ...(aligned.repsLow || []).map(([i, rep]) => ({ i, rep, v: repAt(i, rep) }))]
        .filter((x) => isMark(x.v)).sort((a, b) => a.v - b.v);
    if (!list.length) return null;
    const { v, ...next } = list.find((x) => x.v > t + 3.05) ?? list[0];
    return { ...next, at: Math.max(0, Math.round((v - 3) * 100) / 100) };
}

const q = (s) => `“${s}”`;
// The band over the stage for a result waiting (A1 = B, C1 = A).
// -> { tone: "ask" | "warn", title, text }
export function alignBand(aligned, { play = "" } = {}) {
    if (!aligned) return null;
    // The slides are what is counted; their repetitions only when they alone wait.
    const n = aligned.dashed.length || aligned.reps?.length || 0;
    const check = aligned.low.length + (aligned.repsLow?.length || 0);
    if (!aligned.match) {
        return { tone: "warn", title: "As duas gravações não batem",
            text: `Quase nada se parece entre ${q(aligned.from)}${play ? ` e ${q(play)}` : " e o playback"}: a ordem das partes pode ser outra, ou a gravação é de outra música. Confira tudo, ou desfaça.` };
    }
    // "Usar os cortes" (quadro D, videoCuts.js) waits the same way.
    const cuts = aligned.door === "cuts";
    const what = cuts ? `${n} ${n === 1 ? "marca" : "marcas"} dos cortes do vídeo` : aligned.door === "swap" ? `${n} ${n === 1 ? "marca ajustada" : "marcas ajustadas"}` : `${n} ${n === 1 ? "marca trazida" : "marcas trazidas"} de ${q(aligned.from)}`;
    return { tone: "ask", title: check ? `${what} · ${check} para conferir` : what,
        text: check ? (cuts ? "Tracejadas até você usar. As laranja são trocas duvidosas ou estimadas: toque um pouco antes e confira." : "Tracejadas até você usar. As laranja ficaram onde as gravações menos se parecem: toque um pouco antes e confira.") : "Tracejadas até você usar. Toque e confira." };
}

// The line under the timeline while a result waits: what the dashed and the
// orange marks are. Two files that do not match either left the marks where
// they were (`held`) or carried them to what they do share (DEZ-123: it said
// they had stayed when they had moved). Marks brought in with the recording
// (LRCLIB's) and held are in its times, not where the page's were.
export function alignLine(aligned) {
    if (!aligned) return "";
    const check = aligned.low.length || aligned.repsLow?.length ? " Laranja: confira." : "";
    if (aligned.door === "cuts") return `Tracejadas: as marcas dos cortes do vídeo.${check}`;
    if (aligned.match) return `Tracejadas: as marcas de ${q(aligned.from)} já levadas a este arquivo.${check}`;
    if (aligned.held && !aligned.stayed) return "Laranja: as duas gravações não batem; as marcas trazidas estão nos tempos da outra gravação. Confira cada uma, ou Desfazer volta às de antes.";
    return aligned.held ? "Laranja: as duas gravações não batem, as marcas ficaram onde estavam. Confira cada uma."
        : "Laranja: as duas gravações não batem; as marcas foram levadas ao trecho que mais se parece. Confira cada uma, ou Desfazer volta às de antes.";
}

// The band while it is offered after a swap, and while it runs (`pct` apart:
// the title is said once, the percentage is only seen, DEZ-224).
export const offerWords = (count, from) => ({
    title: `${count === 1 ? "A marca é" : `As ${count} marcas são`} de ${q(from)}`,
    text: "Ajuste ao novo arquivo: o KERYX ouve os dois e leva cada marca ao mesmo ponto da música.",
});
export const runWords = (progress, from, play, door = "swap") => ({
    title: `Ajustando as marcas ${door === "swap" ? "ao novo arquivo" : "a este arquivo"}…`,
    pct: Math.round((progress || 0) * 100),
    text: `Comparando a harmonia de ${q(from)}${play ? ` e ${q(play)}` : ""}.`,
});

// Why "De outra gravação da Mídia…" cannot run on this page (or "").
export function otherWhy({ media, slides, rows = [] }) {
    if (!slides) return "Escreva a letra no editor primeiro";
    if (!media) return "Escolha o vídeo ou playback primeiro";
    if (!hearable(media)) return "O KERYX não ouve um link do YouTube: baixe-o para a Mídia";
    if (!hearable(media, rows)) return "Este arquivo é longo demais para comparar";
    return "";
}
