// Marcar os tempos over one draft (owner 2026-12-26): the page keeps the
// song's slides as a list of
//   { text, label, at, lines, again, seconds, part?, head?, body?, kept? }
// `at` is when the slide comes in (seconds of the file, null = no mark);
// `lines` one entry per row of its text and `again` one per repetition from
// the 2nd time on, both as distances from `at` (null = no time), so moving a
// slide carries them; `seconds` its own time in Por tempo; `part` a part with
// no lyrics inserted on the page; `head` and `body` its rows of the lyrics
// (slideSource.js; none: the slides do not follow them); `kept`, only while a
// slide waits for its time, the times its rows had on the file before they were
// joined or cut (slideText.js): neither shown nor saved, there for the next cut
// or its mark. Never stored in this form: line_starts
// (lineTimes) and repeat_starts (repeatStarts) are.
// The slide's first line always has the slide's time: a slide whose first
// line has none comes in at the first line that has one. A line or a
// repetition that the next slide's time passes stays in the draft but has no
// time (it is neither read nor saved), and is right again if the slide moves back.
// Pure, tested (slideDraft.test.mjs). Console only.
import { fitMarks, chunkGroups, sameTime } from "./lyricSync.js";
import { listOf, isPlain } from "../rowShape.js";
import { marksBefore, swapMarks } from "./marksAlign.js";
import { sungGroups, countOf, countAsNote } from "./slideSource.js";
import { sized } from "./slideCount.js";

const isMark = (v) => Number.isFinite(v);
const exact = (v) => Math.round(v * 1e6) / 1e6; // 134.2 - 131.1 is 3.1
const cent = (v) => Math.round(v * 100) / 100;
const none = (list) => list.map(() => null);
const rowsOf = (s) => String(s.text ?? "").split("\n");

// The slide with nothing kept: marks from elsewhere, or none at all, came.
const unkept = ({ kept, ...slide }) => slide; // eslint-disable-line no-unused-vars

// The slide with the times of its rows, whatever slide they were in: it comes
// in at its first marked one, the ones after it stay where they are.
function timed(from0, times) {
    const slide = unkept(from0);
    const from = times.findIndex(isMark);
    if (from < 0) return { ...slide, at: null, lines: none(times), again: none(slide.again) };
    const at = times[from];
    return { ...slide, at, lines: times.map((v, i) => (!i ? 0 : i > from && isMark(v) ? exact(v - at) : null)) };
}

// The page's draft: `lines` its rows ({ text, label, part }), `groups` each
// slide's first row and name, `starts` one time per row (line_starts),
// `repeats` the song's repeat_starts, `seconds` each slide's own (Por tempo).
export function draftOf({ lines = null, groups = null, starts = [], repeats = null, seconds = null } = {}) {
    const rows = lines || [];
    return listOf(groups).map((g, k) => {
        const mine = rows.slice(g.first, groups[k + 1]?.first ?? rows.length);
        const slide = timed({
            text: mine.map((r) => r.text).join("\n"), label: g.label || "", at: null, lines: [], again: [],
            seconds: seconds?.[k] > 0 ? seconds[k] : null, ...(mine[0]?.part ? { part: true } : {}),
        }, mine.map((_, i) => (isMark(starts?.[g.first + i]) ? starts[g.first + i] : null)));
        const entry = listOf(repeats).find((r) => isPlain(r) && sameTime(r.of, slide.at));
        return entry ? { ...slide, again: listOf(entry.again).map((v) => (isMark(v) ? exact(v - slide.at) : null)) } : slide;
    });
}

// ---------- What the page reads ----------

// Its rows and each slide's first one, as `draftOf` takes them.
export const draftRows = (draft) => draft.flatMap((s) => rowsOf(s).map((text) => ({ text, label: s.label, ...(s.part ? { part: true } : {}) })));
export function draftGroups(draft) {
    let first = 0;
    return draft.map((s) => { const g = { first, label: s.label }; first += s.lines.length; return g; });
}
// What the slides are, times apart: the same text = the same rows.
export const draftShape = (draft) => JSON.stringify(draft.map((s) => [s.text, s.label, Boolean(s.part)]));

