const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const yazl = require("yazl");
const { DatabaseSync } = require("node:sqlite");
const { createStore } = require("./db/store.cjs");
const schema = require("./db/schema.json");
const { runBackup, prepareBackup, listBackups, newestFirst, dayStamp, timeStamp, mirrorMedia, mirrorStats, normalizeKeep, backupPrefs } = require("./backup.cjs");
const { exportAll, stageImport, stageRestore, confirmPendingImport, applyPendingImport, hasPendingImport, discardPendingImport, importWords } = require("./archive.cjs");

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "keryx-bk-"));
const openAt = (dir) => createStore({ file: path.join(dir, "keryx.db"), schema, log: () => {} });
const titles = (store) => store.call("Song", "list", ["title"]).map((s) => s.title).join(",");

function zipOf(file, entries) {
    return new Promise((resolve, reject) => {
        const zip = new yazl.ZipFile();
        for (const [name, content] of entries) zip.addBuffer(Buffer.from(content), name);
        zip.end();
        zip.outputStream.pipe(fs.createWriteStream(file)).on("close", resolve).on("error", reject);
    });
}

// yazl refuses "../" names, so write a same-length placeholder and patch the
// bytes (local header and central directory both carry the name).
async function hostileZip(file, entries) {
    await zipOf(file, entries.map(([name, content]) => [name.replace("../../", "aa/aa/"), content]));
    const bytes = fs.readFileSync(file);
    const from = Buffer.from("aa/aa/escape.txt");
    const to = Buffer.from("../../escape.txt");
    for (let i = bytes.indexOf(from); i !== -1; i = bytes.indexOf(from, i + 1)) to.copy(bytes, i);
    fs.writeFileSync(file, bytes);
}

test("a backup is a consistent, openable copy; one file per day", () => {
    const data = tmp();
    const store = openAt(data);
    store.call("Song", "create", [{ title: "A" }]);
    const dir = path.join(data, "backups");
    const day = new Date(2026, 9, 6, 10, 0);
    const first = runBackup({ store, dir, now: day });
    assert.equal(path.basename(first.file), "keryx-2026-10-06.db");

    store.call("Song", "create", [{ title: "B" }]);
    runBackup({ store, dir, now: new Date(2026, 9, 6, 22, 0) });
    assert.equal(listBackups(dir).length, 1, "same day: replaced, not duplicated");

    const copy = new DatabaseSync(path.join(dir, "keryx-2026-10-06.db"), { readOnly: true });
    assert.equal(copy.prepare("SELECT COUNT(*) AS n FROM song").get().n, 2);
    copy.close();
    store.close();
    assert.deepEqual(fs.readdirSync(dir).filter((n) => n.endsWith(".partial")), []);
});

test("only the newest 14 backups are kept, other files are never touched", () => {
    const data = tmp();
    const store = openAt(data);
    const dir = path.join(data, "backups");
    fs.mkdirSync(dir);
    fs.writeFileSync(path.join(dir, "notes.txt"), "mine");
    for (let d = 1; d <= 20; d++) runBackup({ store, dir, now: new Date(2026, 8, d, 12) });
    const kept = listBackups(dir);
    assert.equal(kept.length, 14);
    assert.equal(kept[0].day, "2026-09-20");
    assert.equal(kept[13].day, "2026-09-07");
    assert.ok(fs.existsSync(path.join(dir, "notes.txt")));
    store.close();
});

test("a failed backup leaves the previous one intact", () => {
    const data = tmp();
    const store = openAt(data);
    const dir = path.join(data, "backups");
    const now = new Date(2026, 9, 6);
    runBackup({ store, dir, now });
    const before = fs.readFileSync(path.join(dir, "keryx-2026-10-06.db"));
    const broken = { backupTo() { throw new Error("disk full"); } };
    assert.throws(() => runBackup({ store: broken, dir, now }), /disk full/);
    assert.deepEqual(fs.readFileSync(path.join(dir, "keryx-2026-10-06.db")), before);
    assert.deepEqual(fs.readdirSync(dir).filter((n) => n.endsWith(".partial")), []);
    store.close();
});

test("a shared backup folder keeps each computer's daily file and only prunes its own", () => {
    const data = tmp();
    const a = openAt(data);
    const otherData = tmp();
    const b = openAt(otherData);
    const dir = path.join(data, "shared-usb");
    const sameDay = new Date(2026, 9, 6, 10, 0);

    runBackup({ store: a, dir, now: sameDay, owner: a.pcId, keep: 3 });
    runBackup({ store: b, dir, now: sameDay, owner: b.pcId, keep: 3 });
    const both = listBackups(dir);
    assert.equal(both.length, 2);
    assert.equal(new Set(both.map((x) => x.owner)).size, 2, "both computers keep the same day's backup");

    for (let d = 7; d <= 10; d += 1) runBackup({ store: a, dir, now: new Date(2026, 9, d, 10), owner: a.pcId, keep: 3 });
    const after = listBackups(dir);
    assert.equal(after.filter((x) => x.owner === a.pcId).length, 3, "this computer prunes only itself");
    assert.equal(after.filter((x) => x.owner === b.pcId).length, 1, "the other computer's backup survives");
    a.close();
    b.close();
});

test("dayStamp uses the local date", () => {
    assert.equal(dayStamp(new Date(2026, 0, 5, 23, 59)), "2026-01-05");
});

