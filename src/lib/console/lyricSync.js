// Sincronizar (owner 2026-10-15, Rodada D4): the marks of a song — where
// each slide comes in, in seconds — made against its video, its playback or
// a live clock, and the slide on air follows them (content.follow,
// shared/live-state.mjs). `starts` is one entry per slide: seconds, or null
// for a slide with no mark. Pure: the page (SyncView.jsx) keeps the media.

import { sungLines, slidesFromLyrics, lineKey } from "../songImport.js";
import { marksWithoutNames } from "../songParts.js";
import { listOf } from "../rowShape.js";
import { followModeOf } from "../../../shared/lyricMarks.mjs";

export const STEP = 0.1;
// The Fim's own step: a hundredth (Alt on its − / +, the flag's Alt + ← →).
export const END_STEP = 0.01;
export const SEEK_SECONDS = 2;
export const SPEEDS = [0.5, 0.75, 1];

const round = (t) => Math.round(t * 100) / 100;
export const snap = (t, step = STEP) => round(Math.round(Math.max(0, t) / step) * step);
const isMark = (v) => Number.isFinite(v);
// Two times of one song that are the same one, rounded or not.
export const sameTime = (a, b) => isMark(a) && isMark(b) && Math.abs(a - b) < 0.011;

// "m:ss.cc" (1:01.80); "—" with no time.
export function fmtTime(t) {
    if (!isMark(t)) return "—";
    const cs = Math.round(Math.max(0, t) * 100);
    const m = Math.floor(cs / 6000);
    const s = Math.floor((cs % 6000) / 100);
    return `${m}:${String(s).padStart(2, "0")}.${String(cs % 100).padStart(2, "0")}`;
}

// What the operator typed: "1:01.8", "1:01", "61.8" or "61" -> seconds;
// "" -> null (no mark); undefined when it cannot be read.
export function parseTime(text) {
    const v = String(text ?? "").trim().replace(",", ".");
    if (!v) return null;
    const m = /^(?:(\d+):)?(\d+(?:\.\d+)?)$/.exec(v);
    if (!m) return undefined;
    const sec = Number(m[2]);
    if (m[1] !== undefined && sec >= 60) return undefined;
    return round((m[1] ? Number(m[1]) * 60 : 0) + sec);
}

// The marks of saved slides, one per slide.
export const marksOf = (slides) => (slides || []).map((it) => (isMark(it?.start) ? it.start : null));
// The slides "n/m marcados" counts: not the last one when it has no words, which
// is only where the lyrics leave (Depois da letra, owner 2026-12-26).
const wordless = (it) => it?.text?.trim?.() === "";
export const countedSlides = (slides) => ((slides || []).length > 1 && wordless(slides.at(-1)) && !slides.every(wordless) ? slides.slice(0, -1) : slides || []);
export const markedCount = (starts) => (starts || []).filter(isMark).length;

// The slide playing at `t`: the last one marked at or before it (-1: none yet).
export function indexAt(starts, t) {
    let at = -1;
    (starts || []).forEach((v, i) => { if (isMark(v) && v <= t + 1e-6) at = i; });
    return at;
}

// The first slide from `from` on with no mark (-1: all marked).
export function nextUnmarked(starts, from = 0) {
    for (let i = Math.max(0, from); i < (starts || []).length; i++) if (!isMark(starts[i])) return i;
    return -1;
}

// One slide's mark, kept in order: between its neighbours' marks (a tenth
// of a second apart), never under 0. null clears it.
export function setMark(starts, i, t) {
    const out = starts.slice();
    if (i < 0 || i >= out.length) return out;
    if (t === null || t === undefined) { out[i] = null; return out; }
    const before = out.slice(0, i).filter(isMark);
    const after = out.slice(i + 1).filter(isMark);
    const lo = before.length ? before[before.length - 1] + STEP : 0;
    const hi = after.length ? after[0] - STEP : Infinity;
    out[i] = snap(Math.min(hi, Math.max(lo, t)));
    return out;
}

// − / + (and dragging a marker): the same, by `d` seconds.
export const nudge = (starts, i, d) => (isMark(starts[i]) ? setMark(starts, i, starts[i] + d) : starts.slice());

