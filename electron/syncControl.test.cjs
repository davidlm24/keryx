// node --test electron/syncControl.test.cjs   (npm test)
// Configurações › Sincronização's main-process side, on temp stores and one
// fake Google Drive server (fixtures/fakeDriveServer.cjs), with the sign-in,
// the system's protection and the bell faked.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createStore, PROFILE_ID } = require("./db/store.cjs");
const { createSyncControl, sealWith } = require("./syncControl.cjs");
const schema = require("./db/schema.json");
const { fakeDriveServer } = require("./fixtures/fakeDriveServer.cjs");
const { stageRestore, stageImport, exportAll, confirmPendingImport, applyPendingImport } = require("./archive.cjs");
const { openOrRescue } = require("./dataRescue.cjs");

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "keryx-syncctl-"));

// settings.json in memory, the way settings.cjs answers.
function memorySettings() {
    const data = {};
    const keep = (k, v) => { data[k] = v; };
    // refuses(value): the disk says no — the value is in memory all the same.
    const made = { data, refuses: () => false, get: (k, d) => (data[k] === undefined ? d : data[k]), keep, set: (k, v) => { keep(k, v); if (made.refuses(v)) throw new Error("EPERM: operation not permitted, rename"); } };
    return made;
}

// A protection that is not plain text, like Windows' (and one that a
// different "account" cannot open).
function fakeProtection(account = "igreja") {
    return sealWith({
        isEncryptionAvailable: () => true,
        encryptString: (t) => Buffer.from(`${account}|${t}`),
        decryptString: (b) => {
            const [who, ...rest] = b.toString().split("|");
            if (who !== account) throw new Error("outra conta");
            return rest.join("|");
        },
    });
}

// The church's Google account, faked (googleAuth.cjs's surface): every
// computer signs in to the same one, whose token the fake Drive takes.
function fakeGoogle(srv) {
    const g = { signed: false, refused: false };
    const auth = () => Object.assign(new Error("Entre de novo com a conta da igreja."), { code: "auth" });
    Object.assign(g, {
        status: () => ({ signedIn: g.signed, email: g.signed || g.refused ? "igreja@example.com" : null, refused: g.refused, keyLost: false, signingIn: false, configured: true }),
        email: () => (g.signed ? "igreja@example.com" : null),
        signIn: async () => { g.signed = true; g.refused = false; return g.status(); },
        signOut: async () => { g.signed = false; return { revoked: true, ...g.status() }; },
        accessToken: async () => { if (!g.signed) throw auth(); return srv.token; },
        invalidate() {},
        refuse() { g.signed = false; g.refused = true; },
        cancel: () => { g.canceled = (g.canceled || 0) + 1; return g.status(); },
        reopen: async () => { g.reopened = (g.reopened || 0) + 1; return g.status(); },
    });
    return g;
}

// A computer; with `srv` (a fake Drive server), on the church's account.
function computer(name, opts = {}) {
    const dir = opts.dir || tmp();
    const mediaDir = path.join(dir, "media");
    fs.mkdirSync(mediaDir, { recursive: true });
    const store = createStore({ file: path.join(dir, "keryx.db"), schema: opts.schema || schema, log: () => {} });
    const settings = opts.settings || memorySettings();
    const bell = [];
    const google = opts.google || (opts.srv ? fakeGoogle(opts.srv) : null);
    const driveOptions = opts.driveOptions || (opts.srv ? { api: opts.srv.api, upload: opts.srv.upload, freshMs: 0 } : {});
    const control = createSyncControl({
        store,
        mediaDir,
        settings,
        protect: opts.protect || fakeProtection(),
        describe: (what) => ({ name, version: opts.version || "0.2.22", ...(what?.bibles && opts.bibles ? { bibles: opts.bibles() } : {}) }),
        notify: (n) => bell.push(n),
        dismiss: (key) => bell.push({ dismissed: key }),
        log: () => {},
        google,
        driveOptions,
        engineOptions: { freeSpace: opts.freeSpace || (async () => Infinity) },
        ...(opts.now ? { now: opts.now } : {}),
    });
    const call = (op, args) => control.ops[op](null, args);
    return { dir, store, mediaDir, settings, control, call, bell, google, close: () => store.close() };
}

const titles = (pc) => pc.store.call("Song", "list", []).map((s) => s.title).sort();
const settle = async (pcs, n = 3) => { for (let i = 0; i < n; i++) for (const pc of pcs) await pc.call("now"); };

const driveFile = (srv) => {
    const [f] = srv.named("keryx-sync.json");
    return f ? JSON.parse(f.bytes.toString("utf8")) : null;
};

// A computer that synced by the shared folder on an older KERYX: its
// settings as that version left them.
const folderSettings = () => {
    const settings = memorySettings();
    settings.data.sync = {
        folder: "G:\\Meu Drive\\KERYX",
        pairing: { id: "codigo-antigo-0001", key: "safe:aWdyZWphfDAw", code: "safe:aWdyZWphfEs3UU0=", joinedAt: "2026-10-01T00:00:00.000Z" },
    };
    return settings;
};