test("export then import round-trips the database and media", async () => {
    const source = tmp();
    const store = openAt(source);
    store.call("Song", "create", [{ title: "Grande é o Senhor", slides: [{ text: "x" }] }]);
    const mediaDir = path.join(source, "media");
    fs.mkdirSync(mediaDir);
    fs.writeFileSync(path.join(mediaDir, "a1b2.png"), Buffer.from([1, 2, 3, 4]));
    fs.writeFileSync(path.join(mediaDir, "clip.mp4"), Buffer.alloc(100000, 7));
    const zipFile = path.join(tmp(), "export.zip");

    const exported = await exportAll({ store, mediaDir, target: zipFile, appVersion: "9.9.9", now: new Date("2026-10-06T12:00:00Z") });
    assert.equal(exported.media, 2);
    store.close();

    // The destination computer has its own data.
    const dest = tmp();
    const old = openAt(dest);
    old.call("Song", "create", [{ title: "Antiga" }]);
    old.close();
    fs.mkdirSync(path.join(dest, "media"));
    fs.writeFileSync(path.join(dest, "media", "old.png"), "old");

    const staged = await stageImport({ zipFile, dataDir: dest });
    assert.equal(staged.media, 2);
    assert.equal(staged.manifest.app, "9.9.9");
    assert.ok(hasPendingImport(dest));
    const live = openAt(dest);
    assert.equal(titles(live), "Antiga", "staging must not touch the live database");
    live.close(); // Windows cannot replace an open database file

    confirmPendingImport(dest);
    const applied = applyPendingImport(dest, new Date(2026, 9, 7, 8, 30, 15));
    assert.match(path.basename(applied.archived), /^before-import-20261007-083015$/);
    assert.ok(!hasPendingImport(dest));

    const restored = openAt(dest);
    assert.equal(titles(restored), "Grande é o Senhor");
    assert.deepEqual(restored.call("Song", "list", [])[0].slides, [{ text: "x" }]);
    restored.close();
    assert.deepEqual([...fs.readFileSync(path.join(dest, "media", "a1b2.png"))], [1, 2, 3, 4]);
    assert.equal(fs.statSync(path.join(dest, "media", "clip.mp4")).size, 100000);
    assert.ok(!fs.existsSync(path.join(dest, "media", "old.png")));

    // What was replaced is kept.
    const kept = openAt(path.join(applied.archived));
    assert.equal(titles(kept), "Antiga");
    kept.close();
    assert.equal(fs.readFileSync(path.join(applied.archived, "media", "old.png"), "utf8"), "old");
});

test("applyPendingImport does nothing when nothing is pending", () => {
    assert.equal(applyPendingImport(tmp()), null);
});

test("a swap that fails halfway restores the live data and deletes nothing", async () => {
    const source = tmp();
    const s = openAt(source);
    s.call("Song", "create", [{ title: "Importada" }]);
    const zipFile = path.join(tmp(), "e.zip");
    await exportAll({ store: s, mediaDir: path.join(source, "media"), target: zipFile });
    s.close();

    const dest = tmp();
    const old = openAt(dest);
    old.call("Song", "create", [{ title: "Antiga" }]);
    old.close();
    fs.mkdirSync(path.join(dest, "media"));
    fs.writeFileSync(path.join(dest, "media", "old.png"), "old");
    await stageImport({ zipFile, dataDir: dest });

    confirmPendingImport(dest);
    // Make the second placement fail: the staged media folder is gone.
    fs.rmSync(path.join(dest, "pending-import", "media"), { recursive: true });
    assert.throws(() => applyPendingImport(dest, new Date("2026-10-07T08:30:15Z")), /ENOENT/);

    const back = openAt(dest);
    assert.equal(titles(back), "Antiga");
    back.close();
    assert.equal(fs.readFileSync(path.join(dest, "media", "old.png"), "utf8"), "old");
});

test("a hostile zip is refused and leaves nothing behind", async () => {
    const dest = tmp();
    const evil = path.join(tmp(), "evil.zip");
    await hostileZip(evil, [["manifest.json", '{"format":"keryx-export","version":1}'], ["../../escape.txt", "x"]]);
    await assert.rejects(stageImport({ zipFile: evil, dataDir: dest }), /item inesperado/);
    assert.ok(!fs.existsSync(path.join(dest, "pending-import")));
    assert.ok(!fs.existsSync(path.join(dest, "..", "escape.txt")));

    const nested = path.join(tmp(), "nested.zip");
    await zipOf(nested, [["media/sub/dir.png", "x"]]);
    await assert.rejects(stageImport({ zipFile: nested, dataDir: dest }), /item inesperado/);
});

test("zips that are not KERYX exports are refused with a reason", async () => {
    const dest = tmp();
    const notZip = path.join(tmp(), "x.zip");
    fs.writeFileSync(notZip, "this is not a zip");
    await assert.rejects(stageImport({ zipFile: notZip, dataDir: dest }), /não é um zip/);

    const wrong = path.join(tmp(), "wrong.zip");
    await zipOf(wrong, [["manifest.json", '{"format":"something-else","version":1}'], ["keryx.db", "x"]]);
    await assert.rejects(stageImport({ zipFile: wrong, dataDir: dest }), /não é uma exportação do KERYX/);

    const newer = path.join(tmp(), "newer.zip");
    await zipOf(newer, [["manifest.json", '{"format":"keryx-export","version":99}'], ["keryx.db", "x"]]);
    await assert.rejects(stageImport({ zipFile: newer, dataDir: dest }), /versão mais nova/);

    const noDb = path.join(tmp(), "nodb.zip");
    await zipOf(noDb, [["manifest.json", '{"format":"keryx-export","version":1}']]);
    await assert.rejects(stageImport({ zipFile: noDb, dataDir: dest }), /não contém o banco/);

    const badDb = path.join(tmp(), "baddb.zip");
    await zipOf(badDb, [["manifest.json", '{"format":"keryx-export","version":1}'], ["keryx.db", "not a database"]]);
    await assert.rejects(stageImport({ zipFile: badDb, dataDir: dest }), /corrompido ou não é do KERYX/);
    assert.ok(!hasPendingImport(dest));
});

