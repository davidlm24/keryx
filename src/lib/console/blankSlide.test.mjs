// node --test src/lib/console/blankSlide.test.mjs   (npm test)
// Slide em branco and Depois da letra in Marcar os tempos (owner 2026-12-26).
import test from "node:test";
import assert from "node:assert/strict";
import { PARTS, blankAt, leaveWhy, blankSpans, afterWords, blankWords, recWords, recHelp, recFrom, recFromWords, recFromHelp, goldPast, leftBand, endCuts, bandOf } from "./blankSlide.js";
import { isNoLyrics } from "../songParts.js";

const slide = (text, at = null) => ({ text, label: text ? "" : "Instrumental", at, lines: [at === null ? null : 0], again: [], seconds: null });

test("what is written is a part with no lyrics every KERYX knows", () => {
    assert.equal(PARTS[0], "Instrumental");
    assert.ok(PARTS.every(isNoLyrics));
});

test("Slide em branco aqui: after the slide playing, or why not", () => {
    const page = [slide("a", 10), slide("b", 20), slide("c"), slide("d", 40)];
    assert.deepEqual(blankAt(page, 15), { insert: 1 });
    assert.deepEqual(blankAt(page, 30), { insert: 2 }, "c has no time yet: it still comes after");
    assert.deepEqual(blankAt(page, 55), { insert: 4 }, "the end: Depois da letra");
    assert.equal(blankAt(page, 5).say, "As telas já mostram só o fundo.");
    assert.match(blankAt(page, 5, { intro: "title" }).say, /Intro/);
    assert.equal(blankAt(page, 40.2).say, "O slide 4 acabou de entrar: toque até onde a letra deve sair e aperte de novo.");
    assert.equal(blankAt([slide("a"), slide("b")], 5).say, "Marque um slide antes.");
});

test("Slide em branco aqui: one that comes next anyway takes the time, never two in a row", () => {
    const page = [slide("a", 10), slide(""), slide("b", 40), slide("", 80)];
    assert.deepEqual(blankAt(page, 20), { set: 1 });
    assert.deepEqual(blankAt(page, 60), { set: 3 }, "the lyrics leave earlier");
    assert.equal(blankAt(page, 90).say, "Aqui já está em branco.");
});

test("the lyrics leave after the last mark, never in the middle", () => {
    const page = [slide("a", 10), slide("b", 171.1), slide("", 180)];
    assert.equal(leaveWhy(page, 192, 2), "");
    assert.equal(leaveWhy(page, 175, 2), "", "its own time does not hold it");
    assert.match(leaveWhy(page, 171.3, 2), /^O slide 2 acabou de entrar/);
    assert.equal(leaveWhy(page, 60, 2), "O slide 2 entra em 2:51: toque até onde a letra deve sair.");
    assert.equal(leaveWhy([slide("a")], 5), "Marque um slide antes.");
});

test("the stretches with no lyrics", () => {
    const page = [slide("a", 10), slide("", 20), slide("b", 30), slide(""), slide("c", 40), slide("", 50)];
    assert.deepEqual(blankSpans(page, 60), [{ from: 20, to: 30 }, { from: 50, to: 60 }]);
    assert.deepEqual(blankSpans(page, null), [{ from: 20, to: 30 }], "no length known");
    assert.deepEqual(blankSpans([slide("a", 10)], 60), []);
});

test("the words of the row, the picture and the recording", () => {
    assert.equal(afterWords(null), "A letra fica até o som acabar");
    assert.equal(afterWords(192.4), "A letra sai em 3:12");
    assert.equal(afterWords(null, { live: true }), "A letra fica até o fim");
    assert.equal(blankWords(false), "Em branco: o som continua");
    assert.equal(recWords(7), "Gravando · slide 8");
    assert.equal(recWords(9, { after: true }), "Gravando · Espaço tira a letra");
    assert.match(recHelp(), /^Espaço marca · ↓ pula/);
    assert.match(recHelp({ after: true }), /o som continua/);
});

test("a slide with no words put in: the gold goes with its slide, and stays on Depois da letra", () => {
    // Two slides of two lines (n = 4): 4 is Depois da letra while it has no slide.
    assert.deepEqual([0, 2, 4].map((v) => goldPast(v, 2, 4)), [0, 3, 5], "between the two: what comes after moves one line down");
    assert.deepEqual([0, 2, 4].map((v) => goldPast(v, 4, 4)), [0, 2, 4], "at the end it is that row's slide: line 5 would be no row at all");
    assert.equal(goldPast(null, 2, 4), null, "not recording");
});

