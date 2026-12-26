import test from "node:test";
import assert from "node:assert/strict";
import { slidesFromLyrics } from "../songImport.js";
import { startsFromLines } from "./lyricSync.js";
import { syncInputFor, marksPatch } from "./songMarks.js";
import { draftOf, lineTimes, repeatStarts, stopAfter, withStarts } from "./slideDraft.js";
import { withText, lyricsOf, guessedStarts, splitText, joinText, copyText } from "./slideText.js";
import { putAgain, moveSlides, firstChange, shareOut } from "./slideRepeat.js";
import { songContent } from "./content.js";
import { recWords, recHelp } from "./blankSlide.js";
import { columnOf } from "../karaoke.js";
import { songSavedOnAir } from "./mediaPreview.js";
import { slideOnAirAfterEdit } from "./slideEdit.js";
import { applyOp, emptyState } from "../../../shared/live-state.mjs";
import { STYLES, AT_A_TIME, lineStep, lineStops, draftContent, litNow, recordedAt, linesRead, countLines, lineWhy, putLine, dragLine, recordLine, lineWord, markedWords, styleNote } from "./slideLines.js";

const _ = null;
const LYRICS = "[Estrofe]\numa\nduas\ntrês\nquatro\n\n[Refrão]\nr um\nr dois\n//3x\n\n[Instrumental]\n\n[Ponte]\np um";
const songOf = (starts = [10, 14, _, 22, 30, _, 50, 60], more = {}) => {
    const slides = slidesFromLyrics(LYRICS);
    const at = startsFromLines(slides, starts);
    return { id: "s", title: "Hino", lyrics: LYRICS, slides: slides.map((s, i) => (at[i] === _ ? s : { ...s, start: at[i] })), line_starts: starts, audio_url: "/m/a.mp3", duration: 100, karaoke: "1", ...more };
};
const open = (song) => { const p = syncInputFor(song); return withText(draftOf({ lines: p.lines, groups: p.groups, starts: p.starts, repeats: p.repeats }), p.lyrics); };
const words = (reads) => reads.map((s) => s.map((r) => lineWord(r.at, r.guess)).join(" ")).join(" | ");

test("the choices: Slides as today, one line, two or the stanza", () => {
    assert.deepEqual(STYLES.map((o) => o[1]), ["Slides", "Karaokê"]);
    assert.deepEqual(AT_A_TIME.map((o) => o.slice(0, 2)), [["1", "1 linha"], ["2", "2 linhas"], ["all", "Estrofe"]]);
    assert.deepEqual(["", undefined, "all", "1", "2"].map(lineStep), [0, 0, 0, 1, 2]);
    const s = { lines: [0, _, _, _, _] };
    assert.deepEqual([0, 1, 2].map((n) => lineStops(s, n)), [[0], [0, 1, 2, 3, 4], [0, 2, 4]]);
});

test("a line with no mark shows where the screens will bring it, by their own rule", () => {
    const d = open(songOf());
    const c = draftContent(d, songOf());
    assert.equal(words(linesRead(d, 1, c.stage.karaoke.at)), "0:10.0 0:14.0 ≈ 0:18.0 0:22.0 | 0:30.0 — | 0:50.0 | 1:00.0");
    assert.equal(words(linesRead(d, 2, c.stage.karaoke.at)), "0:10.0 ≈ 0:18.0 | 0:30.0 | 0:50.0 | 1:00.0");
    assert.equal(words(linesRead(d, 0)), "0:10.0 | 0:30.0 | 0:50.0 | 1:00.0", "Slides and Estrofe: the slide's own time alone");
    // One repetition marked, the refrão walks line by line.
    const again = putAgain(d, 1, 0, 38);
    assert.equal(words(linesRead(again, 1, draftContent(again, songOf()).stage.karaoke.at)).split(" | ")[1], "0:30.0 ≈ 0:34.0");
    // What the page draws is what the song will send once saved.
    const saved = { ...songOf(), ...marksPatch(songOf(), lineTimes(again), { lyrics: lyricsOf(again), repeat_starts: repeatStarts(again), karaoke: "1" }) };
    const [page, sent] = [draftContent(again, songOf()), songContent(saved)];
    assert.deepEqual(page.stage.karaoke, sent.stage.karaoke);
    assert.deepEqual(page.slides.map((s) => [s.text, s.start, s.again]), sent.slides.map((s) => [s.text, s.start, s.again]));
});

test("a slide with no time: the same estimate as its field's", () => {
    const song = songOf([10, _, _, _, _, _, 50, 60]);
    const d = open(song);
    assert.deepEqual(draftContent(d, song).slides.map((s) => s.start), d.map((x, k) => x.at ?? guessedStarts(d, { length: 100 })[k]));
});

