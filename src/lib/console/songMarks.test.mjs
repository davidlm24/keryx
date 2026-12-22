import test from "node:test";
import assert from "node:assert/strict";
import { songBase, lineMarksOf, linesMarkedOf, syncProps, syncInputFor, marksPatch, marksOver, marksRevision } from "./songMarks.js";
import { slidesToSave, editSlide } from "./slideEdit.js";
import { slidesFromLyrics } from "../songImport.js";

const LYRICS = "[Verso]\nPrimeira linha\nSegunda linha\n\n[Refrão]\nEste é o refrão\nCantado por todos\n\nTerceira linha\nQuarta linha";
const saved = (lyrics = LYRICS, lines = 0) => slidesToSave(slidesFromLyrics(lyrics, { lines, chorded: true }));
const song = (extra = {}) => ({ id: "s1", title: "Hino de exemplo", artist: "Coral", lyrics: LYRICS, lines_per_slide: 0, slides: saved(), ...extra });

test("the page's props for a saved song: its lines, its slides as groups, its marks by line", () => {
    const p = syncInputFor(song({ line_starts: [12, null, 21, null, 38, null], end_at: 60, end_fade: 2, start_at: 3, intro_mode: "title" }), { duration: 90, media: "http://x/v.mp4" });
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
    const s = song({ line_starts: [1, null, 2, null, null, null] });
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

test("Por tempo: a part inserted or a split keeps each slide's own seconds with it (DEZ-166)", () => {
    const timed = song({ follow_mode: "time", slides: saved().map((s, i) => (i === 2 ? { ...s, duration: 30 } : s)) });
    const patch = marksPatch(timed, [null, null, null, null, null, null, null], { parts: [{ before: 2, label: "Ministração" }] });
    assert.deepEqual(patch.slides.map((s) => s.duration), [undefined, undefined, undefined, 30]);
    const one = "Linha um\nLinha dois\nLinha três\nLinha quatro";
    const whole = song({ lyrics: one, follow_mode: "time", slides: [{ ...saved(one)[0], duration: 12 }] });
    assert.deepEqual(marksPatch(whole, [1, null, 2, null], { split: 2 }).slides.map((s) => s.duration), [12, undefined]);
});

test("slides with rows the lyrics do not count: split on the page, each line keeps its time (DEZ-306)", () => {
    const text = "[Estrofe 1]\na1\na2\na3\na4";
    const s = { id: "s2", title: "Hino", lyrics: text, lines_per_slide: 0, slides: [{ text }] };
    // Marked on the page by the slide's own five rows, in twos: [Estrofe 1] · a1 | a2 · a3 | a4.
    const patch = marksPatch(s, [4, null, 9, null, 15], { split: 2 });
    assert.deepEqual(patch.slides.map((x) => x.text), ["a1\na2", "a3\na4"]);
    assert.deepEqual(patch.line_starts, [4, 9, null, 15]);
});

test("Gravar por cima: marks made on the lyrics as opened go to their lines in the lyrics as saved since (DEZ-305)", () => {
    const four = "a1\na2\n\nb1\nb2\n\nc1\nc2\n\nd1\nd2";
    const opened = song({ lyrics: four, slides: saved(four), line_starts: [1, null, 2, null, 3, null, 4, null] });
    // A line added to the first stanza meanwhile ("Editar este slide…").
    const fresh = { ...opened, ...editSlide(opened, 0, "a1\na2\na3").patch };
    const marks = [10, null, 20, null, 30, null, 40, null];
    const write = (from, to, m, x = null) => { const o = marksOver(from, to, m, x); return marksPatch(to, o.marks, o.extra, { byLine: o.byLine }); };
    const starts = (p) => p.slides.map((s) => [s.text.split("\n")[0], s.start]);
    assert.deepEqual(starts(write(opened, fresh, marks)), [["a1", 10], ["b1", 20], ["c1", 30], ["d1", 40]]);
    // The same song: nothing is moved, whatever its rows.
    assert.deepEqual(marksOver(opened, { ...opened, play_count: 3 }, marks, { split: 2 }), { marks, extra: { split: 2 }, byLine: false });
    // With a part put before the second stanza here, and Por tempo's seconds.
    const withPart = [10, null, null, 20, null, 30, null, 40, null];
    const p = write(opened, fresh, withPart, { parts: [{ before: 2, label: "Ministração" }], follow_mode: "time", durations: [null, 60, null, 12, null] });
    assert.deepEqual(starts(p), [["a1", 10], ["", undefined], ["b1", 20], ["c1", 30], ["d1", 40]]);
    assert.deepEqual(p.slides.map((s) => s.duration), [undefined, 60, undefined, 12, undefined]);
    assert.match(p.lyrics, /a3\n\n\[Ministração\]\n\nb1/);
    // The line the part went before is gone there: before the next one still there.
    const shorter = song({ lyrics: "a1\na2\n\nc1\nc2", slides: saved("a1\na2\n\nc1\nc2") });
    assert.deepEqual(starts(write(opened, shorter, withPart, { parts: [{ before: 2, label: "Solo" }] })), [["a1", 10], ["", undefined], ["c1", 30]]);
});

test("Gravar por cima: slides with rows the lyrics do not count, rewritten by the editor since", () => {
    const text = "[Estrofe 1]\na1\na2\n\n[Estrofe 2]\nb1\nb2";
    const opened = song({ lyrics: text, slides: text.split("\n\n").map((t) => ({ text: t })) });
    const fresh = song({ lyrics: text.replace("b2", "b dois"), slides: saved(text.replace("b2", "b dois")) });
    const o = marksOver(opened, fresh, [5, null, null, 9, null, null]);
    assert.deepEqual(marksPatch(fresh, o.marks, o.extra, { byLine: o.byLine }).slides.map((s) => s.start), [5, 9]);
});

test("what asks before writing the marks over a song: its letter, slides, marks, cut and advance, never its title or a play", () => {
    const s = song({ line_starts: [1, null, 2, null, 3, null] });
    for (const same of [{ play_count: 4, updated_date: "x" }, { title: "Outro" }, { chords: "G" }, { is_favorite: true }]) assert.equal(marksRevision({ ...s, ...same }), marksRevision(s));
    for (const other of [{ lyrics: "x" }, { slides: [] }, { line_starts: [2] }, { lines_per_slide: 2 }, { end_at: "9" }, { follow_mode: "off" }, { audio_url: "y" }]) assert.notEqual(marksRevision({ ...s, ...other }), marksRevision(s), JSON.stringify(other));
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
