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

test("the slide itself, never the introduction a marked song opens with", () => {
    const doc = docOf(LYRICS, { starts: [8, 12, 16], audio_url: "keryx-media://a.mp3", follow_mode: "marks" });
    for (const f of thumbFrames(doc, false)) assert.equal(f.content.intro, undefined);
    assert.deepEqual(thumbFrames(null, false), []);
});
