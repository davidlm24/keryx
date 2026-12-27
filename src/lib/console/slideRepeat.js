// Marcar os tempos › Repete (owner 2026-12-26, request 5): the slide in gold is
// sung N times in a row. No new slide: it keeps its number and its mark, the
// lyrics say "//5x" under it (slideCount.js) and each time after the 1st has a
// time of its own (`again` in the draft, slideDraft.js; Song.repeat_starts), which
// the Palco counts while a file leads (repeatTimes.js: the one rule for the ones
// with no mark, "≈" here). What the page may do with them and what it says.
// Pure, tested (slideRepeat.test.mjs); the page is SyncView.jsx. Console only.
import { snap, distribute, fmtTime, sameTime, setMark, shiftMarks, STEP } from "./lyricSync.js";
import { repeatTimes } from "./repeatTimes.js";
import { againTimes, lineTimes, slideStarts, withStarts, spreadStarts, isBlank } from "./slideDraft.js";
import { timesSung, withCount, sized } from "./slideCount.js";
import { editWhy } from "./slideText.js";

const isMark = (v) => Number.isFinite(v);
const exact = (v) => Math.round(v * 1e6) / 1e6;
const secs = (v) => fmtTime(v).slice(0, -3);

export const MOST_TIMES = 99;

// ---------- How many times ----------

// Slide `k` sung `n` times (1: once): an action as slideText.js's, {} when it
// already is. Fewer: the last ones lose their times; more come with none.
export function setTimes(draft, k, n) {
    const s = draft[k];
    if (!s || typeof s.body !== "string" || (Math.max(1, timesSung(s)) === n && s.again.length === n - 1)) return {};
    const slide = sized({ ...s, body: withCount(s.body, n) });
    return { draft: draft.map((x, i) => (i === k ? slide : x)), at: k, was: 1, now: 1, turned: 0 };
}

// ---------- The times ----------

// What the screens will count, by slide: the marks and an estimate for the
// others, or null (none marked, or it does not repeat). `stop`: the song's Fim.
export function againRead(draft, { stop } = {}) {
    const times = againTimes(draft);
    return draft.map((s, k) => {
        if (!isMark(s.at) || !times[k].some(isMark)) return null;
        const end = draft.slice(k + 1).find((x) => isMark(x.at) && x.at > s.at)?.at;
        return repeatTimes({ of: s.at, again: times[k], count: times[k].length + 1, end, stop });
    });
}

// Between what repetition `i` of slide `k` may come in: after the last time marked
// before it, before the next one or the next slide (`later`, `next`: which one that is).
// In Karaokê (`step`, lineStep) the lines marked are the first pass: after the last of
// them too (`row`), the ones this repetition is over now included.
function room(draft, k, i, step = 0) {
    const times = againTimes(draft)[k];
    const later = times.findIndex((v, x) => x > i && isMark(v));
    const next = later >= 0 ? -1 : draft.findIndex((s, x) => x > k && isMark(s.at));
    const before = times.slice(0, i).findLast(isMark);
    let row = 0;
    let lo = before ?? draft[k].at;
    if (step && before === undefined) {
        const first = draft.slice(0, k).reduce((n, s) => n + s.lines.length, 0);
        const lines = lineTimes(withAgain(draft, k, draft[k].again.map((d, x) => (x === i ? null : d)))).slice(first, first + draft[k].lines.length);
        row = Math.max(0, lines.findLastIndex((v, r) => isMark(v) && r % step === 0));
        lo = lines[row];
    }
    return { lo, hi: later >= 0 ? times[later] : next >= 0 ? draft[next].at : Infinity, later, next, row };
}

// Why repetition `i` of slide `k` cannot come in at `t` ("" when it can).
export function againWhy(draft, k, i, t, step = 0) {
    if (!isMark(draft[k].at)) return `Marque a entrada do slide ${k + 1} antes.`;
    const { lo, hi, later, next, row } = room(draft, k, i, step);
    if (t > lo && t < hi) return "";
    const from = row ? `a ${row + 1}ª linha (${fmtTime(lo).slice(0, -1)})` : secs(lo);
    if (hi === Infinity) return `A ${i + 2}ª vez fica depois d${row ? from : `e ${from}`}.`;
    const last = next === draft.length - 1 && isBlank(draft[next]);
    return `A ${i + 2}ª vez fica entre ${from} e ${later >= 0 ? `a ${later + 2}ª` : last ? "onde a letra sai" : `a entrada do slide ${next + 1}`} (${secs(hi)}).`;
}

