"use strict";
const test = require("node:test");
const assert = require("node:assert");
const { EventEmitter } = require("node:events");
const { createSoundEngine, ROUTE, SILENT_NOTE } = require("./soundEngine.cjs");

// A BrowserWindow that records what it was made with.
function fakeWindows() {
    const made = [];
    class Win extends EventEmitter {
        constructor(opts) {
            super();
            this.opts = opts;
            this.destroyed = false;
            this.webContents = new EventEmitter();
            this.loaded = null;
            made.push(this);
        }
        loadURL(url) { this.loaded = url; return Win.refuses ? Promise.reject(Win.refuses) : Promise.resolve(); }
        isDestroyed() { return this.destroyed; }
        destroy() { if (this.destroyed) return; this.destroyed = true; this.emit("closed"); }
    }
    return { Win, made };
}
const quiet = { warn() {}, error() {} };

function engine(extra = {}) {
    const { Win, made } = fakeWindows();
    const bell = new Map();
    const timers = [];
    let t = 0;
    const e = createSoundEngine({
        BrowserWindow: Win, url: `http://127.0.0.1:7700${ROUTE}`, webPreferences: { sandbox: true }, log: quiet,
        onSilent: () => bell.set(SILENT_NOTE.key, SILENT_NOTE), onBack: () => bell.delete(SILENT_NOTE.key),
        now: () => t, schedule: (fn, ms) => { timers.push({ fn, at: t + ms }); return timers.length; }, ...extra,
    });
    // `ms` later: what was scheduled until then has run.
    const tick = (ms = 1000) => {
        t += ms;
        for (const due of timers.filter((x) => x.at <= t)) { timers.splice(timers.indexOf(due), 1); due.fn(); }
    };
    return { e, made, bell, tick, Win };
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

// FUNC-011: every output is muted, so it gave up with the whole church's
// sound off, nothing on screen, until someone closed KERYX.
test("sound engine: too many restarts in a minute: the bell says it once, and it tries again by itself a minute later", () => {
    const bell = [];
    const { e, made, tick } = engine({ maxRestarts: 2, windowMs: 60_000, onSilent: () => bell.push("parou"), onBack: () => bell.push("voltou") });
    e.start();
    made[0].destroy(); tick();
    made[1].destroy(); tick();
    made[2].destroy(); tick();
    assert.equal(made.length, 3); // the third death is not followed at once
    assert.equal(e.window(), null);
    assert.deepEqual(bell, ["parou"]);
    tick(60_000);
    assert.equal(made.length, 4, "a minute later it tries again");
    // It dies again and again: still one note.
    for (let i = 0; i < 4; i += 1) { made.at(-1).destroy(); tick(); tick(60_000); }
    assert.deepEqual(bell, ["parou"]);
    // It loads and stays up: the note goes.
    made.at(-1).webContents.emit("did-finish-load");
    tick(1000);
    assert.deepEqual(bell, ["parou"], "not on the first second");
    tick(10_000);
    assert.deepEqual(bell, ["parou", "voltou"]);
    // Another bad minute, another day, is said again.
    for (let i = 0; i < 3; i += 1) { made.at(-1).destroy(); tick(); }
    assert.deepEqual(bell, ["parou", "voltou", "parou"]);
});

test("sound engine: a page that could not load is opened again, one that was only replaced is not", async () => {
    const { e, made, tick, Win } = engine();
    Win.refuses = Object.assign(new Error("ERR_CONNECTION_REFUSED"), { code: "ERR_CONNECTION_REFUSED" });
    e.start();
    await new Promise((r) => setImmediate(r));
    assert.equal(made[0].isDestroyed(), true);
    Win.refuses = Object.assign(new Error("ERR_ABORTED"), { code: "ERR_ABORTED" });
    tick();
    assert.equal(made.length, 2);
    await new Promise((r) => setImmediate(r));
    assert.equal(made[1].isDestroyed(), false);
});

// The alert's "Reiniciar o som" (mark 34): the only way out was closing KERYX.
test("sound engine: restart makes the window again at once, and the sound is back only once it stays up", () => {
    const { e, made, bell, tick } = engine({ maxRestarts: 1 });
    e.start();
    made[0].destroy(); tick();
    made[1].destroy(); tick();
    assert.equal(e.silent(), true);
    assert.equal(e.window(), null);
    e.restart();
    assert.equal(made.length, 3, "at once, not a minute later");
    assert.equal(e.window(), made[2]);
    assert.equal(e.silent(), true, "still off until the page is up");
    made[2].webContents.emit("did-finish-load");
    tick(5000);
    assert.equal(e.silent(), false);
    assert.equal(bell.size, 0);
    tick(60_000);
    assert.equal(made.length, 3, "the retry that was waiting makes no second window");
    // A window that is there but throws at every try is made again too.
    e.pageFailed(3);
    e.restart();
    tick(1000);
    assert.equal(made[2].isDestroyed(), true);
    assert.equal(made.length, 4);
    assert.equal(e.window(), made[3]);
    e.stop();
    e.restart();
    assert.equal(made.length, 4, "never after KERYX is quitting");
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
    const { e, made, Win, bell, tick } = engine({ maxRestarts: 2 });
    const settle = () => new Promise((r) => setImmediate(r));
    Win.refuses = Object.assign(new Error("ERR_CONNECTION_REFUSED"), { code: "ERR_CONNECTION_REFUSED" });
    e.start();
    await settle();
    assert.ok(made[0].isDestroyed());
    Win.refuses = null;
    tick();
    await settle();
    assert.equal(e.window(), made[1]);
    assert.equal(bell.size, 0);
    // A load given up for another (the page loading itself again) is no failure.
    made[1].destroy();
    Win.refuses = Object.assign(new Error("ERR_ABORTED (-3)"), { code: "ERR_ABORTED" });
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
    // KERYX opened again: the last run's note goes, once the sound is there.
    const next = engine();
    next.bell.set(SILENT_NOTE.key, SILENT_NOTE);
    next.e.start();
    next.made[0].webContents.emit("did-finish-load");
    next.tick(5000);
    assert.equal(next.bell.size, 0);
});

test("sound engine: a page that loads and throws every time is not back for having loaded", () => {
    const { e, made, bell, tick } = engine();
    e.start();
    const page = made[0].webContents;
    // It loads itself again after 1, 2, 4, 8 and then every 10 s, and throws.
    for (let times = 1; times <= 6; times += 1) {
        page.emit("did-finish-load");
        e.pageFailed(times);
        tick(Math.min(500 * 2 ** times, 10_000));
        assert.equal(bell.size, times >= 3 ? 1 : 0, `${times}`);
    }
    // What threw left the air: drawing for a while, it says so itself.
    page.emit("did-finish-load");
    e.pageFailed(0);
    assert.equal(bell.size, 0);
    // A window made again starts clean, whatever the one before did.
    e.pageFailed(3);
    made[0].destroy();
    tick();
    assert.equal(bell.size, 1);
    made[1].webContents.emit("did-finish-load");
    tick(5000);
    assert.equal(bell.size, 0);
});
