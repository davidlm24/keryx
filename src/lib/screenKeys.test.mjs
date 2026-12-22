import test from "node:test";
import assert from "node:assert/strict";
import { screenKeyOp } from "./screenKeys.js";

const body = { tagName: "BODY", closest: () => null, matches: () => false };
const press = (key, live, prefs = null, mods = {}) => screenKeyOp({ key, target: body, ctrlKey: false, metaKey: false, altKey: false, ...mods }, live, prefs);
const song = { content: { kind: "lyrics", index: 1, startedAt: 500 }, screen: "show" };
const of = { of: 500 };

test("← → and the clicker's PageUp / PageDown move the slide on air", () => {
    assert.deepEqual(press("ArrowRight", song), ["content.next", of]);
    assert.deepEqual(press("PageDown", song), ["content.next", of]);
    assert.deepEqual(press("ArrowLeft", song), ["content.prev", of]);
    assert.deepEqual(press("PageUp", song), ["content.prev", of]);
});

test("the slide keys do nothing with no slides on air or while locked", () => {
    assert.equal(press("ArrowRight", { screen: "show" }), null);
    assert.equal(press("ArrowRight", null), null);
    assert.equal(press("ArrowLeft", { ...song, locked: true }), null);
});

test("the slide keys stop under an aviso, a timer or a video, as on the console (UX-012)", () => {
    for (const over of [{ communication: { title: "Almoço" } }, { tool: { mode: "timer" } }, { media: { kind: "video" } }, { video: { kind: "youtube", shownAt: 900 } }]) {
        for (const key of ["ArrowRight", "PageDown", "ArrowLeft", "PageUp"]) assert.equal(press(key, { ...song, ...over }), null, JSON.stringify(over));
        assert.deepEqual(press("Escape", { ...song, ...over }), ["clear", {}]);
    }
    // Its own clip, sent with it, and Tela preta are no cover.
    assert.deepEqual(press("ArrowRight", { ...song, video: { kind: "video", shownAt: 500 } }), ["content.next", of]);
    assert.deepEqual(press("ArrowRight", { ...song, screen: "black" }), ["content.next", of]);
});

test("Space, ↑/↓ and Enter are the console's: an output ignores them", () => {
    assert.equal(press(" ", song), null, "Space is Tocar/Pausar on the console, never the next slide");
    assert.equal(press("ArrowUp", song), null);
    assert.equal(press("ArrowDown", song), null);
    assert.equal(press("Enter", song), null);
    assert.equal(press("/", song), null);
});

test("B and L toggle Tela preta and the logo, locked too", () => {
    assert.deepEqual(press("b", song), ["screen.set", { mode: "black" }]);
    assert.deepEqual(press("B", { ...song, screen: "black" }), ["screen.set", { mode: "show" }]);
    assert.deepEqual(press("l", { ...song, screen: "black" }), ["screen.set", { mode: "logo" }]);
    assert.deepEqual(press("L", { ...song, screen: "logo" }), ["screen.set", { mode: "show" }]);
    assert.deepEqual(press("b", { ...song, locked: true }), ["screen.set", { mode: "black" }]);
});

test("C clears the text and Esc takes everything down", () => {
    assert.deepEqual(press("c", song), ["text.clear", {}]);
    assert.deepEqual(press("Escape", song), ["clear", {}]);
});

test("the church's Transições ride along", () => {
    const prefs = { clear_transition: "fade", clear_transition_ms: 600, screen_transition: true };
    assert.deepEqual(press("Escape", song, prefs), ["clear", { fade: 600 }]);
    assert.deepEqual(press("c", song, prefs), ["text.clear", { fade: 600 }]);
    assert.deepEqual(press("b", song, prefs), ["screen.set", { mode: "black", fade: 600 }]);
    assert.deepEqual(press("b", song, { ...prefs, screen_transition: false }), ["screen.set", { mode: "black" }]);
    assert.deepEqual(press("ArrowRight", song, prefs), ["content.next", of]);
});

test("a key with Ctrl, Alt or Cmd is not a screen key", () => {
    assert.equal(press("b", song, null, { ctrlKey: true }), null);
    assert.equal(press("l", song, null, { altKey: true }), null);
    assert.equal(press("ArrowRight", song, null, { metaKey: true }), null);
});

test("Esc follows the church's choice: an output ends the air only when Esc ends at once", () => {
    const live = { content: { slides: [{ text: "a" }], index: 0 } };
    assert.equal(press("Escape", live, { esc_key: "end" })?.[0], "clear");
    assert.equal(press("Escape", live, null)?.[0], "clear", "no prefs read yet: as always");
    assert.equal(press("Escape", live, { esc_key: "ask" }), null, "an output window cannot ask");
    assert.equal(press("Escape", live, { esc_key: "off" }), null);
});

// DEZ-248: the church turned the letters off (or asked for Shift), and in a
// clicked Projeção a bare B still blacked the screens out.
test("the letters follow the church's Teclas de uma letra on an output too", () => {
    const off = { letter_keys: "off" };
    const shift = { letter_keys: "shift" };
    for (const k of ["b", "l", "c"]) {
        assert.equal(press(k, song, off), null, `${k} off`);
        assert.equal(press(k.toUpperCase(), song, off, { shiftKey: true }), null, `Shift+${k} off`);
        assert.equal(press(k, song, shift), null, `${k} com Shift`);
        assert.ok(press(k.toUpperCase(), song, shift, { shiftKey: true }), `Shift+${k} com Shift`);
        for (const prefs of [null, {}, { letter_keys: null }, { letter_keys: "on" }]) assert.ok(press(k, song, prefs), `${k} by default`);
    }
    for (const prefs of [off, shift]) {
        assert.equal(press("ArrowRight", song, prefs)[0], "content.next");
        assert.equal(press("PageUp", song, prefs)[0], "content.prev");
        assert.equal(press("Escape", song, prefs)[0], "clear");
    }
});
