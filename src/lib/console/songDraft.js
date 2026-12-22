// The Editor de música's draft: how the marks and the slides' own seconds go
// with the lyrics while they are being edited, and the "2 / 4 linhas" pick
// with its Desfazer (SongEditor.jsx). Pure, tested (songDraft.test.mjs).
// Console only.
//
// The marks never leave ONE baseline, the lyrics and the marks as the song was
// opened: what changes with each edit is which of its lines each line is now
// (audit 2026-12-22, DEZ-304). They were handed from one keystroke to the
// next, so what a step dropped was gone for good: a marked line deleted and
// typed again, or a stanza deleted and brought back with Ctrl+Z, lost its
// time without a word.
import { linesLimit, reflowLyrics, slidesFromLyrics, sungLines } from "../songImport.js";
import { remapMarks, placeMarks, sungKeys, slideFirstLines, linesFromStarts, fitMarks, lineCount, markedCount } from "./lyricSync.js";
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

// The baseline after one more change of the lyrics (every keystroke): `now` =
// { lyrics, from }, each line's own line in the baseline (null: a new one).
// From the text just before, so a line rewritten stays itself whatever is
// added around it later; and a line that was gone and is back, by its text
// and in its order, is itself again.
export function followLyrics(base, lyrics) {
    const next = unCR(lyrics);
    const own = () => sungLines(base.lyrics).map((_, i) => i);
    const was = base.now || { lyrics: base.lyrics, from: own() };
    if (was.lyrics === next) return base;
    const from = remapMarks(was.lyrics, next, was.from);
    const back = remapMarks(base.lyrics, next, own());
    const keys = [sungKeys(base.lyrics), sungKeys(next)];
    let last = -1; // the baseline's line taken last
    from.forEach((i, j) => {
        if (i !== null) { last = i; return; }
        const b = back[j];
        const after = from.slice(j).find((x) => x !== null) ?? Infinity;
        if (b !== null && b > last && b < after && keys[0][b] === keys[1][j]) { from[j] = b; last = b; }
    });
    return { ...base, now: { lyrics: next, from } };
}

// The marks and the seconds for the lyrics as they read now.
export function carryMarks(base, lyrics) {
    if (!base) return { starts: [], secs: [] };
    const { now } = followLyrics(base, lyrics);
    return now ? { starts: placeMarks(now.from, base.starts, base.firsts), secs: placeMarks(now.from, base.secs, base.firsts) } : { starts: base.starts, secs: base.secs };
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
