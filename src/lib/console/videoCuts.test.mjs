import test from "node:test";
import assert from "node:assert/strict";
import { snapToCut, snapWord, cutsInRange, cutsPlan, cutsBand, cutsCount, cutsWhy, SNAP, CROP_START, CROP_MIN, cropDrag, cropKey, cropWords } from "./videoCuts.js";

const cut = (t, score = 0.01) => ({ t, score });

test("snapToCut: the nearest cut within half a second, else nothing", () => {
    const cuts = [cut(61.2), cut(65.8), cut(79.6)];
    assert.deepEqual(snapToCut(79.95, cuts), { t: 79.6, delta: -0.35 }, "the mockup's mark 9");
    assert.deepEqual(snapToCut(65.5, cuts), { t: 65.8, delta: 0.3 });
    assert.equal(snapToCut(70, cuts), null);
    assert.deepEqual(snapToCut(61.7, cuts), { t: 61.2, delta: -0.5 }, "exactly half a second still snaps");
    assert.equal(snapToCut(61.71, cuts), null);
    assert.deepEqual(snapToCut(63.6, [cut(63.2), cut(63.9)]), { t: 63.9, delta: 0.3 }, "the nearer of two");
    assert.equal(snapToCut(10, []), null);
    assert.equal(snapToCut(NaN, cuts), null);
    assert.equal(SNAP, 0.5);
});

test("snapWord: the tip says which way and how far", () => {
    assert.equal(snapWord(-0.35), "grudou no corte · −0,35 s");
    assert.equal(snapWord(0.3), "grudou no corte · +0,30 s");
});

test("cutsInRange: only between the Início and the Fim", () => {
    const cuts = [cut(1), cut(5), cut(10), cut(200)];
    assert.deepEqual(cutsInRange(cuts, { from: 4, to: 150 }).map((c) => c.t), [5, 10]);
    assert.deepEqual(cutsInRange(cuts).map((c) => c.t), [1, 5, 10, 200]);
    assert.deepEqual(cutsInRange(cuts, { from: null, to: null }).length, 4);
});

test("cutsPlan: as many cuts as slides, one each, in order", () => {
    const p = cutsPlan([cut(10), cut(2), cut(6)], 3);
    assert.equal(p.kind, "equal");
    assert.deepEqual(p.values, [2, 6, 10]);
    assert.deepEqual(p.low, [false, false, false]);
});

test("cutsPlan: more cuts, the strongest in order, the doubtful in orange", () => {
    // Six text changes and one change of the background (8.3, weak).
    const cuts = [cut(2.1, 0.0058), cut(6.6, 0.0078), cut(8.3, 0.0042), cut(11.3, 0.0073), cut(15, 0.0091), cut(19.8, 0.0071), cut(24.4, 0.0062)];
    const p = cutsPlan(cuts, 6);
    assert.equal(p.kind, "more");
    assert.deepEqual(p.values, [2.1, 6.6, 11.3, 15, 19.8, 24.4]);
    assert.deepEqual(p.low, [true, true, true, false, true, true], "under twice the one left out (0,0042): to check; 15 s (0,0091) is clear");
    const clear = cutsPlan([cut(2, 0.05), cut(4, 0.001), cut(6, 0.04)], 2);
    assert.deepEqual(clear.values, [2, 6]);
    assert.deepEqual(clear.low, [false, false]);
    const tie = cutsPlan([cut(2, 0.05), cut(4, 0.03), cut(6, 0.02)], 2);
    assert.deepEqual(tie.low, [false, true]);
});

test("cutsPlan: fewer cuts, the missing slide where a gap is twice the others", () => {
    // Slides every 4 s from 10; the video joined slides 4 and 5 (no cut at 26).
    const cuts = [10, 14, 18, 22, 30, 34].map((t) => cut(t));
    const p = cutsPlan(cuts, 7, { left: 0, right: 40 });
    assert.equal(p.kind, "less");
    assert.deepEqual(p.values, [10, 14, 18, 22, 26, 30, 34]);
    assert.deepEqual(p.low, [false, false, false, false, true, false, false]);
});

