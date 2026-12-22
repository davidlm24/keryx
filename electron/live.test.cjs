const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createLive, loadLiveRules, airOnly, snapshotFor } = require("./live.cjs");

const tempFile = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), "keryx-live-")), "live.json");

test("changes are broadcast with serverNow; no-op changes are not", async () => {
    const rules = await loadLiveRules();
    let clock = 5000;
    const live = createLive({ file: tempFile(), rules, now: () => clock, log: () => {} });
    const seen = [];
    const off = live.onChange((s) => seen.push(s));

    const shown = live.call("content.show", { title: "Hino", slides: ["a", "b"] });
    assert.equal(shown.rev, 1);
    assert.equal(shown.serverNow, 5000);
    clock = 6000;
    live.call("content.goTo", { index: 1 });
    const same = live.call("content.goTo", { index: 1 });
    assert.equal(same.rev, 2, "no change returns the current document");
    assert.equal(seen.length, 2);
    assert.equal(seen[1].content.index, 1);
    assert.equal(live.get().serverNow, 6000);

    off();
    live.call("clear");
    assert.equal(seen.length, 2, "unsubscribed");
    assert.throws(() => live.call("content.next"), (e) => e.status === 409);
    assert.throws(() => live.call("nope"), /Operação desconhecida/);
    assert.equal(live.get().rev, 3, "a refused op changes nothing");
});

// PERF-004: what was on air before (Voltar ao anterior) is most of the
// document, and only the console's pages read it.
test("the history goes only to the windows that read it", async () => {
    const rules = await loadLiveRules();
    const live = createLive({ file: tempFile(), rules, log: () => {} });
    for (const title of ["Um", "Dois", "Três"]) live.call("content.show", { title, slides: ["a"] });
    const snap = live.get();
    assert.equal(snap.history.length, 2);
    assert.deepEqual({ ...airOnly(snap), history: snap.history }, snap, "everything else is there");
    assert.equal(snap.history.length, 2, "and the snapshot itself keeps it");
    const O = "http://127.0.0.1:7700";
    for (const page of ["/Projection", "/LyricProjection/", "/VideoProjection", "/CommunicationProjection", "/StageView", "/PastorView", "/StreamView", "/Som", "/Render?job=1"]) assert.equal("history" in snapshotFor(O + page, snap), false, page);
    // Any page not known to only draw gets it whole.
    for (const page of ["/Console", "/Console?config=telas", "/Janela?page=panel&module=roteiro", "/Editor", "/", "/Nova"]) assert.equal(snapshotFor(O + page, snap), snap, page);
    assert.equal(snapshotFor("", snap), snap);
});

test("saved to disk and restored black after a restart", async () => {
    const rules = await loadLiveRules();
    const file = tempFile();
    const live = createLive({ file, rules, log: () => {}, saveDelayMs: 10 });
    live.call("content.show", { title: "Hino", slides: ["a", "b", "c"], index: 2 });
    live.call("alert.show", { message: "Aviso" });
    await new Promise((r) => setTimeout(r, 50));
    assert.ok(fs.existsSync(file), "debounced save happened");
    live.call("content.prev");
    live.flush();

    const again = createLive({ file, rules, log: () => {} });
    const s = again.get();
    assert.equal(s.screen, "black");
    assert.equal(s.content.index, 1);
    assert.equal(s.alert.message, "Aviso");
    assert.equal(s.rev, 3);
    assert.equal(fs.existsSync(`${file}.tmp`), false);
});

test("a corrupt or missing file starts empty; a huge document is refused", async () => {
    const rules = await loadLiveRules();
    const file = tempFile();
    fs.writeFileSync(file, "{ not json");
    const logs = [];
    const live = createLive({ file, rules, log: (m) => logs.push(m) });
    assert.equal(live.get().rev, 0);
    assert.equal(live.get().screen, "show");
    assert.match(logs[0], /ilegível/);
    assert.equal(createLive({ file: tempFile(), rules, log: () => logs.push("x") }).get().rev, 0);
    assert.equal(logs.length, 1, "a missing file is not an error");

    const big = Array.from({ length: 1000 }, () => "x".repeat(10000));
    assert.throws(() => live.call("content.show", { slides: big }), (e) => e.status === 413);
    assert.equal(live.get().content, null);
});

test("a crash a moment ago comes back lit; a normal restart comes back black", async () => {
    const rules = await loadLiveRules();
    const file = tempFile();
    const live = createLive({ file, rules, now: () => 1000, saveDelayMs: 0, log: () => {} });
    live.call("content.show", { title: "Hino", slides: ["a", "b"] });
    live.flush();
    assert.equal(createLive({ file, rules, now: () => 2000, log: () => {}, afterCrash: true }).get().screen, "show");
    assert.equal(createLive({ file, rules, now: () => 2000, log: () => {} }).get().screen, "black");
});

test("one listener that fails never keeps the others, nor whoever changed it, from the new state (DEZ-447)", async () => {
    const rules = await loadLiveRules();
    const logs = [];
    const live = createLive({ file: tempFile(), rules, log: (m) => logs.push(m) });
    const seen = [];
    live.onChange(() => { throw new Error("a window that died"); });
    live.onChange((s) => seen.push(s.rev));
    assert.equal(live.call("content.show", { title: "Hino", slides: ["a"] }).content.title, "Hino");
    assert.deepEqual(seen, [1]);
    assert.match(logs[0], /a window that died/);
    live.flush();
});

// DEZ-255: a rename Windows refused lost what was on air until the next change.
test("a save the disk refused is tried again by itself, said once, and never throws", async () => {
    const rules = await loadLiveRules();
    const dir = path.join(path.dirname(tempFile()), "not-yet");
    const file = path.join(dir, "live.json");
    const logs = [];
    const live = createLive({ file, rules, log: (m) => logs.push(m), saveDelayMs: 5, retryMs: [20] });
    live.call("content.show", { title: "Hino", slides: ["a", "b"], index: 1 });
    await new Promise((r) => setTimeout(r, 70));
    live.flush();
    assert.equal(fs.existsSync(file), false);
    assert.equal(logs.length, 1, "not one line per try");
    fs.mkdirSync(dir);
    live.call("content.prev");
    await new Promise((r) => setTimeout(r, 60));
    assert.equal(JSON.parse(fs.readFileSync(file, "utf8")).content.index, 0);
});

test("a refused save reaches the disk with nothing else changing", async () => {
    const rules = await loadLiveRules();
    const dir = path.join(path.dirname(tempFile()), "not-yet");
    const file = path.join(dir, "live.json");
    const live = createLive({ file, rules, log: () => {}, saveDelayMs: 5, retryMs: [20] });
    live.call("content.show", { title: "Hino", slides: ["a"] });
    await new Promise((r) => setTimeout(r, 30));
    fs.mkdirSync(dir);
    await new Promise((r) => setTimeout(r, 80));
    assert.equal(JSON.parse(fs.readFileSync(file, "utf8")).content.title, "Hino");
});