// One time per slide, on its first row: all a song in Slides shows and moves.
export const slideStarts = (draft) => draft.flatMap((s) => s.lines.map((_, i) => (i ? null : s.at)));

// Each slide's times on the file, the ones out of place left out: its lines
// before its first repetition, its repetitions in order, all before the next
// slide. -> [{ lines, again }]
function timesOf(draft) {
    let next = Infinity;
    const out = [];
    for (let k = draft.length - 1; k >= 0; k--) {
        const s = draft[k];
        const keep = (list, from, to) => {
            let last = from;
            return list.map((d) => {
                const v = isMark(s.at) && isMark(d) ? exact(s.at + d) : null;
                if (v === null || v <= last || v >= to) return null;
                last = v;
                return v;
            });
        };
        const again = keep(s.again, s.at, next);
        out[k] = { lines: [s.at, ...keep(s.lines.slice(1), s.at, again.find(isMark) ?? next)], again };
        if (isMark(s.at)) next = s.at;
    }
    return out;
}
// Song.line_starts as the draft has it: one time per row.
export const lineTimes = (draft) => timesOf(draft).flatMap((s) => s.lines);
// Song.repeat_starts: the slides with a repetition marked, by their own time.
export const repeatStarts = (draft) => timesOf(draft).flatMap(({ again }, k) => (again.some(isMark) ? [{ of: cent(draft[k].at), again: again.map((v) => (isMark(v) ? cent(v) : null)) }] : []));

// Each slide's repetitions on the file, one entry per time after the 1st: null
// where there is none, or where the next slide has come in by then.
export const againTimes = (draft) => timesOf(draft).map((s) => s.again);

// ---------- What the page does ----------

// The slides' times changed (`starts`: slideStarts moved, typed, recorded,
// spread): each slide's lines and repetitions go with it; one that lost its
// mark lost theirs too. One that waited and has its mark now has the kept
// times after it; with no mark left on the page nothing is kept.
export function withStarts(draft, starts) {
    let first = 0;
    const any = listOf(starts).some(isMark);
    return draft.map((s) => {
        const v = starts?.[first];
        first += s.lines.length;
        if (!isMark(v)) return { ...(any ? s : unkept(s)), at: null, lines: none(s.lines), again: none(s.again) };
        if (v === s.at) return s;
        if (s.kept) return { ...unkept(s), at: v, lines: s.lines.map((_, i) => (!i ? 0 : isMark(s.kept[i]) && s.kept[i] > v ? exact(s.kept[i] - v) : null)) };
        return { ...s, at: v, lines: s.lines.map((d, i) => (i ? d : 0)) };
    });
}

// Distribuir: the slides spread, nothing kept of the pace there was. The lines
// enter by estimate and the repetitions have no time (shareOut, slideRepeat.js,
// gives them theirs).
export const spreadStarts = (draft, starts) => withStarts(draft.map((s) => ({ ...unkept(s), at: null, lines: none(s.lines), again: none(s.again) })), starts);

// Marks of the rows from elsewhere (a recording of LRCLIB): each slide at its
// first row found, the rows after it at their own times. `again`: each slide's
// repetitions in it (rankRecordings), the ones it does not have with no time;
// none given, they keep their distances.
export function takeLines(draft, marks, again = null) {
    const all = fitMarks(marks, draft.reduce((n, s) => n + s.lines.length, 0));
    let first = 0;
    return draft.map((s, k) => {
        const slide = timed(s, all.slice(first, (first += s.lines.length)));
        return again ? { ...slide, again: s.again.map((_, i) => (isMark(slide.at) && isMark(again[k]?.[i]) ? exact(again[k][i] - slide.at) : null)) } : slide;
    });
}