test("two computers enter with the account: the first makes the key, the second joins with nothing typed, both end with everything", async (t) => {
    const srv = await fakeDriveServer({ page: 50 });
    t.after(() => srv.close());
    const a = computer("IGREJA-SOM", { srv });
    const b = computer("NOTEBOOK-PASTOR", { srv });
    a.store.call("Song", "create", [{ title: "Só no som" }]);
    a.store.call("User", "update", [PROFILE_ID, { church_name: "Igreja Gerar" }]);
    b.store.call("Song", "create", [{ title: "Só no notebook" }]);

    const before = await a.call("status");
    assert.equal(before.store, null);
    assert.equal(before.folder, null);
    assert.equal(before.paired, false);
    assert.equal(a.store.isRecording(), false, "not syncing: the outbox stays empty");
    assert.equal(a.store.outbox().length, 0);
    await assert.rejects(a.call("setPaused", { paused: true }), /Entre com a conta/);
    await assert.rejects(a.call("remove", { pc: b.store.pcId }), /Entre com a conta|ainda não sincroniza/);
    for (const op of ["choose", "create", "join", "rotate", "showCode", "useDrive", "inspect", "open"]) {
        assert.equal(a.control.ops[op], undefined, `${op}: the folder and the church's code went in PR 4`);
    }

    const entered = await a.call("googleSignIn");
    assert.equal(entered.store, "drive");
    assert.equal(entered.paired, true);
    assert.equal(entered.joined.created, true);
    assert.equal(entered.accountNew, true);
    assert.ok(!("canShowCode" in entered) && !("keyLost" in entered), "no code, no code's key");
    const file = driveFile(srv);
    assert.equal(file.v, 2);
    assert.match(file.key, /^[A-Za-z0-9_-]{43}$/, "the key is in the hidden folder");
    assert.match(a.settings.data.sync.drive.key, /^safe:/, "the account's key sealed here");
    assert.ok(!JSON.stringify(a.settings.data).includes(file.key), "the key is never kept in plain text");

    const bIn = await b.call("googleSignIn");
    assert.equal(bIn.joined.created, false);
    assert.equal(bIn.accountNew, false);
    assert.equal(b.settings.data.sync.drive.id, file.id);
    await settle([a, b]);
    assert.deepEqual(titles(a), ["Só no notebook", "Só no som"], "entering merges");
    assert.deepEqual(titles(b), ["Só no notebook", "Só no som"]);
    assert.equal(b.store.call("User", "get", [PROFILE_ID]).church_name, "Igreja Gerar", "a fresh profile never overwrites the church's");

    // An edit on one reaches the other on the next passes.
    const song = a.store.call("Song", "list", []).find((s) => s.title === "Só no som");
    a.store.call("Song", "update", [song.id, { title: "Agora em todos" }]);
    await settle([a, b], 1);
    assert.ok(titles(b).includes("Agora em todos"));

    const st = await b.call("status");
    assert.equal(st.engine.state, "ok");
    assert.ok(!b.bell.some((n) => n.key === "sync-dups"), "no look-alike songs, no bell");
    assert.equal(st.name, "NOTEBOOK-PASTOR");
    const other = st.engine.computers.find((c) => c.pc === a.store.pcId);
    assert.equal(other.name, "IGREJA-SOM");
    assert.equal(other.version, "0.2.22");
    assert.equal(other.verified, true);
    assert.ok(st.since.applied >= 2);
    assert.equal((await a.call("status")).accountNew, false, "another computer showed up");
    a.close();
    b.close();
});

test("pause, sync now, Desconectar and Deixar voltar, sign out and in, leave", async (t) => {
    const srv = await fakeDriveServer({ page: 50 });
    t.after(() => srv.close());
    const a = computer("A", { srv });
    const b = computer("B", { srv });
    await a.call("googleSignIn");
    await b.call("googleSignIn");
    await settle([a, b], 1);

    // Paused: the account and the key stay; changes wait.
    const paused = await b.call("setPaused", { paused: true });
    assert.equal(paused.paused, true);
    assert.equal(paused.engine.state, "off");
    b.store.call("Song", "create", [{ title: "Durante a pausa" }]);
    await settle([a, b], 1);
    assert.ok(!titles(a).includes("Durante a pausa"));
    await b.call("setPaused", { paused: false });
    await settle([b, a], 1);
    assert.ok(titles(a).includes("Durante a pausa"));

    // Desconectar B from A: B stops, its change waits; entering again on B
    // takes it off the list.
    await assert.rejects(a.call("remove", { pc: a.store.pcId }), /Sair da conta/);
    const afterRemove = await a.call("remove", { pc: b.store.pcId });
    assert.equal(afterRemove.engine.computers.find((c) => c.pc === b.store.pcId).removed.by, a.store.pcId.toLowerCase());
    assert.deepEqual(driveFile(srv).removed.map((r) => r.pc), [b.store.pcId.toLowerCase()]);
    assert.ok(driveFile(srv).key, "the key stays in the file");
    b.store.call("Song", "create", [{ title: "Depois de desconectado" }]);
    const off = await b.call("now");
    assert.equal(off.engine.state, "removed");
    assert.match(off.engine.error, /desconectado/);
    assert.equal((await b.call("now")).engine.state, "removed", "a pass never readmits it");
    await settle([a]);
    assert.ok(!titles(a).includes("Depois de desconectado"));
    const back = await b.call("googleSignIn");
    assert.equal(back.joined.sent, 0, "the same key: nothing sent again");
    assert.deepEqual(driveFile(srv).removed, []);
    await settle([b, a]);
    assert.ok(titles(a).includes("Depois de desconectado"));

    // Deixar voltar, from A.
    await a.call("remove", { pc: b.store.pcId });
    assert.equal((await b.call("now")).engine.state, "removed");
    await a.call("restore", { pc: b.store.pcId });
    assert.equal((await b.call("now")).engine.state, "ok");

    // Signed out: the engine says so, the changes wait, and go once it enters.
    const out = await b.call("googleSignOut");
    assert.equal(out.revoked, true);
    assert.equal(out.engine.state, "auth");
    b.store.call("Song", "create", [{ title: "Enquanto fora" }]);
    assert.ok(b.store.outbox().length > 0);
    await b.call("googleSignIn");
    await settle([b, a]);
    assert.ok(titles(a).includes("Enquanto fora"));

    // Google refusing the account here: the state, and the bell once.
    a.google.refuse();
    const refused = await a.call("now");
    assert.equal(refused.engine.state, "auth");
    assert.match(refused.engine.error, /Entre de novo/);
    assert.equal(a.bell.filter((n) => /entre de novo com a conta/.test(n.title || "")).length, 1);

    // Leaving: this computer stops, nothing is deleted anywhere.
    const left = await b.call("leave");
    assert.equal(left.paired, false);
    assert.equal(left.engine.state, "off");
    assert.equal(b.settings.data.sync, null);
    b.store.call("Song", "create", [{ title: "Depois de sair" }]);
    assert.equal(b.store.outbox().length, 0, "nothing is recorded while it does not sync");
    assert.ok(titles(b).includes("Enquanto fora"), "what it had stays");
    a.close();
    b.close();
});

test("a third computer joins the same key; the key file stays one", async (t) => {
    const srv = await fakeDriveServer({ page: 50 });
    t.after(() => srv.close());
    const pcs = ["IGREJA-SOM", "NOTEBOOK-PASTOR", "SALA-JOVENS"].map((n) => computer(n, { srv }));
    pcs.forEach((pc, i) => pc.store.call("Song", "create", [{ title: `Música ${i + 1}` }]));
    for (const pc of pcs) await pc.call("googleSignIn");
    await settle(pcs);
    for (const pc of pcs) assert.deepEqual(titles(pc), ["Música 1", "Música 2", "Música 3"]);
    assert.equal(srv.named("keryx-sync.json").length, 1);
    for (const pc of pcs) pc.close();
});