// Recording (Espaço): slide `i` comes in at `t`. Later marks the new one
// passes are cleared (they would be out of order); earlier ones stay — a
// mistake on slide 12 never means redoing the song.
export function recordMark(starts, i, t) {
    const out = starts.slice();
    if (i < 0 || i >= out.length) return out;
    const v = snap(t);
    out[i] = v;
    for (let k = i + 1; k < out.length; k++) if (isMark(out[k]) && out[k] <= v) out[k] = null;
    for (let k = 0; k < i; k++) if (isMark(out[k]) && out[k] >= v) out[k] = null;
    return out;
}

// "Distribuir pelo tempo da música": the slides spread evenly over `total`
// seconds (the first at `intro`), a start to adjust from.
export function distribute(count, total, intro = 0) {
    if (!(count > 0) || !(total > intro)) return Array(Math.max(0, count)).fill(null);
    const span = (total - intro) / count;
    return Array.from({ length: count }, (_, i) => snap(intro + i * span));
}

// Marks fitted to another slide count (the lyrics changed): kept by index,
// the extra ones dropped, new slides unmarked.
export const fitMarks = (starts, count) => Array.from({ length: count }, (_, i) => (isMark(starts?.[i]) ? starts[i] : null));

export const sameMarks = (a, b) => a.length === b.length && a.every((v, i) => (isMark(v) ? v === b[i] : !isMark(b[i])));

// ---------- Marcar os tempos linha a linha (owner 2026-11-10) ----------
// The marks belong to the sung LINES (Song.line_starts: one entry per line,
// in order, as sungLines in songImport.js lists them): a slide comes in at
// the first marked time among its lines, so Estrofe / 2 / 4 linhas can
// change without marking again. Slides are counted by their text rows.
const rowsOf = (slide) => String(slide?.text ?? "").split("\n").length;
export const lineCount = (slides) => (slides || []).reduce((n, s) => n + rowsOf(s), 0);

// Each slide's first line index (where its lines start in line_starts).
export function slideFirstLines(slides) {
    let at = 0;
    return (slides || []).map((s) => { const i = at; at += rowsOf(s); return i; });
}

// The slides' starts from the lines' times: the first marked line of each
// slide (null when none of its lines is marked).
export function startsFromLines(slides, lineStarts) {
    const firsts = slideFirstLines(slides);
    return (slides || []).map((s, k) => {
        for (let i = firsts[k]; i < firsts[k] + rowsOf(s); i++) if (isMark(lineStarts?.[i])) return lineStarts[i];
        return null;
    });
}

// One slide edited in place (owner 2026-11-12, "Editar este slide…"): the rows
// `was` (sungKeys) from `first` on read `now`, the first `size` of them the
// slide's own. The marks before and after stay with their lines; inside, each
// line keeps its time by its words, never by its place (owner 2026-12-26: with
// a line put on top each one took the time of the next), and the slide's own
// time — its first marked line's — stays on its first line, whatever it says.
export function editMarks(lineStarts, first, was, now, size = was.length) {
    const marks = (lineStarts || []).map((v) => (isMark(v) ? v : null));
    const before = fitMarks(marks, first);
    const old = Array.from({ length: was.length }, (_, i) => marks[first + i] ?? null);
    const rest = marks.slice(first + was.length);
    if (was.length === now.length && was.every((k, i) => k === now[i])) return [...before, ...old, ...rest];
    const own = old.slice(0, size).findIndex(isMark);
    const top = new Set([0]);
    const mine = lineOrigins(was, now, top, top).map((i) => (i === null || i === own ? null : old[i]));
    if (own >= 0 && mine.length) mine[0] = old[own];
    return [...before, ...mine, ...rest];
}

