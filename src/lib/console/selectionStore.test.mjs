import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createSelectionStore } from "./selectionStore.js";

test("Esc clears the list marked last, one per press, until none is left", () => {
    const s = createSelectionStore();
    const cleared = [];
    assert.equal(s.any(), false);
    assert.equal(s.clearTop(), false, "nothing marked: Esc goes on to the air");
    s.set("lib", () => cleared.push("lib"));
    s.set("setlist", () => cleared.push("setlist"));
    s.set("lib", () => cleared.push("lib2")); // a re-render keeps its place
    assert.equal(s.any(), true);
    assert.equal(s.clearTop(), true);
    assert.deepEqual(cleared, ["setlist"]);
    assert.equal(s.clearTop(), true);
    assert.deepEqual(cleared, ["setlist", "lib2"], "the newest clear function is the one called");
    assert.equal(s.any(), false);
});

test("a list that unmarks everything leaves the store", () => {
    const s = createSelectionStore();
    s.set("lib", () => {});
    s.set("lib", null);
    assert.equal(s.any(), false);
    s.set("x", () => { throw new Error("gone"); });
    assert.equal(s.clearTop(), true, "a clear that throws still counts");
    assert.equal(s.any(), false);
});

// UX-017: a click never leaves the focus on a row, so with the rows marked
// Delete and Ctrl+A fell on the page and did nothing, under a bar that names
// them. The window hands them to the list marked last that is on screen.
test("Delete and Ctrl+A with the focus nowhere go to the list marked last that is on screen", () => {
    const s = createSelectionStore();
    const got = [];
    const keys = (name, on = true) => ({ on: () => on, down: (e) => { got.push(`${name}:${e.key}`); return e.key === "Delete"; } });
    assert.equal(s.keyDown({ key: "Delete" }), false, "nothing marked");
    s.set("lib", () => {}, keys("lib"));
    s.set("setlist", () => {}, keys("setlist"));
    assert.equal(s.keyDown({ key: "Delete" }), true);
    assert.equal(s.keyDown({ key: "x" }), false, "a key it does not take goes on to the console");
    assert.deepEqual(got, ["setlist:Delete", "setlist:x"]);
    // Behind the window, or in a tab not shown: never that list.
    s.set("setlist", () => {}, keys("setlist", false));
    s.keyDown({ key: "Delete" });
    assert.equal(got.at(-1), "lib:Delete");
    s.set("lib", null);
    assert.equal(s.keyDown({ key: "Delete" }), false);
});

test("a page's list takes the keys without counting for the console's Esc", () => {
    const s = createSelectionStore();
    s.set("planner", null, { on: () => true, down: () => true });
    assert.equal(s.any(), false);
    assert.equal(s.clearTop(), false, "the page clears its own (its escRef)");
    assert.equal(s.keyDown({ key: "Delete" }), true);
    s.set("planner", null, null);
    assert.equal(s.keyDown({ key: "Delete" }), false);
});

// The background library runs its own keys (the window hands it none: it is a
// dialog on top). They sat on the grid, so after Selecionar todos, whose
// button goes off under the focus, Delete did nothing beside "· Delete".
test("the background library takes them anywhere in it, its marks bar included", () => {
    const src = readFileSync(new URL("../../components/console/library/BackgroundLibrary.jsx", import.meta.url), "utf8");
    assert.match(src, /className="lib-dialog"[^\n]*onKeyDown=\{selectable \? \(e\) => ms\.keyDown\(e, \{ onDelete: removeMany \}\)/);
    assert.match(src, /onAll=\{\(\) => \{ ms\.all\(\); boxRef\.current\?\.focus\(/, "the focus stays in the library");
});
