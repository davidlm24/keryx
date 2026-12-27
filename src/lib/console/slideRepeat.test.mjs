// node --test src/lib/console/slideRepeat.test.mjs   (npm test)
// Marcar os tempos › Repete (owner 2026-12-26, request 5): the count in the
// lyrics, the times of the repetitions, the estimates and the words.
import test from "node:test";
import assert from "node:assert/strict";
import { slidesFromLyrics } from "../songImport.js";
import { startsFromLines, withFollowStarts } from "./lyricSync.js";
import { syncInputFor, marksPatch } from "./songMarks.js";
import { draftOf, slideStarts, lineTimes, repeatStarts, againTimes, withStarts, spreadStarts, takeLines, insertSlide, cutDraft, undoneDraft, draftSaved, draftGroups, stopAfter, innerKeys, placeInner } from "./slideDraft.js";
import { countOf } from "./slideSource.js";
import { withCount, timesSung, sized } from "./slideCount.js";
import { withText, lyricsOf, editText, splitText, joinText, copyText, addText, guessedStarts } from "./slideText.js";
import { withRepeats } from "./repeatTimes.js";
import { rankRecordings } from "./lrcPick.js";
import { setMark, shiftMarks } from "./lyricSync.js";
import { sameRun, alignedFrom, touchAligned, shiftAligned, nextToCheck, alignBand, hasRep } from "./marksAlign.js";
import { leaveWhy, recWords, recHelp } from "./blankSlide.js";
import { editWhy, APART } from "./slideText.js";
import { setTimes, againRead, againWhy, putAgain, dragAgain, placeSlide, moveSlides, recordAgain, shareOut, firstChange, barWord, timesWord, chipWord, repeatNote, repeatWhy, repeatsWords } from "./slideRepeat.js";

const _ = null;
const LYRICS = "[Estrofe]\nQuero ver tua glória\nQuero te conhecer\n\n[Refrão]\n[G]Tu és tudo para mim\n//5x\n\n[Final]\nÚltima estrofe";
const songOf = (lyrics = LYRICS, starts = [10, _, 131, 171], more = {}) => {
    const slides = slidesFromLyrics(lyrics);
    const at = startsFromLines(slides, starts);
    return { id: "s", title: "Hino", lyrics, slides: slides.map((s, i) => (at[i] === _ ? s : { ...s, start: at[i] })), line_starts: starts, audio_url: "/m/a.mp3", ...more };
};
const open = (song) => { const p = syncInputFor(song); return withText(draftOf({ lines: p.lines, groups: p.groups, starts: p.starts, repeats: p.repeats }), p.lyrics); };
const MARKED = { repeat_starts: [{ of: 131, again: [139.2, 147.1, _, 163.3] }] };
const saved = (song, draft) => marksPatch(song, lineTimes(draft), { lyrics: lyricsOf(draft), repeat_starts: repeatStarts(draft) });

test("the count is written under the stanza, in place at the end of a one-line slide, never twice", () => {
    assert.equal(withCount("Tu és", 5), "Tu és\n//5x");
    assert.equal(withCount("Tu és\n//5x", 3), "Tu és\n//3x");
    assert.equal(withCount("Tu és\n// bis", 4), "Tu és\n//4x");
    assert.equal(withCount("Tu és //5x", 3), "Tu és //3x", "rewritten where it was");
    assert.equal(withCount("Tu és // 5x", 1), "Tu és");
    assert.equal(withCount("a\nb // 2x", 3), "a\nb // 2x\n//3x", "a line's own 2x is not the slide's");
    assert.equal(withCount("a\nb\n// suave\n//2x", 6), "a\nb\n// suave\n//6x");
    assert.equal(withCount("a\n// estrofe 5x", 2), "a\n// estrofe 5x\n//2x");
    // What stands apart at the end of the song stays apart, and hides no count.
    const last = "Última\n//3x\n\n[Intro] G  D";
    assert.equal(timesSung({ text: "Última", body: last }), 3);
    assert.equal(withCount(last, 4), "Última\n//4x\n\n[Intro] G  D");
    assert.equal(withCount("Última\n\n[Intro] G  D", 2), "Última\n//2x\n\n[Intro] G  D");
    // Whatever is written is read back, by the page and by the screens.
    for (const body of ["Tu és", "a\nb", "[G]a // suave", "a\n\n// fim", "a\n[G] [D]"]) for (const n of [2, 12, 99]) {
        assert.equal(countOf(withCount(body, n)), n, body);
        assert.equal(countOf(withCount(withCount(body, n), 7)), 7, body);
        assert.equal(countOf(withCount(withCount(body, n), 1)), 0, body);
    }
    assert.equal(timesSung({ text: "", body: "//2x" }), 0, "a slide with no words does not repeat");
});

