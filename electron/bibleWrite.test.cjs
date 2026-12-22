// An edition gets into the store in turns, whole or nothing (the audit's
// DEZ-187 and DEZ-091): bibleWrite.cjs, through the installers that use it.
const test = require("node:test");
const assert = require("node:assert/strict");
const { createStore } = require("./db/store.cjs");
const schema = require("./db/schema.json");
const { BOOK_NAMES, installFromSource, installFromJson, installedVersions, createOwnInstaller, ownEditions, verseId } = require("./bible.cjs");
const { recoverInstalls, installedSiglas, SLICE, DROP_SLICE } = require("./bibleWrite.cjs");

const fresh = () => createStore({ file: ":memory:", schema, log: () => {} });
// 66 books × 4 chapters × 30 verses; `books`: only those (1–66).
function fakeJson(word, { chapters = 4, perChapter = 30, books = null } = {}) {
    const out = [];
    for (let book = 1; book <= 66; book++) {
        if (books && !books.includes(book)) continue;
        for (let chapter = 1; chapter <= chapters; chapter++) for (let verse = 1; verse <= perChapter; verse++) out.push({ book, chapter, verse, text: `${word} ${book} ${chapter}:${verse}` });
    }
    return JSON.stringify(out);
}
const WHOLE = 66 * 4 * 80;
const whole = (word) => fakeJson(word, { perChapter: 80 });
const answer = (text) => async () => ({ ok: true, status: 200, text: async () => text });
const first = (s, v, b = 0) => s.call("BibleVerse", "get", [verseId(v, b, 1, 1)]).text;

// The store as the installer sees it: every write notes the turn of the event
// loop it ran in and the rows it touched; `failAt`: that write throws (a full
// disk, or a KERYX that closed), and with `dead` every one after it too.
function watched(store, { failAt = Infinity, dead = false } = {}) {
    const writes = [];
    let turn = 0, on = true;
    const tick = () => { turn += 1; if (on) setImmediate(tick).unref(); };
    setImmediate(tick).unref();
    const wrap = (name) => (...args) => {
        const n = writes.length + 1;
        writes.push({ name, turn, rows: 0 });
        if (n === failAt || (dead && n > failAt)) throw new Error("database or disk is full");
        const r = store[name](...args);
        writes.at(-1).rows = Number(r) || 0;
        return r;
    };
    return { store: { ...store, importRows: wrap("importRows"), dropRows: wrap("dropRows"), swapRows: wrap("swapRows") }, writes, stop: () => { on = false; } };
}

test("an install never holds the main process: small writes, a turn of the loop between them", async () => {
    const s = fresh();
    const w = watched(s);
    await installFromSource(w.store, "NVI", answer(whole("um")));
    await installFromSource(w.store, "NVI", answer(whole("dois")));
    w.stop();
    assert.equal(installedVersions(s).NVI, WHOLE);
    assert.equal(first(s, "NVI"), "dois 1 1:1");
    const most = Math.max(...w.writes.map((x) => x.rows));
    assert.ok(most <= Math.max(SLICE, DROP_SLICE), `no write takes the whole edition (the longest: ${most} rows)`);
    const together = w.writes.filter((x, i) => i && x.rows && w.writes[i - 1].rows && x.turn === w.writes[i - 1].turn);
    assert.equal(together.length, 0, "two writes never share a turn");
});

test("a reinstall that fails leaves the edition that worked, whole", async () => {
    const s = fresh();
    await installFromSource(s, "NVI", answer(whole("velha")));
    const w = watched(s, { failAt: 20 });
    await assert.rejects(installFromSource(w.store, "NVI", answer(whole("nova"))), /disk is full/);
    w.stop();
    assert.deepEqual(installedVersions(s), { NVI: WHOLE });
    assert.equal(first(s, "NVI"), "velha 1 1:1");
    assert.deepEqual(s.countBy("BibleVerse", "version"), { NVI: WHOLE }, "nothing of the new one stays behind");
});

test("a disk with no room is said in pt-BR, as every other write of the store", async () => {
    const s = fresh();
    const refuses = { ...s, importRows: () => { throw Object.assign(new Error("database or disk is full"), { code: "ERR_SQLITE_ERROR", errcode: 13 }); } };
    await assert.rejects(installFromSource(refuses, "NVI", answer(whole("um"))), (err) => err.status === 507 && /^Falta espaço no disco/.test(err.message));
    assert.deepEqual(installedVersions(s), {});
});

test("KERYX closed in the middle: a part of an edition is never one, and the next launch clears it", async () => {
    const s = fresh();
    const w = watched(s, { failAt: 20, dead: true });
    await assert.rejects(installFromSource(w.store, "ARA", async () => ({ ok: true, status: 200, arrayBuffer: async () => Buffer.from(whole("nova")) })));
    w.stop();
    assert.deepEqual(installedVersions(s), {}, "the setup still sees it as missing, and downloads it again");
    assert.ok(Object.keys(s.countBy("BibleVerse", "version")).length, "what was written waits for the next launch");
    await recoverInstalls(s);
    assert.deepEqual(s.countBy("BibleVerse", "version"), {});
});

