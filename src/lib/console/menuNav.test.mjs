import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { menuStep, ACCESS_KEYS, accessParts, menuBarKey, altTap, focusAfterClose, leavesRow } from "./menuNav.js";
import { MENU_IDS, buildMenus } from "./menuBar.js";

const items = [{}, { disabled: true }, {}, {}, { disabled: true }];

test("menuStep: ↓ / ↑ walk round the ends and skip disabled items", () => {
    assert.equal(menuStep(items, -1, "ArrowDown"), 0);
    assert.equal(menuStep(items, 0, "ArrowDown"), 2);
    assert.equal(menuStep(items, 3, "ArrowDown"), 0);
    assert.equal(menuStep(items, 0, "ArrowUp"), 3);
    assert.equal(menuStep(items, -1, "ArrowUp"), 3);
    assert.equal(menuStep(items, 2, "ArrowUp"), 0);
});

test("menuStep: Home / End, other keys and empty menus", () => {
    assert.equal(menuStep(items, 3, "Home"), 0);
    assert.equal(menuStep(items, 0, "End"), 3);
    assert.equal(menuStep(items, 0, "Enter"), null);
    assert.equal(menuStep([], 0, "ArrowDown"), null);
    assert.equal(menuStep([{ disabled: true }], -1, "ArrowDown"), null);
});

test("access keys: one letter per menu of the bar, all different, each in its label", () => {
    assert.deepEqual(Object.keys(ACCESS_KEYS), MENU_IDS);
    assert.equal(new Set(Object.values(ACCESS_KEYS)).size, MENU_IDS.length);
    for (const m of buildMenus({})) assert.notEqual(accessParts(m.label, ACCESS_KEYS[m.id])[1], "", m.label);
    assert.deepEqual(accessParts("Mídia", "d"), ["Mí", "d", "ia"]);
    assert.deepEqual(accessParts("Música", "m"), ["", "M", "úsica"]);
    assert.deepEqual(accessParts("Culto", "x"), ["Culto", "", ""]);
});

test("menuBarKey: F10 focuses the bar, Alt+letter opens its menu, AltGr types", () => {
    assert.equal(menuBarKey({ key: "F10" }), "bar");
    assert.equal(menuBarKey({ key: "F10", shiftKey: true }), null);
    assert.equal(menuBarKey({ key: "c", altKey: true }), "open:culto");
    assert.equal(menuBarKey({ key: "D", altKey: true }), "open:midia");
    assert.equal(menuBarKey({ key: "f", altKey: true, code: "KeyF" }), "open:ferramentas");
    assert.equal(menuBarKey({ key: "c", altKey: true, ctrlKey: true }), null);
    assert.equal(menuBarKey({ key: "x", altKey: true }), null);
    assert.equal(menuBarKey({ key: "c" }), null);
    assert.equal(menuBarKey({ key: "ArrowUp", altKey: true }), null);
});

test("altTap: Alt alone focuses the bar; Alt with another key or a click does not", () => {
    const run = (events) => events.reduce((acc, ev) => { const r = altTap(acc.state, ev); return { state: r.state, fires: acc.fires + (r.fire ? 1 : 0) }; }, { state: null, fires: 0 }).fires;
    assert.equal(run([{ type: "keydown", key: "Alt" }, { type: "keyup", key: "Alt" }]), 1);
    assert.equal(run([{ type: "keydown", key: "Alt" }, { type: "keydown", key: "Alt", repeat: true }, { type: "keyup", key: "Alt" }]), 1);
    assert.equal(run([{ type: "keydown", key: "Alt" }, { type: "keydown", key: "c" }, { type: "keyup", key: "c" }, { type: "keyup", key: "Alt" }]), 0);
    assert.equal(run([{ type: "keydown", key: "Alt" }, { type: "pointerdown" }, { type: "keyup", key: "Alt" }]), 0);
    assert.equal(run([{ type: "keyup", key: "Alt" }]), 0);
});

test("focusAfterClose: the trigger only when the keyboard opened and closed it, and the focus is free", () => {
    const t = {};
    assert.equal(focusAfterClose({ openedBy: "key", closedBy: "key", focusFree: true, trigger: t }), "trigger");
    assert.equal(focusAfterClose({ openedBy: "pointer", closedBy: "key", focusFree: true, trigger: t }), "none");
    assert.equal(focusAfterClose({ openedBy: "key", closedBy: "pointer", focusFree: true, trigger: t }), "none");
    assert.equal(focusAfterClose({ openedBy: "key", closedBy: "key", focusFree: false, trigger: t }), "none");
    assert.equal(focusAfterClose({ openedBy: "key", closedBy: "key", focusFree: true, trigger: null }), "none");
});

