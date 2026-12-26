import test from "node:test";
import assert from "node:assert/strict";
import { snap, fmtTime, parseTime, marksOf, markedCount, indexAt, nextUnmarked, setMark, nudge, recordMark, distribute, fitMarks, sameMarks, followModeOf, slideSeconds, timedLength, followStarts, withFollowStarts, lineCount, slideFirstLines, startsFromLines, linesFromStarts, nextToMark, nextSlideStart, firstUnmarkedSlide, chunkGroups, distributeSlides, shiftMarks, pickRange, editMarks, clampEnd, remapMarks } from "./lyricSync.js";
import { sungLines, slidesFromLyrics } from "../songImport.js";
import { applyOp, emptyState, followIndex } from "../../../shared/live-state.mjs";

test("times: shown as m:ss.cc, typed in any usual way", () => {
    assert.equal(fmtTime(61.8), "1:01.80");
    assert.equal(fmtTime(0), "0:00.00");
    assert.equal(fmtTime(null), "—");
    assert.equal(parseTime("1:01.8"), 61.8);
    assert.equal(parseTime("1:01,8"), 61.8);
    assert.equal(parseTime("61.8"), 61.8);
    assert.equal(parseTime("2:05"), 125);
    assert.equal(parseTime(""), null);
    assert.equal(parseTime("1:75"), undefined);
    assert.equal(parseTime("abc"), undefined);
    assert.equal(snap(12.34), 12.3);
    assert.equal(snap(-3), 0);
});

test("reading marks: which slide plays, which comes next", () => {
    const starts = marksOf([{ text: "a" }, { start: 10 }, { start: 20 }, { text: "d" }]);
    assert.deepEqual(starts, [null, 10, 20, null]);
    assert.equal(markedCount(starts), 2);
    assert.equal(indexAt(starts, 5), -1);
    assert.equal(indexAt(starts, 15), 1);
    assert.equal(indexAt(starts, 20), 2);
    assert.equal(nextUnmarked(starts), 0);
    assert.equal(nextUnmarked(starts, 1), 3);
    assert.equal(nextUnmarked([1, 2], 0), -1);
});

test("one mark at a time, always in order", () => {
    const s = [5, 10, 20];
    assert.deepEqual(setMark(s, 1, 12.34), [5, 12.3, 20]);
    assert.deepEqual(setMark(s, 1, 30), [5, 19.9, 20], "never past the next one");
    assert.deepEqual(setMark(s, 1, 1), [5, 5.1, 20], "never before the previous one");
    assert.deepEqual(setMark(s, 1, null), [5, null, 20]);
    assert.deepEqual(nudge(s, 2, 0.1), [5, 10, 20.1]);
    assert.deepEqual(nudge(s, 0, -10), [0, 10, 20]);
    assert.deepEqual(nudge([null, 1], 0, 1), [null, 1], "no mark: nothing to nudge");
});

test("recording keeps what came before and clears what the new mark passes", () => {
    assert.deepEqual(recordMark([5, 10, 20, 30], 2, 25), [5, 10, 25, 30]);
    assert.deepEqual(recordMark([5, 10, 20, 30], 1, 31), [5, 31, null, null]);
    assert.deepEqual(recordMark([5, 10, null, 30], 0, 12), [12, null, null, 30]);
});

test("distribute over the song, fit to new slides, compare", () => {
    assert.deepEqual(distribute(4, 200), [0, 50, 100, 150]);
    assert.deepEqual(distribute(3, 100, 10), [10, 40, 70]);
    assert.deepEqual(distribute(2, 0), [null, null]);
    assert.deepEqual(fitMarks([1, 2, 3], 2), [1, 2]);
    assert.deepEqual(fitMarks([1], 3), [1, null, null]);
    assert.equal(sameMarks([1, null], [1, undefined]), true);
    assert.equal(sameMarks([1, 2], [1, 3]), false);
});

