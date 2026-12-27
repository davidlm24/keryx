// Marcar os tempos › Estilo: Karaokê (owner 2026-12-26, request 4): the lines of a
// slide that light by themselves. The list keeps one row per slide and the slide's
// own time is still its first line's; with "1 linha" each line inside it, and with
// "2 linhas" each pair by its first one, has a time of its own (`lines` in the
// draft, slideDraft.js; Song.line_starts). In Slides and in Estrofe none of this
// is there and the times stay kept, unseen. Where a line with no mark comes in is
// the screens' own rule: the draft goes through songContent (karaokeStage.js), as
// the song will when it is sent. What the page may do with a line and what it says.
// Pure, tested (slideLines.test.mjs); the page is SyncView.jsx. Console only.
import { snap, fmtTime, sameTime, STEP } from "./lyricSync.js";
import { lineTimes, againTimes, slideStarts, withStarts, repeatStarts, isBlank } from "./slideDraft.js";
import { songContent } from "./content.js";
import { marksPatch } from "./songMarks.js";
import { litAt } from "../karaoke.js";

const isMark = (v) => Number.isFinite(v);
const exact = (v) => Math.round(v * 1e6) / 1e6;

export const STYLES = [["slides", "Slides", { title: "Um slide de cada vez, como sempre." }], ["karaoke", "Karaokê", { title: "A letra sobe na tela e acende conforme a música." }]];
const AT_A_TIME_TIP = { title: "Quantas linhas acendem por vez." };
export const AT_A_TIME = [["1", "1 linha", AT_A_TIME_TIP], ["2", "2 linhas", AT_A_TIME_TIP], ["all", "Estrofe", AT_A_TIME_TIP]];

// How many lines light together when a line has a time of its own (0: none has).
export const lineStep = (karaoke) => (karaoke === "1" ? 1 : karaoke === "2" ? 2 : 0);
// The rows of a slide that have one: its first, then each line or pair.
export const lineStops = (slide, step) => slide.lines.flatMap((_, row) => (!row || (step && row % step === 0) ? [row] : []));
const sizeAt = (slide, row, step) => Math.min(step || slide.lines.length, slide.lines.length - row);

// ---------- As it goes on air ----------

// The page's draft as content.show would have it: songContent over the very song
// Salvar would write (marksPatch), so the preview, drawn from it, and the "≈", read
// from it, are what goes on air. `song`: the host's, with the page's own settings
// over it; `words`: what Salvar takes of the slides changed here (lyrics, split, parts).
export function draftContent(draft, song, words = {}) {
    const extra = { ...words, durations: draft.map((s) => s.seconds), repeat_starts: repeatStarts(draft) };
    return songContent({ ...song, ...marksPatch(song, lineTimes(draft), extra) });
}

// The step of the column (columnOf) lit at `t` (null: nothing leads) with slide
// `index` on, and the line it begins with inside that slide.
// -> { key, step, row: its first line | null }
export function litNow(column, index, t, intro = false) {
    const lit = litAt(column, index, t, intro);
    const step = column.steps[lit];
    const own = column.steps.filter((s) => s.slide === step.slide && s.pass === step.pass);
    return { key: `${column.led}:${lit}`, step, row: own.length > 1 ? step.a - own[0].a : null };
}

// Recording, the picture waits for the hand: it shows the last thing marked, and only
// a repetition goes on by itself (its lines are not marked again), up to the next one.
export function recordedAt(draft, slides, t) {
    const lines = lineTimes(draft);
    const again = againTimes(draft);
    let last = null, rep = null, first = 0;
    draft.forEach((s, k) => {
        const mine = lines.slice(first, (first += s.lines.length));
        for (const v of mine) if (isMark(v) && v <= t && !(v < last)) { last = v; rep = null; }
        again[k].forEach((v, i) => { if (isMark(v) && v <= t && !(v < last)) { last = v; rep = { k, i }; } });
    });
    if (!rep) return last;
    const next = slides?.[rep.k]?.again?.[rep.i + 1];
    return isMark(next) && next <= t ? next - 0.01 : t;
}

// ---------- The times ----------

const linesOf = (draft, k) => { const first = draft.slice(0, k).reduce((n, s) => n + s.lines.length, 0); return lineTimes(draft).slice(first, first + draft[k].lines.length); };

// Each slide's lines or pairs with their time, or where they come in by estimate
// (`at`: content.stage.karaoke.at). A slide that lights whole has no estimate. A mark
// the screens do not follow (past the Fim) is none here, or the page would say a time
// that is not the one on air: `kept`, for its ×.
// -> per slide [{ row, size, at, guess, kept }]
export function linesRead(draft, step, at = null) {
    const times = lineTimes(draft);
    let first = 0;
    return draft.map((s, k) => {
        const mine = times.slice(first, (first += s.lines.length));
        const reads = !isBlank(s) && at?.[k]?.length >= s.lines.length ? at[k] : null;
        return lineStops(s, step).map((row) => {
            const follows = isMark(mine[row]) && !(row && isMark(reads?.[row]) && !sameTime(mine[row], reads[row]));
            return { row, size: sizeAt(s, row, step), at: follows ? mine[row] : null, guess: !follows && isMark(reads?.[row]) ? reads[row] : null, kept: follows ? null : mine[row] };
        });
    });
}
// Every mark the Fim comes after (clampEnd): the slides', their repetitions' and, line
// by line or in pairs, theirs.
export const stopTimes = (draft, step) => [...linesRead(draft, step).flatMap((s) => s.map((r) => r.at)), ...againTimes(draft).flat()];

