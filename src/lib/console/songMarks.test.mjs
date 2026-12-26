import test from "node:test";
import assert from "node:assert/strict";
import { songBase, lineMarksOf, linesMarkedOf, syncProps, syncInputFor, marksPatch, marksOver, marksRevision } from "./songMarks.js";
import { songToEdit } from "./songDraft.js";
import { remapMarks } from "./lyricSync.js";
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

test("one-slide lyrics split on the page with slides with no words in it: saved as the page shows them (owner 2026-12-26)", () => {
    const one = "Linha um\nLinha dois\nLinha três\nLinha quatro\nLinha cinco\nLinha seis";
    const s = song({ lyrics: one, slides: saved(one) });
    // 2 linhas, [Instrumental] after slide 2 and the lyrics off at the end.
    const patch = marksPatch(s, [4, null, 9, null, 12, 15, null, 20], { split: 2, parts: [{ before: 4, label: "Instrumental" }, { before: 6, label: "Instrumental" }] });
    assert.deepEqual(patch.slides.map((x) => [x.text, x.start]), [["Linha um\nLinha dois", 4], ["Linha três\nLinha quatro", 9], ["", 12], ["Linha cinco\nLinha seis", 15], ["", 20]]);
    assert.match(patch.lyrics, /\n\n\[Instrumental\]$/);
    assert.equal(patch.lyrics.match(/\n\n\[Instrumental\]/g).length, 2);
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
    const text = "// suave\na1\na2\na3\na4";
    const s = { id: "s2", title: "Hino", lyrics: text, lines_per_slide: 0, slides: [{ text }] };
    // Marked on the page by the slide's own five rows, in twos: // suave · a1 | a2 · a3 | a4.
    const patch = marksPatch(s, [4, null, 9, null, 15], { split: 2 });
    assert.deepEqual(patch.slides.map((x) => x.text), ["a1\na2", "a3\na4"]);
    assert.deepEqual(patch.line_starts, [4, 9, null, 15]);
    // A part's name saved as a row is no row of the page's any more: its time,
    // made by the five rows before, is on the line after it already.
    const named = { ...s, lyrics: text.replace("// suave", "[Estrofe 1]"), slides: [{ text: text.replace("// suave", "[Estrofe 1]"), start: 4 }], line_starts: [4, null, 9, null, 15] };
    const page = syncInputFor(named);
    assert.deepEqual([page.lines.map((l) => l.text), page.starts], [["a1", "a2", "a3", "a4"], [4, 9, null, 15]]);
    const cut = marksPatch(named, page.starts, { split: 2 });
    assert.deepEqual([cut.slides.map((x) => x.text), cut.line_starts], [["a1\na2", "a3\na4"], [4, 9, null, 15]]);
});