test("closed while the books were changing places: the next launch finishes the new edition", async () => {
    const s = fresh();
    await installFromSource(s, "NVI", answer(whole("velha")));
    // Past the staging writes, ten books into the swap.
    const w = watched(s, { failAt: Math.ceil(WHOLE / SLICE) + 12, dead: true });
    await assert.rejects(installFromSource(w.store, "NVI", answer(whole("nova"))));
    w.stop();
    assert.equal(first(s, "NVI", 0), "nova 1 1:1");
    assert.equal(first(s, "NVI", 65), "velha 66 1:1");
    await recoverInstalls(s);
    assert.deepEqual(s.countBy("BibleVerse", "version"), { NVI: WHOLE });
    assert.equal(first(s, "NVI", 65), "nova 66 1:1");
    // A first install cut there is not an edition until then.
    const t = fresh();
    const x = watched(t, { failAt: Math.ceil(WHOLE / SLICE) + 12, dead: true });
    await assert.rejects(installFromSource(x.store, "NVI", answer(whole("nova"))));
    x.stop();
    assert.deepEqual(installedVersions(t), {});
    await recoverInstalls(t);
    assert.deepEqual(installedVersions(t), { NVI: WHOLE });
});

test("an edition of the church's own: its row and its verses come and go together", async () => {
    const s = fresh();
    const nt = BOOK_NAMES.map((_n, i) => i + 1).filter((b) => b > 39);
    const own = createOwnInstaller(s, { newToken: () => "t" });
    await own.read(Buffer.from(whole("velha")), "bkj.json");
    await own.install({ token: "t", sigla: "BKJ", name: "BKJ", rights: true });
    // Trocar o arquivo… on a full disk: the old file's edition stays, and the
    // reading too, so Instalar can be pressed again.
    const w = watched(s, { failAt: 8 });
    const full = createOwnInstaller(w.store, { newToken: () => "t" });
    await full.read(Buffer.from(fakeJson("nova", { perChapter: 80, books: nt })), "nt.json");
    const again = { token: "t", sigla: "BKJ", name: "BKJ (NT)", rights: true, replace: "BKJ" };
    await assert.rejects(full.install(again), /disk is full/);
    assert.deepEqual(installedVersions(s), { BKJ: WHOLE });
    assert.equal(ownEditions(s)[0].name, "BKJ");
    await full.install(again);
    w.stop();
    assert.deepEqual(installedVersions(s), { BKJ: 27 * 4 * 80 });
    assert.equal(ownEditions(s)[0].name, "BKJ (NT)");
    // Excluir… cut half-way: gone from the lists at once, the rest at launch.
    const y = watched(s, { failAt: 3, dead: true });
    await assert.rejects(createOwnInstaller(y.store).remove("BKJ"));
    y.stop();
    assert.deepEqual(installedVersions(s), {});
    assert.equal(ownEditions(s).length, 0);
    await recoverInstalls(s);
    assert.deepEqual(s.countBy("BibleVerse", "version"), {});
});

test("two installs of one edition at once take turns", async () => {
    const s = fresh();
    await Promise.all([installFromJson(s, "NVI", whole("um")), installFromJson(s, "NVI", whole("dois")), installFromJson(s, "ACF", whole("tres"))]);
    assert.deepEqual(installedVersions(s), { NVI: WHOLE, ACF: WHOLE });
    assert.equal(first(s, "NVI"), "dois 1 1:1");
});

// PERF-015: a sync pass asks which editions are here, for the other computers;
// the 31k rows of each were counted again every minute of the service.
test("which editions are installed is counted again only when one came or went", async () => {
    const s = fresh();
    let counts = 0;
    const seen = { ...s, countBy: (entity, field, where) => { if (field === "version") counts += 1; return s.countBy(entity, field, where); } };
    const siglas = () => { const was = counts; const list = installedSiglas(seen); return { list, asked: counts - was }; };
    assert.deepEqual(siglas(), { list: [], asked: 1 });
    assert.deepEqual(siglas(), { list: [], asked: 0 });
    await installFromSource(seen, "NVI", answer(whole("um")));
    assert.deepEqual(siglas(), { list: ["NVI"], asked: 1 });
    const own = createOwnInstaller(seen);
    const { token } = await own.read(Buffer.from(whole("bkj")), "bkj.json");
    await own.install({ token, sigla: "BKJ", name: "Fiel", rights: true });
    assert.deepEqual(siglas().list.sort(), ["BKJ", "NVI"]);
    assert.deepEqual(siglas().asked, 0);
    await own.remove("BKJ");
    assert.deepEqual(siglas(), { list: ["NVI"], asked: 1 });
    // One install that fails half-way does not become an edition, nor hides one.
    await assert.rejects(installFromSource({ ...seen, importRows: () => { throw new Error("database or disk is full"); } }, "ACF", answer(whole("dois"))));
    assert.deepEqual(siglas().list, ["NVI"]);
});

// Asked while the books of an edition are still taking their place: what was
// true then never stays as the answer.
test("the list asked in the middle of an install is asked again at its end", async () => {
    const s = fresh();
    const during = new Set();
    const spy = { ...s, swapRows: (...args) => { during.add(installedSiglas(spy).join()); return s.swapRows(...args); } };
    await installFromSource(spy, "NVI", answer(whole("um")));
    assert.deepEqual([...during], [""], "not whole yet");
    assert.deepEqual(installedSiglas(spy), ["NVI"]);
});