test("Avançar sozinha (Rodada P7): the song's mode and time", () => {
    assert.equal(followModeOf({ slides: [{ text: "a" }] }), "off", "no marks: it does not advance");
    assert.equal(followModeOf({ slides: [{ text: "a", start: 3 }] }), "marks", "as before P7");
    assert.equal(followModeOf({ follow_mode: "off", slides: [{ start: 3 }] }), "off");
    assert.equal(followModeOf({ slides: "texto" }), "off", "slides that are not a list have no marks");
    assert.equal(followModeOf({ follow_mode: "time" }), "time");
    assert.equal(followModeOf({ follow_mode: "radio" }, [{ start: 1 }]), "marks");
    assert.equal(slideSeconds({}), 8);
    assert.equal(slideSeconds({ slide_seconds: 12 }), 12);
    assert.equal(slideSeconds({ slide_seconds: 999 }), 120);
    assert.equal(slideSeconds({ slide_seconds: "x" }), 8);
    assert.equal(timedLength([{}, { duration: 12 }, {}], 8), 28);
});

test("followStarts: Por tempo one after the other, each its time", () => {
    assert.deepEqual(followStarts([{ start: 50 }, {}, { duration: 12 }, {}], { each: 8 }), [0, 8, 16, 28], "the marks do not count");
    assert.deepEqual(followStarts([]), []);
});

test("followStarts: an unmarked slide takes its share of the gap it sits in", () => {
    // Between two marks: the gap shared (before P7 the follow skipped them).
    assert.deepEqual(followStarts([{ start: 0 }, {}, {}, { start: 30 }]), [0, 10, 20, 30]);
    // Before the first mark: from 0.
    assert.deepEqual(followStarts([{}, {}, { start: 12 }, { start: 20 }]), [0, 6, 12, 20]);
    // After the last mark: up to the song's length, else at the marks' pace.
    assert.deepEqual(followStarts([{ start: 0 }, { start: 10 }, {}, {}], { length: 40 }), [0, 10, 20, 30]);
    assert.deepEqual(followStarts([{ start: 0 }, { start: 10 }, {}, {}]), [0, 10, 20, 30]);
    assert.deepEqual(followStarts([{ start: 5 }, {}]), [5, null], "one mark, no length: nothing to go by");
    assert.deepEqual(followStarts([{}, {}]), [null, null], "no marks: none");
});

test("followStarts: a last slide with no words and no time waits for the end of the sound (owner 2026-12-26)", () => {
    const sung = (start) => ({ text: "a", start });
    const blank = { text: "", label: "Instrumental" };
    // By estimate it took the lyrics off while they were still sung.
    assert.deepEqual(followStarts([sung(0), sung(10), blank], { length: 40 }), [0, 10, null]);
    // The slides before it share what is left as if it were not there.
    assert.deepEqual(followStarts([sung(0), sung(10), sung(), sung(), blank], { length: 40 }), [0, 10, 20, 30, null]);
    assert.deepEqual(followStarts([sung(0), sung(10), sung(), blank, blank]), [0, 10, 20, null, null]);
    // With a time, or in the middle, or Por tempo, it is a slide like the others.
    assert.deepEqual(followStarts([sung(0), sung(), { ...blank, start: 30 }]), [0, 15, 30]);
    assert.deepEqual(followStarts([sung(0), blank, sung(20)]), [0, 10, 20]);
    assert.deepEqual(followStarts([sung(), blank], { each: 8 }), [0, 8]);
    assert.deepEqual(followStarts([blank, { ...blank, start: 4 }]), [0, 4], "nothing but parts: as before");
});

test("on air: a last slide with no time shown by hand stays, and never comes by itself (owner 2026-12-26)", () => {
    const S = 1000;
    const slides = withFollowStarts([{ text: "a", start: 0 }, { text: "b", start: 10 }, { text: "", label: "Instrumental" }], { source: "clock", length: 60 });
    let s = applyOp(emptyState(0), "content.show", { title: "x", slides, follow: { source: "clock" } }, 0);
    s = applyOp(s, "content.follow", { action: "start" }, 0);
    assert.equal(followIndex(s, 55 * S), 1, "the last words stay to the end");
    s = applyOp(s, "content.goTo", { index: 2 }, 56 * S);
    assert.equal(s.content.index, 2);
    assert.equal(followIndex(s, 57 * S), null, "the letra automática does not put the words back");
    s = applyOp(s, "content.goTo", { index: 1 }, 58 * S);
    assert.equal(followIndex(s, 59 * S), 1);
});

