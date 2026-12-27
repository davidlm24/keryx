// "Editar este slide…" (owner 2026-11-12, mockup "Editar o slide e só o som
// com marcas", E1–E5): the lines of one slide of a song, edited from the
// console's Slides column or No ar without the song editor. The text is the
// lyrics' own lines of that slide (chords inline, its [Parte] heading
// outside); saving puts it back in the lyrics, rebuilds the slides the way
// the song editor does, and keeps the marks of every other slide on their
// lines (editMarks). Pure; the console writes the patch (Song.update) and
// runs songSaved. Console only.
import { slidesFromLyrics, slidesBefore, linesLimit, withTimings } from "../songImport.js";
import { hasInlineChords, hasNotes } from "../chords.js";
import { readSaved } from "./songRepeats.js";
import { readBlocks, partRow, namedRow, sungText, isNoLyrics } from "../songParts.js";
import { slideSpan, stanzaAt } from "./lyricFit.js";
import { slideSources, sungGroups, countOf, countInRow, countAsNote } from "./slideSource.js";
import { timesSung, rowsUnder, countUnder, reflowCounted } from "./slideCount.js";
import { editText, lyricsOf } from "./slideText.js";
import { startsFromLines, savedMarks, linesFromStarts, slideFirstLines, lineCount, fitMarks, editMarks, rowKeys } from "./lyricSync.js";

const unCR = (s) => String(s || "").replace(/\r\n?/g, "\n");
const isMark = (v) => Number.isFinite(v);

// The slides as the song keeps them (the song editor's save writes the same
// shape): each with its chorded twin when the lyrics carry chords or notes.
export function slidesToSave(slides) {
    return (slides || []).map(({ text, chorded, duration, is_chorus, start, label }) => ({
        text,
        ...(chorded && chorded !== text && (hasInlineChords(chorded) || hasNotes(chorded)) ? { chorded } : {}),
        ...(label ? { label } : {}),
        ...(is_chorus ? { is_chorus } : {}),
        ...(isMark(start) ? { start } : {}),
        ...(isMark(duration) ? { duration } : {}),
    }));
}

// The slides with their times, as the song editor computes them: Por tempo
// keeps each slide's own duration (`secs`, by index), otherwise the starts
// from the marked lines and the durations between them.
export function timedSlides(base, starts, { followMode, secs = [], total = null } = {}) {
    if (followMode === "time") {
        return base.map(({ start: _s, duration: _d, ...rest }, i) => ({ ...rest, ...(isMark(starts[i]) ? { start: starts[i] } : {}), ...(secs[i] > 0 ? { duration: secs[i] } : {}) }));
    }
    return withTimings(base.map(({ start: _s, ...rest }) => rest), starts, total);
}

const sameText = (a, b) => a.length === b.length && a.every((s, i) => String(s.text || "") === String(b[i]?.text || ""));

// Which of the saved slides are each stanza's, for a song some stanza of
// which is still cut as before a part's name inside it cut it too
// (slidesBefore: right, only not saved again since). -> [{ from, to, now }]
// (now: how many slides it makes today), or null when the slides were made
// apart from the lyrics.
const said = (s) => String(s?.text || "") || `[${s?.label || ""}]`;
function stanzasOf(saved, lyrics, lines) {
    const texts = lyrics.split(/\n\s*\n/);
    // The two cuts of a stanza may begin alike (a name at its end was a slide
    // of its own with 1 linha): the one the rest agrees with.
    const walk = (k, from) => {
        if (k === texts.length) return from === saved.length ? [] : null;
        const [now, before] = [slidesFromLyrics, slidesBefore].map((split) => split(texts[k], { lines }));
        for (const cut of [now, before]) {
            if (!cut.every((s, i) => said(s) === said(saved[from + i]))) continue;
            const rest = walk(k + 1, from + cut.length);
            if (rest) return [{ from, to: from + cut.length, now: now.length }, ...rest];
            if (now.length === before.length) return null; // the other one would leave the same rest
        }
        return null;
    };
    return walk(0, 0);
}

