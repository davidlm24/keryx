// node --test src/lib/console/syncKeys.test.mjs   (npm test)
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { syncKey, stepRow, heldByEmpty } from "./syncKeys.js";

// A focused element: what it is and what it sits in, as selectors.
const el = (...self) => ({ tagName: "X", closest: (sel) => (sel.split(",").some((s) => self.includes(s.trim())) ? {} : null) });
const body = el();
const press = (key, target = body, mods = {}, state) => syncKey({ key, target, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...mods }, state);
const radio = el("button", "[role='radio']", "[role='radiogroup']");
const button = el("button");
const slider = el("[role='slider']");
const crop = el(".sync-crop");
const recording = { marking: true, recording: true };

test("the page's keys, with nothing focused", () => {
    assert.deepEqual([" ", "Backspace", "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "[", "]"].map((k) => press(k)),
        ["space", "undo", "back", "forward", "up", "down", "slower", "faster"]);
    assert.equal(press("z", body, { ctrlKey: true }), "undo");
    for (const k of ["Enter", "a", "Escape", "Tab"]) assert.equal(press(k), null, k);
    for (const mods of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }]) assert.equal(press("ArrowLeft", body, mods), null);
});

test("a control keeps the keys it answers (DEZ-214)", () => {
    // The segmented choices change with the arrows; ← → used to move the video.
    for (const k of ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"]) {
        assert.equal(press(k, radio), null, `${k} on a radio`);
        assert.equal(press(k, slider), null, `${k} on a flag or the overview`);
        assert.equal(press(k, crop), null, `${k} on the band of the text`);
        assert.notEqual(press(k, button), null, `${k} on a plain button is the page's`);
    }
    assert.equal(press(" ", button), null);
    assert.equal(press(" ", radio), null);
    assert.equal(press(" ", el("summary")), null);
    assert.equal(press(" ", slider), "space");
    assert.equal(press(" ", crop), "space");
    // Everything in a field, and in a popover over the page, is its own.
    for (const at of [el("input"), el("textarea"), el("select"), el("button", ".kx-pop")]) {
        for (const k of [" ", "Backspace", "ArrowLeft", "ArrowUp", "["]) assert.equal(press(k, at, {}, recording), null);
        assert.equal(press("z", at, { ctrlKey: true }), null);
    }
});

test("while something is being marked, Espaço is the page's wherever the focus is", () => {
    // Gravar pressed with Enter keeps the focus: Espaço marks, never presses it again.
    assert.equal(press(" ", button, {}, recording), "space");
    assert.equal(press(" ", button, {}, { marking: true }), "space");
    // Alt + Espaço marks exactly there, only while recording.
    assert.equal(press(" ", button, { altKey: true }, recording), "exact");
    assert.equal(press(" ", body, { altKey: true }, { marking: true }), null);
    assert.equal(press("ArrowLeft", radio, {}, recording), null);
});

test("↑ ↓ walk the slides and stop at the ends (DEZ-220)", () => {
    assert.equal(stepRow(5, "up", 9), 4);
    assert.equal(stepRow(5, "down", 9), 6);
    assert.equal(stepRow(0, "up", 9), 0);
    assert.equal(stepRow(8, "down", 9), 8);
    assert.equal(stepRow(-1, "down", 9), 0, "no slide chosen: the first");
    assert.equal(stepRow(0, "down", 0), -1, "no slides");
    assert.equal(press("ArrowDown", body, { shiftKey: true }), null);
});

test("with a slide emptied in its open row only listening goes through", () => {
    const inPage = (...self) => el(".sync", ...self);
    // Gravar, Slide em branco aqui, Buscar marcas, 2 linhas, the Avanço choices.
    assert.equal(heldByEmpty(inPage("button")), true);
    assert.equal(heldByEmpty(inPage("button", "[role='radio']")), true);
    assert.equal(heldByEmpty(inPage(".sync-list")), true, "another row");
    assert.equal(heldByEmpty(inPage("button", ".sync-lbar")), true);
    assert.equal(heldByEmpty(inPage("button", "[data-listen]")), false, "Tocar, −2, +2, the speed");
    assert.equal(heldByEmpty(inPage("button", ".sync-list", "[data-listen]")), false, "Ouvir");
    assert.equal(heldByEmpty(inPage("button", "[data-listen]", "[data-hold]")), true, "Desfazer, beside them");
    assert.equal(heldByEmpty(inPage("[role='slider']")), false, "the ruler and the flags");
    assert.equal(heldByEmpty(el("button", ".win-bar", "[data-hold]")), true, "Salvar");
    assert.equal(heldByEmpty(el("button", ".win-bar")), false, "Cancelar and × ask");
    // The page wears them.
    const page = fs.readFileSync(new URL("../../components/console/SyncView.jsx", import.meta.url), "utf8");
    assert.match(page, /<Btn small kind="brand" data-hold="" disabled=\{!canApply\} onClick=\{\(\) => apply\(\)\}/);
    assert.match(page, /<div ref=\{ctlRef\} className="sync-ctl" data-listen="">/);
});

test("a slide's row is a list item with one button for the slide, never a button around the field and the actions (DEZ-220)", () => {
    const page = fs.readFileSync(new URL("../../components/console/SyncView.jsx", import.meta.url), "utf8");
    const rows = [...page.matchAll(/<div\b[^>]*?className=(?:"|\{`)sync-row[^>]*/g)].map((m) => m[0]);
    assert.ok(rows.length > 3, "the rows are read from SyncView.jsx");
    for (const row of rows) assert.doesNotMatch(row, /role="button"/);
    assert.match(page, /<button type="button" className="sync-slide"[^>]*aria-pressed=/);
});
