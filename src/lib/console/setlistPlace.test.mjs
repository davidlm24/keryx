import test from "node:test";
import assert from "node:assert/strict";
import { rememberPlace, withPlace } from "./setlistPlace.js";
import { neighbours } from "./setlist.js";
import { nextPlayable, endActionOf, waitStep } from "./autoplay.js";
import { nextEntries } from "./paletteSearch.js";

const items = [
    { id: "s1", type: "SECTION", title: "Louvor" }, { id: "a", type: "SONG", title: "Abertura", contentId: "x1", duration: 240 },
    { id: "b", type: "SONG", title: "Louvor 2", contentId: "x2", duration: 300, end_action: "loop", take_id: "t2", notes: "x".repeat(50) },
    { id: "c", type: "BIBLE", title: "Pregação", contentId: "x3", duration: 60 }, { id: "d", type: "SONG", title: "Final", contentId: "x4", duration: 240 },
];
const without = (...ids) => items.filter((i) => !ids.includes(i.id));
const on = { serviceId: "svc", airItemId: "b" };
const mem = rememberPlace(null, { ...on, items });
const around = (list, o = on) => { const n = neighbours(withPlace(list, mem, o), o.airItemId); return [n.prev?.id || null, n.next?.id || null]; };

test("the item on air that left the Setlist keeps its place (DEZ-268)", () => {
    assert.deepEqual(around(items), ["a", "c"]);
    assert.equal(withPlace(items, mem, on), items, "in the list: the list as it is");
    // Taken out, or disabled on another computer (useRundown leaves it out).
    assert.deepEqual(around(without("b")), ["a", "c"]);
    assert.deepEqual(around(without("b", "c")), ["a", "d"], "the one after it too");
    assert.deepEqual(around(without("a", "b")), [null, "c"]);
    assert.deepEqual(around(without("b", "c", "d")), ["a", null], "nothing after it: no next, never the first");
    // What took its slot comes next; the list turned round, what followed it still does.
    const added = [...without("b")]; added.splice(2, 0, { id: "n", type: "SONG" });
    assert.deepEqual(around(added), ["a", "n"]);
    assert.deepEqual(around([items[3], items[1], items[4]]), [null, "c"], "Pregação moved to the top");
    // Never seen in this list, another culto, nothing on air: the first playable, as always.
    assert.deepEqual(around(without("b"), { serviceId: "outro", airItemId: "b" }), [null, "a"]);
    assert.deepEqual(around(without("b"), { serviceId: "svc", airItemId: "z" }), [null, "a"]);
    assert.deepEqual(around(without("b"), { serviceId: "svc", airItemId: null }), [null, "a"]);
    assert.deepEqual(around([{ id: "q", type: "SONG" }]), [null, "q"], "a list with nothing of the old one");
    assert.deepEqual(withPlace([], mem, on), []);
    // Sent before KERYX was closed (restoreState: itemAt null) and tidied out
    // since: nothing is on air, the culto starts at its first item.
    assert.deepEqual(around(without("b"), { ...on, itemAt: null }), [null, "a"]);
    assert.deepEqual(around(items, { ...on, itemAt: null }), ["a", "c"], "still in the list: from it, as always");
    assert.deepEqual(around(without("b"), { ...on, itemAt: 1000 }), ["a", "c"], "sent since, or kept through a crash");
});

test("the place is remembered while the item is there, and only then", () => {
    assert.equal(rememberPlace(mem, { ...on, items }), mem, "nothing changed: the same object");
    assert.equal(rememberPlace(mem, { ...on, items: without("b") }), mem);
    assert.equal(rememberPlace(mem, { serviceId: "outro", airItemId: "b", items: [{ id: "q" }] }), mem, "another culto on screen meanwhile");
    assert.equal(rememberPlace(null, { ...on, items: without("b") }), null);
    const moved = rememberPlace(mem, { ...on, items: without("a") });
    assert.deepEqual([moved.before, moved.after], [["s1"], ["c", "d"]]);
    assert.equal(rememberPlace(mem, { ...on, items: items.map((i) => (i.id === "b" ? { ...i, duration: 10 } : i)) }).item.duration, 10);
    // It is kept as JSON on this computer (a reload, a Setlist in its own window): small, and it reads back.
    const text = JSON.stringify(mem);
    assert.ok(!text.includes("xxxx"), "never the item's notes");
    assert.equal(neighbours(withPlace(without("b"), JSON.parse(text), on), "b").next.id, "c");
    for (const junk of [undefined, null, {}, { serviceId: "svc" }, { serviceId: "svc", item: { id: "b" } }, "x"]) assert.deepEqual(withPlace(without("b"), junk, on), without("b"));
});

test("the row that left is never sent, and Autoplay goes on from it (DEZ-272)", () => {
    const kept = withPlace(without("b"), mem, on);
    const row = kept.find((i) => i.id === "b");
    assert.equal(row.enabled, false);
    assert.equal(neighbours(kept, "c").prev.id, "a", "never the previous of another");
    assert.equal(nextPlayable(kept, "b").id, "c");
    assert.equal(nextPlayable(withPlace(without("b", "c", "d"), mem, on), "b"), null);
    // Still what the watcher needs of it; Repetir has nothing to repeat any more.
    assert.deepEqual([row.type, row.contentId, row.duration, row.take_id], ["SONG", "x2", 300, "t2"]);
    assert.equal(endActionOf(items[2], { autoplay: true }), "loop");
    assert.equal(endActionOf(row, { autoplay: true }), "next");
    assert.equal(endActionOf({ ...row, end_action: "stop" }, { autoplay: true }), "stop");
    assert.equal(endActionOf(row, { autoplay: false }), "stop");
});

test("the countdown: the next one taken out gives way to the one after it (DEZ-272)", () => {
    const pending = { kind: "count", nextId: "c", fromId: "b", since: 1000 };
    const live = { session: { itemId: "b", itemAt: 10 }, content: { startedAt: 10 } };
    const wait = (list, o = {}) => waitStep(pending, { live, on: true, items: list, kept: withPlace(list, mem, { ...on, ...o.at }), ...o });
    assert.deepEqual(wait(items), { keep: true, from: null });
    assert.deepEqual(wait(without("b")), { keep: true, from: null }, "the one that ended left: the count goes on");
    const list = without("c");
    const step = wait(list);
    assert.deepEqual([step.keep, step.from.id, nextPlayable(list, step.from.id).id], [false, "b", "d"]);
    // Both gone: still the one after them; nothing after, nothing to send (the console says so).
    const both = wait(without("b", "c"));
    assert.equal(nextPlayable(withPlace(without("b", "c"), mem, on), both.from.id).id, "d");
    // Something sent meanwhile, the switch off, another culto: it just stops.
    const stop = { keep: false, from: null };
    assert.deepEqual(wait(list, { live: { ...live, content: { startedAt: 2000 } } }), stop);
    assert.deepEqual(wait(items, { on: false }), stop);
    assert.deepEqual(wait([{ id: "q" }], { at: { serviceId: "outro" } }), stop);
});

test("the search's Próximos na setlist start at the next one too (DEZ-268)", () => {
    const list = without("s1", "b");
    assert.deepEqual(nextEntries(list, "b", 3, "c").map((x) => [x.it.id, x.i]), [["c", 1], ["d", 2]]);
    assert.deepEqual(nextEntries(list, "b", 3, null), [], "it was the last");
    assert.deepEqual(nextEntries(list, "a", 3, "c").map((x) => x.it.id), ["c", "d"]);
});
