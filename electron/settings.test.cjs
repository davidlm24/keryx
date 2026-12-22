const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createSettings, recoveredNote } = require("./settings.cjs");

const tempFile = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), "keryx-settings-")), "settings.json");
const quick = { waits: [1, 1, 1], readWaits: [1, 1, 1], retryMs: [15] };
const refused = (code) => Object.assign(new Error(`${code}: refused`), { code });
const onDisk = (file) => JSON.parse(fs.readFileSync(file, "utf8"));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Makes `method` of node:fs fail while `when(callNumber, args)` says so.
function failing(t, method, code, when) {
    const real = fs[method];
    let calls = 0;
    t.mock.method(fs, method, (...args) => {
        if (/^settings\.json(\.tmp)?$/.test(path.basename(String(args[0])))) {
            calls += 1;
            if (when(calls, args)) throw refused(code);
        }
        return real(...args);
    });
    return () => calls;
}

test("what is set is read back, now and after a restart; a missing file is a first run", () => {
    const file = tempFile();
    const logs = [];
    const s = createSettings(file, (m) => logs.push(m), quick);
    assert.equal(s.get("outputs"), undefined);
    assert.equal(s.get("outputs", 3), 3);
    s.set("outputs", { "/Projection": { target: "auto" } });
    s.set("machine", { confirmClose: false });
    const again = createSettings(file, (m) => logs.push(m), quick);
    assert.deepEqual(again.get("outputs"), { "/Projection": { target: "auto" } });
    assert.equal(again.recovered(), null);
    assert.deepEqual(logs, []);
    assert.equal(fs.existsSync(`${file}.tmp`), false);
    // Cleared: the default again, as before the first time.
    s.set("machine", undefined);
    assert.deepEqual(s.get("machine", {}), {});
    s.set("machine", null);
    assert.equal(s.get("machine", {}), null, "null is a value");
});

test("a rename refused for a moment (the antivirus reading the file) is tried again at once (DEZ-040)", (t) => {
    const file = tempFile();
    const s = createSettings(file, () => {}, quick);
    s.set("a", 1);
    const calls = failing(t, "renameSync", "EPERM", (n) => n <= 2);
    s.set("a", 2);
    assert.equal(calls(), 3);
    assert.equal(onDisk(file).a, 2);
});

test("a save that keeps failing throws for whoever asked, keeps the value and reaches the disk later (DEZ-026)", async (t) => {
    const file = tempFile();
    const logs = [];
    const s = createSettings(file, (m) => logs.push(m), quick);
    s.set("a", 1);
    let broken = true;
    failing(t, "renameSync", "EPERM", () => broken);
    assert.throws(() => s.set("a", 2), /EPERM/);
    assert.equal(s.get("a"), 2, "the value stays in memory");
    assert.equal(onDisk(file).a, 1);
    await sleep(40);
    assert.equal(onDisk(file).a, 1, "still refused");
    broken = false;
    await sleep(60);
    assert.equal(onDisk(file).a, 2, "saved by itself once it can");
    assert.ok(logs.length >= 1 && logs.length <= 2, `not one line per try: ${logs.length}`);
});

test("what the program keeps by itself (a window's place) never throws, and is saved later all the same (DEZ-040)", async (t) => {
    const file = tempFile();
    const s = createSettings(file, () => {}, quick);
    s.set("a", 1);
    let broken = true;
    failing(t, "renameSync", "EPERM", () => broken);
    s.keep("window", { maximized: true });
    assert.deepEqual(s.get("window"), { maximized: true });
    broken = false;
    await sleep(60);
    assert.deepEqual(onDisk(file).window, { maximized: true });
});

test("flush writes what is waiting on the way out, and never throws", (t) => {
    const file = tempFile();
    const s = createSettings(file, () => {}, { ...quick, retryMs: [60_000] });
    s.set("a", 1);
    let broken = true;
    failing(t, "writeFileSync", "ENOSPC", () => broken);
    assert.throws(() => s.set("a", 2), /ENOSPC/);
    s.flush();
    assert.equal(onDisk(file).a, 1);
    broken = false;
    s.flush();
    assert.equal(onDisk(file).a, 2);
});

test("a damaged file (a power cut) comes back from the copy, and is kept aside (DEZ-041)", () => {
    const file = tempFile();
    const s = createSettings(file, () => {}, quick);
    s.set("outputs", { "/StageView": { target: "window" } });
    s.set("backup", { dir: "E:\\KERYX" });
    s.set("lastVersion", "0.2.38");
    fs.writeFileSync(file, Buffer.alloc(300)); // the right length, no content
    const again = createSettings(file, () => {}, quick);
    assert.equal(again.recovered(), "bak");
    assert.deepEqual(again.get("outputs"), { "/StageView": { target: "window" } });
    assert.deepEqual(again.get("backup"), { dir: "E:\\KERYX" });
    assert.deepEqual(onDisk(file).backup, { dir: "E:\\KERYX" }, "written back at once");
    const aside = fs.readdirSync(path.dirname(file)).filter((n) => /^settings-corrompido-.*\.json$/.test(n));
    assert.equal(aside.length, 1);
    assert.equal(fs.statSync(path.join(path.dirname(file), aside[0])).size, 300);
    assert.equal(createSettings(file, () => {}, quick).recovered(), null, "only the start that found it says so");
});

