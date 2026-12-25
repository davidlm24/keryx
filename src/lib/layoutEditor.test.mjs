import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { ELEMENT_HINTS, elementBar, barToElement, alignElements, distributeElements, moveElements, boxOf, gridRect, cleanGrid, churchModels, modelFields, modelCategory, modelNameTaken, ALIGN_ACTIONS, fromOldDesign, drawsItself, resetWords, switchReason, followSwitches, COUNT_RANGE, fundoOf, withFundo } from "./layoutEditor.js";
import { cleanCanvas, homeSource, targetSource, inOtherState, rowChip, elementNames, dragMeasure, toPx, stackAt, nextBelow, zoomStep, zoomWheel, NUDGE, ghostReason } from "./layoutEditor.js";
import { ELEMENT_TYPES, normalizeElement, normalizeLayout, FACTORY_LAYOUTS } from "./layouts.js";
import { pageDesign, normalizePref } from "./outputPrefs.js";
import { typedNumber } from "./console/numberField.js";

test("locked elements retain position through group movement and alignment", () => {
    const locked = normalizeElement({ id: "locked", type: "text", x: 10, y: 10, locked: true });
    const moving = normalizeElement({ id: "moving", type: "text", x: 50, y: 30 });
    const elements = [locked, moving];
    const moved = moveElements(elements, ["locked", "moving"], 5, 5);
    assert.deepEqual(moved[0], locked);
    assert.equal(moved[1].x, 55);
    const aligned = alignElements(elements, ["locked", "moving"], "left");
    assert.deepEqual(aligned[0], locked);
    assert.equal(normalizeLayout({ elements }).elements[0].locked, true);
});

test("every element type has its hint in the editor's module, none left in the outputs' one", () => {
    for (const t of ELEMENT_TYPES) {
        assert.ok(ELEMENT_HINTS[t.id], `hint for ${t.id}`);
        assert.equal(t.hint, undefined, `${t.id}: the hint lives in layoutEditor.js`);
        assert.ok(!/vermelh/.test(ELEMENT_HINTS[t.id]), `${t.id}: green is ao vivo, red only alerts and Encerrar (DEZ-118)`);
    }
});

test("an element keeps the text bar's look, checked (P8-3)", () => {
    const el = normalizeElement({ type: "text", font_style: "italic", text_decoration: "underline", text_case: "capitalize", text_justify: "justify", line_height: 3, letter_spacing: -1, text_outline_px: 3.6, text_outline_color: "#FF0000" });
    assert.equal(el.font_style, "italic");
    assert.equal(el.text_decoration, "underline");
    assert.equal(el.text_case, "capitalize");
    assert.equal(el.text_justify, "justify");
    assert.equal(el.line_height, 2, "clamped");
    assert.equal(el.letter_spacing, -0.1);
    assert.equal(el.text_outline_px, 4);
    assert.equal(el.text_outline_color, "#ff0000");
    const plain = normalizeElement({ type: "text", font_style: "oblique", text_case: "lower", line_height: "x", text_outline_px: 0 });
    for (const k of ["font_style", "text_decoration", "text_case", "text_justify", "line_height", "letter_spacing", "text_outline_px", "text_outline_color"]) assert.equal(plain[k], "", `${k} unset`);
});

test("the text bar speaks the theme's keys; the element keeps its own names", () => {
    const el = normalizeElement({ type: "title", align: "right", color: "#112233" });
    const bar = elementBar(el);
    assert.equal(bar.font_weight, "bold", "the title is bold by default");
    assert.equal(bar.text_align, "right");
    assert.equal(bar.text_color, "#112233");
    assert.deepEqual(barToElement({ font_weight: "", text_align: "center", text_justify: "", text_color: "" }), { weight: "normal", align: "center", text_justify: "", color: "" });
    assert.deepEqual(barToElement({ font_weight: "bold", text_decoration: "underline", line_height: 1.4 }), { weight: "bold", text_decoration: "underline", line_height: 1.4 });
});