// The times inside the slides, to be carried to another recording with their
// slides' (audioAlign.js), and back: `starts` the slides' there, `inner` one
// per entry of innerTimes (none: the lines keep their distances). `innerKeys`:
// which entry is a repetition, by its slide's first row: [row, i], null for a line.
export const innerTimes = (draft) => draft.flatMap((s) => [...s.lines.slice(1), ...s.again].map((d) => (isMark(s.at) && isMark(d) ? exact(s.at + d) : null)));
export function innerKeys(draft) {
    const firsts = draftGroups(draft).map((g) => g.first);
    return draft.flatMap((s, k) => [...s.lines.slice(1).map(() => null), ...s.again.map((_, i) => [firsts[k], i])]);
}
export function placeInner(draft, starts, inner = null) {
    const moved = withStarts(draft.map(unkept), starts);
    if (!inner) return moved;
    let i = 0;
    return moved.map((s) => {
        const next = () => { const v = inner[i++]; return isMark(v) && isMark(s.at) ? exact(v - s.at) : null; };
        const lines = s.lines.map((d, x) => (x ? next() : d));
        return { ...s, lines, again: s.again.map(next) };
    });
}

// A slide put in before slide `k` (a part with no lyrics), with no time.
export const insertSlide = (draft, k, { text = "", label = "", part = true } = {}) => [
    ...draft.slice(0, k), { text, label, at: null, lines: none(text.split("\n")), again: [], seconds: null, ...(part ? { part: true } : {}),
        ...(draft.some((s) => typeof s.body === "string") ? { head: `[${label}]`, body: "" } : {}) }, ...draft.slice(k)];

// Slide `k` taken out: only one put in on the page (`part`).
export const removeSlide = (draft, k) => draft.filter((_, i) => i !== k);
// Which of the slides put in on the page is slide `k`, and back (null: none):
// a number that splitting the lyrics does not move, for the undo entries.
export const partNo = (draft, k) => draft.slice(0, k).filter((s) => s.part).length;
export const partAt = (draft, no) => draft.flatMap((s, i) => (s.part ? [i] : []))[no] ?? null;

// A slide with no words ("slide em branco": [Instrumental] alone in the lyrics).
export const isBlank = (s) => !String(s?.text ?? "").trim();
// "Depois da letra" (owner 2026-12-26): the last slide with no words after
// some that has them, where the lyrics leave the screens. -1: none.
export const afterSlide = (draft) => (draft.length && isBlank(draft.at(-1)) && !draft.every(isBlank) ? draft.length - 1 : -1);

// The rows cut again in slides of `n` lines, 0 = one slide (the lyrics that
// are one slide, split on the page): each row keeps its time, so a slide
// comes in at its own first row's; the first keeps the seconds and the
// repetitions. A slide with no words stays as it is, and no slide crosses it.
export function cutDraft(draft, n) {
    const runs = [];
    draft.forEach((s, i) => { if (isBlank(s)) runs.push(s); else if (i && Array.isArray(runs.at(-1))) runs.at(-1).push(s); else runs.push([s]); });
    return runs.flatMap((r) => (Array.isArray(r) ? cutRun(r, n) : [r]));
}
function cutRun(draft, n) {
    const rows = draft.flatMap(rowsOf);
    const times = draft.flatMap((s) => s.lines.map((d) => (isMark(s.at) && isMark(d) ? exact(s.at + d) : null)));
    const { label, seconds, again, at } = draft[0];
    // Their rows of the lyrics go along; cut, the whole is no longer what repeats.
    const groups = draft.every((s) => typeof s.body === "string") ? draft.flatMap((s) => sungGroups(s.body.split("\n"))) : null;
    const counts = groups && countOf(groups.flat().join("\n")) > 0;
    const source = (from, to) => { const body = groups.slice(from, to).flat().join("\n"); return { head: from ? "" : draft[0].head, body: counts && from && to === rows.length ? countAsNote(body) : body }; };
    return chunkGroups(rows.length, n, label).map((g, k, all) => {
        const end = all[k + 1]?.first ?? rows.length;
        const cut = timed({ text: rows.slice(g.first, end).join("\n"), label: groups ? label : g.label, at: null, lines: [], again: k ? [] : again, seconds: k ? null : seconds, ...(groups ? source(g.first, end) : {}) }, times.slice(g.first, end));
        // Cut, it is no longer the slide that repeats: no times to keep.
        const s = groups ? sized(cut) : cut;
        // The slide's time may be another row's now: the repetitions stay where they were.
        return !k && isMark(at) && isMark(s.at) && s.at !== at ? { ...s, again: s.again.map((d) => (isMark(d) ? exact(at + d - s.at) : null)) } : s;
    });
}