// The marks after the lyrics changed (owner 2026-11-14: "ao editar a
// quantidade de linhas de um verso já com marcação não deve alterar o tempo
// dos outros slides"): each sung line keeps its time wherever it went. The
// old and new sung lines are matched by their text (lineKey: no chords,
// case or accents; a part with no lyrics by its name) as a longest common
// sequence; between two matched lines, the lines that changed take the old
// ones' marks in order (a typo fixed keeps its time; with lines added or
// removed too, a stanza's first line goes to one first), an added line comes
// unmarked and a removed one takes its mark away — or, with `firsts` (each
// old slide's first line), hands it to the next line of its own slide still
// there: a slide whose first line goes keeps its time (audit 2026-12-22,
// DEZ-304), also when that next line has one of its own (owner 2026-12-26, as
// editMarks: repeat_starts finds the slide by it). Lines nothing changed return the marks as they were.
export function remapMarks(oldLyrics, newLyrics, marks, firsts = null) {
    const m = marksWithoutNames(oldLyrics, (marks || []).map((v) => (isMark(v) ? v : null)));
    const a = sungKeys(oldLyrics);
    const b = sungKeys(newLyrics);
    if (a.length === b.length && a.every((k, i) => k === b[i])) return m;
    return placeMarks(lineOrigins(a, b, stanzaFirsts(oldLyrics), stanzaFirsts(newLyrics)), m, firsts);
}

// What two sung lines are compared by.
const keyOf = (text, label) => (String(text || "").trim() ? lineKey(text) : `§${label || ""}`);
export const sungKeys = (lyrics) => sungLines(lyrics).map((l) => keyOf(l.text, l.label));
// The same for the rows of slides.
export const rowKeys = (slides) => (slides || []).flatMap((s) => String(s?.text ?? "").split("\n").map((row) => keyOf(row, s?.label)));
const stanzaFirsts = (lyrics) => new Set(slideFirstLines(slidesFromLyrics(lyrics)));

// Each new line's old one (null: it was added); `a` and `b`: sungKeys.
function lineOrigins(a, b, aFirst, bFirst) {
    const n = a.length, k = b.length;
    // Too long to diff in full: the common start and end only.
    let pairs;
    if (n * k > 400000) {
        let p = 0;
        while (p < n && p < k && a[p] === b[p]) p++;
        let s = 0;
        while (s < n - p && s < k - p && a[n - 1 - s] === b[k - 1 - s]) s++;
        pairs = [...Array(p).keys()].map((i) => [i, i]).concat([...Array(s).keys()].reverse().map((j) => [n - 1 - j, k - 1 - j]));
    } else {
        const t = Array.from({ length: n + 1 }, () => new Uint16Array(k + 1));
        for (let i = n - 1; i >= 0; i--) for (let j = k - 1; j >= 0; j--) t[i][j] = a[i] === b[j] ? t[i + 1][j + 1] + 1 : Math.max(t[i + 1][j], t[i][j + 1]);
        pairs = [];
        for (let i = 0, j = 0; i < n && j < k;) {
            if (a[i] === b[j]) { pairs.push([i, j]); i++; j++; } else if (t[i + 1][j] >= t[i][j + 1]) i++; else j++;
        }
    }
    const from = Array(k).fill(null);
    let oi = 0, nj = 0;
    for (const [i, j] of [...pairs, [n, k]]) {
        // The gap before this match: the lines that changed, in order.
        gapPairs(oi, i, nj, j, aFirst, bFirst).forEach(([x, y]) => { from[y] = x; });
        if (i < n) from[j] = i;
        oi = i + 1; nj = j + 1;
    }
    return from;
}

// The changed lines oi..i against nj..j: as many pairs as there can be, in
// order; not as many on both sides, the stanzas' first lines together.
function gapPairs(oi, i, nj, j, aFirst, bFirst) {
    const n = i - oi, k = j - nj;
    if (n === k || !n || !k || n * k > 10000) return Array.from({ length: Math.min(n, k) }, (_, g) => [oi + g, nj + g]);
    const pair = (x, y) => (aFirst.has(oi + x) === bFirst.has(nj + y) ? 1001 : 1000); // the most pairs first
    const t = Array.from({ length: n + 1 }, () => Array(k + 1).fill(0));
    for (let x = n - 1; x >= 0; x--) for (let y = k - 1; y >= 0; y--) t[x][y] = Math.max(t[x + 1][y + 1] + pair(x, y), t[x + 1][y], t[x][y + 1]);
    const out = [];
    for (let x = 0, y = 0; x < n && y < k;) {
        if (t[x][y] === t[x + 1][y + 1] + pair(x, y)) out.push([oi + x++, nj + y++]);
        else if (t[x + 1][y] >= t[x][y + 1]) x++; else y++;
    }
    return out;
}