// What the box opens with for slide `index`: { text, label } or { refused }
// — "nolyrics" (a part with no lyrics, a [Ministração]) or "mismatch" (the
// saved slides were made apart from the lyrics: only the editor can say
// where this slide is).
export function slideToEdit(row, index) {
    const song = readSaved(row);
    const lyrics = unCR(song?.lyrics);
    const lines = linesLimit(song?.lines_per_slide);
    const fresh = slidesFromLyrics(lyrics, { lines, chorded: true });
    const saved = (song?.slides || []).length ? song.slides : fresh;
    const slide = saved[index];
    if (!slide) return { refused: "mismatch" };
    if (!String(slide.text || "").trim()) return { refused: "nolyrics" };
    if (!sameText(saved, fresh) && !stanzasOf(saved, lyrics, lines)) return { refused: "mismatch" };
    const span = slideSpan(lyrics, saved, index);
    if (!span) return { refused: "mismatch" };
    return { text: lyrics.slice(span[0], span[1]), label: slide.label || "", span };
}

// A part with no lyrics ends the name above it, and another name typed takes its
// place: the rows that went on with `label` get it back as their own (owner
// 2026-12-26: "[Instrumental]" typed in the box took the name off every
// stanza to the next one that has its own). `next` the slide's rows, `rest`
// the lyrics after them. -> [next, rest]
function keepNames(next, rest, label) {
    if (!label) return [next, rest];
    let name = label;
    const blocks = readBlocks(next).map((b) => {
        const sung = b.rows.some((row) => sungText(row).trim());
        const own = b.head ? [] : sung && !name ? [`[${label}]`] : [];
        if (b.head) name = !sung && isNoLyrics(b.name) ? "" : b.name;
        else if (own.length) name = label;
        return { own: own.length > 0, text: [...b.notes, ...own, ...(b.head ? [b.head] : []), ...b.rows].join("\n") };
    });
    const said = blocks.some((b) => b.own) ? blocks.map((b) => b.text).join("\n\n") : next;
    const rows = rest.split("\n");
    const at = rows.findIndex((row) => partRow(row) || sungText(row).trim());
    if (name === label || at < 0 || partRow(rows[at])) return [said, rest];
    const top = rows.findIndex((row) => row.trim()); // above the chords and notes over it
    // [Bis] is a name at the top of a stanza alone: right under a row it is sung.
    const gap = top < 2 && !namedRow(`[${label}]`) ? [""] : [];
    return [said, [...rows.slice(0, top), ...gap, `[${label}]`, ...rows.slice(top)].join("\n")];
}

// Whether the row at `from` goes on with a stanza that begins above it.
function goesOn(lyrics, from) {
    const above = lyrics.slice(0, from).split("\n").slice(0, -1).findLast((row) => !row.trim() || sungText(row).trim());
    return Boolean(above?.trim()) && !partRow(above);
}

