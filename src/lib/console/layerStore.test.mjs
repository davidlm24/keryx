import test from "node:test";
import assert from "node:assert/strict";
import { createLayerStore } from "./layerStore.js";

test("a dialog is a layer while it is open, and leaves when it closes", () => {
    const s = createLayerStore();
    assert.equal(s.any(), false);
    const release = s.open(() => {});
    assert.equal(s.any(), true);
    release();
    release(); // twice does nothing (an effect cleaned up again)
    assert.equal(s.any(), false);
});

test("Esc closes the one on top only", () => {
    const s = createLayerStore();
    const closed = [];
    s.open(() => closed.push("below"));
    const top = s.open(() => closed.push("top"));
    assert.equal(s.closeTop(), true);
    assert.deepEqual(closed, ["top"]);
    top();
    s.closeTop();
    assert.deepEqual(closed, ["top", "below"]);
});

test("a dialog with no way to close is still a layer: Esc never reaches the one below", () => {
    const s = createLayerStore();
    const closed = [];
    s.open(() => closed.push("below"));
    s.open();
    assert.equal(s.closeTop(), false);
    assert.equal(s.any(), true);
    assert.deepEqual(closed, []);
});

// Editar este slide… open in the No ar strip, then Tela preta (from the phone,
// or B): the strip folds away with the box in it, and →, Enter and C stayed
// dead with nothing on screen to say why.
test("one whose panel left the screen holds no key, and is back when the panel is", () => {
    const s = createLayerStore();
    const closed = [];
    let seen = true;
    s.open(() => closed.push("box"), () => seen);
    assert.equal(s.any(), true);
    seen = false;
    assert.equal(s.any(), false);
    assert.equal(s.closeTop(), false);
    s.open(() => closed.push("other"));
    seen = true;
    assert.equal(s.closeTop(), true);
    assert.deepEqual(closed, ["other"], "still under the one opened later");
});

test("nothing open: nothing to close", () => {
    assert.equal(createLayerStore().closeTop(), false);
});
