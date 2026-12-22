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
    const start = live.get().rev;

    const shown = live.call("content.show", { title: "Hino", slides: ["a", "b"] });
    assert.equal(shown.rev, start + 1);
    assert.equal(shown.serverNow, 5000);
    clock = 6000;
    live.call("content.goTo", { index: 1 });
    const same = live.call("content.goTo", { index: 1 });
    assert.equal(same.rev, start + 2, "no change returns the current document");
    assert.equal(seen.length, 2);
    assert.equal(seen[1].content.index, 1);
    assert.equal(live.get().serverNow, 6000);

    off();
    live.call("clear");
    assert.equal(seen.length, 2, "unsubscribed");
    assert.throws(() => live.call("content.next"), (e) => e.status === 409);
    assert.throws(() => live.call("nope"), /Operação desconhecida/);
    assert.equal(live.get().rev, start + 3, "a refused op changes nothing");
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

// A song as the console sends it: one message (shared/live-batch.mjs).
const sendOf = (name) => ({ ops: [
    { op: "audio.show", args: { kind: "audio", url: `keryx-media://${name}.mp3`, title: name } },
    { op: "background.set", args: { kind: "color", value: name === "A" ? "#aaaaaa" : "#bbbbbb" } },
    { op: "content.show", args: { title: name, slides: ["um", "dois"] } },
    { op: "session.item", args: { itemId: `item-${name}` }, optional: true },
] });

test("a send is one change: an Esc or a Tela preta after it wins (DEZ-408)", async () => {
    const live = createLive({ file: tempFile(), rules: await loadLiveRules(), log: () => {} });
    const seen = [];
    live.onChange((s) => seen.push(s));
    live.call("batch", sendOf("A"));
    assert.equal(seen.length, 1, "one broadcast");
    assert.equal(seen[0].session.itemId, "item-A");
    const off = live.call("clear");
    assert.deepEqual([off.content, off.audio], [null, null]);
    live.call("batch", sendOf("A"));
    assert.equal(live.call("screen.set", { mode: "black" }).screen, "black");
    assert.equal(live.get().content.title, "A");
});

test("a refused send changes nothing and tells no one (DEZ-409)", async () => {
    const live = createLive({ file: tempFile(), rules: await loadLiveRules(), log: () => {} });
    live.call("batch", sendOf("A"));
    const before = live.get();
    let told = 0;
    live.onChange(() => { told += 1; });
    const bad = sendOf("B");
    bad.ops[2].args.slides = ["x".repeat(20_001)];
    assert.throws(() => live.call("batch", bad));
    live.call("screens.lock", { locked: true });
    told = 0;
    assert.throws(() => live.call("batch", sendOf("B")), (e) => e.status === 423);
    live.call("screens.lock", { locked: false });
    const after = live.get();
    for (const k of ["content", "audio", "background", "session"]) assert.deepEqual(after[k], before[k], k);
    assert.equal(told, 1, "only the unlock");
});

test("two sends never mix: the last one is on air whole (DEZ-410)", async () => {
    const live = createLive({ file: tempFile(), rules: await loadLiveRules(), log: () => {} });
    for (const [first, last] of [["A", "B"], ["B", "A"]]) {
        live.call("batch", sendOf(first));
        live.call("batch", sendOf(last));
        const s = live.get();
        assert.deepEqual([s.content.title, s.audio.title, s.background.value, s.session.itemId], [last, last, last === "A" ? "#aaaaaa" : "#bbbbbb", `item-${last}`]);
    }
});

test("saved to disk and restored black after a restart", async () => {
    const rules = await loadLiveRules();
    const file = tempFile();
    const live = createLive({ file, rules, log: () => {}, saveDelayMs: 10 });
    live.call("content.show", { title: "Hino", slides: ["a", "b", "c"], index: 2 });
    live.call("alert.show", { message: "Aviso" });
    await new Promise((r) => setTimeout(r, 50));
    assert.ok(fs.existsSync(file), "debounced save happened");
    const last = live.call("content.prev");
    live.flush();

    const again = createLive({ file, rules, log: () => {} });
    const s = again.get();
    assert.equal(s.screen, "black");
    assert.equal(s.content.index, 1);
    assert.equal(s.alert, null, "last service's Aviso rápido stays in it (DEZ-389)");
    assert.equal(createLive({ file, rules, log: () => {}, afterCrash: true }).get().alert.message, "Aviso", "after a crash it is still on");
    assert.ok(s.rev > last.rev, "a new run is past every rev the last one sent");
    assert.equal(fs.existsSync(`${file}.tmp`), false);
});

