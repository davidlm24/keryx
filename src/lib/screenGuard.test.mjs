import { test } from "node:test";
import assert from "node:assert/strict";
import { createScreenGuard, failedTimes, unattended, DRAWN_MS } from "./screenGuard.js";
import OUTPUT_NAMES from "../../shared/outputNames.json" with { type: "json" };

// One window: its sessionStorage outlives its page's reloads.
function page(t) {
    const box = new Map();
    Object.defineProperty(globalThis, "sessionStorage", { configurable: true, value: { getItem: (k) => box.get(k) ?? null, setItem: (k, v) => box.set(k, String(v)) } });
    const real = globalThis.fetch;
    let up = true; // the computer answers
    globalThis.fetch = async () => { if (!up) throw new Error("fechado"); return { status: 200 }; };
    t.after(() => { delete globalThis.sessionStorage; globalThis.fetch = real; });
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const said = [];
    let loads = 0;
    let guard = null;
    const load = () => {
        guard?.stop(); // the page before goes with its timers
        guard = createScreenGuard({ report: (n) => said.push(n), reload: () => { loads += 1; } });
        return guard;
    };
    return { load, said, loads: () => loads, answers: (on) => { up = on; }, tick: async (ms) => { t.mock.timers.tick(ms); await new Promise((r) => setImmediate(r)); } };
}

test("the pages with nobody in front: every output and the sound engine, never the console or the phone", () => {
    for (const path of Object.keys(OUTPUT_NAMES)) { assert.ok(unattended(path), path); assert.ok(unattended(`${path}/`), path); }
    assert.ok(unattended("/Som"));
    for (const path of ["/Console", "/Janela", "/Remote", "/", "/Render"]) assert.ok(!unattended(path), path);
});

test("a page that throws is said at once and loaded again, soon at first, then every 10 s", async (t) => {
    const p = page(t);
    const waits = [];
    for (let i = 0; i < 6; i++) {
        const guard = p.load();
        guard.failed();
        const before = p.loads();
        let ms = 0;
        while (p.loads() === before) { await p.tick(500); ms += 500; }
        waits.push(ms);
    }
    assert.deepEqual(waits, [1000, 2000, 4000, 8000, 10000, 10000]);
    assert.deepEqual(p.said, [1, 2, 3, 4, 5, 6]);
});

test("it is well again only after drawing for a while, never for having loaded", async (t) => {
    const p = page(t);
    p.load().failed();
    const guard = p.load();
    guard.ok();
    await p.tick(DRAWN_MS - 1);
    guard.failed();
    await p.tick(500);
    assert.deepEqual(p.said, [1, 2], "a page that loads and throws never flaps");
    // The next item goes out and draws: no reload any more.
    guard.ok();
    await p.tick(60_000);
    assert.equal(p.loads(), 0);
    assert.deepEqual(p.said, [1, 2, 0]);
    assert.equal(failedTimes(), 0);
});

test("a page that never failed says nothing; one that goes away does nothing more", async (t) => {
    const p = page(t);
    p.load().ok();
    await p.tick(60_000);
    const guard = p.load();
    guard.failed();
    guard.stop();
    await p.tick(60_000);
    assert.deepEqual(p.said, [1]);
    assert.equal(p.loads(), 0);
});

test("another item that throws too does not put the reload off", async (t) => {
    const p = page(t);
    const guard = p.load();
    guard.failed();
    await p.tick(900);
    guard.failed();
    await p.tick(100);
    assert.equal(p.loads(), 1);
});

test("with the storage closed (a private tab) it still loads again", async (t) => {
    const p = page(t);
    delete globalThis.sessionStorage;
    p.load().failed();
    await p.tick(1000);
    assert.equal(p.loads(), 1);
    assert.equal(failedTimes(), 0);
});

test("a page never loads again while the computer is off: a TV would stay on the browser's error page", async (t) => {
    const p = page(t);
    const guard = p.load();
    p.answers(false); // KERYX being closed and opened again
    guard.failed();
    await p.tick(1000);
    await p.tick(60_000);
    assert.equal(p.loads(), 0);
    p.answers(true);
    await p.tick(DRAWN_MS);
    assert.equal(p.loads(), 1);
    // What came next drew meanwhile: nothing to load.
    p.answers(false);
    const next = p.load();
    next.failed();
    await p.tick(2000);
    next.ok();
    p.answers(true);
    await p.tick(60_000);
    assert.equal(p.loads(), 1);
});