test("after a join, the bell says once that some songs look repeated", async (t) => {
    const srv = await fakeDriveServer({ page: 50 });
    t.after(() => srv.close());
    const a = computer("A", { srv });
    const b = computer("B", { srv });
    a.store.call("Song", "create", [{ title: "Grande é o Senhor", lyrics: "Grande é o Senhor" }]);
    b.store.call("Song", "create", [{ title: "Grande e o senhor", lyrics: "grande é o Senhor!" }]);
    b.store.call("Song", "create", [{ title: "Santo", lyrics: "Santo" }]);
    await a.call("googleSignIn");
    await b.call("googleSignIn");
    await settle([a, b], 2);
    for (const pc of [a, b]) {
        const dups = pc.bell.filter((n) => n.key === "sync-dups");
        assert.equal(dups.length, 1, "once");
        assert.equal(dups[0].title, "1 música parece repetida");
        assert.equal(dups[0].action, "settings:sincronizacao");
    }
    a.close();
    b.close();
});

test("a backup restored here for everyone wins on the others; for this one only, it leaves", async (t) => {
    const srv = await fakeDriveServer({ page: 50 });
    t.after(() => srv.close());
    const a = computer("A", { srv });
    const b = computer("B", { srv });
    a.store.importRows("Song", [{ id: "hino", title: "Hino", created_date: "2026-10-01T00:00:00.000Z", updated_date: "2026-10-01T00:00:00.000Z" }]);
    await a.call("googleSignIn");
    await b.call("googleSignIn");
    await settle([a, b], 2);
    b.store.call("Song", "update", ["hino", { title: "Hino (editado depois do backup)" }]);
    b.store.call("Song", "create", [{ title: "Nova depois do backup" }]);
    await settle([b, a], 1);
    // A restores the backup (the swap: the old row, before B's edit and new song).
    a.store.importRows("Song", [{ id: "hino", title: "Hino", created_date: "2026-10-01T00:00:00.000Z", updated_date: "2026-10-01T00:00:00.000Z" }]);
    a.control.afterImport("all");
    await settle([a, b], 2);
    assert.equal(b.store.call("Song", "get", ["hino"]).title, "Hino", "the backup wins everywhere");
    assert.ok(titles(b).includes("Nova depois do backup"), "what was made after stays");

    a.control.afterImport("leave");
    const st = await a.call("status");
    assert.equal(st.store, null);
    assert.equal(st.paired, false);
    a.close();
    b.close();
});

// The start of KERYX after a restore: the whole church goes into the outbox,
// and a full disk refused it. That stopped the start, and the next one had
// forgotten the answer: the others' rows then went over the ones restored.
test("a disk that refuses the restored church never stops the start: the sync waits for it, by itself or at Sincronizar agora", async (t) => {
    const srv = await fakeDriveServer({ page: 50 });
    t.after(() => srv.close());
    const a = computer("A", { srv });
    const b = computer("B", { srv });
    a.store.importRows("Song", [{ id: "hino", title: "Hino", created_date: "2026-10-01T00:00:00.000Z", updated_date: "2026-10-01T00:00:00.000Z" }]);
    await a.call("googleSignIn");
    await b.call("googleSignIn");
    await settle([a, b], 2);
    b.store.call("Song", "update", ["hino", { title: "Hino (editado depois do backup)" }]);
    await b.call("now");
    const { snapshot } = a.store;
    let tries = 0;
    a.store.snapshot = () => { tries += 1; throw Object.assign(new Error("database or disk is full"), { code: "ERR_SQLITE_ERROR", errcode: 13 }); };
    let answered = 0;
    a.control.start({ answer: { mode: "all" }, answered: () => { answered += 1; }, retryMs: 20 });
    assert.equal(tries, 1);
    assert.equal(answered, 0, "kept for the next start too");
    await a.call("now");
    assert.equal(tries, 2, "Sincronizar agora tries it");
    await a.call("setPaused", { paused: true });
    await a.call("setPaused", { paused: false });
    await a.control.engine.pass({ flush: true });
    assert.equal(a.store.call("Song", "get", ["hino"]).title, "Hino", "nothing of the others comes before it");
    a.store.snapshot = snapshot;
    await new Promise((r) => setTimeout(r, 60));
    assert.equal(answered, 1, "by itself, once there is room");
    a.control.stop();
    await settle([a, b], 2);
    assert.equal(a.store.call("Song", "get", ["hino"]).title, "Hino");
    assert.equal(b.store.call("Song", "get", ["hino"]).title, "Hino", "the backup wins everywhere");
    a.close();
    b.close();
});

test("Voltar todos: what was made after the backup stays, sent or not, here, on the others and on a new computer", async (t) => {
    const srv = await fakeDriveServer({ page: 50 });
    t.after(() => srv.close());
    let a = computer("A", { srv });
    const b = computer("B", { srv });
    const old = a.store.call("Song", "create", [{ title: "Antes" }]);
    const gone = a.store.call("Song", "create", [{ title: "Apagada antes do backup" }]);
    a.store.call("Song", "delete", [gone.id]);
    await a.call("googleSignIn");
    await b.call("googleSignIn");
    await settle([a, b], 2);
    const backup = path.join(tmp(), "keryx-2026-12-18.db");
    a.store.backupTo(backup);

    // After it: two edits, a song B has read (and edited: A has not seen it),
    // one that is only on Drive, and one that never left A.
    a.store.call("Song", "update", [old.id, { title: "Antes (mudada depois)" }]);
    const both = a.store.call("Song", "create", [{ title: "Depois, lida pelo outro" }]);
    await settle([a, b], 1);
    b.store.call("Song", "update", [both.id, { title: "Depois, editada no outro" }]);
    a.store.call("Song", "create", [{ title: "Depois, só no Drive" }]);
    await a.call("now");
    a.store.call("Song", "create", [{ title: "Depois, nunca enviada" }]);

    await stageRestore({ dataDir: a.dir, dbFile: backup, mediaDir: a.mediaDir });
    confirmPendingImport(a.dir, { kind: "restore", day: "18/12/2026", sync: "all" });
    a.close();
    const outcome = applyPendingImport(a.dir);
    a = computer("A", { srv, dir: a.dir, settings: a.settings, google: a.google });
    assert.deepEqual(titles(a), ["Antes"], "the backup");
    a.control.afterImport(outcome.sync, { archived: outcome.archived, kind: outcome.kind });
    await settle([a, b], 3);
    const c = computer("C", { srv });
    await c.call("googleSignIn");
    await settle([c, a], 2);
    const all = ["Antes", "Depois, editada no outro", "Depois, nunca enviada", "Depois, só no Drive"];
    assert.deepEqual(titles(a), all);
    assert.deepEqual(titles(b), all);
    assert.deepEqual(titles(c), all);
    for (const pc of [a, b, c]) pc.close();
});