test("a corrupt or missing file starts empty; a huge document is refused", async () => {
    const rules = await loadLiveRules();
    const file = tempFile();
    fs.writeFileSync(file, "{ not json");
    const logs = [];
    const live = createLive({ file, rules, log: (m) => logs.push(m) });
    assert.equal(live.get().screen, "show");
    assert.match(logs[0], /ilegível/);
    assert.equal(createLive({ file: tempFile(), rules, log: () => logs.push("x") }).get().content, null);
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

// A TV or a phone keeps its page through a restart of KERYX and compares the
// new run's documents with the old run's number (DEZ-247).
test("a screen that stayed on follows KERYX after a restart, a crash and a lost file", async () => {
    const rules = await loadLiveRules();
    const { createLiveClient } = await import("../src/api/liveClient.js");
    let clock = 1_000_000;
    const now = () => clock;
    const open = (file) => createLive({ file, rules, now, saveDelayMs: 1e6, log: () => {} });
    // The page of a screen on the network: network.js reads again on reconnect.
    const screenOn = () => {
        let listener;
        let main;
        const client = createLiveClient({ get: async () => ({ data: main.get() }), call: async () => ({}), onChange: (l) => { listener = l; } });
        return { client, async connect(live) { main = live; live.onChange((s) => listener?.(s)); await client.load(); } };
    };
    for (const [name, onDisk] of [["reopened", "last"], ["a crash before the save", "first"], ["an unreadable file", "bad"]]) {
        const file = tempFile();
        const live = open(file);
        const tv = screenOn();
        live.call("content.show", { title: "Hino A", slides: ["a", "b", "c", "d"] });
        live.flush();
        const older = fs.readFileSync(file);
        await tv.connect(live);
        for (const title of ["B", "C", "D"]) live.call("content.show", { title: `Hino ${title}`, slides: ["a", "b"] });
        live.flush();
        assert.equal(tv.client.current().content.title, "Hino D");
        if (onDisk === "first") fs.writeFileSync(file, older);
        if (onDisk === "bad") fs.writeFileSync(file, "");

        clock += 5000;
        const again = open(file);
        assert.notEqual(again.get().run, live.get().run, "each run says which it is");
        await tv.connect(again);
        const doc = again.get();
        delete doc.serverNow;
        assert.deepEqual(tv.client.current(), doc, `${name}: the screen shows the new run at once`);
        again.call("content.show", { title: "Hino E", slides: ["a"] });
        assert.equal(tv.client.current().content.title, "Hino E", `${name}: and the next change`);

        // The church's PC with a dead clock battery: the time went back too.
        clock = 1000;
        const back = open(tempFile());
        await tv.connect(back);
        back.call("content.show", { title: "Hino F", slides: ["a"] });
        assert.equal(tv.client.current().content.title, "Hino F", `${name}: whatever this PC's clock says`);
        clock = 2_000_000;
        for (const l of [again, back]) l.flush(); // no save left waiting
    }
});

test("the run is never written to the file; a save that failed goes with the next one", async () => {
    const rules = await loadLiveRules();
    const file = tempFile();
    const live = createLive({ file, rules, saveDelayMs: 1e6, log: () => {} });
    live.call("content.show", { title: "Hino", slides: ["a"] });
    fs.mkdirSync(`${file}.tmp`); // the write fails (a folder in the way)
    live.flush();
    assert.equal(fs.existsSync(file), false);
    fs.rmdirSync(`${file}.tmp`);
    live.flush();
    const saved = JSON.parse(fs.readFileSync(file, "utf8"));
    assert.equal(saved.content.title, "Hino", "kept until a save works");
    assert.equal("run" in saved, false);
});

test("one listener that fails never keeps the others, nor whoever changed it, from the new state (DEZ-447)", async () => {
    const rules = await loadLiveRules();
    const logs = [];
    const live = createLive({ file: tempFile(), rules, log: (m) => logs.push(m) });
    const seen = [];
    live.onChange(() => { throw new Error("a window that died"); });
    live.onChange((s) => seen.push(s.rev));
    assert.equal(live.call("content.show", { title: "Hino", slides: ["a"] }).content.title, "Hino");
    assert.deepEqual(seen, [live.get().rev]);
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
