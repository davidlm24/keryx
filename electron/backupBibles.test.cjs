// The day's backup without the Bíblias, and the way they come back
// (backupBibles.cjs; mark 35d, PERF-007).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");
const { createStore } = require("./db/store.cjs");
const schema = require("./db/schema.json");
const { runBackup, prepareBackup, listBackups } = require("./backup.cjs");
const { biblesFile, besideBackup, copyDay } = require("./backupBibles.cjs");
const { writeEdition, removeEdition, installedVersions } = require("./bibleWrite.cjs");
const { exportAll, stageImport, stageRestore, confirmPendingImport, applyPendingImport } = require("./archive.cjs");

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "keryx-bb-"));
const openAt = (dir) => createStore({ file: path.join(dir, "keryx.db"), schema, log: () => {} });
const VERSES = 1200;
const rowsOf = (version, word = version) => Array.from({ length: VERSES }, (_, i) => ({
    id: `${version}-${i}`, version, book: i < 600 ? "Gênesis" : "João", chapter: 1 + (i % 50), verse: 1 + Math.floor(i / 50), text: `${word} ${i} ${"no princípio era o Verbo ".repeat(4)}`,
}));
const install = (store, version, word) => writeEdition(store, version, rowsOf(version, word));
// A church's computer: a song and these editions, its own BKJ among them.
async function church(...versions) {
    const data = tmp();
    const store = openAt(data);
    store.call("Song", "create", [{ title: "Hino" }]);
    for (const v of versions) await install(store, v);
    const dir = path.join(data, "backups");
    let day = 0;
    const back = (extra = {}) => runBackup({ store, dir, from: path.join(data, "keryx.db"), owner: "pc1", now: new Date(2026, 11, day += 1), ...extra });
    return { data, dir, store, back };
}
const read = (file, sql, ...args) => { const db = new DatabaseSync(file, { readOnly: true }); try { return db.prepare(sql).all(...args).map((r) => ({ ...r })); } finally { db.close(); } };
const counts = (file) => Object.fromEntries(read(file, "SELECT version, COUNT(*) AS n FROM bible_verse GROUP BY version").map((r) => [r.version, r.n]));
const whole = (...versions) => Object.fromEntries(versions.map((v) => [v, VERSES]));

test("the day's copy has everything but the Bíblias, which are in one file beside the copies", async () => {
    const { data, dir, store, back } = await church("NVI", "ARA", "ARC", "BKJ");
    store.call("Song", "delete", [store.call("Song", "create", [{ title: "Apagada" }]).id]);
    const { file, whole: why } = back();
    assert.equal(why, "");
    assert.deepEqual(counts(file), {});
    assert.deepEqual(counts(biblesFile(dir, "pc1")), whole("NVI", "ARA", "ARC", "BKJ"));
    assert.ok(fs.statSync(file).size * 2 < fs.statSync(biblesFile(dir, "pc1")).size);
    assert.deepEqual(fs.readdirSync(dir).sort(), ["keryx-2026-12-01-pc1.db", "keryx-biblias-pc1.db"], "nothing half-written stays");
    // Every other table, row by row, with its indexes and its numbers.
    const live = path.join(data, "keryx.db");
    const shape = "SELECT type, name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type, name";
    assert.deepEqual(read(file, shape), read(live, shape));
    for (const { name } of read(live, "SELECT name FROM sqlite_master WHERE type = 'table'")) {
        if (name === "bible_verse") continue;
        const skip = name === "_meta" ? " WHERE key <> 'bible_backup'" : "";
        assert.deepEqual(read(file, `SELECT * FROM "${name}"${skip}`), read(live, `SELECT * FROM "${name}"${skip}`), name);
    }
    // The next days are small, and the file of the Bíblias is not a backup:
    // never listed, never pruned.
    for (let i = 0; i < 4; i++) back({ keep: 2 });
    assert.deepEqual(listBackups(dir).map((b) => b.name), ["keryx-2026-12-05-pc1.db", "keryx-2026-12-04-pc1.db"]);
    assert.ok(fs.existsSync(biblesFile(dir, "pc1")));
    store.close();
});

test("the file of the Bíblias is written again only when an edition is installed or changed; one taken out stays in it", async () => {
    const { dir, store, back } = await church("NVI", "BKJ");
    back();
    const file = biblesFile(dir, "pc1");
    const old = new Date(2020, 0, 1);
    const same = () => fs.statSync(file).mtimeMs === old.getTime();
    fs.utimesSync(file, old, old);
    store.call("Song", "create", [{ title: "Outra" }]);
    back();
    assert.ok(same());
    // Taken out here: an older day still finds it there.
    await removeEdition(store, "BKJ");
    back();
    assert.ok(same());
    // One more: all of them, the one taken out too.
    await install(store, "ARA");
    back();
    assert.ok(!same());
    assert.deepEqual(counts(file), whole("NVI", "BKJ", "ARA"));
    // A corrected file of the same edition, with as many verses.
    fs.utimesSync(file, old, old);
    await install(store, "NVI", "corrigida");
    back();
    assert.match(read(file, "SELECT text FROM bible_verse WHERE id = 'NVI-0'")[0].text, /^corrigida/);
    assert.deepEqual(counts(file), whole("NVI", "BKJ", "ARA"));
    // Cut short by a power cut: made again.
    fs.writeFileSync(file, "a luz caiu");
    fs.writeFileSync(`${file}.abc.partial`, "a luz caiu");
    back();
    assert.deepEqual(counts(file), whole("NVI", "ARA"));
    assert.deepEqual(fs.readdirSync(dir).filter((n) => n.includes("partial")), []);
    store.close();
});

