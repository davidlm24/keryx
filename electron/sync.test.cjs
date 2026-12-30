// node --test electron/sync.test.cjs   (npm test)
// Two or three computers (temp stores, each with its media folder) and one
// fake Google Drive (syncStore/fakeDrive.cjs: immutable objects, names that
// are not unique, a listing that can lag) standing in for the church's
// account. The shared folder of before went in PR 4.
const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createStore, PROFILE_ID } = require("./db/store.cjs");
const { createSyncEngine, mediaRefs, coalesce, addRange, endLine, stateAfterRestore, STATE_KEY } = require("./sync.cjs");
const { keysFor, updateRemoved, joinDrive, secretOf, removedOf, PAIRING_FILE } = require("./syncPairing.cjs");
const { createFakeDrive, changesName } = require("./syncStore/index.cjs");
const schema = require("./db/schema.json");
const { SYNC_ENTITIES, ON_EACH_COMPUTER, LOCAL_USER_FIELDS, syncRow } = require("./db/syncScope.cjs");

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "keryx-sync-"));

// The account's key, already joined on every test computer unless a test
// says otherwise (the first pass writes its file into the store).
const CHURCH = { id: "igreja-de-teste-0001", key: crypto.randomBytes(32) };
const signed = keysFor(CHURCH.key, CHURCH.id);

// A computer on a fake Drive (`where`), or on whatever a function returns.
function computer(where, opts = {}) {
    const dir = opts.dir || tmp();
    const mediaDir = path.join(dir, "media");
    fs.mkdirSync(mediaDir, { recursive: true });
    const file = path.join(dir, "keryx.db");
    const store = createStore({ file, schema: opts.schema || schema, log: () => {} });
    const pick = typeof where === "function" ? where : () => where;
    let pairing = opts.pairing === undefined ? CHURCH : opts.pairing;
    const engine = createSyncEngine({
        store,
        mediaDir,
        getStore: pick,
        getPairing: () => pairing,
        log: () => {},
        // The outbox goes at every pass here; the wait for a burst has its own test.
        writeWaitMs: 0,
        // Not this PC's own disk: the disk has its own tests.
        freeSpace: async () => Infinity,
        ...opts.engine,
    });
    return { dir, file, mediaDir, store, engine, pair: (p) => { pairing = p; }, close: () => store.close() };
}

const songs = (pc) => pc.store.call("Song", "list", [])
    .map((r) => ({ id: r.id, title: r.title, lyrics: r.lyrics ?? null }))
    .sort((a, b) => (a.id < b.id ? -1 : 1));
const titles = (pc) => songs(pc).map((s) => s.title).sort();

const tick = () => new Promise((r) => setTimeout(r, 5));

async function rounds(pcs, n = 3) {
    for (let i = 0; i < n; i++) {
        // A different order each round.
        const order = [...pcs].sort(() => Math.random() - 0.5);
        for (const pc of order) {
            const status = await pc.engine.pass();
            assert.equal(status.state, "ok", status.error || "");
        }
    }
}

// A computer whose objects we write by hand: its lines signed with the
// church's key (`keys`), or with whatever a test passes.
function fakePc(drive, keys = signed) {
    const id = crypto.randomUUID();
    const entry = (title, extra = {}) => {
        const songId = extra.id || crypto.randomUUID();
        const at = extra.at || new Date().toISOString();
        return { seq: 1, entity: "Song", id: songId, op: "upsert", row: { id: songId, title, created_date: at }, at, pc: id };
    };
    const line = (e) => (keys ? keys.sign(JSON.stringify(e)) : JSON.stringify(e)) + "\n";
    // A whole changes object: its lines and its end.
    const body = (...entries) => entries.map(line).join("") + endLine(entries.length);
    const put = (seq, text) => drive.put(changesName(id, seq), text);
    return { id, entry, line, body, put };
}

const meta = (pc) => pc.store.getMeta(STATE_KEY);
const objectsOf = (drive, pc) => drive.all(`changes/${pc.store.pcId}/`);

test("changes made on three computers converge, whatever order the passes run in", async () => {
    const drive = createFakeDrive();
    const a = computer(drive);
    const b = computer(drive);
    const c = computer(drive);
    const one = a.store.call("Song", "create", [{ title: "Grande é o Senhor" }]);
    const two = b.store.call("Song", "create", [{ title: "Santo" }]);
    const three = c.store.call("Song", "create", [{ title: "Aleluia" }]);
    await rounds([c, a, b]);
    for (const pc of [a, b, c]) assert.equal(songs(pc).length, 3);

    // Edits everywhere, two of them on the same song at almost the same time.
    await tick();
    a.store.call("Song", "update", [two.id, { lyrics: "Santo, santo" }]);
    b.store.call("Song", "delete", [three.id]);
    c.store.call("Song", "update", [one.id, { title: "Grande é o Senhor (C)" }]);
    await tick();
    a.store.call("Song", "update", [one.id, { title: "Grande é o Senhor (A)" }]);
    c.store.call("User", "update", [PROFILE_ID, { church_name: "Igreja Gerar", console_density: "compact" }]);
    await rounds([b, c, a]);

    const expected = songs(a);
    assert.deepEqual(expected.map((s) => s.title).sort(), ["Grande é o Senhor (A)", "Santo"], "the later edit wins, the delete travels");
    assert.equal(expected.find((s) => s.id === two.id).lyrics, "Santo, santo");
    for (const pc of [b, c]) assert.deepEqual(songs(pc), expected);
    for (const pc of [a, b]) {
        const profile = pc.store.call("User", "get", [PROFILE_ID]);
        assert.equal(profile.church_name, "Igreja Gerar");
        assert.notEqual(profile.console_density, "compact", "this computer's own fields stay");
    }
    // Everything written is forgotten from the outboxes; each wrote its own
    // objects, one a pass with changes, each ending in its end line.
    for (const pc of [a, b, c]) {
        assert.equal(pc.store.outbox().length, 0);
        const mine = objectsOf(drive, pc);
        assert.deepEqual(mine.map((o) => o.name), [changesName(pc.store.pcId, 1), changesName(pc.store.pcId, 2)]);
        for (const o of mine) assert.match(drive.bytesOf(o.id).toString(), /\{"keryx":"end","lines":\d+\}\n$/);
    }
    for (const pc of [a, b, c]) pc.close();
});

test("the background library's categories and each background's own travel", async () => {
    const drive = createFakeDrive();
    const a = computer(drive);
    const b = computer(drive);
    a.store.call("User", "update", [PROFILE_ID, { background_categories: ["Páscoa", "Natureza", "Outros"] }]);
    a.store.call("BackgroundPref", "create", [{ source: "bundled:1557672172-298e090bd0f1", category: "Páscoa", hidden: true }]);
    await rounds([a, b]);
    assert.deepEqual(b.store.call("User", "get", [PROFILE_ID]).background_categories, ["Páscoa", "Natureza", "Outros"]);
    const pref = b.store.call("BackgroundPref", "list", []).find((p) => p.source === "bundled:1557672172-298e090bd0f1");
    assert.equal(pref?.category, "Páscoa");
    assert.equal(pref?.hidden, true);

    // A rename on the other computer: the list and the pref, back to the first.
    await tick();
    b.store.call("User", "update", [PROFILE_ID, { background_categories: ["Semana Santa", "Natureza", "Outros"] }]);
    b.store.call("BackgroundPref", "update", [pref.id, { category: "Semana Santa" }]);
    await rounds([b, a]);
    assert.deepEqual(a.store.call("User", "get", [PROFILE_ID]).background_categories, ["Semana Santa", "Natureza", "Outros"]);
    assert.equal(a.store.call("BackgroundPref", "get", [pref.id]).category, "Semana Santa");
    for (const pc of [a, b]) pc.close();
});

test("an object without its end is read as far as it goes; the whole one under the same name finishes it; every copy is read once", async () => {
    const drive = createFakeDrive();
    const b = computer(drive);
    const fake = fakePc(drive);
    const x = fake.entry("X");
    const y = fake.line(fake.entry("Y"));
    const half = fake.put(1, fake.line(x) + y.slice(0, 25));

    let status = await b.engine.pass();
    assert.equal(status.state, "ok");
    assert.deepEqual(titles(b), ["X"]);
    assert.equal(meta(b).part[half.id].at, Buffer.byteLength(fake.line(x)), "it stops before the half line");

    // The whole object arrives: another object of the same name.
    fake.put(1, fake.line(x) + y + endLine(2));
    await b.engine.pass();
    assert.deepEqual(titles(b), ["X", "Y"]);
    status = await b.engine.pass();
    assert.deepEqual(status.received, { applied: 0, skipped: 0, failed: 0 }, "an object read to its end is not read again");

    // Two more of number 2: a copy made twice with an old entry and a new one,
    // and another that is not a copy at all.
    fake.put(2, fake.body(x, fake.entry("Z")));
    fake.put(2, fake.body(fake.entry("W")));
    status = await b.engine.pass();
    assert.deepEqual(titles(b), ["W", "X", "Y", "Z"]);
    assert.ok(status.received.skipped >= 1, "the repeated entry changes nothing");
    assert.equal(status.computers.find((c) => c.pc === fake.id).files, 4);
    status = await b.engine.pass();
    assert.deepEqual(status.received, { applied: 0, skipped: 0, failed: 0 }, "each copy read once");
    b.close();
});

test("an unreadable line is skipped once the object shows it went on; entries naming another computer are ignored", async () => {
    const drive = createFakeDrive();
    const b = computer(drive);
    const fake = fakePc(drive);
    const forged = { ...fake.entry("Forjada"), pc: crypto.randomUUID() };
    fake.put(2, fake.line(fake.entry("A")) + "{garbage\n" + fake.line(forged) + fake.line(fake.entry("B")) + endLine(4));
    const status = await b.engine.pass();
    assert.deepEqual(titles(b), ["A", "B"]);
    assert.equal(status.bad, 1);

    // As the last complete line of an object still without its end, it
    // waits one pass to see the object is not still arriving.
    fake.put(3, fake.line(fake.entry("C")) + "{still\n");
    assert.equal((await b.engine.pass()).bad, 0);
    assert.equal((await b.engine.pass()).bad, 1);
    assert.deepEqual(titles(b), ["A", "B", "C"]);
    b.close();
});

test("objects that arrive late, out of order or after the listing lagged; a computer's objects all gone", async () => {
    const drive = createFakeDrive();
    const b = computer(drive);
    const fake = fakePc(drive);
    fake.put(3, fake.body(fake.entry("Três")));
    await b.engine.pass();
    fake.put(1, fake.body(fake.entry("Um")));
    await b.engine.pass();
    assert.deepEqual(titles(b), ["Três", "Um"]);

    // Made, but not listed yet.
    drive.hide(changesName(fake.id, 2));
    fake.put(2, fake.body(fake.entry("Dois")));
    await b.engine.pass();
    assert.deepEqual(titles(b), ["Três", "Um"]);
    drive.reveal();
    await b.engine.pass();
    assert.deepEqual(titles(b), ["Dois", "Três", "Um"]);
    assert.deepEqual(meta(b).seen[fake.id].done, [[1, 3]], "what was read, as one range");

    drive.drop(`changes/${fake.id}/`);
    const status = await b.engine.pass();
    assert.equal(status.state, "ok");
    assert.equal(songs(b).length, 3, "nothing is undone by the objects going away");
    b.close();
});

test("what was read survives a restart: nothing is read twice", async () => {
    const drive = createFakeDrive();
    const a = computer(drive);
    const b = computer(drive);
    a.store.call("Song", "create", [{ title: "Um" }]);
    a.store.call("Song", "create", [{ title: "Dois" }]);
    await a.engine.pass();
    assert.equal((await b.engine.pass()).received.applied, 2);
    b.close();

    const again = computer(drive, { dir: b.dir });
    assert.equal(again.store.pcId, b.store.pcId);
    let status = await again.engine.pass();
    assert.deepEqual(status.received, { applied: 0, skipped: 0, failed: 0 });
    a.store.call("Song", "create", [{ title: "Três" }]);
    await a.engine.pass();
    status = await again.engine.pass();
    assert.deepEqual(status.received, { applied: 1, skipped: 0, failed: 0 });
    assert.equal(songs(again).length, 3);
    a.close();
    again.close();
});

const inDrive = (drive, name) => drive.all(`media/${name}`).filter((o) => o.name === `media/${name}`);

