import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createPool } from "./mediaPool.js";

// A pool with fake elements and hand-run task and timer queues.
function setup() {
    const tasks = [];
    const timers = [];
    const disposed = [];
    let made = 0;
    const pool = createPool({
        create: (url) => ({ url, n: ++made, paused: false, attached: true, pause() { this.paused = true; }, remove() { this.attached = false; } }),
        dispose: (el) => disposed.push(el),
        afterTask: (fn) => tasks.push(fn),
        later: (fn) => timers.push(fn),
        graceMs: 5000,
    });
    const endTask = () => tasks.splice(0).forEach((fn) => fn());
    const endGrace = () => timers.splice(0).forEach((fn) => fn());
    return { pool, endTask, endGrace, disposed, made: () => made };
}

test("an element let go and taken back in the same task is the same one, never paused", () => {
    const { pool, endTask, endGrace, disposed } = setup();
    const a = pool.claim("v.mp4");
    pool.release(a); // the media layer's player unmounts…
    const b = pool.claim("v.mp4"); // …and the audio channel's takes it, same commit
    endTask();
    endGrace();
    assert.equal(b, a);
    assert.equal(a.paused, false);
    assert.deepEqual(disposed, []);
});

test("two players of the same file at once get their own element", () => {
    const { pool, made } = setup();
    const a = pool.claim("v.mp4");
    const b = pool.claim("v.mp4");
    assert.notEqual(a, b);
    assert.equal(made(), 2);
});

test("different files never share an element", () => {
    const { pool } = setup();
    const a = pool.claim("a.mp4");
    pool.release(a);
    const b = pool.claim("b.mp4");
    assert.notEqual(a, b);
});

test("an element nobody takes back goes silent after the task and is let go after the grace", () => {
    const { pool, endTask, endGrace, disposed } = setup();
    const a = pool.claim("v.mp4");
    pool.release(a);
    assert.equal(a.attached, false);
    endTask();
    assert.equal(a.paused, true);
    assert.deepEqual(disposed, []);
    endGrace();
    assert.deepEqual(disposed, [a]);
    assert.equal(pool.size(), 0);
    assert.notEqual(pool.claim("v.mp4"), a);
});

test("taken back within the grace (Tela preta for a moment) it is reused, not disposed", () => {
    const { pool, endTask, endGrace, disposed } = setup();
    const a = pool.claim("v.mp4");
    pool.release(a);
    endTask();
    const b = pool.claim("v.mp4");
    endGrace();
    assert.equal(b, a);
    assert.deepEqual(disposed, []);
});

test("an old timer does not dispose an element let go again later", () => {
    const timers = [];
    const disposed = [];
    const pool = createPool({ create: (url) => ({ url, pause() {}, remove() {} }), dispose: (el) => disposed.push(el), afterTask: (fn) => fn(), later: (fn) => timers.push(fn) });
    const a = pool.claim("v.mp4");
    pool.release(a);
    pool.claim("v.mp4");
    pool.release(a);
    timers[0](); // the first release's timer: stale
    assert.deepEqual(disposed, []);
    timers[1]();
    assert.deepEqual(disposed, [a]);
});

test("releasing an element twice or one the pool never gave is ignored", () => {
    const { pool, endTask, endGrace, disposed } = setup();
    const a = pool.claim("v.mp4");
    pool.release(a);
    pool.release(a);
    pool.release({ remove() {} });
    endTask();
    endGrace();
    assert.deepEqual(disposed, [a]);
});

test("held: the element a player has for a file now, never one let go", () => {
    const { pool, endTask, made } = setup();
    assert.equal(pool.held("v.mp4"), null);
    const a = pool.claim("v.mp4");
    assert.equal(pool.held("v.mp4"), a);
    assert.equal(pool.held("w.mp4"), null, "another file");
    // The eye on the projector, in one commit: the screen's player lets the
    // video go, the hidden audio player takes it, and the exit fade's ghost
    // finds it held — it draws a still and claims nothing.
    pool.release(a);
    assert.equal(pool.held("v.mp4"), null, "let go: a ghost elsewhere (a TV) takes it");
    const audio = pool.claim("v.mp4");
    assert.equal(pool.held("v.mp4"), audio);
    endTask();
    assert.equal(made(), 1, "one element: no reload, no echo");
    assert.equal(a.paused, false);
});

test("the Fundo's clip goes on in the copy fading out, from a pool of its own (DEZ-205)", () => {
    // The screen's player lets the clip go and the copy's takes it in the same task: the same element, at the same second.
    let made = 0;
    const clips = createPool({ create: (url) => ({ url, n: ++made, pause() { this.paused = true; } }), dispose() {}, afterTask: () => {}, later: () => {} });
    const onScreen = clips.claim("/media/ondas.mp4");
    clips.release(onScreen);
    assert.equal(clips.claim("/media/ondas.mp4"), onScreen);
    assert.equal(made, 1);
    const read = (f) => fs.readFileSync(new URL(`../components/screen/${f}`, import.meta.url), "utf8");
    assert.match(read("FundoVideo.jsx"), /const clips = createPool\(/);
    assert.match(read("ScreenRenderer.jsx"), /liveBg\.kind === "video"\) return <>\{!preview \|\| motion \? <FundoVideo /);
});