// What waits on the page with the marks before it (`before`: a result, or the
// tap that moved a recording's marks), cut as the page's draft is: its Desfazer
// must not bring the slides back uncut. `n` null: it is already.
export const cutWaiting = (waiting, n) => (waiting && n !== null ? { ...waiting, before: cutDraft(waiting.before, n) } : waiting);

// Desfazer: the slides as an undo entry had them. The seconds are no mark, so
// they stay as they are now, without the slide inserted since (`inserted`, its
// number now) and with the one taken out (`removed`, its number before);
// `recut`: the split of the page now, when it is not the entry's. `text`: the
// slides' words changed since (slideText.js: from `at` on, `was` slides are `now`
// ones), and those come back with the seconds they had.
export function undoneDraft(before, now, { recut = null, inserted = null, removed = null, text = null } = {}) {
    const back = recut === null ? before : cutDraft(before, recut);
    if (text) return recut !== null ? back : back.map((s, i) => (i >= text.at && i < text.at + text.was ? s : { ...s, seconds: now[i < text.at ? i : i - text.was + text.now]?.seconds ?? null }));
    const seconds = now.map((s) => s.seconds).filter((_, i) => i !== inserted);
    if (removed !== null) seconds.splice(removed, 0, back[removed]?.seconds ?? null);
    return back.map((s, i) => ({ ...s, seconds: seconds[i] ?? null }));
}

// The page's file swapped (marksAlign.js swapMarks), over the draft: a
// result still waiting goes with the file, and the marks before it come back
// whole. -> { draft, aligned: null, owner, offer }
export function swapDraft({ draft, aligned = null, ...rest }) {
    const back = marksBefore(draft, aligned);
    return { ...swapMarks({ ...rest, starts: slideStarts(back) }), draft: back };
}
// An undo entry of the page across the same swap (`cut`: the new file's).
export function swapEntry(entry, { from, to, cut = null }) {
    const { draft, aligned, owner } = swapDraft({ draft: entry.draft, aligned: entry.aligned, owner: entry.owner, from, to, placing: Boolean(entry.sug) });
    return { ...entry, draft, aligned, owner, ...cut };
}

// A draft kept on this computer by a KERYX up to 0.2.40, which held the marks,
// the rows, the slides and their seconds apart; its `durations` null: nobody
// touched them, so they are `seconds`, the ones the page opened with. 0.2.40 kept
// the draft, with no place for the repetitions its rows say (`sized`).
export function draftSaved(d, seconds = null) {
    if (Array.isArray(d.draft)) return d.draft.map(sized);
    const own = d.durations ?? seconds;
    if (!(d.split > 0)) return draftOf({ lines: d.lineRows, groups: d.groupRows, starts: d.starts, seconds: own });
    const cut = takeLines(cutDraft(draftOf({ lines: d.lineRows, groups: d.groupRows }), d.split), d.starts);
    return cut.map((s, k) => ({ ...s, seconds: own?.[k] > 0 ? own[k] : null }));
}

// ---------- The order of Espaço ----------

// Every stop of a recording, in order: a slide (its row 0); the rows inside it
// that light by themselves (`karaoke` "1": each one, "2": pairs, never two
// slides in one; "" and "all": none); its repetitions, from the 2nd time on
// (`repeats` off with no file to follow); then the next slide, and after the
// last one "Depois da letra".
// -> [{ slide, row } | { slide, again } | { after: true }]
export function espacoStops(draft, { karaoke = "", repeats = true } = {}) {
    const step = karaoke === "1" ? 1 : karaoke === "2" ? 2 : 0;
    const stops = draft.flatMap((s, slide) => [
        ...s.lines.flatMap((_, row) => (!row || (step && row % step === 0) ? [{ slide, row }] : [])),
        ...(repeats ? s.again.map((_, again) => ({ slide, again })) : []),
    ]);
    return stops.length ? [...stops, { after: true }] : [];
}
// The stop after a slide (`again` null; `row`: after that line of it) or one of
// its repetitions.
export function stopAfter(draft, slide, again = null, { row = 0, ...opts } = {}) {
    const stops = espacoStops(draft, opts);
    const at = stops.findIndex((s) => s.slide === slide && (again === null ? s.row === row : s.again === again));
    return at < 0 ? null : stops[at + 1];
}
