// node --test electron/db/dbErrors.test.cjs   (npm test)
// A full disk, made with SQLite's own page limit on the store's connection.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const sqlite = require("node:sqlite");

// The store opens its own connection: this one keeps it, to limit its pages.
const opened = [];
const Real = sqlite.DatabaseSync;
sqlite.DatabaseSync = class extends Real { constructor(...a) { super(...a); opened.push(this); } };
const { createStore } = require("./store.cjs");
const { dbProblem, dbMessage } = require("./dbErrors.cjs");
const schema = require("./schema.json");

function full() {
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "keryx-full-")), "t.db");
    const logs = [];
    const store = createStore({ file, schema, log: (m) => logs.push(m) });
    const db = opened.at(-1);
    const limit = (extra) => {
        const { page_count: n } = db.prepare("PRAGMA page_count").get();
        db.exec(`PRAGMA max_page_count = ${n + extra}`);
    };
    return { store, limit, logs };
}
const BIG = "a".repeat(400_000);
const thrown = (fn) => { try { fn(); } catch (err) { return err; } return null; };

test("a full disk says so: the rollback SQLite already made never hides the reason", () => {
    const { store, limit } = full();
    limit(2);
    const err = thrown(() => store.call("Song", "create", [{ title: "Grande", lyrics: BIG }]));
    assert.match(err?.message || "", /disk is full/);
    assert.equal(dbProblem(err), "full");
    assert.equal(store.call("Song", "list", []).length, 0);
    limit(1000);
    assert.equal(store.call("Song", "create", [{ title: "Cabe" }]).title, "Cabe", "the next write works once there is room");
    store.close();
});

test("a full disk stops the other computers' changes whole: none is counted as failed and forgotten", () => {
    const { store, limit, logs } = full();
    const at = new Date().toISOString();
    const change = (id, lyrics) => ({ entity: "Song", id, op: "upsert", row: { id, title: id, lyrics, created_date: at }, at, pc: "outro" });
    limit(2);
    const err = thrown(() => store.applyRemote([change("um", "x"), change("grande", BIG), change("dois", "y")]));
    assert.equal(dbProblem(err), "full", "the transport keeps the batch for the next pass");
    assert.deepEqual(logs.filter((l) => /remota ignorada/.test(l)), []);
    assert.equal(store.call("Song", "list", []).length, 0);
    limit(1000);
    assert.deepEqual(store.applyRemote([change("um", "x"), change("grande", BIG), change("dois", "y")]), { applied: 3, skipped: 0, failed: 0 });
    store.close();
});

test("what the operator reads: the disk in pt-BR with a way out, anything else as it came", () => {
    const sql = (errcode, message) => Object.assign(new Error(message), { code: "ERR_SQLITE_ERROR", errcode });
    assert.deepEqual(dbMessage(sql(13, "database or disk is full")), { message: "Falta espaço no disco dos dados do KERYX. Libere espaço e tente de novo.", status: 507 });
    assert.match(dbMessage(sql(8 | (4 << 8), "attempt to write a readonly database")).message, /só para leitura/);
    assert.equal(dbProblem(sql(10 | (3 << 8), "disk I/O error")), "io");
    assert.equal(dbProblem(new Error("disk is full")), null, "by SQLite's code, not by the text");
    assert.deepEqual(dbMessage(new Error("x")), { message: "Erro na base de dados local: x", status: 500 });
});
