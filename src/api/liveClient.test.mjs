import { test } from "node:test";
import assert from "node:assert/strict";
import { createLiveClient } from "./liveClient.js";

const doc = (rev) => ({ data: { version: 1, rev, serverNow: 0 } });

// A bridge whose first reads fail, as after a reload while main is busy.
function flakyBridge(failures) {
    let reads = 0;
    let listener = null;
    return {
        get reads() { return reads; },
        emit: (d) => listener(d),
        get: async () => (++reads <= failures ? Promise.reject(new Error("ainda iniciando")) : doc(3)),
        call: async () => doc(4),
        onChange: (l) => { listener = l; },
    };
}

// Runs scheduled retries at once, keeping their delays.
function manualTimers() {
    const waits = [];
    return { waits, schedule: (fn, ms) => { waits.push(ms); queueMicrotask(fn); } };
}

const settle = () => new Promise((r) => setTimeout(r, 10));

test("a first read that fails is retried until the document arrives (ARCH-005)", async () => {
    const bridge = flakyBridge(2);
    const timers = manualTimers();
    const client = createLiveClient(bridge, { schedule: timers.schedule, retryDelays: [10, 20, 40] });
    assert.equal(client.current(), null);
    await settle();
    assert.equal(bridge.reads, 3);
    assert.deepEqual(timers.waits, [10, 20], "a growing pause");
    assert.equal(client.current().rev, 3, "the output draws what is on air");
});

test("a change arriving first ends the retries", async () => {
    const bridge = flakyBridge(99);
    const waits = [];
    let pending = null;
    const client = createLiveClient(bridge, { schedule: (fn, ms) => { waits.push(ms); pending = fn; }, retryDelays: [10, 20] });
    client.current();
    await settle();
    bridge.emit({ version: 1, rev: 7 });
    pending();
    await settle();
    assert.equal(client.current().rev, 7);
    assert.equal(bridge.reads, 1, "no read after the document came");
});

test("it gives up after the last pause, quietly for the page", async () => {
    const bridge = flakyBridge(99);
    const timers = manualTimers();
    const errors = [];
    const original = console.error;
    console.error = (...a) => errors.push(a);
    try {
        const client = createLiveClient(bridge, { schedule: timers.schedule, retryDelays: [1, 2] });
        client.current();
        await settle();
        assert.equal(bridge.reads, 3);
        assert.equal(client.current(), null);
        assert.equal(errors.length, 1, "said once in the log");
    } finally {
        console.error = original;
    }
});

// O modo treino (quadro 1 = C): the console's copy, main never hears it.
test("train: ops run on this window's copy; main and the real document stay as they were", async () => {
    const { applyOp, emptyState } = await import("../../shared/live-state.mjs");
    let calls = 0;
    let listener = null;
    const real = { ...emptyState(0), rev: 5, locked: true };
    const bridge = { get: async () => ({ data: real }), call: async () => { calls += 1; return { data: real }; }, onChange: (l) => { listener = l; } };
    // The stored form and the pages' form differ (the media URLs), as on the desktop.
    const client = createLiveClient(bridge, { toStore: (v) => JSON.parse(JSON.stringify(v).replaceAll("http://m/", "keryx-media://")), fromStore: (v) => JSON.parse(JSON.stringify(v).replaceAll("keryx-media://", "http://m/")) });
    await client.load();
    const seen = [];
    client.subscribe((d) => seen.push(d));
    assert.equal(client.train(applyOp), true);
    assert.equal(client.training(), true);
    assert.equal(client.current().locked, false, "practice is never locked");
    await client.call("content.show", { kind: "lyrics", title: "Hino", slides: [{ text: "Um", image_url: "http://m/a.png" }] });
    assert.equal(calls, 0, "main never hears it");
    assert.equal(client.current().content.title, "Hino");
    assert.equal(client.current().content.slides[0].image_url, "http://m/a.png", "the pages' form");
    assert.equal(client.real().content, null, "the real document is untouched");
    await assert.rejects(client.call("nope"), (err) => err.status === 400);
    // A change from main arrives underneath and is kept, not shown.
    const before = seen.length;
    listener({ ...real, rev: 6 });
    assert.equal(seen.length, before, "not shown while training");
    assert.equal(client.real().rev, 6);
    // Leaving: the real document again, nothing of the practice anywhere.
    client.untrain();
    assert.equal(client.training(), false);
    assert.equal(client.current().rev, 6);
    assert.equal(client.current().content, null);
    assert.equal(seen.at(-1).rev, 6, "the subscribers see the real one again");
    await client.call("clear");
    assert.equal(calls, 1, "out of training the ops go to main again");
});

// One "main": the document and its rules, with every client on the same bus.
async function mainBridge() {
    const { applyOp, emptyState } = await import("../../shared/live-state.mjs");
    let state = { ...emptyState(0), rev: 1 };
    const listeners = new Set();
    const bridge = {
        get: async () => ({ data: state }),
        call: async (op, args) => {
            try { state = applyOp(state, op, args, Date.now()); } catch (err) { return { error: { message: err.message, status: err.status || 400 } }; }
            for (const l of listeners) l(state);
            return { data: state };
        },
        onChange: (l) => { listeners.add(l); },
    };
    return { applyOp, bridge, state: () => state };
}