test("on air: a last slide with no time shown by hand gives way when the music goes back", () => {
    const S = 1000;
    const url = "/media/a.mp3";
    const slides = [{ text: "a", start: 5 }, { text: "b", start: 20 }, { text: "c", start: 40 }, { text: "", label: "Instrumental" }];
    const at = (t) => {
        let s = applyOp(emptyState(0), "audio.show", { url }, 0);
        s = applyOp(s, "content.show", { title: "x", slides, follow: { source: "audio", url } }, 0);
        return applyOp(s, "content.goTo", { index: 3 }, t * S);
    };
    // After the last words: it stays to the end; sung again from the start, the lyrics come back.
    let s = at(45);
    assert.equal(followIndex(s, 59 * S), null);
    s = applyOp(s, "transport", { layer: "audio", action: "seek", time: 0 }, 60 * S);
    assert.equal(followIndex(s, 61 * S), -1, "the introduction");
    assert.equal(followIndex(s, 66 * S), 0);
    assert.equal(followIndex(s, 81 * S), 1);
    // Shown in the middle of the song it holds from there on, and only there.
    s = at(25);
    assert.equal(followIndex(s, 26 * S), null, "not put back at once");
    assert.equal(followIndex(s, 45 * S), null);
    s = applyOp(s, "transport", { layer: "audio", action: "seek", time: 6 }, 50 * S);
    assert.equal(followIndex(s, 51 * S), 0);
    // Put on air already there (Voltar), it has no second of its own: the last words' on.
    const back = applyOp(applyOp(emptyState(0), "audio.show", { url }, 0), "content.show", { title: "x", index: 3, slides, follow: { source: "audio", url } }, 0);
    assert.equal(followIndex(back, 6 * S), 0);
    assert.equal(followIndex(back, 41 * S), null);
});

test("on air: the follow walks the unmarked slides and starts from one without going back (Rodada P7 bugs)", () => {
    const S = 1000;
    const slides = withFollowStarts([{ text: "a", start: 0 }, { text: "b" }, { text: "c" }, { text: "d", start: 30 }], { source: "clock" });
    assert.deepEqual(slides.map((s) => s.start), [0, 10, 20, 30]);
    let s = applyOp(emptyState(0), "content.show", { title: "x", slides, follow: { source: "clock" } }, 0);
    s = applyOp(s, "content.follow", { action: "start" }, 0);
    assert.equal(followIndex(s, 15 * S), 1, "slide b is not skipped");
    assert.equal(followIndex(s, 25 * S), 2);
    // Iniciar on slide c (unmarked before P7): it starts there.
    let t = applyOp(emptyState(0), "content.show", { title: "x", slides, index: 2, follow: { source: "clock" } }, 0);
    t = applyOp(t, "content.follow", { action: "start" }, 0);
    assert.equal(followIndex(t, 1 * S), 2, "not back to slide 1");
    // Por tempo: 8 s a slide, the song's own exception on the second.
    const band = withFollowStarts([{ text: "a" }, { text: "b", duration: 4 }, { text: "c" }], { source: "time", each: 8 });
    assert.deepEqual(band.map((x) => x.start), [0, 8, 12]);
    assert.equal(withFollowStarts(band, null), band);
});