test("a count above another note, or two of them: only the one chosen is left, where it is read", () => {
    for (const [body, five, once] of [
        ["Vem\nAmém\n//x2\n//fim", "Vem\nAmém\n//fim\n//5x", "Vem\nAmém\n//fim"],
        ["Vem Santo //3x\n// 3x", "Vem Santo //5x", "Vem Santo"],
        ["Vem Santo //3x\n// suave", "Vem Santo\n// suave\n//5x", "Vem Santo\n// suave"],
        ["a\nb\n//2x\n//3x", "a\nb\n//5x", "a\nb"],
    ]) {
        assert.equal(withCount(body, 5), five, body);
        assert.equal(countOf(five), 5, body);
        assert.equal(withCount(body, 1), once, body);
        assert.equal(withCount(five, 1), once, body);
    }
    assert.equal(withCount("a // 2x\nb", 1), "a // 2x\nb", "a line's own note stays");
});

test("Repete: the slide keeps its number and its mark, with one place for each time", () => {
    const draft = open(songOf(LYRICS.replace("\n//5x", "")));
    assert.deepEqual(draft[1].again, []);
    const { draft: d, at, was, now } = setTimes(draft, 1, 5);
    assert.deepEqual([at, was, now, d.length, d[1].at, d[1].again], [1, 1, 1, 3, 131, [_, _, _, _]]);
    assert.deepEqual(lineTimes(d), lineTimes(draft));
    assert.match(lyricsOf(d), /mim\n\/\/5x\n\n\[Final\]/);
    assert.deepEqual(setTimes(d, 1, 5), {}, "the same: nothing to undo");
    assert.deepEqual(setTimes(draft, 1, 1), {});
    // Fewer: the last times go; Desfazer brings them back; once: all of them.
    const five = open(songOf(LYRICS, undefined, MARKED));
    const three = setTimes(five, 1, 3);
    assert.deepEqual(repeatStarts(three.draft), [{ of: 131, again: [139.2, 147.1] }]);
    assert.deepEqual(repeatStarts(undoneDraft(five, three.draft, { text: three })), MARKED.repeat_starts);
    // A page kept by 0.2.40 with //5x in its rows and no place for the times.
    const kept = five.map((s) => ({ ...s, again: [] }));
    assert.equal(draftSaved({ draft: kept })[1].again.length, 4);
    assert.equal(setTimes(kept, 1, 5).draft[1].again.length, 4);
    const once = setTimes(five, 1, 1).draft;
    assert.deepEqual([repeatStarts(once), /x/.test(lyricsOf(once))], [[], false]);
});

test("Salvar: //5x and repeat_starts together; what is read back is the same", () => {
    const song = songOf(LYRICS.replace("\n//5x", ""));
    let d = setTimes(open(song), 1, 5).draft;
    [139.2, 147.1, 155.2, 163.3].forEach((t, i) => { d = putAgain(d, 1, i, t); });
    const patch = saved(song, d);
    assert.deepEqual(patch.repeat_starts, [{ of: 131, again: [139.2, 147.1, 155.2, 163.3] }]);
    const back = open({ ...song, ...patch });
    assert.deepEqual(againTimes(back), againTimes(d));
    assert.deepEqual(lyricsOf(back), lyricsOf(d));
    // The count taken off elsewhere: the times stored are no more.
    assert.deepEqual(open(songOf(LYRICS.replace("\n//5x", ""), undefined, MARKED))[1].again, []);
    // More of them stored than the lyrics say, or fewer.
    assert.deepEqual(open(songOf(LYRICS.replace("5x", "2x"), undefined, MARKED))[1].again.length, 1);
    assert.deepEqual(open(songOf(LYRICS, undefined, { repeat_starts: [{ of: 131, again: [139] }] }))[1].again.length, 4);
    // Slides made apart from the lyrics keep what they had.
    assert.deepEqual(sized({ text: "a", again: [3, 6] }).again, [3, 6]);
});

