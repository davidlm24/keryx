import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { walkList, enterAgain } from "./listWalk.js";

const at = (key, from, count = 3, mods = {}) => walkList({ key, ...mods }, from, count);

test("↓ in the search enters the list, ↑/↓ walk its rows, ↑ on the first goes back to the field (UX-015)", () => {
    assert.equal(at("ArrowDown", -1), 0);
    assert.equal(at("ArrowDown", 0), 1);
    assert.equal(at("ArrowDown", 2), 2, "the last stays: the key is still the list's, never the Prévia's slides");
    assert.equal(at("ArrowUp", 2), 1);
    assert.equal(at("ArrowUp", 0), -1, "the field");
    assert.equal(at("ArrowUp", -1), null, "in the field ↑ is the field's");
    assert.equal(at("ArrowDown", -1, 0), null, "nothing found");
    for (const key of ["ArrowLeft", "ArrowRight", "PageDown", "Enter", "Home", "a"]) assert.equal(at(key, 1), null, key);
    for (const mod of ["ctrlKey", "metaKey", "altKey", "shiftKey", "isComposing"]) assert.equal(at("ArrowDown", 0, 3, { [mod]: true }), null, mod);
});

// ↓ from the search is still looking for something: the Esc that gives up
// there ended the projection, as one on any focused row does.
test("Esc in the list entered from the search goes back to it, never ends the air; elsewhere it is the console's", () => {
    assert.equal(walkList({ key: "Escape" }, 2, 3, { looking: true }), -1);
    assert.equal(walkList({ key: "Escape" }, 2, 3), null, "a row reached with Tab, or one an Enter already used");
    assert.equal(walkList({ key: "Escape" }, -1, 3, { looking: true }), null, "in the field: it leaves the field, as always");
});

test("the second Enter on the row it prepared sends; the first never does", () => {
    const enter = { type: "keydown", key: "Enter" };
    const s = { id: "s1", last: "s1", inPrev: true };
    assert.equal(enterAgain(enter, s), true);
    assert.equal(enterAgain(enter, { ...s, last: null }), false, "already in the Prévia, but this is the first Enter");
    assert.equal(enterAgain(enter, { ...s, last: "s2" }), false);
    assert.equal(enterAgain(enter, { ...s, inPrev: false }), false, "something else took the Prévia meanwhile");
    assert.equal(enterAgain({ ...enter, repeat: true }, s), false, "a held key is one press");
    assert.equal(enterAgain({ type: "keydown", key: " " }, s), false, "Espaço prepares");
    assert.equal(enterAgain({ type: "click" }, s), false);
    assert.equal(enterAgain(undefined, s), false);
});

test("the Biblioteca, in the console and in a window of its own, is one: its search and its lists take these keys", () => {
    const src = readFileSync(new URL("../../components/console/Library.jsx", import.meta.url), "utf8");
    assert.match(src, /<Field [^>]*placeholder="Buscar…"[^>]*onKeyDown=\{searchKey\}/);
    assert.equal(src.match(/onKeyDown=\{listWalk\}/g)?.length, 2, "Letras and the media tabs");
    // What is typed now, not the list a moment behind it; and the focus leaves
    // the field, so the next Enter is the console's.
    assert.match(src, /firstOf\(q\)/);
    assert.match(src, /e\.currentTarget\.blur\(\)/);
});
