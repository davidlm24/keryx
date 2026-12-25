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
const { createGerarFiles, withoutFile, cameBefore } = require("./gerarFiles.cjs");
const { importMedia } = require("./mediaImport.cjs");

const CONFIG = { url: "https://gerar.example", anonKey: "anon" };

function setup({ atts = [], storage = {}, offlineFirst = false, failedBefore = null, links = [], answer = () => ({ results: [] }), body = null, timers = undefined, token = async () => "tok", refuses = false, hasFile = undefined } = {}) {
    const data = { gerar: { device: { id: "dev-1" } } };
    const settings = { get: (k, d) => (data[k] === undefined ? d : data[k]), set: (k, v) => { data[k] = v; if (refuses) throw new Error("EPERM: operation not permitted, rename"); }, keep: (k, v) => { data[k] = v; } };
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
            return typeof atts === "function" ? atts(p) : atts;
        },
    };
    const fetchImpl = async (url, init) => {
        fetched.push({ url, auth: init.headers.Authorization, apikey: init.headers.apikey });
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
    const files = createGerarFiles({ link, settings, config: CONFIG, deliver, importFile, tmpDir, failedBefore, hasFile, fetchImpl, timers, log: () => {} });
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
    assert.equal(t.fetched[0].apikey, CONFIG.anonKey, "the GERAR's public key goes in apikey alone");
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
    const t = setup({ atts: (p) => (p.includes("owner_id=eq.") ? [att(`a-${/owner_id=eq\.(\w+)/.exec(p)[1]}`, "a.mp4")] : []), body: () => broken("VID") });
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
    // Waited for, not timed: a busy PC took more than the 30 ms this had.
    for (let i = 0; i < 200 && !(n >= 2 && pending.size === 1); i++) await new Promise((r) => setTimeout(r, 10));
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

// The GERAR's attachments table: `rows` with their request and when they were
// made; asked by request, or the ones made lately.
const tableOf = (rows) => (p) => {
    const owner = /owner_id=eq\.(\w+)/.exec(p);
    return rows.filter((r) => (owner ? r.owner_id === owner[1] : r.created_at >= decodeURIComponent(/created_at=gte\.([^&]+)/.exec(p)[1])));
};
const made = (id, name, owner, at = new Date().toISOString()) => ({ ...att(id, name), owner_id: owner, created_at: at });
const openLink = (id, status = "in_review") => ({ request_id: id, event_live_requests: { status } });
const FILE = { "u1/live_request/r1/a.mp3": "A", "u1/live_request/r1/b.mp3": "B" };

test("a file attached after the request came here (the GERAR's own order) still comes down, once (DEZ-073)", async () => {
    const rows = [];
    const t = setup({ atts: tableOf(rows), storage: FILE, links: [openLink("r1")] });
    t.files.queue("r1");
    await t.files.run();
    assert.equal(t.files.pending(), 0, "none yet: the request leaves the queue");
    rows.push(made("a1", "a.mp3", "r1"));
    await t.files.run();
    assert.deepEqual(says(t), ["r1:downloading", "file:r1:a.mp3", "r1:"]);
    rows.push(made("a2", "b.mp3", "r1"));
    await t.files.run();
    await t.files.run();
    assert.deepEqual(t.imported.map((i) => i.name), ["a.mp3", "b.mp3"], "the second one alone, and never twice");
    assert.equal(t.files.pending(), 0);
});

test("a late file of another computer's request, of a closed one, an old one or a .docx: nothing comes, and it is asked once", async () => {
    const old = new Date(Date.now() - 20 * 86400000).toISOString();
    const t = setup({ atts: tableOf([made("a1", "a.mp3", "r-other"), made("a2", "a.mp3", "r-closed"), made("a3", "a.mp3", "r1", old), made("a4", "letra.docx", "r1")]), storage: FILE, links: [openLink("r-closed", "completed")] });
    await t.files.run();
    await t.files.run();
    assert.equal(t.fetched.length, 0);
    assert.equal(t.items.length, 0);
    assert.equal(t.asked.filter((p) => p.startsWith("keryx_request_links?")).length, 1);
});

test("a file given up on is not looked for again; asked while a pass runs, the late ones are looked for at its end", async () => {
    const rows = [made("a1", "sumiu.mp3", "r1")];
    let after = null;
    const t = setup({ atts: tableOf(rows), storage: FILE, links: [openLink("r1"), openLink("r2")], answer: (it) => { if (it.state === "failed") after?.(); return { results: [] }; } });
    after = () => { after = null; rows.push(made("a2", "a.mp3", "r2")); t.files.run(); };
    await t.files.run();
    assert.deepEqual(says(t), ["r1:downloading", "r1:failed", "r2:downloading", "file:r2:a.mp3", "r2:"]);
    await t.files.run();
    assert.equal(t.fetched.length, 2);
});

test("Tentar de novo: what was given up on is asked for again, and only that (mark 34)", async () => {
    const storage = { "u1/live_request/r1/cifra.pdf": "PDF" };
    const t = setup({ atts: (p) => (p.includes("owner_id=eq.") ? [att("a1", "sumiu.mp3"), att("a2", "cifra.pdf")] : []), storage });
    t.files.queue("r1");
    await t.files.run();
    assert.deepEqual(says(t), ["r1:downloading", "file:r1:cifra.pdf", "r1:failed"]);
    // By itself it never comes back; asked for, it does, and the one already here does not.
    storage["u1/live_request/r1/sumiu.mp3"] = "MP3";
    await t.files.run();
    assert.equal(t.files.pending(), 0);
    t.items.length = 0;
    assert.equal(await t.files.retry("r1"), "coming");
    await t.files.run();
    assert.deepEqual(says(t), ["r1:downloading", "file:r1:sumiu.mp3", "r1:"]);
    assert.deepEqual(t.imported.map((i) => i.name), ["cifra.pdf", "sumiu.mp3"], "never the same file twice");
    // It failed again: the card says so, and it can be asked for once more.
    delete storage["u1/live_request/r1/sumiu.mp3"];
    assert.equal(await t.files.retry("r9"), "coming", "given up on by an older KERYX, which kept no names: the whole request");
    await t.files.run();
    assert.equal(says(t).at(-1), "r9:failed");
});

// Which files of a pedido came is not remembered everywhere: a KERYX before
// 0.2.40 kept no names, another computer of the church only has the card (the
// sync), and Desconectar forgets it all. The Mídia knows.
test("Tentar de novo never brings again a file that is in the Mídia, whatever this computer remembers (mark 34)", async () => {
    const { gerarMediaRow } = await import("../src/lib/console/gerarImport.js");
    const pedido = { sender: "Ana", gerar_event: { title: "Culto de domingo" } };
    const rows = [gerarMediaRow({ name: "playback.mp3", fileUrl: "keryx-media://19648ae4.mp3" }, pedido)];
    const media = (name) => cameBefore(name, rows, pedido);
    const two = [att("a1", "playback.mp3"), att("a2", "cifra.pdf")];
    const storage = { "u1/live_request/r1/playback.mp3": "MP3", "u1/live_request/r1/cifra.pdf": "PDF" };
    const memories = {
        "0.2.39, which brought the first": { filesSeen: ["a1", "a2"] },
        "another computer, or after Desconectar": {},
        "after a new code": { filesFailed: [{ id: "a2", requestId: "r1" }] },
    };
    for (const [what, memory] of Object.entries(memories)) {
        const t = setup({ atts: (p) => (p.includes("owner_id=eq.") ? two : []), storage, hasFile: (id, name) => { assert.equal(id, "r1"); return media(name); } });
        Object.assign(t.data.gerar, memory);
        assert.equal(await t.files.retry("r1"), "coming", what);
        await t.files.run();
        assert.deepEqual(says(t), ["r1:downloading", "file:r1:cifra.pdf", "r1:"], what);
    }
    // All of them here (the other computer got it): the card stops saying it did not come.
    rows.push(gerarMediaRow({ name: "cifra.pdf", fileUrl: "keryx-media://77.pdf" }, pedido));
    const all = setup({ atts: two, storage, hasFile: (_id, name) => media(name) });
    assert.equal(await all.files.retry("r1"), "coming");
    await all.files.run();
    assert.deepEqual([says(all), all.fetched.length], [["r1:"], 0]);
    // The one given up on left the GERAR: that is what is said, whatever else came.
    const gone = setup({ atts: [two[0]], storage, hasFile: (_id, name) => media(name) });
    gone.data.gerar.filesFailed = [{ id: "a9", requestId: "r1" }];
    assert.equal(await gone.files.retry("r1"), "gone");
});

test("a row of the Mídia is a pedido's file by its name, its kind and where it came from", () => {
    const row = { title: "playback", file_url: "keryx-media://1.MP3", description: "Do GERAR · pedido de Ana · Culto de domingo" };
    const ana = { sender: " Ana " };
    assert.equal(cameBefore("Playback.mp3".toLowerCase(), [row], ana), true);
    for (const [name, r, p] of [["playback.pdf", row, ana], ["outro.mp3", row, ana], ["playback.mp3", row, { sender: "Bia" }], ["playback.mp3", { ...row, description: "" }, ana], ["playback.mp3", { ...row, description: null, file_url: null }, ana]]) assert.equal(cameBefore(name, [r], p), false, JSON.stringify([name, r, p]));
    assert.equal(cameBefore("playback.mp3", [row], null), true, "the pedido is not here any more: its name and kind");
    assert.equal(cameBefore("playback.mp3", null, ana), false);
});

test("Tentar de novo with nothing left in the GERAR, or no internet: said, and nothing is queued (mark 34)", async () => {
    const gone = setup({ atts: [] });
    assert.equal(await gone.files.retry("r1"), "gone");
    assert.equal(gone.files.pending(), 0);
    const off = setup({ atts: () => { throw Object.assign(new Error("O GERAR não respondeu."), { code: "offline" }); } });
    await assert.rejects(off.files.retry("r1"), (err) => err.code === "offline");
    assert.equal(off.files.pending(), 0);
});

test("Tentar de novo while another file still comes down: this one goes in the same run (mark 34)", async () => {
    const storage = { "u1/live_request/r1/a.mp3": "A" };
    let again = null;
    const t = setup({
        atts: (p) => { const o = /owner_id=eq\.(\w+)/.exec(p); return o ? [att(`a-${o[1]}`, o[1] === "r1" ? "b.mp3" : "a.mp3")] : []; }, storage,
        answer: async (it) => { if (it.type === "file" && again) { const go = again; again = null; await go(); } return { results: [] }; },
    });
    again = async () => { storage["u1/live_request/r1/b.mp3"] = "B"; assert.equal(await t.files.retry("r1"), "coming"); t.files.run(); };
    t.files.queue("r1");
    t.files.queue("r2");
    await t.files.run();
    assert.deepEqual(says(t).filter((x) => x.startsWith("file")), ["file:r2:a.mp3", "file:r1:b.mp3"]);
});

test("the ones of before never hold, nor push out, the file of a pedido that comes now", async () => {
    const ids = Array.from({ length: 100 }, (_, i) => `o${i}`);
    const storage = { "u1/live_request/r1/a.mp3": "A" };
    let first = true;
    const t = setup({
        atts: (p) => { const o = /owner_id=eq\.(\w+)/.exec(p); return o ? [att(`a-${o[1]}`, "a.mp3")] : []; },
        storage, failedBefore: () => ids, links: ids.map((id) => ({ request_id: id })),
        answer: (it) => { if (first && it.type === "file") { first = false; t.files.queue("new"); } return { results: [] }; },
    });
    t.files.queue("now");
    await t.files.run();
    const came = t.items.filter((i) => i.type === "file").map((i) => i.requestId);
    assert.deepEqual(came.slice(0, 2), ["now", "new"], "both before the hundred of before");
    assert.ok(came.length >= 100);
});

test("of the pedidos of an older version, only the ones still open ask for their file again", () => {
    const row = (external_id, extra = {}) => ({ external_id, gerar_file: "failed", status: "", gerar_status: "in_review", ...extra });
    assert.deepEqual(withoutFile([row("a"), row("b", { gerar_file: "downloading" }), row("c", { gerar_file: "" }), row("d", { status: "done" }), row("e", { gerar_status: "completed" }), row("f", { gerar_status: "cancelled" }), row(""), null]), ["a", "b"]);
    assert.deepEqual(withoutFile(null), []);
});

test("a disk that refuses settings.json never stops the files, nor leaves the card at \"baixando…\" (EXT-002)", async () => {
    const t = setup({ atts: [att("a1", "um.mp3"), att("a2", "dois.mp3")], storage: { "u1/live_request/r1/um.mp3": "1", "u1/live_request/r1/dois.mp3": "2" }, refuses: true });
    t.files.queue("r1");
    await t.files.run();
    assert.deepEqual(t.items.filter((i) => i.type === "file").map((i) => i.attachmentId), ["a1", "a2"]);
    assert.equal(t.items.at(-1).state, "");
    assert.equal(t.files.pending(), 0);
});