test("line by line (2026-11-10): the slides take their first marked line, whatever the split", () => {
    const lyrics = "[Verso]\num\n[G]dois\n[G] [D]\ntrês\nquatro\ncinco\n\n[Refrão]\nseis\nsete";
    const lines = sungLines(lyrics);
    assert.deepEqual(lines.map((l) => l.text), ["um", "dois", "três", "quatro", "cinco", "seis", "sete"], "no label, no chords-only row, chords stripped");
    assert.equal(lines[5].label, "Refrão");
    const times = [10, 14, 18, 22, 26, 40, 44];
    const four = slidesFromLyrics(lyrics, { lines: 4 });
    assert.equal(lineCount(four), 7);
    assert.deepEqual(slideFirstLines(four), [0, 4, 5]);
    assert.deepEqual(startsFromLines(four, times), [10, 26, 40]);
    // Another split: the same marks, new slide starts — nothing marked again.
    assert.deepEqual(startsFromLines(slidesFromLyrics(lyrics, { lines: 2 }), times), [10, 18, 26, 40]);
    assert.deepEqual(startsFromLines(slidesFromLyrics(lyrics), times), [10, 40]);
    // A slide whose first line has no time takes its first marked one.
    assert.deepEqual(startsFromLines(four, [null, 14, null, null, null, null, 44]), [14, null, 44]);
    // Lyrics with no blank line: one slide by Estrofe, every line its own mark.
    const flat = slidesFromLyrics("a\nb\nc\nd");
    assert.equal(flat.length, 1);
    assert.equal(sungLines("a\nb\nc\nd").length, 4);
});

test("old songs marked by slide, and the gold line after a mark", () => {
    const slides = slidesFromLyrics("um\ndois\n\ntrês\nquatro", { lines: 0 });
    assert.deepEqual(linesFromStarts(slides, [5, 20]), [5, null, 20, null]);
    assert.deepEqual(linesFromStarts(slides, [null, 20]), [null, null, 20, null]);
    // Espaço goes to the next line with no mark, never past a gap.
    assert.equal(nextToMark([1, 2, null, 4, null], 1), 2);
    assert.equal(nextToMark([1, 2, null, 4, null], 3), 4);
    assert.equal(nextToMark([1, 2, 3], 2), -1);
});

test("one press per slide (2026-11-11, option 1): Espaço jumps to the next slide's first line", () => {
    const firsts = [0, 4, 6];
    assert.equal(nextSlideStart(firsts, 0), 4, "slide 1 marked: on to slide 2, its inner lines skipped");
    assert.equal(nextSlideStart(firsts, 2), 4, "a line inside slide 1 marked: still slide 2");
    assert.equal(nextSlideStart(firsts, 6), -1, "the last slide: the end");
    // Where recording starts: the first slide with nothing marked in it.
    assert.equal(firstUnmarkedSlide(firsts, [10, null, null, null, null, null, null, null], 8), 4);
    assert.equal(firstUnmarkedSlide(firsts, [10, null, null, null, 20, null, 30, null], 8), 0, "all marked: from the top");
    assert.equal(firstUnmarkedSlide(firsts, [null, 12, null, null, 20, null, 30], 8), 0, "a slide with an inner line marked counts as marked");
    assert.equal(firstUnmarkedSlide(firsts, [null, 12, null, null, null, null, 30], 8), 4);
});

test("one-slide lyrics split on the page, and Distribuir by slide", () => {
    assert.deepEqual(chunkGroups(8, 4, "Verso"), [{ first: 0, label: "Verso" }, { first: 4, label: "" }]);
    assert.deepEqual(chunkGroups(5, 2).map((g) => g.first), [0, 2, 4]);
    assert.deepEqual(chunkGroups(5, 0), [{ first: 0, label: "" }]);
    // The same groups as 2/4 linhas give a one-stanza lyric (what Aplicar sends to the editor).
    const lyrics = "a\nb\nc\nd\ne";
    assert.deepEqual(slideFirstLines(slidesFromLyrics(lyrics, { lines: 2 })), chunkGroups(5, 2).map((g) => g.first));
    assert.deepEqual(distributeSlides([0, 4, 6], 8, 30), [0, null, null, null, 10, null, 20, null]);
});