test("a file of the Bíblias that cannot be written, or an edition half-way in: that day's copy is whole", async () => {
    const { dir, store, back } = await church("NVI");
    fs.mkdirSync(biblesFile(dir, "pc1"), { recursive: true }); // nothing can take its name
    const held = back();
    assert.notEqual(held.whole, "");
    assert.deepEqual(counts(held.file), whole("NVI"));
    fs.rmdirSync(biblesFile(dir, "pc1"));
    store.setMeta("bible_swaps", { ARA: { fresh: true, old: [], books: ["João"] } });
    const coming = back();
    assert.match(coming.whole, /sendo instalada/);
    assert.deepEqual(counts(coming.file), whole("NVI"));
    store.setMeta("bible_swaps", null);
    assert.equal(back().whole, "");
    store.close();
});

// DEZ-441 with the Bíblias apart: a full pen drive, its copies still whole
// from before, and one more edition to write in their file. Taken for the
// small copy of any other day, the old ones gave no place and no backup was
// made until somebody freed space.
test("a full disk: the oldest copies give their place for what the day really needs, the Bíblias in it or not (DEZ-441)", async () => {
    const { data, dir, store, back } = await church("NVI", "ARA");
    const live = { from: path.join(data, "keryx.db"), bibles: biblesFile(dir, "pc1") };
    const sizes = () => fs.readdirSync(dir).reduce((n, f) => n + fs.statSync(path.join(dir, f)).size, 0);
    const old = (n, size) => { for (let d = 1; d <= n; d++) fs.writeFileSync(path.join(dir, `keryx-2026-11-${String(d).padStart(2, "0")}-pc1.db`), Buffer.alloc(size)); };
    const clear = () => { for (const b of listBackups(dir)) fs.rmSync(b.file); };
    const full = () => Object.assign(new Error("database or disk is full"), { code: "ERR_SQLITE_ERROR", errcode: 13 });
    // As copyDay on a disk of `room` bytes: no room, the error SQLite gives.
    const disk = (room, takes) => ({ freeSpace: () => Math.max(0, room - sizes()), copyTo: (at) => { if (room - sizes() < takes) throw full(); return copyDay(at); } });
    back();
    const all = copyDay.takes({ ...live, bibles: "nenhum.db" });
    const small = copyDay.takes(live);
    assert.ok(small < all / 1.5, `${small} of ${all}`);

    // Every edition is in the file: a small copy, and only a small place asked.
    clear();
    old(4, small);
    const day = back(disk(sizes() + small / 2, small));
    assert.deepEqual([day.removed, day.whole], [["keryx-2026-11-01-pc1.db"], ""]);

    // One more here, and the file cannot take it yet: whole copies' place.
    await install(store, "ARC");
    const more = copyDay.takes(live);
    assert.ok(more > all, "with all of them in it");
    clear();
    old(5, all);
    const room = sizes() + Math.round(more * 0.7);
    const next = back(disk(room, more));
    assert.deepEqual([next.removed, next.whole], [["keryx-2026-11-01-pc1.db"], ""]);
    assert.deepEqual(counts(live.bibles), whole("NVI", "ARA", "ARC"));

    // Taken out here, it stays in the file: it is not discounted from what is left.
    await removeEdition(store, "ARC");
    await removeEdition(store, "ARA");
    const left = copyDay.takes(live);
    assert.ok(Math.abs(left - small) < small / 2, `${left} near ${small}`);
    // Half-way in: whole.
    store.setMeta("bible_swaps", { ARA: { fresh: true, old: [], books: ["João"] } });
    assert.ok(copyDay.takes(live) > left);
    store.close();
});

test("the copy made in a thread is the same one", async () => {
    const { data, dir, store } = await church("NVI", "ARA");
    const from = path.join(data, "keryx.db");
    const logged = [];
    const now = new Date(2026, 11, 22);
    const make = () => prepareBackup({ from, dir, owner: "pc1", now, log: (m) => logged.push(m) });
    const { file } = runBackup({ store: { backupTo: () => assert.fail("already copied") }, dir, owner: "pc1", now, prepared: await make() });
    assert.deepEqual([counts(file), counts(biblesFile(dir, "pc1"))], [{}, whole("NVI", "ARA")]);
    assert.deepEqual(logged, []);
    store.setMeta("bible_swaps", { ARC: { fresh: true, old: [], books: [] } });
    const second = await make();
    assert.deepEqual(counts(second), whole("NVI", "ARA"));
    assert.match(logged.join(), /Bíblias foram dentro da cópia do dia: uma Bíblia está sendo instalada/);
    store.close();
});