test("an import never fills the disk: too many items, a huge database or no room are refused before writing", async () => {
    const dest = tmp();
    const manifest = ["manifest.json", '{"format":"keryx-export","version":1}'];
    const many = path.join(tmp(), "many.zip");
    await zipOf(many, [manifest, ["keryx.db", "x"], ["media/a.png", "a"], ["media/b.png", "b"]]);
    await assert.rejects(stageImport({ zipFile: many, dataDir: dest, maxEntries: 3 }), /itens demais/);
    assert.ok(!hasPendingImport(dest));

    const bigDb = path.join(tmp(), "bigdb.zip");
    await zipOf(bigDb, [manifest, ["keryx.db", "x".repeat(64)]]);
    await assert.rejects(stageImport({ zipFile: bigDb, dataDir: dest, maxDbBytes: 10 }), /grande demais/);
    assert.ok(!hasPendingImport(dest));

    // The disk would be left with less than the margin: nothing of it is written.
    const media = path.join(tmp(), "media.zip");
    await zipOf(media, [manifest, ["media/video.mp4", "v".repeat(5000)], ["keryx.db", "x"]]);
    await assert.rejects(stageImport({ zipFile: media, dataDir: dest, freeSpace: () => 4000, minFree: 0 }), /espaço livre/);
    assert.ok(!fs.existsSync(path.join(dest, "pending-import")), "staging removed");
});

test("a re-staged import replaces the earlier one; discard removes it", async () => {
    const source = tmp();
    const store = openAt(source);
    const zipFile = path.join(tmp(), "e.zip");
    await exportAll({ store, mediaDir: path.join(source, "media"), target: zipFile });
    store.close();
    const dest = tmp();
    await stageImport({ zipFile, dataDir: dest });
    await stageImport({ zipFile, dataDir: dest });
    assert.ok(hasPendingImport(dest));
    discardPendingImport(dest);
    assert.ok(!hasPendingImport(dest));
});

test("media is mirrored: new and changed files copied, deletions kept, odd names skipped", async () => {
    const data = tmp();
    const media = path.join(data, "media");
    fs.mkdirSync(media);
    fs.writeFileSync(path.join(media, "a.mp4"), "video a");
    fs.writeFileSync(path.join(media, "b.jpg"), "image b");
    fs.writeFileSync(path.join(media, ".hidden"), "not media");
    const dir = path.join(data, "usb");

    const first = await mirrorMedia({ mediaDir: media, dir });
    assert.deepEqual([first.files, first.copied, first.failed.length], [2, 2, 0]);
    assert.equal(fs.readFileSync(path.join(dir, "media", "a.mp4"), "utf8"), "video a");
    assert.ok(!fs.existsSync(path.join(dir, "media", ".hidden")));

    const again = await mirrorMedia({ mediaDir: media, dir });
    assert.equal(again.copied, 0, "unchanged files are not copied again");

    fs.writeFileSync(path.join(media, "b.jpg"), "image b, edited");
    fs.writeFileSync(path.join(media, "c.png"), "image c");
    fs.rmSync(path.join(media, "a.mp4"));
    const third = await mirrorMedia({ mediaDir: media, dir });
    assert.equal(third.copied, 2, "the changed one and the new one");
    assert.equal(fs.readFileSync(path.join(dir, "media", "b.jpg"), "utf8"), "image b, edited");
    assert.ok(fs.existsSync(path.join(dir, "media", "a.mp4")), "deleted in KERYX, kept in the backup");
    assert.deepEqual(mirrorStats(dir), { files: 3, bytes: "video a".length + "image b, edited".length + "image c".length });
    assert.deepEqual(fs.readdirSync(path.join(dir, "media")).filter((n) => n.endsWith(".partial")), []);

    // The daily database backups beside it are pruned as before; the mirror is not touched.
    const store = openAt(data);
    for (let d = 1; d <= 16; d += 1) runBackup({ store, dir, now: new Date(2026, 9, d, 10, 0) });
    store.close();
    assert.equal(listBackups(dir).length, 14);
    assert.equal(mirrorStats(dir).files, 3);
});

test("no media folder yet: an empty mirror, no error", async () => {
    const data = tmp();
    const r = await mirrorMedia({ mediaDir: path.join(data, "media"), dir: path.join(data, "usb") });
    assert.deepEqual([r.files, r.copied, r.failed.length], [0, 0, 0]);
    assert.deepEqual(mirrorStats(path.join(data, "usb")), { files: 0, bytes: 0 });
});

test("restoring a daily backup: the old data comes back, today's media stays, deleted media returns from the mirror", async () => {
    const data = tmp();
    const media = path.join(data, "media");
    fs.mkdirSync(media);
    const usb = path.join(data, "usb");
    let store = openAt(data);
    store.call("Song", "create", [{ title: "A" }]);
    fs.writeFileSync(path.join(media, "a.jpg"), "image a");
    runBackup({ store, dir: usb, now: new Date(2026, 9, 6, 10, 0) });
    await mirrorMedia({ mediaDir: media, dir: usb });

    // Later that week: a new song, a.jpg deleted, b.jpg added.
    store.call("Song", "create", [{ title: "B" }]);
    fs.rmSync(path.join(media, "a.jpg"));
    fs.writeFileSync(path.join(media, "b.jpg"), "image b");
    store.close();

    const staged = await stageRestore({ dataDir: data, dbFile: listBackups(usb)[0].file, mediaDir: media, mirrorDir: path.join(usb, "media") });
    assert.deepEqual(staged, { media: 2, fromBackup: 1, lostBibles: [] });
    assert.ok(hasPendingImport(data));
    confirmPendingImport(data, { kind: "restore", day: "06/10/2026" });
    const result = applyPendingImport(data);
    assert.ok(result && fs.existsSync(path.join(result.archived, "keryx.db")), "today's data kept aside");
    assert.deepEqual(fs.readdirSync(path.join(data, "media")).sort(), ["a.jpg", "b.jpg"]);
    store = openAt(data);
    assert.equal(titles(store), "A");
    store.close();
});