test("Gravar goes on from the gold: a line or a repetition of a slide already marked, else its entry", () => {
    const [on, off] = [slide("a", 10), slide("a")];
    assert.deepEqual(recFrom(on, { row: 2 }), { again: null, row: 2 });
    assert.deepEqual(recFrom(on, { again: 2 }), { again: 2, row: 0 });
    assert.deepEqual(recFrom(on), { again: null, row: 0 });
    assert.deepEqual([recFrom(off, { row: 2 }), recFrom(off, { again: 2 })], [{ again: null, row: 0 }, { again: null, row: 0 }], "nothing inside a slide has a time before its entry");
    // The words of the recording: "Gravando · slide 1 · linha 3 de 4".
    assert.equal(recFromWords(0, { row: 2 }), "Gravar a partir do slide 1 · linha 3");
    assert.equal(recFromWords(6, { again: 2 }), "Gravar a partir do slide 7 · vez 4");
    assert.equal(recFromWords(0), "Gravar a partir do slide 1");
    assert.equal(recFromWords(9, { after: true }), "Gravar onde a letra sai");
    const over = " · as marcas por onde a gravação passa dão lugar às novas";
    assert.equal(recFromHelp(), `Toca e, a cada Espaço, marca o começo de um slide e pula para o próximo${over}`);
    assert.equal(recFromHelp({ step: 1 }), `Toca e, a cada Espaço, marca o começo de uma linha e pula para a próxima${over}`);
    assert.equal(recFromHelp({ step: 2 }), `Toca e, a cada Espaço, marca o começo de duas linhas e pula para as próximas${over}`);
    assert.equal(recFromHelp({ step: 1, again: 0 }), `Toca e, a cada Espaço, marca o começo de uma vez e pula para a próxima${over}`);
    assert.equal(recFromHelp({ repeats: true }), recFromHelp({ again: 0 }), "after a slide that repeats comes its 2nd time");
    assert.equal(recFromHelp({ after: true }), "Toca, e o Espaço tira a letra, o som continua");
    assert.equal(recFromHelp({ after: true, live: true }), "Toca, e o Espaço tira a letra");
});

test("the band at the end, with a Fim of the old habit", () => {
    assert.deepEqual(leftBand({ at: 192.4 }), { title: "Tudo marcado", text: "A letra sai em 3:12 e o som vai até o fim do arquivo.", endOff: false });
    assert.deepEqual(leftBand({ at: 192.4, end: 194, cuts: true }), { title: "Tudo marcado", text: "A letra sai em 3:12. O Fim em 3:14 ainda tira o som.", endOff: true });
    assert.equal(leftBand({ at: 192.4, live: true, end: 194 }).text, "A letra sai em 3:12.");
    assert.equal(leftBand({}).endOff, false);
    assert.notEqual(leftBand({ at: 5, all: false }).title, "Tudo marcado");
});

test("one band at a time: the one that waits for an answer wins", () => {
    assert.equal(bandOf({ left: true, split: true, aligned: true }), "aligned");
    assert.equal(bandOf({ cuts: true, oneSlide: true }), "oneSlide");
    assert.equal(bandOf({ split: true, left: true }), "left");
    assert.equal(bandOf({ split: true }), "split");
    assert.equal(bandOf({}), null);
    // The Fim that still cuts the sound waits for an answer; these two can wait for it.
    assert.equal(bandOf({ cuts: true, oneSlide: true, endOff: true, left: true }), "endOff");
    assert.equal(bandOf({ aligned: true, endOff: true }), "aligned");
});

test("a Fim that still cuts the sound is said until it is answered, not until the next touch", () => {
    const was = { at: null, end: 194 };
    assert.equal(endCuts({ at: 192.4, end: 194, was }), true);
    assert.equal(endCuts({ at: 192.5, end: 194, was }), true, "its time corrected with +");
    assert.equal(endCuts({ at: 192.4, end: null, was }), false, "Tirar o Fim");
    assert.equal(endCuts({ at: 192.4, end: 194, was: { at: null, end: null } }), false, "Manter o Fim");
    assert.equal(endCuts({ at: null, end: 194, was }), false);
    assert.equal(endCuts({ at: 192.4, end: 194, was: { at: 192.4, end: 194 } }), false, "saved like that: not asked at every opening");
});

test("a Fim set here is the operator's choice: never questioned", () => {
    assert.equal(endCuts({ at: 50, end: 57, was: { at: 50, end: null } }), false, "Fim aqui on a song whose lyrics already leave");
    assert.equal(endCuts({ at: 50, end: 57.1, was: { at: 50, end: 57 } }), false, "fine-tuned, saved with both");
    assert.equal(endCuts({ at: 50, end: 57, was: { at: null, end: null } }), false, "both marked now");
    assert.equal(endCuts({ at: 50, end: 57, was: { at: null, end: 55 } }), false, "the old one moved by hand");
    // The band right after the recording says both times and asks nothing.
    assert.deepEqual(leftBand({ at: 192.4, end: 194 }), { title: "Tudo marcado", text: "A letra sai em 3:12 e o som no Fim, em 3:14.", endOff: false });
    // One before the lyrics leave takes them off itself: said, with the way out.
    assert.equal(leftBand({ at: 200, end: 194 }).endOff, true);
});