// The database did not open and the backup went in before KERYX did
// (dataRescue.cjs): nobody was asked "Voltar todos", and a computer never reads
// its own objects, so what it had sent after that backup was on every computer
// but this one.
test("a database rescued as KERYX opens: what this computer had sent after the backup comes back from the account", async (t) => {
    const srv = await fakeDriveServer({ page: 50 });
    t.after(() => srv.close());
    let a = computer("A", { srv });
    const b = computer("B", { srv });
    const old = a.store.call("Song", "create", [{ title: "Antes" }]);
    const gone = a.store.call("Song", "create", [{ title: "Apagada depois" }]);
    const mine = a.store.call("Song", "create", [{ title: "Mudada depois e de novo agora" }]);
    await a.call("googleSignIn");
    await b.call("googleSignIn");
    await settle([a, b], 2);
    const { pcId } = a.store;
    const backups = path.join(a.dir, "backups");
    fs.mkdirSync(backups);
    a.store.backupTo(path.join(backups, `keryx-2026-12-19-${pcId}.db`));

    // Saturday evening, all of it sent; the last one was not.
    a.store.call("Song", "update", [old.id, { title: "Antes (mudada depois)" }]);
    a.store.call("Song", "delete", [gone.id]);
    a.store.call("Song", "update", [mine.id, { lyrics: "Letra de sábado", title: "De sábado" }]);
    await a.call("now");
    a.store.call("Song", "create", [{ title: "Depois do backup" }]);
    await settle([a, b], 1);
    a.store.call("Song", "create", [{ title: "Nunca enviada" }]);
    a.close();
    for (const f of ["keryx.db-wal", "keryx.db-shm"]) fs.rmSync(path.join(a.dir, f), { force: true });
    fs.writeFileSync(path.join(a.dir, "keryx.db"), Buffer.alloc(8192, 7));

    const { store, restored } = await openOrRescue({
        open: () => createStore({ file: path.join(a.dir, "keryx.db"), schema, log: () => {} }),
        dataDir: a.dir, mediaDir: a.mediaDir, dirs: [backups], known: pcId, ask: async () => 0,
    });
    assert.ok(restored);
    store.close();
    a = computer("A", { srv, dir: a.dir, settings: a.settings, google: a.google });
    assert.equal(a.store.pcId, pcId);
    assert.deepEqual(titles(a), ["Antes", "Apagada depois", "Mudada depois e de novo agora"], "the backup");
    a.control.afterRescue();
    // KERYX closed before a pass could run: the next start still does it.
    a.close();
    a = computer("A", { srv, dir: a.dir, settings: a.settings, google: a.google });
    a.store.call("Song", "update", [mine.id, { title: "De domingo" }]);
    await settle([a, b], 2);
    const all = ["Antes (mudada depois)", "De domingo", "Depois do backup"];
    assert.deepEqual(titles(a), all);
    assert.deepEqual(titles(b), all);
    const state = a.store.getMeta("sync.state");
    assert.ok(!state.reread && !state.seen[pcId.toLowerCase()], "once");
    assert.equal(a.store.outbox().length, 0, "nothing of it is sent again");
    for (const pc of [a, b]) pc.close();
});

// The restored church fits in the outbox and the disk fills up on what was made
// after the backup: said to be done, those rows stayed only in before-import-*.
test("Voltar todos with the disk full half-way: what was made after the backup still comes, when there is room", async (t) => {
    const srv = await fakeDriveServer({ page: 50 });
    t.after(() => srv.close());
    let a = computer("A", { srv });
    a.store.call("Song", "create", [{ title: "Antes" }]);
    await a.call("googleSignIn");
    await settle([a], 1);
    const backup = path.join(tmp(), "keryx-2026-12-18.db");
    a.store.backupTo(backup);
    a.store.call("Song", "create", [{ title: "Depois do backup" }]);
    await a.call("now");
    await stageRestore({ dataDir: a.dir, dbFile: backup, mediaDir: a.mediaDir });
    confirmPendingImport(a.dir, { kind: "restore", day: "18/12/2026", sync: "all" });
    a.close();
    const outcome = applyPendingImport(a.dir);
    const answer = { mode: outcome.sync, archived: outcome.archived, kind: outcome.kind };
    a = computer("A", { srv, dir: a.dir, settings: a.settings, google: a.google });
    const { adoptFrom } = a.store;
    a.store.adoptFrom = () => { throw Object.assign(new Error("database or disk is full"), { code: "ERR_SQLITE_ERROR", errcode: 13 }); };
    let answered = 0;
    a.control.start({ answer, answered: () => { answered += 1; }, retryMs: 20 });
    assert.equal(answered, 0, "not done yet");
    a.store.adoptFrom = adoptFrom;
    await a.call("now");
    assert.equal(answered, 1);
    assert.deepEqual(titles(a), ["Antes", "Depois do backup"]);
    a.control.stop();
    // Old data that cannot be read is not the disk's doing: nothing waits for it.
    a.store.adoptFrom = () => { throw new Error("file is not a database"); };
    a.control.start({ answer, answered: () => { answered += 1; }, retryMs: 20 });
    assert.equal(answered, 2);
    a.control.stop();
    a.close();
});

test("an import used on every computer never takes this one's changes off Drive", async (t) => {
    const srv = await fakeDriveServer({ page: 50 });
    t.after(() => srv.close());
    let a = computer("A", { srv });
    a.store.call("Song", "create", [{ title: "Primeira" }]);
    await a.call("googleSignIn");
    await settle([a], 1);
    const zip = path.join(tmp(), "dados.zip");
    await exportAll({ store: a.store, mediaDir: a.mediaDir, target: zip, appVersion: "0.2.22" });
    a.store.call("Song", "create", [{ title: "Depois do arquivo" }]);
    await settle([a], 1);
    await stageImport({ dataDir: a.dir, zipFile: zip });
    confirmPendingImport(a.dir, { kind: "import", sync: "all" });
    a.close();
    const outcome = applyPendingImport(a.dir);
    a = computer("A", { srv, dir: a.dir, settings: a.settings, google: a.google });
    a.control.afterImport(outcome.sync, { archived: outcome.archived, kind: outcome.kind });
    await settle([a], 3);
    assert.deepEqual(titles(a), ["Primeira"], "the file's data here, as the question says");
    const c = computer("C", { srv });
    await c.call("googleSignIn");
    await settle([c], 1);
    assert.deepEqual(titles(c), ["Depois do arquivo", "Primeira"], "what was sent before is still there");
    a.close();
    c.close();
});

