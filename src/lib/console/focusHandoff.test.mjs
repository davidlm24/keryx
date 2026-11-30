import { test } from "node:test";
import assert from "node:assert/strict";
import { mayHandOffFocus, HANDOFF_MS } from "./focusHandoff.js";

test("the focus is handed back to the live keys only after a click", () => {
    assert.equal(mayHandOffFocus({ pointerAt: 1000, keyAt: 500, now: 1200 }), true, "a click just now");
    assert.equal(mayHandOffFocus({ pointerAt: 500, keyAt: 1000, now: 1200 }), false, "the keyboard came after: keep the place (Tab users)");
    assert.equal(mayHandOffFocus({ pointerAt: 0, keyAt: 0, now: 1200 }), false, "no click yet");
    assert.equal(mayHandOffFocus({ pointerAt: 1000, keyAt: 0, now: 1000 + HANDOFF_MS + 1 }), false, "a click long ago");
    assert.equal(mayHandOffFocus({ pointerAt: 1000, keyAt: 0, now: 1100, kind: "text" }), false, "never out of a text field");
});