const els = () => [
    { id: "a", x: 10, y: 10, w: 20, h: 10 },
    { id: "b", x: 50, y: 30, w: 10, h: 20 },
    { id: "c", x: 70, y: 60, w: 20, h: 10 },
    { id: "z", x: 0, y: 90, w: 10, h: 10 },
];
const at = (list, id) => list.find((e) => e.id === id);

test("alignElements: two or more line up on the box around them, one alone on the screen", () => {
    assert.deepEqual(boxOf(els().slice(0, 3)), { x: 10, y: 10, w: 80, h: 60 });
    const left = alignElements(els(), ["a", "b", "c"], "left");
    assert.deepEqual(["a", "b", "c"].map((id) => at(left, id).x), [10, 10, 10]);
    assert.equal(at(left, "z").x, 0, "an unmarked element stays");
    const right = alignElements(els(), ["a", "b", "c"], "right");
    assert.deepEqual(["a", "b", "c"].map((id) => at(right, id).x + at(right, id).w), [90, 90, 90]);
    const mid = alignElements(els(), ["a", "c"], "vmiddle");
    assert.equal(at(mid, "a").y, 35);
    assert.equal(at(mid, "c").y, 35);
    const hc = alignElements(els(), ["b"], "hcenter");
    assert.equal(at(hc, "b").x, 45, "one alone: centred on the screen");
    assert.equal(at(alignElements(els(), ["b"], "bottom"), "b").y, 80);
    assert.equal(ALIGN_ACTIONS.length, 6);
});

test("distributeElements: the first and the last stay, the gaps become equal", () => {
    const out = distributeElements(els(), ["a", "b", "c"], "x");
    assert.equal(at(out, "a").x, 10);
    assert.equal(at(out, "c").x, 70);
    // span 10..90 = 80, sizes 50, two gaps of 15: b at 10+20+15 = 45.
    assert.equal(at(out, "b").x, 45);
    const down = distributeElements(els(), ["a", "b", "c"], "y");
    assert.equal(at(down, "b").y, 30, "already even down: gaps (60 − 40) / 2 = 10");
    const list = els();
    assert.equal(distributeElements(list, ["a", "b"], "x"), list, "two: nothing to distribute");
});

test("moveElements: the marked move as one and stop at the screen's edge together", () => {
    const out = moveElements(els(), ["a", "c"], 15, 0);
    assert.equal(at(out, "a").x, 20, "the group stops when c touches the right edge");
    assert.equal(at(out, "c").x, 80);
    assert.equal(at(out, "b").x, 50);
    const up = moveElements(els(), ["a", "b"], 0, -50);
    assert.equal(at(up, "a").y, 0);
    assert.equal(at(up, "b").y, 20, "the gap between them is kept");
});

test("the grid: a move puts the corner on it, a resize the dragged edges", () => {
    assert.deepEqual(gridRect({ x: 12, y: 18, w: 20, h: 10 }, 5), { x: 10, y: 20, w: 20, h: 10 });
    assert.deepEqual(gridRect({ x: 10, y: 20, w: 23, h: 12 }, 5, "se"), { x: 10, y: 20, w: 25, h: 10 });
    assert.deepEqual(gridRect({ x: 12, y: 20, w: 20, h: 10 }, 10, "w"), { x: 10, y: 20, w: 22, h: 10 });
    assert.deepEqual(gridRect({ x: 10, y: 20, w: 1, h: 10 }, 5, "e"), { x: 10, y: 20, w: 5, h: 10 }, "never thinner than a square");
    assert.deepEqual(gridRect({ x: 12, y: 18, w: 20, h: 10 }, 0), { x: 12, y: 18, w: 20, h: 10 }, "off: as it is");
    assert.deepEqual(cleanGrid(null), { on: false, step: 5 });
    assert.deepEqual(cleanGrid({ on: true, step: 2.5 }), { on: true, step: 2.5 });
    assert.deepEqual(cleanGrid({ on: "yes", step: 7 }), { on: false, step: 5 });
});