test("several marks move together, never out of order (2026-11-11)", () => {
    const starts = [10, 20, 30, 40, 50];
    assert.deepEqual(shiftMarks(starts, [2, 3, 4], 2.4), [10, 20, 32.4, 42.4, 52.4], "from slide 3 to the end, +2,4 s");
    assert.deepEqual(shiftMarks(starts, [1, 2], 15), [10, 29.9, 39.9, 40, 50], "stops a tenth before the next mark not moved");
    assert.deepEqual(shiftMarks(starts, [1, 2], -15), [10, 10.1, 20.1, 40, 50], "back: stops a tenth after the one before");
    assert.deepEqual(shiftMarks(starts, [0, 1], -30), [0, 10, 30, 40, 50], "never below 0");
    assert.deepEqual(shiftMarks([null, 20, 30], [0, 1], 5), [null, 25, 30 + 0], "an unmarked line is not moved");
    assert.deepEqual(shiftMarks(starts, [], 5), starts);
    assert.deepEqual(shiftMarks([10, 10.1, 30], [1], -1), [10, 10.1, 30], "no room: unchanged");
});

test("editMarks: an edited slide moves no other slide's marks, and its lines keep theirs by their words (2026-11-12, 2026-12-26)", () => {
    // Slides of 2, 2 and 2 lines; the middle one (lines 2–3) edited.
    const marks = [1, 2, 3, 4, 5, 6];
    assert.deepEqual(editMarks(marks, 2, ["c", "d"], ["c", "d", "x"]), [1, 2, 3, 4, null, 5, 6]);
    assert.deepEqual(editMarks(marks, 2, ["c", "d"], ["x", "c", "d"]), [1, 2, 3, null, 4, 5, 6], "a line on top: the slide enters when it did");
    assert.deepEqual(editMarks(marks, 2, ["c", "d"], ["c"]), [1, 2, 3, 5, 6]);
    assert.deepEqual(editMarks(marks, 2, ["c", "d"], ["d"]), [1, 2, 3, 5, 6], "the slide's own time, never its second line's");
    assert.deepEqual(editMarks(marks, 2, ["c", "d"], ["c", "e"]), marks, "a word corrected");
    assert.deepEqual(editMarks(marks, 2, ["c", "d"], ["c", "d"]), marks);
    assert.deepEqual(editMarks(marks, 0, ["a", "b"], ["a", "b", "x"]), [1, 2, null, 3, 4, 5, 6]);
    assert.deepEqual(editMarks(marks, 4, ["e", "f"], ["e"]), [1, 2, 3, 4, 5]);
    // Not a line changed: a slide that enters at its second line stays so.
    assert.deepEqual(editMarks([1, 2, null, 4], 2, ["c", "d"], ["c", "d"]), [1, 2, null, 4]);
    // Short or empty marks are padded, never invented.
    assert.deepEqual(editMarks([], 2, ["c", "d"], ["c", "d", "x"]), [null, null, null, null, null]);
    assert.deepEqual(editMarks([1, null, "x"], 0, ["a"], ["a"]), [1, null, null]);
});

test("clampEnd: after the last mark, inside the file, to a hundredth (2026-11-12)", () => {
    assert.equal(clampEnd([1, 20, null], 222.234), 222.23);
    assert.equal(clampEnd([1, 20, null], 222.2), 222.2);
    assert.equal(clampEnd([1, 20], 10), 20.1, "never before the last slide");
    assert.equal(clampEnd([1, 20], 300, 250), 250, "never past the file");
    assert.equal(clampEnd([], 5), 5);
    assert.equal(clampEnd([1], null), null);
    assert.equal(clampEnd([1], "x"), null);
});