const withAgain = (draft, k, again) => draft.map((s, x) => (x === k ? { ...s, again } : s));
// Repetition `i` at `t` (null: no time). The ones it would leave out of order,
// kept out of sight until then, go.
export function putAgain(draft, k, i, t) {
    const { at, again } = draft[k];
    const mine = isMark(t) ? exact(t - at) : null;
    return withAgain(draft, k, again.map((d, x) => (x === i ? mine : mine !== null && isMark(d) && (x < i ? d >= mine : d <= mine) ? null : d)));
}

// Dragged on the timeline: to a tenth, a tenth from the ones around it, as a mark.
export function dragAgain(draft, k, i, t, step = 0) {
    const { lo, hi } = room(draft, k, i, step);
    const at = snap(Math.max(lo + STEP, Math.min(hi - STEP, t)));
    return at > lo && at < hi ? putAgain(draft, k, i, at) : draft;
}

// ---------- The slides moved ----------

// Each slide with a mark: its line, its number, its time and its last marked
// repetition's (its own time when it has none), `rep` which one that is.
const spansOf = (draft) => {
    const times = againTimes(draft);
    let line = 0;
    return draft.flatMap((s, k) => { const i = line; line += s.lines.length; const rep = times[k].findLastIndex(isMark); return isMark(s.at) ? [{ i, k, at: s.at, end: times[k][rep] ?? s.at, rep }] : []; });
};
const repeated = (spans) => spans.some((x) => x.end > x.at);
const cent = (v) => Math.round(v * 100) / 100;

// The slides' times with the one on line `i` at `t` (setMark), its repetitions
// going along: no marked repetition is lost to a move, neither its own passing the
// next slide nor the ones of the slide before. With no room it stays.
export function placeSlide(draft, i, t) {
    const starts = slideStarts(draft);
    const spans = spansOf(draft);
    if (!isMark(t) || !repeated(spans)) return setMark(starts, i, t);
    const own = spans.find((x) => x.i === i);
    const length = own ? own.end - own.at : 0;
    const lo = spans.findLast((x) => x.i < i)?.end ?? -Infinity;
    const hi = spans.find((x) => x.i > i)?.at ?? Infinity;
    const v = snap(Math.max(0, lo + STEP, Math.min(hi - STEP - length, t)));
    // A tenth away may be less than there is: never pushed the other way.
    const back = own && Math.sign(v - own.at) !== Math.sign(t - own.at);
    if (!back && v > lo && v + length < hi) starts[i] = v;
    return starts;
}

// Why the slide on line `i` does not come in at `t`, the time typed or playing now
// ("" when it does, to the tenth): what stops it above.
export function placeWhy(draft, i, t) {
    const v = placeSlide(draft, i, t)[i];
    if (!isMark(t) || sameTime(v, snap(t))) return "";
    const spans = spansOf(draft);
    const before = spans.findLast((x) => x.i < i);
    const next = spans.find((x) => x.i > i);
    const own = spans.find((x) => x.i === i);
    let line = 0;
    const slide = `slide ${draft.findIndex((s) => { line += s.lines.length; return line > i; }) + 1}`;
    const nth = (x) => (x?.rep >= 0 ? `${x.rep + 2}ª vez` : "");
    if (before && (isMark(v) ? t < v : t <= before.end)) return `O ${slide} fica depois da ${nth(before) || "entrada"} do slide ${before.k + 1} (${secs(before.end)}).`;
    if (!next) return "";
    const last = next.k === draft.length - 1 && isBlank(draft[next.k]);
    return `${nth(own) ? `A ${nth(own)} do ${slide}` : `O ${slide}`} fica antes ${last ? "de onde a letra sai" : `da entrada do slide ${next.k + 1}`} (${secs(next.at)}).`;
}

// Several of them moved together (shiftMarks), as far as that goes.
export function moveSlides(draft, lines, delta) {
    const starts = slideStarts(draft);
    const spans = spansOf(draft);
    if (!repeated(spans)) return shiftMarks(starts, lines, delta);
    const set = new Set(lines);
    let far = Math.abs(delta);
    spans.forEach((x, k) => {
        if (!set.has(x.i)) return;
        const next = delta > 0 ? spans[k + 1] : spans[k - 1];
        if (!next && delta < 0) far = Math.min(far, x.at);
        if (next && !set.has(next.i)) far = Math.min(far, (delta > 0 ? next.at - x.end : x.at - next.end) - STEP);
    });
    // By whole tenths, not each one to its own tenth: the distances stay.
    const by = Math.floor(far / STEP + 1e-6) * STEP * Math.sign(delta);
    return far > 0 ? starts.map((v, i) => (set.has(i) && isMark(v) ? cent(v + by) : v)) : starts;
}

