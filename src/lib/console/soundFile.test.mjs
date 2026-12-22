import test from "node:test";
import assert from "node:assert/strict";
import { readSound } from "./soundFile.js";

// A media server with one file: what was asked of it.
function rig({ length = 240, size = 40e6, status = 200, head = 200, decode = async (buf, rate) => ({ bytes: buf.byteLength, rate }) } = {}) {
    const asked = [];
    const answer = (code, bytes) => ({ ok: code < 400, status: code, headers: new Map([["content-length", String(bytes)]]), arrayBuffer: async () => { asked.push("body"); return new ArrayBuffer(8); } });
    const deps = {
        fetch: async (_url, { method = "GET", signal } = {}) => { signal?.throwIfAborted(); asked.push(method); return method === "HEAD" ? answer(head, size) : answer(status, size); },
        length: async () => length,
        decode,
    };
    return { asked, read: (opts = {}) => readSound("http://127.0.0.1:7700/media/v.mp4", 44100, { deps, ...opts }) };
}

test("a song's file is read and decoded at the rate asked", async () => {
    const r = rig();
    assert.deepEqual(await r.read(), { bytes: 8, rate: 44100 });
    assert.deepEqual(r.asked, ["HEAD", "GET", "body"]);
});

test("a one-hour recording is never read (DEZ-204)", async () => {
    for (const over of [{ length: 3600 }, { size: 3e9 }, { length: 0, size: 2e9 }]) {
        const r = rig(over);
        await assert.rejects(r.read(), (err) => err.long === true);
        assert.deepEqual(r.asked, ["HEAD"], JSON.stringify(over));
    }
});

test("a server that does not answer HEAD, or a length nobody knows: read as before", async () => {
    assert.ok(await rig({ head: 405 }).read());
    assert.ok(await rig({ length: 0, size: 0 }).read());
    await assert.rejects(rig({ status: 404 }).read(), (err) => !err.long && /404/.test(err.message));
});

test("the page closed: the read stops", async () => {
    const ctrl = new AbortController();
    ctrl.abort();
    const r = rig();
    await assert.rejects(r.read({ signal: ctrl.signal }), { name: "AbortError" });
    assert.deepEqual(r.asked, []);
});

test("the page closed while the browser decodes: its samples are let go, not kept for a page that is gone", async () => {
    const ctrl = new AbortController();
    const r = rig({ decode: async () => { ctrl.abort(); return { bytes: 8 }; } });
    await assert.rejects(r.read({ signal: ctrl.signal }), { name: "AbortError" });
});
