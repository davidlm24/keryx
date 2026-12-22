// The network screens' stream (network.js) with a fake EventSource, clock and
// window: when it opens again, what it says and when the live state is read
// again.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createNetworkBridge } from "./network.js";

const settle = () => new Promise((r) => setImmediate(r));

// One browser window on a screen's page. `stores` is what two windows of one
// browser share (localStorage) and what each has alone (sessionStorage).
function screen(t, { path = "/StageView", local = new Map(), session = new Map(), broken = false } = {}) {
    const box = (map) => ({ getItem: (k) => { if (broken) throw new Error("fechado"); return map.has(k) ? map.get(k) : null; }, setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k) });
    const made = [];
    class FakeEventSource {
        static CLOSED = 2;
        constructor(url) {
            this.url = new URL(url, "http://lan");
            this.readyState = 0;
            this.on = {};
            made.push(this);
        }
        addEventListener(name, fn) { this.on[name] = fn; }
        close() { this.readyState = 2; }
        // As a browser does: a closed stream says nothing more.
        open() { if (this.readyState !== 2) { this.readyState = 1; this.onopen(); } }
        fail() { if (this.readyState !== 2) { this.readyState = 0; this.onerror(); } }
        say(name, data) { if (this.readyState !== 2) (name ? this.on[name] : this.onmessage)({ data: JSON.stringify(data) }); }
    }
    const listeners = {};
    const listen = { addEventListener: (n, fn) => { (listeners[n] ||= []).push(fn); }, removeEventListener() {} };
    const win = {
        ...listen, location: { href: `http://lan${path}`, origin: "http://lan", pathname: path, reload() {}, assign() {} },
        history: { state: null, replaceState() {} }, localStorage: box(local), sessionStorage: box(session),
        dispatchEvent: (e) => { for (const fn of listeners[e.type] || []) fn(e); },
    };
    const saved = {};
    const reads = [];
    const env = {
        window: win, document: listen, localStorage: win.localStorage, sessionStorage: win.sessionStorage, EventSource: FakeEventSource,
        fetch: async (url) => { reads.push(url); return env.answer(); },
        answer: () => ({ status: 200, json: async () => ({ data: { rev: 1, serverNow: Date.now() } }) }),
    };
    for (const k of ["window", "document", "localStorage", "sessionStorage", "EventSource", "fetch"]) {
        saved[k] = Object.getOwnPropertyDescriptor(globalThis, k);
        Object.defineProperty(globalThis, k, { value: env[k], configurable: true, writable: true });
    }
    t.after(() => { for (const [k, d] of Object.entries(saved)) { if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k]; } });
    const bridge = createNetworkBridge();
    return { bridge, made, reads, env, local, session, fire: (type) => win.dispatchEvent({ type }), last: () => made.at(-1) };
}
const clock = (t) => t.mock.timers.enable({ apis: ["setInterval", "setTimeout", "Date"], now: Date.parse("2026-12-20T19:00:00Z") });

test("a stream that goes quiet for 25 s is opened again, and the screen says so (DEZ-061)", async (t) => {
    clock(t);
    const s = screen(t);
    const live = [];
    s.bridge.live.onChange((d) => live.push(d));
    s.made[0].open();
    assert.equal(s.bridge.connection.current().phase, "open");
    for (let i = 0; i < 30; i++) { t.mock.timers.tick(10_000); s.made[0].say("hb", { t: Date.now() }); await settle(); }
    assert.equal(s.made.length, 1, "a quiet service is not a dead link: the hb every 10 s");
    // The computer's Wi-Fi drops: no error, no frame.
    t.mock.timers.tick(20_000);
    assert.equal(s.made.length, 1);
    t.mock.timers.tick(10_000);
    assert.equal(s.made.length, 2, "a new stream");
    assert.equal(s.made[0].readyState, 2, "the old one is closed");
    assert.equal(s.bridge.connection.current().phase, "reconnecting", "Reconectando… on the screen");
    const reads = s.reads.length;
    const heard = live.length;
    s.made[1].open();
    await settle();
    assert.equal(s.bridge.connection.current().phase, "open");
    assert.equal(s.reads.length, reads + 1, "what was missed is read again");
    assert.equal(live.length, heard + 1);
    t.mock.timers.tick(20_000);
    assert.equal(s.made.length, 2);
});

test("a stream stuck connecting is replaced too, one try every 25 s (DEZ-061)", (t) => {
    clock(t);
    const s = screen(t);
    s.bridge.live.onChange(() => {});
    t.mock.timers.tick(24_000);
    assert.equal(s.made.length, 1);
    t.mock.timers.tick(6_000);
    assert.equal(s.made.length, 2);
    t.mock.timers.tick(20_000);
    assert.equal(s.made.length, 2, "each try has its 25 s");
    t.mock.timers.tick(10_000);
    assert.equal(s.made.length, 3);
});

