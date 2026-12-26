// The count on the Palco (owner 2026-12-26, request 5): when each repetition
// of a slide with //5x under it comes, from the marks of Marcar os tempos
// (Song.repeat_starts). songContent puts them on the slide it sends (`again`,
// from the 2nd time on) and every screen counts by itself (timesLeft,
// shared/live-state.mjs). Pure, tested (repeatTimes.test.mjs). Console only.
import { sameTime } from "./lyricSync.js";
import { countOf, withoutCount } from "./slideSource.js";
import { listOf, isPlain } from "../rowShape.js";

const isMark = (v) => Number.isFinite(v);
const cent = (v) => Math.round(v * 100) / 100;

// The repetitions of a slide that comes in at `of` and is sung `count` times,
// the ones with no mark estimated: a gap between two marks is shared; after
// the last mark they keep the marked pace, squeezed before `end` (when the
// slide leaves) only when they would not fit. A mark out of order, or past
// `end`, is no mark. -> count - 1 times, or null: none marked, nothing counts.
export function repeatTimes({ of, again = [], count = 0, end = Infinity } = {}) {
    const at = [of];
    let last = 0; // the last one marked
    for (let i = 1; i < count; i++) {
        const v = again[i - 1];
        if (!isMark(v) || v <= at[last] || v >= end) { at.push(null); continue; }
        const step = (v - at[last]) / (i - last);
        for (let k = last + 1; k < i; k++) at[k] = at[last] + step * (k - last);
        at.push(v);
        last = i;
    }
    if (!last) return null;
    const pace = Math.min((at[last] - of) / last, (end - at[last]) / (count - last));
    for (let k = last + 1; k < count; k++) at[k] = at[last] + pace * (k - last);
    return at.slice(1).map(cent);
}

// A song's slides and their chorded twins (songSlidesFor) with the repetitions
// it has marked. The count is the lyrics' own, the note under the slide; the
// entry is the one with the slide's own time (`of`): a slide moved or a file
// swapped elsewhere has none, and its 5x stands still. The note leaves the
// twin of a slide that counts, so the number never shows twice. `end`: where
// the song ends (its Fim, else its length).
export function withRepeats({ slides, chordedSlides }, stored, end = Infinity) {
    const entries = listOf(stored).filter(isPlain);
    const twins = chordedSlides && [...chordedSlides];
    const out = slides.map((s, i) => {
        const entry = twins && entries.find((r) => sameTime(r.of, s.start));
        const count = entry ? countOf(twins[i]) : 0;
        const next = slides.slice(i + 1).find((x) => x.start > s.start);
        const again = count > 1 ? repeatTimes({ of: s.start, again: listOf(entry.again), count, end: next?.start ?? end }) : null;
        if (!again) return s;
        twins[i] = withoutCount(twins[i]);
        return { ...s, again };
    });
    return { slides: out, chordedSlides: twins };
}
