import test from "node:test";
import assert from "node:assert/strict";
import { readSaved } from "./songRepeats.js";
import { songBase, lineMarksOf, secondsOf, syncInputFor, marksPatch } from "./songMarks.js";
import { songToEdit } from "./songDraft.js";
import { slideToEdit, editSlide } from "./slideEdit.js";
import { songContent } from "./content.js";
import { songTextOf } from "./remote.js";
import { lyricParts } from "../network/remoteView.js";
import { playbackSummary } from "./videoSound.js";

// DEZ-312 (owner 2026-12-22, mark 23 = A): "//Santo é o Senhor//" is sung.
const LYRICS = "Santo, santo\n//Santo é o Senhor//\nCantarei // forte\n\n//Aleluia//\n//Amém// 2x\n\n[Refrão]\nGlória a Ti\nPara sempre";
const TEXTS = ["Santo, santo\nSanto é o Senhor\nCantarei", "Aleluia\nAmém", "Glória a Ti\nPara sempre"];
const texts = (slides) => slides.map((s) => s.text);
const song = (extra) => ({ id: "s1", title: "Hino", lyrics: LYRICS, lines_per_slide: 0, audio_url: "keryx-media://hino.mp4", duration: 90, ...extra });
// As 0.2.35 to 0.2.39 saved it: the rows were notes, on no slide.
const lost = (extra) => song({ slides: [{ text: "Santo, santo\nCantarei", start: 4, duration: 26 }, { text: "Glória a Ti\nPara sempre", label: "Refrão", is_chorus: true, start: 30, duration: 60 }], line_starts: [4, 9, 30, 35], ...extra });

test("a song saved while those rows were notes is sung whole, every time on its own line", () => {
    const now = readSaved(lost());
    assert.deepEqual(texts(now.slides), TEXTS);
    assert.deepEqual(now.line_starts, [4, null, 9, null, null, 30, 35]);
    assert.deepEqual(now.slides.map((s) => [s.start, s.label, Boolean(s.is_chorus)]), [[4, "", false], [undefined, "", false], [30, "Refrão", true]]);
    // The screens: the words without the marks; the slide with no time takes its share of the gap.
    const air = songContent(lost());
    assert.deepEqual(texts(air.slides), TEXTS);
    assert.deepEqual([air.slides[0].start, air.slides[2].start], [4, 30]);
    assert.ok(air.slides[1].start > 4 && air.slides[1].start < 30);
    // The Palco and the phone: the words, and how many times as the note.
    assert.deepEqual(air.stage.chordedSlides, ["Santo, santo\nSanto é o Senhor\nCantarei // forte", "Aleluia\nAmém // 2x", TEXTS[2]]);
    assert.deepEqual(lyricParts(songTextOf(lost()))[0].lines.map((l) => [l.text, l.note]), [["Santo, santo", ""], ["Santo é o Senhor", ""], ["Cantarei", "forte"], ["Aleluia", ""], ["Amém", "2x"]]);
});

test("the editor, Marcar os tempos and Editar este slide open the same slides", () => {
    assert.deepEqual(texts(songBase(lost())), TEXTS);
    assert.deepEqual(lineMarksOf(lost()), [4, null, 9, null, null, 30, 35]);
    const open = songToEdit(lost());
    assert.deepEqual([texts(open.song.slides), open.marks.starts, open.marks.rows, open.marks.lost, open.resplit], [TEXTS, [4, null, 9, null, null, 30, 35], null, 0, false]);
    assert.equal(syncInputFor(lost()).canInsert, true);
    assert.equal(playbackSummary(lost()), "Só o som · 2/3 marcados", "the slide that came back has no time yet");
    assert.deepEqual(texts(marksPatch(lost(), [4, null, 9, 18, null, 30, 35]).slides), TEXTS);
    // The box has the row as it was typed; what is saved is still sung.
    assert.equal(slideToEdit(lost(), 1).text, "//Aleluia//\n//Amém// 2x");
    const { patch } = editSlide(lost(), 1, "//Aleluia, aleluia//\n//Amém// 2x");
    assert.deepEqual(texts(patch.slides), [TEXTS[0], "Aleluia, aleluia\nAmém", TEXTS[2]]);
    assert.deepEqual(patch.slides.map((s) => s.start), [4, undefined, 30]);
});