test("cutsPlan: fewer cuts, a slide before the first cut or after the last at the usual pace", () => {
    const first = cutsPlan([14, 18, 22, 26].map((t) => cut(t)), 5, { left: 0, right: 40 });
    assert.equal(first.values.length, 5);
    assert.equal(first.low.filter(Boolean).length, 1);
    // Either end is as even; the values keep the order and stay in the file.
    assert.ok(first.values.every((v, i) => i === 0 || v > first.values[i - 1]));
    assert.ok(first.values.every((v) => v >= 0 && v <= 40));
    const squeezed = cutsPlan([cut(3), cut(13), cut(23)], 5, { left: 0, right: 26 });
    assert.ok(squeezed.values.every((v, i) => i === 0 || v > squeezed.values[i - 1]));
    assert.ok(squeezed.values.every((v) => v >= 0 && v <= 26));
    const one = cutsPlan([cut(5)], 3, { left: 0, right: 30 });
    assert.equal(one.values.length, 3);
    assert.equal(one.low.filter((x) => !x).length, 1);
});

test("cutsPlan: nothing to use", () => {
    assert.deepEqual(cutsPlan([], 4), { kind: "none", values: [], low: [] });
    assert.deepEqual(cutsPlan([cut(1)], 0), { kind: "none", values: [], low: [] });
});

test("cutsBand: the words of quadro D, the band of the text only when the count does not match", () => {
    const eq = cutsBand(18, 18);
    assert.equal(eq.title, "O vídeo troca a letra 18 vezes, e a música tem 18 slides");
    assert.equal(eq.use, "Usar os cortes");
    assert.equal(eq.warn, false);
    assert.equal(eq.crop, false);
    const more = cutsBand(23, 18);
    assert.equal(more.title, "O vídeo troca a imagem 23 vezes para 18 slides");
    assert.match(more.text, /as 18 trocas mais fortes viram marcas, na ordem; as duvidosas ficam em laranja/);
    assert.equal(more.use, "Usar mesmo assim");
    assert.equal(more.crop, true);
    const less = cutsBand(14, 18);
    assert.equal(less.title, "O vídeo troca a imagem 14 vezes para 18 slides");
    assert.match(less.text, /os 4 que faltam entram por estimativa, em laranja/);
    assert.equal(less.crop, false);
    assert.match(cutsBand(5, 6).text, /o 1 que falta entra por estimativa/);
    assert.equal(cutsBand(1, 1).title, "O vídeo troca a letra 1 vez, e a música tem 1 slide");
    const none = cutsBand(0, 6);
    assert.equal(none.use, "");
    assert.equal(none.crop, true);
    assert.equal(cutsBand(7, 6, { cropped: true }).title, "O vídeo troca a imagem 7 vezes na faixa do texto para 6 slides");
});

test("cutsCount and cutsWhy", () => {
    assert.equal(cutsCount(18), "18 cortes");
    assert.equal(cutsCount(1), "1 corte");
    const ok = { video: true, slides: 4 };
    assert.equal(cutsWhy(ok), "");
    assert.match(cutsWhy({ ...ok, video: false }), /Só um vídeo/);
    assert.match(cutsWhy({ ...ok, youtube: true }), /YouTube/);
    assert.match(cutsWhy({ ...ok, slides: 0 }), /letra/);
    assert.match(cutsWhy({ ...ok, mediaOnly: true }), /letra/);
    assert.match(cutsWhy({ ...ok, bridge: false }), /computador/);
    assert.match(cutsWhy({ ...ok, ffmpeg: false }), /ffmpeg/);
    assert.match(cutsWhy({ ...ok, failed: true }), /reproduzir/);
});

