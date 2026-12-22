const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { startStaticServer } = require("./server.cjs");

const until = async (ok, ms = 5000) => {
    const end = Date.now() + ms;
    while (!ok() && Date.now() < end) await new Promise((r) => setTimeout(r, 10));
    return ok();
};

// A server on temp folders; `streams` holds every file it opened to send.
async function started(t) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "keryx-server-"));
    const mediaDir = path.join(root, "media");
    fs.mkdirSync(mediaDir);
    fs.writeFileSync(path.join(root, "index.html"), "<!doctype html><title>KERYX</title>");
    // Bigger than the stream's and the socket's buffers together: a small file
    // is read whole before the client can leave.
    fs.writeFileSync(path.join(mediaDir, "clip.mp4"), Buffer.alloc(16 * 1024 * 1024, 7));
    fs.writeFileSync(path.join(mediaDir, "a.png"), Buffer.alloc(1000, 1));
    const streams = [];
    const real = fs.createReadStream;
    fs.createReadStream = (...args) => { const s = real(...args); s.gone = false; s.once("close", () => { s.gone = true; }); streams.push(s); return s; };
    const { server, url } = await startStaticServer({ root, mediaDir, bundledDir: null, host: "127.0.0.1", port: 0 });
    t.after(() => { fs.createReadStream = real; server.closeAllConnections(); server.close(); });
    return { url, mediaDir, streams };
}

// Asks for a file and leaves after the first bytes, as Chromium does on a seek.
const leave = (url, headers = {}) => new Promise((resolve, reject) => {
    const req = http.get(url, { headers, agent: false }, (res) => res.once("data", () => { req.destroy(); resolve(res.statusCode); }));
    req.on("error", (err) => (err.code === "ECONNRESET" ? undefined : reject(err)));
});

test("a request the page abandons closes its file (every seek left one open, until no media loaded)", async (t) => {
    const { url, streams } = await started(t);
    for (let i = 0; i < 10; i += 1) {
        assert.equal(await leave(`${url}/media/clip.mp4`), 200);
        assert.equal(await leave(`${url}/media/clip.mp4`, { Range: `bytes=${i}-` }), 206);
    }
    assert.equal(streams.length, 20);
    await until(() => streams.every((s) => s.gone));
    assert.equal(streams.filter((s) => !s.gone).length, 0, "files left open");
});

test("a file read to the end closes too, whole or in part", async (t) => {
    const { url, streams } = await started(t);
    const whole = await fetch(`${url}/media/a.png`);
    assert.equal(whole.headers.get("content-length"), "1000");
    assert.equal((await whole.arrayBuffer()).byteLength, 1000);
    const part = await fetch(`${url}/media/a.png`, { headers: { Range: "bytes=990-" } });
    assert.equal(part.status, 206);
    assert.equal(part.headers.get("content-range"), "bytes 990-999/1000");
    assert.equal((await part.arrayBuffer()).byteLength, 10);
    assert.equal((await fetch(`${url}/media/a.png`, { method: "HEAD" })).headers.get("content-length"), "1000");
    assert.ok(await until(() => streams.length === 2 && streams.every((s) => s.gone)));
});

test("a file that cannot be opened is an answer, never a request that hangs", async (t) => {
    const { url, mediaDir } = await started(t);
    const lost = [];
    const onLost = (err) => lost.push(err);
    process.on("uncaughtException", onLost);
    t.after(() => process.off("uncaughtException", onLost));
    const real = fs.createReadStream;
    // Gone between the stat and the open.
    fs.createReadStream = (file, ...rest) => { fs.rmSync(file, { force: true }); return real(file, ...rest); };
        const gone = await fetch(`${url}/media/a.png`, { signal: AbortSignal.timeout(3000) });
    assert.equal(gone.status, 404);
    assert.equal(gone.headers.get("cache-control"), null, "an error is never kept for a year");
    // The table of open files full.
    fs.writeFileSync(path.join(mediaDir, "b.png"), Buffer.alloc(10));
    const open = (...args) => args.at(-1)(Object.assign(new Error("too many open files"), { code: "EMFILE" }));
    fs.createReadStream = (file, part) => real(file, { ...part, fs: { ...fs, open } });
        const full = await fetch(`${url}/media/b.png`, { signal: AbortSignal.timeout(3000) });
    assert.equal(full.status, 503);
    fs.createReadStream = real;
    assert.equal((await fetch(`${url}/media/b.png`)).status, 200, "and it serves again when there is room");
    assert.deepEqual(lost, []);
});