const restoreInto = async (data, dbFile) => {
    const staged = await stageRestore({ dataDir: data, dbFile, mediaDir: path.join(data, "media") });
    confirmPendingImport(data, { kind: "restore" });
    applyPendingImport(data);
    return staged;
};

test("a day restored on this computer, or on a new one, comes with its Bíblias", async () => {
    const { data, dir, store, back } = await church("NVI", "BKJ");
    const { file } = back();
    await removeEdition(store, "BKJ"); // since then
    back();
    store.call("Song", "create", [{ title: "De hoje" }]);
    store.close();
    assert.deepEqual((await restoreInto(data, file)).lostBibles, []);
    const again = openAt(data);
    assert.deepEqual(installedVersions(again), whole("NVI", "BKJ"), "BKJ from the file beside the copies");
    assert.deepEqual(again.call("Song", "list", ["title"]).map((s) => s.title), ["Hino"]);
    assert.equal(again.getMeta("bible_backup"), null);
    // The next backup knows them as the ones already in the file.
    const kept = fs.statSync(biblesFile(dir, "pc1")).mtimeMs;
    assert.equal(runBackup({ store: again, dir, from: path.join(data, "keryx.db"), owner: "pc1", now: new Date(2026, 11, 9) }).whole, "");
    assert.equal(fs.statSync(biblesFile(dir, "pc1")).mtimeMs, kept);
    again.close();

    const other = tmp(); // the pen drive on a computer just installed
    assert.deepEqual((await restoreInto(other, file)).lostBibles, []);
    const there = openAt(other);
    assert.deepEqual(installedVersions(there), whole("NVI", "BKJ"));
    assert.equal(there.call("BibleVerse", "filter", [{ version: "BKJ", book: "João" }]).length, 600);
    there.close();
});

test("a Bíblia corrected after the last backup is not taken for the one in the file, once an older day is restored", async () => {
    const { data, dir, store, back } = await church("NVI", "BKJ");
    const { file } = back();
    await install(store, "BKJ", "corrigida"); // as many verses, no backup since
    store.close();
    await restoreInto(data, file);
    const again = openAt(data);
    const text = (db) => read(db, "SELECT text FROM bible_verse WHERE id = 'BKJ-0'")[0].text;
    assert.match(text(path.join(data, "keryx.db")), /^corrigida/, "the one of this computer");
    const next = () => runBackup({ store: again, dir, from: path.join(data, "keryx.db"), owner: "pc1", now: new Date(2026, 11, 9) });
    assert.equal(next().whole, "");
    assert.match(text(biblesFile(dir, "pc1")), /^corrigida/, "and the file has it too");
    const kept = fs.statSync(biblesFile(dir, "pc1")).mtimeMs;
    next();
    assert.equal(fs.statSync(biblesFile(dir, "pc1")).mtimeMs, kept, "written once");
    again.close();
});

test("a day copied alone says which Bíblias stayed behind; one from before, or Exportar tudo, has its own", async () => {
    const { data, dir, store, back } = await church("NVI", "BKJ");
    const { file } = back();
    const alone = path.join(tmp(), path.basename(file));
    fs.copyFileSync(file, alone);
    const target = tmp();
    assert.deepEqual((await stageRestore({ dataDir: target, dbFile: alone, mediaDir: target })).lostBibles.sort(), ["BKJ", "NVI"]);
    // Another computer's file there, damaged: said the same, nothing breaks.
    fs.writeFileSync(biblesFile(path.dirname(alone), "pc9"), "estragado");
    assert.equal((await stageRestore({ dataDir: target, dbFile: alone, mediaDir: target })).lostBibles.length, 2);
    fs.copyFileSync(biblesFile(dir, "pc1"), biblesFile(path.dirname(alone), "pc1"));
    assert.deepEqual(besideBackup(alone).map((f) => path.basename(f)), ["keryx-biblias-pc1.db", "keryx-biblias-pc9.db"], "its own computer's first");
    assert.deepEqual((await stageRestore({ dataDir: target, dbFile: alone, mediaDir: target })).lostBibles, []);

    const before = path.join(tmp(), "keryx-2026-10-01.db"); // 0.2.39
    store.backupTo(before);
    assert.deepEqual((await stageRestore({ dataDir: target, dbFile: before, mediaDir: target })).lostBibles, []);
    assert.deepEqual(counts(path.join(target, "pending-import", "keryx.db")), whole("NVI", "BKJ"));
    const zipFile = path.join(tmp(), "tudo.zip");
    await exportAll({ store, mediaDir: path.join(data, "media"), target: zipFile });
    await stageImport({ zipFile, dataDir: target });
    assert.deepEqual(counts(path.join(target, "pending-import", "keryx.db")), whole("NVI", "BKJ"));
    store.close();
});
