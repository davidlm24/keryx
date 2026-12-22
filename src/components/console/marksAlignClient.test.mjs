// node --test src/components/console/marksAlignClient.test.mjs   (npm test)
import test from "node:test";
import assert from "node:assert/strict";
import { runAlign } from "./marksAlignClient.js";

const tick = () => new Promise((r) => { setTimeout(r, 0); });
const workers = () => {
    const made = [];
    const makeWorker = () => { const w = { sent: null, over: 0, postMessage(m) { this.sent = m; }, terminate() { this.over += 1; } }; made.push(w); return w; };
    return { made, makeWorker };
};
const run = (more) => runAlign({ refUrl: "ref.mp3", playUrl: "play.mp3", starts: [1, 2], decode: async () => new Float32Array(4), ...more });

test("a run: both files read, the result given and the worker gone", async () => {
    const { made, makeWorker } = workers();
    const read = [];
    const job = run({ makeWorker, decode: async (url) => { read.push(url); return new Float32Array(4); } });
    await tick();
    assert.deepEqual(read, ["ref.mp3", "play.mp3"]);
    assert.deepEqual(made[0].sent.starts, [1, 2]);
    made[0].onmessage({ data: { result: { starts: [3, 4] } } });
    assert.deepEqual(await job.promise, { starts: [3, 4] });
    assert.equal(made[0].over, 1);
});

test("cancel stops the reading too, and no worker starts after it (DEZ-128)", async () => {
    const { made, makeWorker } = workers();
    const signals = [];
    // A download that ends only when it is told to stop, as fetch does.
    const decode = (url, { signal } = {}) => new Promise((_, reject) => { signals.push(signal); signal?.addEventListener("abort", () => reject(signal.reason)); });
    const job = run({ makeWorker, decode });
    await tick();
    job.cancel();
    assert.equal(signals.length, 1);
    assert.equal(signals[0].aborted, true);
    // Cancelled, never "that file cannot be read".
    await assert.rejects(job.promise, (err) => err.cancelled === true && !err.unreadable);
    assert.equal(made.length, 0);
});

test("cancel ends the worker that is computing (DEZ-128)", async () => {
    const { made, makeWorker } = workers();
    const job = run({ makeWorker });
    await tick();
    assert.equal(made[0].over, 0);
    job.cancel();
    assert.equal(made[0].over, 1);
});

test("a file that cannot be read says which", async () => {
    const { makeWorker } = workers();
    const job = run({ makeWorker, decode: async (url) => { if (url === "play.mp3") throw new Error("HTTP 404"); return new Float32Array(4); } });
    await assert.rejects(job.promise, { unreadable: "play.mp3", long: false });
});

test("a file too long says so, apart from one that cannot be read (DEZ-129)", async () => {
    const { made, makeWorker } = workers();
    const job = run({ makeWorker, decode: async () => { throw Object.assign(new Error("long"), { long: true }); } });
    await assert.rejects(job.promise, { unreadable: "ref.mp3", long: true });
    assert.equal(made.length, 0);
});

test("the page's own reader: Cancelar reaches the download, and an hour is refused before it is read", async (t) => {
    const asked = [];
    let seconds = 200;
    // The browser as soundFile.js uses it: a HEAD, the length, the file.
    const video = () => ({ removeAttribute() {}, load() {}, set src(_) { this.duration = seconds; queueMicrotask(() => this.onloadedmetadata?.()); } });
    globalThis.document = { createElement: video };
    t.after(() => { delete globalThis.document; });
    t.mock.method(globalThis, "fetch", (url, { method = "GET", signal } = {}) => {
        asked.push([method, signal]);
        if (method === "HEAD") return Promise.resolve({ ok: true, headers: new Map([["content-length", "4000000"]]) });
        return new Promise((_, reject) => { signal.addEventListener("abort", () => reject(signal.reason)); });
    });
    const { made, makeWorker } = workers();
    const job = run({ makeWorker, decode: undefined });
    await tick();
    assert.deepEqual(asked.map(([method]) => method), ["HEAD", "GET"]);
    job.cancel();
    assert.equal(asked[1][1].aborted, true);
    await assert.rejects(job.promise, (err) => err.cancelled === true && !err.unreadable);
    seconds = 3600;
    await assert.rejects(run({ makeWorker, decode: undefined }).promise, { unreadable: "ref.mp3", long: true });
    assert.equal(asked.filter(([method]) => method === "GET").length, 1);
    assert.equal(made.length, 0);
});