test("a broken backup file is refused and nothing stays staged", async () => {
    const data = tmp();
    const bad = path.join(data, "keryx-2026-10-06.db");
    fs.writeFileSync(bad, "not a database");
    await assert.rejects(stageRestore({ dataDir: data, dbFile: bad, mediaDir: path.join(data, "media") }), /corrompido/);
    assert.equal(hasPendingImport(data), false);
    assert.equal(fs.existsSync(path.join(data, "pending-import")), false);
});

// The church's preferences live on the profile (src/lib/prefs): a backup and
// Exportar → Importar carry them to the restored or other computer.
test("the profile's preferences ride backups and Exportar/Importar", async () => {
    const prefs = { bible_version: "ARA", bible_book_names: "full", import_lines: 4, console_density: "compact", console_hidden_modules: ["camadas"], prefs_version: 1 };
    const source = tmp();
    const store = openAt(source);
    store.call("User", "update", ["local", prefs]);
    const dir = path.join(source, "backups");
    const { file } = runBackup({ store, dir, now: new Date(2026, 9, 12, 9, 0) });
    const fromBackup = createStore({ file, schema, log: () => {} });
    const backed = fromBackup.call("User", "get", ["local"]);
    for (const [k, v] of Object.entries(prefs)) assert.deepEqual(backed[k], v, `backup: ${k}`);
    fromBackup.close();

    const mediaDir = path.join(source, "media");
    fs.mkdirSync(mediaDir);
    const zipFile = path.join(tmp(), "export.zip");
    await exportAll({ store, mediaDir, target: zipFile });
    store.close();
    const dest = tmp();
    await stageImport({ zipFile, dataDir: dest });
    confirmPendingImport(dest);
    applyPendingImport(dest);
    const other = openAt(dest);
    const imported = other.call("User", "get", ["local"]);
    for (const [k, v] of Object.entries(prefs)) assert.deepEqual(imported[k], v, `import: ${k}`);
    other.close();
});

test("backup settings: on unless turned off, keep 3 to 90", () => {
    assert.deepEqual(backupPrefs({}), { dir: "", enabled: true, keep: 14 });
    assert.deepEqual(backupPrefs({ dir: "E:/kx", enabled: false, keep: 30 }), { dir: "E:/kx", enabled: false, keep: 30 });
    assert.equal(normalizeKeep(1), 3);
    assert.equal(normalizeKeep(500), 90);
    assert.equal(normalizeKeep("x"), 14);
    assert.equal(normalizeKeep(null), 14);
});

test("a wrong date on the computer never costs the copy just made (DEZ-319)", () => {
    const store = { backupTo: (file) => fs.writeFileSync(file, "db") };
    const day = (y, m, d) => new Date(y, m - 1, d, 19);
    const names = (dir) => listBackups(dir).map((b) => b.name);
    const seed = (year) => {
        const dir = tmp();
        for (let d = 1; d <= 14; d += 1) runBackup({ store, dir, now: day(year, 11, d), owner: "pc1" });
        return dir;
    };
    // The clock went back (a dead battery): each new day stays, the oldest go.
    const back = seed(2026);
    assert.deepEqual(runBackup({ store, dir: back, now: day(2021, 1, 1), owner: "pc1" }).removed, ["keryx-2026-11-01-pc1.db"]);
    assert.deepEqual(runBackup({ store, dir: back, now: day(2021, 1, 2), owner: "pc1" }).removed, ["keryx-2026-11-02-pc1.db"]);
    assert.ok(["keryx-2021-01-01-pc1.db", "keryx-2021-01-02-pc1.db", "keryx-2026-11-14-pc1.db"].every((n) => names(back).includes(n)));
    assert.equal(names(back).length, 14);
    // The clock was a year ahead and somebody put it right.
    const ahead = seed(2027);
    runBackup({ store, dir: ahead, now: day(2026, 12, 21), owner: "pc1" });
    runBackup({ store, dir: ahead, now: day(2026, 12, 22), owner: "pc1" });
    assert.ok(["keryx-2026-12-21-pc1.db", "keryx-2026-12-22-pc1.db"].every((n) => names(ahead).includes(n)));
    assert.equal(names(ahead).length, 14);
    assert.deepEqual(newestFirst(listBackups(ahead), day(2026, 12, 22)).slice(0, 3).map((b) => b.day), ["2026-12-22", "2026-12-21", "2027-11-14"], "what a restore list shows first");
});

// DEZ-441: a disk where only `fits` copies of 100 bytes have room; Windows says
// ENOSPC, and VACUUM INTO says it as SQLite does (errcode 13).
const FULL = {
    windows: () => Object.assign(new Error("ENOSPC: no space left on device, write"), { code: "ENOSPC" }),
    sqlite: () => Object.assign(new Error("database or disk is full"), { code: "ERR_SQLITE_ERROR", errcode: 13 }),
};
function fullDisk(dir, fits, error) {
    const used = () => listBackups(dir).length;
    return {
        store: { backupTo: (file) => { fs.writeFileSync(file, Buffer.alloc(used() < fits ? 100 : 40)); if (used() >= fits) throw error(); } },
        freeSpace: () => Math.max(0, fits - used()) * 100,
    };
}
const seedDays = (dir, days) => {
    for (let d = 1; d <= days; d += 1) runBackup({ store: { backupTo: (file) => fs.writeFileSync(file, Buffer.alloc(100)) }, dir, now: new Date(2026, 10, d), owner: "pc1" });
};