test("the church's models: ScreenLayout rows by name; Salvar como modelo writes the drawing, named and filed", () => {
    const rows = [
        { id: "r2", name: "Palco da banda", category: "palco", elements: [{ type: "clock", x: 1, y: 1 }] },
        { id: "r1", name: "", category: "publico", elements: [{ type: "text" }] },
        { id: "r3", name: "Vazio", elements: [] },
    ];
    const models = churchModels(rows);
    assert.deepEqual(models.map((m) => m.name), ["Modelo sem nome", "Palco da banda"], "an empty drawing is no model");
    assert.equal(modelCategory("/StageView"), "palco");
    assert.equal(modelCategory("/LyricProjection"), "publico");
    const draft = normalizeLayout({ elements: [{ id: "x1", type: "clock", x: 5, y: 5 }], background: { color: "#101010" } });
    const f = modelFields(draft, "Hora grande", "/PastorView");
    assert.equal(f.name, "Hora grande");
    assert.equal(f.category, "pastor");
    assert.equal(f.elements.length, 1);
    assert.equal(f.elements[0].id, undefined, "the ids are the screen's, never the model's");
    assert.equal(f.background.color, "#101010");
    assert.ok(modelNameTaken(models, " palco da BANDA "));
    assert.ok(!modelNameTaken(models, "Outro"));
});

// ---- One drawing per screen (owner 2026-11-12) ----

test("fromOldDesign: a Palco or Pastor design from the old factory (f_ ids, no band)", () => {
    const old = { elements: [{ id: "f_title", type: "title" }, { id: "f_clock", type: "clock", when: "idle" }] };
    assert.equal(fromOldDesign("/StageView", old), true);
    assert.equal(fromOldDesign("/PastorView", old), true);
    assert.equal(fromOldDesign("/Projection", old), false);
    assert.equal(fromOldDesign("/StageView", FACTORY_LAYOUTS.find((l) => l.id === "factory:palco")), false);
    assert.equal(fromOldDesign("/PastorView", FACTORY_LAYOUTS.find((l) => l.id === "factory:pastor")), false);
    assert.equal(fromOldDesign("/StageView", { elements: [{ id: "abc", type: "title" }] }), false, "drawn by hand");
    assert.equal(fromOldDesign("/StageView", null), false);
    assert.equal(drawsItself("/PastorView"), true);
    assert.equal(drawsItself("/LyricProjection"), false);
});

test("resetWords and switchReason", () => {
    assert.match(resetWords("/StageView", "Palco").text, /desenho padrão/);
    assert.match(resetWords("/PastorView", "Pastor").text, /desenho padrão/);
    assert.match(resetWords("/LyricProjection", "Letras").text, /se desenhar sozinha/);
    assert.match(switchReason({ id: "palco_chords", hidden: true }, "/StageView", false), /Ajustes › Conteúdo › Cifra/);
    assert.match(switchReason({ id: "pastor_next", hidden: true }, "/PastorView", false), /Próximos itens/);
    assert.equal(switchReason({ id: "palco_chords", hidden: true }, "/StageView", true), "", "own design: the eye");
    assert.equal(switchReason({ id: "palco_chords", hidden: false }, "/StageView", false), "");
    assert.equal(switchReason({ id: "other", hidden: true }, "/StageView", false), "");
    assert.equal(switchReason({ id: "palco_chords", hidden: true }, "/Projection", false), "");
});

// ---- One state at a time (owner 2026-12-16, E1–E5 = A) ----

const palco = () => FACTORY_LAYOUTS.find((l) => l.id === "factory:palco").elements;

test("the canvas settings are this computer's: outlines and the magnet on by default", () => {
    assert.deepEqual(cleanCanvas(null), { others: "contornos", snap: true });
    assert.deepEqual(cleanCanvas({ others: "esconder", snap: false }), { others: "esconder", snap: false });
    assert.deepEqual(cleanCanvas({ others: "nada", snap: "x" }), { others: "contornos", snap: true });
});