test("a phone back on screen checks the link at once (DEZ-061)", (t) => {
    clock(t);
    const s = screen(t, { path: "/Remote" });
    s.bridge.live.onChange(() => {});
    s.made[0].open();
    // In the background the timers slept; the clock did not.
    t.mock.timers.setTime(Date.now() + 60_000);
    s.fire("pageshow");
    assert.equal(s.made.length, 2);
});

test("the live state is read again when the two clocks move apart (DEZ-322)", async (t) => {
    clock(t);
    const s = screen(t);
    const live = [];
    s.bridge.live.onChange((d) => live.push(d));
    s.made[0].open();
    let ahead = 0; // the computer's clock against this device's
    s.env.answer = () => ({ status: 200, json: async () => ({ data: { rev: 1, serverNow: Date.now() + ahead } }) });
    const beat = async () => { t.mock.timers.tick(10_000); s.made[0].say("hb", { t: Date.now() + ahead }); await settle(); await settle(); };
    await beat();
    const first = s.reads.length;
    await beat();
    await beat();
    assert.equal(s.reads.length, first, "nothing while they agree");
    ahead = 86_400_000;
    await beat();
    assert.equal(s.reads.length, first + 1, "the TV learned the date: once");
    await beat();
    assert.equal(s.reads.length, first + 1);
    // A read that fails is tried at the next heartbeat.
    ahead = 0;
    s.env.answer = () => { throw new Error("sem rede"); };
    await beat();
    s.env.answer = () => ({ status: 200, json: async () => ({ data: { rev: 1, serverNow: Date.now() } }) });
    const told = live.length;
    await beat();
    assert.equal(live.length, told + 1);
});

test("on a slow Wi-Fi a late heartbeat costs one read, and a late change is put right at the next one (DEZ-322)", async (t) => {
    clock(t);
    const s = screen(t);
    const live = [];
    s.bridge.live.onChange((d) => live.push(d));
    s.made[0].open();
    const beat = async (late = 0) => { t.mock.timers.tick(10_000); s.made[0].say("hb", { t: Date.now() - late }); await settle(); await settle(); };
    await beat();
    const reads = s.reads.length;
    await beat(900);
    assert.equal(s.reads.length, reads + 1);
    for (let i = 0; i < 3; i++) await beat();
    assert.equal(s.reads.length, reads + 1, "the read said the clocks agree");
    // A change on air that took 2 s to come moved this screen's clock.
    s.made[0].say("live", { rev: 2, serverNow: Date.now() - 2000 });
    await beat();
    assert.equal(s.reads.length, reads + 2);
    assert.equal(live.at(-1).serverNow, Date.now());
    await beat();
    assert.equal(s.reads.length, reads + 2);
});

test("the stream says this screen's id and this window's (DEZ-293)", (t) => {
    clock(t);
    const local = new Map();
    const a = screen(t, { local });
    a.bridge.live.onChange(() => {});
    const q = a.made[0].url.searchParams;
    assert.equal(q.get("screen"), "/StageView");
    assert.match(q.get("id"), /^[a-z0-9]{12,32}$/);
    assert.match(q.get("win"), /^[a-z0-9]{12,32}$/);
    assert.notEqual(q.get("win"), q.get("id"));
    // Another window of the same browser: the same id, a window of its own.
    const b = screen(t, { local, path: "/LyricProjection" });
    b.bridge.live.onChange(() => {});
    assert.equal(b.made[0].url.searchParams.get("id"), q.get("id"));
    assert.notEqual(b.made[0].url.searchParams.get("win"), q.get("win"));
    // The first one reloaded: itself again.
    const again = screen(t, { local, session: a.session });
    again.bridge.live.onChange(() => {});
    assert.equal(again.made[0].url.searchParams.get("win"), q.get("win"));
    // Storage closed (a private tab): known by its address, as before.
    const closed = screen(t, { broken: true });
    closed.bridge.live.onChange(() => {});
    assert.equal(closed.made[0].url.search, "?screen=%2FStageView");
});

test("a browser below the minimum says so on its stream (DEZ-450)", (t) => {
    clock(t);
    const s = screen(t);
    window.keryxOld = "&old=1"; // electron/oldBrowser.cjs, in the page's head
    s.bridge.live.onChange(() => {});
    assert.equal(s.last().url.searchParams.get("old"), "1");
    const today = screen(t);
    today.bridge.live.onChange(() => {});
    assert.equal(today.last().url.searchParams.has("old"), false);
});

test("a page that throws while drawing says so on its stream, until it draws again (DEZ-263)", (t) => {
    clock(t);
    const s = screen(t);
    s.bridge.live.onChange(() => {});
    const failed = () => s.last().url.searchParams.get("failed");
    assert.equal(failed(), null);
    s.session.set("keryx.failed", "1"); // src/lib/screenGuard.js
    s.bridge.connection.reopen();
    assert.equal(s.made.length, 2);
    assert.equal(s.made[0].readyState, 2);
    assert.equal(failed(), "1");
    s.session.set("keryx.failed", "0");
    s.bridge.connection.reopen();
    assert.equal(failed(), null);
});