test("the account full: the texts go on, the bell says it once and takes it back, and Sincronizar agora does not wait for a video", async (t) => {
    const srv = await fakeDriveServer({ page: 50 });
    t.after(() => srv.close());
    const a = computer("A", { srv });
    const b = computer("B", { srv });
    await a.call("googleSignIn");
    await b.call("googleSignIn");
    await settle([a, b], 1);
    const resumable = (m, p, q) => m === "POST" && p === "/upload/drive/v3/files" && q.get("uploadType") === "resumable";
    srv.fault(resumable, 403, { body: { error: { errors: [{ reason: "storageQuotaExceeded" }] } }, times: 2 });
    fs.writeFileSync(path.join(a.mediaDir, "culto.mp4"), Buffer.alloc(5000, 7));
    a.store.call("Media", "create", [{ title: "Culto", type: "video", file_url: "keryx-media://culto.mp4" }]);
    a.store.call("Song", "create", [{ title: "Depois do vídeo" }]);
    await a.control.engine.pass({ flush: true });
    await a.control.engine.pass({ flush: true });
    const notes = () => a.bell.filter((n) => n.key === "sync-full");
    assert.equal(notes().length, 1, "once");
    assert.match(notes()[0].title, /está cheia/);
    let st = await a.call("status");
    assert.equal(st.engine.full, true);
    assert.equal(st.waiting, 1, "the file still has to go");
    await b.call("now");
    assert.deepEqual(titles(b), ["Depois do vídeo"]);

    // Room again: the file goes by itself, held on the way; the button answers meanwhile.
    let arrives;
    srv.heldUpload = new Promise((done) => { arrives = done; });
    const waited = setTimeout(arrives, 20000);
    st = await a.call("now");
    assert.equal(st.engine.busy, true, "the text alone");
    clearTimeout(waited);
    arrives();
    await a.control.engine.pass();
    st = await a.call("status");
    assert.equal(st.engine.full, false);
    assert.equal(st.waiting, 0);
    assert.ok(a.bell.some((n) => n.dismissed === "sync-full"));
    await b.control.engine.pass();
    assert.equal(fs.statSync(path.join(b.mediaDir, "culto.mp4")).size, 5000);
    a.close();
    b.close();
});

test("this computer's disk with no room: the bell says how much is missing, once, and takes it back when the file fits", async (t) => {
    const srv = await fakeDriveServer({ page: 50 });
    t.after(() => srv.close());
    const GB = 1024 ** 3;
    let free = 0.5 * GB;
    const a = computer("A", { srv });
    let b = computer("B", { srv, freeSpace: async () => free });
    await a.call("googleSignIn");
    await b.call("googleSignIn");
    fs.writeFileSync(path.join(a.mediaDir, "culto.mp4"), Buffer.alloc(5000, 7));
    a.store.call("Media", "create", [{ title: "Culto", type: "video", file_url: "keryx-media://culto.mp4" }]);
    await a.control.engine.pass({ flush: true });
    await b.control.engine.pass();
    await b.control.engine.pass();
    const notes = () => b.bell.filter((n) => n.key === "sync-disk");
    assert.equal(notes().length, 1);
    assert.equal(notes()[0].body, "Um arquivo da igreja espera para chegar aqui (4,9 KB). Libere 512 MB no disco: ele vem sozinho.");

    // KERYX opened again: the note is not taken back before the disk is looked at.
    b.close();
    b = computer("B", { srv, dir: b.dir, settings: b.settings, google: b.google, freeSpace: async () => free });
    await b.control.engine.pass();
    assert.ok(!b.bell.some((n) => n.dismissed === "sync-disk"));
    free = 4 * GB;
    await b.control.engine.pass();
    assert.ok(b.bell.some((n) => n.dismissed === "sync-disk"));
    assert.ok(fs.existsSync(path.join(b.mediaDir, "culto.mp4")));
    a.close();
    b.close();
});

test("what a newer KERYX sent and this one cannot use: the bell says so once, until this computer is updated", async (t) => {
    const srv = await fakeDriveServer({ page: 50 });
    t.after(() => srv.close());
    // 0.2.37 does not know the Setlist item's version of the playback.
    const { take_id, ...columns } = schema.entities.ServiceItem.columns;
    assert.ok(take_id);
    const older = { entities: { ...schema.entities, ServiceItem: { ...schema.entities.ServiceItem, columns } } };
    const casa = computer("CASA", { srv, version: "0.2.38" });
    let igreja = computer("IGREJA", { srv, version: "0.2.37", schema: older });
    await casa.call("googleSignIn");
    await igreja.call("googleSignIn");
    await settle([casa, igreja], 1);
    const notes = () => igreja.bell.filter((n) => n.key === "sync-newer");
    assert.equal(notes().length, 0, "a newer version alone says nothing");
    casa.store.call("ServiceItem", "create", [{ serviceId: "s", type: "SONG", title: "Sem versão", order: 0 }]);
    await settle([casa, igreja, igreja], 1);
    assert.equal(notes().length, 0, "nor a new field nobody filled");
    // The disk refuses settings.json from here on: the note goes out all the same.
    const { set } = igreja.settings;
    igreja.settings.set = (k, v) => { if (k.startsWith("syncNewer")) throw new Error("ENOSPC"); set(k, v); };
    assert.equal((await igreja.call("status")).newer, null);
    const item = casa.store.call("ServiceItem", "create", [{ serviceId: "s", type: "SONG", title: "Hino", order: 1, take_id: "a-sem-back" }]);
    await settle([casa, igreja, igreja], 1);
    assert.equal(notes().length, 1);
    assert.match(notes()[0].body, /KERYX 0\.2\.38.*\(0\.2\.37\)/);
    assert.equal(notes()[0].action, "settings:backup");
    assert.deepEqual((await igreja.call("status")).newer, { version: "0.2.38", mine: "0.2.37", kept: 1 });
    assert.equal((await casa.call("status")).newer, null);

    // Updated: what was kept is used, and the note goes.
    igreja.close();
    igreja = computer("IGREJA", { srv, version: "0.2.38", dir: igreja.dir, settings: igreja.settings, google: igreja.google });
    await settle([igreja], 1);
    assert.equal(igreja.store.call("ServiceItem", "get", [item.id]).take_id, "a-sem-back");
    assert.ok(igreja.bell.some((n) => n.dismissed === "sync-newer"));
    casa.close();
    igreja.close();
});

