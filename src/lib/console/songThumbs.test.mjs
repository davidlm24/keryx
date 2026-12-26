// node --test src/lib/console/songThumbs.test.mjs   (npm test)
import test from "node:test";
import assert from "node:assert/strict";
import { thumbFrames } from "./songThumbs.js";
import { songContent } from "./content.js";
import { slidesFromLyrics } from "../songImport.js";
import { applyOp, currentSlide, emptyState } from "../../../shared/live-state.mjs";

const docOf = (lyrics, extra = {}, style = {}) => {
    const slides = slidesFromLyrics(lyrics, { chorded: true }).map((s, i) => ({ ...s, start: extra.starts?.[i] ?? null }));
    const content = songContent({ id: "1", title: "Hino", ...extra, lyrics, slides });
    return applyOp(emptyState(5), "content.show", { ...content, style: { ...content.style, ...style }, kind: "lyrics" }, 5);
};
const same = (a, b) => a.map((f, i) => f === b[i]);
const LYRICS = "um\ndois\n\ntrês\nquatro\n\ncinco\nseis";

test("typing in one slide leaves the others' frames as they are (PERF-017)", () => {
    const before = thumbFrames(docOf(LYRICS), false);
    assert.deepEqual(before.map((f) => currentSlide(f.content).text), ["um\ndois", "três\nquatro", "cinco\nseis"]);
    const after = thumbFrames(docOf(LYRICS.replace("quatro", "quatro e")), false, before);
    assert.deepEqual(same(after, before), [true, false, true]);
    assert.equal(currentSlide(after[1].content).text, "três\nquatro e");
    // Nothing changed, or only a time: none is drawn again.
    assert.deepEqual(same(thumbFrames(docOf(LYRICS), false, before), before), [true, true, true]);
    assert.deepEqual(same(thumbFrames(docOf(LYRICS, { starts: [1, 5, 9] }), false, before), before), [true, true, true]);
});

test("what all of them wear draws them all again", () => {
    const before = thumbFrames(docOf(LYRICS), false);
    assert.deepEqual(same(thumbFrames(docOf(LYRICS, { title: "Outro" }), false, before), before), [false, false, false]);
    assert.deepEqual(same(thumbFrames(docOf(LYRICS, {}, { text_color: "#ff0000" }), false, before), before), [false, false, false]);
    const chords = thumbFrames(docOf(LYRICS), true, before);
    assert.deepEqual(same(chords, before), [false, false, false]);
    assert.deepEqual(chords[0].content.show, { chords: true, labels: true });
    // A chord written in one line: that slide alone.
    assert.deepEqual(same(thumbFrames(docOf(LYRICS.replace("cinco", "[G]cinco")), true, chords), chords), [true, true, false]);
});

test("in Karaokê a preview shows its neighbours' lines too, and is drawn again for them", () => {
    const song = (karaoke, lyrics = `${LYRICS}\n\nsete\noito\n\nnove\ndez`, more = {}) => docOf(lyrics, { karaoke, ...more });
    const slides = thumbFrames(song(""), false);
    const one = thumbFrames(song("1"), false, slides);
    assert.deepEqual(same(one, slides), [false, false, false, false, false]);
    assert.equal(one[1].content.stage.karaoke.n, 1);
    assert.deepEqual(same(thumbFrames(song("1"), false, one), one), [true, true, true, true, true]);
    // 1 linha to 2 linhas, and back to Slides.
    assert.ok(same(thumbFrames(song("2"), false, one), one).every((x) => !x));
    assert.ok(same(thumbFrames(song(""), false, one), one).every((x) => !x));
    // One line corrected: the slides that may show it, up to two away.
    const typed = thumbFrames(song("1", `${LYRICS.replace("dois", "dois e")}\n\nsete\noito\n\nnove\ndez`), false, one);
    assert.deepEqual(same(typed, one), [false, false, false, true, true]);
    // A time is not drawn; with the chords on, it is slide by slide.
    const marks = { audio_url: "keryx-media://a.mp3", follow_mode: "marks" };
    const timed = thumbFrames(song("1", undefined, { ...marks, starts: [1, 5, 9, 13, 17] }), false);
    assert.deepEqual(same(thumbFrames(song("1", undefined, { ...marks, starts: [1, 6, 9, 13, 17] }), false, timed), timed), [true, true, true, true, true]);
    const chords = thumbFrames(song("1"), true);
    assert.deepEqual(same(thumbFrames(song("2"), true, chords), chords), [true, true, true, true, true]);
});

test("the slide itself, never the introduction a marked song opens with", () => {
    const doc = docOf(LYRICS, { starts: [8, 12, 16], audio_url: "keryx-media://a.mp3", follow_mode: "marks" });
    for (const f of thumbFrames(doc, false)) assert.equal(f.content.intro, undefined);
    assert.deepEqual(thumbFrames(null, false), []);
});
