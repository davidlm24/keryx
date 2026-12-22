import { test } from "node:test";
import assert from "node:assert/strict";
import { liveRead } from "./liveRead.js";

const settle = () => new Promise((r) => setImmediate(r));

function page(t) {
    const on = new Set();
    globalThis.window = { addEventListener: (n, fn) => { if (n === "online") on.add(fn); }, removeEventListener: (n, fn) => on.delete(fn) };
    t.after(() => { delete globalThis.window; });
    t.mock.timers.enable({ apis: ["setTimeout"] });
    let answer = async () => "a";
    let change;
    let reads = 0;
    const rows = [];
    return {
        rows, reads: () => reads, listeners: on,
        answers: (fn) => { answer = fn; },
        start: () => liveRead(() => { reads += 1; return answer(); }, (r) => rows.push(r), (load) => { change = load; return () => { change = null; }; }),
        change: async () => { change?.(); await settle(); },
        online: async () => { for (const fn of on) fn(); await settle(); },
        tick: async (ms) => { t.mock.timers.tick(ms); await settle(); },
    };
}
const fail = (status = 0) => async () => { throw Object.assign(new Error("não"), { status }); };

test("read on mount, on a change and when the link comes back (DEZ-294)", async (t) => {
    const p = page(t);
    const stop = p.start();
    await settle();
    p.answers(async () => "b");
    await p.online(); // changed while the TV was off
    assert.deepEqual(p.rows, ["a", "b"]);
    p.answers(async () => "c");
    await p.change();
    assert.deepEqual(p.rows, ["a", "b", "c"]);
    stop();
    assert.equal(p.listeners.size, 0);
    await p.change();
    assert.equal(p.reads(), 3);
});

test("a read that fails is tried again and never takes the last good row away", async (t) => {
    const p = page(t);
    p.answers(fail());
    const stop = p.start();
    await settle();
    for (const [i, wait] of [1000, 2000, 5000, 10000, 10000].entries()) {
        await p.tick(wait - 1);
        assert.equal(p.reads(), i + 1);
        await p.tick(1);
        assert.equal(p.reads(), i + 2);
    }
    assert.deepEqual(p.rows, []);
    p.answers(async () => "a");
    await p.tick(10000);
    assert.deepEqual(p.rows, ["a"]);
    await p.tick(60000);
    assert.deepEqual(p.rows, ["a"], "answered: no more reads");
    p.answers(fail(500));
    await p.change();
    assert.deepEqual(p.rows, ["a"]);
    p.answers(async () => "b");
    await p.tick(1000);
    assert.deepEqual(p.rows, ["a", "b"], "and soon again after an answer");
    p.answers(fail());
    await p.change();
    stop();
    const n = p.reads();
    await p.tick(60000);
    assert.equal(p.reads(), n);
});

test("a row that is gone is an answer, and a late answer never undoes a newer one", async (t) => {
    const p = page(t);
    p.answers(fail(404));
    p.start();
    await settle();
    assert.deepEqual(p.rows, [null], "the theme was deleted");
    await p.tick(60000);
    assert.equal(p.reads(), 1);
    let late;
    p.answers(() => new Promise((r) => { late = r; }));
    await p.change();
    p.answers(async () => "new");
    await p.change();
    late("old");
    await settle();
    assert.deepEqual(p.rows, [null, "new"]);
});