// The slide with a count of its own ("//5x" under it, outside the box, or after
// its one line) reading `next`, by the rule of Marcar os tempos' field: the
// count stays under its last row, and in a slide cut it is the note of a cut one.
// -> { from, lead, next, tail, end, turned }: its rows under the box in, where
// they begin and end in the lyrics, and the empty rows around them; null when it
// has none, or they are not under the box.
function countedEdit(saved, lyrics, index, [from, to], next, lines) {
    const body = slideSources(saved, lyrics)?.[index]?.body;
    if (!timesSung({ text: saved[index].text, body })) return null;
    const under = rowsUnder(body);
    // The rows right after the box, one by one, as the lyrics have them (a cut
    // stanza's count is a note in `body`): an equal row may be another stanza's.
    const rows = lyrics.slice(to).split("\n");
    let n = 0;
    for (const row of under) {
        do n += 1; while (n < rows.length && !rows[n].trim());
        const is = (rows[n] ?? "").trimEnd();
        if (is !== row && countAsNote(is) !== row) return null;
    }
    const below = under.length ? rows.slice(0, n + 1).join("\n") : "";
    // Under the last words typed: a part with no lyrics may come after them.
    const typed = next.split("\n");
    const at = typed.findLastIndex((row) => sungText(row).trim() && !partRow(row)) + 1;
    if (!at) return null;
    const was = [lyrics.slice(from, to), ...under].join("\n");
    const slide = { text: saved[index].text, label: "", at: null, lines: saved[index].text.split("\n").map(() => null), again: [], seconds: null, head: "", body: was };
    const res = editText([slide], 0, [...typed.slice(0, at), ...under, ...typed.slice(at)].join("\n"));
    if (!res.draft) return null;
    let turned = res.turned;
    // One the song's 2 linhas cut is cut too.
    const draft = res.draft.map((s) => {
        if (!(lines > 0 && countOf(s.body) && sungGroups(s.body.split("\n")).length > lines)) return s;
        turned = countOf(s.body);
        return { ...s, body: countAsNote(s.body) };
    });
    // Still the one slide with its count under it: what is below stays as it is,
    // an empty row over the count too.
    if (!turned && draft.length === 1 && (under.length ? !draft[0].body.includes("\n\n") : draft[0].body === next)) return { from, lead: "", next: next + below, tail: "", end: to + below.length, turned };
    // No longer the last thing of the song, the count of a last piece needs a
    // stanza of its own: right under the whole one it would be that one's, and
    // right over another row the count would be that row's. The empty row goes
    // over the notes and chords that ride with the slide, never between them.
    const end = to + below.length;
    const parted = lines > 0 && !turned && goesOn(lyrics, from);
    return { from: parted ? overNotes(lyrics, from) : from, lead: parted ? "\n" : "", next: lyricsOf(draft), tail: lyrics.slice(end + 1).split("\n")[0].trim() ? "\n" : "", end, turned };
}

// Where the notes and chords standing right over the row at `from` begin.
function overNotes(lyrics, from) {
    const rows = lyrics.slice(0, from).split("\n").slice(0, -1);
    let at = from;
    while (rows.length && rows[rows.length - 1].trim() && !sungText(rows[rows.length - 1]).trim() && !partRow(rows[rows.length - 1])) at -= rows.pop().length + 1;
    return at;
}

// The count under the stanza that the slide at `from` is only a piece of, which
// an empty row or a name typed cuts for good. -> { lyrics, turned }
function noteBelow(lyrics, from) {
    const rows = lyrics.slice(from).split("\n");
    const stop = rows.findIndex((row, i) => i && (!row.trim() || namedRow(row)));
    const at = (stop < 0 ? rows.length : stop) - 1;
    // Right above a name, the notes are the name's.
    const turned = at > 0 && !rows[stop]?.trim() ? countInRow(rows[at]) : 0;
    if (!turned) return { lyrics, turned };
    return { lyrics: lyrics.slice(0, from) + rows.map((row, i) => (i === at ? countAsNote(row) : row)).join("\n"), turned };
}