test("a video half sent goes on in the next run; its session is sealed, and goes with the account", async (t) => {
    const srv = await fakeDriveServer({ page: 50 });
    t.after(() => srv.close());
    const settings = memorySettings();
    const driveOptions = { api: srv.api, upload: srv.upload, freshMs: 0, chunk: 1000 };
    const a = computer("A", { srv, settings, driveOptions });
    await a.call("googleSignIn");
    await a.control.engine.pass();
    fs.writeFileSync(path.join(a.mediaDir, "culto.mp4"), Buffer.alloc(5000, 7));
    a.store.call("Media", "create", [{ title: "Culto", type: "video", file_url: "keryx-media://culto.mp4" }]);
    srv.cutUpload = 500;
    await a.control.engine.pass({ flush: true });
    srv.cutUpload = null;
    const [kept] = Object.values(settings.data.syncUploads || {});
    assert.ok(kept, "kept for the next run");
    assert.ok(!JSON.stringify(settings.data.syncUploads).includes("/upload/session/"), "sealed");
    await a.call("googleSignOut");
    assert.equal(settings.data.syncUploads, null);
    a.close();
});

test("sealWith: the system's protection, or a marked plain fallback", () => {
    const none = sealWith({ isEncryptionAvailable: () => false });
    const sealed = none.seal("chave");
    assert.match(sealed, /^plain:/);
    assert.equal(none.open(sealed), "chave");
    assert.equal(none.open("garbage"), null);
    const safe = fakeProtection();
    assert.match(safe.seal("x"), /^safe:/);
    assert.equal(safe.open(safe.seal("x")), "x");
});

test("Drive: a computer whose kept key will not open joins again by itself; a join Drive fails leaves the sign-in standing", async (t) => {
    const srv = await fakeDriveServer({ page: 50 });
    t.after(() => srv.close());
    // Drive's retries without their waits.
    const driveOptions = { api: srv.api, upload: srv.upload, freshMs: 0, sleep: async () => {} };
    const a = computer("IGREJA-SOM", { google: fakeGoogle(srv), driveOptions });
    a.store.call("Song", "create", [{ title: "Da conta" }]);
    await a.call("googleSignIn");
    await a.call("now");

    // Settings brought from another Windows account: the key does not open.
    const gb = fakeGoogle(srv);
    await gb.signIn();
    const settings = memorySettings();
    settings.data.sync = JSON.parse(JSON.stringify(a.settings.data.sync));
    const b = computer("NOTEBOOK", { google: gb, driveOptions, settings, protect: fakeProtection("outra") });
    const first = await b.call("now");
    assert.equal(first.engine.state, "unpaired", "the key comes from the account again");
    for (let i = 0; i < 50 && !b.settings.data.sync.drive.key.startsWith("safe:b3V0cm"); i++) await new Promise((r) => setTimeout(r, 10));
    assert.equal(b.control.status().paired, true);
    await settle([b]);
    assert.deepEqual(titles(b), ["Da conta"]);

    // Drive failing during the sign-in: the sign-in stands, the join waits for the passes.
    const c = computer("SALA", { google: fakeGoogle(srv), driveOptions });
    srv.fault(() => true, 500, { times: 40 });
    const entered = await c.call("googleSignIn");
    assert.equal(entered.google.signedIn, true);
    assert.equal(entered.joined, null);
    assert.ok(entered.joinError);
    assert.equal(entered.paired, false);
    a.close();
    b.close();
    c.close();
});

test("Google sign-in: Cancelar and Abrir de novo reach the browser's sign-in", async (t) => {
    const srv = await fakeDriveServer({ page: 50 });
    t.after(() => srv.close());
    const a = computer("IGREJA-SOM", { srv });
    await a.call("googleReopen");
    await a.call("googleCancel");
    assert.equal(a.google.reopened, 1);
    assert.equal(a.google.canceled, 1);
    const none = computer("SEM-GOOGLE");
    await assert.rejects(none.call("googleCancel"), /não está disponível/);
    await assert.rejects(none.call("googleSignIn"), /não está disponível/);
    a.close();
    none.close();
});

test("a computer that synced by the folder: it stops, the bell says so once, entering forgets the folder and its code", async (t) => {
    const srv = await fakeDriveServer({ page: 50 });
    t.after(() => srv.close());
    // A new computer: no bell (it goes straight to the account).
    const fresh = computer("NOVO", { srv });
    fresh.control.start({ intervalMs: 60000 });
    fresh.control.stop();
    assert.equal(fresh.bell.filter((n) => n.key === "sync-google").length, 0);
    fresh.close();

    const a = computer("IGREJA-SOM", { srv, settings: folderSettings() });
    a.store.call("Song", "create", [{ title: "Da pasta" }]);
    const st = await a.call("now");
    assert.equal(st.store, null);
    assert.equal(st.folder, "G:\\Meu Drive\\KERYX", "the page's banner names it");
    assert.equal(st.paired, false);
    assert.equal(st.engine.state, "off", "the folder is never read");
    assert.equal(a.store.isRecording(), false);

    // The bell once, never again after a restart.
    for (let i = 0; i < 3; i++) {
        a.control.start({ intervalMs: 60000 });
        a.control.stop();
    }
    const notes = a.bell.filter((n) => n.key === "sync-google");
    assert.equal(notes.length, 1);
    assert.equal(notes[0].title, "A sincronização agora é pela conta Google");
    assert.match(notes[0].body, /não sincroniza/);
    assert.equal(notes[0].action, "settings:sincronizacao");

    // Entering: on Drive with what it has; the folder and its code forgotten.
    const entered = await a.call("googleSignIn");
    assert.equal(entered.store, "drive");
    assert.equal(entered.folder, null);
    assert.ok(entered.joined.sent > 0, "everything here goes");
    assert.equal(a.settings.data.sync.folder, undefined);
    assert.equal(a.settings.data.sync.pairing, undefined);
    assert.equal(a.settings.data.sync.googleNoticed, true);
    assert.ok(a.bell.some((n) => n.dismissed === "sync-google"));
    a.store.call("Song", "create", [{ title: "Esperando" }]);
    assert.ok((await a.call("status")).waiting > 0, "the outbox count");
    await a.call("now");
    const sent = await a.call("status");
    assert.equal(sent.waiting, 0, "sent");
    assert.equal(sent.arriving, null);
    const q = (await a.call("googleStatus")).quota;
    assert.ok(q.mine > 0 && q.mine <= q.used + 1e12, "bytes in the hidden folder");

    const b = computer("NOTEBOOK", { srv });
    await b.call("googleSignIn");
    await settle([b]);
    assert.deepEqual(titles(b), ["Da pasta", "Esperando"]);
    a.close();
    b.close();
});