test("remapMarks: an edit to the lyrics moves no other slide's time (owner 2026-11-14)", () => {
    const four = "[Verso]\na1\na2\na3\na4\n\nb1\nb2\nb3\nb4\n\n[Refrão]\nc1\nc2\nc3\nc4\n\nd1\nd2\nd3\nd4";
    const marks = [10, null, null, null, 20, null, null, null, 30, null, null, null, 40, null, null, null];
    const slideTimes = (lyrics, m) => startsFromLines(slidesFromLyrics(lyrics), m);
    // A line added to the second slide: the others keep their times.
    const added = four.replace("b4", "b4\nb5");
    assert.deepEqual(slideTimes(added, remapMarks(four, added, marks)), [10, 20, 30, 40]);
    // A line taken out of the first.
    const cut = four.replace("a2\n", "");
    assert.deepEqual(slideTimes(cut, remapMarks(four, cut, marks)), [10, 20, 30, 40]);
    // A typo fixed in a marked line keeps its time.
    const typo = four.replace("b1", "B um");
    assert.deepEqual(slideTimes(typo, remapMarks(four, typo, marks)), [10, 20, 30, 40]);
    // A part with no lyrics put between slides: a new slide with no time.
    const part = four.replace("\n\n[Refrão]", "\n\n[Ministração]\n\n[Refrão]");
    assert.deepEqual(slideTimes(part, remapMarks(four, part, marks)), [10, 20, null, 30, 40]);
    // Split in blocks of 2: the first line of every old slide keeps its time.
    const two = four.split("\n\n").map((b) => b.replace(/(\n[a-d]2)\n/, "$1\n\n")).join("\n\n");
    assert.deepEqual(slideTimes(two, remapMarks(four, two, marks)), [10, null, 20, null, 30, null, 40, null]);
    // Nothing that counts changed (chords only): the same marks.
    assert.deepEqual(remapMarks(four, four.replace("a1", "[G]a1"), marks), marks);
    // A label moved into a stanza and out again keeps every time.
    const mid = "[Verso]\na1\na2\n[Refrão]\nb1\nb2\n\nc1\nc2";
    const m2 = [1, null, 2, 3, null, 5, null];
    const fixed = "[Verso]\na1\na2\n\n[Refrão]\nb1\nb2\n\nc1\nc2";
    const back = remapMarks(mid, fixed, m2);
    assert.deepEqual(back, [1, null, 3, null, 5, null]);
});

test("remapMarks: a removed first line hands its time to the next one of its slide (DEZ-304)", () => {
    const text = "p1\np2\n\nr1\nr2\nr3\n\nf1\nf2";
    const marks = [10, null, 30, null, null, 50, null];
    const firsts = slideFirstLines(slidesFromLyrics(text));
    const times = (lyrics, f = firsts) => startsFromLines(slidesFromLyrics(lyrics), remapMarks(text, lyrics, marks, f));
    assert.deepEqual(times(text.replace("r1\n", "")), [10, 30, 50]);
    assert.deepEqual(times(text.replace("r1\nr2\n", "")), [10, 30, 50], "two of them");
    // The whole slide gone: its time goes with it, never to the next stanza.
    assert.deepEqual(times("p1\np2\n\nf1\nf2"), [10, 50]);
    // Marked line by line, the slide still comes in when it did, as "Editar
    // este slide" keeps it (editMarks); the lines after it keep theirs.
    assert.deepEqual(remapMarks("a\nb\nc", "b\nc", [1, 4, 7], [0]), [1, 7]);
    assert.deepEqual(remapMarks("a\nb\nc", "c", [1, 4, 7], [0]), [1]);
    assert.deepEqual(remapMarks("a\nb\nc", "a\nc", [null, 4, 7], [0]), [4, 7], "its first marked line");
    assert.deepEqual(remapMarks("a\nb\nc", "a\nc", [1, 4, 7], [0]), [1, 7], "one from the middle takes only its own");
    // Without the slides, a removed line takes its mark away, as before.
    assert.deepEqual(times(text.replace("r1\n", ""), null), [10, null, 50]);
});