test("the slide's words changed: the count typed, cut, joined, copied", () => {
    const five = open(songOf(LYRICS, undefined, MARKED));
    const typed = editText(five, 1, "[G]Tu és tudo para mim\n//3x").draft;
    assert.deepEqual(repeatStarts(typed), [{ of: 131, again: [139.2, 147.1] }]);
    const cut = splitText(joinText(setTimes(five, 1, 1).draft, 1).draft, 1, 1);
    assert.deepEqual(cut.draft.map((s) => s.again), [[], [], []]);
    const two = editText(five, 1, "Tu és tudo\n\npara mim\n//5x");
    assert.deepEqual([two.turned, two.draft.map((s) => s.again)], [5, [[], [], [], []]]);
    assert.match(two.draft[2].body, /\/\/ estrofe 5x$/);
    const twice = copyText(five, 1).draft;
    assert.deepEqual([timesSung(twice[2]), twice[2].again, repeatStarts(twice)], [5, [_, _, _, _], MARKED.repeat_starts]);
    assert.deepEqual(joinText(twice, 1).draft[1].again, [_, _, _, _], "both 5x: still 5x, with no times");
    assert.equal(timesSung(joinText(five, 1).draft[1]), 0);
    assert.deepEqual(addText(five, 1, "Nova\n//2x").draft[2].again, [_]);
    // Lyrics that are one slide, split on the page.
    const one = open(songOf("a\nb\nc\nd\n//5x", [10, _, 20, _], { repeat_starts: [{ of: 10, again: [40, 70] }] }));
    assert.deepEqual(cutDraft(one, 2).map((s) => [s.again, s.body.split("\n").at(-1)]), [[[], "b"], [[], "// estrofe 5x"]]);
});

test("Editar: a line typed under the count goes above it, and the count and its times stay", () => {
    const four = [139.2, 147.1, _, 163.3];
    const edit = (lyrics, text) => editText(open(songOf(lyrics, undefined, MARKED)), 1, text);
    const said = ({ draft }) => [draft[1].body, againTimes(draft)[1], draft.length];
    const line = "[G]Tu és tudo para mim";
    // The field opens with the caret after "//5x": Enter, the line, Pronto.
    const added = edit(LYRICS, `${line}\n//5x\ne mais`);
    assert.deepEqual([...said(added), added.turned], [`${line}\ne mais\n//5x`, four, 3, 0]);
    assert.deepEqual(repeatStarts(added.draft), MARKED.repeat_starts);
    assert.match(lyricsOf(added.draft), /mim\ne mais\n\/\/5x\n\n\[Final\]/);
    assert.deepEqual(said(edit(LYRICS, `${line}\n//5x\n// suave`)), [`${line}\n// suave\n//5x`, four, 3], "a note typed there too");
    assert.deepEqual(said(edit(LYRICS, `${line}\n//5x\ne mais // 2x`)), [`${line}\ne mais // 2x\n//5x`, four, 3], "a line's own 2x is not the slide's");
    assert.deepEqual(said(edit(LYRICS, `${line}\n//3x\ne mais`)), [`${line}\ne mais\n//3x`, four.slice(0, 2), 3], "changed as well");
    // At the end of a one-line slide, it was the whole slide's.
    const inline = LYRICS.replace("\n//5x", " // 5x");
    assert.deepEqual(said(edit(inline, `${line} // 5x\ne mais`)), [`${line}\ne mais\n//5x`, four, 3]);
    // Taken out by the operator, or put on one line of the slide: gone.
    assert.deepEqual(said(edit(LYRICS, `${line}\ne mais`)), [`${line}\ne mais`, [], 3]);
    assert.deepEqual(said(edit(LYRICS, `${line} // 5x\ne mais`)), [`${line} // 5x\ne mais`, [], 3]);
    const own = `${line} // 5x\ne mais`;
    assert.deepEqual(said(edit(LYRICS.replace(line, own), own)), [own, [], 3], "the line's own 5x stays the line's");
    // An empty row under the count: another slide, and this one repeats as before.
    const next = edit(LYRICS, `${line}\n//5x\n\ne mais`);
    assert.deepEqual([...said(next), next.draft[2].body, next.turned], [`${line}\n//5x`, four, 4, "e mais", 0]);
    assert.deepEqual(said(edit(LYRICS, `${line}\n//5x\ne mais\n\noutra`)), [`${line}\ne mais\n//5x`, four, 4]);
    // Cut above it, the count no longer the slide's: said, wherever the line went.
    const cut = edit(LYRICS, `Tu és\n\ntudo para mim\n//5x\ne mais`);
    assert.deepEqual([cut.turned, cut.draft[2].body], [5, "tudo para mim\ne mais\n// estrofe 5x"]);
    // What stands apart at the end of the song.
    const end = open(songOf("a\n//3x\n\n[Intro] G  D", [10], { repeat_starts: [{ of: 10, again: [20, 30] }] }));
    const last = editText(end, 0, "a\n//3x\nb\n\n[Intro] G  D").draft;
    assert.deepEqual([last[0].body, againTimes(last)[0]], ["a\nb\n//3x\n\n[Intro] G  D", [20, 30]]);
});

