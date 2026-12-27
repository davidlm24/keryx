import test from "node:test";
import assert from "node:assert/strict";
import { slidesFromLyrics } from "../songImport.js";
import { startsFromLines } from "./lyricSync.js";
import { syncInputFor, marksPatch } from "./songMarks.js";
import { draftOf, lineTimes, repeatStarts, stopAfter, withStarts } from "./slideDraft.js";
import { withText, lyricsOf, guessedStarts, splitText, joinText, copyText } from "./slideText.js";
import { setTimes, putAgain, dragAgain, moveSlides, firstChange, shareOut } from "./slideRepeat.js";
import { songContent } from "./content.js";
import { recWords, recHelp, leaveWhy } from "./blankSlide.js";
import { snap, clampEnd } from "./lyricSync.js";
import { againWhy, recordAgain } from "./slideRepeat.js";
import { mediaChanges } from "./mediaEdit.js";
import { columnOf } from "../karaoke.js";
import { songSavedOnAir } from "./mediaPreview.js";
import { slideOnAirAfterEdit } from "./slideEdit.js";
import { applyOp, emptyState } from "../../../shared/live-state.mjs";
import { STYLES, AT_A_TIME, lineStep, lineStops, draftContent, litNow, recordedAt, linesRead, stopTimes, countLines, lineWhy, putLine, dragLine, recordLine, lineWord, markedWords, styleNote, innerNames } from "./slideLines.js";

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
    assert.deepEqual(firstChange(d, now, 1), { k: 0, again: null, row: 2 });
    assert.equal(firstChange(d, now), null);
    assert.deepEqual(firstChange(d, withStarts(d, moveSlides(d, [0], 1)), 1), { k: 0, again: null });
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

test("Desfazer in pairs: the gold goes to the pair marked, not to the time kept inside the one before", () => {
    const d = open(songOf([10, 13, 16, 19, 30]));
    const now = recordLine(d, 0, 2, 11.5, 2);
    assert.deepEqual(lineTimes(now).slice(0, 4), [10, _, 11.5, 19]);
    assert.deepEqual(firstChange(d, now, 2), { k: 0, again: null, row: 2 });
    // Only an unseen time changed: the pair it is in; in the first one, the slide.
    assert.deepEqual(firstChange(d, putLine(d, 0, 3, _, 1), 2), { k: 0, again: null, row: 2 });
    assert.deepEqual(firstChange(d, putLine(d, 0, 1, _, 1), 2), { k: 0, again: null });
    // A line recorded past a repetition takes its time out: the line is what was marked.
    const again = putAgain(open(songOf([10, _, _, _, 30, 32])), 1, 0, 38);
    assert.deepEqual(firstChange(again, recordLine(again, 1, 1, 40, 1), 1), { k: 1, again: null, row: 1 });
});

const SIX = "[Um]\na\nb\nc\nd\ne\nf\n\n[Dois]\ng\nh\n\n[Três]\ni";
const sixOf = (starts, more = {}) => { const slides = slidesFromLyrics(SIX); const at = startsFromLines(slides, starts); return songOf(starts, { lyrics: SIX, slides: slides.map((s, i) => (at[i] === _ ? s : { ...s, start: at[i] })), ...more }); };

test("a slide with no time waits for the last line marked of the one before", () => {
    const song = sixOf([4, 7, 10, 13, 20, 25, _, _, 32]);
    const c = songContent(song);
    assert.deepEqual(c.stage.karaoke.at[0], [4, 7, 10, 13, 20, 25]);
    assert.deepEqual(c.slides.map((s) => s.start), [4, 28.5, 32]);
    // After the last mark too, a length said by another recording apart.
    assert.deepEqual(songContent(sixOf([4, 7, 10, 13, 20, 25], { duration: 85 })).slides.map((s) => s.start), [4, 45, 65]);
    assert.deepEqual(songContent(sixOf([4, 7, 10, 13, 20, 25], { duration: 12 })).stage.karaoke.at[0], [4, 7, 10, 13, 20, 25]);
    // In Slides and in Estrofe nothing says so: as ever.
    for (const karaoke of ["", "all"]) assert.deepEqual(songContent({ ...song, karaoke }).slides.map((s) => s.start), [4, 18, 32]);
});

