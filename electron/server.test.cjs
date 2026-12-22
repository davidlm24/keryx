const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { startStaticServer } = require("./server.cjs");

async function started(t) {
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
    const get = await started(t);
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
    const get = await started(t);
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
    const get = await started(t);
    for (const p of ["//media/media/pagina.html", "//x/media/pagina.html", "//x/media/a.png"]) {
        const r = await get(p);
        assert.equal(r.status, 404, p);
        assert.notEqual(r.body, "0123456789", p);
    }
    assert.equal((await get("/media/a.png?v=2")).status, 200, "an address with a query is still the file");
});
