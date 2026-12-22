import test from "node:test";
import assert from "node:assert/strict";
import { songBase, lineMarksOf, linesMarkedOf, syncProps, syncInputFor, marksPatch, songDraft } from "./songMarks.js";
import { remapMarks } from "./lyricSync.js";
import { slidesToSave } from "./slideEdit.js";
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

test("a part's name saved as a row of a slide leaves it, and every mark stays on its line (audit DEZ-309)", () => {
    // As it was saved before: "[Refrão]" counted as a sung line.
    const song = {
        id: "s", title: "Santo", lyrics: "a\nb\n[Refrão]\nc\n\nd",
        slides: [{ text: "a\nb\n[Refrão]\nc", start: 5 }, { text: "d", start: 20 }],
        line_starts: [5, null, 9, null, 20],
    };
    const input = syncInputFor(song);
    assert.deepEqual(input.slides.map((s) => s.text), ["a\nb\nc", "d"]);
    assert.deepEqual(input.starts, [5, null, 9, 20]);
    assert.equal(input.canInsert, true, "the slides read the lyrics line for line again");
    const patch = marksPatch(song, input.starts, { parts: [{ before: 3, label: "Ministração" }] });
    assert.deepEqual(patch.slides.map((s) => [s.text, s.label || "", s.start ?? null]), [["a\nb", "", 5], ["c", "Refrão", 9], ["", "Ministração", 20], ["d", "Refrão", null]]);
});

// The review of DEZ-309: a cifra pasted in the editor before this rule, its
// "[Intro] G  D" a slide of its own with a mark, its "[Solo]" a sung line.
test("a saved song whose lyrics count other lines now is read again, every mark with its line", () => {
    const old = {
        id: "s", title: "Santo", lyrics: "[Intro] G  D\n\n[Primeira Parte]\na\nb\n[Solo]\n\nc",
        slides: [{ text: "[Intro] G  D", start: 2 }, { text: "[Primeira Parte]\na\nb\n[Solo]", start: 10 }, { text: "c", start: 30 }],
        line_starts: [2, null, 10, null, 20, 30],
    };
    const { song, marks, resplit } = songDraft(old);
    assert.equal(resplit, true);
    assert.deepEqual(marks, [10, null, 20, 30]);
    const input = syncInputFor(old);
    assert.deepEqual(input.slides, [{ text: "a\nb", label: "Primeira Parte" }, { text: "", label: "Solo" }, { text: "c" }]);
    assert.deepEqual([input.starts, input.canInsert], [marks, true]);
    // A line written in the first stanza moves no other time.
    assert.deepEqual(remapMarks(song.lyrics, song.lyrics.replace("b\n", "b\nb2\n"), marks), [10, null, null, 20, 30]);
    // Marked by slide only (before the marks by line): the same.
    assert.deepEqual(songDraft({ ...old, line_starts: [] }).marks, [10, null, null, 30]);
    // The Intro's own time goes to the line after it when that has none.
    assert.deepEqual(songDraft({ ...old, line_starts: [2, null, null, null, null, 30] }).marks, [2, null, null, 30]);
});

test("a saved song keeps its own slides when they read the lyrics, go by Por tempo or were made apart", () => {
    const one = { lyrics: "a\nb\n\nc", slides: [{ text: "a" }, { text: "b" }, { text: "c" }], line_starts: [1, 2, 3] };
    assert.deepEqual([songBase(one), songDraft(one).resplit, songDraft(one).marks], [one.slides, false, [1, 2, 3]]);
    const apart = { lyrics: "a\n\n[Intro] G  D\n\nb", slides: [{ text: "outra" }, { text: "letra" }] };
    assert.deepEqual([songBase(apart), songDraft(apart).resplit], [apart.slides, false]);
    const timed = { follow_mode: "time", lyrics: "[Intro] G  D\n\na", slides: [{ text: "[Intro] G  D", duration: 12 }, { text: "a" }] };
    assert.deepEqual([songDraft(timed).resplit, songBase(timed).map((s) => s.duration)], [false, [12, undefined]]);
    assert.equal(songDraft({ lyrics: "a" }).resplit, true, "no slides saved: split now");
});
