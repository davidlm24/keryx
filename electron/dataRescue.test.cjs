const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");
const { createStore } = require("./db/store.cjs");
const schema = require("./db/schema.json");
const { runBackup, listBackups } = require("./backup.cjs");
const { hasPendingImport, importWords } = require("./archive.cjs");
const { biblesFile } = require("./backupBibles.cjs");
const { writeEdition, installedVersions } = require("./bibleWrite.cjs");
const { openOrRescue, rescueBackups, rescueQuestion, whenOf, powerCut, looksWhole } = require("./dataRescue.cjs");

const NOW = new Date(2026, 11, 22, 9, 30); // a Tuesday
const day = (d, h = 22, m = 14) => new Date(2026, 11, d, h, m);

// A church with a song of each day it was backed up, the newest one last;
// `usb`: its folder on the pen drive.
function church(t, days = [18, 19]) {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "keryx-rescue-"));
    t.after(() => fs.rmSync(dataDir, { recursive: true, force: true, maxRetries: 5 }));
    const mediaDir = path.join(dataDir, "media");
    const usb = path.join(dataDir, "pendrive");
    fs.mkdirSync(mediaDir);
    fs.writeFileSync(path.join(mediaDir, "clip.mp4"), "clip");
    const file = path.join(dataDir, "keryx.db");
    const open = () => createStore({ file, schema, log: () => {} });
    const store = open();
    const { pcId } = store;
    for (const d of days) {
        store.call("Song", "create", [{ title: `Hino ${d}` }]);
        const { file: made } = runBackup({ store, dir: usb, now: day(d), owner: pcId });
        fs.utimesSync(made, day(d), day(d));
    }
    store.call("Song", "create", [{ title: "Hino de hoje" }]);
    store.close();
    const asked = [];
    const run = (answers, over = {}) => openOrRescue({
        open, dataDir, mediaDir, dirs: [usb, path.join(dataDir, "backups")], now: () => NOW,
        ask: async (q) => { asked.push(q); return answers.shift(); }, ...over,
    });
    const asides = () => fs.readdirSync(dataDir).filter((n) => n.startsWith("before-import-"));
    return { dataDir, mediaDir, usb, file, pcId, open, run, asked, asides };
}
const songs = (store) => store.call("Song", "list", []).map((s) => s.title).sort();
const cut = (file) => fs.truncateSync(file, Math.floor(fs.statSync(file).size / 2));

test("a database that will not open lets go of its file", (t) => {
    const f = church(t);
    cut(f.file);
    assert.throws(() => f.open(), /malformed/);
    // Windows never moves an open file (EBUSY).
    fs.renameSync(f.file, `${f.file}.moved`);
});

test("a healthy database opens with no question", async (t) => {
    const f = church(t);
    const { store, restored } = await f.run([]);
    assert.equal(restored, null);
    assert.equal(songs(store).length, 3);
    store.close();
    assert.deepEqual(f.asked, []);
});

test("a damaged one: Restaurar brings the newest backup in, this computer still itself, the damaged file kept", async (t) => {
    const f = church(t);
    cut(f.file);
    const bad = fs.statSync(f.file).size;
    const { store, restored } = await f.run([0]);
    assert.deepEqual(f.asked, [{
        type: "warning",
        title: "KERYX",
        message: "Os dados do KERYX não abriram",
        detail: "Restaurar o backup de sábado, 19 de dezembro, 22:14? O arquivo com problema fica guardado na pasta de dados.",
        buttons: ["Restaurar", "Abrir a pasta de dados", "Sair"],
        defaultId: 0,
        cancelId: 2,
        noLink: true,
    }]);
    assert.deepEqual(songs(store), ["Hino 18", "Hino 19"]);
    assert.equal(store.pcId, f.pcId, "the sync and the backups go on as this computer");
    store.close();
    const [aside] = f.asides();
    assert.equal(fs.statSync(path.join(f.dataDir, aside, "keryx.db")).size, bad, "as it was");
    assert.equal(fs.readFileSync(path.join(f.mediaDir, "clip.mp4"), "utf8"), "clip");
    assert.equal(importWords(restored).title, "Backup de 19/12/2026 restaurado");
    assert.equal(hasPendingImport(f.dataDir), false);
});