test("the Palco's list never repeats a name (E3)", () => {
    const names = elementNames(palco());
    const all = [...names.values()];
    assert.equal(new Set(all).size, all.length, all.join(", "));
    assert.equal(names.get("palco_strip"), "Faixa de cima");
    assert.equal(names.get("palco_bar"), "Faixa de baixo");
    assert.equal(names.get("palco_next_page"), "Próxima página");
    assert.equal(names.get("palco_next"), "Próximo slide");
    assert.equal(names.get("palco_video"), "Vídeo no ar");
    assert.equal(names.get("f_clock_20_30"), "Hora grande");
    assert.equal(names.get("palco_clock"), "Hora");
    assert.equal(names.get("palco_timer"), "Relógio ou timer no ar");
    assert.equal(names.get("palco_now"), "Hora · Agora");
    assert.equal(names.get("f_text_20_56"), "Aguardando projeção");
});

test("names left the same are numbered in the list's order, top first", () => {
    const a = normalizeElement({ id: "a", type: "date" });
    const b = normalizeElement({ id: "b", type: "date" });
    const names = elementNames([a, b]);
    assert.equal(names.get("b"), "Data");
    assert.equal(names.get("a"), "Data 2");
});

test("a click on another state's element takes Mostrar com there (E2)", () => {
    const els = Object.fromEntries(palco().map((e) => [e.id, e]));
    assert.equal(targetSource(els.f_clock_20_30, "rule", "sample"), "idle");
    assert.equal(targetSource(els.palco_video, "rule", "sample"), "video");
    assert.equal(targetSource(els.palco_timer, "rule", "sample"), "tool");
    assert.match(ghostReason(els.palco_timer, "rule"), /com relógio ou timer, sem letra\. Um clique no contorno mostra a tela em “Timer”/);
    assert.equal(targetSource(els.palco_next_page, "empty", "sample"), "pdf");
    assert.equal(homeSource(els.palco_next_page), "pdf");
    // Shown, or hidden by its eye: it stays.
    assert.equal(targetSource(els.palco_current, "shown", "sample"), null);
    assert.equal(targetSource(els.palco_part, "off", "sample"), null);
    // Nothing to say in its own state: nowhere better to go.
    assert.equal(targetSource(els.palco_chords, "empty", "sample"), null);
    assert.equal(inOtherState(els.palco_chords, "empty", "auto"), true);
    const logo = normalizeElement({ type: "logo" });
    assert.equal(targetSource(logo, "empty", "sample"), null);
});

test("a row's chip: the rule only where it is not the common one", () => {
    const els = Object.fromEntries(palco().map((e) => [e.id, e]));
    assert.equal(rowChip(els.palco_current, false), "");
    assert.equal(rowChip(els.f_clock_20_30, false), "Sem letra nem timer");
    assert.equal(rowChip(els.palco_next_page, true), "Com PDF no ar");
    assert.equal(rowChip(els.palco_video, true), "Com vídeo no ar");
});

test("a drag says where the element is in px of 1920 × 1080 and its nearest gap (E5)", () => {
    assert.equal(toPx(58, "x"), 1114);
    assert.equal(toPx(1, "y"), 11);
    const tom = { x: 58, y: 1, w: 7, h: 8 };
    const bpm = { x: 66, y: 1, w: 8, h: 8 };
    const m = dragMeasure(tom, [bpm]);
    assert.equal(m.label, "X 1114 · Y 11 px");
    assert.deepEqual(m.gaps.find((g) => g.axis === "x"), { axis: "x", from: 65, to: 66, at: 5, px: 19 });
    assert.equal(m.gaps.find((g) => g.axis === "y").px, 11); // to the top edge
    assert.equal(dragMeasure(tom, [], "se").label, "L 134 × A 86 px");
    // Touching: no gap line.
    assert.equal(dragMeasure({ x: 0, y: 0, w: 100, h: 10 }, []).gaps.filter((g) => g.axis === "x").length, 0);
});

