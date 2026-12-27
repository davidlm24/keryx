// Buscar marcas (owner 2026-10-22, the mockup "Sincronizar · marcas do
// LRCLIB", S1–S4): the marks of a recording found on LRCLIB, moved onto the
// church's playback by one tap on the first slide. A playback made from the
// record (most of them) has the same length as the recording, so its lines
// come in the same places; only the intro of the file may differ, which the
// tap absorbs. Pure: the dialog is SyncMarks.jsx, the page SyncView.jsx, the
// search electron/lyrics.cjs (op `recordings`).
import { lrcMarks, parseLrc, lineKey, sameLine } from "../songImport.js";
import { snap } from "./lyricSync.js";

const isMark = (v) => Number.isFinite(v);

// A recording "has the same length" as the playback within this many seconds.
export const SAME_LENGTH_S = 3;
// Under this share of the slides found, the lyrics are another song's.
export const FEW_LINES = 0.5;
// The recording the list recommends first has the playback's length and at
// least this share of the slides found in it (autoPick).
export const AUTO_LINES = 0.8;

// Whether a slide the recording does not have in its place is sung elsewhere
// in it, with slides found after it: the lyrics repeat or order the parts
// otherwise, so which chorus is which is a guess (DEZ-308).
function outOfPlace(groups, synced) {
    const last = groups.map((g) => g.found).lastIndexOf(true);
    const keys = parseLrc(synced).map((l) => lineKey(l.text));
    return groups.some((g, i) => !g.found && i < last && g.lines.some((t) => { const k = lineKey(t); return k && keys.some((x) => sameLine(x, k)); }));
}

// The recordings of a search ({ id, title, artist, album, duration, synced })
// measured against the song (`slides`: its slides; or its lines, with
// `firsts` where each slide begins): `marks` (one per entry, its
// recording's times), `matched` of `total` slides found, `share` of the
// entries found, `missing` (the numbers of the slides not found, 1 the
// first), `moved` (outOfPlace), `diff` (its length minus the playback's,
// null when either is unknown), `length` same | other | unknown, `few` (the
// lyrics do not match: another song with the same name) and `usable`. A slide
// with no words ([Instrumental] alone) can never match: it leaves the total,
// the share and `missing` (owner 2026-12-25). Best first: usable, then the
// lyrics that match, the closest length (the same one within SAME_LENGTH_S),
// the most slides found; the ones with no times (or none of ours) last.
// `repeats`: how many times more each slide is sung ("//5x": 4; owner
// 2026-12-26). LRCLIB writes each one as its own lines -> `again`, their times
// by slide (timesAgain). They are no slides: they count nowhere above, and
// never take a line from one, for a recording may sing a part more or fewer
// times than the lyrics say.
export function rankRecordings(recordings, { slides = [], firsts = null, duration = null, repeats = null } = {}) {
    const n = (slides || []).length;
    const starts = firsts || (slides || []).map((_, i) => i);
    const words = (s) => Boolean(String(s?.text || "").trim());
    const sung = (slides || []).filter(words).length;
    const known = Number.isFinite(duration) && duration > 0;
    const texts = starts.map((s, i) => (slides || []).slice(s, starts[i + 1] ?? n).map((x) => x?.text || "").join("\n"));
    const out = (recordings || []).map((r) => {
        const timed = Boolean(String(r?.synced || "").trim());
        const marks = timed ? lrcMarks(slides, r.synced) : (slides || []).map(() => null);
        const again = timed && repeats?.some(Boolean) ? timesAgain(texts, repeats, r.synced) : texts.map((_, i) => Array(repeats?.[i] || 0).fill(null));
        const groups = starts.map((s, i) => ({ no: i + 1, sung: (slides || []).slice(s, starts[i + 1] ?? n).some(words), found: marks.slice(s, starts[i + 1] ?? n).some(isMark), lines: (slides || []).slice(s, starts[i + 1] ?? n).flatMap((x) => String(x?.text || "").split("\n")) }));
        const total = groups.filter((g) => g.sung).length;
        const matched = groups.filter((g) => g.found).length;
        const missing = groups.filter((g) => g.sung && !g.found).map((g) => g.no);
        const share = marks.filter(isMark).length / Math.max(1, sung);
        const diff = known && r.duration > 0 ? Math.round(r.duration - duration) : null;
        const length = diff === null ? "unknown" : Math.abs(diff) <= SAME_LENGTH_S ? "same" : "other";
        const few = timed && sung > 0 && share < FEW_LINES;
        return { ...r, timed, marks, again, matched, total, missing, share, moved: timed && outOfPlace(groups, r.synced), diff, length, few, usable: timed && matched > 0 };
    });
    const off = (r) => (r.diff === null ? 0 : Math.abs(r.diff));
    const far = (r) => (r.length === "same" ? 0 : r.length === "other" ? off(r) : Infinity);
    const near = (a, b) => (far(a) === far(b) ? 0 : far(a) - far(b));
    return out.sort((a, b) => (b.usable - a.usable) || (b.timed - a.timed) || (a.few - b.few) || near(a, b) || (b.matched - a.matched) || (off(a) - off(b)));
}