// The lines of the slides that have words, by linesRead: a pair's time is both its
// lines', so the total is always the song's. `guessed`: the ones on air by estimate.
export function countLines(draft, reads) {
    const all = draft.flatMap((s, k) => (isBlank(s) ? [] : reads[k]));
    const sum = (list) => list.reduce((n, r) => n + r.size, 0);
    return { total: sum(all), marked: sum(all.filter((r) => isMark(r.at))), guessed: sum(all.filter((r) => isMark(r.guess))) };
}

// Between what the line may come in: after the line or pair marked before it; before
// the next one, the slide's first repetition or the next slide. A time kept inside a
// pair holds nothing.
function room(draft, k, row, step) {
    const times = linesOf(draft, k);
    const stops = lineStops(draft[k], step);
    const line = stops.find((r) => r > row && isMark(times[r]));
    const again = line === undefined ? againTimes(draft)[k].findIndex(isMark) : -1;
    const slide = line === undefined && again < 0 ? draft.findIndex((s, i) => i > k && isMark(s.at)) : -1;
    return {
        lo: times[stops.findLast((r) => r < row && isMark(times[r])) ?? 0],
        hi: line !== undefined ? times[line] : again >= 0 ? againTimes(draft)[k][again] : slide >= 0 ? draft[slide].at : Infinity,
        line, again, slide,
    };
}

const shown = (v) => fmtTime(v).slice(0, -1);
// Why line `row` of slide `k` cannot come in at `t` ("" when it can).
export function lineWhy(draft, k, row, t, step) {
    if (!isMark(draft[k].at)) return `Marque a entrada do slide ${k + 1} antes.`;
    const { lo, hi, line, again, slide } = room(draft, k, row, step);
    if (t > lo && t < hi) return "";
    if (hi === Infinity) return `A ${row + 1}ª linha fica depois de ${shown(lo)}.`;
    const until = line !== undefined ? `a ${line + 1}ª` : again >= 0 ? `a ${again + 2}ª vez` : slide === draft.length - 1 && isBlank(draft[slide]) ? "onde a letra sai" : `a entrada do slide ${slide + 1}`;
    return `A ${row + 1}ª linha fica entre ${shown(lo)} e ${until} (${shown(hi)}).`;
}

// Line `row` at `t`; null: no time, for the whole pair. The times kept inside a pair
// that it would leave out of order go.
export function putLine(draft, k, row, t, step) {
    const s = draft[k];
    const mine = isMark(t) ? exact(t - s.at) : null;
    const lines = s.lines.map((d, x) => {
        if (!x) return d;
        if (x === row) return mine;
        if (mine === null) return x > row && x < row + step ? null : d;
        return isMark(d) && (x < row ? d >= mine : d <= mine) ? null : d;
    });
    return draft.map((x, i) => (i === k ? { ...s, lines } : x));
}

// − and + and the drag on the timeline: to a tenth, a tenth from what is around it.
export function dragLine(draft, k, row, t, step) {
    const { lo, hi } = room(draft, k, row, step);
    const at = snap(Math.max(lo + STEP, Math.min(hi - STEP, t)));
    return at > lo && at < hi ? putLine(draft, k, row, at, step) : draft;
}

// Recording: the line begins at `t`. What the recording passed goes, as when a slide
// is recorded (recordMark): the slide's later lines and repetitions, the next slides'
// marks. null: not after the line before it (lineWhy says so).
export function recordLine(draft, k, row, t, step) {
    const at = snap(t);
    if (!isMark(draft[k]?.at) || at <= room(draft, k, row, step).lo) return null;
    const starts = slideStarts(draft);
    let first = 0;
    draft.forEach((s, x) => { if (x > k && isMark(s.at) && s.at <= at) starts[first] = null; first += s.lines.length; });
    return putLine(withStarts(draft, starts), k, row, at, step)
        .map((s, x) => (x === k ? { ...s, again: s.again.map((d) => (isMark(d) && s.at + d <= at ? null : d)) } : s));
}

// ---------- The words ----------

export const lineWord = (at, guess = null) => (isMark(at) ? shown(at) : isMark(guess) ? `≈ ${shown(guess)}` : "—");
// The strip's count.
export const markedWords = (slides, total, lines = null) => (lines ? `${slides}/${total} slides · ${lines.marked}/${lines.total} linhas` : `${slides}/${total} slides marcados`);
// What leaves with the slides' marks when all of them go ("" when there is none): the
// times of the lines, as far as this style shows them, and of the repetitions.
export const innerNames = (draft, step) => [
    linesRead(draft, step).some((s) => s.some((r) => r.row && isMark(r.at))) && "das linhas",
    againTimes(draft).flat().some(isMark) && "das repetições",
].filter(Boolean).join(" e ");
// The one small sentence under Por vez ("" when there is nothing to say).
export function styleNote({ step, follow, guessed = 0 }) {
    if (!step) return "";
    if (follow === "off") return "Passando à mão, a seta vai ao próximo slide e a estrofe inteira acende.";
    if (follow === "time") return "Por tempo, as linhas são repartidas dentro de cada slide.";
    return !guessed ? "" : `${guessed === 1 ? "1 linha sem tempo entra" : `${guessed} linhas sem tempo entram`} por estimativa (≈). Marque com Espaço ou use Buscar marcas.`;
}