test("a full backup disk: this computer's oldest copies give their place, one at a time (DEZ-441)", () => {
    for (const error of Object.values(FULL)) {
        const dir = tmp();
        seedDays(dir, 6);
        fs.writeFileSync(path.join(dir, "keryx-2026-01-01-outro.db"), "de outro computador");
        fs.writeFileSync(path.join(dir, "keryx-2026-01-01.db"), "sem dono");
        fs.writeFileSync(path.join(dir, "keryx-2026-11-03-pc1.db.partial"), "a luz caiu");
        fs.writeFileSync(path.join(dir, "keryx-2026-11-03-outro.db.partial"), "o outro está copiando");
        const { file, removed } = runBackup({ ...fullDisk(dir, 7, error), dir, now: new Date(2026, 10, 20), owner: "pc1" });
        assert.ok(fs.existsSync(file));
        assert.deepEqual(removed, ["keryx-2026-11-01-pc1.db", "keryx-2026-11-02-pc1.db"], "only what it took");
        assert.ok(fs.existsSync(path.join(dir, "keryx-2026-01-01-outro.db")) && fs.existsSync(path.join(dir, "keryx-2026-01-01.db")));
        assert.deepEqual(fs.readdirSync(dir).filter((n) => n.endsWith(".partial")), ["keryx-2026-11-03-outro.db.partial"], "only its own leftovers");
    }
});

test("a full disk never costs the newest copy, nor old ones that would not make the room (DEZ-441)", () => {
    const dir = tmp();
    seedDays(dir, 4);
    assert.throws(() => runBackup({ ...fullDisk(dir, 1, FULL.sqlite), dir, now: new Date(2026, 10, 20), owner: "pc1" }), /disk is full/);
    assert.deepEqual(listBackups(dir).map((b) => b.day), ["2026-11-04"], "the last good copy stays");

    const other = tmp();
    seedDays(other, 4);
    assert.throws(() => runBackup({ ...fullDisk(other, 0, FULL.windows), need: 5000, dir: other, now: new Date(2026, 10, 20), owner: "pc1" }), /ENOSPC/);
    assert.equal(listBackups(other).length, 4, "nothing deleted for a copy that would not fit anyway");
    // Room to spare, or a share that does not say how much: not the old copies' fault.
    for (const freeSpace of [() => 1e12, () => Infinity]) {
        assert.throws(() => runBackup({ ...fullDisk(other, 0, FULL.sqlite), freeSpace, need: 100, dir: other, now: new Date(2026, 10, 20), owner: "pc1" }), /disk is full/);
        assert.equal(listBackups(other).length, 4, "nothing deleted when it cannot help");
    }
    assert.throws(() => runBackup({ store: { backupTo: () => { throw new Error("EIO"); } }, dir: other, now: new Date(2026, 10, 20), owner: "pc1" }), /EIO/);
    assert.equal(listBackups(other).length, 4, "another error deletes nothing");
});

test("the media mirror leaves room for the database's next copies (DEZ-441)", async () => {
    const mediaDir = path.join(tmp(), "media");
    fs.mkdirSync(mediaDir);
    for (const [n, size] of [["a.mp4", 300], ["b.mp4", 500], ["c.jpg", 100]]) fs.writeFileSync(path.join(mediaDir, n), Buffer.alloc(size));
    const dir = tmp();
    const used = () => (fs.existsSync(path.join(dir, "media")) ? fs.readdirSync(path.join(dir, "media")).reduce((n, f) => n + fs.statSync(path.join(dir, "media", f)).size, 0) : 0);
    const out = await mirrorMedia({ mediaDir, dir, reserve: 250, freeSpace: () => 1000 - used() });
    assert.equal(out.copied, 2);
    assert.deepEqual(out.failed.map((f) => f.name), ["b.mp4"]);
    assert.ok(1000 - used() >= 250);
});

test("fewer kept: the oldest go at the next backup", () => {
    const data = tmp();
    const store = openAt(data);
    const dir = path.join(data, "backups");
    for (let d = 1; d <= 6; d++) runBackup({ store, dir, now: new Date(2026, 9, d, 10, 0) });
    assert.equal(listBackups(dir).length, 6);
    runBackup({ store, dir, now: new Date(2026, 9, 7, 10, 0), keep: 3 });
    assert.deepEqual(listBackups(dir).map((b) => b.name), ["keryx-2026-10-07.db", "keryx-2026-10-06.db", "keryx-2026-10-05.db"]);
    store.close();
});

// The sync id is the computer's (docs/desktop-architecture.md §8b): an export
// imported elsewhere, or a backup restored there, must not bring it along.
test("an imported or restored database keeps this computer's sync id, or gets a new one", async () => {
    const source = tmp();
    const store = openAt(source);
    store.call("Song", "create", [{ title: "Da outra igreja" }]);
    const sourceId = store.pcId;
    const zipFile = path.join(tmp(), "export.zip");
    await exportAll({ store, mediaDir: path.join(source, "media"), target: zipFile });
    store.close();

    const dest = tmp();
    const before = openAt(dest);
    const destId = before.pcId;
    before.close();
    await stageImport({ zipFile, dataDir: dest });
    confirmPendingImport(dest);
    assert.equal(applyPendingImport(dest).pcId, "kept");
    const after = openAt(dest);
    assert.equal(after.pcId, destId);
    assert.equal(titles(after), "Da outra igreja");
    after.close();

    const empty = tmp();
    await stageImport({ zipFile, dataDir: empty });
    confirmPendingImport(empty);
    assert.equal(applyPendingImport(empty).pcId, "new");
    const fresh = openAt(empty);
    assert.notEqual(fresh.pcId, sourceId);
    fresh.close();
});

