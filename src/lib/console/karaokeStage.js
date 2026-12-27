// What a song in Karaokê (Song.karaoke: "1", "2" or "all") tells the screens,
// owner 2026-12-26 (request 4): content.stage.karaoke = { n, at, notes }.
//   n      the lines lit at a time, 0 = the stanza
//   at     for each slide, the second each of its lines comes, the first time it
//          is sung, the ones with no mark estimated; left out when nothing leads.
//          One time alone: the slide lights whole
//   notes  the slides that show ♪ ♪ ♪: an introduction, an instrumental, a solo
//          or an interlude with words still to come
// Pure, tested (karaokeStage.test.mjs). Console only: the screens read it with
// src/lib/karaoke.js.
import { isNoLyrics } from "../songParts.js";
import { hasWords } from "../karaoke.js";
import { savedMarks, slideFirstLines } from "./lyricSync.js";
import { countOf } from "./slideSource.js";

const isMark = (v) => Number.isFinite(v);
const cent = (v) => Math.round(v * 100) / 100;

export const KARAOKE_LINES = { 1: 1, 2: 2, all: 0 };
// The longest a line with no mark lasts: an interlude never holds one.
export const LINE_SECONDS = 8;

// The lines of one slide: the first at the slide's own time, a marked one at its
// mark (out of order, or past the slide's end, it is no mark), the others sharing
// the time between two known ones. `end` null: at `pace` seconds a line.
export function lineTimes({ start, end = null, marks = [], count, pace = LINE_SECONDS }) {
    const known = [[0, start]];
    for (let i = 1; i < count; i++) {
        if (isMark(marks[i]) && marks[i] > known[known.length - 1][1] && (end === null || marks[i] < end)) known.push([i, marks[i]]);
    }
    const out = [];
    known.forEach(([i, t], n) => {
        const [to, until] = known[n + 1] || [count, end];
        const step = until === null ? Math.min(LINE_SECONDS, pace) : Math.min(LINE_SECONDS, (until - t) / (to - i));
        for (let k = i; k < to; k++) out[k] = cent(t + step * (k - i));
    });
    return out;
}

// Each slide's last line with a mark before the next slide's (null: none), for a song
// that lights line by line or in pairs: a slide with no time comes in after it
// (followStarts), or it would take the screens before the lines marked were sung.
export function lastLines(song, slides) {
    if (!(KARAOKE_LINES[song?.karaoke] > 0)) return null;
    const marks = savedMarks(slides, song.line_starts);
    const firsts = slideFirstLines(slides);
    return slides.map((s, i) => {
        const next = slides.slice(i + 1).find((x) => x.start > s.start)?.start ?? Infinity;
        const mine = marks.slice(firsts[i], firsts[i + 1]).filter((v) => isMark(v) && v > s.start && v < next);
        return mine.length ? Math.max(...mine) : null;
    });
}

// `slides`: as they go on air, every start filled in and the repetitions on them
// (withFollowStarts, withRepeats); `marked`: the same ones with their marks alone;
// `length`: the song's, or its Fim.
export function karaokeStage(song, { slides, marked = slides, chordedSlides = null, follow = null, length = null }) {
    const n = KARAOKE_LINES[song?.karaoke];
    if (n === undefined || !(slides || []).some(hasWords)) return null;
    const lastWords = slides.reduce((last, s, i) => (hasWords(s) ? i : last), -1);
    const notes = slides.flatMap((s, i) => (i < lastWords && !hasWords(s) && isNoLyrics(s.label) && !/^\s*ministra/i.test(s.label) ? [i] : []));
    if (!follow) return { n, notes };
    // Por tempo has a clock of its own: the marks are the file's.
    const marks = follow.source === "time" ? [] : savedMarks(marked, song.line_starts);
    const firsts = slideFirstLines(marked);
    const rows = slides.map((s) => String(s.text || "").split("\n").length);
    const ends = slides.map((s, i) => {
        if (!isMark(s.start)) return null;
        if (s.again?.length) return s.again[0];
        const next = slides.slice(i + 1).find((x) => x.start > s.start);
        return next ? next.start : length > s.start ? length : null;
    });
    // The song's own pace, for a slide nobody says where it ends.
    let time = 0, lines = 0;
    slides.forEach((s, i) => { if (hasWords(s) && ends[i] !== null) { time += Math.min(ends[i] - s.start, LINE_SECONDS * rows[i]); lines += rows[i]; } });
    const at = slides.map((s, i) => {
        if (!isMark(s.start)) return [];
        // Sung several times with no repetition marked: nobody knows which line.
        if (!hasWords(s) || (countOf(chordedSlides?.[i] || "") > 1 && !s.again?.length)) return [s.start];
        return lineTimes({ start: s.start, end: ends[i], marks: marks.slice(firsts[i], firsts[i] + rows[i]), count: rows[i], pace: lines ? time / lines : LINE_SECONDS });
    });
    return { n, at, notes };
}
