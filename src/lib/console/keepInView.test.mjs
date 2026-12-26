import test from "node:test";
import assert from "node:assert/strict";
import { keepInView, openInView, mayKeepInViewAfterPointer, POINTER_SCROLL_GUARD_MS, outermost, staysInView } from "./keepInView.js";

// Cards 50 px tall, back to back: card k spans k*50 .. k*50+50.
const card = (k) => ({ start: k * 50, end: k * 50 + 50 });
const at = (scroll, k, size = 300) => keepInView({ scroll, size }, card(k), { next: card(k + 1), prev: k > 0 ? card(k - 1) : null, pad: 0 });

test("the list moves when the card on air is the next-to-last one visible (0.2.18)", () => {
    // 300 px shows cards 0..5. Card 3 on air: 2..4 visible, nothing to do.
    assert.equal(at(0, 3), null);
    // Card 5 is the last one visible: the next one (6) would be cut, so it scrolls to show it.
    assert.equal(at(0, 5), 50);
    // Card 4 is the next-to-last: its next (5) is fully visible, nothing yet.
    assert.equal(at(0, 4), null);
});

test("going back keeps the card before in view", () => {
    // Scrolled to 200 (cards 4..9 visible), card 4 on air: card 3 must show.
    assert.equal(at(200, 4), 150);
    assert.equal(at(200, 5), null);
});

test("a span of several verses, a short list, the edges", () => {
    const view = { scroll: 0, size: 300 };
    // Verses 4 and 5 on air together: their span and the next one (6).
    assert.equal(keepInView(view, { start: 200, end: 300 }, { next: card(6), prev: card(3), pad: 0 }), 50);
    // Too tall for prev + item + next: the item and the next one win.
    assert.equal(keepInView({ scroll: 0, size: 120 }, card(4), { next: card(5), prev: card(3), pad: 0 }), 180);
    // An item taller than the view: its start shows.
    assert.equal(keepInView({ scroll: 0, size: 40 }, card(2), { pad: 0 }), 100);
    // Never past the top.
    assert.equal(keepInView({ scroll: 30, size: 300 }, card(0), { next: card(1), pad: 4 }), 0);
    assert.equal(keepInView({ scroll: 0, size: 0 }, card(0)), null);
});

test("a pointer press holds the list still long enough for its double click", () => {
    assert.equal(mayKeepInViewAfterPointer(100, 100 + POINTER_SCROLL_GUARD_MS - 1), false);
    assert.equal(mayKeepInViewAfterPointer(100, 100 + POINTER_SCROLL_GUARD_MS), true);
    assert.equal(mayKeepInViewAfterPointer(null, 100), true, "keyboard and live changes still follow");
});

test("a row open to be changed: all of it in view, its buttons first when it is too tall", () => {
    const view = (scroll) => ({ scroll, size: 300 });
    assert.equal(openInView(view(0), { start: 100, end: 200 }), null, "in view: it stays");
    assert.equal(openInView(view(500), { start: 100, end: 200 }), 96, "scrolled away below: its top");
    assert.equal(openInView(view(0), { start: 250, end: 350 }), 54, "its foot past the edge");
    // Taller than the view: the foot, or the caret when it is above.
    assert.equal(openInView(view(100), { start: 100, end: 600 }, { caret: { start: 560 } }), 304);
    assert.equal(openInView(view(304), { start: 100, end: 600 }, { caret: { start: 120 } }), 116);
    assert.equal(openInView(view(9), null), null);
});

test("the tag inside a card is not a card: the row on air and the next one are measured", () => {
    const node = (name, ...kids) => ({ name, contains(o) { return o === this || kids.some((k) => k.contains(o)); } });
    const tag = node("tag");
    const row = node("row", node("glyph"), tag);
    const verse = node("verse");
    assert.deepEqual(outermost([row, tag, verse]).map((n) => n.name), ["row", "verse"]);
    assert.deepEqual(outermost([]), []);
});

test("a box that changed its size keeps what was in view, and never goes after what was not", () => {
    const row = (k) => ({ item: card(k), prev: card(k - 1), next: card(k + 1) });
    const stays = (scroll, was, size, ...rows) => staysInView({ scroll, size }, { scroll, size: was }, rows);
    // 300 px over cards 20..25; Pedidos e chat leaves 150 of them.
    // The operator scrolled away from card 3 (on air): the list stays.
    assert.equal(stays(1000, 300, 150, row(3)), null);
    assert.equal(stays(1000, 150, 300, row(3)), null, "closed again");
    // The card chosen (24) was in view and is not any more: it comes back, whatever is on air far from it.
    assert.equal(stays(1000, 300, 150, row(24), row(3)), 1154);
    assert.equal(stays(1000, 300, 150, row(21), row(3)), null, "still in view with its next: nothing moves");
    // The one after it was in view too, so it stays in view with it.
    assert.equal(stays(1000, 300, 150, row(22)), 1054);
    // Chosen but out of view: the one on air, if it was in view.
    assert.equal(stays(1000, 300, 150, row(40), row(24)), 1154);
    // A range taller than what was shown was never wholly in view.
    assert.equal(stays(1000, 300, 150, { item: { start: 900, end: 1400 }, prev: null, next: null }), null);
    assert.equal(stays(1000, 300, 150), null);
    assert.equal(stays(1000, 300, 0, row(24)), null, "hidden");
});