// Recording: repetition `i` begins at `t`. What the recording passed goes, as when
// a slide is recorded (recordMark): its own later ones and the next slides' marks.
// null: not after what was marked before it, which stays (againWhy says so).
export function recordAgain(draft, k, i, t, step = 0) {
    const at = snap(t);
    if (!isMark(draft[k]?.at) || at <= room(draft, k, i, step).lo) return null;
    const passed = draft.map((s, x) => (x > k && isMark(s.at) && s.at <= at ? null : s.at));
    const starts = draft.flatMap((s, x) => s.lines.map((_, row) => (row ? null : passed[x])));
    return putAgain(withStarts(draft, starts), k, i, at);
}

// Distribuir: `total` seconds shared by the first `count` slides, from `from` to
// `until`, one share per time each is sung. `after`: where the lyrics leave, which stays.
export function shareOut(draft, count, until, { from = 0, after = null, repeats = true } = {}) {
    const times = (s) => (repeats ? s.again.length : 0);
    const all = distribute(draft.slice(0, count).reduce((n, s) => n + 1 + times(s), 0), until, from);
    let i = 0;
    const share = draft.map((s, k) => (k < count ? all.slice(i, (i += 1 + times(s))) : []));
    const starts = draft.flatMap((s, k) => s.lines.map((_, row) => (row ? null : k < count ? share[k][0] : after)));
    return spreadStarts(draft, starts).map((s, k) => (share[k].length > 1 ? { ...s, again: share[k].slice(1).map((v) => (isMark(v) ? exact(v - s.at) : null)) } : s));
}

// Where Desfazer puts the gold back: the first slide whose time changed, or the
// repetition or, in Karaokê (`step`, lineStep), the line or pair inside it that did.
// A line before a repetition: recorded past one, it took that one's time out. A time
// kept inside a pair is unseen: the pair it is in, when nothing else changed.
// -> { k, again: i | null, row? } | null
export function firstChange(before, now, step = 0) {
    const at = (s, d) => (isMark(s?.at) && isMark(d) ? exact(s.at + d) : null);
    for (let k = 0; k < Math.max(before.length, now.length); k++) {
        if ((before[k]?.at ?? null) !== (now[k]?.at ?? null)) return { k, again: null };
        const rows = step ? (now[k]?.lines || []).flatMap((d, i) => (i > 0 && at(before[k], before[k]?.lines[i]) !== at(now[k], d) ? [i] : [])) : [];
        const row = rows.find((i) => i % step === 0);
        if (row) return { k, again: null, row };
        const again = (before[k]?.again || []).findIndex((d, i) => at(before[k], d) !== at(now[k], now[k]?.again[i]));
        if (again >= 0) return { k, again };
        if (rows.length) return { k, again: null, ...(rows[0] > step ? { row: rows[0] - (rows[0] % step) } : {}) };
    }
    return null;
}

// ---------- The words ----------

export const COUNTS = [1, 2, 3, 4, 5, 6];
export const timesWord = (n) => (n > 1 ? `${n}x` : "Uma vez só");
export const barWord = (n) => (n > 1 ? `Repete ${n}x ▾` : "Repete ▾");
export const REPEAT_TIP = "Quantas vezes seguidas este slide é cantado. Não cria slide novo.";
export const repeatsWords = (k, n, counts) => (n > 1 ? `Slide ${k + 1} repete ${n}x.${counts ? " Grave ou marque o tempo de cada vez." : ""}` : `Slide ${k + 1}: uma vez só.`);
// Desfazer over a count: how many times the slide is sung again ("" when no count changed).
export function countBack(now, back) {
    const k = now.length === back.length && now.every((s, i) => s.text === back[i].text) ? now.findIndex((s, i) => s.again.length !== back[i].again.length) : -1;
    return k < 0 ? "" : repeatsWords(k, back[k].again.length + 1);
}
// "2ª", "≈ 2:35", "—".
export const ordinal = (i) => `${i + 2}ª`;
export const chipWord = (at, guess = null) => (isMark(at) ? secs(at) : isMark(guess) ? `≈ ${secs(guess)}` : "—");
// The one line under the chips ("" when some have a time): why nothing counts. `lines`:
// in Karaokê the slide has more than one to light, and then none lights by itself.
export const repeatNote = ({ live = false, counts = true, marked = false, lines = false, n = 0 }) => (live ? "As repetições contam só com um vídeo ou áudio e Avanço: Pelas marcas."
    : !counts ? "As repetições só contam com Avanço: Pelas marcas." : marked ? "" : `Sem tempo nas repetições: no ar ${lines ? "a estrofe acende inteira e " : ""}fica ${n}x parado.`);
// Why Repete is off ("" when it is not): the bar's own reasons first (editWhy).
export const repeatWhy = ({ after = false, blank = false, run = false, open = false, ...page } = {}) => (after ? "Escolha um slide da letra"
    : editWhy(page) || (run ? "Espere o ajuste das marcas terminar"
    : open ? "Termine de editar o slide aberto antes"
    : blank ? "Um slide sem letra não se repete" : ""));