test("remapMarks: lines added and a line rewritten in one go: a stanza's first line stays one", () => {
    const text = "p1\np2\n\nr1\nr2\n\nf1\nf2";
    const marks = [10, null, 30, null, 50, null];
    assert.deepEqual(remapMarks(text, "p1\np2\np3\np4\n\nCoro novo\nr2\n\nf1\nf2", marks), [10, null, null, null, 30, null, 50, null]);
    assert.deepEqual(remapMarks(text, "p1\np2\n\nCoro\nnovo\nr2\n\nf1\nf2", marks), [10, null, 30, null, null, 50, null]);
    // As many as before: in their order.
    assert.deepEqual(remapMarks(text, "p1\nx2\n\nx3\nr2\n\nf1\nf2", marks), marks);
});

test("the Início: clampStart, followStarts from it, clampEnd after it (2026-11-28)", async () => {
    const { clampStart } = await import("./lyricSync.js");
    assert.equal(clampStart([8, 20], 4.567), 4.57, "to a hundredth");
    assert.equal(clampStart([8, 20], 12), 8, "never past the first marked slide");
    assert.equal(clampStart([null, null], 50, 30), 29.9, "a tenth before the Fim");
    assert.equal(clampStart([], 300, null, 200), 200, "inside the file");
    assert.equal(clampStart([8], 0), null, "0 is the file's start");
    assert.equal(clampStart([0, 8], 3), null, "a slide marked at 0 leaves no Início");
    assert.equal(clampStart([8], null), null);
    assert.equal(clampStart([8], "x"), null);
    // Unmarked slides before the first mark count from the Início.
    assert.deepEqual(followStarts([{}, {}, { start: 10 }], { from: 4 }), [4, 7, 10]);
    assert.deepEqual(followStarts([{}, {}, { start: 10 }]), [0, 5, 10], "no Início: from 0");
    assert.deepEqual(followStarts([{}, { start: 10 }], { from: 12 }), [0, 10], "an Início past the mark is ignored");
    assert.deepEqual(withFollowStarts([{}, { start: 10 }], { source: "audio" }, 4).map((s) => s.start), [4, 10]);
    assert.equal(clampEnd([], 3, null, 5), 5.1, "the Fim after the Início");
});

test("Shift + clique takes every slide from the one clicked first to this one (owner 2026-12-19)", () => {
    const none = new Set();
    // A plain click leaves its row as the anchor; Shift on another takes the range, both ends in.
    const a = pickRange(none, 1, 5, { shift: true });
    assert.deepEqual([...a.picked], [1, 2, 3, 4, 5]);
    assert.equal(a.anchor, 1, "the anchor stays: another Shift click re-draws the range from it");
    assert.deepEqual([...pickRange(a.picked, a.anchor, 3, { shift: true }).picked], [1, 2, 3]);
    assert.deepEqual([...pickRange(none, 5, 2, { shift: true }).picked], [2, 3, 4, 5], "upwards too");
    // No anchor yet: from the gold row, else only the row itself.
    assert.deepEqual([...pickRange(none, null, 3, { shift: true, from: 1 }).picked], [1, 2, 3]);
    assert.deepEqual([...pickRange(none, null, 3, { shift: true }).picked], [3]);
    // Ctrl: one row in or out, and it becomes the anchor; Ctrl + Shift adds the range.
    const c = pickRange(new Set([0]), null, 4, { ctrl: true });
    assert.deepEqual([...c.picked], [0, 4]);
    assert.equal(c.anchor, 4);
    assert.deepEqual([...pickRange(c.picked, c.anchor, 4, { ctrl: true }).picked], [0]);
    assert.deepEqual([...pickRange(c.picked, c.anchor, 6, { shift: true, ctrl: true }).picked], [0, 4, 5, 6]);
    assert.deepEqual([...pickRange(c.picked, c.anchor, 6, { shift: true }).picked], [4, 5, 6], "Shift alone replaces what was picked");
});

test("remapMarks: a part's name typed in the middle of a stanza is not a line (audit DEZ-309)", () => {
    assert.deepEqual(remapMarks("a\nb\nc", "a\n[Refrão]\nb\nc", [1, 2, 3]), [1, 2, 3]);
    assert.deepEqual(remapMarks("a\n[Refrão]\nb\nc", "a\nb\nc", [1, 2, 3]), [1, 2, 3]);
});