test("the estimate is the one the screens count with, and nothing with none marked", () => {
    const five = open(songOf(LYRICS, undefined, MARKED));
    assert.deepEqual(againRead(five), [_, [139.2, 147.1, 155.2, 163.3], _]);
    assert.deepEqual(againRead(open(songOf())), [_, _, _]);
    const song = songOf(LYRICS, undefined, { repeat_starts: [{ of: 131, again: [139] }] });
    const air = slidesFromLyrics(song.lyrics, { chorded: true });
    const slides = song.slides.map((s) => ({ ...s }));
    const on = withRepeats({ slides, chordedSlides: air.map((s) => s.chorded) }, song.repeat_starts);
    assert.deepEqual(againRead(open(song))[1], on[1].again);
    // The last slide: up to the Fim, which never takes a mark away.
    const last = open(songOf("a\n//4x", [10], { repeat_starts: [{ of: 10, again: [20] }] }));
    assert.deepEqual(againRead(last, { stop: 32 })[0], [20, 24, 28]);
    assert.deepEqual(againRead(last, { stop: 15 })[0], [20, 30, 40]);
});

test("a slide with no time after the one that repeats waits for its last repetition, here as on air", () => {
    const lyrics = `${LYRICS}\n\nA que falta`;
    const song = songOf(lyrics.replace("[Final]", "[Ponte]\nponte\n\n[Final]"), [10, _, 131, _, 200, _], MARKED);
    const guess = guessedStarts(open(song), { length: 240, repeats: true });
    assert.equal(guess[2], 181.65, "between 163.3 and 200, not between 131 and 200");
    assert.equal(guessedStarts(open(song), { length: 240 })[2], 165.5, "nothing counts: as before");
    const air = withFollowStarts(withRepeats({ slides: song.slides, chordedSlides: slidesFromLyrics(song.lyrics, { chorded: true }).map((s) => s.chorded) }, song.repeat_starts), { url: "a", length: 240 });
    assert.deepEqual(guess.map((v, i) => v ?? air[i].start), air.map((s) => s.start));
});

test("a time outside its place is refused with the reason", () => {
    const five = open(songOf(LYRICS, undefined, { repeat_starts: [{ of: 131, again: [139.2, _, _, _] }] }));
    assert.equal(againWhy(five, 1, 1, 150), "");
    assert.equal(againWhy(five, 1, 1, 139), "A 3ª vez fica entre 2:19 e a entrada do slide 3 (2:51).");
    assert.equal(againWhy(five, 1, 1, 171), "A 3ª vez fica entre 2:19 e a entrada do slide 3 (2:51).");
    const more = putAgain(five, 1, 2, 155);
    assert.equal(againWhy(more, 1, 1, 160), "A 3ª vez fica entre 2:19 e a 4ª (2:35).");
    assert.equal(againWhy(withStarts(five, [10, _, _, 171]), 1, 0, 20), "Marque a entrada do slide 2 antes.");
    const open2 = withStarts(five, [10, _, 131, _]);
    assert.equal(againWhy(open2, 1, 0, 100), "A 2ª vez fica depois de 2:11.");
    const left = withStarts(insertSlide(open2, 3, { label: "Instrumental" }), [10, _, 131, _, 180]);
    assert.equal(againWhy(left, 1, 0, 190), "A 2ª vez fica entre 2:11 e onde a letra sai (3:00).");
});