test("Alt + clique walks down the elements under the pointer (E5)", () => {
    const els = [{ id: "bar", x: 0, y: 89, w: 100, h: 11 }, { id: "prog", x: 0, y: 89, w: 100, h: 11 }, { id: "next", x: 3, y: 90, w: 80, h: 9 }];
    const stack = stackAt(els, { x: 10, y: 94 });
    assert.deepEqual(stack.map((e) => e.id), ["next", "prog", "bar"]);
    assert.equal(nextBelow(stack, null), "prog");
    assert.equal(nextBelow(stack, "next"), "prog");
    assert.equal(nextBelow(stack, "prog"), "bar");
    assert.equal(nextBelow(stack, "bar"), "next");
    assert.equal(nextBelow(stack.slice(0, 1), null), "next");
    assert.equal(nextBelow([], null), null);
    assert.deepEqual(stackAt(els, { x: 90, y: 94 }, (e) => e.id !== "prog").map((e) => e.id), ["bar"]);
});

test("zoom from 100 to 400 %, the arrows 0,1 % (E5)", () => {
    assert.equal(zoomStep(1, 1), 1.25);
    assert.equal(zoomStep(2.2, 1), 2.5);
    assert.equal(zoomStep(4, 1), 4);
    assert.equal(zoomStep(2.2, -1), 2);
    assert.equal(zoomStep(1, -1), 1);
    assert.equal(zoomWheel(1, -100), 1.1);
    assert.equal(zoomWheel(1, 100), 1);
    assert.equal(zoomWheel(3.9, -100), 4);
    assert.deepEqual(NUDGE, { step: 0.1, big: 1 });
});

test("Quantos takes 1 to 10, and an emptied field waits for the number (DEZ-116)", () => {
    assert.deepEqual(["", "5", "0", "15", "2.6", "-3", "x"].map((t) => typedNumber(t, ...COUNT_RANGE)), [null, 5, 1, 10, 2.6, 1, null]);
    const field = fs.readFileSync(new URL("../components/editor/ScreenEditor.jsx", import.meta.url), "utf8").match(/<NumInput[^\n]*Quantos itens[^\n]*/)?.[0] || "";
    for (const bit of ["min={COUNT_RANGE[0]}", "max={COUNT_RANGE[1]}", "Math.round(n)", "props.count || COUNT_RANGE[0]"]) assert.ok(field.includes(bit), bit);
});

test("a switch of Ajustes turned while the drawing has changes reaches it, and nothing else moves (DEZ-111)", () => {
    const page = (path, options = {}) => pageDesign(path, normalizePref({ screen_path: path, options }));
    const el = (d, id) => d.elements.find((e) => e.id === id);
    const seed = normalizeLayout(page("/StageView"));
    const moved = { ...seed, elements: seed.elements.map((e) => (e.id === "palco_clock" ? { ...e, x: 5, y: 40 } : e.id === "palco_notes" ? { ...e, hidden: true } : e)) };
    const off = followSwitches(moved, page("/StageView"), page("/StageView", { chords: false, annotations: false }));
    assert.deepEqual([el(off, "palco_clock").x, el(off, "palco_clock").y], [5, 40], "the clock stays where it was put");
    assert.equal(el(off, "palco_chords").hidden, true);
    assert.deepEqual([el(off, "palco_current").props.chords, el(off, "palco_current").props.annotations], [false, false]);
    assert.equal(el(off, "palco_notes").hidden, true, "a part hidden by its eye keeps it");
    const back = followSwitches(off, page("/StageView", { chords: false, annotations: false }), page("/StageView"));
    assert.deepEqual(normalizeLayout(back), normalizeLayout(moved), "turned on again");
    assert.equal(followSwitches(moved, page("/StageView"), page("/StageView")), moved, "no switch moved: the same drawing");

    const pastor = normalizeLayout(page("/PastorView"));
    const p = followSwitches(pastor, page("/PastorView"), page("/PastorView", { next_count: 5, chords: true, video: false }));
    assert.equal(el(p, "pastor_next").props.count, 5);
    assert.deepEqual([el(p, "pastor_monitor").props.chords, el(p, "pastor_monitor").props.video], [true, false]);
    // An untouched drawing becomes the page's own again, whatever was turned.
    for (const [path, options] of [["/StageView", { clock: false, next: false }], ["/PastorView", { clock: false, next_count: 0 }]]) {
        const fresh = normalizeLayout(page(path, options));
        assert.deepEqual(normalizeLayout(followSwitches(normalizeLayout(page(path)), page(path), page(path, options))).elements, fresh.elements, path);
    }
    assert.equal(followSwitches(null, null, page("/StageView")), null);
});

