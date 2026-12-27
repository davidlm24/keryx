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
import { linesLimit, slidesFromLyrics, sungLines } from "../songImport.js";
import { remapMarks, placeMarks, startsFromLines, sungKeys, slideFirstLines, linesFromStarts, fitMarks, lineCount, markedCount } from "./lyricSync.js";
import { marksWithoutNames } from "../songParts.js";
import { readSaved } from "./songRepeats.js";
import { reflowCounted } from "./slideCount.js";
import { songBase, lineMarksOf, readsLyrics, rowsToLines, secondsOf, splitsAgain } from "./songMarks.js";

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
    const starts = fitMarks(lineMarksOf(song), lineCount(slides));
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

// A stored song as the editor opens it: its slides with no part's name as a
// row of theirs (readSaved), its baseline, and whether it shows the
// lyrics split now (`resplit`) or the saved slides. What Salvar compares is
// the row as it was read, never this `song` (songRevision).
export function songToEdit(saved) {
    return { song: readSaved(saved), marks: openMarks(saved), resplit: splitsAgain(saved) };
}

// The baseline after one more change of the lyrics (every keystroke): `now` =
// { lyrics, from }, each line's own line in the baseline (null: a new one).
// From the text just before, so a line rewritten stays itself whatever is
// added around it later; and a line that was gone and is back, by its text
// and in its order, is itself again; the lyrics as opened are all themselves.
export function followLyrics(base, lyrics) {
    const next = unCR(lyrics);
    const own = () => sungLines(base.lyrics).map((_, i) => i);
    const was = base.now || { lyrics: base.lyrics, from: own() };
    if (was.lyrics === next) return base;
    const keys = [sungKeys(base.lyrics), sungKeys(next)];
    if (keys[0].join("\n") === keys[1].join("\n")) return { ...base, now: { lyrics: next, from: own() } };
    const from = remapMarks(was.lyrics, next, was.from);
    const back = remapMarks(base.lyrics, next, own());
    let last = -1; // the baseline's line taken last
    from.forEach((i, j) => {
        if (i !== null) { last = i; return; }
        const b = back[j];
        const after = from.slice(j).find((x) => x !== null) ?? Infinity;
        if (b !== null && b > last && b < after && keys[0][b] === keys[1][j]) { from[j] = b; last = b; }
    });
    return { ...base, now: { lyrics: next, from } };
}

// A slide typed again from nothing (all of it deleted first) has no line of
// its own left: one made only of new lines, where a slide of the baseline is
// gone whole, takes that one's lines, in order, as one typed over does. Only
// lent, each time it is read: the old slide pasted back is itself again.
function lent({ lyrics, from }, base, lines) {
    const held = new Set(from.filter((i) => i !== null));
    const firsts = slideFirstLines(slidesFromLyrics(lyrics, { lines }));
    const slides = (list, total) => list.map((first, s) => ({ first, end: list[s + 1] ?? total }));
    const gone = slides(base.firsts, sungLines(base.lyrics).length).filter(({ first, end }) => { for (let i = first; i < end; i++) if (held.has(i)) return false; return true; });
    if (!gone.length) return from;
    const out = from.slice();
    let last = -1; // the baseline's line before this slide
    for (const { first, end } of slides(firsts, from.length)) {
        const own = from.slice(first, end).filter((i) => i !== null);
        if (own.length) { last = own[own.length - 1]; continue; }
        const after = from.slice(end).find((i) => i !== null) ?? Infinity;
        const old = gone.find((g) => g.first > last && g.first < after);
        if (!old) continue;
        for (let i = 0; i < Math.min(end - first, old.end - old.first); i++) out[first + i] = old.first + i;
        last = old.end - 1;
    }
    return out;
}

// The marks and the seconds for the lyrics as they read now, cut by `lines`.
export function carryMarks(base, lyrics, lines = 0) {
    if (!base) return { starts: [], secs: [] };
    const { now } = followLyrics(base, lyrics);
    if (!now) return { starts: base.starts, secs: base.secs };
    const from = lent(now, base, lines);
    return { starts: placeMarks(from, base.starts, base.firsts), secs: placeMarks(from, base.secs, base.firsts) };
}

// A recovered draft as the editor opens it, as songToEdit. One written before
// there was a baseline has its marks by line and its seconds by slide: still
// on its saved slides it is read as a stored song, else on the lyrics it
// holds (their lines counted without the names inside a stanza).
export function draftToEdit(d) {
    if (d.marks) return { song: d.song, marks: d.marks, resplit: d.resplit };
    if (!d.resplit && d.song?.slides?.length) {
        // Its marks are the lines': the slides still carry the times of the
        // last Salvar, which a stored song is read by (savedMarks).
        const at = d.lineStarts?.length ? startsFromLines(d.song.slides, d.lineStarts) : null;
        const slides = at ? d.song.slides.map((s, k) => ({ ...s, start: at[k] ?? undefined })) : d.song.slides;
        return songToEdit({ ...d.song, slides, line_starts: d.lineStarts, lines_per_slide: d.split });
    }
    const lyrics = unCR(d.song?.lyrics);
    const slides = slidesFromLyrics(lyrics, { lines: linesLimit(d.split) });
    const starts = fitMarks(marksWithoutNames(lyrics, d.lineStarts || []), lineCount(slides));
    return { song: d.song, marks: { lyrics, starts, secs: linesFromStarts(slides, d.secs), firsts: slideFirstLines(slides), rows: null, lost: 0 }, resplit: true };
}

export const lostWords = (n) => `${n === 1 ? "1 tempo marcado não achou o seu slide" : `${n} tempos marcados não acharam o seu slide`} na letra: confira em Marcar os tempos.`;

// Estrofe / 2 / 4 linhas / Outro (owner 2026-11-10): the lyrics rewritten as
// the slides read. `reflow` = { from, to }: while the text is still what the
// last pick wrote, another pick starts from the text before it. state:
// { lyrics, split, resplit, reflow } -> the next one, or null (nothing to do).
// `turned`: the counts ("//5x") of the stanzas it cut, notes from there on.
export function pickLines(state, n) {
    const split = linesLimit(n);
    if (split === state.split && state.resplit) return null;
    const now = state.lyrics || "";
    const source = state.reflow?.to === now ? state.reflow.from : now;
    const { lyrics, turned } = split > 0 ? reflowCounted(source, split) : { lyrics: source, turned: [] };
    const reflow = lyrics === now ? state.reflow : lyrics === source ? null : { from: source, to: lyrics };
    return { lyrics, split, resplit: true, reflow, turned };
}

// Its Desfazer: all of the state before the pick, or null when the text was
// edited since (it would erase what was typed). The marks and the seconds
// come back by themselves: they are read from the baseline.
export const undoPick = (before, after, lyricsNow) => (lyricsNow === after.lyrics ? before : null);