test("the count of lines, and what the page says when some have no time", () => {
    const d = open(songOf());
    const at = draftContent(d, songOf()).stage.karaoke.at;
    assert.deepEqual(countLines(d, linesRead(d, 1, at)), { total: 7, marked: 5, guessed: 1 }, "the refrão lights whole: its line waits for nothing");
    assert.deepEqual(countLines(d, linesRead(d, 2, at)), { total: 7, marked: 5, guessed: 2 }, "a pair's time is both its lines'");
    assert.equal(markedWords(3, 3, { total: 7, marked: 5 }), "3/3 slides · 5/7 linhas");
    assert.equal(markedWords(3, 4), "3/4 slides marcados");
    assert.equal(styleNote({ step: 1, follow: "marks", guessed: 2 }), "2 linhas sem tempo entram por estimativa (≈). Marque com Espaço ou use Buscar marcas.");
    assert.equal(styleNote({ step: 1, follow: "marks", guessed: 1 }), "1 linha sem tempo entra por estimativa (≈). Marque com Espaço ou use Buscar marcas.");
    assert.equal(styleNote({ step: 1, follow: "off", guessed: 2 }), "Passando à mão, a seta vai ao próximo slide e a estrofe inteira acende.");
    assert.equal(styleNote({ step: 2, follow: "time" }), "Por tempo, as linhas são repartidas dentro de cada slide.");
    for (const o of [{ step: 0, follow: "off", guessed: 9 }, { step: 1, follow: "marks" }]) assert.equal(styleNote(o), "");
});

test("a line's time stays between what is around it, or says why not", () => {
    const d = open(songOf());
    assert.equal(lineWhy(d, 0, 2, 18, 1), "");
    assert.equal(lineWhy(d, 0, 2, 9, 1), "A 3ª linha fica entre 0:14.0 e a 4ª (0:22.0).");
    assert.equal(lineWhy(d, 0, 3, 31, 1), "A 4ª linha fica entre 0:14.0 e a entrada do slide 2 (0:30.0).");
    assert.equal(lineWhy(d, 0, 2, 40, 2), "A 3ª linha fica entre 0:10.0 e a entrada do slide 2 (0:30.0).", "in pairs, the time kept inside one holds nothing");
    assert.equal(lineWhy(putAgain(d, 1, 1, 45), 1, 1, 46, 1), "A 2ª linha fica entre 0:30.0 e a 3ª vez (0:45.0).");
    assert.equal(lineWhy(open(songOf([10])), 0, 1, 5, 1), "A 2ª linha fica depois de 0:10.0.");
    assert.equal(lineWhy(open(songOf([])), 0, 1, 5, 1), "Marque a entrada do slide 1 antes.");
    const left = open({ ...songOf([10, _, 20]), lyrics: "a\nb\n\n[Instrumental]", slides: [{ text: "a\nb", start: 10 }, { text: "", label: "Instrumental", start: 20 }] });
    assert.equal(lineWhy(left, 0, 1, 21, 1), "A 2ª linha fica entre 0:10.0 e onde a letra sai (0:20.0).");
});

test("a line marked, moved or cleared touches nothing else", () => {
    const d = open(songOf());
    assert.deepEqual(lineTimes(putLine(d, 0, 2, 18.25, 1)), [10, 14, 18.25, 22, 30, _, 50, 60]);
    assert.deepEqual(lineTimes(putLine(d, 0, 1, _, 1)), [10, _, _, 22, 30, _, 50, 60]);
    assert.deepEqual(lineTimes(putLine(d, 0, 2, 12, 2)), [10, _, 12, 22, 30, _, 50, 60], "a time kept inside a pair, now out of order, goes");
    assert.deepEqual(lineTimes(putLine(putLine(d, 0, 2, 18, 2), 0, 2, _, 2)), [10, 14, _, _, 30, _, 50, 60], "a pair's × takes both its lines' times");
    // The hand on the timeline, − and +.
    assert.equal(lineTimes(dragLine(d, 0, 1, 16.04, 1))[1], 16);
    assert.equal(lineTimes(dragLine(d, 0, 1, 3, 1))[1], 10.1);
    assert.equal(lineTimes(dragLine(d, 0, 1, 90, 1))[1], 21.9);
    // The slide moved takes them along, and loses none.
    const moved = withStarts(d, moveSlides(d, [0], 2));
    assert.deepEqual(lineTimes(moved).slice(0, 5), [12, 16, _, 24, 30]);
});

