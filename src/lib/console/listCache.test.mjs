import test from "node:test";
import assert from "node:assert/strict";
import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { applyChanges, followList, COALESCE_MS, MAX_EVENTS } from "./listCache.js";

const rows = (...titles) => titles.map((title) => ({ id: title, title }));
const names = (list) => list && list.map((r) => r.title);
const put = (type, id, title) => ({ type, id, data: { id, title } });

test("a row replaced, added in its place, moved and taken off, as the database would list it", () => {
    const list = rows("Aleluia", "Grande", "Santo");
    assert.deepEqual(applyChanges(list, [{ type: "update", id: "Grande", data: { id: "Grande", title: "Grande", artist: "x" } }], "title")[1].artist, "x");
    assert.deepEqual(names(applyChanges(list, [put("create", "n", "Deus")], "title")), ["Aleluia", "Deus", "Grande", "Santo"]);
    assert.deepEqual(names(applyChanges(list, [put("create", "n", "santo")], "title")), ["Aleluia", "Grande", "Santo", "santo"], "capitals first, as SQLite sorts");
    assert.deepEqual(names(applyChanges(list, [put("update", "Aleluia", "Zelo")], "title")), ["Grande", "Santo", "Zelo"]);
    assert.deepEqual(names(applyChanges(list, [{ type: "delete", id: "Grande" }], "title")), ["Aleluia", "Santo"]);
    assert.deepEqual(names(applyChanges(list, [put("create", "n", "Novo"), put("update", "n", "Bom"), { type: "delete", id: "Santo" }], "title")), ["Aleluia", "Bom", "Grande"]);
    assert.deepEqual(names(list), ["Aleluia", "Grande", "Santo"], "the old list is not touched");
});

test("the newest first, numbers, empty values, equals and a list with no sort", () => {
    const by = (field, ...values) => values.map((v, i) => ({ id: `r${i}`, [field]: v }));
    const add = (list, field, v, sort) => applyChanges(list, [{ type: "create", id: "n", data: { id: "n", [field]: v } }], sort).map((r) => r.id);
    assert.deepEqual(add(by("created_date", "2026-12-20", "2026-12-10"), "created_date", "2026-12-22", "-created_date"), ["n", "r0", "r1"]);
    assert.deepEqual(add(by("created_date", "2026-12-20", "2026-12-10"), "created_date", "2026-12-20", "-created_date"), ["n", "r0", "r1"], "made last: first of its equals");
    assert.deepEqual(add(by("title", "A", "B", "B", "C"), "title", "B", "title"), ["r0", "r1", "r2", "n", "r3"], "and last of them the other way");
    assert.deepEqual(add(by("minutes", null, 5, 10, 60), "minutes", 15, "minutes"), ["r0", "r1", "r2", "n", "r3"]);
    assert.deepEqual(add(by("minutes", 5), "minutes", null, "minutes"), ["n", "r0"]);
    assert.deepEqual(add(by("url", "z", "a"), "url", "b", ""), ["r0", "r1", "n"]);
});

test("what the events cannot say is read again", () => {
    assert.equal(applyChanges(rows("A", "B"), [put("update", "x", "C")], "title"), null, "a row the list never had");
    assert.equal(applyChanges(rows("A", "B", "C"), [put("update", "A", "C")], "title"), null, "its place among equals");
    assert.equal(applyChanges(rows("A"), [{ type: "update", id: "A" }], "title"), null);
});

// The list as useList reads it: one query, and a table that says its changes.
function table(initial) {
    const client = new QueryClient();
    const heard = new Set();
    const t = {
        client, reads: 0, rows: initial,
        subscribe: (fn) => { heard.add(fn); return () => heard.delete(fn); },
        say: (change) => heard.forEach((fn) => fn(change)),
        list: () => client.getQueryData(["console", "Song"]),
        listeners: () => heard.size,
        mount: () => {
            const off = followList(client, "Song", t.subscribe, "title");
            const watch = new QueryObserver(client, { queryKey: ["console", "Song"], queryFn: async () => { t.reads += 1; return t.rows.slice(); }, staleTime: 60_000 }).subscribe(() => {});
            return () => { off(); watch(); };
        },
    };
    return t;
}
const wait = (ms) => new Promise((done) => { setTimeout(done, ms); });

test("one song saved reads no list, with two components on it; a burst reads it once", async () => {
    const t = table(rows("A", "B"));
    const outs = [t.mount(), t.mount()];
    assert.equal(t.listeners(), 1, "one subscription in the window");
    await wait(20);
    assert.equal(t.reads, 1);
    t.say({ type: "update", id: "B", data: { id: "B", title: "B", lyrics: "nova" } });
    await wait(COALESCE_MS + 30);
    assert.equal(t.reads, 1, "the event was enough");
    assert.equal(t.list()[1].lyrics, "nova");

    for (let i = 0; i <= MAX_EVENTS; i += 1) t.say(put("create", `n${i}`, `N${i}`));
    await wait(COALESCE_MS + 30);
    assert.equal(t.reads, 2, "once for all of them");

    outs[0]();
    t.say({ type: "delete", id: "A" });
    await wait(COALESCE_MS + 30);
    assert.deepEqual(names(t.list()), ["B"], "the other component still follows");
    outs[1]();
    assert.equal(t.listeners(), 0);
    // Nobody heard what came next: whoever reads it now asks the database.
    t.rows = rows("B", "C");
    const again = t.mount();
    await wait(20);
    assert.deepEqual(names(t.list()), ["B", "C"]);
    again();
    t.client.clear();
});

test("a change while the list is being read is not lost", async () => {
    const t = table(rows("A"));
    let release;
    const gate = new Promise((done) => { release = done; });
    const off = followList(t.client, "Song", t.subscribe, "title");
    let first = true;
    const watch = new QueryObserver(t.client, { queryKey: ["console", "Song"], queryFn: async () => { const now = t.rows.slice(); if (first) { first = false; await gate; } return now; } }).subscribe(() => {});
    t.rows = rows("A", "B");
    t.say(put("create", "B", "B"));
    await wait(COALESCE_MS + 30);
    release();
    await wait(COALESCE_MS + 30);
    assert.deepEqual(names(t.list()), ["A", "B"]);
    off();
    watch();
    t.client.clear();
});