test("media files travel with their rows, arrive late, and are never overwritten", async () => {
    const drive = createFakeDrive();
    const a = computer(drive);
    const b = computer(drive);
    fs.writeFileSync(path.join(a.mediaDir, "foto.jpg"), "picture");
    fs.writeFileSync(path.join(a.mediaDir, "clipe.mp4"), Buffer.alloc(5000, 3));
    a.store.call("Media", "create", [{ title: "Foto", type: "image", file_url: "keryx-media://foto.jpg" }]);
    a.store.call("Song", "create", [{ title: "Com fundo", background: { kind: "video", value: "keryx-media://clipe.mp4" }, background_image: "keryx-media://bundled/backgrounds/x.webp" }]);
    await a.engine.pass();
    assert.equal(drive.text("media/foto.jpg"), "picture");
    assert.equal(drive.all("media/bundled").length, 0, "the app's own files never travel");

    // The video has not reached the store whole yet: only a short object of
    // its name is listed (not the size its row says).
    const fullBytes = drive.bytesOf(inDrive(drive, "clipe.mp4")[0].id);
    drive.drop("media/clipe.mp4");
    drive.put("media/clipe.mp4", Buffer.alloc(100, 3));
    let status = await b.engine.pass();
    assert.equal(fs.readFileSync(path.join(b.mediaDir, "foto.jpg"), "utf8"), "picture");
    assert.equal(b.store.call("Media", "list", [])[0].file_url, "keryx-media://foto.jpg", "the database keeps keryx-media:// urls");
    assert.equal(songs(b).length, 1, "the row does not wait for its file");
    assert.ok(!fs.existsSync(path.join(b.mediaDir, "clipe.mp4")), "a file not the size its row says is not taken");
    assert.equal(status.missingMedia, 1);

    drive.put("media/clipe.mp4", fullBytes);
    status = await b.engine.pass();
    assert.equal(status.missingMedia, 0, "of two objects of the name, the one that is whole");
    assert.equal(fs.statSync(path.join(b.mediaDir, "clipe.mp4")).size, 5000);
    assert.ok(!fs.readdirSync(b.mediaDir).some((n) => n.endsWith(".partial")));

    // Never overwritten, on either side.
    fs.writeFileSync(path.join(a.mediaDir, "foto.jpg"), "changed here");
    a.store.call("Media", "create", [{ title: "Foto de novo", type: "image", file_url: "keryx-media://foto.jpg" }]);
    await a.engine.pass();
    await b.engine.pass();
    assert.equal(inDrive(drive, "foto.jpg").length, 1);
    assert.equal(drive.text("media/foto.jpg"), "picture");
    assert.equal(fs.readFileSync(path.join(b.mediaDir, "foto.jpg"), "utf8"), "picture");
    a.close();
    b.close();
});

test("media still missing is retried after a restart", async () => {
    const drive = createFakeDrive();
    const a = computer(drive);
    let b = computer(drive);
    fs.writeFileSync(path.join(a.mediaDir, "tarde.png"), "late");
    a.store.call("Media", "create", [{ title: "Tarde", type: "image", file_url: "keryx-media://tarde.png" }]);
    await a.engine.pass();
    drive.hide("media/tarde.png");
    assert.equal((await b.engine.pass()).missingMedia, 1);
    b.close();
    drive.reveal();
    b = computer(drive, { dir: b.dir });
    assert.equal((await b.engine.pass()).missingMedia, 0);
    assert.equal(fs.readFileSync(path.join(b.mediaDir, "tarde.png"), "utf8"), "late");
    a.close();
    b.close();
});

test("the windows hear which files have not come down; a row deleted is not waited for", async () => {
    const drive = createFakeDrive();
    const a = computer(drive);
    const b = computer(drive);
    fs.writeFileSync(path.join(a.mediaDir, "longe.mp4"), "far");
    const row = a.store.call("Media", "create", [{ title: "Longe", type: "video", file_url: "keryx-media://longe.mp4" }]);
    await a.engine.pass();
    drive.drop("media/longe.mp4");
    assert.equal((await b.engine.pass()).missingMedia, 1);
    assert.deepEqual(b.engine.missing(), ["longe.mp4"]);

    await tick();
    a.store.call("Media", "delete", [row.id]);
    await a.engine.pass();
    assert.equal((await b.engine.pass()).missingMedia, 0, "no row names it any more");
    assert.deepEqual(b.engine.missing(), []);
    a.close();
    b.close();

    let on = drive;
    const c = computer(() => on);
    c.store.setMeta(STATE_KEY, { store: drive.key, seen: {}, part: {}, out: null, missing: [{ name: "x.jpg", size: 1 }] });
    c.close();
    const again = computer(() => on, { dir: c.dir });
    on = null;
    assert.deepEqual(again.engine.missing(), [], "with sync off a file is simply not found");
    on = drive;
    assert.deepEqual(again.engine.missing(), ["x.jpg"], "known from the last run, before the first pass");
    again.close();
});

// The cleanup of media/ runs at every pass and collects at once in these
// tests (no grace), unless a test says otherwise.
const GC_NOW = { engine: { gcGraceMs: 0, gcEveryMs: 0 } };
const shared = (drive, name) => inDrive(drive, name).length > 0;
const manifestOf = (drive, pc) => JSON.parse(drive.text(`state/${pc.store.pcId}.json`));

test("a file deleted everywhere leaves media/ once every computer has read past the delete; the media folders keep it", async () => {
    const drive = createFakeDrive();
    const a = computer(drive, GC_NOW);
    const b = computer(drive, GC_NOW);
    const c = computer(drive, GC_NOW);
    fs.writeFileSync(path.join(a.mediaDir, "velho.mp4"), "video");
    fs.writeFileSync(path.join(a.mediaDir, "fica.jpg"), "picture");
    const old = a.store.call("Media", "create", [{ title: "Velho", type: "video", file_url: "keryx-media://velho.mp4" }]);
    a.store.call("Media", "create", [{ title: "Fica", type: "image", file_url: "keryx-media://fica.jpg" }]);
    await rounds([a, b, c]);
    for (const pc of [b, c]) assert.ok(fs.existsSync(path.join(pc.mediaDir, "velho.mp4")));
    const said = manifestOf(drive, b);
    assert.equal(said.pc, b.store.pcId);
    assert.equal(said.v, 2);
    assert.deepEqual(said.refs, ["fica.jpg", "velho.mp4"], "each computer says the media its rows use");
    assert.deepEqual(said.read.seen[a.store.pcId].done, [[1, 1]], "and what it read");

    await tick();
    a.store.call("Media", "delete", [old.id]);
    await a.engine.pass();
    assert.ok(shared(drive, "velho.mp4"), "B and C still use it");
    await b.engine.pass();
    await a.engine.pass();
    assert.ok(shared(drive, "velho.mp4"), "C has not read the delete");
    const status = await c.engine.pass();
    assert.equal(status.collectedMedia, 1);
    assert.ok(!shared(drive, "velho.mp4"), "nobody uses it, everybody read past the delete");
    assert.ok(shared(drive, "fica.jpg"), "a file in use stays");
    for (const pc of [a, b, c]) assert.equal(fs.readFileSync(path.join(pc.mediaDir, "velho.mp4"), "utf8"), "video", "the media folder is never touched");
    assert.deepEqual(manifestOf(drive, c).collected.map((x) => x.name), ["velho.mp4"]);
    await rounds([a, b, c]);
    for (const pc of [a, b, c]) assert.equal(pc.engine.missing().length, 0);

    // A row that uses it again (here, the file still on B) brings it back.
    await tick();
    b.store.call("Song", "create", [{ title: "Com o vídeo", background: { kind: "video", value: "keryx-media://velho.mp4" } }]);
    await rounds([b, a, c]);
    assert.ok(shared(drive, "velho.mp4"));
    for (const pc of [a, b, c]) pc.close();
});

test("a computer that has not said what it read, or not read past the delete, or that uses the file, holds it", async () => {
    const drive = createFakeDrive();
    const a = computer(drive, GC_NOW);
    const b = computer(drive, GC_NOW);
    fs.writeFileSync(path.join(a.mediaDir, "x.jpg"), "x");
    const row = a.store.call("Media", "create", [{ title: "X", type: "image", file_url: "keryx-media://x.jpg" }]);
    await rounds([a, b]);
    // A computer with changes and no state object (one not yet run).
    const fake = fakePc(drive);
    fake.put(1, fake.body(fake.entry("Do outro")));
    await tick();
    a.store.call("Media", "delete", [row.id]);
    await rounds([a, b]);
    assert.ok(shared(drive, "x.jpg"), "no state object: it holds every file");

    const say = (body, keys = signed) => {
        drive.drop(`state/${fake.id}.json`);
        drive.put(`state/${fake.id}.json`, keys.sign(JSON.stringify({ v: 2, pc: fake.id, at: new Date().toISOString(), collected: [], ...body })));
    };
    say({ read: { seen: {}, part: {} }, refs: [] });
    await rounds([a, b]);
    assert.ok(shared(drive, "x.jpg"), "it has not read past the delete");

    // Everything the others wrote, read.
    const everything = { seen: {}, part: {} };
    for (const pc of [a, b]) {
        let done = [];
        for (const o of objectsOf(drive, pc)) done = addRange(done, Number(/(\d+)\.jsonl$/.exec(o.name)[1]));
        everything.seen[pc.store.pcId] = { done, dup: {} };
    }
    say({ read: everything, refs: ["x.jpg"] });
    await rounds([a, b]);
    assert.ok(shared(drive, "x.jpg"), "it still uses the file");
    // A state object without the church's signature says nothing: the
    // computer still holds the file, as with none.
    say({ read: everything, refs: [] }, keysFor(crypto.randomBytes(32), CHURCH.id));
    await a.engine.pass();
    assert.ok(shared(drive, "x.jpg"), "an unsigned state object does not count");
    // An older KERYX's (byte cursors by file name) holds every file too.
    say({ v: undefined, read: { [`${a.store.pcId}/changes-000001.jsonl`]: 99999 }, refs: [] });
    await a.engine.pass();
    assert.ok(shared(drive, "x.jpg"), "an older state object holds the file");
    // A computer that never had the code holds nothing back.
    const stranger = fakePc(drive, null);
    stranger.put(1, stranger.body(stranger.entry("Sem código")));
    say({ read: everything, refs: [] });
    await a.engine.pass();
    assert.ok(!shared(drive, "x.jpg"));
    assert.ok(fs.existsSync(path.join(b.mediaDir, "x.jpg")));
    a.close();
    b.close();
});

test("a file must stay unused for the grace period before it goes", async () => {
    const drive = createFakeDrive();
    let clock = Date.parse("2026-10-16T12:00:00.000Z");
    const now = () => new Date(clock);
    const a = computer(drive, { engine: { now } });
    const b = computer(drive, { engine: { now } });
    fs.writeFileSync(path.join(a.mediaDir, "z.png"), "z");
    const row = a.store.call("Media", "create", [{ title: "Z", type: "image", file_url: "keryx-media://z.png" }]);
    await rounds([a, b]);
    clock += 60 * 60 * 1000;
    a.store.call("Media", "delete", [row.id]);
    await a.engine.pass();
    await b.engine.pass();
    // The cleanup looks every 10 minutes.
    clock += 15 * 60 * 1000;
    await a.engine.pass();
    assert.ok(shared(drive, "z.png"));
    assert.ok(meta(a).gc.candidates["z.png"], "marked as unused");

    clock += 3 * 24 * 60 * 60 * 1000;
    await rounds([a, b]);
    assert.ok(shared(drive, "z.png"), "3 days are not enough");
    clock += 5 * 24 * 60 * 60 * 1000;
    await a.engine.pass();
    assert.ok(!shared(drive, "z.png"), "after a week it goes");
    assert.deepEqual(meta(a).gc.marks, {}, "nothing left to remember");
    a.close();
    b.close();
});

test("a computer that still uses a file someone collected puts it back from its media folder", async () => {
    const drive = createFakeDrive();
    const a = computer(drive, GC_NOW);
    fs.writeFileSync(path.join(a.mediaDir, "volta.jpg"), "back");
    a.store.call("Media", "create", [{ title: "Volta", type: "image", file_url: "keryx-media://volta.jpg" }]);
    await a.engine.pass();
    drive.drop("media/volta.jpg");
    await a.engine.pass();
    assert.ok(!shared(drive, "volta.jpg"), "a file only missing from the store is not copied blindly (the listing may still be bringing it)");

    const fake = fakePc(drive);
    drive.put(`state/${fake.id}.json`, signed.sign(JSON.stringify({ v: 2, pc: fake.id, at: new Date().toISOString(), read: { seen: {}, part: {} }, refs: [], collected: [{ name: "volta.jpg", at: new Date().toISOString() }] })));
    await a.engine.pass();
    assert.equal(drive.text("media/volta.jpg"), "back");
    a.close();
});

test("no store, or a store that does not answer: no crash, a status, the outbox kept", async () => {
    const drive = createFakeDrive();
    let on = null;
    const a = computer(() => on);
    a.store.call("Song", "create", [{ title: "Guardada" }]);
    assert.equal((await a.engine.pass()).state, "off");
    on = drive;
    drive.offline = true;
    const status = await a.engine.pass();
    assert.equal(status.state, "offline");
    assert.match(status.error, /não respondeu/);
    assert.equal(a.store.outbox().length, 1, "kept for when it is back");

    drive.offline = false;
    assert.equal((await a.engine.pass()).sent, 1);
    assert.equal(a.store.outbox().length, 0);
    a.close();
});

test("a new object per batch; a number is never used twice, even with the computer's objects gone or its database from a backup", async () => {
    const drive = createFakeDrive();
    const a = computer(drive, { engine: { batch: 2 } });
    const b = computer(drive);
    for (let i = 0; i < 5; i++) a.store.call("Song", "create", [{ title: `Música ${i}` }]);
    assert.equal((await a.engine.pass()).sent, 5);
    const names = (pc) => objectsOf(drive, pc).map((o) => o.name);
    assert.deepEqual(names(a), [1, 2, 3].map((n) => changesName(a.store.pcId, n)));
    await b.engine.pass();
    assert.equal(songs(b).length, 5);

    drive.drop(`changes/${a.store.pcId}/`);
    a.store.call("Song", "create", [{ title: "Depois" }]);
    await a.engine.pass();
    assert.deepEqual(names(a), [changesName(a.store.pcId, 4)]);
    await b.engine.pass();
    assert.equal(songs(b).length, 6, "B having read 1 to 3 does not hide number 4");

    // This computer's database brought back from before: the store's numbers count.
    a.store.setMeta(STATE_KEY, null);
    a.store.call("Song", "create", [{ title: "Do backup" }]);
    await a.engine.pass();
    assert.deepEqual(names(a), [4, 5].map((n) => changesName(a.store.pcId, n)));
    await b.engine.pass();
    assert.equal(songs(b).length, 7);
    a.close();
    b.close();
});