test("a file that is no database at all, and one the power left empty", async (t) => {
    for (const spoil of [(file) => fs.writeFileSync(file, "x".repeat(20000)), (file) => fs.writeFileSync(file, "")]) {
        const f = church(t);
        spoil(f.file);
        const { store } = await f.run([0]);
        assert.deepEqual(songs(store), ["Hino 18", "Hino 19"]);
        assert.equal(store.pcId, f.pcId);
        store.close();
    }
});

test("the newest backup does not open either: the one before it is the one offered", async (t) => {
    const f = church(t);
    cut(f.file);
    cut(listBackups(f.usb)[0].file);
    const { store } = await f.run([0]);
    assert.match(f.asked[0].detail, /sexta-feira, 18 de dezembro, 22:14/);
    assert.deepEqual(songs(store), ["Hino 18"]);
    store.close();
});

test("Abrir a pasta de dados keeps the question; Sair touches nothing", async (t) => {
    const f = church(t);
    cut(f.file);
    let shown = 0;
    const was = fs.readFileSync(f.file);
    assert.equal(await f.run([1, 1, 2], { showFolder: () => { shown += 1; } }), null);
    assert.equal(shown, 2);
    assert.equal(f.asked.length, 3);
    assert.deepEqual(fs.readFileSync(f.file), was);
    assert.deepEqual(f.asides(), []);
    assert.equal(hasPendingImport(f.dataDir), false, "the next start asks again");
});

test("no backup that opens: what the opening said, as before", async (t) => {
    const f = church(t, []);
    cut(f.file);
    await assert.rejects(f.run([0]), /malformed/);
    assert.deepEqual(f.asked, []);
});

test("a trouble that is not a damage never offers to go back to a backup", async (t) => {
    const f = church(t);
    const busy = Object.assign(new Error("database is locked"), { code: "ERR_SQLITE_ERROR", errcode: 5 });
    await assert.rejects(f.run([0], { open: () => { throw busy; } }), /locked/);
    assert.deepEqual(f.asked, []);
});

// The day's copy has the Bíblias in a file beside it (backupBibles.cjs), and a
// restore takes them first from the database it replaces: never from this one,
// which may read half an edition with no error.
test("the Bíblias of a rescued day come from the file beside the copies, never from the damaged database", async (t) => {
    const f = church(t, []);
    let store = f.open();
    store.call("Song", "create", [{ title: "Hino" }]);
    await writeEdition(store, "NVI", Array.from({ length: 1200 }, (_, i) => ({ id: `NVI-${i}`, version: "NVI", book: "João", chapter: 1 + (i % 50), verse: 1 + Math.floor(i / 50), text: `verso ${i}` })));
    assert.equal(runBackup({ store, dir: f.usb, from: f.file, now: day(19), owner: f.pcId }).whole, "");
    // What is left of the edition here: still read, and not whole.
    store.close();
    const live = new DatabaseSync(f.file);
    live.exec("DELETE FROM bible_verse WHERE verse > 3");
    live.close();
    const damaged = Object.assign(new Error("database disk image is malformed"), { code: "ERR_SQLITE_ERROR", errcode: 11 });
    let opened = 0;
    const open = () => { if (!opened++) throw damaged; return f.open(); };
    ({ store } = await f.run([0], { open }));
    assert.doesNotMatch(f.asked[0].detail, /Bíblia/, "none was left behind");
    assert.deepEqual(installedVersions(store), { NVI: 1200 });
    store.close();

    // The day's copy alone (its file of the Bíblias gone): the question says it.
    fs.rmSync(biblesFile(f.usb, f.pcId));
    opened = 0;
    ({ store } = await f.run([0], { open, now: () => new Date(NOW.getTime() + 60e3) }));
    assert.match(f.asked[1].detail, /fica guardado na pasta de dados\.\n\n1 Bíblia não está junto deste backup \(NVI\)\. Instale de novo depois/);
    assert.deepEqual(installedVersions(store), {});
    assert.deepEqual(songs(store), ["Hino", "Hino de hoje"]);
    store.close();
});