test("Por tempo: a slide's own seconds stay with its words", () => {
    const timed = lost({ audio_url: "", follow_mode: "time", slide_seconds: 8, line_starts: [], slides: [{ text: "Santo, santo\nCantarei" }, { text: "Glória a Ti\nPara sempre", label: "Refrão", duration: 20 }] });
    assert.deepEqual(secondsOf(timed), [null, null, 20]);
});

test("cut by 2 linhas: the slides are cut again, each with the time of its first line that has one", () => {
    const two = song({ lyrics: "a\n//b//\nc\nd", lines_per_slide: 2, slides: [{ text: "a\nc", start: 1 }, { text: "d", start: 5 }], line_starts: [1, 3, 5] });
    const now = readSaved(two);
    assert.deepEqual(now.slides.map((s) => [s.text, s.start]), [["a\nb", 1], ["c\nd", 3]]);
    assert.deepEqual(now.line_starts, [1, null, 3, 5]);
});

// Its only words were a repeat, so it was a slide with no lyrics, marked like
// any other: that time is the words' now, and no later one moves.
test("a part whose only words come back keeps its time, and so do the slides after it", () => {
    const intro = (extra) => song({ lyrics: "[Introdução]\n//Ô, ô//\n//Aleluia//\n\num\n\n//dois//\n\n[Introdução]\n\ntrês", ...extra });
    const marked = readSaved(intro({ slides: [{ text: "", label: "Introdução", start: 2 }, { text: "um", start: 10 }, { text: "", label: "Introdução", start: 30 }, { text: "três", start: 40 }], line_starts: [2, 10, 30, 40] }));
    assert.deepEqual(marked.slides.map((s) => [s.text, s.start]), [["Ô, ô\nAleluia", 2], ["um", 10], ["dois", undefined], ["", 30], ["três", 40]]);
    assert.deepEqual(marked.line_starts, [2, null, 10, null, 30, 40]);
    const timed = intro({ follow_mode: "time", line_starts: [], slides: [{ text: "", label: "Introdução", duration: 12 }, { text: "um" }, { text: "", label: "Introdução" }, { text: "três", duration: 20 }] });
    assert.deepEqual(secondsOf(timed), [12, null, null, null, 20]);
});

test("a song saved before there were notes keeps its slides, without the marks", () => {
    const old = song({ slides: [{ text: "Santo, santo\n//Santo é o Senhor//\nCantarei", start: 4 }, { text: "//Aleluia//\n//Amém// 2x", start: 20 }, { text: TEXTS[2], label: "Refrão", start: 30 }] });
    assert.deepEqual(readSaved(old).slides.map((s) => [s.text, s.start]), [[TEXTS[0], 4], [TEXTS[1], 20], [TEXTS[2], 30]]);
    assert.deepEqual(texts(songContent(old).slides), TEXTS);
    assert.equal(slideToEdit(old, 1).text, "//Aleluia//\n//Amém// 2x");
});

test("slides made apart from the lyrics, and a song with none of these rows, come back as they are", () => {
    const apart = lost({ slides: [{ text: "Outra coisa", start: 4 }], line_starts: [4] });
    assert.deepEqual(readSaved(apart).slides, apart.slides);
    const plain = { id: "p", lyrics: "um // suave\n\ndois", slides: [{ text: "um", start: 1 }, { text: "dois" }] };
    assert.equal(readSaved(plain), plain);
    assert.equal(readSaved(null), null);
    assert.deepEqual(readSaved({ lyrics: "//a//", slides: [] }).slides, []);
});
