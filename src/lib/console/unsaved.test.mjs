import test from "node:test";
import assert from "node:assert/strict";
import { createUnsaved } from "./unsaved.js";

test("the window says it holds unsaved changes while any page does, and tells who listens only when that changes", () => {
    const u = createUnsaved();
    let told = 0;
    const off = u.subscribe(() => { told += 1; });
    assert.equal(u.any(), false);
    const song = u.hold();
    const theme = u.hold();
    assert.equal(u.any(), true);
    assert.equal(told, 1);
    song();
    song(); // a cleanup run twice counts once
    assert.equal(u.any(), true, "the theme under it still has changes");
    theme();
    assert.equal(u.any(), false);
    assert.equal(told, 2);
    off();
    u.hold();
    assert.equal(told, 2);
});