// The marks on the lines as they are now: `from`, each one's old line (null:
// a new one). See remapMarks for `firsts`.
export function placeMarks(from, marks, firsts = null) {
    const m = (marks || []).map((v) => (isMark(v) ? v : null));
    const out = from.map((i) => (i === null ? null : m[i] ?? null));
    const went = []; // each old line's place now
    from.forEach((i, j) => { if (i !== null) went[i] = j; });
    (firsts || []).forEach((first, s) => {
        const end = firsts[s + 1] ?? m.length;
        let own = true; // the slide's own time: its first marked line's
        for (let i = first; i < end; i++) {
            if (!isMark(m[i])) continue;
            const top = own ? went.slice(first, end).find((j) => j !== undefined) : undefined;
            own = false;
            if (went[i] !== undefined) continue;
            if (top !== undefined) { out[top] = m[i]; continue; }
            const next = went.slice(i, end).find((j) => j !== undefined);
            if (next !== undefined && !isMark(out[next])) out[next] = m[i];
        }
    });
    return out;
}

// A song marked by slide (before 2026-11-10): each slide's mark goes to its
// first line, the others unmarked.
export function linesFromStarts(slides, starts) {
    const out = Array(lineCount(slides)).fill(null);
    slideFirstLines(slides).forEach((i, k) => { if (isMark(starts?.[k])) out[i] = starts[k]; });
    return out;
}

// The marks a saved song is read with: one per line (Song.line_starts) while
// they still say what its slides say, else the slides', which are what goes on
// air. A KERYX from before line_starts (0.2.29) writes only the slides, so a
// song marked again there kept the old lines' times and the next save here
// brought them back (audit DEZ-420). The slides' are rounded to a hundredth.
export function savedMarks(slides, lineStarts) {
    const lines = Array.isArray(lineStarts) ? lineStarts.map((v) => (isMark(v) ? v : null)) : [];
    if (lines.length && !(slides || []).length) return lines;
    const starts = marksOf(slides);
    const agree = startsFromLines(slides, lines).every((v, k) => sameTime(v, starts[k]) || (!isMark(v) && !isMark(starts[k])));
    return lines.length && agree ? lines : linesFromStarts(slides, starts);
}

// One press per slide (owner 2026-11-11, option 1): Espaço marks the start
// of a slide and the gold goes to the first line of the next slide (the
// lines inside a slide need no mark: the slide comes in at its first one).
// `firsts`: each slide's first line. -> that line, or -1 after the last slide.
export function nextSlideStart(firsts, i) {
    for (const f of firsts || []) if (f > i) return f;
    return -1;
}

// The first line of the first slide with no mark in any of its lines (where
// recording starts), else 0.
export function firstUnmarkedSlide(firsts, starts, count) {
    const fs = firsts || [];
    for (let k = 0; k < fs.length; k++) {
        const end = k + 1 < fs.length ? fs[k + 1] : count;
        let any = false;
        for (let i = fs[k]; i < end; i++) if (isMark(starts?.[i])) { any = true; break; }
        if (!any) return fs[k];
    }
    return 0;
}

// Lyrics that are one slide, split before marking (2 or 4 linhas on the
// page): the slides as groups of `n` lines, the label on the first.
export function chunkGroups(count, n, label = "") {
    if (!(n > 0)) return [{ first: 0, label }];
    return Array.from({ length: Math.ceil(count / n) }, (_, k) => ({ first: k * n, label: k === 0 ? label : "" }));
}

// "Distribuir pelo tempo", one mark per slide: the slides spread evenly, the
// time on each one's first line, the other lines unmarked.
export function distributeSlides(firsts, count, total, intro = 0) {
    const out = Array(Math.max(0, count)).fill(null);
    distribute((firsts || []).length, total, intro).forEach((t, k) => { if (firsts[k] < count) out[firsts[k]] = t; });
    return out;
}