test("a line's mark the screens do not follow is no mark on the page", () => {
    const song = songOf([10, 13, 16, 19, 30, 33, 36, 39], { end_at: 34, lyrics: "a\nb\nc\nd\n\ne\nf\ng\nh", slides: [{ text: "a\nb\nc\nd", start: 10 }, { text: "e\nf\ng\nh", start: 30 }] });
    const d = open(song);
    const reads = linesRead(d, 1, draftContent(d, song).stage.karaoke.at);
    assert.equal(words(reads).split(" | ")[1], "0:30.0 0:33.0 ≈ 0:33.3 ≈ 0:33.6");
    assert.deepEqual(countLines(d, reads), { total: 8, marked: 6, guessed: 2 });
    assert.equal(reads[1][3].kept, 39, "still there to be taken off");
    // The Fim put here stops after them.
    assert.equal(clampEnd(stopTimes(d, 1), 34, 100), 39.1);
    assert.equal(clampEnd(stopTimes(d, 0), 34, 100), 34);
});

test("the lyrics leave after the last line marked", () => {
    const d = open(songOf([10, 13, 16, 19, 30, 33], { lyrics: "a\nb\nc\nd\n\ne\nf", slides: [{ text: "a\nb\nc\nd", start: 10 }, { text: "e\nf", start: 30 }] }));
    assert.equal(leaveWhy(d, 32, -1, 1), "A 2ª linha do slide 2 entra em 0:33: toque até onde a letra deve sair.");
    assert.equal(leaveWhy(d, 33.1, -1, 1), "A 2ª linha do slide 2 acabou de entrar: toque até onde a letra deve sair e aperte de novo.");
    assert.equal(leaveWhy(d, 34, -1, 1), "");
    for (const step of [0, 2]) assert.equal(leaveWhy(d, 32, -1, step), "", "where that line has no time of its own");
});

test("the page and the air go by the same length: a song in Karaokê saved takes its file's", async () => {
    const song = songOf([10, _, _, _, 30], { duration: null, karaoke: "", lyrics: "a\nb\nc\nd\n\ne\nf\ng\nh", slides: [{ text: "a\nb\nc\nd", start: 10 }, { text: "e\nf\ng\nh", start: 30 }] });
    const d = open(song);
    const page = draftContent(d, { ...song, karaoke: "1", duration: 62 });
    const row = { id: "m", type: "audio", title: "P", file_url: "/m/a.mp3", duration: 62 };
    const save = async (extra, marksDirty = true, of = song) => {
        const rows = await mediaChanges({ row, marks: lineTimes(d), extra, cut: { marksDirty }, linked: { opened: of, fresh: of }, read: { media: () => row, song: () => of }, overwrite: () => true });
        return { ...of, ...rows.find((r) => r.entity === "Song")?.patch };
    };
    assert.deepEqual(songContent(await save({ karaoke: "1", duration: 62 })).stage.karaoke, page.stage.karaoke);
    assert.equal((await save({ duration: 62 }, false, { ...song, karaoke: "1", audio_url: "/m/b.mp3" })).duration, 62, "only linked to the file");
    assert.equal((await save({})).duration, null, "in Slides nothing changes");
});

test("a stanza of older lyrics cut by 2 linhas that repeats lights here as it will on air", () => {
    const lyrics = "a1\na2\na3\na4\n//2x\n\nb1\nb2";
    const song = songOf([10, 13, 16, 19, 30, 33], { lyrics, lines_per_slide: 2, slides: [{ text: "a1\na2", start: 10 }, { text: "a3\na4", start: 16 }, { text: "b1\nb2", start: 30 }] });
    const d = open(song);
    const sent = (extra = {}) => songContent({ ...song, ...marksPatch(song, lineTimes(d), extra) }).stage.karaoke.at;
    assert.deepEqual(draftContent(d, song).stage.karaoke.at, sent());
    assert.deepEqual(draftContent(d, song, { lyrics: lyricsOf(d) }).stage.karaoke.at, sent({ lyrics: lyricsOf(d) }));
});