test("Espaço: each line, then each repetition, then the next slide", () => {
    let d = open(songOf([]));
    const o = { karaoke: "1", repeats: true };
    assert.deepEqual(stopAfter(d, 0, _, o), { slide: 0, row: 1 });
    assert.deepEqual(stopAfter(d, 0, _, { ...o, row: 3 }), { slide: 1, row: 0 });
    assert.deepEqual(stopAfter(d, 1, _, { ...o, row: 1 }), { slide: 1, again: 0 }, "the lines are not marked again in the repetitions");
    assert.deepEqual(stopAfter(d, 0, _, { ...o, karaoke: "2" }), { slide: 0, row: 2 });
    assert.deepEqual(stopAfter(d, 0), { slide: 1, row: 0 });
    d = open(songOf());
    assert.deepEqual(lineTimes(recordLine(d, 0, 1, 23.02, 1)), [10, 23, _, _, 30, _, 50, 60], "what it passed goes, what comes later stays");
    assert.deepEqual(recordLine(d, 0, 3, 31, 1).map((s) => s.at), [10, _, 50, 60], "and the slide it passed");
    const again = recordLine(putAgain(putAgain(d, 1, 0, 36), 1, 1, 42), 1, 1, 38, 1);
    assert.deepEqual([lineTimes(again)[5], repeatStarts(again)[0].again], [38, [_, 42]]);
    assert.equal(recordLine(d, 0, 1, 10, 1), null, "not before the line before it");
    assert.equal(recWords(7, { row: 1, rows: 4 }), "Gravando · slide 8 · linha 2 de 4");
    assert.equal(recWords(7, { row: 0, rows: 4 }), "Gravando · slide 8");
    assert.match(recHelp({ row: 1 }), /^Espaço marca a 2ª linha · ↓ pula para o próximo slide/);
});

test("recording, the picture waits for the hand; a repetition goes on by itself", () => {
    const d = putAgain(open(songOf([10, 14, _, _, 30])), 1, 0, 38);
    const { slides } = draftContent(d, songOf());
    assert.equal(recordedAt(d, slides, 25), 14);
    assert.equal(recordedAt(d, slides, 5), null);
    assert.equal(recordedAt(d, slides, 41), 41);
    assert.ok(recordedAt(d, slides, 90) < 90, "never into a repetition nobody marked");
});

test("the line lit now, by the same column the screens draw", () => {
    const d = open(songOf());
    const c = columnOf(draftContent(d, songOf()), true);
    assert.equal(litNow(c, 0, 15).row, 1);
    assert.equal(litNow(c, 0, 19).row, 2);
    assert.equal(litNow(c, 1, 33).row, null, "the refrão is lit whole");
    assert.equal(litNow(columnOf(draftContent(d, songOf()), false), 0, null).row, null, "by hand, the whole stanza");
    assert.equal(litNow(c, 0, 5, true).step.wall, true);
    assert.notEqual(litNow(c, 0, 15).key, litNow(c, 0, 19).key);
});

test("the slides changed in the list keep each line's time by its words", () => {
    const d = open(songOf());
    const cut = splitText(d, 0, 2).draft;
    assert.deepEqual(cut.slice(0, 2).map((s) => s.at), [10, _], "the second half waits for its own time");
    assert.deepEqual(lineTimes(joinText(cut, 0).draft).slice(0, 4), [10, 14, _, 22]);
    assert.deepEqual(lineTimes(copyText(d, 0).draft).slice(0, 8), [10, 14, _, 22, _, _, _, _]);
    // Distribuir: the slides; their lines enter by estimate.
    assert.deepEqual(lineTimes(shareOut(d, 4, 80)).filter((v) => v !== null).length, 4);
});

test("Desfazer puts the gold back on the line that changed, only in Karaokê", () => {
    const d = open(songOf());
    const now = putLine(d, 0, 2, 18, 1);
    assert.deepEqual(firstChange(d, now, true), { k: 0, again: null, row: 2 });
    assert.equal(firstChange(d, now), null);
    assert.deepEqual(firstChange(d, withStarts(d, moveSlides(d, [0], 1)), true), { k: 0, again: null });
});

test("saved while it is on air, the screens follow on the same slide and second; a song in Slides goes out as ever", () => {
    const song = songOf(undefined, { karaoke: "" });
    const d = open(song);
    let live = applyOp(emptyState(0), "content.show", { ...songContent(song), kind: "lyrics" }, 1);
    live = applyOp(live, "content.goTo", { index: 1 }, 2);
    const plain = JSON.stringify(live.content);
    const save = (karaoke) => {
        const row = { ...song, ...marksPatch(song, lineTimes(d), { karaoke }) };
        const { args } = songSavedOnAir(live, row, { media: [], themes: [] });
        live = applyOp(live, "content.update", { slides: args.slides, stage: args.stage, follow: args.follow ?? null, ends: args.ends ?? null, starts: args.starts ?? null, index: slideOnAirAfterEdit(live.content.slides, live.content.index, args.slides) }, 3);
        return row;
    };
    assert.equal(save("1").karaoke, "1");
    assert.deepEqual([live.content.index, live.content.stage.karaoke.n, live.content.startedAt], [1, 1, JSON.parse(plain).startedAt]);
    assert.equal(save("").karaoke, "");
    assert.equal("karaoke" in live.content.stage, false);
    const said = (list) => list.map((x) => [x.text, x.label, x.start]);
    assert.deepEqual(said(live.content.slides), said(JSON.parse(plain).slides));
});
