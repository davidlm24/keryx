// The Editor de música's draft: how the marks and the slides' own seconds go
// with the lyrics while they are being edited, and the "2 / 4 linhas" pick
// with its Desfazer (SongEditor.jsx). Pure, tested (songDraft.test.mjs).
// Console only.
//
// Everything is worked out from ONE baseline — the lyrics and the marks as
// the song was opened — to the lyrics as they read now (audit 2026-12-22,
// DEZ-304). It was from one keystroke to the next, so what a step dropped was
// gone for good: a marked line deleted and typed again, or a stanza deleted
// and brought back with Ctrl+Z, lost its time without a word.
import { linesLimit, reflowLyrics, slidesFromLyrics } from "../songImport.js";
import { remapMarks, slideFirstLines, linesFromStarts, fitMarks, lineCount, markedCount } from "./lyricSync.js";
import { songBase, lineMarksOf, readsLyrics, rowsToLines, secondsOf } from "./songMarks.js";

const unCR = (s) => String(s ?? "").replace(/\r\n?/g, "\n");

// The baseline of a song as it is stored: per sung line of its lyrics, the
// time (`starts`) and, Por tempo, its slide's own seconds (`secs`), both on
// each slide's first line; `firsts`, where its slides begin. `rows`: the same
// by the rows of the saved slides, when those do not read the lyrics line for
// line (rowsToLines) — what holds until the letter is split again; `lost`:
// the marks that found no line then.
export function openMarks(song) {
    const lyrics = unCR(song?.lyrics);
    const slides = songBase(song);
    const starts = fitMarks(lineMarksOf(song, slides), lineCount(slides));
    const secs = linesFromStarts(slides, secondsOf(song, slides));
    if (readsLyrics(slides, lyrics)) return { lyrics, starts, secs, firsts: slideFirstLines(slides), rows: null, lost: 0 };
    const onLines = rowsToLines(slides, lyrics, starts);
    return {
        lyrics,
        starts: onLines,
        secs: rowsToLines(slides, lyrics, secs),
        firsts: slideFirstLines(slidesFromLyrics(lyrics, { lines: linesLimit(song?.lines_per_slide) })),
        rows: { starts, secs },
        lost: Math.max(0, markedCount(starts) - markedCount(onLines)),
    };
}

// The marks and the seconds for the lyrics as they read now.
export function carryMarks(base, lyrics) {
    if (!base) return { starts: [], secs: [] };
    const now = unCR(lyrics);
    return { starts: remapMarks(base.lyrics, now, base.starts, base.firsts), secs: remapMarks(base.lyrics, now, base.secs, base.firsts) };
}

// A recovered draft's baseline (one written before there was any: its marks
// by line and its seconds by slide, on the lyrics it holds).
export function draftMarks(d) {
    if (d.marks) return d.marks;
    const lyrics = unCR(d.song?.lyrics);
    const slides = slidesFromLyrics(lyrics, { lines: linesLimit(d.split) });
    return { lyrics, starts: fitMarks(d.lineStarts, lineCount(slides)), secs: linesFromStarts(slides, d.secs), firsts: slideFirstLines(slides), rows: null, lost: 0 };
}

export const lostWords = (n) => `${n === 1 ? "1 tempo marcado não achou o seu slide" : `${n} tempos marcados não acharam o seu slide`} na letra: confira em Sincronizar.`;

// Estrofe / 2 / 4 linhas / Outro (owner 2026-11-10): the lyrics rewritten as
// the slides read. `reflow` = { from, to }: while the text is still what the
// last pick wrote, another pick starts from the text before it. state:
// { lyrics, split, resplit, reflow } -> the next one, or null (nothing to do).
export function pickLines(state, n) {
    const split = linesLimit(n);
    if (split === state.split && state.resplit) return null;
    const now = state.lyrics || "";
    const source = state.reflow?.to === now ? state.reflow.from : now;
    const lyrics = split > 0 ? reflowLyrics(source, split) : source;
    const reflow = lyrics === now ? state.reflow : lyrics === source ? null : { from: source, to: lyrics };
    return { lyrics, split, resplit: true, reflow };
}

// Its Desfazer: all of the state before the pick, or null when the text was
// edited since (it would erase what was typed). The marks and the seconds
// come back by themselves: they are read from the baseline.
export const undoPick = (before, after, lyricsNow) => (lyricsNow === after.lyrics ? before : null);