test("a damaged file with no copy starts empty, and is still kept aside", () => {
    const file = tempFile();
    fs.writeFileSync(file, "{ nope");
    const s = createSettings(file, () => {}, quick);
    assert.equal(s.recovered(), "empty");
    s.set("lastVersion", "0.2.38");
    assert.deepEqual(onDisk(file), { lastVersion: "0.2.38" });
    const aside = fs.readdirSync(path.dirname(file)).find((n) => n.startsWith("settings-corrompido-"));
    assert.equal(fs.readFileSync(path.join(path.dirname(file), aside), "utf8"), "{ nope");
});

test("a file held for a moment at the start is read, not taken for empty", (t) => {
    const file = tempFile();
    createSettings(file, () => {}, quick).set("google", { email: "igreja@exemplo.com" });
    failing(t, "readFileSync", "EBUSY", (n) => n <= 2);
    const s = createSettings(file, () => {}, quick);
    assert.deepEqual(s.get("google"), { email: "igreja@exemplo.com" });
});

test("a file that cannot be read is never written over: what it holds wins once it can be read", async (t) => {
    const file = tempFile();
    fs.writeFileSync(file, JSON.stringify({ outputs: { "/StageView": {} }, network: { pin: "1234" } }));
    let held = true;
    failing(t, "readFileSync", "EBUSY", () => held);
    const s = createSettings(file, () => {}, quick);
    // What a start writes when it believes it is the first run.
    assert.throws(() => s.set("outputs", { "/Projection": {} }), /EBUSY/);
    assert.throws(() => s.set("lastVersion", "0.2.38"));
    held = false;
    await sleep(60);
    assert.deepEqual(s.get("outputs"), { "/StageView": {} });
    assert.deepEqual(onDisk(file), { outputs: { "/StageView": {} }, lastVersion: "0.2.38", network: { pin: "1234" } });
});

// The change was made over the defaults, or the copy, not over the file.
test("a file that opens only inside a change: the change goes in when it was made over what the file holds, else it is refused, never dropped in silence", (t) => {
    const file = tempFile();
    fs.writeFileSync(file, JSON.stringify({ outputs: { "/StageView": {} }, zoom: 1.1 }));
    fs.writeFileSync(`${file}.bak`, JSON.stringify({ outputs: {}, zoom: 1.1 }));
    let held = true;
    failing(t, "readFileSync", "EBUSY", () => held);
    const slow = { ...quick, retryMs: [60_000] };
    const outputs = createSettings(file, () => {}, slow);
    const zoom = createSettings(file, () => {}, slow);
    const fresh = createSettings(file, () => {}, slow);
    held = false;
    assert.throws(() => outputs.set("outputs", { "/Projection": {} }), /tente de novo/);
    assert.deepEqual(outputs.get("outputs"), { "/StageView": {} }, "what is there is what the operator sees next");
    assert.deepEqual(onDisk(file).outputs, { "/StageView": {} });
    outputs.set("outputs", { "/StageView": {}, "/Projection": {} });
    assert.deepEqual(onDisk(file).outputs, { "/StageView": {}, "/Projection": {} });
    zoom.set("zoom", 1.25);
    assert.equal(onDisk(file).zoom, 1.25, "the copy said the same as the file");
    fresh.set("lastVersion", "0.2.39");
    assert.equal(onDisk(file).lastVersion, "0.2.39", "the file had nothing under it");
    // The same for what the program keeps by itself (the GERAR's renewed
    // session, EXT-002), but for the error.
    held = true;
    const kept = createSettings(file, () => {}, slow);
    const lost = createSettings(file, () => {}, slow);
    held = false;
    kept.keep("zoom", 1.5);
    assert.equal(onDisk(file).zoom, 1.5, "the copy said the same as the file");
    lost.keep("zoom", 1.1);
    assert.equal(lost.get("zoom"), 1.5, "what the file holds wins over a change made over something else");
});

test("the bell says what happened to the settings, once there is something to say", () => {
    assert.equal(recoveredNote(null), null);
    assert.match(recoveredNote("bak").title, /recuperados/);
    assert.match(recoveredNote("empty").body, /não havia cópia/);
    assert.equal(recoveredNote("empty").kind, "warn");
});