// A sign-in whose readmit Drive did not take: the passes try it again, and
// take off the Desconectar list only what was disconnected before that
// sign-in (the owner, 2026-10-27: "tirar da lista só o que foi desconectado
// antes da entrada").
async function readmitRace(t, { againAfter }) {
    const srv = await fakeDriveServer({ page: 50 });
    t.after(() => srv.close());
    let busy = false;
    srv.fault(() => busy, 500, { times: 1e6 });
    // Drive's retries without their waits; B's clock moves past the retry wait.
    const driveOptions = { api: srv.api, upload: srv.upload, freshMs: 0, sleep: async () => {} };
    const clock = { ahead: 0 };
    const a = computer("A", { srv });
    const b = computer("B", { google: fakeGoogle(srv), driveOptions, now: () => new Date(Date.now() + clock.ahead) });
    await a.call("googleSignIn");
    await b.call("googleSignIn");
    await settle([a, b], 1);
    await a.call("remove", { pc: b.store.pcId });
    assert.equal((await b.call("now")).engine.state, "removed");
    await new Promise((r) => setTimeout(r, 5));

    // B enters again while Drive does not answer: the sign-in stands, the
    // readmit waits.
    busy = true;
    const entered = await b.call("googleSignIn");
    assert.ok(entered.joinError, "Drive was busy");
    busy = false;
    await new Promise((r) => setTimeout(r, 5));
    if (againAfter) await a.call("remove", { pc: b.store.pcId });

    // Past the retry wait, B's passes try the readmit again.
    clock.ahead = 2 * 60 * 1000;
    await b.call("now");
    for (let i = 0; i < 100; i++) {
        await new Promise((r) => setTimeout(r, 10));
        const listed = driveFile(srv).removed.some((r) => r.pc === b.store.pcId.toLowerCase());
        if (againAfter ? i > 30 : !listed) break;
    }
    const st = await b.call("now");
    a.close();
    b.close();
    return { st, removed: driveFile(srv).removed, pc: b.store.pcId.toLowerCase() };
}

test("a readmit Drive failed, retried: a Desconectar made after the sign-in stays (G3 = A)", async (t) => {
    const { st, removed, pc } = await readmitRace(t, { againAfter: true });
    assert.deepEqual(removed.map((r) => r.pc), [pc], "the new Desconectar is still on the list");
    assert.equal(st.engine.state, "removed", "only a new sign-in brings it back");
});

test("a readmit Drive failed, retried: a Desconectar made before the sign-in is taken off", async (t) => {
    const { st, removed } = await readmitRace(t, { againAfter: false });
    assert.deepEqual(removed, []);
    assert.equal(st.engine.state, "ok");
});

test("a disk that refuses settings.json as the account's key comes: what is here still goes to the others (EXT-002)", async (t) => {
    const srv = await fakeDriveServer({ page: 50 });
    t.after(() => srv.close());
    const a = computer("A", { srv });
    const b = computer("B", { srv });
    await b.call("googleSignIn");
    a.store.call("Song", "create", [{ title: "Só no A" }]);
    a.settings.refuses = (v) => Boolean(v && v.drive); // only the key
    const entered = await a.call("googleSignIn");
    assert.equal(entered.joinError, null);
    a.settings.refuses = () => false;
    await settle([a, b], 2);
    assert.deepEqual(titles(b), ["Só no A"]);
    a.close();
    b.close();
});

test("Sair da conta and Sair da sincronização, with a disk that refuses them: done here, then the error (EXT-003)", async (t) => {
    const srv = await fakeDriveServer({ page: 50 });
    t.after(() => srv.close());
    let a = computer("A", { srv });
    const b = computer("B", { srv });
    await a.call("googleSignIn");
    await b.call("googleSignIn");
    await settle([a, b], 2);
    a.store.call("Song", "create", [{ title: "Ainda não foi" }]);
    const disk = structuredClone(a.settings.data);
    a.settings.refuses = () => true;
    await assert.rejects(a.call("leave"), /EPERM/);
    const st = await a.call("status");
    assert.equal(st.store, null);
    assert.equal(st.engine.state, "off");
    a.store.call("Song", "create", [{ title: "Depois de sair" }]);
    a.close();
    // KERYX closed before the disk took it: it opens still syncing, and what
    // was made here meanwhile goes to the others, as the page then says.
    const settings = memorySettings();
    Object.assign(settings.data, disk);
    a = computer("A", { srv, dir: a.dir, settings, google: a.google });
    await settle([a, b], 2);
    assert.equal((await a.call("status")).engine.state, "ok");
    assert.deepEqual(titles(b), ["Ainda não foi", "Depois de sair"]);
    a.close();
    // The church's account refused by the disk as it is forgotten (googleAuth.cjs).
    const out = b.google.signOut;
    b.google.signOut = async () => { await out(); throw new Error("EPERM: operation not permitted, rename"); };
    await assert.rejects(b.call("googleSignOut"), /EPERM/);
    assert.equal((await b.call("status")).engine.state, "auth", "the page says it is out at once");
    b.close();
});

// The console that deletes the active culto clears the pointer (clearsActive);
// this one was activated on a computer that did not know yet. The consoles
// showed the shared Setlist, the Pastor and the Palco an empty list.
test("a culto activated on one computer and deleted on another stops being the church's active one (DEZ-235)", async (t) => {
    const srv = await fakeDriveServer({ page: 50 });
    t.after(() => srv.close());
    const a = computer("A", { srv });
    const b = computer("B", { srv });
    const active = (pc) => pc.store.call("User", "get", [PROFILE_ID]).active_service_id || "";
    const activate = (pc, id) => pc.store.call("User", "update", [PROFILE_ID, { active_service_id: id }]);
    const culto = a.store.call("Service", "create", [{ title: "Culto de domingo", date: "2026-12-27" }]);
    await a.call("googleSignIn");
    await b.call("googleSignIn");
    await settle([a, b], 2);
    activate(b, culto.id);
    await settle([b, a], 2);
    assert.equal(active(a), culto.id, "one that exists stays");
    activate(b, "");
    await settle([b, a], 2);
    b.store.call("Service", "delete", [culto.id]);
    activate(a, culto.id);
    await settle([a, b]);
    assert.deepEqual([active(a), active(b)], ["", ""]);
    // A culto nobody deleted may still be on its way here.
    activate(a, "ainda-nao-chegou");
    await settle([a, b], 2);
    assert.deepEqual([active(a), active(b)], ["ainda-nao-chegou", "ainda-nao-chegou"]);
    a.close();
    b.close();
});

