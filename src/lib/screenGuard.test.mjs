import { test } from "node:test";
import assert from "node:assert/strict";
import { createScreenGuard, failedTimes, unattended, DRAWN_MS } from "./screenGuard.js";
import OUTPUT_NAMES from "../../shared/outputNames.json" with { type: "json" };

// One window: its sessionStorage outlives its page's reloads.
function page(t) {
    const box = new Map();
    Object.defineProperty(globalThis, "sessionStorage", { configurable: true, value: { getItem: (k) => box.get(k) ?? null, setItem: (k, v) => box.set(k, String(v)) } });
    t.after(() => { delete globalThis.sessionStorage; });
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const said = [];
    let loads = 0;
    let guard = null;
    const load = () => {
        guard?.stop(); // the page before goes with its timers
        guard = createScreenGuard({ report: (n) => said.push(n), reload: () => { loads += 1; } });
        return guard;
    };
    return { load, said, loads: () => loads, tick: (ms) => t.mock.timers.tick(ms) };
}

test("the pages with nobody in front: every output and the sound engine, never the console or the phone", () => {
    for (const path of Object.keys(OUTPUT_NAMES)) { assert.ok(unattended(path), path); assert.ok(unattended(`${path}/`), path); }
    assert.ok(unattended("/Som"));
    for (const path of ["/Console", "/Janela", "/Remote", "/", "/Render"]) assert.ok(!unattended(path), path);
});

test("a page that throws is said at once and loaded again, soon at first, then every 10 s", (t) => {
    const p = page(t);
    const waits = [];
    for (let i = 0; i < 6; i++) {
        const guard = p.load();
        guard.failed();
        const before = p.loads();
        let ms = 0;
        while (p.loads() === before) { p.tick(500); ms += 500; }
        waits.push(ms);
    }
    assert.deepEqual(waits, [1000, 2000, 4000, 8000, 10000, 10000]);
    assert.deepEqual(p.said, [1, 2, 3, 4, 5, 6]);
});

test("it is well again only after drawing for a while, never for having loaded", (t) => {
    const p = page(t);
    p.load().failed();
    const guard = p.load();
    guard.ok();
    p.tick(DRAWN_MS - 1);
    guard.failed();
    p.tick(500);
    assert.deepEqual(p.said, [1, 2], "a page that loads and throws never flaps");
    // The next item goes out and draws: no reload any more.
    guard.ok();
    p.tick(60_000);
    assert.equal(p.loads(), 0);
    assert.deepEqual(p.said, [1, 2, 0]);
    assert.equal(failedTimes(), 0);
});

test("a page that never failed says nothing; one that goes away does nothing more", (t) => {
    const p = page(t);
    p.load().ok();
    p.tick(60_000);
    const guard = p.load();
    guard.failed();
    guard.stop();
    p.tick(60_000);
    assert.deepEqual(p.said, [1]);
    assert.equal(p.loads(), 0);
});

test("another item that throws too does not put the reload off", (t) => {
    const p = page(t);
    const guard = p.load();
    guard.failed();
    p.tick(900);
    guard.failed();
    p.tick(100);
    assert.equal(p.loads(), 1);
});

test("with the storage closed (a private tab) it still loads again", (t) => {
    const p = page(t);
    delete globalThis.sessionStorage;
    p.load().failed();
    p.tick(1000);
    assert.equal(p.loads(), 1);
    assert.equal(failedTimes(), 0);
});