// The lyrics with slide `index` (at `span`) reading `next`. A stanza the
// slides cut by count (imported with 2 linhas: the text keeps it whole) is
// cut again by count, so a line more or less in it pushed the lines of the
// slides after it: then the stanza first gets its blank lines where its
// slides end, as the editor's 2 / 4 linhas writes them (audit 2026-12-22,
// DEZ-311). -> { lyrics, turned }: the count that stopped counting, 0 = none.
function lyricsWith(lyrics, saved, index, span, next, lines) {
    const put = (all, [from, to], text = next) => all.slice(0, from) + keepNames(text, all.slice(to), saved[index].label).join("");
    const counted = countedEdit(saved, lyrics, index, span, next, lines);
    if (counted) {
        const { from, lead, tail, end, turned } = counted;
        const over = lyrics.slice(from, span[0]);
        const [text, rest] = keepNames(counted.next, tail + lyrics.slice(end), saved[index].label);
        return { lyrics: lyrics.slice(0, from) + lead + over + text + rest, turned };
    }
    const { name } = partRow(next.split("\n")[0]) || {};
    // Named at its top, the rows below take their own name back (keepNames).
    const cuts = readBlocks(next).length > 1 || (name && (goesOn(lyrics, span[0]) || ![name, "", undefined].includes(saved[index].label)));
    const below = cuts ? noteBelow(lyrics, span[1]) : { lyrics, turned: 0 };
    const plain = { lyrics: put(below.lyrics, span), turned: below.turned };
    if (!(lines > 0)) return plain;
    const base = slidesFromLyrics(plain.lyrics, { lines });
    const after = saved.length - index - 1;
    if (base.length >= saved.length && sameText(saved.slice(0, index), base.slice(0, index)) && sameText(saved.slice(index + 1), base.slice(base.length - after))) return plain;
    const [a, b] = stanzaAt(lyrics, span[0]);
    const stanza = reflowCounted(lyrics.slice(a, b), lines);
    const cut = lyrics.slice(0, a) + stanza.lyrics + lyrics.slice(b);
    const at = slideSpan(cut, saved, index);
    return at ? { lyrics: put(cut, at), turned: stanza.turned[0] || 0 } : plain;
}

// The Song patch for slide `index` now reading `text` (`turned`: its count that
// stopped counting), or { refused } ("empty" too). Only lyrics, slides and line_starts change: the slide's own
// time stays on its first line, so repeat_starts still finds it.
export function editSlide(row, index, text) {
    const song = readSaved(row);
    const open = slideToEdit(song, index);
    if (open.refused) return open;
    const next = countUnder(unCR(text).replace(/^\s*\n/, "").replace(/\s+$/, ""));
    if (!next.trim()) return { refused: "empty" };
    const lyrics = unCR(song.lyrics);
    const lines = linesLimit(song.lines_per_slide);
    const saved = (song.slides || []).length ? song.slides : slidesFromLyrics(lyrics, { lines, chorded: true });
    const { lyrics: newLyrics, turned } = lyricsWith(lyrics, saved, index, open.span, next, lines);
    let base = slidesFromLyrics(newLyrics, { lines, chorded: true });
    // Another stanza still cut as before stays so: it may be the one on the
    // screens, and only this slide was edited.
    const stanzas = sameText(saved, slidesFromLyrics(lyrics, { lines })) ? null : stanzasOf(saved, lyrics, lines);
    if (stanzas) {
        const at = stanzas.findIndex((s) => index < s.to);
        const today = (list) => list.reduce((n, s) => n + s.now, 0);
        const own = base.slice(today(stanzas.slice(0, at)), base.length - today(stanzas.slice(at + 1)));
        const kept = saved.map(({ duration: _d, ...s }) => s);
        base = [...kept.slice(0, stanzas[at].from), ...own, ...kept.slice(stanzas[at].to)];
    }
    // The marks: by line (line_starts), else the per-slide ones. The rows
    // after the slide keep theirs, as far as they are the same rows (its
    // stanza, cut again, may gain a part with no lyrics at its end).
    const total = lineCount(saved);
    const had = fitMarks(savedMarks(song.slides, song.line_starts), total);
    const first = slideFirstLines(saved)[index];
    const [was, now] = [saved, base].map((list) => list.flatMap((s) => String(s.text || "").split("\n")));
    const size = String(saved[index].text || "").split("\n").length;
    const most = total - first - size;
    let after = 0;
    while (after < most && was[total - 1 - after] === now[now.length - 1 - after]) after += 1;
    const [wasKeys, nowKeys] = [rowKeys(saved).slice(first, total - after), rowKeys(base).slice(first, Math.max(first, now.length - after))];
    const splice = (byLine) => editMarks(byLine, first, wasKeys, nowKeys, size);
    const lineStarts = splice(had);
    const marked = lineStarts.some(isMark);
    const followMode = song.follow_mode === "time" ? "time" : "";
    // Por tempo: each slide's own seconds stay on its first line, as the
    // marks do (this slide cut in two: its first half keeps them).
    const secs = followMode === "time" ? startsFromLines(base, splice(linesFromStarts(saved, saved.map((s) => (s.duration > 0 ? s.duration : null))))) : [];
    const slides = timedSlides(base, startsFromLines(base, lineStarts), { followMode, secs, total: song.duration || null });
    return { patch: { lyrics: newLyrics, slides: slidesToSave(slides), line_starts: marked ? fitMarks(lineStarts, lineCount(base)) : [] }, turned };
}

