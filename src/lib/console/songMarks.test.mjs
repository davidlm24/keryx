import test from "node:test";
import assert from "node:assert/strict";
import { songBase, lineMarksOf, linesMarkedOf, syncProps, syncInputFor, marksPatch } from "./songMarks.js";
import { slidesToSave, editSlide } from "./slideEdit.js";
import { slidesFromLyrics } from "../songImport.js";

const LYRICS = "[Verso]\nPrimeira linha\nSegunda linha\n\n[Refrão]\nEste é o refrão\nCantado por todos\n\nTerceira linha\nQuarta linha";
const saved = (lyrics = LYRICS, lines = 0) => slidesToSave(slidesFromLyrics(lyrics, { lines, chorded: true }));
const song = (extra = {}) => ({ id: "s1", title: "Hino de exemplo", artist: "Coral", lyrics: LYRICS, lines_per_slide: 0, slides: saved(), ...extra });
// Marked, as a save writes it: the slides' starts beside the lines'.
const marked = (extra) => ({ ...song(extra), slides: saved().map((s, i) => (extra.line_starts[i * 2] === null ? s : { ...s, start: extra.line_starts[i * 2] })) });

test("the page's props for a saved song: its lines, its slides as groups, its marks by line", () => {
    const p = syncInputFor(marked({ line_starts: [12, null, 21, null, 38, null], end_at: 60, end_fade: 2, start_at: 3, intro_mode: "title" }), { duration: 90, media: "http://x/v.mp4" });
    assert.equal(p.title, "Hino de exemplo");
    assert.equal(p.lines.length, 6);
    assert.deepEqual(p.groups.map((g) => g.first), [0, 2, 4]);
    assert.equal(p.groups[1].label, "Refrão");
    assert.deepEqual(p.starts, [12, null, 21, null, 38, null]);
    assert.equal(p.canInsert, true);
    assert.deepEqual([p.start, p.end, p.endFade, p.introMode, p.duration, p.media], [3, 60, 2, "title", 90, "http://x/v.mp4"]);
});

test("a song with no saved slides is split from its lyrics; old per-slide marks go to each slide's first line", () => {
    const fresh = song({ slides: [] });
    assert.equal(songBase(fresh).length, 3);
    const old = song({ slides: saved().map((s, i) => ({ ...s, start: [5, 10, 15][i] })) });
    assert.deepEqual(lineMarksOf(old), [5, null, 10, null, 15, null]);
    assert.deepEqual(syncInputFor(old).starts, [5, null, 10, null, 15, null]);
});

test("the editor's draft gives the same props through syncProps", () => {
    const s = marked({ line_starts: [1, null, 2, null, null, null] });
    const viaDraft = syncProps({ title: s.title, artist: s.artist, slides: s.slides, lineStarts: s.line_starts, lyrics: s.lyrics, media: "", duration: null });
    const viaSong = syncInputFor(s, { media: "" });
    assert.deepEqual(viaDraft, viaSong);
});

test("the marks are written on the lines and on the slides", () => {
    const patch = marksPatch(song(), [12, null, 21.456, null, null, null], null, { total: 90 });
    assert.deepEqual(patch.line_starts, [12, null, 21.456, null, null, null]);
    assert.deepEqual(patch.slides.map((s) => s.start), [12, 21.46, undefined]);
    assert.equal(patch.slides[0].duration, 9.46, "up to the next mark");
    assert.equal(patch.slides[1].duration, 68.54, "the last marked one up to the length");
    assert.equal("lyrics" in patch, false);
    assert.equal("end_at" in patch, false, "only what the page gave back");
});

test("no mark left: line_starts is empty and no slide has a start", () => {
    const patch = marksPatch(song({ line_starts: [1, null, 2, null, 3, null] }), [null, null, null, null, null, null]);
    assert.deepEqual(patch.line_starts, []);
    assert.ok(patch.slides.every((s) => !("start" in s)));
});

test("a part with no lyrics inserted on the page goes into the lyrics, every mark on its line", () => {
    // After slide 1 (before sung line 2): the page's marks already count its line.
    const patch = marksPatch(song(), [12, null, null, 21, null, 38, null], { parts: [{ before: 2, label: "Ministração" }] });
    assert.match(patch.lyrics, /\[Ministração\]/);
    assert.equal(patch.slides.length, 4);
    assert.equal(patch.slides[1].text, "", "a slide with no text");
    assert.deepEqual(patch.slides.map((s) => s.start), [12, undefined, 21, 38]);
    assert.equal(patch.line_starts.length, 7);
});

