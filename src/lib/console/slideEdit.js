// "Editar este slide…" (owner 2026-11-12, mockup "Editar o slide e só o som
// com marcas", E1–E5): the lines of one slide of a song, edited from the
// console's Slides column or No ar without the song editor. The text is the
// lyrics' own lines of that slide (chords inline, its [Parte] heading
// outside); saving puts it back in the lyrics, rebuilds the slides the way
// the song editor does, and keeps the marks of every other slide on their
// lines (spliceMarks). Pure; the console writes the patch (Song.update) and
// runs songSaved. Console only.
import { slidesFromLyrics, linesLimit, withTimings, reflowLyrics } from "../songImport.js";
import { hasInlineChords, hasNotes } from "../chords.js";
import { withoutPartRows } from "../songParts.js";
import { slideSpan, stanzaAt } from "./lyricFit.js";
import { startsFromLines, linesFromStarts, slideFirstLines, lineCount, fitMarks, spliceMarks } from "./lyricSync.js";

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

// What the box opens with for slide `index`: { text, label } or { refused }
// — "nolyrics" (a part with no lyrics, a [Ministração]) or "mismatch" (the
// saved slides were made apart from the lyrics: only the editor can say
// where this slide is).
export function slideToEdit(row, index) {
    const song = withoutPartRows(row);
    const lyrics = unCR(song?.lyrics);
    const lines = linesLimit(song?.lines_per_slide);
    const fresh = slidesFromLyrics(lyrics, { lines, chorded: true });
    const saved = (song?.slides || []).length ? song.slides : fresh;
    const slide = saved[index];
    if (!slide) return { refused: "mismatch" };
    if (!String(slide.text || "").trim()) return { refused: "nolyrics" };
    if (!sameText(saved, fresh)) return { refused: "mismatch" };
    const span = slideSpan(lyrics, saved, index);
    if (!span) return { refused: "mismatch" };
    return { text: lyrics.slice(span[0], span[1]), label: slide.label || "", span };
}

// The lyrics with slide `index` (at `span`) reading `next`. A stanza the
// slides cut by count (imported with 2 linhas: the text keeps it whole) is
// cut again by count, so a line more or less in it pushed the lines of the
// slides after it: then the stanza first gets its blank lines where its
// slides end, as the editor's 2 / 4 linhas writes them (audit 2026-12-22,
// DEZ-311).
function lyricsWith(lyrics, saved, index, span, next, lines) {
    const plain = lyrics.slice(0, span[0]) + next + lyrics.slice(span[1]);
    if (!(lines > 0)) return plain;
    const base = slidesFromLyrics(plain, { lines });
    const after = saved.length - index - 1;
    if (base.length >= saved.length && sameText(saved.slice(0, index), base.slice(0, index)) && sameText(saved.slice(index + 1), base.slice(base.length - after))) return plain;
    const [a, b] = stanzaAt(lyrics, span[0]);
    const cut = lyrics.slice(0, a) + reflowLyrics(lyrics.slice(a, b), lines) + lyrics.slice(b);
    const at = slideSpan(cut, saved, index);
    return at ? cut.slice(0, at[0]) + next + cut.slice(at[1]) : plain;
}

// The Song patch for slide `index` now reading `text`, or { refused }
// ("empty" too). Only lyrics, slides and line_starts change.
export function editSlide(row, index, text) {
    const song = withoutPartRows(row);
    const open = slideToEdit(song, index);
    if (open.refused) return open;
    const next = unCR(text).replace(/^\s*\n/, "").replace(/\s+$/, "");
    if (!next.trim()) return { refused: "empty" };
    const lyrics = unCR(song.lyrics);
    const lines = linesLimit(song.lines_per_slide);
    const saved = (song.slides || []).length ? song.slides : slidesFromLyrics(lyrics, { lines, chorded: true });
    const newLyrics = lyricsWith(lyrics, saved, index, open.span, next, lines);
    const base = slidesFromLyrics(newLyrics, { lines, chorded: true });
    // The marks: by line (line_starts), else the old per-slide ones.
    const total = lineCount(saved);
    const had = Array.isArray(song.line_starts) && song.line_starts.length
        ? fitMarks(song.line_starts, total)
        : linesFromStarts(saved, saved.map((s) => (isMark(s.start) ? s.start : null)));
    const oldRows = String(saved[index].text || "").split("\n").length;
    const newRows = oldRows + lineCount(base) - total;
    const splice = (byLine) => spliceMarks(byLine, slideFirstLines(saved)[index], oldRows, Math.max(0, newRows));
    const lineStarts = splice(had);
    const marked = lineStarts.some(isMark);
    const followMode = song.follow_mode === "time" ? "time" : "";
    // Por tempo: each slide's own seconds stay on its first line, as the
    // marks do (this slide cut in two: its first half keeps them).
    const secs = followMode === "time" ? startsFromLines(base, splice(linesFromStarts(saved, saved.map((s) => (s.duration > 0 ? s.duration : null))))) : [];
    const slides = timedSlides(base, startsFromLines(base, lineStarts), { followMode, secs, total: song.duration || null });
    return { patch: { lyrics: newLyrics, slides: slidesToSave(slides), line_starts: marked ? fitMarks(lineStarts, lineCount(base)) : [] } };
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
// holding its first line, else the old number. -> index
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
