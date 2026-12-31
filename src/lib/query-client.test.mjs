import { test, after } from "node:test";
import assert from "node:assert/strict";
import { onlineManager, QueryObserver } from "@tanstack/react-query";
import { queryClientInstance as client } from "./query-client.js";

const soon = (p) => Promise.race([p, new Promise((resolve) => { setTimeout(() => resolve("paused"), 300).unref(); })]);
after(() => { onlineManager.setOnline(true); client.clear(); });

// Everything KERYX reads is on this computer: the church's Wi-Fi dropping in the
// middle of a culto must not stop the Setlist from showing what was just added.
test("without internet a list is still read, and read again when it changes", async () => {
    onlineManager.setOnline(false);
    let items = 1;
    const queryKey = ["test", "items"];
    assert.equal(await soon(client.fetchQuery({ queryKey, queryFn: async () => items })), 1);

    const shown = [];
    const stop = new QueryObserver(client, { queryKey, queryFn: async () => items }).subscribe((r) => shown.push(r.data));
    items = 2;
    assert.notEqual(await soon(client.invalidateQueries({ queryKey })), "paused");
    assert.equal(shown.at(-1), 2);
    stop();
});

test("a screen of the network whose Wi-Fi came back reads everything again", async () => {
    onlineManager.setOnline(true);
    let reads = 0;
    const unmount = client.mount();
    const stop = new QueryObserver(client, { queryKey: ["test", "again"], queryFn: async () => { reads += 1; return reads; } }).subscribe(() => {});
    await soon(new Promise((resolve) => { setTimeout(resolve, 20); }));
    assert.equal(reads, 1);
    onlineManager.setOnline(false);
    onlineManager.setOnline(true);
    await new Promise((resolve) => { setTimeout(resolve, 50); });
    assert.equal(reads, 2);
    stop();
    if (typeof unmount === "function") unmount(); else client.unmount();
});