// A page of a table damaged: the database opens, and the first list throws.
test("after the power went the pages are looked at; a database only damaged inside is offered too", async (t) => {
    const f = church(t);
    const bytes = fs.readFileSync(f.file);
    bytes.fill(0x5a, 4096 * 3, bytes.length - 4096);
    fs.writeFileSync(f.file, bytes);
    assert.equal(looksWhole(f.file), false);
    const off = { marker: { aliveAt: NOW.getTime() - 3600e3 }, uptimeMs: 60e3 };
    const { store } = await f.run([0], off);
    assert.equal(f.asked.length, 1);
    assert.deepEqual(songs(store), ["Hino 18", "Hino 19"]);
    store.close();
    // Whole: no question, and the wait is only the look.
    const g = church(t);
    (await g.run([], off)).store.close();
    assert.deepEqual(g.asked, []);
});

test("the look is for a computer that went down, not for a KERYX that died alone", () => {
    const now = NOW.getTime();
    assert.equal(powerCut(null, now, 60e3), false, "it closed normally");
    assert.equal(powerCut({ aliveAt: now - 10e3 }, now, 3 * 3600e3), false, "Windows is up since before: the screens come back at once");
    assert.equal(powerCut({ aliveAt: now - 3600e3 }, now, 60e3), true);
    assert.equal(powerCut({ aliveAt: now + 3600e3 }, now, 60e3), true, "a dead battery's clock");
});

test("whose backup: this computer's first, the unnamed ones next, another computer's last and said", (t) => {
    const f = church(t, [17]);
    const put = (dir, name, d) => {
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(path.join(dir, name), "x");
        fs.utimesSync(path.join(dir, name), day(d), day(d));
    };
    const own = path.join(f.dataDir, "backups");
    put(f.usb, "keryx-2026-12-20-outro.db", 20);
    put(f.usb, "keryx-2026-12-19.db", 19);
    put(own, `keryx-2026-12-18-${f.pcId}.db`, 18);
    const list = rescueBackups([f.usb, own], null, NOW);
    assert.deepEqual(list.map((b) => [b.day, b.other]), [["2026-12-18", false], ["2026-12-17", false], ["2026-12-19", false], ["2026-12-20", true]]);
    assert.ok(list.every((b) => b.pcId === f.pcId), "the default folder says whose this computer is");
    assert.equal(list[0].mirrorDir, path.join(own, "media"));
    assert.match(rescueQuestion(list[3], NOW).detail, /^Restaurar o backup de domingo, 20 de dezembro, 22:14, feito em outro computador\?/);
    // Two computers on one pen drive and nothing here to say which this is: a new id, never one of theirs.
    put(f.usb, "keryx-2026-12-16-terceiro.db", 16);
    const unsure = rescueBackups([f.usb, path.join(f.dataDir, "nada")], null, NOW);
    assert.deepEqual(unsure.map((b) => [b.day, b.pcId, b.other]), [["2026-12-20", null, false], ["2026-12-19", null, false], ["2026-12-17", null, false], ["2026-12-16", null, false]]);
});

test("the day in words: the hour only when the file is of that day, the year when it is another", () => {
    const b = { day: "2026-12-19", modified: day(19, 8, 5).toISOString() };
    assert.equal(whenOf(b, NOW), "sábado, 19 de dezembro, 08:05");
    assert.equal(whenOf({ ...b, modified: day(21).toISOString() }, NOW), "sábado, 19 de dezembro", "copied on another day");
    assert.equal(whenOf(b, new Date(2027, 0, 3)), "sábado, 19 de dezembro de 2026, 08:05");
});

// The wiring main.cjs does, where no test can run it.
test("main tells the sync of a rescue before any pass", () => {
    const main = fs.readFileSync(path.join(__dirname, "main.cjs"), "utf8");
    const told = main.indexOf("if (rescued) sync.afterRescue();");
    assert.ok(told > main.indexOf("sync = createSyncControl("));
    assert.ok(told < main.indexOf("sync.start("), "syncControl.test.cjs has what it does");
});