// DEZ-037: only what the operator said yes to is swapped in. A church with
// "Antiga" on its computer and an export holding "Importada".
async function stagedImport() {
    const source = tmp();
    const s = openAt(source);
    s.call("Song", "create", [{ title: "Importada" }]);
    fs.mkdirSync(path.join(source, "media"));
    fs.writeFileSync(path.join(source, "media", "nova.png"), "nova");
    const zipFile = path.join(tmp(), "e.zip");
    await exportAll({ store: s, mediaDir: path.join(source, "media"), target: zipFile });
    s.close();
    const dest = tmp();
    const old = openAt(dest);
    old.call("Song", "create", [{ title: "Antiga" }]);
    old.close();
    fs.mkdirSync(path.join(dest, "media"));
    fs.writeFileSync(path.join(dest, "media", "old.png"), "old");
    await stageImport({ zipFile, dataDir: dest });
    return dest;
}
const songsOf = (dir) => {
    const store = openAt(dir);
    const list = titles(store);
    store.close();
    return list;
};

test("staging nobody confirmed is thrown away at the next launch, and the live data stays", async () => {
    const dest = await stagedImport();
    assert.equal(applyPendingImport(dest), null);
    assert.equal(fs.existsSync(path.join(dest, "pending-import")), false, "the leftover is gone");
    assert.equal(songsOf(dest), "Antiga");
    assert.deepEqual(fs.readdirSync(path.join(dest, "media")), ["old.png"]);
    assert.deepEqual(fs.readdirSync(dest).filter((n) => n.startsWith("before-import")), []);
});

test("the operator's yes carries what they answered, and is written whole", async () => {
    const dest = await stagedImport();
    confirmPendingImport(dest, { kind: "restore", day: "02/11/2026", sync: "leave" });
    const applied = applyPendingImport(dest);
    assert.deepEqual([applied.kind, applied.day, applied.sync, applied.pcId], ["restore", "02/11/2026", "leave", "kept"]);
    assert.equal(songsOf(dest), "Importada");

    const half = await stagedImport();
    fs.writeFileSync(path.join(half, "pending-import", "confirmed.json"), "{\"kind\":");
    assert.equal(applyPendingImport(half), null, "an answer cut short is no answer");
    assert.equal(songsOf(half), "Antiga");
});

test("a staged database that is not whole is never swapped in", async () => {
    const dest = await stagedImport();
    confirmPendingImport(dest, { kind: "import" });
    const staged = path.join(dest, "pending-import", "keryx.db");
    fs.truncateSync(staged, Math.floor(fs.statSync(staged).size / 3));
    assert.throws(() => applyPendingImport(dest), /corrompido/);
    assert.equal(songsOf(dest), "Antiga");
    assert.equal(fs.existsSync(path.join(dest, "pending-import")), false);
    assert.equal(applyPendingImport(dest), null);
});

test("a swap that failed is over: the next launch keeps what was written since", async () => {
    const dest = await stagedImport();
    confirmPendingImport(dest, { kind: "import" });
    fs.rmSync(path.join(dest, "pending-import", "media"), { recursive: true });
    assert.throws(() => applyPendingImport(dest), /ENOENT/);
    const store = openAt(dest);
    store.call("Song", "create", [{ title: "Da semana" }]);
    store.close();
    assert.equal(applyPendingImport(dest), null);
    assert.equal(songsOf(dest), "Antiga,Da semana");
    assert.deepEqual(fs.readdirSync(path.join(dest, "media")), ["old.png"]);
});

// The renames of a swap, done one by one as the disk kept them when the power
// went: whatever the last one was, the next launch ends the swap.
const swapCutAt = async (steps, older = null) => {
    const dest = await stagedImport();
    if (older) {
        fs.mkdirSync(path.join(dest, older));
        openAt(path.join(dest, older)).close();
    }
    const live = openAt(dest);
    const { pcId } = live;
    live.close();
    confirmPendingImport(dest, { kind: "restore", sync: "all" });
    const folder = path.join(dest, `before-import-${timeStamp(new Date())}`);
    const pending = path.join(dest, "pending-import");
    fs.mkdirSync(folder);
    for (const [from, to] of [[dest, folder, "media"], [dest, folder, "keryx.db"], [pending, dest, "keryx.db"], [pending, dest, "media"]].slice(0, steps).map(([a, b, n]) => [path.join(a, n), path.join(b, n)])) fs.renameSync(from, to);
    return { dest, folder, pcId };
};

test("a power cut in the middle of the swap: the next launch goes on from there, nothing lost", async () => {
    for (const steps of [0, 1, 2, 3, 4]) {
        const { dest, folder, pcId } = await swapCutAt(steps);
        const applied = applyPendingImport(dest);
        assert.deepEqual([applied.archived, applied.pcId, applied.sync], [folder, "kept", "all"], `after ${steps}`);
        const store = openAt(dest);
        assert.deepEqual([titles(store), store.pcId], ["Importada", pcId], `after ${steps}: this computer is still itself`);
        store.close();
        assert.deepEqual(fs.readdirSync(path.join(dest, "media")), ["nova.png"], `after ${steps}`);
        assert.equal(songsOf(folder), "Antiga", `after ${steps}: the old data is in one folder`);
        assert.deepEqual(fs.readdirSync(path.join(folder, "media")), ["old.png"], `after ${steps}`);
        assert.equal(applyPendingImport(dest), null);
    }
});