test("one-slide lyrics split on the page: the lyrics are rewritten and the split saved", () => {
    const one = "Linha um\nLinha dois\nLinha três\nLinha quatro\nLinha cinco\nLinha seis";
    const s = song({ lyrics: one, slides: saved(one) });
    assert.equal(s.slides.length, 1);
    const patch = marksPatch(s, [4, null, 9, null, 15, null], { split: 2 });
    assert.equal(patch.lines_per_slide, 2);
    assert.equal(patch.slides.length, 3);
    assert.deepEqual(patch.slides.map((x) => x.start), [4, 9, 15]);
    assert.equal(patch.lyrics.split(/\n\s*\n/).length, 3);
});

test("the cut, the introduction and how the video plays ride only when given", () => {
    const patch = marksPatch(song(), [1, null, 2, null, 3, null], { start_at: 3, end_at: 42, end_fade: 2.5, intro_mode: "slide", playback_mode: "video", other: 1 });
    assert.deepEqual([patch.start_at, patch.end_at, patch.end_fade, patch.intro_mode, patch.playback_mode], [3, 42, 2.5, "slide", "video"]);
    assert.equal("other" in patch, false);
    const cleared = marksPatch(song({ end_at: 42 }), [1, null, 2, null, 3, null], { end_at: null, start_at: null });
    assert.equal(cleared.end_at, null, "a Fim taken off is written");
    assert.equal(cleared.start_at, null);
});

test("Por tempo keeps each slide's own seconds", () => {
    const timed = song({ follow_mode: "time", slides: saved().map((s, i) => ({ ...s, ...(i === 1 ? { duration: 12 } : {}) })) });
    const patch = marksPatch(timed, [1, null, null, null, null, null]);
    assert.equal(patch.slides[1].duration, 12);
    assert.equal(patch.slides[0].start, 1);
});

test("line_starts keeps one entry per line of the slides saved", () => {
    assert.deepEqual(linesMarkedOf([1, 2, 3, 4, 5, 6, 7, 8], saved()), [1, 2, 3, 4, 5, 6]);
    assert.deepEqual(linesMarkedOf([], saved()), []);
});

test("switching to timed advance does not reuse mark intervals as overrides", () => {
    const marked = song({ slides: saved().map((s) => ({ ...s, duration: 35 })) });
    const patch = marksPatch(marked, [1, null, 2, null, 3, null], { follow_mode: "time", slide_seconds: 7 });
    assert.equal(patch.follow_mode, "time");
    assert.equal(patch.slide_seconds, 7);
    assert.ok(patch.slides.every((s) => !s.duration));
    const withException = marksPatch(marked, patch.line_starts, { follow_mode: "time", durations: [null, 8, null] });
    assert.equal(withException.slides[1].duration, 8);
    assert.deepEqual(withException.line_starts, patch.line_starts);
});

test("times marked again where line_starts is not known are the ones read: the screens follow the slides", () => {
    const at = (starts, lyrics = LYRICS) => saved(lyrics).map((x, i) => (starts[i] === null ? x : { ...x, start: starts[i] }));
    // KERYX up to 0.2.29 writes slides[].start alone; the lines' times stay as they were.
    const again = song({ slides: at([15, 25, 35]), line_starts: [10, null, 20, null, 30, null] });
    assert.deepEqual(lineMarksOf(again), [15, null, 25, null, 35, null]);
    const { patch } = editSlide(again, 2, "Terceira linha nova\nQuarta linha");
    assert.deepEqual(patch.slides.map((x) => x.start), [15, 25, 35], "one word corrected moves no time");
    // A line more in the first part.
    const longer = LYRICS.replace("Segunda linha", "Segunda linha\nMais uma");
    assert.deepEqual(lineMarksOf(song({ lyrics: longer, slides: at([10, 20, 30], longer), line_starts: [10, null, 20, null, 30, null] })), [10, null, null, 20, null, 30, null]);
    // Every mark taken off there.
    assert.deepEqual(lineMarksOf(song({ line_starts: [10, null, 20, null, 30, null] })), Array(6).fill(null));
});

test("the lines' own times stay while they agree with the slides, a hundredth rounded or a song with no saved slides included", () => {
    const lines = [12.004, 13.5, 21.456, null, null, 40];
    const now = song({ line_starts: lines, slides: saved().map((x, i) => ({ ...x, start: [12, 21.46, 40][i] })) });
    assert.deepEqual(lineMarksOf(now), lines);
    assert.deepEqual(lineMarksOf(song({ slides: [], line_starts: lines })), lines);
});
