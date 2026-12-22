"use strict";
const test = require("node:test");
const assert = require("node:assert");
const { EventEmitter } = require("node:events");
const { createSoundEngine, ROUTE } = require("./soundEngine.cjs");

// A BrowserWindow that records what it was made with.
function fakeWindows() {
    const made = [];
    const fail = {};
    class Win extends EventEmitter {
        constructor(opts) {
            super();
            this.opts = opts;
            this.destroyed = false;
            this.webContents = new EventEmitter();
            this.loaded = null;
            made.push(this);
        }
        loadURL(url) { this.loaded = url; return fail.with ? Promise.reject(fail.with) : Promise.resolve(); }
        isDestroyed() { return this.destroyed; }
        destroy() { if (this.destroyed) return; this.destroyed = true; this.emit("closed"); }
    }
    return { Win, made, fail };
}
const quiet = { warn() {}, error() {} };

function engine(extra = {}) {
    const { Win, made, fail } = fakeWindows();
    const bell = new Map();
    const timers = [];
    let t = 0;
    const e = createSoundEngine({
        BrowserWindow: Win, url: `http://127.0.0.1:7700${ROUTE}`, webPreferences: { sandbox: true }, log: quiet,
        notify: (n) => bell.set(n.key, n), dismiss: (key) => bell.delete(key),
        now: () => t, schedule: (fn) => { timers.push(fn); return timers.length; }, ...extra,
    });
    const tick = () => { const fns = timers.splice(0); fns.forEach((fn) => fn()); };
    return { e, made, fail, bell, tick, advance: (ms) => { t += ms; } };
}

test("sound engine: one hidden window, never focusable, no taskbar button, on /Som", () => {
    const { e, made } = engine();
    const w = e.start();
    assert.equal(made.length, 1);
    assert.equal(w.loaded, "http://127.0.0.1:7700/Som");
    assert.equal(w.opts.show, false);
    assert.equal(w.opts.focusable, false);
    assert.equal(w.opts.skipTaskbar, true);
    assert.deepEqual(w.opts.webPreferences, { sandbox: true });
    // Starting again keeps the one there is.
    assert.equal(e.start(), w);
    assert.equal(made.length, 1);
    assert.equal(e.window(), w);
    assert.ok(e.isEngine(w));
});

test("sound engine: made again when its page dies or its window goes", () => {
    const { e, made, tick } = engine();
    const w = e.start();
    w.webContents.emit("render-process-gone", {}, { reason: "crashed" });
    assert.equal(e.window(), null);
    tick();
    assert.equal(made.length, 2);
    assert.equal(e.window(), made[1]);
    made[1].destroy(); // closed by someone else (the smoke closes every window)
    tick();
    assert.equal(made.length, 3);
});

test("sound engine: gives up after too many restarts in a minute, tries again later", () => {
    const { e, made, tick, advance } = engine({ maxRestarts: 2, windowMs: 60_000 });
    e.start();
    made[0].destroy(); tick();
    made[1].destroy(); tick();
    made[2].destroy(); tick();
    assert.equal(made.length, 3); // the third death is not followed
    assert.equal(e.window(), null);
    advance(61_000);
    e.start();
    assert.equal(made.length, 4);
});

test("sound engine: stop ends it for good", () => {
    const { e, made, tick } = engine();
    e.start();
    e.stop();
    tick();
    assert.equal(made.length, 1);
    assert.ok(made[0].isDestroyed());
    assert.equal(e.start(), null);
    assert.equal(made.length, 1);
});

test("sound engine: a page that did not load is made again, within the same limit (DEZ-264)", async () => {
    const { e, made, fail, bell, tick } = engine({ maxRestarts: 2 });
    const settle = () => new Promise((r) => setImmediate(r));
    fail.with = Object.assign(new Error("ERR_CONNECTION_REFUSED"), { code: "ERR_CONNECTION_REFUSED" });
    e.start();
    await settle();
    assert.ok(made[0].isDestroyed());
    fail.with = null;
    tick();
    await settle();
    assert.equal(e.window(), made[1]);
    assert.equal(bell.size, 0);
    // A load given up for another (the page loading itself again) is no failure.
    made[1].destroy();
    fail.with = Object.assign(new Error("ERR_ABORTED (-3)"), { code: "ERR_ABORTED" });
    tick();
    await settle();
    assert.equal(e.window(), made[2]);
});

test("sound engine: the bell says when the sound stopped, and stops saying it (DEZ-264)", () => {
    const { e, made, bell, tick } = engine({ maxRestarts: 1 });
    e.start();
    made[0].destroy(); tick();
    assert.equal(bell.size, 0, "a restart is no news");
    made[1].destroy(); tick();
    assert.match([...bell.values()][0].title, /^O som do KERYX parou$/);
    // Its page throwing at every try (src/lib/screenGuard.js): the third time.
    const other = engine();
    other.e.start();
    other.e.pageFailed(1);
    other.e.pageFailed(2);
    assert.equal(other.bell.size, 0);
    other.e.pageFailed(3);
    assert.equal(other.bell.size, 1);
    other.e.pageFailed(0);
    assert.equal(other.bell.size, 0, "it plays again");
    // KERYX opened again: the last run's note goes.
    other.bell.set("sound-stopped", {});
    other.e.start();
    assert.equal(other.bell.size, 0);
});