test("put, cleared and dragged: only that one moves; the slide's flag takes them along", () => {
    const five = open(songOf(LYRICS, undefined, MARKED));
    assert.deepEqual(repeatStarts(putAgain(five, 1, 2, 155)), [{ of: 131, again: [139.2, 147.1, 155, 163.3] }]);
    assert.deepEqual(repeatStarts(putAgain(five, 1, 1, _)), [{ of: 131, again: [139.2, _, _, 163.3] }]);
    assert.deepEqual(repeatStarts(dragAgain(five, 1, 0, 200)), [{ of: 131, again: [147, 147.1, _, 163.3] }], "a tenth before the next");
    assert.deepEqual(repeatStarts(dragAgain(five, 1, 0, 0)), [{ of: 131, again: [131.1, 147.1, _, 163.3] }]);
    assert.deepEqual(repeatStarts(dragAgain(five, 1, 3, 999)), [{ of: 131, again: [139.2, 147.1, _, 170.9] }]);
    // Several slides moved: with their repetitions.
    const moved = withStarts(five, shiftMarks(slideStarts(five), [2, 3], 4));
    assert.deepEqual(repeatStarts(moved), [{ of: 135, again: [143.2, 151.1, _, 167.3] }]);
    // The slide's ✕ takes their times and keeps how many they are.
    const off = withStarts(five, [10, _, _, 171]);
    assert.deepEqual([repeatStarts(off), off[1].again], [[], [_, _, _, _]]);
});

// Each slide's own time moved in every way the page has: a marked repetition is never lost.
const marksOf = (draft) => againTimes(draft).map((again) => again.map((v) => v !== null));
test("a slide moved, or the one after it, stops where a marked repetition would be lost", () => {
    const song = (again) => open(songOf(LYRICS, [10, _, 20, 60], { repeat_starts: [{ of: 20, again }] }));
    const d = song([30, 59.9, _, _]);
    assert.deepEqual(placeSlide(d, 2, 20.1), slideStarts(d), "+ once: no room");
    assert.deepEqual(placeSlide(d, 2, 50), slideStarts(d), "dragged");
    assert.deepEqual(placeSlide(d, 2, 15), [10, _, 15, 60], "back there is room");
    assert.deepEqual(placeSlide(d, 3, 45), slideStarts(d), "the next slide pulled back");
    const some = song([30, 50, _, _]);
    assert.deepEqual(placeSlide(some, 2, 99), [10, _, 29.9, 60], "its 3rd time a tenth before the next slide");
    assert.deepEqual(placeSlide(some, 3, 5), [10, _, 20, 50.1], "a tenth after the 3rd time");
    assert.deepEqual(placeSlide(withStarts(some, [10, _, 20, _]), 3, 40), [10, _, 20, 50.1], "Aqui too early");
    assert.deepEqual(placeSlide(some, 2, null), [10, _, _, 60]);
    assert.deepEqual(moveSlides(some, [2], 20), [10, _, 29.9, 60]);
    assert.deepEqual(moveSlides(some, [3], -20), [10, _, 20, 50.1]);
    assert.deepEqual(moveSlides(some, [0, 2], 20), [19.9, _, 29.9, 60]);
    assert.deepEqual(moveSlides(some, [2, 3], 20), [10, _, 40, 80]);
    assert.deepEqual(moveSlides(d, [2], 0.1), slideStarts(d));
    // Times to the hundredth (LRCLIB's), moved together, keep their distances.
    const lrc = open(songOf(LYRICS, [10, _, 20.05, 60.04], { repeat_starts: [{ of: 20.05, again: [30, 59.97] }] }));
    for (const by of [0.1, 0.1, -0.1, 3.33]) assert.deepEqual(marksOf(withStarts(lrc, moveSlides(lrc, [2, 3], by))), marksOf(lrc));
    // With no repetition marked: as it always was.
    const plain = open(songOf());
    for (const by of [-300, -7.77, 0.1, 25, 300]) {
        assert.deepEqual(moveSlides(plain, [2, 3], by), shiftMarks(slideStarts(plain), [2, 3], by));
        for (const i of [0, 2, 3]) assert.deepEqual(placeSlide(plain, i, 131 + by), setMark(slideStarts(plain), i, 131 + by));
    }
    // Whatever the times and the move.
    let seed = 7;
    const rnd = (n) => (seed = (seed * 16807) % 2147483647) % n;
    for (let run = 0; run < 2000; run++) {
        let t = 0;
        const next = () => (t += 0.02 + rnd(900) / 100, Math.round(t * 100) / 100);
        const at = [next(), _, next()];
        const again = [0, 1, 2, 3].map(() => (rnd(3) ? next() : _));
        const page = open(songOf(LYRICS, [...at, rnd(5) ? next() : _], { repeat_starts: [{ of: at[2], again }] }));
        const by = (rnd(4000) - 2000) / 100;
        const line = [0, 2, 3][rnd(3)];
        const lines = [[0], [2], [3], [0, 2], [2, 3], [0, 3], [0, 2, 3]][rnd(7)];
        for (const moved of [placeSlide(page, line, Math.max(0, (slideStarts(page)[line] ?? 30) + by)), moveSlides(page, lines, by)]) {
            const now = withStarts(page, moved);
            assert.deepEqual(marksOf(now), marksOf(page), JSON.stringify([slideStarts(page), again, line, lines, by]));
            const order = moved.filter((v) => v !== null);
            assert.ok(order.every((v, i) => !i || v > order[i - 1]), "still in order");
        }
    }
});

