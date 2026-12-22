// A stored song as every reader takes it: with no part's name as a row of its
// slides (withoutPartRows, songParts.js) and with the rows opened and closed
// with // sung ("//Santo é o Senhor//", sungRow in chords.js; owner
// 2026-12-22, DEZ-312). From 0.2.35 to 0.2.39 such a row was a musicians'
// note: a song imported or saved then has it in the lyrics and on no slide, so
// the projector would go on without it. Pure, tested (songRepeats.test.mjs).
// Console only.
import { sungRow, stripNote } from "../chords.js";
import { linesLimit, slidesBefore, slidesFromLyrics } from "../songImport.js";
import { withoutPartRows } from "../songParts.js";
import { savedMarks, startsFromLines } from "./lyricSync.js";

const isRepeat = (row) => sungRow(row) !== row;
const rowsOf = (s) => String(s?.text ?? "").split("\n");
const SUNG = "\u0001"; // stands for a repeat in the split, whatever it says

export function readSaved(song) {
    const saved = withoutPartRows(song);
    const lyrics = String(song?.lyrics ?? "");
    if (!lyrics.includes("//")) return saved;
    const rows = lyrics.replace(/\r\n?/g, "\n").split("\n");
    if (!Array.isArray(saved?.slides) || !saved.slides.length || !rows.some(isRepeat)) return saved;
    const lines = linesLimit(song.lines_per_slide);
    const as = (row) => rows.map((r) => (isRepeat(r) ? row : r)).join("\n");
    // Its slides are the lyrics split without those rows (today, or as they
    // were split when it was saved): split again, each time on its own line.
    const split = [slidesFromLyrics, slidesBefore].find((cut) => {
        const then = cut(as("// x"), { lines });
        return then.length === saved.slides.length && then.every((s, i) => s.text === saved.slides[i]?.text);
    });
    // Else they have them as they were typed (0.2.34 and older), or were made
    // apart from the lyrics.
    if (!split) return { ...saved, slides: saved.slides.map((s) => (rowsOf(s).some(isRepeat) ? { ...s, text: rowsOf(s).map((r) => (isRepeat(r) ? stripNote(r) : r)).join("\n") } : s)) };
    const marks = savedMarks(saved.slides, saved.line_starts);
    const slideOf = saved.slides.flatMap((s) => rowsOf(s).map((_, k) => (k ? null : s))); // by row: the slide it opens
    const lineStarts = [];
    let at = 0;
    const same = split(as(SUNG), { lines });
    // The parts with no lyrics that have words now ("[Introdução]" over
    // "//Ô, ô//" alone was a silent slide): their time is the first row's.
    const silent = (list) => list.filter((s) => !s.text).length;
    let parts = silent(saved.slides) - silent(same);
    const slides = split(rows.join("\n"), { lines, chorded: true }).map((s, i) => {
        let was = null;
        for (const [k, row] of rowsOf(same[i]).entries()) {
            const old = slideOf[at];
            const part = parts > 0 && !k && row === SUNG && old && !old.text && (old.label || "") === s.label;
            if (row === SUNG && !part) { lineStarts.push(null); continue; }
            if (part) parts -= 1;
            lineStarts.push(marks[at] ?? null);
            was = was || old;
            at += 1;
        }
        return { ...s, ...(was?.duration > 0 ? { duration: was.duration } : {}) };
    });
    const starts = startsFromLines(slides, lineStarts);
    return { ...saved, slides: slides.map((s, i) => (Number.isFinite(starts[i]) ? { ...s, start: starts[i] } : s)), line_starts: lineStarts };
}
