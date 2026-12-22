// node --test electron/gerarFiles.test.cjs   (npm test)
// The files attached to a GERAR request (owner 2026-11-18, wave 4), with the
// GERAR faked: its attachments table and its storage (a Response over bytes).
// The copy is the real importMedia, wired as main.cjs wires it, into a media
// folder of the test: a fake of it answered another shape and hid for a month
// that no attachment ever reached the Mídia (DEZ-073).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createGerarFiles } = require("./gerarFiles.cjs");
const { importMedia } = require("./mediaImport.cjs");

const CONFIG = { url: "https://gerar.example", anonKey: "anon" };

function setup({ atts = [], storage = {}, offlineFirst = false, failedBefore = null, links = [], answer = () => ({ results: [] }), body = null, timers = undefined, token = async () => "tok" } = {}) {
    const data = { gerar: { device: { id: "dev-1" } } };
    const settings = { get: (k, d) => (data[k] === undefined ? d : data[k]), set: (k, v) => { data[k] = v; } };
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "keryx-gerar-files-"));
    const mediaDir = fs.mkdtempSync(path.join(os.tmpdir(), "keryx-gerar-media-"));
    const items = [];
    const imported = [];
    const fetched = [];
    const asked = [];
    let offline = offlineFirst;
    const link = {
        token,
        rest: async (method, p) => {
            asked.push(p);
            if (p.startsWith("keryx_request_links?")) return links;
            assert.match(p, /^attachments\?/);
            return atts;
        },
    };
    const fetchImpl = async (url, init) => {
        fetched.push({ url, auth: init.headers.Authorization });
        if (offline) { offline = false; throw new TypeError("fetch failed"); }
        const key = decodeURIComponent(url.split("/service-attachments/")[1] || "");
        if (body) { const b = body(key, fetched.length); if (b) return new Response(b, { status: 200 }); }
        if (!(key in storage)) return new Response("not found", { status: 404 });
        return new Response(storage[key], { status: 200, headers: { "content-length": String(Buffer.byteLength(storage[key])) } });
    };
    const importFile = ({ sourcePath, name }) => {
        imported.push({ name, bytes: fs.readFileSync(sourcePath, "utf8") });
        return importMedia({ mediaDir, sourcePath, name });
    };
    const deliver = async (p) => { items.push(...p.items); return answer(p.items[0], items.length); };
    const files = createGerarFiles({ link, settings, config: CONFIG, deliver, importFile, tmpDir, failedBefore, fetchImpl, timers, log: () => {} });
    const inMedia = (name) => fs.readFileSync(path.join(mediaDir, name), "utf8");
    return { files, data, items, imported, fetched, asked, tmpDir, mediaDir, inMedia };
}

const att = (id, name, owner = "u1") => ({ id, file_name: name, storage_path: `${owner}/live_request/r1/${name}`, bucket_id: "service-attachments" });

test("a request's files come down one by one, through importMedia, and go to the console; baixando… meanwhile", async () => {
    const t = setup({ atts: [att("a1", "playback.mp3"), att("a2", "cifra.pdf")], storage: { "u1/live_request/r1/playback.mp3": "MP3", "u1/live_request/r1/cifra.pdf": "PDF" } });
    t.files.queue("r1");
    await t.files.run();
    assert.deepEqual(t.imported, [{ name: "playback.mp3", bytes: "MP3" }, { name: "cifra.pdf", bytes: "PDF" }]);
    assert.deepEqual(t.items.map((i) => i.type === "file" ? `file:${i.name}:${t.inMedia(i.fileName)}` : `${i.type}:${i.state}`), ["fileState:downloading", "file:playback.mp3:MP3", "file:cifra.pdf:PDF", "fileState:"], "the copies are in the media folder, never \"arquivo não veio\"");
    assert.equal(fs.readdirSync(t.mediaDir).length, 2, "one copy of each");
    assert.equal(t.fetched[0].auth, "Bearer tok", "as the device, through its RLS");
    assert.match(t.fetched[0].url, /\/storage\/v1\/object\/authenticated\/service-attachments\/u1\/live_request\/r1\/playback\.mp3$/);
    assert.equal(t.files.pending(), 0);
    assert.deepEqual(fs.readdirSync(t.tmpDir), [], "no temporary file left");
});

test("no internet mid-way: the request stays, and the next pass goes on without the file already in", async () => {
    const t = setup({ atts: [att("a1", "a.mp4")], storage: { "u1/live_request/r1/a.mp4": "VID" }, offlineFirst: true });
    t.files.queue("r1");
    await t.files.run();
    assert.equal(t.files.pending(), 1);
    assert.equal(t.imported.length, 0);
    await t.files.run();
    assert.equal(t.imported.length, 1);
    assert.equal(t.files.pending(), 0);
});