test("an adjustment is not put over a repetition changed while it ran", () => {
    const five = open(songOf(LYRICS, undefined, MARKED));
    const run = (d) => ({ media: "a", lineRows: "x", starts: slideStarts(d), repeats: repeatStarts(d) });
    assert.equal(sameRun(run(five), run(five)), true);
    assert.equal(sameRun(run(five), run(putAgain(five, 1, 1, _))), false);
});

test("recording: the slide, each repetition, then the next slide, and Depois da letra at the end", () => {
    const d = open(songOf());
    assert.deepEqual(stopAfter(d, 0), { slide: 1, row: 0 });
    assert.deepEqual(stopAfter(d, 1), { slide: 1, again: 0 });
    assert.deepEqual(stopAfter(d, 1, 2), { slide: 1, again: 3 });
    assert.deepEqual(stopAfter(d, 1, 3), { slide: 2, row: 0 });
    assert.deepEqual(stopAfter(d, 2), { after: true });
    assert.deepEqual(stopAfter(d, 1, null, { repeats: false }), { slide: 2, row: 0 });
    const last = open(songOf("a\n//2x", [10]));
    assert.deepEqual(stopAfter(last, 0, 0), { after: true });
    // Recorded over what there was: what it passes goes, what comes later stays.
    const five = open(songOf(LYRICS, undefined, MARKED));
    assert.deepEqual(repeatStarts(recordAgain(five, 1, 0, 140.04)), [{ of: 131, again: [140, 147.1, _, 163.3] }]);
    assert.deepEqual(repeatStarts(recordAgain(five, 1, 0, 150)), [{ of: 131, again: [150, _, _, 163.3] }]);
    const past = recordAgain(five, 1, 3, 175);
    assert.deepEqual([slideStarts(past), repeatStarts(past)[0].again.at(-1)], [[10, _, 131, _], 175], "the next slide's mark was passed");
    assert.equal(recordAgain(five, 1, 0, 131), null, "not before the slide itself");
    assert.equal(recordAgain(withStarts(five, [10, _, _, 171]), 1, 0, 140), null);
    // Started from its chip (Gravar): the times before it stay, or the press is refused.
    for (const t of [135, 139.2, 147.1]) assert.equal(recordAgain(five, 1, 2, t), null, String(t));
    assert.equal(againWhy(five, 1, 2, 139.2), "A 4ª vez fica entre 2:27 e a 5ª (2:43).");
    assert.deepEqual(repeatStarts(recordAgain(five, 1, 2, 155)), [{ of: 131, again: [139.2, 147.1, 155, 163.3] }]);
});