test("a culto of the GERAR deleted by a KERYX 0.2.40 comes back whole while it is active or has a setlist, and the pointer stays", async (t) => {
    const srv = await fakeDriveServer({ page: 50 });
    t.after(() => srv.close());
    const a = computer("A", { srv });
    const b = computer("B", { srv });
    t.after(() => { a.close(); b.close(); });
    const active = (pc) => pc.store.call("User", "get", [PROFILE_ID]).active_service_id || "";
    const activate = (pc, id) => pc.store.call("User", "update", [PROFILE_ID, { active_service_id: id }]);
    const here = (pc, id) => pc.store.call("Service", "filter", [{ id }])[0] || null;
    const use = (id) => {
        const row = a.store.call("Service", "fromGerar", [{ title: `Culto ${id}`, date: "2026-12-27", startTime: "18:00", location: "", gerar: { id, created_at: "2026-10-01T12:00:00Z" } }, new Date().toISOString()]);
        return a.store.call("Service", "update", [row.id, { theme_id: "natal" }]).id;
    };
    const [onAir, planned, unused] = [use("e1"), use("e2"), use("e3")];
    a.store.call("ServiceItem", "create", [{ serviceId: planned, type: "SONG", title: "Hino" }]);
    await a.call("googleSignIn");
    await b.call("googleSignIn");
    await settle([a, b], 2);
    for (const id of [onAir, planned, unused]) b.store.call("Service", "delete", [id]);
    activate(a, onAir);
    await settle([b, a], 3);
    for (const pc of [a, b]) {
        assert.deepEqual([active(pc), here(pc, onAir)?.theme_id, here(pc, planned)?.theme_id, here(pc, planned)?.startTime], [onAir, "natal", "natal", "18:00"], pc.name);
        assert.equal(here(pc, unused), null, "nobody uses it: the GERAR's list shows it all the same, and the next use brings it");
    }
    assert.deepEqual(here(a, onAir), here(b, onAir));
    // Deleted before this computer ever had it: nothing to bring back, and nothing is cleared.
    const c = computer("C", { srv });
    t.after(() => c.close());
    c.store.applyRemote([{ entity: "Service", id: "gerar-e9", op: "delete", row: null, at: new Date().toISOString(), pc: "antigo" }]);
    activate(c, "gerar-e9");
    await c.call("googleSignIn");
    await settle([c], 2);
    assert.deepEqual([active(c), here(c, "gerar-e9")], ["gerar-e9", null]);
});

// The internet goes in the middle of the pass that read the delete: nothing may
// wait for the end of a pass that does not come.
test("a culto of the GERAR in use here stays when the internet falls right after its delete was read, also with KERYX opened again", async (t) => {
    const srv = await fakeDriveServer({ page: 50 });
    t.after(() => srv.close());
    let falls = false;
    let down = false;
    const fetchImpl = async (url, init) => {
        if (down) throw new TypeError("fetch failed");
        const res = await fetch(url, init);
        if (falls && /alt=media/.test(String(url)) && /"op":"delete"/.test(await res.clone().text())) down = true;
        return res;
    };
    const driveOptions = { api: srv.api, upload: srv.upload, freshMs: 0, sleep: async () => {}, fetchImpl };
    let a = computer("SOM", { srv, driveOptions });
    const b = computer("CASA", { srv });
    t.after(() => { a.close(); b.close(); });
    const culto = [{ title: "Culto de domingo", date: "2026-12-27", startTime: "18:00", location: "", gerar: { id: "e1", created_at: "2026-10-01T12:00:00Z" } }, new Date().toISOString()];
    const { id } = a.store.call("Service", "fromGerar", culto);
    a.store.call("Service", "update", [id, { theme_id: "natal", notes: "Santa ceia", worship_team: [{ member_name: "Ana" }] }]);
    await a.call("googleSignIn");
    await b.call("googleSignIn");
    await settle([a, b], 2);
    a.store.call("User", "update", [PROFILE_ID, { active_service_id: id }]);
    a.store.call("ServiceItem", "create", [{ serviceId: id, type: "SONG", title: "Hino" }]);
    b.store.call("Service", "delete", [id]);
    await b.call("now");
    const plan = (pc) => { const [row] = pc.store.call("Service", "filter", [{ id }]); return [row?.theme_id, row?.notes, row?.worship_team?.[0].member_name, pc.store.call("User", "get", [PROFILE_ID]).active_service_id]; };
    const whole = ["natal", "Santa ceia", "Ana", id];
    falls = true;
    await a.call("now");
    assert.deepEqual([down, (await a.call("status")).engine.state], [true, "offline"], "the pass was cut");
    assert.deepEqual(plan(a), whole);
    a.store.call("Service", "fromGerar", culto);
    a.close();
    a = computer("SOM", { srv, driveOptions, dir: a.dir, settings: a.settings, google: a.google });
    await a.call("now");
    assert.deepEqual(plan(a), whole);
    falls = down = false;
    await settle([a, b], 2);
    for (const pc of [a, b]) assert.deepEqual(plan(pc), whole);
});

test("the bell's note of the folder's days never stops KERYX from opening, whatever the disk says (EXT-002)", () => {
    const settings = folderSettings();
    settings.refuses = () => true;
    const a = computer("A", { settings, google: fakeGoogle({ token: "t" }) });
    assert.doesNotThrow(() => a.control.start());
    a.control.stop();
    assert.equal(a.bell.filter((n) => n.title).length, 1);
    a.close();
});

// PERF-015: the cloud in the top bar asks the status every 4 s, sync or no
// sync, and an edition is 31k rows of the database.
test("the status never counts the Bíblias of this computer; only a pass does, for the others", async (t) => {
    const srv = await fakeDriveServer({ page: 50 });
    t.after(() => srv.close());
    let counted = 0;
    const a = computer("IGREJA-SOM", { srv, bibles: () => { counted += 1; return ["NVI", "ACF"]; } });
    const b = computer("NOTEBOOK", { srv });
    t.after(() => { a.close(); b.close(); });
    assert.equal((await a.call("status")).name, "IGREJA-SOM");
    assert.equal((await a.call("status")).version, "0.2.22");
    assert.equal(counted, 0, "not syncing: nobody asks for them");
    await a.call("googleSignIn");
    await b.call("googleSignIn");
    await settle([a, b]);
    const pc = (await b.call("status")).engine.computers.find((c) => c.name === "IGREJA-SOM");
    assert.deepEqual(pc.bibles, ["ACF", "NVI"], "the others still know what is installed here");
    const before = counted;
    assert.ok(before > 0);
    for (let i = 0; i < 5; i++) await a.call("status");
    assert.equal(counted, before);
});