// Up to 0.2.39 the folder was named in UTC, three hours ahead of Brazil: the
// one of an import made that same evening is named later than this swap's.
test("a power cut in the middle of the swap: an older import's folder is never taken for this one's (DEZ-327)", async () => {
    const older = "before-import-29991231-235959";
    for (const steps of [1, 2, 3, 4]) {
        const { dest, folder } = await swapCutAt(steps, older);
        assert.equal(applyPendingImport(dest).archived, folder, `after ${steps}`);
        assert.deepEqual([songsOf(dest), songsOf(folder), songsOf(path.join(dest, older))], ["Importada", "Antiga", ""], `after ${steps}`);
    }
});

test("a swap that goes on after a power cut and fails puts all the old data back, and never moves over it", async () => {
    const { dest, folder } = await swapCutAt(3);
    const { renameSync } = fs;
    fs.renameSync = (from, to) => {
        if (from === path.join(dest, "pending-import", "media")) throw Object.assign(new Error("EBUSY: resource busy"), { code: "EBUSY" });
        return renameSync(from, to);
    };
    try {
        assert.throws(() => applyPendingImport(dest, new Date(), { wait: () => {} }), (err) => /Outro programa/.test(err.message) && !err.archived);
    } finally {
        fs.renameSync = renameSync;
    }
    assert.equal(songsOf(dest), "Antiga");
    assert.deepEqual(fs.readdirSync(path.join(dest, "media")), ["old.png"]);
    assert.equal(fs.existsSync(folder), false);

    // KERYX opened meanwhile and has a database of its own here.
    const other = await swapCutAt(2);
    openAt(other.dest).close();
    const { archived } = applyPendingImport(other.dest, new Date(Date.now() + 5000));
    assert.notEqual(archived, other.folder);
    assert.equal(songsOf(other.folder), "Antiga", "what was set aside stays as it was");
    assert.equal(songsOf(other.dest), "Importada");
});

test("a file held for a moment (antivirus, Explorer) does not cost the import", async () => {
    const dest = await stagedImport();
    confirmPendingImport(dest, { kind: "import" });
    const { renameSync } = fs;
    let held = 3;
    let waits = 0;
    fs.renameSync = (from, to) => {
        if (path.basename(from) === "media" && held-- > 0) throw Object.assign(new Error("EPERM: operation not permitted, rename"), { code: "EPERM" });
        return renameSync(from, to);
    };
    try {
        assert.ok(applyPendingImport(dest, new Date(), { wait: () => { waits += 1; } }));
    } finally {
        fs.renameSync = renameSync;
    }
    assert.equal(waits, 3);
    assert.equal(songsOf(dest), "Importada");
    assert.deepEqual(fs.readdirSync(path.join(dest, "media")), ["nova.png"]);
});

test("what the operator reads after the restart: done and where the old data is, or that nothing changed", () => {
    const archived = path.join("C:/KERYX", "before-import-20261222-100000");
    assert.deepEqual(importWords({ archived, kind: "restore", day: "02/11/2026" }), { title: "Backup de 02/11/2026 restaurado", body: "Os dados de antes estão na pasta “before-import-20261222-100000”, dentro da pasta de dados." });
    assert.equal(importWords({ archived, kind: "import" }).title, "Importação concluída");
    assert.equal(importWords({ error: "X", archived: null }).body, "Os dados anteriores foram mantidos. Para tentar de novo, faça a importação ou a restauração outra vez.\n\nX");
    assert.match(importWords({ error: "X", archived }).body, /before-import-20261222-100000/);
});

// DEZ-042: a database whose latest changes are still in its -wal, as a KERYX
// that died (or an app.exit) leaves it: "no wal" is only in the second file.
function withWal(dir) {
    fs.mkdirSync(dir, { recursive: true });
    const src = tmp();
    const store = openAt(src);
    store.call("Song", "create", [{ title: "antes" }]);
    store.close();
    const db = new DatabaseSync(path.join(src, "keryx.db"));
    db.exec("PRAGMA journal_mode = WAL; PRAGMA wal_autocheckpoint = 0; INSERT INTO song (id, title) VALUES ('w1', 'no wal')");
    for (const n of ["keryx.db", "keryx.db-wal"]) fs.copyFileSync(path.join(src, n), path.join(dir, n));
    db.close();
    return path.join(dir, "keryx.db");
}

test("restoring a copy with its -wal beside it brings the latest changes too", async () => {
    const dbFile = withWal(path.join(tmp(), "before-import-copia"));
    const data = tmp();
    await stageRestore({ dataDir: data, dbFile, mediaDir: path.join(data, "media") });
    confirmPendingImport(data, { kind: "restore" });
    applyPendingImport(data);
    assert.equal(songsOf(data), "antes,no wal");
});

test("the data set aside is whole in its keryx.db alone", async () => {
    const dest = await stagedImport();
    for (const n of fs.readdirSync(dest).filter((x) => x.startsWith("keryx.db"))) fs.rmSync(path.join(dest, n));
    withWal(dest);
    confirmPendingImport(dest);
    const { archived } = applyPendingImport(dest);
    const alone = tmp();
    fs.copyFileSync(path.join(archived, "keryx.db"), path.join(alone, "keryx.db"));
    assert.equal(songsOf(alone), "antes,no wal");
    assert.equal(songsOf(dest), "Importada");
});

test("a live database that will not open does not stop the restore, and is kept as it is", async () => {
    const dest = await stagedImport();
    fs.writeFileSync(path.join(dest, "keryx.db"), "estragado");
    confirmPendingImport(dest, { kind: "restore" });
    const { archived } = applyPendingImport(dest);
    assert.equal(fs.readFileSync(path.join(archived, "keryx.db"), "utf8"), "estragado");
    assert.equal(songsOf(dest), "Importada");
});