// Several marks moved together (owner 2026-11-11: "arrastar múltiplas
// marcações"): the marks of `lines` move by `delta` seconds, as far as the
// nearest mark not moved allows (a tenth of a second apart, never below 0),
// so the order never changes. -> the new marks (the same array when nothing
// can move that way).
export function shiftMarks(starts, lines, delta) {
    const out = (starts || []).slice();
    const set = new Set((lines || []).filter((i) => isMark(out[i])));
    if (!set.size || !delta) return out;
    let d = delta;
    for (const i of set) {
        const v = out[i];
        if (delta > 0) {
            for (let k = i + 1; k < out.length; k++) if (isMark(out[k]) && !set.has(k)) { d = Math.min(d, out[k] - STEP - v); break; }
        } else {
            d = Math.max(d, -v);
            for (let k = i - 1; k >= 0; k--) if (isMark(out[k]) && !set.has(k)) { d = Math.max(d, out[k] + STEP - v); break; }
        }
    }
    if (Math.sign(d) !== Math.sign(delta)) return out;
    for (const i of set) out[i] = snap(out[i] + d);
    return out;
}

// Which slides are picked after a click with Ctrl or Shift on row `k` (owner
// 2026-12-19: "selecionando o primeiro, clicando shift e depois o último, os
// outros no meio selecionam também" — a plain click kept no anchor, so Shift
// only took the last). Shift: from the anchor to `k`, both ends in, in place
// of what was picked (Ctrl + Shift adds the range); the anchor is the row
// clicked last without Shift, else `from` (the gold row), else `k` itself.
// Ctrl: that row in or out, and it becomes the anchor.
// -> { picked: Set, anchor }
export function pickRange(picked, anchor, k, { shift = false, ctrl = false, from = null } = {}) {
    if (!shift) {
        const next = new Set(picked);
        if (next.has(k)) next.delete(k); else next.add(k);
        return { picked: next, anchor: k };
    }
    const a = anchor ?? from ?? k;
    const next = new Set(ctrl ? picked : []);
    for (let x = Math.min(a, k); x <= Math.max(a, k); x++) next.add(x);
    return { picked: next, anchor: a };
}

// The line Espaço marks next (the gold one) after line `i` was marked: the
// next line with no mark, never past a gap the operator left; -1 = all
// marked from there on.
export function nextToMark(starts, i) {
    for (let k = i + 1; k < (starts || []).length; k++) if (!isMark(starts[k])) return k;
    return -1;
}

// ---------- Avançar sozinha (owner 2026-10-22, Rodada P7) ----------
// Song.follow_mode: "off" (Não), "marks" (Pelas marcas) or "time" (Por
// tempo, a band with no media: Song.slide_seconds a slide, a slide's own
// `duration` its exception); "" = as before P7, by the marks when the song
// has any. On air the follow is a source of content.follow (live-state.mjs)
// and every slide carries the start the follow uses (`withFollowStarts`).
// Its name on the page and in the menu that opens it (Música › Letra automática).
export const FOLLOW_LABEL = "Avanço";
export const FOLLOW_MODES = [["off", "Não"], ["marks", "Pelas marcas"], ["time", "Por tempo"]];
export const SLIDE_SECONDS = 8;
export const SLIDE_SECONDS_RANGE = [1, 120];

export { followModeOf };

// Seconds a slide, by the song's time (the default 8 s, kept in range).
export function slideSeconds(song) {
    const n = Number(song?.slide_seconds);
    const [lo, hi] = SLIDE_SECONDS_RANGE;
    return Number.isFinite(n) && n > 0 ? Math.min(hi, Math.max(lo, n)) : SLIDE_SECONDS;
}

// The player's Iniciar, before the live clock runs (PlayerBar's FollowChip):
// its words and tooltip.
export function followStart(follow) {
    return follow?.source === "time"
        ? { label: "Iniciar letra por tempo", title: "Aperte quando a banda começar: cada slide fica o seu tempo · ← → continuam valendo, e o tempo segue do slide escolhido" }
        : { label: "Iniciar letra automática", title: "Aperte na introdução: a letra avança sozinha nos tempos marcados · ← → acertam o relógio" };
}

// A slide's own time ("Por tempo"): its exception, else the song's.
export const slideTime = (slide, each) => (slide?.duration > 0 ? slide.duration : each);
// The whole song "Por tempo": what the player's clock counts to.
export const timedLength = (slides, each) => round((slides || []).reduce((t, s) => t + slideTime(s, each), 0));