test("a repetition's time comes after the last line marked of the first pass, or says why not", () => {
    // The estrofe with 10, 14, —, 22 repeats too: its lines were sung before the 2nd time.
    const d = setTimes(open(songOf()), 0, 3).draft;
    assert.equal(againWhy(d, 0, 0, 20, 1), "A 2ª vez fica entre a 4ª linha (0:22.0) e a entrada do slide 2 (0:30).");
    assert.equal(againWhy(d, 0, 1, 22, 1), "A 3ª vez fica entre a 4ª linha (0:22.0) e a entrada do slide 2 (0:30).");
    assert.equal(againWhy(d, 0, 0, 23, 1), "");
    // Only what the page shows holds it: in pairs the 4th line's time is kept, unseen; in Slides and Estrofe all are.
    assert.equal(againWhy(d, 0, 0, 20, 2), "");
    assert.equal(againWhy(d, 0, 0, 20), "");
    const pairs = putLine(d, 0, 2, 18, 2);
    assert.equal(againWhy(pairs, 0, 0, 17, 2), "A 2ª vez fica entre a 3ª linha (0:18.0) e a entrada do slide 2 (0:30).");
    // With nothing after it.
    const last = setTimes(open(songOf([10, 14, _, _])), 0, 2).draft;
    assert.equal(againWhy(last, 0, 0, 12, 1), "A 2ª vez fica depois da 2ª linha (0:14.0).");
    // Its own time does not hide the lines it is over, typed again nor dragged.
    const over = putAgain(d, 0, 0, 20);
    assert.equal(lineTimes(over)[3], _);
    assert.match(againWhy(over, 0, 0, 21, 1), /4ª linha/);
    // Once one before it is marked, that one is what it comes after.
    const second = putAgain(d, 0, 0, 24);
    assert.equal(againWhy(second, 0, 1, 23, 1), "A 3ª vez fica entre 0:24 e a entrada do slide 2 (0:30).");
    // Dragged, it stops a tenth after the line; recorded before it, it is refused.
    assert.deepEqual(repeatStarts(dragAgain(second, 0, 0, 5, 1)), [{ of: 10, again: [22.1, _] }]);
    assert.deepEqual(lineTimes(dragAgain(second, 0, 0, 5, 1)), lineTimes(second));
    assert.equal(recordAgain(d, 0, 0, 20, 1), null);
    assert.deepEqual(lineTimes(recordAgain(d, 0, 0, 25, 1)), lineTimes(d));
});

test("Gravar goes on from the gold, and no press before it takes a mark out", () => {
    const d = setTimes(open(songOf([10, 14, _, _, 30, _, 50, 60])), 0, 3).draft;
    // From the 3rd line: what is marked before it stays where it is, or the press is refused.
    for (const t of [9, 13.9, 14]) assert.equal(recordLine(d, 0, 2, t, 1), null, String(t));
    assert.deepEqual(lineTimes(recordLine(d, 0, 2, 17, 1)), [10, 14, 17, _, 30, _, 50, 60]);
    // From the 3rd time, the slide and the 2nd one the same.
    const again = putAgain(d, 0, 0, 20);
    for (const t of [9, 12, 20]) assert.equal(recordAgain(again, 0, 1, t, 1), null, String(t));
    const to = recordAgain(again, 0, 1, 25, 1);
    assert.deepEqual([lineTimes(to), repeatStarts(to)], [lineTimes(again), [{ of: 10, again: [20, 25] }]]);
});

test("the questions that take every mark name the times inside the slides, when there are any", () => {
    const d = open(songOf());
    assert.equal(innerNames(d, 1), "das linhas");
    assert.equal(innerNames(d, 2), "", "in pairs only the 2nd line of one is marked: unseen");
    assert.equal(innerNames(d, 0), "", "Slides and Estrofe show none");
    const again = putAgain(d, 1, 0, 38);
    assert.equal(innerNames(again, 1), "das linhas e das repetições");
    assert.equal(innerNames(again, 0), "das repetições");
    assert.equal(innerNames(open(songOf([10, _, _, _, 30, _, 50, 60])), 1), "", "one time per slide");
});

test("a press refused always says why, in the same tenth as the line before it too", () => {
    const d = open(songOf([10]));
    for (const t of [10, 10.02, 10.04, 10.06, 9]) {
        assert.equal(recordLine(d, 0, 1, t, 1) === null, lineWhy(d, 0, 1, snap(t), 1) !== "", String(t));
        assert.equal(recordAgain(d, 0, 0, t) === null, againWhy(d, 0, 0, snap(t)) !== "", String(t));
    }
});