// A body that sends `first` and then breaks, or (silent) never says more.
const broken = (first, silent = false) => new ReadableStream({
    start(ctrl) { ctrl.enqueue(new TextEncoder().encode(first)); if (!silent) setTimeout(() => ctrl.error(new TypeError("terminated")), 5); },
});
const says = (t) => t.items.map((i) => (i.type === "file" ? `file:${i.requestId}:${i.name}` : `${i.requestId}:${i.state}`));

test("the internet blinks in the middle of a file: it stays queued, and the next pass brings it whole (DEZ-076)", async () => {
    const t = setup({ atts: [att("a1", "a.mp4")], storage: { "u1/live_request/r1/a.mp4": "VIDEO INTEIRO" }, body: (_key, n) => (n === 1 ? broken("VID") : null) });
    t.files.queue("r1");
    await t.files.run();
    assert.equal(t.files.pending(), 1);
    assert.deepEqual(says(t), ["r1:downloading"], "never \"arquivo não veio\"");
    assert.deepEqual(fs.readdirSync(t.tmpDir), [], "the half file is gone");
    await t.files.run();
    assert.deepEqual(t.imported, [{ name: "a.mp4", bytes: "VIDEO INTEIRO" }]);
    assert.equal(t.items.at(-1).state, "");
    assert.equal(t.files.pending(), 0);
});

test("a file that always breaks: the others behind it still come, and after five times the card says it did not", async () => {
    const t = setup({ atts: [att("a1", "a.mp4")], body: () => broken("VID") });
    t.files.queue("r1");
    t.files.queue("r2");
    await t.files.run();
    assert.equal(t.fetched.length, 2, "r1 did not hold r2");
    for (let i = 0; i < 4; i += 1) await t.files.run();
    assert.equal(t.files.pending(), 0);
    assert.deepEqual(says(t).filter((x) => x.endsWith("failed")), ["r1:failed", "r2:failed"]);
    assert.equal(t.fetched.length, 10);
});

test("a transfer that goes silent ends by itself after a minute without a byte, and stays queued (DEZ-083)", async () => {
    const pending = new Map();
    let n = 0;
    const timers = { setTimeout: (fn, ms) => { n += 1; pending.set(n, { fn, ms }); return n; }, clearTimeout: (id) => pending.delete(id) };
    const t = setup({ atts: [att("a1", "a.mp4")], body: () => broken("VID", true), timers });
    t.files.queue("r1");
    const run = t.files.run();
    // The first piece arrives and its wait goes; the next one never comes.
    await new Promise((r) => setTimeout(r, 30));
    assert.deepEqual([...pending.values()].map((p) => p.ms), [60000]);
    [...pending.values()][0].fn();
    await run;
    assert.equal(t.files.pending(), 1);
    assert.deepEqual(says(t), ["r1:downloading"]);
});

test("the session refused in the middle: the file waits for the new code", async () => {
    const t = setup({ atts: [att("a1", "a.mp4")], token: async () => { throw Object.assign(new Error("recusada"), { code: "needs" }); } });
    t.files.queue("r1");
    await assert.rejects(t.files.run(), (err) => err.code === "needs");
    assert.equal(t.files.pending(), 1);
    assert.deepEqual(says(t), ["r1:downloading"]);
});

test("a disk that refuses the file is a failure, not a wait", async () => {
    const t = setup({ atts: [att("a1", "a.mp4")], storage: { "u1/live_request/r1/a.mp4": "VID" } });
    fs.mkdirSync(path.join(t.tmpDir, "a1.part"));
    fs.writeFileSync(path.join(t.tmpDir, "a1.part", "x"), "x");
    t.files.queue("r1");
    await t.files.run();
    assert.equal(t.items.at(-1).state, "failed");
    assert.equal(t.files.pending(), 0);
});

test("the console did not answer for a file: kept, and handed over again without a second download (DEZ-082)", async () => {
    let mute = true;
    const t = setup({ atts: [att("a1", "a.mp3")], storage: { "u1/live_request/r1/a.mp3": "MP3" }, answer: (it) => (it.type === "file" && mute ? { error: "timeout" } : { results: [] }) });
    t.files.queue("r1");
    await t.files.run();
    assert.equal(t.files.pending(), 1);
    mute = false;
    await t.files.run();
    const files = t.items.filter((i) => i.type === "file");
    assert.equal(files.length, 2);
    assert.equal(files[0].fileName, files[1].fileName, "the same copy: the console knows it by its file");
    assert.equal(t.fetched.length, 1);
    assert.equal(fs.readdirSync(t.mediaDir).length, 1, "no copy left over");
    assert.equal(t.files.pending(), 0);
    assert.equal(t.items.at(-1).state, "");
});

test("the card's last word had no answer: said again at the next pass, never \"baixando…\" for good", async () => {
    let mute = true;
    const t = setup({ atts: [att("a1", "sumiu.mp3")], answer: (it) => (it.state === "failed" && mute ? { error: "closed" } : { results: [] }) });
    t.files.queue("r1");
    await t.files.run();
    assert.equal(t.files.pending(), 1);
    mute = false;
    await t.files.run();
    assert.deepEqual(says(t), ["r1:downloading", "r1:failed", "r1:failed"]);
    assert.equal(t.fetched.length, 1);
    assert.equal(t.files.pending(), 0);
});

