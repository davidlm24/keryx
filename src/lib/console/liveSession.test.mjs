import test from "node:test";
import assert from "node:assert/strict";
import { applyOp, emptyState, restoreState } from "../../../shared/live-state.mjs";
import { shift } from "../../../electron/liveClock.cjs";
import { nextItems } from "../network/views.js";
import { sessionFor, sessionStale, SESSION_IDLE_MS } from "./liveSession.js";

const T0 = Date.UTC(2026, 11, 6, 22, 0, 0);
const HOUR = 3_600_000;
const WEEK = 7 * 24 * HOUR;
// What the console's send does with the session (useConsole's send).
const sent = (live, { culto = null, item = null, index = 0, active = null }, at) => {
    const start = sessionFor(live, { refServiceId: culto, activeServiceId: active }, at);
    let s = start ? applyOp(live, "session.start", start, at) : live;
    s = applyOp(s, "content.show", { title: item || "Verso", slides: [{ text: "um" }], ref: { serviceItemId: item } }, at);
    return item ? applyOp(s, "session.item", { itemId: item, index }, at) : s;
};
const A = [{ id: "a1" }, { id: "a2" }, { id: "a3" }];
const B = [{ id: "b1" }, { id: "b2" }];

test("the next culto starts its own session: its clock and its items, not last week's", () => {
    const sunday = sent(emptyState(T0), { culto: "A", item: "a1" }, T0);
    const saved = JSON.parse(JSON.stringify(applyOp(sunday, "clear", {}, T0 + 2 * HOUR)));
    const next = sent(restoreState(saved, T0 + WEEK), { culto: "B", item: "b1" }, T0 + WEEK);
    assert.equal(next.session.serviceId, "B");
    assert.equal(next.session.startedAt, T0 + WEEK, "Culto há starts at zero (it said 168 h)");
    assert.deepEqual(nextItems(B, next.session).map((i) => i.id), ["b2"]);
    assert.deepEqual(nextItems(A, sunday.session).map((i) => i.id), ["a2", "a3"]);
});

test("another culto the same hour, by its item or by the one the console shows", () => {
    const live = sent(emptyState(T0), { culto: "A", item: "a1" }, T0);
    assert.deepEqual(sessionFor(live, { refServiceId: "B" }, T0 + 1000), { serviceId: "B" });
    assert.deepEqual(sessionFor(live, { activeServiceId: "B" }, T0 + 1000), { serviceId: "B" });
    assert.equal(sessionFor(live, { refServiceId: "A", activeServiceId: "B" }, T0 + 1000), null, "the item's own culto wins");
});

test("in the same culto the session goes on: its items, a verse, a song of the Biblioteca", () => {
    let live = sent(emptyState(T0), { culto: "A", item: "a1" }, T0);
    live = sent(live, { culto: "A", item: "a2", index: 1 }, T0 + HOUR);
    live = sent(live, { active: "A" }, T0 + 2 * HOUR);
    live = sent(live, {}, T0 + 2.5 * HOUR);
    assert.equal(live.session.startedAt, T0);
    assert.equal(live.session.itemId, "a2");
});

test("a session begun with no culto known is not restarted by the first Setlist item", () => {
    const live = sent(emptyState(T0), {}, T0);
    assert.equal(live.session.serviceId, null);
    assert.equal(sessionFor(live, { refServiceId: "A" }, T0 + 5000), null, "Culto há keeps counting");
});

test("past midnight is the same service; hours with nothing sent are not (the shared Setlist has one id for ever)", () => {
    const before = sent(emptyState(T0), { culto: "lista", item: "a1" }, T0 + HOUR);
    assert.equal(sessionFor(before, { refServiceId: "lista" }, T0 + 3 * HOUR), null, "a vigil");
    assert.deepEqual(sessionFor(before, { refServiceId: "lista" }, T0 + WEEK), { serviceId: "lista" });
    assert.equal(sessionStale(before, T0 + HOUR + SESSION_IDLE_MS - 1), false);
    assert.equal(sessionStale(before, T0 + HOUR + SESSION_IDLE_MS), true);
    // What counts is the last thing sent, not the last Setlist item.
    const verses = sent(before, {}, T0 + 4 * HOUR);
    assert.equal(sessionStale(verses, T0 + 6 * HOUR), false);
    assert.equal(sessionStale(applyOp(verses, "clear", {}, T0 + 5 * HOUR), T0 + 6 * HOUR), false, "after Esc too");
});

// DEZ-316: the live state's times go with the clock (electron/liveClock.cjs);
// when an item went up, and when the last one left, stay as they were written.
test("the computer's clock put right: the service goes on, and next week's still starts its own", () => {
    for (const ms of [24 * HOUR, -24 * HOUR, -52 * WEEK]) {
        const live = [3, 6].reduce((s, h) => sent(s, {}, T0 + h * HOUR), sent(emptyState(T0), { culto: "A", item: "a1" }, T0));
        assert.equal(live.session.startedAt, T0);
        const at = T0 + 6 * HOUR + 60_000 + ms;
        const moved = shift(live, ms);
        assert.equal(sessionStale(moved, at), false, `${ms}: a verse a minute ago`);
        assert.equal(sessionStale(moved, at + SESSION_IDLE_MS), true, `${ms}: hours with nothing sent`);
        assert.equal(sessionStale(applyOp(moved, "clear", {}, at), at + SESSION_IDLE_MS), true, `${ms}: after Esc`);
        assert.equal(sessionStale(shift(applyOp(live, "clear", {}, at - ms), ms), at + WEEK), true, `${ms}: ended before the clock moved`);
    }
});

test("KERYX opened with the computer's clock years behind: last week's session is over", () => {
    const saved = JSON.parse(JSON.stringify(sent(emptyState(T0), { culto: "A", item: "a1" }, T0)));
    const at = Date.UTC(2015, 0, 1);
    assert.equal(sessionStale(restoreState(saved, at), at), true);
});

test("a restart in the middle of the service keeps it (after a crash, or not)", () => {
    const live = JSON.parse(JSON.stringify(sent(emptyState(T0), { culto: "A", item: "a1" }, T0)));
    for (const afterCrash of [true, false]) {
        const back = restoreState(live, T0 + 10 * 60_000, { afterCrash });
        assert.equal(sessionStale(back, T0 + 10 * 60_000), false);
        assert.equal(sessionFor(back, { refServiceId: "A" }, T0 + 10 * 60_000), null);
    }
    assert.equal(sessionStale(null, T0), false);
    assert.equal(sessionStale(emptyState(T0), T0), false);
});
