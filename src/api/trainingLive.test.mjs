import test from "node:test";
import assert from "node:assert/strict";
import { createTrainingBridge, isTrainingWindow } from "./trainingLive.js";
import { createLiveClient } from "./liveClient.js";

// A fake relay: what the window sends, and a way for "the console" to answer.
function fakeRelay() {
    const sent = [];
    let listener = null;
    return {
        sent,
        t: { send: (m) => sent.push(m), listen: (cb) => { listener = cb; return () => { listener = null; }; } },
        console: (msg) => listener?.({ ...msg, from: "console" }),
    };
}

test("isTrainingWindow: an output page with ?treino=1, never the console or a Janela", () => {
    assert.equal(isTrainingWindow({ pathname: "/Projection", search: "?treino=1" }), true);
    assert.equal(isTrainingWindow({ pathname: "/StageView/", search: "?treino=1" }), true);
    assert.equal(isTrainingWindow({ pathname: "/Projection", search: "" }), false);
    assert.equal(isTrainingWindow({ pathname: "/Console", search: "?treino=1" }), false);
    assert.equal(isTrainingWindow({ pathname: "/Janela", search: "?treino=1" }), false);
    assert.equal(isTrainingWindow({ pathname: "/", search: "?treino=1" }), false);
    assert.equal(isTrainingWindow(null), false);
});

test("the training bridge reads only what the console sends, and asks for it", async () => {
    const r = fakeRelay();
    const live = createLiveClient(createTrainingBridge(r.t), { retryDelays: [], schedule: () => {} });
    const seen = [];
    live.subscribe((doc) => seen.push(doc?.rev));
    assert.deepEqual(r.sent, [{ type: "simulation.ready", from: "janela" }]);
    // Another window's message, or a page's, never counts.
    r.console({ type: "console.prev", stage: null });
    assert.equal(live.current(), null);
    r.console({ type: "simulation.state", live: { rev: 4, content: { title: "Hino" } }, now: Date.now() + 1000 });
    await new Promise((res) => setTimeout(res, 0));
    assert.equal(live.current().content.title, "Hino");
    assert.ok(live.now() - Date.now() > 900, "the console's clock");
    r.console({ type: "simulation.state", live: { rev: 5, content: { title: "Salmo" } } });
    assert.equal(live.current().content.title, "Salmo");
    assert.deepEqual(seen, [4, 5]);
});

test("an op from a training window goes to the console, never anywhere else", async () => {
    const r = fakeRelay();
    const live = createLiveClient(createTrainingBridge(r.t), { retryDelays: [], schedule: () => {} });
    r.console({ type: "simulation.state", live: { rev: 1 } });
    const doc = await live.call("content.next", {});
    assert.equal(doc.rev, 1, "nothing changes until the console answers");
    assert.deepEqual(r.sent.at(-1), { type: "simulation.op", from: "janela", op: "content.next", args: {} });
});