test("the band counts the cuts Usar os cortes will use: between the Início and the Fim (DEZ-124)", () => {
    // Two title cards before the Início, then one cut per slide or fewer.
    const read = [2, 5, ...Array.from({ length: 10 }, (_, i) => 12 + i * 8)].map((t) => ({ t, score: 0.5 }));
    for (const range of [{ from: 10 }, { from: null, to: 60 }, { from: 10, to: 60 }, {}]) {
        const here = cutsInRange(read, range);
        for (const count of [6, 10, 12]) assert.equal(cutsBand(here.length, count, { read: read.length }).kind, cutsPlan(here, count).kind);
    }
    // None of them there: never "the picture does not change", and nothing to use.
    const none = cutsBand(cutsInRange(read, { from: 200 }).length, 12, { read: read.length });
    assert.equal(none.kind, "none");
    assert.equal(none.title, "Nenhum corte entre o Início e o Fim");
    assert.match(none.text, /^O vídeo tem 12 cortes, fora desse trecho\./);
    assert.deepEqual([none.use, none.crop], ["", false]);
    assert.match(cutsBand(0, 12, { read: 1, cropped: true }).text, /^O vídeo tem 1 corte na faixa do texto, fora desse trecho\./);
    // None read at all: the words it had.
    assert.equal(cutsBand(0, 12, { read: 0 }).title, "O vídeo não troca a imagem de repente");
});

const near = (a, b) => { for (const k of ["x", "y", "w", "h"]) assert.ok(Math.abs(a[k] - b[k]) < 1e-9, `${k}: ${a[k]} ≠ ${b[k]}`); };
const inside = (c) => c.x >= 0 && c.y >= 0 && c.w >= CROP_MIN - 1e-9 && c.h >= CROP_MIN - 1e-9 && c.x + c.w <= 1 + 1e-9 && c.y + c.h <= 1 + 1e-9;

test("cropDrag: the body moves it, a corner resizes it, never out of the picture", () => {
    const from = { x: 0.2, y: 0.6, w: 0.5, h: 0.3 };
    near(cropDrag(from, "move", 0.1, -0.1), { ...from, x: 0.3, y: 0.5 });
    near(cropDrag(from, "move", 9, 9), { ...from, x: 0.5, y: 0.7 });
    near(cropDrag(from, "se", 0.1, 0.05), { ...from, w: 0.6, h: 0.35 });
    near(cropDrag(from, "nw", 0.1, 0.1), { x: 0.3, y: 0.7, w: 0.4, h: 0.2 });
    for (const part of ["move", "nw", "ne", "sw", "se"]) for (const d of [-9, 9]) assert.ok(inside(cropDrag(from, part, d, d)), `${part} ${d}`);
});

test("cropKey: the arrows move the band, Alt + the arrows change its size (DEZ-221)", () => {
    const at = { x: 0.2, y: 0.6, w: 0.5, h: 0.3 };
    const key = (k, more = {}) => cropKey({ key: k, ...more }, at);
    near(key("ArrowLeft"), { ...at, x: 0.19 });
    near(key("ArrowRight", { shiftKey: true }), { ...at, x: 0.25 });
    near(key("ArrowUp"), { ...at, y: 0.59 });
    // The size, from the top left corner, which stays.
    near(key("ArrowRight", { altKey: true }), { ...at, w: 0.51 });
    near(key("ArrowLeft", { altKey: true, shiftKey: true }), { ...at, w: 0.45 });
    near(key("ArrowDown", { altKey: true }), { ...at, h: 0.31 });
    near(key("ArrowUp", { altKey: true }), { ...at, h: 0.29 });
    // At the edges it stops, and never folds.
    near(cropKey({ key: "ArrowRight", altKey: true }, { x: 0.5, y: 0, w: 0.5, h: 0.5 }), { x: 0.5, y: 0, w: 0.5, h: 0.5 });
    near(cropKey({ key: "ArrowUp", altKey: true }, { x: 0, y: 0, w: 0.5, h: CROP_MIN }), { x: 0, y: 0, w: 0.5, h: CROP_MIN });
    for (const other of [key("Enter"), key("a"), key("ArrowLeft", { ctrlKey: true })]) assert.equal(other, null);
    assert.ok(inside(CROP_START));
    assert.equal(cropWords(CROP_START), "10 % da esquerda, 58 % do alto, largura 80 %, altura 28 %");
});