test("the words of recording, and the lyrics leaving after the last repetition", () => {
    assert.equal(recWords(7, { again: 0, count: 5 }), "Gravando · slide 8 · vez 2 de 5");
    assert.equal(recHelp({ again: 0 }), "Espaço marca a 2ª vez · ↓ pula para o próximo slide · Esc para");
    const last = open(songOf("a\n\nb\n//3x", [10, 20], { repeat_starts: [{ of: 20, again: [30, 40] }] }));
    assert.equal(leaveWhy(last, 35), "A 3ª vez do slide 2 entra em 0:40: toque até onde a letra deve sair.");
    assert.equal(leaveWhy(last, 45), "");
    const out = withStarts(insertSlide(last, 2, { label: "Instrumental" }), [10, 20, 35]);
    assert.equal(leaveWhy(out, 38, 2), "A 3ª vez do slide 2 entra em 0:40: toque até onde a letra deve sair.", "the row's own time hides none");
});

test("Distribuir: one share per time the slide is sung", () => {
    const d = shareOut(open(songOf()), 3, 70);
    assert.deepEqual(slideStarts(d), [0, _, 10, 60]);
    assert.deepEqual(repeatStarts(d), [{ of: 10, again: [20, 30, 40, 50] }]);
    // Nothing counts (no file, Avanço Não), or a song with none: as it always was.
    const plain = open(songOf(LYRICS.replace("\n//5x", "")));
    assert.deepEqual(shareOut(plain, 3, 200, { from: 5 }), spreadStarts(plain, [5, _, 70, 135]));
    assert.deepEqual(slideStarts(shareOut(open(songOf()), 3, 200, { from: 5, repeats: false })), slideStarts(shareOut(plain, 3, 200, { from: 5 })));
    const after = insertSlide(plain, 3, { label: "Solo" });
    assert.deepEqual(slideStarts(shareOut(after, 3, 90, { after: 90 })), [0, _, 30, 60, 90]);
});

test("Buscar marcas fills the repetitions from the recording, and they are no slides", () => {
    const lrc = (list) => list.map(([t, text]) => `[00:${String(t).padStart(2, "0")}.00]${text}`).join("\n");
    const draft = open(songOf("Primeira linha aqui\n\nSanto\nSanto\nSenhor meu\n//3x\n\nÚltima estrofe agora", [_, _, _, _, _]));
    const slides = draft.flatMap((s) => s.text.split("\n").map((text) => ({ text })));
    const firsts = draftGroups(draft).map((g) => g.first);
    const repeats = draft.map((s) => s.again.length);
    const stanza = (t) => [[t, "Santo"], [t + 2, "Santo"], [t + 4, "Senhor meu"]];
    const rank = (list, more = { repeats }) => rankRecordings([{ id: 1, synced: lrc(list), duration: 60 }], { slides, firsts, duration: 60, ...more })[0];
    const r = rank([[1, "Primeira linha aqui"], ...stanza(10), ...stanza(20), ...stanza(30), [50, "Última estrofe agora"]]);
    assert.deepEqual([r.marks, r.again], [[1, 10, 12, 14, 50], [[], [20, 30], []]]);
    assert.deepEqual([r.matched, r.total, r.missing, r.share, r.few], [3, 3, [], 1, false]);
    const got = takeLines(draft, r.marks, r.again);
    assert.deepEqual(repeatStarts(got), [{ of: 10, again: [20, 30] }]);
    // Sung once less there: "—"; more: the first ones, and the next slide is still right.
    const less = rank([[1, "Primeira linha aqui"], ...stanza(10), ...stanza(20), [50, "Última estrofe agora"]]);
    assert.deepEqual([less.again[1], less.matched, less.marks.at(-1)], [[20, _], 3, 50]);
    const extra = rank([[1, "Primeira linha aqui"], ...stanza(5), ...stanza(12), ...stanza(20), ...stanza(30), [50, "Última estrofe agora"]]);
    assert.deepEqual([extra.again[1], extra.marks.at(-1)], [[12, 20], 50]);
    // A song with none: what it always gave.
    const { again, ...one } = rank([[1, "Primeira linha aqui"], ...stanza(10), [50, "Última estrofe agora"]], { repeats: [0, 0, 0] });
    const { again: no, ...as } = rank([[1, "Primeira linha aqui"], ...stanza(10), [50, "Última estrofe agora"]], {});
    assert.deepEqual([one, again, no], [as, [[], [], []], [[], [], []]]);
    // What the page had of another file goes, found or not.
    const old = putAgain(withStarts(draft, [1, 10, _, _, 50]), 1, 1, 33);
    assert.deepEqual(repeatStarts(takeLines(old, less.marks, less.again)), [{ of: 10, again: [20, _] }]);
});