test("subAim: a submenu opens on a rest, a click or the keys; passing over never opens one (2026-11-28)", async () => {
    const { subAim, SUB_OPEN_MS, SUB_CLOSE_MS } = await import("./menuNav.js");
    // Resting on an item with a submenu: it opens after SUB_OPEN_MS.
    assert.deepEqual(subAim(null, { type: "enter", i: 2, sub: true }), { later: { ms: SUB_OPEN_MS, open: { i: 2, byKey: false } } });
    // Passing over it to the item below: the opening waiting is dropped.
    assert.deepEqual(subAim(null, { type: "enter", i: 3, sub: false, pending: { i: 2 } }), { later: null });
    // A disabled item never opens one, by the pointer or a click.
    assert.deepEqual(subAim(null, { type: "enter", i: 2, sub: true, disabled: true }), { later: null });
    assert.deepEqual(subAim(null, { type: "click", i: 2, sub: true, disabled: true }), { keep: true });
    // A click opens at once, and on the open item keeps it open (never toggles shut).
    assert.deepEqual(subAim(null, { type: "click", i: 2, sub: true }), { now: { i: 2, byKey: false }, later: null });
    assert.deepEqual(subAim({ i: 2 }, { type: "click", i: 2, sub: true }), { now: { i: 2, byKey: false }, later: null });
    // Open: crossing the other items on the way into it waits SUB_CLOSE_MS, once.
    assert.deepEqual(subAim({ i: 2 }, { type: "enter", i: 3, sub: false }), { later: { ms: SUB_CLOSE_MS, open: null } });
    assert.deepEqual(subAim({ i: 2 }, { type: "enter", i: 4, sub: false, pending: null }), { keep: true }, "the tolerance is not stretched");
    // Reaching the submenu, or coming back to its item, keeps it.
    assert.deepEqual(subAim({ i: 2 }, { type: "sub", pending: null }), { later: null });
    assert.deepEqual(subAim({ i: 2 }, { type: "enter", i: 2, sub: true, pending: null }), { later: null });
    // Another item with a submenu takes over after the tolerance.
    assert.deepEqual(subAim({ i: 2 }, { type: "enter", i: 5, sub: true }), { later: { ms: SUB_CLOSE_MS, open: { i: 5, byKey: false } } });
    // Out of the menu: an open submenu closes after the tolerance; nothing open, nothing waits.
    assert.deepEqual(subAim({ i: 2 }, { type: "leave" }), { later: { ms: SUB_CLOSE_MS, open: null } });
    assert.deepEqual(subAim(null, { type: "leave", pending: { i: 2 } }), { later: null });
    assert.ok(SUB_OPEN_MS === 200 && SUB_CLOSE_MS === 300);
});

// DEZ-216: Esc on a right-click menu opened with Shift+F10, or on the colour
// pop, left the keyboard at the top of the page. What holds the open state
// gives the focus back (Menu.jsx useFocusReturn, focusAfterClose above).
test("right-click menus and the small pops give the focus back to what opened them", () => {
    const read = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), "utf8");
    for (const host of ["pages/Console.jsx", "pages/Janela.jsx"]) {
        const src = read(host);
        assert.ok(src.includes("useFocusReturn(Boolean(ctxMenu))"), host);
        // Before the popovers' own: an item that opens one hands it the row,
        // not the menu item that is gone.
        const pops = src.indexOf("useFocusReturn(Boolean(open)");
        assert.ok(pops < 0 || src.indexOf("useFocusReturn(Boolean(ctxMenu))") < pops, `${host}: order`);
    }
    for (const pop of ["components/console/ColorPop.jsx", "components/editor/TextBar.jsx"]) assert.ok(read(pop).includes("useFocusReturn(open)"), pop);
});

test("leavesRow: the pointer out of the window is not out of the row (it threw)", () => {
    // As the browser's: contains() refuses what is not a node of the page.
    const node = (...kids) => ({ nodeType: 1, contains(x) { if (!x?.nodeType) throw new TypeError("parameter 1 is not of type 'Node'."); return x === this || kids.includes(x); } });
    const inner = node();
    const row = node(inner);
    const sub = node();
    assert.equal(leavesRow({ location: {} }, row, sub), false, "the window itself");
    assert.equal(leavesRow(null, row, sub), false);
    assert.equal(leavesRow(inner, row, sub), false);
    assert.equal(leavesRow(sub, row, sub), false);
    assert.equal(leavesRow(node(), row, sub), true);
    assert.equal(leavesRow(node(), row, null), true, "no submenu open");
});