test("a pass runs at a time; local changes ask for one; remote ones do not echo", async () => {
    const drive = createFakeDrive();
    const a = computer(drive);
    const b = computer(drive);
    a.store.call("Song", "create", [{ title: "Uma" }]);
    const [first, second] = [a.engine.pass(), a.engine.pass()];
    assert.equal(first, second);
    await first;

    // A pass's work can outlast any fixed wait (Windows, an antivirus), so
    // the test waits for the passes it expects to finish and counts the ones
    // that START (each asks for the store first, synchronously when the
    // debounce fires) to see that no other was asked.
    let started = 0;
    let passes = 0;
    const counted = createSyncEngine({
        store: b.store,
        mediaDir: b.mediaDir,
        getStore: () => { started += 1; return drive; },
        getPairing: () => CHURCH,
        log: () => {},
        writeWaitMs: 0,
        onStatus: () => { passes += 1; },
    });
    const finished = async (n) => {
        const until = Date.now() + 10000;
        while (passes < n && Date.now() < until) await tick();
        assert.equal(passes, n, `pass ${n} finished`);
    };
    counted.start({ intervalMs: 60000, debounce: 10 });
    await finished(1);
    assert.equal(started, 1, "the first pass after start");
    assert.equal(songs(b).length, 1);
    await new Promise((r) => setTimeout(r, 60));
    assert.equal(started, 1, "what the pass applied does not ask for another");
    b.store.call("Song", "create", [{ title: "Outra" }]);
    b.store.call("OutputPref", "create", [{ page: "/Projection" }]);
    await finished(2);
    assert.equal(started, 2, "both changes ask for one pass");
    assert.equal(b.store.outbox().length, 0);
    counted.stop();
    a.close();
    b.close();
});

// -- PCs verificados ------------------------------------------------------------

test("lines without the account's signature are counted for their computer, never applied", async () => {
    const drive = createFakeDrive();
    const a = computer(drive);
    await a.engine.pass(); // writes the code's file
    const stranger = fakePc(drive, null); // never had the code
    const forger = fakePc(drive, keysFor(crypto.randomBytes(32), CHURCH.id)); // the id, not the key
    const friend = fakePc(drive);
    stranger.put(1, stranger.body(stranger.entry("Sem código")));
    forger.put(1, forger.body(forger.entry("Forjada")));
    // A signed line altered afterwards: the signature covers every byte.
    const altered = friend.line(friend.entry("Original")).replace("Original", "Alterada");
    friend.put(1, altered + friend.line(friend.entry("Verdadeira")) + endLine(2));

    const status = await a.engine.pass();
    assert.deepEqual(titles(a), ["Verdadeira"]);
    assert.equal(status.rejected, 3);
    const seen = Object.fromEntries(status.computers.map((c) => [c.pc, c]));
    assert.equal(seen[stranger.id].verified, false);
    assert.equal(seen[stranger.id].rejected, 1);
    assert.equal(seen[forger.id].verified, false);
    assert.equal(seen[friend.id].verified, true, "its last line verified");
    assert.equal(seen[friend.id].rejected, 1);

    // Read once: the next pass does not count them again, and remembers who is who.
    const again = await a.engine.pass();
    assert.equal(again.rejected, 0);
    assert.equal(again.computers.find((c) => c.pc === stranger.id).verified, false);
    a.close();
});

// Google Drive direto, no code (the owner's item 4): the account's key.
const shareOf = (got) => ({ id: got.id, key: got.key, share: true });

test("Drive without a code: the first computer makes the account's key, a second and a third read it and join", async () => {
    const drive = createFakeDrive();
    const first = await joinDrive(drive, { pc: "a" });
    assert.equal(first.created, true);
    assert.equal(first.key.length, 32);
    const file = JSON.parse(drive.text(PAIRING_FILE));
    assert.equal(file.v, 2);
    assert.equal(file.id, first.id);
    assert.equal(Buffer.from(file.key, "base64url").toString("hex"), first.key.toString("hex"), "the key is in the hidden folder");
    assert.ok(secretOf(file).equals(first.key));

    const a = computer(drive, { pairing: shareOf(first) });
    a.store.call("Song", "create", [{ title: "Da primeira" }]);
    assert.equal((await a.engine.pass()).state, "ok");

    const second = await joinDrive(drive, { pc: "b" });
    assert.equal(second.created, false);
    assert.equal(second.id, first.id);
    assert.ok(second.key.equals(first.key), "no code typed: the same key");
    const b = computer(drive, { pairing: shareOf(second) });
    b.store.call("Song", "create", [{ title: "Da segunda" }]);
    const c = computer(drive, { pairing: shareOf(await joinDrive(drive, { pc: "c" })) });
    await rounds([a, b, c], 2);
    for (const pc of [a, b, c]) assert.deepEqual(titles(pc), ["Da primeira", "Da segunda"]);
    assert.equal(drive.all(PAIRING_FILE).length, 1);
    assert.ok(JSON.parse(drive.text(PAIRING_FILE)).key, "the passes keep the key in the file");

    // A file gone missing is written back with the key, so a new computer still joins.
    drive.drop(PAIRING_FILE);
    assert.equal((await b.engine.pass()).state, "ok");
    const again = await joinDrive(drive, { pc: "d" });
    assert.equal(again.created, false);
    assert.ok(again.key.equals(first.key));
    for (const pc of [a, b, c]) pc.close();
});

test("Drive: two first computers at once end on one key, the first made", async () => {
    const quick = createFakeDrive({ lag: 0 });
    const one = await joinDrive(quick, { pc: "a" });
    const two = await joinDrive(quick, { pc: "b" });
    assert.equal(one.created, true);
    assert.equal(two.created, false, "the listing shows the first one: the second takes it");
    assert.ok(two.key.equals(one.key));
    assert.equal(quick.all(PAIRING_FILE).length, 1);

    // Neither listing shows the other's yet: both think they made it.
    const later = createFakeDrive({ lag: 5 });
    const x = await joinDrive(later, { pc: "a" });
    const y = await joinDrive(later, { pc: "b" });
    assert.ok(x.created && y.created);
    assert.ok(!x.key.equals(y.key));
    later.lag = 0;
    for (let i = 0; i < 6; i++) await later.list("");
    const a = computer(later, { pairing: shareOf(x) });
    const b = computer(later, { pairing: shareOf(y) });
    a.store.call("Song", "create", [{ title: "De A" }]);
    b.store.call("Song", "create", [{ title: "De B" }]);
    assert.equal((await a.engine.pass()).state, "ok", "the first made is the key");
    const lost = await b.engine.pass();
    assert.equal(lost.state, "mismatch");
    assert.match(lost.error, /chave da sincronização mudou/);
    // What syncControl does on that state: join again, with nothing typed.
    const taken = await joinDrive(later, { pc: "b", mine: shareOf(y) });
    assert.equal(taken.created, false);
    assert.ok(taken.key.equals(x.key));
    b.pair(shareOf(taken));
    b.store.snapshot();
    await rounds([a, b], 2);
    for (const pc of [a, b]) assert.deepEqual(titles(pc), ["De A", "De B"]);
    a.close();
    b.close();
});

test("Drive: a damaged key file — healed with the same key by a computer that has it, replaced by a new one only when nobody does", async () => {
    const drive = createFakeDrive();
    const got = await joinDrive(drive, { pc: "a" });
    const a = computer(drive, { pairing: shareOf(got) });
    const b = computer(drive, { pairing: shareOf(got) });
    a.store.call("Song", "create", [{ title: "Antes" }]);
    await rounds([a, b], 2);

    // Garbage in the object: A writes it back with the key it has; B never notices.
    const obj = drive.all(PAIRING_FILE)[0];
    drive.rewrite(obj.id, '{"v":2,"id":"igr');
    assert.equal((await a.engine.pass()).state, "ok");
    assert.ok(secretOf(JSON.parse(drive.text(PAIRING_FILE))).equals(got.key), "the same key, back");
    assert.equal((await b.engine.pass()).state, "ok");

    // A key that does not make its check (bytes flipped): written back too.
    const bent = JSON.parse(drive.text(PAIRING_FILE));
    bent.key = Buffer.alloc(32, 7).toString("base64url");
    drive.rewrite(drive.all(PAIRING_FILE)[0].id, JSON.stringify(bent));
    assert.equal((await joinDrive(drive, { pc: "x", mine: shareOf(got) })).key.equals(got.key), true, "a computer with the key keeps it");
    assert.ok(secretOf(JSON.parse(drive.text(PAIRING_FILE))).equals(got.key));

    // Not readable right now: a new computer waits, nothing written.
    drive.failNext("read", 1, (name) => name === PAIRING_FILE);
    assert.deepEqual(await joinDrive(drive, { pc: "n" }), { error: "busy" });
    assert.ok(secretOf(JSON.parse(drive.text(PAIRING_FILE))).equals(got.key));
    // Read, but a member's engine does not rewrite on a failed read either.
    drive.failNext("read", 1, (name) => name === PAIRING_FILE);
    assert.equal((await a.engine.pass()).state, "offline");

    // Damaged with no computer around to heal it: a new one makes a new key,
    // and the others take it (syncControl joins again on "mismatch").
    drive.rewrite(drive.all(PAIRING_FILE)[0].id, "nada");
    const fresh = await joinDrive(drive, { pc: "n" });
    assert.equal(fresh.created, true);
    assert.ok(!fresh.key.equals(got.key));
    assert.equal((await a.engine.pass()).state, "mismatch");
    const back = await joinDrive(drive, { pc: "a", mine: shareOf(got) });
    assert.ok(back.key.equals(fresh.key), "a valid file wins over the key kept here");
    a.close();
    b.close();
});

test("Drive: Desconectar keeps the key in the file; the computer stops until it enters again", async () => {
    const drive = createFakeDrive();
    const got = await joinDrive(drive, { pc: "a" });
    const a = computer(drive, { pairing: shareOf(got) });
    const b = computer(drive, { pairing: shareOf(got) });
    await rounds([a, b], 1);
    const list = await updateRemoved(drive, shareOf(got), (cur, at) => [...cur, { pc: b.store.pcId, at: at.toISOString(), by: a.store.pcId }], { pc: a.store.pcId });
    assert.deepEqual(list.map((r) => r.pc), [b.store.pcId]);
    assert.ok(secretOf(JSON.parse(drive.text(PAIRING_FILE))).equals(got.key), "a new computer can still join");
    b.store.call("Song", "create", [{ title: "Desconectado" }]);
    const out = await b.engine.pass();
    assert.equal(out.state, "removed");
    assert.match(out.error, /desconectado.*Entre com a conta/);
    assert.equal(b.store.outbox().length, 1, "its change waits");
    // A computer's own pass keeps the list (and the key) as they are.
    await a.engine.pass();
    assert.equal(removedOf(JSON.parse(drive.text(PAIRING_FILE)), keysFor(got.key, got.id)).length, 1);
    // Entering again (syncControl's googleSignIn) takes it off the list.
    await updateRemoved(drive, shareOf(got), (cur) => cur.filter((r) => r.pc !== b.store.pcId), { pc: b.store.pcId });
    await rounds([b, a], 2);
    assert.ok(titles(a).includes("Desconectado"));
    a.close();
    b.close();
});

test("coalesce: one line per row and moment, the later write winning", () => {
    const at = "2026-10-16T10:00:00.000Z";
    const lines = coalesce([
        { seq: 1, entity: "Song", id: "s", op: "upsert", row: { id: "s", title: "a" }, at, pc: "old" },
        { seq: 2, entity: "Song", id: "t", op: "upsert", row: { id: "t" }, at, pc: "old" },
        { seq: 3, entity: "Song", id: "s", op: "upsert", row: { id: "s", title: "b" }, at, pc: "old" },
        { seq: 4, entity: "User", id: "local", op: "upsert", row: { id: "local", logo_url: "x" }, at, pc: "old" },
        { seq: 5, entity: "User", id: "local", op: "upsert", row: { id: "local", church_name: "y" }, at, pc: "old" },
        { seq: 6, entity: "Song", id: "t", op: "delete", row: null, at, pc: "old" },
    ], "me");
    assert.deepEqual(lines.map((l) => [l.seq, l.op, l.row?.title]), [[3, "upsert", "b"], [6, "delete", undefined], [5, "upsert", undefined]]);
    assert.deepEqual(lines[2].row, { id: "local", logo_url: "x", church_name: "y" });
    assert.ok(lines.every((l) => l.pc === "me"), "written as this computer's");
});

test("mediaRefs: uploaded files only", () => {
    assert.deepEqual(mediaRefs({ a: "keryx-media://a1.jpg", b: { value: "keryx-media://b-2.mp4" }, c: "keryx-media://bundled/backgrounds/x.webp", d: "http://x/keryx-media://y" }).sort(), ["a1.jpg", "b-2.mp4", "y"]);
    assert.deepEqual(mediaRefs(null), []);
});

test("ranges: numbers read, joined where they touch", () => {
    let r = [];
    for (const n of [3, 1, 2, 7, 5]) r = addRange(r, n);
    assert.deepEqual(r, [[1, 3], [5, 5], [7, 7]]);
    assert.deepEqual(addRange(r, 6), [[1, 3], [5, 7]]);
    assert.deepEqual(addRange(r, 2), r, "twice is once");
});

// -- The whole church (Rodada G7) -------------------------------------------
//
// "Uma igreja inteira": one row of every synced entity, with every field that
// can hold a file filled with one (`file(field, ext)` writes it into the
// first computer's media folder and notes the field). The drift test below
// holds the jsonc to this list: a new field that may hold a file is filled
// here, or said not to be one.