test("De outra gravação: the repetitions come dashed, wait and are checked one by one", () => {
    const five = open(songOf(LYRICS, undefined, MARKED));
    const keys = innerKeys(five);
    const inner = keys.map((key) => (key ? 200 + key[1] : _));
    inner[inner.length - 1] = 210;
    const res = { starts: [20, _, 195, 230], low: [false, false, false, false], match: true, inner, innerLow: keys.map((key) => key?.[1] === 3) };
    const a = alignedFrom(res, { from: "X", door: "other", before: five, now: slideStarts(five), keys });
    assert.deepEqual([a.dashed, a.reps, a.repsLow], [[0, 2, 3], [[2, 0], [2, 1], [2, 2], [2, 3]], [[2, 3]]]);
    assert.equal(alignBand(a).title, "3 marcas trazidas de “X” · 1 para conferir");
    const d = placeInner(five, res.starts, res.inner);
    const at = (line, i) => againTimes(d)[1][i];
    assert.deepEqual(nextToCheck(slideStarts(d), a, 0, at), { i: 2, rep: 3, at: 207 });
    // One touched is ordinary; the slides used up, the repetitions still wait.
    const left = touchAligned(a, [], [[2, 3]]);
    assert.deepEqual([left.repsLow, hasRep(left.reps, 2, 2), hasRep(left.reps, 2, 3)], [[], true, false]);
    const only = touchAligned(left, [0, 2, 3]);
    assert.equal(alignBand(only).title, "3 marcas trazidas de “X”");
    assert.equal(touchAligned(only, [], [[2, 0], [2, 1], [2, 2]]), null);
    assert.deepEqual(shiftAligned(a, 1).repsLow, [[3, 3]]);
    assert.equal(alignedFrom({ ...res, match: false }, { from: "X", before: five, keys }).repsLow.length, 4, "files that do not match: every one orange");
    // With none, what it always was.
    assert.equal("reps" in alignedFrom({ ...res, inner: undefined }, { from: "X", before: five }), false);
});

test("Desfazer puts the gold back on the repetition, or the slide, that changed", () => {
    const five = open(songOf(LYRICS, undefined, MARKED));
    assert.deepEqual(firstChange(five, putAgain(five, 1, 2, 155)), { k: 1, again: 2 });
    assert.deepEqual(firstChange(five, withStarts(five, [10, _, 130, 171])), { k: 1, again: null }, "the slide moved, and they with it");
    assert.deepEqual(firstChange(five, withStarts(five, [10, _, 131, 160])), { k: 2, again: null }, "hidden by the next slide is not changed");
    assert.equal(firstChange(five, five), null);
});

test("the words", () => {
    assert.deepEqual([1, 5].map(barWord), ["Repete ▾", "Repete 5x ▾"]);
    assert.deepEqual([1, 2].map(timesWord), ["Uma vez só", "2x"]);
    assert.deepEqual([chipWord(139.2), chipWord(_, 155.2), chipWord(_)], ["2:19", "≈ 2:35", "—"]);
    assert.equal(repeatsWords(7, 5, true), "Slide 8 repete 5x. Grave ou marque o tempo de cada vez.");
    assert.equal(repeatNote({ n: 5 }), "Sem tempo nas repetições: no ar fica 5x parado.");
    assert.equal(repeatNote({ n: 4, lines: true }), "Sem tempo nas repetições: no ar a estrofe acende inteira e fica 4x parado.", "its lines' marks lead nothing");
    assert.equal(repeatNote({ n: 5, marked: true }), "");
    assert.equal(repeatNote({ n: 5, marked: true, lines: true }), "");
    assert.equal(repeatNote({ n: 5, counts: false, marked: true }), "As repetições só contam com Avanço: Pelas marcas.");
    assert.match(repeatNote({ n: 5, live: true }), /só com um vídeo ou áudio/);
    assert.equal(repeatWhy({}), "");
    assert.equal(repeatWhy({ blank: true }), "Um slide sem letra não se repete");
    // One reason for the whole bar.
    for (const why of [{ rec: true }, { dashed: true }, { apart: true }]) assert.equal(repeatWhy({ ...why, blank: true }), editWhy(why));
    assert.equal(repeatWhy({ apart: true }), APART);
});
