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

test("nothing open: nothing to close", () => {
    assert.equal(createLayerStore().closeTop(), false);
});