test("a backup marked read-only (a CD, a protected copy) restores, and KERYX opens on it", async () => {
    const source = tmp();
    const store = openAt(source);
    store.call("Song", "create", [{ title: "Do CD" }]);
    const { file } = runBackup({ store, dir: path.join(source, "cd"), now: new Date(2026, 10, 2) });
    store.close();
    fs.chmodSync(file, 0o444);
    const data = tmp();
    await stageRestore({ dataDir: data, dbFile: file, mediaDir: path.join(data, "media") });
    confirmPendingImport(data, { kind: "restore" });
    applyPendingImport(data);
    assert.equal(songsOf(data), "Do CD");
    fs.chmodSync(file, 0o666);
});

// DEZ-044: a promise that never settles fails the test instead of hanging it.
const within = (promise, ms = 8000) => {
    let timer;
    return Promise.race([promise, new Promise((_, no) => { timer = setTimeout(() => no(new Error("ainda esperando")), ms); })]).finally(() => clearTimeout(timer));
};

test("Exportar tudo leaves out a media file it cannot read, says which, and finishes", async () => {
    const source = tmp();
    const store = openAt(source);
    const mediaDir = path.join(source, "media");
    fs.mkdirSync(mediaDir);
    fs.writeFileSync(path.join(mediaDir, "bom.mp4"), "bom");
    fs.writeFileSync(path.join(mediaDir, "ruim.mp4"), Buffer.alloc(200000, 1));
    const zipFile = path.join(source, "tudo.zip");
    // Deleted (or moved, or held) right after the export starts.
    const run = exportAll({ store, mediaDir, target: zipFile });
    fs.rmSync(path.join(mediaDir, "ruim.mp4"));
    const out = await within(run);
    assert.deepEqual([out.media, out.left], [1, ["ruim.mp4"]]);
    assert.deepEqual(fs.readdirSync(source).filter((n) => n.includes("partial")), []);
    const dest = tmp();
    const { media, manifest } = await stageImport({ zipFile, dataDir: dest });
    assert.equal(media, 1);
    assert.deepEqual(manifest.left, ["ruim.mp4"]);
    store.close();
});

test("a media file that stops being readable half-way is left out too", async () => {
    const source = tmp();
    const store = openAt(source);
    const mediaDir = path.join(source, "media");
    fs.mkdirSync(mediaDir);
    fs.writeFileSync(path.join(mediaDir, "bom.mp4"), "bom");
    fs.writeFileSync(path.join(mediaDir, "setor.mp4"), Buffer.alloc(200000, 1));
    const zipFile = path.join(source, "tudo.zip");
    // A bad sector: the file opens, the read fails.
    const { createReadStream } = fs;
    fs.createReadStream = (file, ...rest) => {
        const stream = createReadStream(file, ...rest);
        if (String(file).endsWith("setor.mp4")) stream.once("data", () => stream.destroy(Object.assign(new Error("EIO: i/o error, read"), { code: "EIO" })));
        return stream;
    };
    try {
        const out = await within(exportAll({ store, mediaDir, target: zipFile }));
        assert.deepEqual([out.media, out.left], [1, ["setor.mp4"]]);
    } finally {
        fs.createReadStream = createReadStream;
    }
    assert.equal((await stageImport({ zipFile, dataDir: tmp() })).media, 1);
    assert.deepEqual(fs.readdirSync(source).filter((n) => n.includes("partial")), []);
    store.close();
});

test("a copy prepared off the main thread takes the day's place; a leftover of one is cleaned (PERF-007)", async () => {
    const data = tmp();
    const store = openAt(data);
    store.call("Song", "create", [{ title: "Hino" }]);
    const dir = path.join(data, "backups");
    const now = new Date(2026, 10, 2);
    const prepared = await prepareBackup({ from: path.join(data, "keryx.db"), dir, owner: "pc1", now });
    assert.equal(listBackups(dir).length, 0, "not a backup until it is whole and in place");
    fs.writeFileSync(path.join(dir, "keryx-2026-11-01-pc1.db.bg.partial"), "a luz caiu");
    const { file } = runBackup({ store: { backupTo: () => assert.fail("already copied") }, dir, owner: "pc1", now, prepared });
    assert.deepEqual(fs.readdirSync(dir), [path.basename(file)]);
    const copy = new DatabaseSync(file, { readOnly: true });
    assert.equal(copy.prepare("SELECT title FROM song").get().title, "Hino");
    copy.close();
    const logged = [];
    assert.equal(await prepareBackup({ from: path.join(data, "nada.db"), dir, owner: "pc1", now, log: (m) => logged.push(m) }), null);
    assert.equal(logged.length, 1);
    assert.equal(await prepareBackup({ from: path.join(data, "keryx.db"), dir, owner: "pc1", now, timeout: 0, log: (m) => logged.push(m) }), null);
    assert.match(logged[1], /não começou/);
    assert.deepEqual(fs.readdirSync(dir), [path.basename(file)]);
    store.close();
});

test("a slow pen drive's copy is waited for, never thrown away and made again on the main thread", async () => {
    const dir = tmp();
    const logged = [];
    // Longer than the limit, which is only for the thread to start.
    const copy = `Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 2000);
require("node:fs").writeFileSync(require("node:worker_threads").workerData.to, "devagar");`;
    const file = await prepareBackup({ from: "x", dir, owner: "pc1", timeout: 1500, copy, log: (m) => logged.push(m) });
    assert.deepEqual(logged, []);
    assert.equal(fs.readFileSync(file, "utf8"), "devagar");
});
