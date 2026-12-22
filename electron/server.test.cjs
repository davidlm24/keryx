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

// A server with the app's own files, a media library that holds anything and
// the bundled files; -> get(path), the answer read to its end.
async function library(t) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "keryx-server-"));
    const dist = path.join(root, "dist");
    const media = path.join(root, "media");
    const bundled = path.join(root, "bundled");
    for (const dir of [dist, media, bundled]) fs.mkdirSync(dir);
    fs.writeFileSync(path.join(dist, "index.html"), "<!doctype html><title>KERYX</title>");
    fs.writeFileSync(path.join(dist, "app.js"), "1");
    for (const name of ["pagina.html", "p.HTML", "s.svg", "x.js", "x.mjs", "x.css", "x.json", "x.wasm", "x.map", "x.webmanifest", "a.png", "v.mp4", "som.mp3", "f.woff2", "d.pdf", "v.mkv"]) fs.writeFileSync(path.join(media, name), "0123456789");
    fs.writeFileSync(path.join(bundled, "logo.svg"), "<svg/>");
    const { server, url } = await startStaticServer({ root: dist, mediaDir: media, bundledDir: bundled, host: "127.0.0.1", port: 0 });
    t.after(() => { server.closeAllConnections(); server.close(); fs.rmSync(root, { recursive: true, force: true }); });
    return async (p, headers = {}) => { const r = await fetch(url + p, { headers }); return { status: r.status, body: await r.text(), h: (k) => r.headers.get(k) }; };
}

test("a file of the media library is never a page: no script of it runs (DEZ-074)", async (t) => {
    const get = await library(t);
    for (const name of ["pagina.html", "p.HTML", "x.js", "x.mjs", "x.css", "x.json", "x.wasm", "x.map", "x.webmanifest"]) {
        const r = await get(`/media/${name}`);
        assert.equal(r.status, 200);
        assert.equal(r.h("content-type"), "application/octet-stream", name);
        assert.equal(r.h("x-content-type-options"), "nosniff", name);
        assert.match(r.h("content-security-policy") || "", /sandbox/, name);
    }
    // A picture that can hold a script (SVG) is still a picture, sandboxed.
    for (const p of ["/media/s.svg", "/media/bundled/logo.svg"]) {
        const r = await get(p);
        assert.equal(r.h("content-type"), "image/svg+xml");
        assert.match(r.h("content-security-policy") || "", /default-src 'none'.*sandbox|sandbox.*default-src 'none'/);
    }
});

test("pictures, videos, sounds, fonts and PDFs keep their type and their ranges", async (t) => {
    const get = await library(t);
    for (const [name, type] of [["a.png", "image/png"], ["v.mp4", "video/mp4"], ["som.mp3", "audio/mpeg"], ["f.woff2", "font/woff2"], ["d.pdf", "application/pdf"]]) {
        assert.equal((await get(`/media/${name}`)).h("content-type"), type);
    }
    // A type the table does not name is sniffed by the browser, as before.
    assert.equal((await get("/media/v.mkv")).h("x-content-type-options"), null);
    const part = await get("/media/v.mp4", { Range: "bytes=2-4" });
    assert.equal(part.status, 206);
    assert.equal(part.body, "234");
    assert.equal(part.h("access-control-allow-origin"), "*");
    // The app's own files are pages and scripts, with no sandbox.
    assert.equal((await get("/Console")).h("content-type"), "text/html; charset=utf-8");
    assert.equal((await get("/app.js")).h("content-security-policy"), null);
});

// The library answered at "//anything/media/…", an address the page guard
// (appUrls.cjs) read as one of the app's own pages.
test("a doubled slash is no other door to the media library (DEZ-074)", async (t) => {
    const get = await library(t);
    for (const p of ["//media/media/pagina.html", "//x/media/pagina.html", "//x/media/a.png"]) {
        const r = await get(p);
        assert.equal(r.status, 404, p);
        assert.notEqual(r.body, "0123456789", p);
    }
    assert.equal((await get("/media/a.png?v=2")).status, 200, "an address with a query is still the file");
});