test("Salvar por cima: marks made on the lyrics as opened go to their lines in the lyrics as saved since (DEZ-305)", () => {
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

test("Salvar por cima: slides with rows the lyrics do not count, rewritten by the editor since", () => {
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
    const { song, marks: { starts: marks }, resplit } = songToEdit(old);
    assert.equal(resplit, true);
    assert.deepEqual(marks, [10, null, 20, 30]);
    const input = syncInputFor(old);
    assert.deepEqual(input.slides, [{ text: "a\nb", label: "Primeira Parte" }, { text: "", label: "Solo" }, { text: "c" }]);
    assert.deepEqual([input.starts, input.canInsert], [marks, true]);
    // A line written in the first stanza moves no other time.
    assert.deepEqual(remapMarks(song.lyrics, song.lyrics.replace("b\n", "b\nb2\n"), marks), [10, null, null, 20, 30]);
    // Marked by slide only (before the marks by line): the same.
    assert.deepEqual(songToEdit({ ...old, line_starts: [] }).marks.starts, [10, null, null, 30]);
    // The Intro's own time goes to the line after it when that has none.
    const { start: _10, ...unmarked } = old.slides[1];
    assert.deepEqual(songToEdit({ ...old, slides: [old.slides[0], unmarked, old.slides[2]], line_starts: [2, null, null, null, null, 30] }).marks.starts, [2, null, null, 30]);
    // Marked again where line_starts is not known: the slides' times, here too.
    const again = { ...old, slides: old.slides.map((s, i) => ({ ...s, start: [3, 12, 33][i] })) };
    assert.deepEqual(songToEdit(again).marks.starts, [12, null, null, 33]);
});

// The old import lost the stanza above the first part's name (DEZ-087) and made
// a slide of an empty part: as many rows as sung lines, not the same ones.
test("slides that only count as many lines as the lyrics do not read them: each time goes to its words", () => {
    const s = { id: "s", title: "Santo", lyrics: "a\n\n[Final]\nb\n\n[Ponte] (2x)\n\nc", slides: [{ text: "b", start: 10 }, { text: "[Ponte] (2x)", start: 20 }, { text: "c", start: 30 }], line_starts: [10, 20, 30] };
    assert.equal(syncInputFor(s).canInsert, false);
    const { marks, resplit } = songToEdit(s);
    assert.deepEqual([resplit, marks.starts, marks.rows.starts, marks.lost], [false, [null, 10, 30], [10, 20, 30], 1]);
});

test("a saved song keeps its own slides when they read the lyrics, go by Por tempo or were made apart", () => {
    const one = { lyrics: "a\nb\n\nc", slides: [{ text: "a", start: 1 }, { text: "b", start: 2 }, { text: "c", start: 3 }], line_starts: [1, 2, 3] };
    assert.deepEqual([songBase(one), songToEdit(one).resplit, songToEdit(one).marks.starts], [one.slides, false, [1, 2, 3]]);
    const apart = { lyrics: "a\n\n[Intro] G  D\n\nb", slides: [{ text: "outra" }, { text: "letra" }] };
    assert.deepEqual([songBase(apart), songToEdit(apart).resplit], [apart.slides, false]);
    const timed = { follow_mode: "time", lyrics: "[Intro] G  D\n\na", slides: [{ text: "[Intro] G  D", duration: 12 }, { text: "a" }] };
    assert.deepEqual([songToEdit(timed).resplit, songBase(timed).map((s) => s.duration)], [false, [12, undefined]]);
    assert.equal(songToEdit({ lyrics: "a" }).resplit, true, "no slides saved: split now");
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

test("Karaokê and the repetitions' times are read and saved with the marks (owner 2026-12-26)", () => {
    const repeats = [{ of: 21, again: [27.5, null, 33] }];
    const s = marked({ line_starts: [12, null, 21, 24, 38, null], karaoke: "1", repeat_starts: repeats });
    const input = syncInputFor(s);
    assert.deepEqual([input.karaoke, input.repeats], ["1", repeats]);
    assert.deepEqual([syncInputFor(song()).karaoke, syncInputFor(song({ karaoke: null, repeat_starts: "x" })).repeats], ["", []]);
    // Another mark moved: nothing of them is lost, and a song with none writes none.
    assert.deepEqual(marksPatch(s, [12, null, 21, 24, 40, null]).repeat_starts, repeats);
    assert.equal("karaoke" in marksPatch(s, s.line_starts), false, "untouched: the row keeps its own");
    assert.equal("repeat_starts" in marksPatch(marked({ line_starts: s.line_starts }), s.line_starts), false);
    // The page gives them with the slide's new time; one with no slide goes.
    const moved = marksPatch(s, [12, null, 23, 26, 38, null], { karaoke: "", repeat_starts: [{ of: 23, again: [29.5, null, 35] }, { of: 99, again: [100] }] });
    assert.deepEqual([moved.karaoke, moved.repeat_starts], ["", [{ of: 23, again: [29.5, null, 35] }]]);
    assert.deepEqual(marksPatch(s, [12, null, null, null, 38, null]).repeat_starts, []);
    // Salvar por cima: over a stanza added on top elsewhere, by the slide's time still.
    const now = { ...s, lyrics: `Nova um\n\n${s.lyrics}`, slides: [{ text: "Nova um" }, ...s.slides], line_starts: [null, ...s.line_starts], karaoke: "2" };
    const at = marksOver(s, now, [12, null, 23, 26, 38, null], { repeat_starts: [{ of: 23, again: [29.5] }] });
    const over = marksPatch(now, at.marks, at.extra, { byLine: at.byLine });
    assert.deepEqual([over.line_starts, over.repeat_starts, "karaoke" in over], [[null, 12, null, 23, 26, 38, null], [{ of: 23, again: [29.5] }], false]);
    // What changed of them elsewhere is worth the question.
    for (const other of [{ karaoke: "2" }, { repeat_starts: [] }]) assert.notEqual(marksRevision(s), marksRevision({ ...s, ...other }));
    assert.equal(marksRevision(song()), marksRevision(song({ karaoke: "", repeat_starts: null })));
});