test("the drawing's Fundo speaks the background library's one spec (mark 13 = A, UX-105)", () => {
    const bg = (b) => normalizeLayout({ elements: [], background: b }).background;
    const PIC = "http://127.0.0.1:7700/media/bundled/backgrounds/a.webp";
    assert.equal(fundoOf(bg({})), null);
    assert.equal(fundoOf(undefined), null);
    assert.deepEqual(fundoOf(bg({ color: "#101014" })), { kind: "color", value: "#101014" });
    // A drawing from before keeps both: the picture is what the screen shows.
    assert.deepEqual(fundoOf(bg({ color: "#101014", image: PIC })), { kind: "image", value: PIC });
    // What is picked takes the other's place; the song's picture and Escurecer stay as they were.
    const was = bg({ color: "#101014", song_image: false, dim: 0.4 });
    const pic = withFundo(was, { kind: "image", value: PIC });
    assert.deepEqual(pic, { color: "", image: PIC, song_image: false, dim: 0.4 });
    assert.deepEqual(withFundo(pic, { kind: "color", value: "#223344" }), { color: "#223344", image: "", song_image: false, dim: 0.4 });
    assert.deepEqual(withFundo(pic, null), { color: "", image: "", song_image: false, dim: 0.4 }, "the ×: the screen's own ground");
    for (const spec of [{ kind: "image", value: PIC }, { kind: "color", value: "#223344" }, null]) {
        assert.deepEqual(fundoOf(bg(withFundo(was, spec))), spec, "saved and read back");
    }
});

test("the Editor da tela picks its Fundo in the library, and X, Y, L, A wait for the whole number (mark 13 = A)", () => {
    const src = fs.readFileSync(new URL("../components/editor/ScreenEditor.jsx", import.meta.url), "utf8");
    // UX-105: no colour input of its own nor a list of the Mídia for the Fundo.
    assert.match(src, /<BgChip accept=\{\["image", "color"\]\}[^>]*value=\{fundoOf\(draft\.background\)\}/);
    assert.ok(!/Cor de fundo|Imagem do fundo|pickBgImage/.test(src), "the old pickers are gone");
    assert.ok(!/pictures\.slice\(/.test(src), "every picture of the Mídia is listed, not the first 40");
    // UX-114: typed over 94 with "15", L was 2 at the "1" (its least) and ended at 25.
    const box = src.match(/<NumBox [^\n]*\/>/g) || [];
    assert.deepEqual(box.map((b) => b.match(/label="([^"]+)"/)[1]), ["Posição X", "Posição Y", "Largura", "Altura"]);
    for (const b of box) for (const bit of ["step={NUDGE.step}", 'unit="%"', "key={selected.id}"]) assert.ok(b.includes(bit), `${bit} in ${b}`);
    // What does not take the focus off the field settles the number first; after
    // Ctrl+S the focus is still there, so the next arrow does not move the element.
    assert.match(src, /=== "s"\) \{[^\n]*settleNumBox\(\{ keep: true \}\);[^\n]*save\(\)/, "Ctrl+S");
    const theme = fs.readFileSync(new URL("../components/editor/ThemeEditor.jsx", import.meta.url), "utf8");
    assert.match(theme, /=== "s"\) \{[^\n]*settleNumBox\(\{ keep: true \}\);[^\n]*saveNow\.current\(\)/, "the Editor de temas too");
    assert.match(src, /onPointerDownCapture=\{\(e\) => \{\s*settleNumBox\(\);/, "a press on the canvas");
});
