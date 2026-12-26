import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { lineTimes, karaokeStage } from "./karaokeStage.js";
import { songContent } from "./content.js";
import { applyOp, emptyState } from "../../../shared/live-state.mjs";

const lyrics = "[Estrofe 1]\nl1\nl2\nl3\n\n[Instrumental]\n\n[Refrão]\nr1\nr2\n// 3x\n\n[Ministração]\n\n[Ponte]\np1\n\n[Solo]";
const base = {
    id: "s1", title: "Canção de exemplo", lyrics, audio_url: "keryx-media://a.mp3", duration: 100, karaoke: "1",
    slides: [{ text: "l1\nl2\nl3", label: "Estrofe 1", start: 10 }, { text: "", label: "Instrumental", start: 22 }, { text: "r1\nr2", label: "Refrão", start: 30 }, { text: "", label: "Ministração", start: 60 }, { text: "p1", label: "Ponte", start: 70 }, { text: "", label: "Solo" }],
    line_starts: [10, 13, null, 22, 30, 33, 60, 70, null],
};
const kara = (more) => songContent({ ...base, ...more }).stage.karaoke;

test("a line with no mark shares the time between the known ones, at most 8 s", () => {
    assert.deepEqual(lineTimes({ start: 10, end: 22, count: 3 }), [10, 14, 18]);
    assert.deepEqual(lineTimes({ start: 10, end: 30, marks: [10, null, 14, null], count: 4 }), [10, 12, 14, 22]);
    assert.deepEqual(lineTimes({ start: 10, end: 90, count: 3 }), [10, 18, 26]);
    assert.deepEqual(lineTimes({ start: 10, end: null, pace: 3, count: 3 }), [10, 13, 16]);
    // Out of order, or past the slide's end, it is no mark.
    assert.deepEqual(lineTimes({ start: 10, end: 22, marks: [10, 9, 25], count: 3 }), [10, 14, 18]);
});

test("a song says to the screens how many lines light, when, and which slides show the notes", () => {
    assert.deepEqual(kara(), { n: 1, at: [[10, 13, 17.5], [22], [30], [60], [70], []], notes: [1] });
    assert.equal(kara({ karaoke: "2" }).n, 2);
    assert.equal(kara({ karaoke: "all" }).n, 0);
    for (const karaoke of ["", undefined, "3"]) assert.equal("karaoke" in songContent({ ...base, karaoke }).stage, false);
    // The Ministração and what comes after the last words are only the background.
});

test("a repeated stanza: whole with no repetition marked, line by line once one is", () => {
    const c = songContent({ ...base, repeat_starts: [{ of: 30, again: [38, 46] }] });
    assert.deepEqual(c.slides[2].again, [38, 46]);
    assert.deepEqual(c.stage.karaoke.at[2], [30, 33]);
    // The lines of the first time come before the second one.
    assert.deepEqual(songContent({ ...base, line_starts: [], repeat_starts: [{ of: 30, again: [36, 42] }] }).stage.karaoke.at[2], [30, 33]);
});

test("nothing leading: no times at all; Por tempo shares each slide's own", () => {
    assert.deepEqual(kara({ follow_mode: "off" }), { n: 1, notes: [1] });
    const time = kara({ follow_mode: "time", slide_seconds: 9 });
    assert.deepEqual(time.at[0], [0, 3, 6]);
    assert.deepEqual(time.at[1], [9]);
});

test("it reaches the screens whole, and stays with the song", () => {
    const c = songContent(base);
    let live = applyOp(emptyState(0), "content.show", { ...c, kind: "lyrics" }, 1);
    assert.deepEqual(live.content.stage.karaoke, c.stage.karaoke);
    live = applyOp(live, "content.goTo", { index: 2 }, 2);
    live = applyOp(live, "content.update", { slides: c.slides, stage: c.stage }, 3);
    assert.deepEqual(live.content.stage.karaoke, c.stage.karaoke);
});

test("no words, no Karaokê", () => {
    assert.equal(karaokeStage({ karaoke: "1" }, { slides: [{ text: "", label: "Solo" }] }), null);
});

test("the export says what it does, the drawing of the Palco, the Pastor and the export stays slide by slide", () => {
    const src = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), "utf8");
    assert.match(src("components/console/ExportVideoDialog.jsx"), /KARAOKE_LINES\[song\.karaoke\] !== undefined && <span className="kx-meta">\{KARAOKE_SAYS\}/);
    assert.match(src("pages/RenderPage.jsx"), /<ScreenRenderer state=\{state\} preview fill plain \/>/);
    assert.match(src("components/screen/OutputScreen.jsx"), /<ScreenRenderer fill plain=\{instant\}/);
    const layout = src("components/screen/LayoutRenderer.jsx");
    assert.equal(layout.match(/<ScreenRenderer /g).length, layout.match(/plain=\{(ctx\.)?teacher\}/g).length);
});
