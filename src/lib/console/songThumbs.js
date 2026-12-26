// The Editor de música's slide previews (SongEditor.jsx): one live state per
// slide, from the song's one document. A slide whose drawing did not change
// keeps the very object it had, so its preview (a React.memo) is not drawn
// again: typing one letter redrew, and measured, every slide of the song
// (audit 2026-12-22, PERF-017). Pure, tested (songThumbs.test.mjs).
import { frameState } from "./lyricVideo.js";

const keys = new WeakMap(); // a frame -> what it draws

// `before`: the frames drawn last.
export function thumbFrames(doc, chords, before = []) {
    if (!doc?.content) return [];
    const { content, ...screen } = doc;
    // What the lyrics drive without being drawn: the times and the follow.
    const { slides, stage, follow: _f, starts: _s, ends: _e, intro: _i, index: _n, ...look } = content;
    // In Karaokê the neighbours' lines are drawn round the slide's own, faint: at
    // most two, so two slides away; and a repeated slide's own first line again.
    const kara = !chords && stage?.karaoke;
    const near = !kara ? null : slides.map((s, i) => [s.text, kara.at?.[i]?.length, s.again?.length]);
    const all = JSON.stringify([screen, look, chords, kara && [kara.n, kara.notes]]);
    return (slides || []).map((slide, i) => {
        const { start: _start, duration: _duration, again: _again, ...drawn } = slide;
        const twin = stage?.chordedSlides?.[i]; // the text itself when it has no chords
        const key = all + JSON.stringify([drawn, twin && twin !== slide.text ? twin : null, near?.slice(Math.max(0, i - 2), i + 3)]);
        if (before[i] && keys.get(before[i]) === key) return before[i];
        const frame = { ...doc, content: { ...frameState(doc, i).content, ...(chords ? { show: { chords: true, labels: true } } : {}) } };
        keys.set(frame, key);
        return frame;
    });
}