// The same edit over the song as it is stored now (audit 2026-12-22,
// DEZ-315: the box wrote the letter it had read when it opened, and a change
// saved in another window meanwhile was gone). Only while that slide still
// reads what the box opened with (`openText`); else { refused: "changed" }.
export function editSlideOver(fresh, index, openText, text) {
    const now = slideToEdit(fresh, index);
    if (now.refused || now.text !== openText) return { refused: "changed" };
    return editSlide(fresh, index, text);
}

// The song on air saved again (the editor, "Editar este slide…", audit
// 2026-11-26 FUNC-001): which of the new slides is the one on screen. The
// live state kept the slide's NUMBER, so splitting slide 1 of a song on
// slide 3 put slide 2's old words on the projector. The same text first (a
// repeated chorus: the same copy, the third stays the third), else the slide
// holding its first line, else the old number. A slide with no words is found
// by the words around it (by its number, a slide put before it put lyrics back
// on the projector; owner 2026-12-26); taken out, the words before it. -> index
const firstLine = (t) => String(t || "").split("\n").map((l) => l.trim()).find(Boolean) || "";
export function slideOnAirAfterEdit(oldSlides, oldIndex, newSlides) {
    const at = Number.isInteger(oldIndex) ? oldIndex : 0;
    const old = oldSlides?.[at];
    const list = newSlides || [];
    if (!list.length) return 0;
    const nearest = (ok) => {
        let best = -1;
        list.forEach((s, i) => { if (ok(s) && (best < 0 || Math.abs(i - at) < Math.abs(best - at))) best = i; });
        return best;
    };
    if (old) {
        const text = String(old.text || "").trim();
        const isSame = (s) => String(s?.text || "").trim() === text;
        if (text) {
            const copy = oldSlides.slice(0, at + 1).filter(isSame).length;
            const copies = list.map((s, i) => (isSame(s) ? i : -1)).filter((i) => i >= 0);
            if (copies.length) return copies[Math.min(copy, copies.length) - 1];
        }
        const line = firstLine(old.text);
        const holds = line ? nearest((s) => String(s.text || "").split("\n").some((l) => l.trim() === line)) : -1;
        if (holds >= 0) return holds;
        if (!line && !old.image_url) {
            const words = (s) => Boolean(firstLine(s?.text) || s?.image_url);
            const before = oldSlides.findLastIndex((s, i) => i < at && words(s));
            const after = oldSlides.findIndex((s, i) => i > at && words(s));
            const from = before < 0 ? -1 : slideOnAirAfterEdit(oldSlides, before, list);
            const next = after < 0 ? -1 : slideOnAirAfterEdit(oldSlides, after, list);
            const to = next > from ? next : list.length;
            const blanks = list.flatMap((s, i) => (i > from && i < to && !words(s) ? [i] : []));
            if (blanks.length) return blanks[Math.min(at - before - 1, blanks.length - 1)];
            if (from >= 0) return from;
        }
    }
    return Math.min(Math.max(0, at), list.length - 1);
}

// The words for a refusal, for the box.
export const REFUSED_WORDS = {
    mismatch: "Não consigo achar este trecho na letra. Edite no editor completo.",
    nolyrics: "Esta parte não tem letra.",
    empty: "Um slide não fica vazio. Para tirar o trecho, use o editor.",
    changed: "Este slide mudou em outra janela ou computador. Copie o que você escreveu e abra no editor.",
};