// Where each slide comes in on air, one entry per slide (null: never).
// With `each` (Por tempo) one after the other, each its time. Else the
// marks, and a slide with none takes its share of the gap it sits in: the
// ones before the first mark from 0, the ones between two marks between
// them, the ones after the last up to `length` (else at the marks' mean
// pace). Before P7 the follow skipped an unmarked slide, and Iniciar on
// one went back to the first.
// `from` is the song's Início (songStart): slides with no mark before the
// first marked one count from it, not from the file's 0.
// The slides with no words at the end have no share: with no mark they never
// come by themselves, so the last words stay to the end of the sound (owner
// 2026-12-26, "Depois da letra").
export function followStarts(slides, { each = null, length = null, from = 0 } = {}) {
    const list = slides || [];
    if (each > 0) {
        let t = 0;
        return list.map((s) => { const at = round(t); t += slideTime(s, each); return at; });
    }
    const out = marksOf(list);
    const marked = out.flatMap((v, i) => (isMark(v) ? [i] : []));
    if (!marked.length) return out;
    const spread = (from, to, t0, t1) => {
        // A slide that repeats (`again`, repeatTimes.js) leaves after its last
        // time: the ones with no mark share what comes after it, one more at its
        // pace each when the length is before it (another recording's).
        const [last, before = t0] = [...(list[from]?.again || [])].reverse();
        if (last > t0) { t1 = t1 > last ? t1 : last + (last - before) * (to - from); t0 = last; }
        for (let k = from + 1; k < to; k++) out[k] = round(t0 + ((t1 - t0) * (k - from)) / (to - from));
    };
    const first = marked[0];
    const last = marked[marked.length - 1];
    if (first > 0) {
        const t1 = out[first];
        const t0 = from > 0 && from < t1 ? round(from) : 0;
        out[0] = t0; spread(0, first, t0, t1);
    }
    marked.forEach((i, n) => { if (n) spread(marked[n - 1], i, out[marked[n - 1]], out[i]); });
    let to = list.length;
    while (to - 1 > last && list[to - 1]?.text?.trim() === "") to--;
    if (last < to - 1) {
        const pace = last > first ? (out[last] - out[first]) / (last - first) : null;
        const end = length > out[last] ? length : pace ? out[last] + pace * (to - last) : null;
        if (end !== null) spread(last, to, out[last], end);
    }
    return out;
}

// The slides a song sends with its follow: every slide's start filled in.
export function withFollowStarts(slides, follow, from = 0) {
    if (!follow) return slides;
    const at = followStarts(slides, { each: follow.source === "time" ? follow.each : null, length: follow.length, from });
    return slides.map((s, i) => (isMark(at[i]) ? { ...s, start: at[i] } : s));
}

// The song's Fim (owner 2026-11-12): after the last mark (a tenth past it),
// never past the file, to a hundredth of a second (finer than the marks: the
// owner tunes it by ear, "mais fine tuned"), and after the Início (`from`).
// null clears it.
export function clampEnd(starts, t, length = null, from = null) {
    if (t === null || t === undefined || !Number.isFinite(Number(t))) return null;
    const last = Math.max(0, ...(starts || []).filter(isMark));
    let lo = (starts || []).some(isMark) ? last + STEP : 0;
    if (Number(from) > 0) lo = Math.max(lo, Number(from) + STEP);
    const hi = Number.isFinite(length) && length > lo ? length : Infinity;
    return snap(Math.min(hi, Math.max(lo, Number(t))), END_STEP);
}

// The song's Início (owner 2026-11-28, mockup "Cortar o começo da música",
// C1 A): where the file starts playing on air, never past the first marked
// slide nor a tenth before the Fim (`end`), never past the file, to a
// hundredth. The operator's raw value is kept; this is the one used. null
// (nothing, or 0) = the file from its start.
export function clampStart(starts, t, end = null, length = null) {
    if (t === null || t === undefined || !Number.isFinite(Number(t))) return null;
    const marks = (starts || []).filter(isMark);
    let hi = marks.length ? Math.min(...marks) : Infinity;
    if (Number.isFinite(end) && end > 0) hi = Math.min(hi, end - STEP);
    if (Number.isFinite(length) && length > 0) hi = Math.min(hi, length);
    const at = snap(Math.min(hi, Math.max(0, Number(t))), END_STEP);
    return at > 0 ? at : null;
}