test("a file taken out of the GERAR after the card said \"baixando…\": the card stops saying it", async () => {
    const atts = [att("a1", "a.mp4")];
    const t = setup({ atts, body: () => broken("VID") });
    t.files.queue("r1");
    await t.files.run();
    atts.length = 0;
    await t.files.run();
    assert.deepEqual(says(t), ["r1:downloading", "r1:"]);
    assert.equal(t.files.pending(), 0);
});

test("Desconectar: a card that said \"baixando…\" says the file did not come; one not started yet says nothing", async () => {
    const t = setup({ atts: [att("a1", "a.mp4")], body: () => broken("VID") });
    t.files.queue("r1");
    await t.files.run();
    t.files.queue("r2");
    t.files.leaving();
    t.data.gerar = null;
    assert.deepEqual(says(t), ["r1:downloading", "r1:failed"]);
});

test("Desconectar while a file comes down: that one still arrives, and its card says so", async () => {
    const t = setup({ atts: [att("a1", "a.mp3")], storage: { "u1/live_request/r1/a.mp3": "MP3" }, token: async () => { t.files.leaving(); t.data.gerar = null; return "tok"; } });
    t.files.queue("r1");
    await t.files.run();
    assert.deepEqual(says(t), ["r1:downloading", "r1:failed", "file:r1:a.mp3", "r1:"]);
});

test("a file the console refuses to write is tried five times, then said", async () => {
    const t = setup({ atts: [att("a1", "a.mp3")], storage: { "u1/live_request/r1/a.mp3": "MP3" }, answer: (it) => (it.type === "file" ? { error: "refused" } : { results: [] }) });
    t.files.queue("r1");
    for (let i = 0; i < 6; i += 1) await t.files.run();
    assert.equal(t.items.filter((i) => i.type === "file").length, 5);
    assert.equal(t.fetched.length, 1);
    assert.equal(t.items.at(-1).state, "failed");
    assert.equal(t.files.pending(), 0);
});

test("a file gone from the GERAR: the card says the file did not come, the rest still comes", async () => {
    const t = setup({ atts: [att("a1", "sumiu.mp3"), att("a2", "ok.mp3")], storage: { "u1/live_request/r1/ok.mp3": "OK" } });
    t.files.queue("r1");
    await t.files.run();
    assert.deepEqual(t.imported.map((i) => i.name), ["ok.mp3"]);
    assert.equal(t.items.at(-1).state, "failed");
});

test("no attachment: nothing to tell, nothing kept; one request queued once", async () => {
    const t = setup();
    t.files.queue("r1");
    t.files.queue("r1");
    assert.equal(t.files.pending(), 1);
    await t.files.run();
    assert.equal(t.items.length, 0);
    assert.equal(t.files.pending(), 0);
});

test("an attachment the Mídia does not take (a .docx) stays in the GERAR", async () => {
    const t = setup({ atts: [att("a1", "letra.docx"), att("a2", "ok.mp3")], storage: { "u1/live_request/r1/ok.mp3": "OK", "u1/live_request/r1/letra.docx": "DOC" } });
    t.files.queue("r1");
    await t.files.run();
    assert.deepEqual(t.imported.map((i) => i.name), ["ok.mp3"]);
    assert.ok(!t.fetched.some((f) => f.url.endsWith("letra.docx")), "never downloaded");
});

test("a copy the media folder refused is a failure, said on the card", async () => {
    const t = setup({ atts: [att("a1", "ok.mp3")], storage: { "u1/live_request/r1/ok.mp3": "OK" } });
    fs.rmSync(t.mediaDir, { recursive: true });
    t.files.queue("r1");
    await t.files.run();
    assert.deepEqual(t.items.map((i) => `${i.type}:${i.state}`), ["fileState:downloading", "fileState:failed"]);
});

test("the requests whose files never came (0.2.33 to 0.2.38) are queued again, once, and only this computer's", async () => {
    const t = setup({ atts: [att("a1", "ok.mp3")], storage: { "u1/live_request/r1/ok.mp3": "OK" }, failedBefore: () => ["r1", "r-other", "r1"], links: [{ request_id: "r1" }] });
    await t.files.run();
    assert.match(t.asked[0], /^keryx_request_links\?select=request_id&device_id=eq\.dev-1&request_id=in\.\(r1,r-other\)$/);
    assert.deepEqual(t.items.filter((i) => i.type === "file").map((i) => i.requestId), ["r1"]);
    assert.equal(t.data.gerar.filesAgain, true);
    await t.files.run();
    assert.equal(t.items.filter((i) => i.type === "file").length, 1, "never a second time");
});
