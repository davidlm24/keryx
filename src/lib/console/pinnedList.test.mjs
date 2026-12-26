import test from "node:test";
import assert from "node:assert/strict";
import { staysAtEnd, asksForEnd } from "./pinnedList.js";

// A list as a browser has it: a pin puts it at the end, a box or a row that
// changes leaves `top` where it was (or takes it back to the new end), and the
// scroll event of a pin only comes afterwards.
const list = (client, height) => {
    const l = { client, height, top: 0, atEnd: true, last: 0 };
    const clamp = () => { l.top = Math.max(0, Math.min(l.top, l.height - l.client)); };
    l.pin = () => { l.top = l.height; clamp(); l.last = l.top; };
    l.event = () => { l.atEnd = staysAtEnd(l.atEnd, l.last, l); l.last = l.top; };
    l.box = (c) => { l.client = c; clamp(); };
    l.rows = (h) => { l.height = h; clamp(); };
    l.by = (d) => { l.top += d; clamp(); l.event(); };
    l.gap = () => l.height - l.client - l.top;
    return l;
};

test("the Chat opens at its last message though its box shrinks before the pin's own event", () => {
    const l = list(172, 213);
    l.pin();
    l.box(136); // the culto's strip, or the line over the field, came in
    l.event(); // of the pin, measured with the smaller box
    assert.equal(l.atEnd, true);
    l.pin(); // the box's own observer
    assert.equal(l.gap(), 0);
    // And it follows what comes while it is open.
    l.event(); l.rows(295);
    assert.equal(l.atEnd, true);
});

test("only the operator scrolling up stops it, and back at the end it follows again", () => {
    const l = list(136, 600);
    l.pin(); l.event();
    l.by(-10);
    assert.equal(l.atEnd, true, "a hair from the end still is the end");
    l.by(-10); l.by(-10);
    assert.equal(l.atEnd, false, "a slow wheel too");
    l.rows(700); l.event();
    assert.equal(l.atEnd, false, "a new row does not pull it down");
    l.by(40);
    assert.equal(l.atEnd, false, "down, not at the end yet");
    l.by(500);
    assert.equal(l.atEnd, true);
});

test("a bigger box, or a row taken out, moves the list itself and is no scroll of the operator's", () => {
    const l = list(136, 600);
    l.pin(); l.event();
    l.box(300); l.event();
    assert.equal(l.atEnd, true);
    l.rows(400); l.event();
    assert.equal(l.atEnd, true);
});

test("Ver on a list already open, and another culto on the strip, ask for the end again", () => {
    const at = { ask: 1, place: "manha" };
    assert.equal(asksForEnd(at, { ask: 2, place: "manha" }), true, "Ver, or the menu, once more");
    assert.equal(asksForEnd(at, { ask: 1, place: "noite" }), true, "another conversation");
    assert.equal(asksForEnd(at, { ask: 1, place: "manha" }), false, "an ordinary message");
});

test("a connection that drops and comes back with the same culto pulls no list", () => {
    const at = { ask: 1, place: "manha" };
    assert.equal(asksForEnd(at, { ask: 1, place: "" }), false);
    assert.equal(asksForEnd({ ask: 1, place: "" }, { ask: 1, place: "manha" }), false);
});