function churchInABox(mediaDir) {
    const used = new Set();
    const files = new Map(); // name -> bytes
    const file = (field, ext, tag = "") => {
        used.add(field);
        const name = `${field.replace(/[^A-Za-z0-9]+/g, "-").replace(/-+$/, "").toLowerCase()}${tag ? `-${tag}` : ""}${ext}`;
        const bytes = Buffer.from(`${field} ${tag}`.repeat(40));
        if (mediaDir) fs.writeFileSync(path.join(mediaDir, name), bytes);
        files.set(name, bytes);
        return `keryx-media://${name}`;
    };
    const ids = { service: crypto.randomUUID(), song: crypto.randomUUID(), cls: crypto.randomUUID(), video: crypto.randomUUID() };
    const rows = {
        AlertPreset: [{ message: "Carro ABC-1234 com o farol aceso" }],
        BackgroundPref: [{ source: file("BackgroundPref.source", ".jpg"), category: "Páscoa", dim_pct: 30 }],
        BibleMaterial: [
            {
                title: "A criação", type: "slides", class_id: ids.cls, class_name: "Juniores",
                background_image: file("BibleMaterial.background_image", ".jpg"),
                slides: [{ text: "No princípio", image_url: file("BibleMaterial.slides[].image_url", ".png") }],
            },
            { title: "Vídeo da arca", type: "video", video_url: file("BibleMaterial.video_url", ".mp4") },
            { title: "O arco-íris", type: "image", image_url: file("BibleMaterial.image_url", ".jpg") },
            { title: "Quiz", type: "quiz", quiz_questions: [{ question: "Quantos dias?", options: ["6", "7"], correct: 1 }] },
        ],
        BibleNote: [{ reference: "João 3:16", book: "João", chapter: 3, verse: 16, note_type: "favorite", note_text: "Para o culto" }],
        BiblePassage: [{
            reference: "Salmos 23", book: "Salmos", chapter: 23, text: "O Senhor é o meu pastor",
            background_image: file("BiblePassage.background_image", ".jpg"),
            slides: [{ text: "O Senhor é o meu pastor", image_url: file("BiblePassage.slides[].image_url", ".png") }],
        }],
        BibleSchoolClass: [{ id: ids.cls, name: "Juniores", teacher_name: "Ana", students: ["Lia", "Davi"] }],
        CommunicationVideo: [{
            title: "Retiro", type: "announcement", text: "Retiro de jovens",
            background_image: file("CommunicationVideo.background_image", ".jpg"),
            background_video: file("CommunicationVideo.background_video", ".mp4"),
            background_audio: file("CommunicationVideo.background_audio", ".mp3"),
            files: [{ url: file("CommunicationVideo.files[].url", ".jpg"), duration: 5 }],
        }],
        Media: [
            { id: ids.video, title: "Abertura", type: "video", file_url: file("Media.file_url", ".mp4"), thumbnail_url: file("Media.thumbnail_url", ".jpg"), duration: 30 },
            { title: "Avisos", type: "pdf", file_url: file("Media.file_url", ".pdf", "pdf"), pages: [{ url: file("Media.pages[].url", ".png"), w: 1920, h: 1080 }] },
            { title: "Hino", type: "audio", file_url: file("Media.file_url", ".mp3", "audio"), category: "other" },
            // A playback with versions (mediaTakes.js): every take's file travels with the row.
            { title: "Playback em tons", type: "audio", file_url: file("Media.file_url", ".mp3", "tomg"), take_id: "g", takes: [
                { id: "g", key: "G", vocal: "back", file_url: file("Media.file_url", ".mp3", "tomg"), duration: 200 },
                { id: "a", key: "A", vocal: "noback", file_url: file("Media.takes[].file_url", ".mp3", "toma"), duration: 200 },
            ] },
            { title: "Fundo", type: "image", file_url: file("Media.file_url", ".jpg", "fundo"), category: "background" },
            // A church font's face (Rodada HF1): the file travels like any media.
            { title: "Montserrat", type: "font", category: "font", file_url: file("Media.file_url", ".ttf", "fonte"), font: { family: "Montserrat", weight: "700", style: "italic", face: "Bold Italic", origin: "pc" } },
        ],
        ProjectionTheme: [{
            name: "Natal",
            background: { kind: "video", value: file("ProjectionTheme.background", ".mp4"), dim: 0.4 },
            background_image: file("ProjectionTheme.background_image", ".jpg"),
            elements: [{ id: "e1", type: "image", props: { url: file("ProjectionTheme.elements[].props.url", ".png") } }],
            pinned: true,
        }],
        Service: [{
            id: ids.service, title: "Culto de domingo", date: "2026-10-25", time: "19:00",
            background: { kind: "image", value: file("Service.background", ".jpg") },
            standby_background: file("Service.standby_background", ".jpg"),
            // Setlist automática (Rodada N2): the switch and the pause travel with the culto.
            autoplay: true, autoplay_gap: 3,
        },
        // One of the GERAR (Service.fromGerar): the event's facts and what changed there travel with it.
        {
            id: "gerar-5e0c4c1a-1111-4222-8333-444455556666", title: "Culto de Natal", date: "2026-12-24", startTime: "20:00", location: "Templo",
            gerar: { from: "https://igreja.example", id: "5e0c4c1a-1111-4222-8333-444455556666", title: "Culto de Natal", date: "2026-12-24T19:00:00.000Z", start_time: "20:00", end_time: null, location: "Templo", status: "published", series_id: null, created_at: "2026-10-01T12:00:00.000Z" },
            gerar_change: { what: ["startTime"], from: { startTime: "19:00" }, to: { startTime: "20:00" }, when: "2026-12-20T10:00:00.000Z" },
        }],
        // requested_by: who sings, when the item came from a pedido (Rodada Q, S13).
        ServiceItem: [{ serviceId: ids.service, order: 1, type: "SONG", title: "Grande é o Senhor", contentId: ids.song, end_action: "loop", requested_by: "Ana" }],
        // The Equipe's chat and a song request (Rodada Q): only text, no file;
        // the operator's answer and the pedido it noted carry side (S12/S14).
        ServiceMessage: [
            { serviceId: ids.service, kind: "chat", sender: "Marcos", text: "O baixo vai atrasar uns 5 minutos.", status: "open", sentAt: "2026-10-25T21:52:00.000Z" },
            { serviceId: ids.service, kind: "pedido", sender: "Lucas", singer: "Ana", song: "Grande é o Senhor", songId: ids.song, text: "Depois da oferta", link: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", status: "done", sentAt: "2026-10-25T22:05:00.000Z" },
            { serviceId: ids.service, kind: "chat", side: "operator", sender: "Operador", text: "Beleza, começo pela música 2.", status: "open", sentAt: "2026-10-25T21:53:00.000Z" },
            { serviceId: ids.service, kind: "pedido", side: "operator", sender: "Operador", singer: "Marcos", song: "Grande é o Senhor", songId: ids.song, status: "open", sentAt: "2026-10-25T22:09:00.000Z" },
            // A pedido of a video of the Mídia (S15): its Media row's id, no file of its own.
            { serviceId: ids.service, kind: "pedido", sender: "Júlia", singer: "Grupo de jovens", song: "Abertura", mediaId: ids.video, status: "open", sentAt: "2026-10-25T22:11:00.000Z" },
        ],
        ServiceTemplate: [{ name: "Domingo à noite", background: { kind: "video", value: file("ServiceTemplate.background", ".mp4") }, items: [{ type: "SECTION", title: "Louvor" }] }],
        Song: [
            {
                id: ids.song, title: "Grande é o Senhor", lyrics: "Grande é o Senhor\n\nE mui digno de louvor",
                audio_url: file("Song.audio_url", ".mp3", "playback"),
                background: { kind: "video", value: file("Song.background", ".mp4") },
                background_image: file("Song.background_image", ".jpg"),
                slides: [{ text: "Grande é o Senhor", start: 3, image_url: file("Song.slides[].image_url", ".png") }],
                // Karaokê and the times of a slide that repeats (2026-12-26).
                karaoke: "1", repeat_starts: [{ of: 3, again: [7.5, null] }],
            },
            { title: "Com clipe", lyrics: "Aleluia", audio_url: file("Song.audio_url", ".mp4", "clipe") },
        ],
        SongHistory: [{ song_id: ids.song, song_title: "Grande é o Senhor", service_id: ids.service, played_at: "2026-10-18T22:00:00.000Z" }],
        TimerPreset: [{ minutes: 7 }],
        WorshipTeam: [{ name: "Marcos", role: "Bateria", active: true }],
    };
    const profile = {
        church_name: "Igreja Gerar",
        idle_mode: "background",
        logo_url: file("User.logo_url", ".png"),
        background_url: file("User.background_url", ".jpg"),
        standby_background: file("User.standby_background", ".jpg"),
        default_background: { kind: "image", value: file("User.default_background", ".jpg") },
        weekday_backgrounds: { 0: { kind: "image", value: file("User.weekday_backgrounds", ".jpg") } },
        idle_look: { bg: "media", media: { kind: "video", value: file("User.idle_look", ".mp4"), name: "Ondas" }, dim: 0.3 },
    };
    return { rows, profile, files, used };
}

// The fields a written row came back with, for comparing two computers.
const sameFields = (row, fields) => Object.fromEntries(Object.keys(fields).map((k) => [k, row?.[k]]));

test("the whole church goes to the other computers: every row, every file, then the deletes", async () => {
    const drive = createFakeDrive();
    const a = computer(drive);
    const b = computer(drive);
    const c = computer(drive);
    const box = churchInABox(a.mediaDir);
    assert.deepEqual(Object.keys(box.rows).concat("User").sort(), [...SYNC_ENTITIES].sort(), "one row of every synced entity");

    const made = {};
    for (const [entity, list] of Object.entries(box.rows)) made[entity] = list.map((row) => a.store.call(entity, "create", [row]));
    a.store.call("User", "update", [PROFILE_ID, box.profile]);
    await a.engine.pass();
    for (const name of box.files.keys()) assert.ok(shared(drive, name), `${name} is in the store`);

    // The theme's video is not listed yet: "Baixando…" on the others.
    const late = "projectiontheme-background.mp4";
    drive.hide(`media/${late}`);
    for (const pc of [b, c]) {
        const status = await pc.engine.pass();
        assert.equal(status.missingMedia, 1);
        assert.deepEqual(pc.engine.missing(), [late]);
        assert.equal(pc.store.call("ProjectionTheme", "list", []).length, 1, "the row does not wait for its file");
    }
    drive.reveal();
    await rounds([a, b, c]);

    for (const pc of [b, c]) {
        assert.deepEqual(pc.engine.missing(), [], "Baixando… clears");
        for (const [entity, list] of Object.entries(made)) {
            for (const [i, row] of list.entries()) {
                const there = pc.store.call(entity, "get", [row.id]);
                assert.deepEqual(sameFields(there, box.rows[entity][i]), sameFields(row, box.rows[entity][i]), `${entity} ${i}`);
            }
        }
        assert.deepEqual(sameFields(pc.store.call("User", "get", [PROFILE_ID]), box.profile), box.profile, "the church's profile");
        for (const [name, bytes] of box.files) {
            assert.deepEqual(fs.readFileSync(path.join(pc.mediaDir, name)), bytes, `${name} came down whole`);
        }
    }

    // Deleted on another computer than the one that made them: gone everywhere.
    await tick();
    for (const [entity, list] of Object.entries(made)) for (const row of list) c.store.call(entity, "delete", [row.id]);
    c.store.call("User", "update", [PROFILE_ID, { logo_url: null, default_background: null }]);
    await rounds([c, a, b]);
    for (const pc of [a, b]) {
        for (const entity of Object.keys(made)) assert.deepEqual(pc.store.call(entity, "list", []), [], `${entity} deleted`);
        const profile = pc.store.call("User", "get", [PROFILE_ID]);
        assert.equal(profile.logo_url, null);
        assert.equal(profile.default_background, null);
        assert.equal(profile.church_name, "Igreja Gerar");
    }
    for (const pc of [a, b, c]) pc.close();
});

// Drift: a field the jsonc may fill with a file cannot be forgotten.
// FILE_NAME picks the candidates by name (nested ones too); each is either
// filled in churchInABox above, or listed here as not a file.
const FILE_NAME = /url|image|video|audio|background|logo|file|thumbnail|poster|pages|source|slides|elements|design|picture|photo|icon|media/i;
const NOT_A_FILE = {
    "BibleMaterial.background_color": "a colour",
    "CommunicationVideo.background_color": "a colour",
    "CommunicationVideo.logo_position": "a corner",
    "ProjectionTheme.background_fit": "cover or contain",
    "ProjectionTheme.background_generator": "a generated background's numbers (shared/generators.mjs)",
    "Media.source_url": "the YouTube link a downloaded file came from (https), never a keryx-media file",
    "User.background_categories": "the categories' names",
    "User.media_categories": "the categories' names",
    "User.logo_corner": "a corner",
    "User.logo_size": "a size",
    "User.media_transition": "a transition's name",
    "OutputPref.icon": "a design-system icon's name",
    "BibleEdition.file_name": "the name of the file an own Bible came from, shown in its row; the file is never copied",
    "ServiceMessage.mediaId": "a Media row's id (a pedido of a video or an audio, Rodada Q S15); the Media row carries the file",
    "Media.video_codec": "the codec read from the video's bytes (src/lib/videoCodec.js)",
    "Media.video_chroma": "how the video's colour is sampled, read from its bytes (src/lib/videoCodec.js)",
    "ServiceMessage.source": "where a row came from (\"\" or \"gerar\")",
    "ServiceMessage.gerar_file": "the state of a GERAR request's attachments (downloading, failed); the files are Media rows",
};
// Fields of the entities kept on each computer that hold files: they stay
// there on purpose (syncScope.cjs ON_EACH_COMPUTER).
const STAYS_HERE = {
    "OutputPref.design": "the screens' designs; they move with Rodada G10, which replaces OutputPref's content fields first",
};

function fileCandidates(entitiesDir, entities) {
    const out = [];
    for (const f of fs.readdirSync(entitiesDir).filter((n) => n.endsWith(".jsonc"))) {
        const doc = JSON.parse(fs.readFileSync(path.join(entitiesDir, f), "utf8"));
        if (!entities.has(doc.name)) continue;
        const walk = (props, prefix) => {
            for (const [key, def] of Object.entries(props || {})) {
                if (["number", "integer", "boolean"].includes(def.type)) continue;
                const at = prefix + key;
                if (FILE_NAME.test(key)) out.push(`${doc.name}.${at}`);
                if (def.type === "array" && def.items?.properties) walk(def.items.properties, `${at}[].`);
                if (def.type === "object" && def.properties) walk(def.properties, `${at}.`);
            }
        };
        walk(doc.properties, "");
    }
    return out;
}

test("drift: every field that may hold a file travels in the whole-church test, or is said not to", () => {
    const dir = path.join(__dirname, "..", "base44", "entities");
    const { used } = churchInABox(null);
    const covered = (field) => [...used].some((u) => u === field || u.startsWith(`${field}.`) || u.startsWith(`${field}[]`));

    for (const field of fileCandidates(dir, SYNC_ENTITIES)) {
        assert.ok(covered(field) || NOT_A_FILE[field], `${field} may hold a file: fill it in churchInABox (sync.test.cjs) or list it in NOT_A_FILE`);
    }
    for (const field of fileCandidates(dir, ON_EACH_COMPUTER)) {
        assert.ok(STAYS_HERE[field] || NOT_A_FILE[field], `${field} holds a file that stays on each computer: list it in STAYS_HERE, or move the entity to SYNC_ENTITIES`);
    }
    // The lists name real fields (a renamed one is not left behind here).
    const known = new Set([...fileCandidates(dir, SYNC_ENTITIES), ...fileCandidates(dir, ON_EACH_COMPUTER)]);
    for (const field of [...Object.keys(NOT_A_FILE), ...Object.keys(STAYS_HERE)]) assert.ok(known.has(field), `${field} is no longer in the jsonc`);

    // syncRow keeps every column of a synced row but this computer's own
    // profile fields, and none of those may hold a file.
    for (const entity of SYNC_ENTITIES) {
        const cols = Object.keys(schema.entities[entity].columns);
        const row = Object.fromEntries(cols.map((k) => [k, "x"]));
        const kept = Object.keys(syncRow(entity, row));
        const dropped = cols.filter((k) => !kept.includes(k));
        assert.deepEqual(dropped, entity === "User" ? cols.filter((k) => LOCAL_USER_FIELDS.has(k)) : [], `${entity}: what syncRow drops`);
    }
    for (const field of LOCAL_USER_FIELDS) assert.ok(!FILE_NAME.test(field), `User.${field} stays on each computer and may hold a file`);
});

test("each computer says which Bible editions it has (names only, never the text); a change is told at the next pass", async () => {
    const drive = createFakeDrive();
    let editions = ["NVI", "acf", "../x", 7];
    const a = computer(drive, { engine: { describe: () => ({ name: "PC-SOM", version: "0.2.20", bibles: editions }) } });
    const b = computer(drive, { engine: { describe: () => ({ name: "PC-PROJETOR", version: "0.2.20", bibles: [] }) } });
    await rounds([a, b], 1);
    const said = JSON.parse(drive.text(`computers/${a.store.pcId}.json`));
    assert.deepEqual(said.bibles, ["ACF", "NVI"], "short names only");
    let status = await b.engine.pass();
    assert.deepEqual(status.computers.find((x) => x.pc === a.store.pcId).bibles, ["ACF", "NVI"]);

    editions = ["NVI", "ACF", "AA"];
    await a.engine.pass();
    status = await b.engine.pass();
    assert.deepEqual(status.computers.find((x) => x.pc === a.store.pcId).bibles, ["AA", "ACF", "NVI"]);
    assert.equal(b.store.call("BibleVerse", "list", []).length, 0, "no verse ever travels");
    for (const pc of [a, b]) pc.close();
});

// -- Drive's rules ----------------------------------------------------------------

test("the fake Drive: objects are never appended or renamed, names repeat, the listing lags", async () => {
    const drive = createFakeDrive({ lag: 1 });
    assert.equal(drive.append, undefined);
    assert.equal(drive.rename, undefined);
    const one = await drive.putNew("x.json", Buffer.from("1"));
    const two = await drive.putNew("x.json", Buffer.from("2"));
    assert.notEqual(one.id, two.id, "a second object, not the first changed");
    assert.equal((await drive.list("x.json")).length, 0, "made a moment ago: not listed yet");
    assert.equal((await drive.list("x.json")).length, 2, "both, under one name");
    assert.equal((await drive.read(one.id)).toString(), "1", "read by id at once");
    await drive.remove(one.id);
    assert.equal(await drive.read(one.id), null);
    assert.equal((await drive.list("x.json")).length, 2, "the listing still shows it");
    assert.equal((await drive.list("x.json")).length, 1);
    drive.failNext("read");
    await assert.rejects(drive.read(two.id), /falha simulada/);
    assert.equal((await drive.read(two.id)).toString(), "2");
});

test("a lagging listing: what a computer wrote reaches the others later, and its own numbers are never used twice", async () => {
    const drive = createFakeDrive({ lag: 3 });
    const a = computer(drive);
    const b = computer(drive);
    a.store.call("Song", "create", [{ title: "Primeira" }]);
    await a.engine.pass();
    a.store.call("Song", "create", [{ title: "Segunda" }]);
    await a.engine.pass(); // its first object is not listed to it yet
    assert.deepEqual(objectsOf(drive, a).map((o) => o.name), [1, 2].map((n) => changesName(a.store.pcId, n)));
    drive.hide((name) => name.startsWith(`changes/${a.store.pcId}/`));
    await b.engine.pass();
    assert.deepEqual(titles(b), [], "not listed yet");
    drive.reveal();
    await rounds([a, b], 2);
    assert.deepEqual(titles(b), ["Primeira", "Segunda"]);
    a.close();
    b.close();
});

test("an object replaced while the listing lags leaves two of one name: readers take the newest", async () => {
    const drive = createFakeDrive();
    let name = "PC-SOM";
    const a = computer(drive, { engine: { describe: () => ({ name, version: "0.2.22", bibles: [] }) } });
    const b = computer(drive);
    await rounds([a, b], 1);
    // The listing does not show A's computer object: replacing it makes another.
    drive.hide(`computers/${a.store.pcId}.json`);
    name = "PC-SOM-NOVO";
    await a.engine.pass();
    drive.reveal();
    assert.equal(drive.all(`computers/${a.store.pcId}.json`).length, 2);
    const status = await b.engine.pass();
    assert.equal(status.computers.find((x) => x.pc === a.store.pcId).name, "PC-SOM-NOVO");
    // The next replace drops the extra one.
    name = "PC-SOM-3";
    a.store.setMeta(STATE_KEY, { ...meta(a), me: null });
    await a.engine.pass();
    assert.equal(drive.all(`computers/${a.store.pcId}.json`).length, 1);
    a.close();
    b.close();
});

test("failures: a write that fails keeps the outbox, a read that fails is tried again", async () => {
    const drive = createFakeDrive();
    const a = computer(drive);
    const b = computer(drive);
    await rounds([a, b], 1);
    a.store.call("Song", "create", [{ title: "Teimosa" }]);
    drive.failNext("putNew");
    let status = await a.engine.pass();
    assert.equal(status.state, "error");
    assert.match(status.error, /falha simulada/);
    assert.equal(a.store.outbox().length, 1);
    assert.equal((await a.engine.pass()).sent, 1);
    assert.equal(a.store.outbox().length, 0);
    assert.equal(objectsOf(drive, a).length, 1, "the number kept for the failed write is skipped, never reused");

    drive.failNext("read", 1, (name) => name.startsWith("changes/"));
    status = await b.engine.pass();
    assert.deepEqual(titles(b), []);
    assert.equal((await b.engine.pass()).state, "ok");
    assert.deepEqual(titles(b), ["Teimosa"]);
    a.close();
    b.close();
});

test("media transfers that are cut go on from where they stopped", async () => {
    const drive = createFakeDrive();
    const a = computer(drive);
    const b = computer(drive);
    const video = crypto.randomBytes(50000);
    fs.writeFileSync(path.join(a.mediaDir, "grande.mp4"), video);
    a.store.call("Media", "create", [{ title: "Grande", type: "video", file_url: "keryx-media://grande.mp4" }]);

    drive.cutNext("upload", 20000);
    let status = await a.engine.pass();
    assert.equal(status.state, "ok", "a file cut on its way stops nothing");
    assert.equal(a.store.outbox().length, 0, "its row went");
    assert.equal(status.unsentMedia, 1, "the file waits for the next pass");
    status = await a.engine.pass();
    assert.equal(status.unsentMedia, 0);
    assert.equal(drive.stats.uploaded, 50000, "the rest only, not the whole file again");

    // Cut, then tried again at once, from the 10 000 bytes that came.
    drive.cutNext("download", 10000);
    status = await b.engine.pass();
    assert.equal(status.missingMedia, 0);
    assert.deepEqual(fs.readFileSync(path.join(b.mediaDir, "grande.mp4")), video);
    assert.equal(drive.stats.downloaded, 50000);
    assert.ok(!fs.existsSync(path.join(b.mediaDir, ".grande.mp4.sync.partial")));
    a.close();
    b.close();
});

// -- The text first, the files in their own lanes (DEZ-050, DEZ-051) --------------

const video = (pc, name, bytes = 3000, title = name) => {
    fs.writeFileSync(path.join(pc.mediaDir, name), crypto.randomBytes(bytes));
    return pc.store.call("Media", "create", [{ title, type: "video", file_url: `keryx-media://${name}` }]);
};
const song = (pc, title) => pc.store.call("Song", "create", [{ title }]);
const FULL = "A conta do Google Drive da igreja está cheia.";

test("a file the account has no room for stops nothing: every text goes both ways, only the file waits, also after a restart", async () => {
    const drive = createFakeDrive();
    let a = computer(drive);
    const b = computer(drive);
    video(a, "culto.mp4");
    song(a, "Depois do vídeo");
    song(b, "Do outro");
    drive.failNext("upload", 99, null, "quota", FULL);
    await rounds([a, b]);
    assert.deepEqual(titles(a), ["Depois do vídeo", "Do outro"]);
    assert.deepEqual(titles(b), ["Depois do vídeo", "Do outro"]);
    assert.equal(a.store.outbox().length, 0);
    let status = await a.engine.pass();
    assert.equal(status.full, true, "the account is said to be full");
    assert.equal(status.unsentMedia, 1);
    assert.deepEqual(b.engine.missing(), ["culto.mp4"], "the other one says Baixando…");

    // KERYX closed and opened: the file is still owed.
    a.close();
    a = computer(drive, { dir: a.dir });
    assert.equal((await a.engine.pass()).unsentMedia, 1);
    drive.works();
    status = await a.engine.pass({ flush: true });
    assert.equal(status.unsentMedia, 0);
    assert.equal(status.full, false);
    await b.engine.pass();
    assert.equal(fs.statSync(path.join(b.mediaDir, "culto.mp4")).size, 3000);
    a.close();
    b.close();
});

test("a full account is not asked again every pass, only a while later or when someone asks", async () => {
    const drive = createFakeDrive();
    let at = Date.parse("2026-12-20T10:00:00Z");
    const a = computer(drive, { engine: { now: () => new Date(at) } });
    video(a, "a.mp4");
    let asked = 0;
    drive.failNext("upload", 99, () => { asked += 1; return true; }, "quota", FULL);
    await a.engine.pass();
    await a.engine.pass();
    await a.engine.pass();
    assert.equal(asked, 1);
    await a.engine.pass({ flush: true });
    assert.equal(asked, 2, "Tentar agora");
    at += 11 * 60 * 1000;
    await a.engine.pass();
    assert.equal(asked, 3);
    a.close();
});

test("an account that takes nothing at all: this computer still receives, and keeps what it has to send", async () => {
    const drive = createFakeDrive();
    const a = computer(drive);
    const b = computer(drive);
    await rounds([a, b], 1);
    for (const op of ["upload", "putNew", "putWhole"]) drive.failNext(op, 99, (name) => name.startsWith("media/") || name.includes(a.store.pcId), "quota", FULL);
    video(a, "culto.mp4");
    song(a, "Presa");
    song(b, "Do outro");
    await b.engine.pass();
    const status = await a.engine.pass();
    assert.equal(status.state, "error");
    assert.match(status.error, /está cheia/);
    assert.equal(status.full, true);
    assert.deepEqual(titles(a), ["Do outro", "Presa"], "receiving does not depend on writing");
    assert.equal(a.store.outbox().length, 2, "kept for when there is room");
    drive.works();
    await rounds([a, b]);
    assert.deepEqual(titles(b), ["Do outro", "Presa"]);
    a.close();
    b.close();
});

test("a small file that still fits does not say the account has room: the big one it refused does", async (t) => {
    const drive = createFakeDrive();
    // Passes 30 s apart, as in KERYX: the windows hear of each file.
    const clockNow = Date.now;
    let ahead = 0;
    t.mock.method(Date, "now", () => clockNow() + ahead);
    const said = [];
    const engine = { onStatus: (st) => said.push(st.full), onFiles: () => said.push(a.engine.status().full) };
    const a = computer(drive, { engine });
    video(a, "culto.mp4", 9000);
    drive.failNext("upload", 99, (name) => name === "media/culto.mp4", "quota", FULL);
    await a.engine.pass();
    said.length = 0;
    for (const name of ["foto.jpg", "outra.jpg"]) {
        video(a, name, 100);
        ahead += 30000;
        const status = await a.engine.pass({ flush: true });
        assert.ok(shared(drive, name), "what fits goes");
        assert.equal(status.unsentMedia, 1);
    }
    assert.ok(said.length >= 4);
    assert.ok(said.every((full) => full === true), "the bell does not come and go");
    drive.works();
    assert.equal((await a.engine.pass({ flush: true })).full, false);
    assert.ok(shared(drive, "culto.mp4"));
    a.close();
});

test("a file still to go up is given up on when no row names it any more", async () => {
    const drive = createFakeDrive();
    const a = computer(drive);
    const row = video(a, "culto.mp4");
    drive.failNext("upload", 99, null, "quota", FULL);
    assert.equal((await a.engine.pass()).unsentMedia, 1);
    await tick();
    a.store.call("Media", "delete", [row.id]);
    const status = await a.engine.pass();
    assert.equal(status.unsentMedia, 0);
    assert.equal(status.full, false, "nothing waits for the space");
    a.close();
});

test("a file given up on is owed again when another computer's later change still names it: nobody else has it", async () => {
    const drive = createFakeDrive();
    const a = computer(drive);
    const b = computer(drive);
    const cut = () => drive.failNext("upload", 1, null, "cut", "a internet caiu no meio do envio");
    cut();
    const row = video(a, "v1.mp4", 5000);
    await rounds([a], 1);
    await rounds([b], 1);
    assert.deepEqual(b.engine.missing(), ["v1.mp4"], "the row went ahead of its file");

    // Localizar… here, and a later edit of the same row there, made before
    // this one arrived: the last edit wins, with the file it still names.
    await tick();
    fs.writeFileSync(path.join(a.mediaDir, "v2.mp4"), crypto.randomBytes(100));
    a.store.call("Media", "update", [row.id, { file_url: "keryx-media://v2.mp4" }]);
    await tick();
    b.store.call("Media", "update", [row.id, { title: "Playback do hino" }]);
    await rounds([a], 1);
    assert.deepEqual(meta(a).uploads, [], "no row here names the first file any more");
    await rounds([b, a], 1);
    await rounds([a], 1);
    await rounds([b], 1);
    for (const pc of [a, b]) assert.equal(pc.store.call("Media", "get", [row.id]).file_url, "keryx-media://v1.mp4");
    assert.equal(inDrive(drive, "v1.mp4").length, 1);
    assert.equal(fs.statSync(path.join(b.mediaDir, "v1.mp4")).size, 5000);
    assert.deepEqual(b.engine.missing(), []);

    // The same through a row deleted here and copied there; one nobody
    // names after all is let go again.
    cut();
    const gone = video(a, "v3.mp4", 5000);
    await rounds([a], 1);
    await rounds([b], 1);
    await tick();
    a.store.call("Media", "delete", [gone.id]);
    const copy = b.store.call("Media", "create", [{ title: "Cópia", type: "video", file_url: "keryx-media://v3.mp4" }]);
    await rounds([a], 1);
    await rounds([b], 1);
    await rounds([a], 1);
    await rounds([b], 1);
    assert.equal(b.store.call("Media", "get", [copy.id]).title, "Cópia");
    assert.ok(fs.existsSync(path.join(b.mediaDir, "v3.mp4")));
    assert.deepEqual(meta(a).uploads, []);
    a.close();
    b.close();
});

test("the still that comes back with its file is owed and waited for, though the line that brought the file says nothing of it (EXT-005)", async () => {
    const drive = createFakeDrive();
    const [a, b, c] = [computer(drive), computer(drive), computer(drive)];
    const row = video(a, "v1.mp4", 500);
    await rounds([a, b, c], 2);
    // The still made here goes in its row's line, its file does not (a cut);
    // then the row takes another file, and nobody names the still.
    await tick();
    fs.writeFileSync(path.join(a.mediaDir, "s1.webp"), crypto.randomBytes(200));
    a.store.call("Media", "update", [row.id, { thumbnail_url: "keryx-media://s1.webp" }]);
    drive.failNext("upload", 1, null, "cut", "a internet caiu no meio do envio");
    await rounds([a], 1);
    await rounds([c], 1);
    assert.deepEqual(c.engine.missing(), ["s1.webp"]);
    await tick();
    fs.writeFileSync(path.join(a.mediaDir, "v2.mp4"), crypto.randomBytes(100));
    a.store.call("Media", "update", [row.id, { file_url: "keryx-media://v2.mp4", thumbnail_url: "" }]);
    await rounds([a, c], 1);
    await rounds([c, a], 1);
    assert.deepEqual([meta(a).uploads, c.engine.missing()], [[], []], "no row names the still any more");
    // An edit made on B's older copy, later: the first file is back.
    await tick();
    b.store.call("Media", "update", [row.id, { title: "Playback do hino" }]);
    await rounds([b], 1);
    assert.equal(b.store.outbox().length, 0);
    await rounds([a], 1);
    await rounds([a, b, c], 3);
    for (const pc of [a, b, c]) {
        const now = pc.store.call("Media", "get", [row.id]);
        assert.deepEqual([now.title, now.file_url, now.thumbnail_url], ["Playback do hino", "keryx-media://v1.mp4", "keryx-media://s1.webp"]);
        assert.ok(fs.existsSync(path.join(pc.mediaDir, "s1.webp")));
        assert.deepEqual([pc.engine.missing(), meta(pc).uploads], [[], []]);
    }
    for (const pc of [a, b, c]) pc.close();
});

test("a file only a newer KERYX's change names is still owed by the older one that has it", async () => {
    const drive = createFakeDrive();
    const older = structuredClone(schema);
    delete older.entities.Media.columns.takes;
    const a = computer(drive, { schema: older });
    const b = computer(drive);
    drive.failNext("upload", 1, null, "cut", "a internet caiu no meio do envio");
    const row = video(a, "sem-back.mp4", 5000);
    await rounds([a], 1);
    await rounds([b], 1);
    // Juntar como versões… there: its file is now a version of another row.
    await tick();
    const main = b.store.call("Media", "create", [{ title: "Playback", type: "video", takes: [{ id: "x", vocal: "noback", file_url: "keryx-media://sem-back.mp4" }] }]);
    b.store.call("Media", "delete", [row.id]);
    drive.failNext("upload", 1, null, "cut", "de novo");
    await rounds([b], 1);
    await rounds([a], 2);
    await rounds([b], 1);
    assert.equal(b.store.call("Media", "get", [main.id]).takes.length, 1);
    assert.ok(fs.existsSync(path.join(b.mediaDir, "sem-back.mp4")));
    assert.deepEqual(b.engine.missing(), []);
    a.close();
    b.close();
});

test("while a video goes up, what is made meanwhile goes and comes", async () => {
    const drive = createFakeDrive();
    const a = computer(drive);
    const b = computer(drive);
    video(a, "longo.mp4");
    const go = drive.hold("upload");
    await a.engine.pass({ files: false });
    a.store.call("Service", "create", [{ title: "Culto de domingo", date: "2026-12-27" }]);
    song(b, "Do outro");
    await b.engine.pass();
    const status = await a.engine.pass({ files: false });
    assert.equal(status.state, "ok");
    assert.equal(status.unsentMedia, 1, "the video is still going");
    assert.equal(status.busy, true);
    assert.deepEqual(titles(a), ["Do outro"]);
    await b.engine.pass();
    assert.equal(b.store.call("Service", "list", [])[0]?.title, "Culto de domingo");
    assert.ok(!shared(drive, "longo.mp4"));
    go();
    await a.engine.pass();
    assert.equal(inDrive(drive, "longo.mp4").length, 1, "sent once");
    await b.engine.pass();
    assert.ok(fs.existsSync(path.join(b.mediaDir, "longo.mp4")));
    a.close();
    b.close();
});

test("while a video comes down, its row and the later ones are here, and the windows know the file is coming before they see the row", async () => {
    const drive = createFakeDrive();
    const a = computer(drive);
    let missingAtRow = null;
    let told = 0;
    const b = computer(drive, { engine: { onFiles: () => { told += 1; } } });
    b.store.onChange((e) => { if (e.entity === "Media") missingAtRow = { names: b.engine.missing(), told }; });
    video(a, "longo.mp4");
    song(a, "Junto");
    await a.engine.pass();
    const go = drive.hold("download");
    await b.engine.pass({ files: false });
    assert.deepEqual(titles(b), ["Junto"]);
    assert.deepEqual(missingAtRow.names, ["longo.mp4"], "Baixando…, never Arquivo não encontrado");
    assert.ok(missingAtRow.told >= 1, "said before the row");
    song(a, "Depois");
    await a.engine.pass();
    await b.engine.pass({ files: false });
    assert.deepEqual(titles(b), ["Depois", "Junto"], "a pass runs while the file comes");
    for (let i = 0; i < 200 && !b.engine.arriving(); i++) await tick();
    assert.equal(b.engine.arriving()?.name, "longo.mp4");
    go();
    assert.equal((await b.engine.pass()).missingMedia, 0);
    assert.deepEqual(b.engine.missing(), []);
    assert.equal(fs.statSync(path.join(b.mediaDir, "longo.mp4")).size, 3000);
    a.close();
    b.close();
});

test("the small files come first; a file is asked for once a pass", async () => {
    const drive = createFakeDrive();
    const a = computer(drive);
    const b = computer(drive);
    video(a, "grande.mp4", 9000);
    video(a, "medio.mp4", 5000);
    video(a, "foto.jpg", 100);
    const order = [];
    const up = drive.upload;
    drive.upload = (name, ...rest) => { order.push(name); return up(name, ...rest); };
    await a.engine.pass();
    assert.deepEqual(order, ["media/foto.jpg", "media/medio.mp4", "media/grande.mp4"]);
    drive.failNext("download", 99, (name) => name === "media/medio.mp4");
    assert.equal((await b.engine.pass()).missingMedia, 1, "one that fails does not hold the next");
    assert.deepEqual(b.engine.missing(), ["medio.mp4"]);
    a.close();
    b.close();
});

test("the profile's own pictures and the church's fonts travel before their row: a screen draws them without asking", async () => {
    const drive = createFakeDrive();
    const a = computer(drive);
    const b = computer(drive);
    fs.writeFileSync(path.join(a.mediaDir, "logo.png"), "logo");
    fs.writeFileSync(path.join(a.mediaDir, "fonte.ttf"), "font");
    a.store.call("User", "update", [PROFILE_ID, { logo_url: "keryx-media://logo.png" }]);
    a.store.call("Media", "create", [{ title: "Igreja", type: "font", category: "font", file_url: "keryx-media://fonte.ttf" }]);
    const goUp = drive.hold("upload");
    const sending = a.engine.pass({ files: false });
    await tick();
    assert.equal(objectsOf(drive, a).length, 0, "the row waits for its small file");
    goUp();
    await sending;
    assert.ok(shared(drive, "logo.png") && shared(drive, "fonte.ttf"));
    let here = null;
    b.store.onChange((e) => { if (e.entity === "User") here = fs.existsSync(path.join(b.mediaDir, "logo.png")); });
    await b.engine.pass({ files: false });
    assert.equal(here, true);
    assert.ok(fs.existsSync(path.join(b.mediaDir, "fonte.ttf")));
    a.close();
    b.close();
});

test("a small file a pass brings while the lane brings a video: the cloud keeps the video; one file is never brought twice at once", async () => {
    const drive = createFakeDrive();
    const a = computer(drive);
    const b = computer(drive);
    video(a, "longo.mp4");
    await a.engine.pass();
    const goVideo = drive.hold("download");
    await b.engine.pass({ files: false });
    for (let i = 0; i < 200 && !b.engine.arriving(); i++) await tick();
    fs.writeFileSync(path.join(a.mediaDir, "logo.png"), "logo");
    a.store.call("User", "update", [PROFILE_ID, { logo_url: "keryx-media://logo.png" }]);
    await a.engine.pass();
    await b.engine.pass({ files: false });
    assert.ok(fs.existsSync(path.join(b.mediaDir, "logo.png")));
    assert.equal(b.engine.arriving()?.name, "longo.mp4", "still coming, still said");
    goVideo();
    assert.equal((await b.engine.pass()).missingMedia, 0);
    assert.equal(b.engine.arriving(), null);

    // A font that failed with its row is the lane's; the row edited meanwhile.
    fs.writeFileSync(path.join(a.mediaDir, "fonte.ttf"), "font");
    const font = a.store.call("Media", "create", [{ title: "Igreja", type: "font", category: "font", file_url: "keryx-media://fonte.ttf" }]);
    await a.engine.pass();
    const got = [];
    const down = drive.download;
    drive.download = (id, ...rest) => { got.push(id); return down(id, ...rest); };
    drive.failNext("download");
    await b.engine.pass({ files: false });
    const goFont = drive.hold("download");
    for (let i = 0; i < 200 && got.length < 2; i++) await tick();
    await tick();
    a.store.call("Media", "update", [font.id, { title: "Igreja Nova" }]);
    await a.engine.pass();
    const pass = b.engine.pass({ files: false });
    for (let i = 0; i < 10; i++) await tick();
    goFont();
    await pass;
    assert.equal(got.length, 2, "the one that failed and the lane's");
    assert.equal(fs.readFileSync(path.join(b.mediaDir, "fonte.ttf"), "utf8"), "font");
    assert.equal(b.store.call("Media", "get", [font.id]).title, "Igreja Nova");
    a.close();
    b.close();
});

test("a file named only by what a newer KERYX sent comes all the same: after the update nothing would ask for it", async () => {
    const drive = createFakeDrive();
    const older = structuredClone(schema);
    delete older.entities.Media.columns.takes;
    const a = computer(drive);
    let b = computer(drive, { schema: older });
    const takes = [{ id: "g", key: "G", vocal: "back", file_url: "keryx-media://sol.mp4" }, { id: "a", key: "A", vocal: "noback", file_url: "keryx-media://la.mp4" }];
    for (const name of ["sol.mp4", "la.mp4"]) fs.writeFileSync(path.join(a.mediaDir, name), crypto.randomBytes(2000));
    const row = a.store.call("Media", "create", [{ title: "Playback", type: "video", file_url: "keryx-media://sol.mp4", takes, take_id: "g" }]);
    const gone = a.store.call("Media", "create", [{ title: "Outro", type: "video", takes: [{ id: "x", file_url: "keryx-media://outro.mp4" }] }]);
    fs.writeFileSync(path.join(a.mediaDir, "outro.mp4"), crypto.randomBytes(2000));
    drive.failNext("download", 99, (name) => name === "media/outro.mp4");
    await rounds([a, b], 1);
    await a.engine.pass();
    let status = await b.engine.pass();
    assert.deepEqual(b.engine.missing(), ["outro.mp4"]);
    assert.ok(fs.existsSync(path.join(b.mediaDir, "la.mp4")), "the version this KERYX does not know");
    // Its row deleted: not waited for.
    await tick();
    a.store.call("Media", "delete", [gone.id]);
    await a.engine.pass();
    status = await b.engine.pass();
    assert.equal(status.missingMedia, 0);

    b.close();
    b = computer(drive, { dir: b.dir });
    assert.deepEqual(b.store.call("Media", "get", [row.id]).takes, takes);
    status = await b.engine.pass();
    assert.equal(status.missingMedia, 0);
    a.close();
    b.close();
});

test("an object this computer never finished writing never holds the cleanup back; it goes again under a new number", async () => {
    const drive = createFakeDrive();
    const a = computer(drive, GC_NOW);
    const b = computer(drive, GC_NOW);
    fs.writeFileSync(path.join(a.mediaDir, "x.jpg"), "x");
    const row = a.store.call("Media", "create", [{ title: "X", type: "image", file_url: "keryx-media://x.jpg" }]);
    await rounds([a, b]);
    await tick();
    a.store.call("Media", "delete", [row.id]);
    // KERYX closed while it wrote the delete: the number kept, half an object there.
    const st = meta(a);
    const n = st.out.n + 1;
    a.store.setMeta(STATE_KEY, { ...st, out: { ...st.out, n } });
    const half = drive.put(changesName(a.store.pcId, n), '{"seq":7,"entity":"Media","id":"');
    await b.engine.pass();
    // Even while it cannot be removed (locked), it is not counted as whole.
    drive.failNext("remove", 1, (name) => name === half.name);
    assert.equal((await a.engine.pass()).sent, 1, "the delete goes again");
    assert.ok(drive.bytesOf(half.id), "still there (locked)");
    await rounds([b, a]);
    assert.ok(!shared(drive, "x.jpg"), "collected all the same");
    assert.equal(drive.bytesOf(half.id), null, "removed at the next pass");
    assert.deepEqual(objectsOf(drive, a).map((o) => o.name).slice(-1), [changesName(a.store.pcId, n + 1)]);
    assert.ok(!titles(b).length && !b.store.call("Media", "list", []).length, "the delete reached B");
    a.close();
    b.close();
});

test("a file that arrives short with nobody saying so is not taken for whole: the next pass brings it", async () => {
    const drive = createFakeDrive();
    const a = computer(drive);
    const b = computer(drive);
    fs.writeFileSync(path.join(a.mediaDir, "culto.mp4"), Buffer.alloc(4000, 5));
    a.store.call("Media", "create", [{ title: "Culto", type: "video", file_url: "keryx-media://culto.mp4" }]);
    await a.engine.pass();
    drive.shortNext(1500);
    await b.engine.pass();
    assert.deepEqual(fs.readdirSync(b.mediaDir), [], "nothing under its name, nothing kept of it");
    assert.deepEqual(b.engine.missing(), ["culto.mp4"], "still to come");
    await b.engine.pass();
    assert.ok(fs.readFileSync(path.join(b.mediaDir, "culto.mp4")).equals(Buffer.alloc(4000, 5)));
    a.close();
    b.close();
});

test("a disk with no room for a video: the texts and what fits come, nothing half stays, and it comes when there is room", async () => {
    const drive = createFakeDrive();
    const disk = { free: 6000 };
    const a = computer(drive);
    const b = computer(drive, { engine: { freeSpace: async () => disk.free, reserve: 1000 } });
    await b.engine.pass();
    fs.writeFileSync(path.join(a.mediaDir, "grande.mp4"), Buffer.alloc(8000, 1));
    a.store.call("Media", "create", [{ title: "Grande", type: "video", file_url: "keryx-media://grande.mp4" }]);
    // The half of it a cut had left here.
    const half = path.join(b.mediaDir, ".grande.mp4.sync.partial");
    fs.writeFileSync(half, Buffer.alloc(100, 1));
    fs.writeFileSync(`${half}.id`, "outro objeto");
    fs.writeFileSync(path.join(a.mediaDir, "pequeno.mp4"), Buffer.alloc(500, 2));
    a.store.call("Media", "create", [{ title: "Pequeno", type: "video", file_url: "keryx-media://pequeno.mp4" }]);
    song(a, "Letra");
    await a.engine.pass();
    const st = await b.engine.pass();
    assert.deepEqual(titles(b), ["Letra"]);
    assert.ok(fs.existsSync(path.join(b.mediaDir, "pequeno.mp4")), "the one that fits");
    assert.ok(!fs.existsSync(path.join(b.mediaDir, "grande.mp4")));
    assert.ok(!fs.existsSync(half) && !fs.existsSync(`${half}.id`), "the half one gave its space back");
    assert.deepEqual(st.noRoom, { files: 1, need: 8000, free: 6000, lacks: 3000 });
    assert.equal(st.missingMedia, 1);
    disk.free = 9000;
    assert.equal((await b.engine.pass()).noRoom, null);
    assert.equal(fs.statSync(path.join(b.mediaDir, "grande.mp4")).size, 8000);
    a.close();
    b.close();
});

test("what a cut left of a video counts as room it already has", async () => {
    const drive = createFakeDrive();
    const a = computer(drive);
    fs.writeFileSync(path.join(a.mediaDir, "culto.mp4"), Buffer.alloc(8000, 1));
    a.store.call("Media", "create", [{ title: "Culto", type: "video", file_url: "keryx-media://culto.mp4" }]);
    await a.engine.pass();
    const [o] = await drive.list("media/");
    const b = computer(drive, { engine: { freeSpace: async () => 2000, reserve: 1000 } });
    const half = path.join(b.mediaDir, ".culto.mp4.sync.partial");
    fs.writeFileSync(half, Buffer.alloc(7000, 1));
    fs.writeFileSync(`${half}.id`, o.id);
    assert.equal((await b.engine.pass()).noRoom, null);
    assert.equal(fs.statSync(path.join(b.mediaDir, "culto.mp4")).size, 8000);
    a.close();
    b.close();
});

test("the disk filling up while a video comes down: it stops at the reserve and leaves nothing behind", async () => {
    const drive = createFakeDrive();
    const answers = [9000, 900];
    const a = computer(drive);
    const b = computer(drive, { engine: { freeSpace: async () => answers.shift() ?? 900, reserve: 1000 } });
    fs.writeFileSync(path.join(a.mediaDir, "culto.mp4"), Buffer.alloc(8000, 1));
    a.store.call("Media", "create", [{ title: "Culto", type: "video", file_url: "keryx-media://culto.mp4" }]);
    await a.engine.pass();
    const st = await b.engine.pass();
    assert.deepEqual(fs.readdirSync(b.mediaDir), []);
    assert.equal(st.noRoom.files, 1);
    const before = drive.stats.downloaded;
    await b.engine.pass();
    assert.equal(drive.stats.downloaded, before, "not downloaded again while there is no room");
    a.close();
    b.close();
});

test("a database that finds the disk full says so in pt-BR", async () => {
    const drive = createFakeDrive();
    const a = computer(drive);
    await a.engine.pass();
    const setMeta = a.store.setMeta;
    const full = () => { throw Object.assign(new Error("database or disk is full"), { code: "ERR_SQLITE_ERROR", errcode: 13 }); };
    a.store.setMeta = full;
    song(a, "Uma");
    let st = await a.engine.pass();
    a.store.setMeta = setMeta;
    assert.equal(st.state, "error");
    assert.match(st.error, /O disco deste computador está cheio/);
    assert.equal(st.diskFull, true);
    // Where the pass goes on to read the others, too.
    const prune = a.store.pruneOutbox;
    a.store.pruneOutbox = full;
    st = await a.engine.pass();
    a.store.pruneOutbox = prune;
    assert.deepEqual([st.state, st.error, st.diskFull], ["error", "O disco deste computador está cheio. Libere espaço para o KERYX voltar a sincronizar.", true]);
    const after = await a.engine.pass();
    assert.equal(after.state, "ok");
    assert.ok(!after.diskFull);
    a.close();
});

test("an own object that is whole is never taken off Drive, even when this computer does not know it was confirmed", async () => {
    const drive = createFakeDrive();
    let a = computer(drive);
    song(a, "Uma");
    await a.engine.pass();
    const before = meta(a);
    song(a, "Duas");
    await a.engine.pass();
    song(a, "Três");
    await a.engine.pass();
    // Its database from a backup made after "Uma" (or KERYX closed before it
    // kept Drive's answer): numbers 2 and 3 are unknown here.
    a.store.setMeta(STATE_KEY, before);
    song(a, "Quatro");
    await a.engine.pass();
    a.close();
    a = computer(drive, { dir: a.dir });
    await a.engine.pass();
    await a.engine.pass();
    assert.equal(objectsOf(drive, a).length, 4, "nothing was removed");
    assert.deepEqual(meta(a).out.whole, [[1, 4]], "they count as confirmed");
    const c = computer(drive);
    await c.engine.pass();
    assert.deepEqual(titles(c), ["Duas", "Quatro", "Três", "Uma"], "a computer that joins later gets them all");
    a.close();
    c.close();
});

test("the state a restored database goes on with: its own reading, this computer's numbers", () => {
    const out = { pc: "pc-a", n: 9, first: 1, whole: [[1, 9]] };
    const restored = { store: "drive:igreja", pairing: "k1", seen: { "pc-b": { done: [[1, 2]] } }, out: { pc: "pc-a", n: 4, first: 1, whole: [[1, 4]] } };
    const live = { store: "drive:igreja", pairing: "k1", seen: { "pc-b": { done: [[1, 7]] } }, out };
    assert.deepEqual(stateAfterRestore(restored, live, "PC-A"), { ...restored, out }, "what the others sent since is read again");
    // The backup is of before the account, or of another one: read from the start.
    assert.deepEqual(stateAfterRestore(null, live, "pc-a"), { store: live.store, pairing: live.pairing, out });
    assert.deepEqual(stateAfterRestore({ ...restored, store: "drive:outra" }, live, "pc-a"), { store: live.store, pairing: live.pairing, out });
    // Nothing of this computer's to carry.
    for (const none of [null, {}, { ...live, out: null }, { ...live, out: { ...out, pc: "pc-z" } }]) assert.equal(stateAfterRestore(restored, none, "pc-a"), null);
});

test("an end line that does not match the lines before it: what is there is taken, the object is not done", async () => {
    const drive = createFakeDrive();
    const b = computer(drive);
    const fake = fakePc(drive);
    const short = fake.put(1, fake.line(fake.entry("A")) + fake.line(fake.entry("B")) + endLine(3));
    await b.engine.pass();
    assert.deepEqual(titles(b), ["A", "B"]);
    assert.deepEqual(meta(b).seen[fake.id]?.done || [], [], "not read to its end");
    assert.ok(meta(b).part[short.id], "read again at the next pass");
    await b.engine.pass();
    assert.deepEqual(meta(b).seen[fake.id]?.done || [], []);
    b.close();
});

test("a copy read part of the way is still read when the whole one it sat beside goes", async () => {
    const drive = createFakeDrive();
    const b = computer(drive);
    const fake = fakePc(drive);
    const x = fake.line(fake.entry("X"));
    const open = fake.put(1, x);
    const whole = fake.put(1, x + endLine(1));
    await b.engine.pass();
    assert.deepEqual(titles(b), ["X"]);
    await drive.remove(whole.id);
    // The copy still grows (a folder's file): what it gets is read.
    drive.rewrite(open.id, x + fake.line(fake.entry("Z")));
    await b.engine.pass();
    assert.deepEqual(titles(b), ["X", "Z"]);
    b.close();
});

test("a burst of edits is one object: the outbox waits for the rest, unless a batch is full or the pass is asked to flush", async () => {
    const drive = createFakeDrive();
    let clock = Date.parse("2026-10-26T19:00:00.000Z");
    const now = () => new Date(clock);
    const a = computer(drive, { engine: { now, writeWaitMs: 20000, batch: 3 } });
    a.store.call("Song", "create", [{ title: "Um" }]);
    assert.equal((await a.engine.pass()).sent, 0);
    clock += 5000;
    a.store.call("Song", "create", [{ title: "Dois" }]);
    assert.equal((await a.engine.pass()).sent, 0, "the first change has waited 5 s");
    assert.equal(objectsOf(drive, a).length, 0);
    clock += 16000;
    assert.equal((await a.engine.pass()).sent, 2);
    assert.equal(objectsOf(drive, a).length, 1, "both in one object");

    for (const t of ["Três", "Quatro", "Cinco"]) a.store.call("Song", "create", [{ title: t }]);
    assert.equal((await a.engine.pass()).sent, 3, "a full batch goes at once");
    a.store.call("Song", "create", [{ title: "Agora" }]);
    assert.equal((await a.engine.pass({ flush: true })).sent, 1, "Sincronizar agora sends at once");
    a.close();
});

// -- Compaction --------------------------------------------------------------

const DAY = 24 * 60 * 60 * 1000;
// A clock the test moves: the computers' own; the objects keep the time
// they were really made, so 15 days on they are old.
function clock() {
    const c = { ahead: 0, now: () => new Date(Date.now() + c.ahead) };
    return c;
}
const onClock = (c, extra = {}) => ({ engine: { now: c.now, ...extra } });
const namesOf = (drive, pc) => objectsOf(drive, pc).map((o) => o.name).sort();
const endOf = (text) => JSON.parse(text.trim().split("\n").pop());

// A's history: five passes, a song edited three times, another made and
// deleted, the profile changed twice.
async function history(a, b) {
    const one = a.store.call("Song", "create", [{ title: "Primeira" }]);
    await rounds([a, b], 1);
    for (const t of ["Segunda", "Terceira"]) {
        await tick();
        a.store.call("Song", "update", [one.id, { title: t }]);
        await rounds([a, b], 1);
    }
    await tick();
    a.store.call("User", "update", [PROFILE_ID, { church_name: "Igreja Gerar" }]);
    const gone = a.store.call("Song", "create", [{ title: "Sai" }]);
    await rounds([a, b], 1);
    await tick();
    a.store.call("Song", "delete", [gone.id]);
    a.store.call("User", "update", [PROFILE_ID, { church_name: "Igreja Gerar Vida" }]);
    await rounds([a, b], 2);
    return one;
}

test("compaction: old objects every computer has read become one, the last line per row and every profile line; a newcomer gets the same", async () => {
    const drive = createFakeDrive();
    const time = clock();
    const a = computer(drive, onClock(time));
    const b = computer(drive, onClock(time));
    await history(a, b);
    const before = objectsOf(drive, a);
    assert.equal(before.length, 5);
    const lines = before.reduce((n, o) => n + endOf(drive.bytesOf(o.id).toString()).lines, 0);

    // Not yet two weeks old: nothing moves.
    time.ahead = 13 * DAY;
    await rounds([b, a], 1);
    assert.equal(objectsOf(drive, a).length, 5);

    time.ahead = 15 * DAY;
    await b.engine.pass();
    const st = await a.engine.pass();
    assert.equal(st.compactedObjects, 5);
    const after = objectsOf(drive, a);
    assert.deepEqual(after.map((o) => o.name), [changesName(a.store.pcId, 1, 5)]);
    const text = drive.bytesOf(after[0].id).toString();
    const end = endOf(text);
    assert.deepEqual(end.range, [1, 5]);
    assert.ok(end.lines < lines, `${end.lines} lines, from ${lines}`);
    const body = text.trim().split("\n").slice(0, -1);
    const entries = body.map((l) => JSON.parse(l));
    assert.equal(end.lines, body.length);
    assert.equal(entries.filter((e) => e.entity === "User").length, 2, "every profile line stays");
    const songLines = entries.filter((e) => e.entity === "Song");
    assert.equal(songLines.length, 2, "one line per song");
    assert.ok(songLines.some((e) => e.op === "delete"), "a delete stays a delete");
    assert.equal(songLines.find((e) => e.op === "upsert").row.title, "Terceira", "the last edit");
    for (const l of body) assert.ok(signed.verify(l), "as they were signed");

    // B had read them all: it reads nothing again.
    const again = await b.engine.pass();
    assert.equal(again.received.applied + again.received.skipped, 0);
    // A newcomer gets what B has; A's next number is past the range.
    const c = computer(drive, onClock(time));
    await rounds([c], 1);
    assert.deepEqual(songs(c), songs(b));
    assert.equal(c.store.call("User", "get", [PROFILE_ID]).church_name, "Igreja Gerar Vida");
    await tick();
    a.store.call("Song", "create", [{ title: "Depois" }]);
    await a.engine.pass();
    assert.deepEqual(namesOf(drive, a), [changesName(a.store.pcId, 1, 5), changesName(a.store.pcId, 6)].sort());
    await rounds([b, c], 1);
    assert.deepEqual(titles(c), ["Depois", "Terceira"]);

    // Two weeks later only the newly old ones join, in an object of their own.
    for (let i = 0; i < 2; i++) {
        await tick();
        a.store.call("Song", "create", [{ title: `Mais ${i}` }]);
        await rounds([a, b, c], 1);
    }
    time.ahead = 30 * DAY;
    await rounds([b, c], 1);
    await a.engine.pass();
    assert.deepEqual(namesOf(drive, a), [changesName(a.store.pcId, 1, 5), changesName(a.store.pcId, 6, 8)].sort());
    for (const pc of [a, b, c]) pc.close();
});

test("what KERYX filled by itself travels without the row's date, through a compaction too", async () => {
    const drive = createFakeDrive();
    const time = clock();
    const a = computer(drive, onClock(time));
    const b = computer(drive, onClock(time));
    const video = (pc) => pc.store.call("Media", "list", []).map((m) => [m.title, m.start_at, m.youtube_state]);
    const row = a.store.call("Media", "create", [{ title: "VID_2026", type: "video", file_url: "https://youtu.be/abcdefghijk" }]);
    await rounds([a, b]);
    await tick();
    b.store.call("Media", "update", [row.id, { title: "Testemunho da Ana", start_at: "12" }]);
    await tick();
    a.store.call("Media", "update", [row.id, { youtube_state: "blocked" }]);
    await rounds([a, b]);
    for (const pc of [a, b]) assert.deepEqual(video(pc), [["Testemunho da Ana", "12", "blocked"]]);
    time.ahead = 15 * DAY;
    await b.engine.pass();
    await a.engine.pass();
    assert.deepEqual(namesOf(drive, a), [changesName(a.store.pcId, 1, 2)], "A's two lines became the last one");
    const c = computer(drive, onClock(time));
    await rounds([c], 1);
    assert.deepEqual(video(c), [["Testemunho da Ana", "12", "blocked"]]);
    for (const pc of [a, b, c]) pc.close();
});

test("this computer's disk (full, read only) stops the pass with its reason, and the changes come at the next one", async () => {
    const drive = createFakeDrive();
    const a = computer(drive);
    const b = computer(drive);
    a.store.call("Song", "create", [{ title: "Hino" }]);
    await a.engine.pass();
    const real = b.store.applyRemote;
    b.store.applyRemote = () => { throw Object.assign(new Error("database or disk is full"), { code: "ERR_SQLITE_ERROR", errcode: 13 }); };
    let stopped = await b.engine.pass();
    assert.equal(stopped.state, "error");
    assert.equal(stopped.error, "O disco deste computador está cheio. Libere espaço para o KERYX voltar a sincronizar.");
    assert.equal(stopped.diskFull, true);
    b.store.applyRemote = () => { throw Object.assign(new Error("attempt to write a readonly database"), { code: "ERR_SQLITE_ERROR", errcode: 8 }); };
    stopped = await b.engine.pass();
    assert.equal(stopped.state, "error");
    assert.equal(stopped.error, "Não foi possível sincronizar: A pasta de dados do KERYX está só para leitura. Confira a permissão dela no Windows e tente de novo.");
    assert.ok(!stopped.diskFull);
    b.store.applyRemote = real;
    assert.equal((await b.engine.pass()).state, "ok");
    assert.deepEqual(titles(b), ["Hino"]);
    for (const pc of [a, b]) pc.close();
});

test("compaction: a joined object stored damaged goes, and the originals stay", async () => {
    const drive = createFakeDrive();
    const time = clock();
    const a = computer(drive, onClock(time));
    const b = computer(drive, onClock(time));
    await history(a, b);
    const before = namesOf(drive, a);
    time.ahead = 15 * DAY;
    await b.engine.pass();
    const joined = changesName(a.store.pcId, 1, 5);
    let written = 0;
    drive.alterNext((name) => name === joined && (written += 1) > 0);
    const st = await a.engine.pass();
    assert.equal(st.state, "ok", st.error || "");
    assert.equal(written, 1, "it was written, and damaged");
    assert.equal(st.compactedObjects, 0);
    assert.deepEqual(namesOf(drive, a), before, "the damaged one is gone, the others were not touched");
    assert.equal(meta(a).out.compactAt ?? null, null, "tried again, not in two weeks");
    const c = computer(drive, onClock(time));
    await c.engine.pass();
    assert.deepEqual(songs(c), songs(a), "who joins later has everything");
    for (const pc of [a, b, c]) pc.close();
});

test("compaction waits for every computer that counts: one with no state, or one that has not read them all", async () => {
    const drive = createFakeDrive();
    const time = clock();
    const a = computer(drive, onClock(time));
    const b = computer(drive, onClock(time));
    await history(a, b);
    // A computer whose lines verify and that never said what it read.
    const quiet = fakePc(drive);
    quiet.put(1, quiet.body(quiet.entry("Dela")));
    await rounds([a, b], 1);
    time.ahead = 15 * DAY;
    await rounds([b, a], 1);
    assert.equal(objectsOf(drive, a).length, 5, "the quiet computer holds them");

    // Y has read X's objects 1 and 2, not 3: X joins those only.
    const d = createFakeDrive();
    const t2 = clock();
    const x = computer(d, onClock(t2));
    const y = computer(d, onClock(t2));
    // In this order (rounds() shuffles): X writes, then Y reads it.
    const xy = async () => { await x.engine.pass(); await y.engine.pass(); };
    x.store.call("Song", "create", [{ title: "Um" }]);
    await xy();
    await tick();
    x.store.call("Song", "create", [{ title: "Dois" }]);
    await xy();
    await tick();
    x.store.call("Song", "create", [{ title: "Três" }]);
    await x.engine.pass();
    t2.ahead = 15 * DAY;
    await x.engine.pass();
    assert.deepEqual(namesOf(d, x), [changesName(x.store.pcId, 1, 2), changesName(x.store.pcId, 3)].sort());
    await y.engine.pass();
    assert.deepEqual(titles(y), ["Dois", "Três", "Um"]);
    for (const pc of [a, b, x, y]) pc.close();
});

test("compaction stops before a number the listing does not show, and one cut short is finished by the next", async () => {
    const drive = createFakeDrive();
    const time = clock();
    const a = computer(drive, onClock(time, { gcEveryMs: 0 }));
    const b = computer(drive, onClock(time, { gcEveryMs: 0 }));
    await history(a, b);
    time.ahead = 15 * DAY;
    await b.engine.pass();
    // Object 3 not listed yet (a lagging listing): the run is 1 and 2.
    drive.hide(changesName(a.store.pcId, 3));
    await a.engine.pass();
    drive.reveal();
    assert.deepEqual(namesOf(drive, a), [changesName(a.store.pcId, 1, 2), ...[3, 4, 5].map((n) => changesName(a.store.pcId, n))].sort());

    // Two weeks on, the removal fails after the new object is whole.
    time.ahead = 30 * DAY;
    await b.engine.pass();
    drive.failNext("remove", 3, (name) => /\/00000[345]\.jsonl$/.test(name));
    await a.engine.pass();
    const names = objectsOf(drive, a).map((o) => o.name);
    assert.ok(names.includes(changesName(a.store.pcId, 3, 5)) && names.includes(changesName(a.store.pcId, 3)), names.join(" "));
    const c = computer(drive, onClock(time));
    await rounds([c], 1);
    assert.deepEqual(songs(c), songs(b), "both there: read twice, the same rows");
    await a.engine.pass();
    assert.deepEqual(namesOf(drive, a), [changesName(a.store.pcId, 1, 2), changesName(a.store.pcId, 3, 5)].sort());
    for (const pc of [a, b, c]) pc.close();
});

test("compaction over a number never written (a failed write) still lets the media cleanup go on", async () => {
    const drive = createFakeDrive();
    const time = clock();
    const opts = onClock(time, { gcGraceMs: 0, gcEveryMs: 0 });
    const a = computer(drive, opts);
    const b = computer(drive, opts);
    fs.writeFileSync(path.join(a.mediaDir, "velho.mp4"), "video");
    const media = a.store.call("Media", "create", [{ title: "Velho", type: "video", file_url: "keryx-media://velho.mp4" }]);
    await rounds([a, b], 1);
    await tick();
    a.store.call("Song", "create", [{ title: "Um" }]);
    drive.failNext("putNew", 1, (name) => name.startsWith("changes/"));
    assert.equal((await a.engine.pass()).state, "error");
    await rounds([a, b], 1);
    await tick();
    a.store.call("Song", "create", [{ title: "Dois" }]);
    await rounds([a, b], 2);
    assert.deepEqual(namesOf(drive, a), [1, 3, 4].map((n) => changesName(a.store.pcId, n)).sort(), "number 2 was never written");
    time.ahead = 15 * DAY;
    await rounds([b, a], 1);
    assert.deepEqual(namesOf(drive, a), [changesName(a.store.pcId, 1, 4)]);
    await tick();
    a.store.call("Media", "delete", [media.id]);
    await rounds([a, b, a, b], 2);
    assert.equal(inDrive(drive, "velho.mp4").length, 0, "B read the joined object once and the file went");
    assert.deepEqual(titles(b), ["Dois", "Um"]);
    a.close();
    b.close();
});