test("hold: a held window (a detached one, the console in training) never reaches main, and works again once released (DEZ-171)", async () => {
    const main = await mainBridge();
    const console_ = createLiveClient(main.bridge);
    const janela = createLiveClient(main.bridge);
    await Promise.all([console_.load(), janela.load()]);
    await console_.call("content.show", { kind: "lyrics", title: "Hino", slides: [{ text: "Um" }, { text: "Dois" }] });
    console_.train(main.applyOp);
    janela.hold("O console está em modo treino");
    await assert.rejects(janela.call("content.next"), (err) => err.status === 409 && err.message === "O console está em modo treino");
    await assert.rejects(janela.call("screen.set", { mode: "black" }), (err) => err.status === 409);
    assert.equal(main.state().content.index, 0, "the church's slide stays");
    assert.equal(main.state().screen, "show");
    assert.equal(janela.current().content.title, "Hino", "it still shows the real air");
    janela.hold(null);
    await janela.call("content.next");
    assert.equal(main.state().content.index, 1);
});

test("callReal: in training an op goes to main and leaves the practice copy alone (DEZ-010)", async () => {
    const main = await mainBridge();
    const client = createLiveClient(main.bridge);
    await client.load();
    await client.call("content.show", { kind: "lyrics", title: "Hino", slides: [{ text: "Um" }, { text: "Dois" }] });
    client.train(main.applyOp);
    const seen = [];
    client.subscribe((d) => seen.push(d));
    const after = await client.callReal("content.goTo", { index: 1, auto: true });
    assert.equal(after.content.index, 1, "it answers with the real document");
    assert.equal(main.state().content.index, 1);
    assert.equal(client.real().content.index, 1);
    assert.equal(client.current().content.index, 0, "the practice stays where it was");
    assert.equal(seen.length, 0, "nothing to draw");
    await assert.rejects(client.callReal("nope"), (err) => err.status === 400);
});

// DEZ-247: the rule both ways. Within one run of KERYX the document only
// moves forward; another run's is always taken.
test("snapshots only move forward inside a run; another run is always taken", async () => {
    let listener;
    const client = createLiveClient({ get: async () => ({ data: { rev: 5, run: "a", title: "five" } }), call: async () => ({}), onChange: (l) => { listener = l; } });
    await client.load();
    listener({ rev: 4, run: "a", title: "late" });
    assert.equal(client.current().title, "five", "an older one is ignored");
    listener({ rev: 5, run: "a", title: "again" });
    assert.equal(client.current().title, "five", "an equal one too");
    listener({ rev: 6, run: "a", title: "six" });
    assert.equal(client.current().title, "six");
    listener({ rev: 2, run: "b", title: "reopened" });
    assert.equal(client.current().title, "reopened", "KERYX reopened: its number is its own");
    listener({ rev: 3, run: "b", title: "next" });
    assert.equal(client.current().title, "next");
});

// DEZ-317: the console and the outputs, on the computer whose clock is put
// right. Main moves what is on air with it (electron/liveClock.cjs) up to a
// second later; until its document arrives they are still on the clock of the
// one they have, so nothing jumps in between.
test("on the KERYX computer the time never jumps by itself: it comes with the document", async (t) => {
    let wall = 1_000_000;
    let counted = 50;
    t.mock.method(Date, "now", () => wall);
    let listener;
    const client = createLiveClient({ get: async () => ({ data: { rev: 7, run: "a", serverNow: wall } }), call: async () => ({}), onChange: (l) => { listener = l; } }, { clock: () => counted });
    await client.load();
    counted += 60_000;
    wall += 60_000 - 600_000;
    assert.equal(client.now(), 1_060_000, "still the document's clock");
    listener({ rev: 8, run: "a", serverNow: wall });
    assert.equal(client.now(), wall);
    counted += 1000;
    assert.equal(client.now(), wall + 1000);
    // The training's copy counts on the same clock.
    let at = 0;
    client.train((state, op, args, now) => { at = now; return state; });
    await client.call("content.next");
    assert.equal(at, wall + 1000);
});

// The sound engine marks when it opened by it (an aviso of before never
// chimes again), the console which refusal it already said.
test("before the first document the time is the computer's, never the counting clock's", async () => {
    const client = createLiveClient({ get: () => new Promise(() => {}), call: async () => ({}), onChange: () => {} }, { clock: () => 1500 });
    assert.ok(Math.abs(client.now() - Date.now()) < 5000, `${client.now()} is not today`);
});

// DEZ-322: a TV whose clock is corrected after its page opened.
test("the clock follows the computer's from a document read again, whatever its rev", async (t) => {
    let here = 1_000_000;
    t.mock.method(Date, "now", () => here);
    let listener;
    let rev = 7;
    const client = createLiveClient({ get: async () => ({ data: { rev, run: "a", serverNow: 5_000_000 } }), call: async () => ({}), onChange: (l) => { listener = l; } });
    await client.load();
    assert.equal(client.now(), 5_000_000);
    here += 86_400_000; // the TV learned the date
    assert.notEqual(client.now(), 5_000_000);
    await client.load();
    assert.equal(client.now(), 5_000_000, "the same document again sets the clock");
    rev = 8;
    here += 1000;
    listener({ rev: 6, run: "a", serverNow: 1 });
    assert.equal(client.now(), 5_001_000, "a late one never does");
});