// The times of each slide's repetitions (`texts` the slides' words, `repeats` how
// many more times each is sung): looked for only between the slide's last line
// in the recording and the first of the next slide found, once the slides have
// theirs; null where the recording does not sing it again there.
function timesAgain(texts, repeats, synced) {
    const lrc = parseLrc(synced);
    const rows = texts.map((text) => text.split("\n"));
    const at = lrcMarks(rows.flat().map((text) => ({ text })), lrc);
    const spans = rows.map((r) => at.splice(0, r.length).filter(isMark));
    return texts.map((text, k) => {
        const asked = Array(repeats[k] || 0).fill({ text });
        if (!asked.length || !spans[k].length) return asked.map(() => null);
        const until = spans.slice(k + 1).find((s) => s.length)?.[0] ?? Infinity;
        return lrcMarks(asked, lrc.filter((l) => l.t > spans[k].at(-1) && l.t < until));
    });
}

// The recording there is every reason to use: the playback's length, most of
// the slides found, none out of its order. None goes in by itself any more
// (owner 2026-12-25, "Sempre a lista"; it reverses S2 = B of 2026-10-22).
export function autoPick(ranked) {
    return (ranked || []).find((r) => r.usable && !r.few && !r.moved && r.length === "same" && r.share >= AUTO_LINES) || null;
}
// The row of the list that starts chosen: that one, else the best usable; it
// wears "Recomendada" unless its lyrics look like another song's.
export const firstPick = (ranked) => autoPick(ranked) || (ranked || []).find((r) => r.usable) || null;

const secs = (n) => `${Math.abs(n)} s`;
// The chips of a recording in the list: [text, tone] (ok | warn).
export function lengthChip(r) {
    if (r.length === "same") return ["Mesma duração do playback", "ok"];
    if (r.length === "unknown") return null;
    return [r.diff > 0 ? `${secs(r.diff)} mais longa` : `${secs(r.diff)} mais curta`, "warn"];
}
export const linesChip = (r) => [r.few ? `Só ${r.matched} de ${r.total} slides batem` : `${r.matched} de ${r.total} slides batem`, r.few ? "warn" : "ok"];
// How many slides the chips count, out of the song's `all`: said "com letra"
// when some have no words, for the slides' numbers count those too.
export const sungWord = (total, all) => `${total} ${total === 1 ? "slide" : "slides"}${total < all ? " com letra" : ""}`;
// Which slides the recording does not have, for the row chosen: up to three
// by number, more as a count; null when every one matches.
export function missingChip(r) {
    const nos = r?.missing || [];
    if (!nos.length) return null;
    if (nos.length === 1) return `Não bate: slide ${nos[0]}`;
    if (nos.length > 3) return `Não batem: ${nos.length} slides`;
    return `Não batem: slides ${nos.slice(0, -1).join(", ")} e ${nos.at(-1)}`;
}

// The times inside the slides, which leave with their marks (innerNames, slideLines.js).
const inside = (inner) => (inner ? `, com os tempos ${inner}` : "");
// The dialog's foot when the song has marks already ("" = none): taking a
// recording replaces them, one undo step (it was a question of its own).
export const marksLeave = (marked, inner = "") => (!marked ? "" : `${marked === 1 ? "A marca de agora sai" : `As ${marked} marcas de agora saem`}${inside(inner)} · Desfazer traz de volta`);
// The same in a question, before what takes their place ("às de …", "a 7 marcas …").
export const marksGive = (marked, inner = "") => `${marked === 1 ? "A marca de agora" : `As ${marked} marcas de agora`}${inside(inner)}${inner ? "," : ""} ${marked === 1 ? "dá" : "dão"} lugar`;

// "m:ss" for a recording's length.
export const fmtLength = (s) => (Number.isFinite(s) && s > 0 ? `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}` : "");

// The slide Espaço anchors: the first one with a mark (-1: none).
export const anchorIndex = (starts) => (starts || []).findIndex(isMark);

// Every mark moved by `delta` seconds, to a tenth, never under 0; the slides
// with no mark stay without one.
export const shiftMarks = (starts, delta) => (starts || []).map((v) => (isMark(v) ? snap(v + delta) : null));

// The tap: slide `i` begins at `t` on the playback (where the tap was, to a
// tenth), and every other mark follows by the same amount. -> { starts, delta }
export function anchorMarks(starts, i, t) {
    if (!isMark(starts?.[i]) || !Number.isFinite(t)) return { starts: (starts || []).slice(), delta: 0 };
    const at = snap(t);
    const delta = Math.round((t - starts[i]) * 10) / 10;
    const out = shiftMarks(starts, delta);
    out[i] = at;
    return { starts: out, delta };
}

// "+5,1 s" / "−0,8 s" / "0 s".
export function fmtDelta(d) {
    if (!d) return "0 s";
    return `${d > 0 ? "+" : "−"}${String(Math.abs(d)).replace(".", ",")} s`;
}
