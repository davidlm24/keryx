const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createStore } = require("./db/store.cjs");
const schema = require("./db/schema.json");
const { cachedSize, createSystem, loginItemArgs, syncQuestion, syncingFrom } = require("./system.cjs");

// A system over a temp data folder, with settings in memory.
function sys(initial = {}, extra = {}) {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "keryx-sys-"));
    const store = extra.store || createStore({ file: path.join(dataDir, "keryx.db"), schema, log: () => {} });
    const systemExtra = { ...extra };
    delete systemExtra.store;
    const saved = { ...initial };
    const settings = { get: (k, d) => (k in saved ? saved[k] : d), set: (k, v) => { saved[k] = v; } };
    const quiet = { info() {}, warn() {}, error() {} };
    const system = createSystem({ app: { getVersion: () => "0.0.0", isPackaged: false }, dialog: {}, shell: {}, BrowserWindow: {}, store, dataDir, mediaDir: path.join(dataDir, "media"), settings, outputs: null, updater: { state: () => ({ status: "disabled" }), enabled: () => false }, logger: quiet, screen: {}, ...systemExtra });
    return { system, saved, store, dataDir };
}

test("restoring or importing on a computer that syncs: everyone first and by default, or only this one", () => {
    const r = syncQuestion("restore", { day: "12/10", others: 2 });
    assert.deepEqual(r.buttons, ["Voltar todos a 12/10", "Só este computador", "Cancelar"]);
    assert.equal(r.defaultId, 0);
    assert.equal(r.cancelId, 2);
    assert.deepEqual(r.modes, ["all", "leave", null]);
    assert.match(r.message, /mais 2 computadores/);
    assert.match(r.detail, /O que foi criado depois continua/);
    const i = syncQuestion("import", { others: 1 });
    assert.deepEqual(i.buttons, ["Usar em todos os computadores", "Só neste computador", "Cancelar"]);
    assert.match(i.message, /mais 1 computador:/);
    assert.match(syncQuestion("restore", { day: "1/1" }).message, /outros computadores/);
});

test("the data folder is measured at most once a minute", () => {
    let walks = 0;
    const size = cachedSize(() => { walks += 1; return 100 * walks; }, 60000);
    assert.equal(size("/data", 0), 100);
    assert.equal(size("/data", 30000), 100, "within the minute: the last figure");
    assert.equal(walks, 1);
    assert.equal(size("/data", 61000), 200, "after it: measured again");
    assert.equal(size("/other", 61000), 300, "each folder on its own");
    assert.equal(walks, 3);
});

test("automatic backups can be turned off; the manual one still runs", async () => {
    const { system, store } = sys({ backup: { enabled: false } });
    assert.equal(system.backupNow("ao abrir"), null);
    assert.equal(system.backupNow("ao fechar"), null);
    assert.ok(system.backupNow("manual").file);
    store.close();
});

test("a failed database backup stays visible until a later backup succeeds", () => {
    const notes = [];
    const notifications = {
        add: (note) => notes.push(note),
        remove: (predicate) => { for (let i = notes.length - 1; i >= 0; i -= 1) if (predicate(notes[i])) notes.splice(i, 1); },
    };
    let attempts = 0;
    const brokenStore = { pcId: "teste", backupTo: (file) => { if (!attempts++) throw new Error("sem espaço"); fs.writeFileSync(file, "backup recuperado"); } };
    const { system } = sys({}, { store: brokenStore, notifications });
    assert.throws(() => system.backupNow("manual"), /sem espaço/);
    assert.deepEqual(notes, [{ key: "backup-failed", kind: "warn", title: "O backup não foi feito", body: "sem espaço. Confira a pasta de backup e o espaço disponível.", action: "settings:backup" }]);
    assert.ok(system.backupNow("manual").file);
    assert.deepEqual(notes, []);
});

test("backup settings are merged, never wiped by another change", async () => {
    const { system, saved, store } = sys({ backup: { dir: "", enabled: true, keep: 14 } });
    await system.ops.backupSet(null, { keep: 30 });
    await system.ops.backupSet(null, { enabled: false });
    assert.deepEqual({ enabled: saved.backup.enabled, keep: saved.backup.keep }, { enabled: false, keep: 30 });
    const info = await system.ops.resetBackupDir();
    assert.equal(saved.backup.keep, 30, "Usar a padrão keeps the rest");
    assert.equal(saved.backup.enabled, false);
    assert.equal(info.backup.keep, 30);
    assert.equal(info.backup.enabled, false);
    store.close();
});

test("choosing a folder with backups never writes into it; restore is offered before use", async () => {
    const shared = fs.mkdtempSync(path.join(os.tmpdir(), "keryx-shared-backup-"));
    fs.writeFileSync(path.join(shared, "keryx-2026-11-28.db"), "an existing backup");
    const prompts = [];
    const dialog = {
        showOpenDialog: async () => ({ canceled: false, filePaths: [shared] }),
        showMessageBox: async (_parent, options) => { prompts.push(options); return { response: 0 }; },
    };
    const BrowserWindow = { getFocusedWindow: () => null };
    const { system, saved, store } = sys({}, { dialog, BrowserWindow });
    const before = fs.readFileSync(path.join(shared, "keryx-2026-11-28.db"), "utf8");
    const picked = await system.ops.chooseBackupDir(null);
    assert.equal(saved.backup.dir, shared);
    assert.equal(fs.readFileSync(path.join(shared, "keryx-2026-11-28.db"), "utf8"), before, "choosing does not overwrite");
    assert.equal(picked.restore, true);
    assert.equal(picked.restoreList.backups.length, 1);
    assert.deepEqual(prompts[0].buttons, ["Restaurar um backup…", "Usar para meus backups", "Cancelar"]);
    assert.equal(prompts[0].defaultId, 2);
    store.close();
});

test("using a shared folder writes a separate owned daily backup and keeps the older file", async () => {
    const shared = fs.mkdtempSync(path.join(os.tmpdir(), "keryx-shared-backup-"));
    const legacy = path.join(shared, "keryx-2026-11-28.db");
    fs.writeFileSync(legacy, "the other computer");
    const dialog = {
        showOpenDialog: async () => ({ canceled: false, filePaths: [shared] }),
        showMessageBox: async () => ({ response: 1 }),
    };
    const { system, store } = sys({}, { dialog, BrowserWindow: { getFocusedWindow: () => null } });
    await system.ops.chooseBackupDir(null);
    const result = system.backupNow("manual");
    assert.equal(fs.readFileSync(legacy, "utf8"), "the other computer");
    assert.match(path.basename(result.file), /^keryx-\d{4}-\d{2}-\d{2}-[A-Za-z0-9_-]+\.db$/);
    store.close();
});

test("choosing a folder that holds only this computer's backups asks nothing", async () => {
    const shared = fs.mkdtempSync(path.join(os.tmpdir(), "keryx-own-backup-"));
    const prompts = [];
    const dialog = {
        showOpenDialog: async () => ({ canceled: false, filePaths: [shared] }),
        showMessageBox: async (_parent, options) => { prompts.push(options); return { response: 2 }; },
    };
    const { system, saved, store } = sys({}, { dialog, BrowserWindow: { getFocusedWindow: () => null } });
    fs.writeFileSync(path.join(shared, `keryx-2026-11-28-${store.pcId}.db`), "mine");
    await system.ops.chooseBackupDir(null);
    assert.equal(prompts.length, 0);
    assert.equal(saved.backup.dir, shared);
    store.close();
});

test("the panel counts this computer's backups; the restore list says whose each one is", async () => {
    const shared = fs.mkdtempSync(path.join(os.tmpdir(), "keryx-mixed-backup-"));
    const { system, store } = sys({ backup: { dir: shared } });
    fs.writeFileSync(path.join(shared, "keryx-2026-11-26.db"), "old");
    fs.writeFileSync(path.join(shared, "keryx-2026-11-27-outro.db"), "other");
    fs.writeFileSync(path.join(shared, `keryx-2026-11-28-${store.pcId}.db`), "mine");
    const info = await system.ops.info();
    assert.equal(info.backup.count, 2, "this computer's and the old unnamed one");
    assert.equal(info.backup.last.name, `keryx-2026-11-28-${store.pcId}.db`);
    const list = await system.ops.backupList();
    assert.deepEqual(list.backups.map((b) => b.owner), ["mine", "other", "old"]);
    store.close();
});

test("a fallback backup tells it again every time, and the note goes once the folder is back", () => {
    const notes = [];
    const notifications = {
        add: (note) => notes.push(note),
        remove: (predicate) => { for (let i = notes.length - 1; i >= 0; i -= 1) if (predicate(notes[i])) notes.splice(i, 1); },
    };
    // A folder that cannot be made: its parent is a file (a pen drive that is not there).
    const blocker = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "keryx-pendrive-")), "arquivo");
    fs.writeFileSync(blocker, "");
    const { system, saved, store, dataDir } = sys({ backup: { dir: path.join(blocker, "backup") } }, { notifications });
    system.backupNow("manual");
    system.backupNow("manual");
    assert.equal(notes.filter((n) => n.key === "backup-fallback").length, 1, "one note, added again (unread) each time");
    saved.backup = { dir: path.join(dataDir, "pendrive") };
    system.backupNow("manual");
    assert.equal(notes.filter((n) => n.key === "backup-fallback").length, 0);
    store.close();
});

// Restaurar: a backup folder, the question answered by `answer`, and the
// restart recorded instead of done.
function restoreRig({ answer = 0, picked = null, extra = {} } = {}) {
    const usb = fs.mkdtempSync(path.join(os.tmpdir(), "keryx-usb-"));
    const prompts = [];
    const exits = [];
    const staged = () => path.join(rig.dataDir, "pending-import");
    const app = {
        getVersion: () => "0.0.0", isPackaged: false,
        relaunch: () => exits.push("relaunch"),
        exit: () => exits.push(fs.existsSync(path.join(staged(), "confirmed.json")) ? JSON.parse(fs.readFileSync(path.join(staged(), "confirmed.json"), "utf8")) : null),
    };
    const dialog = {
        showOpenDialog: async () => ({ canceled: false, filePaths: [picked ? picked(usb) : usb] }),
        // While the question is on screen nothing is confirmed yet.
        showMessageBox: async (_parent, options) => { prompts.push({ ...options, confirmed: fs.existsSync(path.join(staged(), "confirmed.json")) }); return { response: answer }; },
    };
    const rig = sys({ backup: { dir: usb } }, { app, dialog, BrowserWindow: { getFocusedWindow: () => null }, ...extra });
    return { ...rig, usb, prompts, exits, staged };
}

test("a restore is confirmed only after the operator's answer; cancelled, nothing stays staged", async () => {
    const yes = restoreRig();
    const { file } = yes.system.backupNow("manual");
    await yes.system.ops.restoreBackup(null, { name: path.basename(file) });
    assert.equal(yes.prompts[0].confirmed, false, "asked before it is confirmed");
    assert.equal(yes.exits[0], "relaunch");
    assert.deepEqual([yes.exits[1].kind, yes.exits[1].sync], ["restore", null]);
    assert.match(yes.exits[1].day, /^\d{2}\/\d{2}\/\d{4}$/);
    yes.store.close();

    const no = restoreRig({ answer: 1 });
    const made = no.system.backupNow("manual");
    assert.deepEqual(await no.system.ops.restoreBackup(null, { name: path.basename(made.file) }), { cancelled: true });
    assert.deepEqual(no.exits, []);
    assert.equal(fs.existsSync(no.staged()), false);
    no.store.close();
});

test("one import or restore at a time: another window's yes never takes in what this one staged", async () => {
    const rig = restoreRig({ answer: 1 });
    const { file } = rig.system.backupNow("manual");
    const name = path.basename(file);
    const first = rig.system.ops.restoreBackup(null, { name });
    await assert.rejects(rig.system.ops.restoreBackup(null, { name }), /Já há uma importação ou restauração em andamento\./);
    await assert.rejects(rig.system.ops.importAll(null), /em andamento/);
    assert.deepEqual(await first, { cancelled: true });
    assert.equal(rig.prompts.length, 1);
    assert.deepEqual(await rig.system.ops.restoreBackup(null, { name }), { cancelled: true }, "free again after the answer");
    rig.store.close();
});

test("on a computer that syncs, the choice rides with the swap, not in the settings", async () => {
    const rig = restoreRig({ answer: 1, extra: { syncInfo: () => ({ store: "drive", paired: true, engine: { computers: [{ pc: "a" }] } }) } });
    const { file } = rig.system.backupNow("manual");
    await rig.system.ops.restoreBackup(null, { name: path.basename(file) });
    assert.equal(rig.prompts.length, 1, "one question");
    assert.equal(rig.exits[1].sync, "leave");
    assert.equal(rig.saved.syncAfterImport, undefined);
    rig.store.close();
});

// Settings' own "clique de novo" is gone (UX-101): the one question says it.
test("restoring with something on air says the screens go dark, in the one question", async () => {
    const ask = async (onAir, extra = {}) => {
        const rig = restoreRig({ answer: 1, extra: { onAir: () => onAir, ...extra } });
        const { file } = rig.system.backupNow("manual");
        await rig.system.ops.restoreBackup(null, { name: path.basename(file) });
        rig.store.close();
        assert.equal(rig.prompts.length, 1);
        return rig.prompts[0].detail;
    };
    assert.match(await ask(true), /^Há algo no ar: as telas apagam enquanto o KERYX reinicia\./);
    assert.doesNotMatch(await ask(false), /no ar/);
    assert.match(await ask(true, { syncInfo: () => ({ store: "drive", paired: true, engine: { computers: [{ pc: "a" }] } }) }), /^Há algo no ar/);
});

test("Restaurar de um arquivo… asks about the day in the file's name, not the file's date (DEZ-047)", async () => {
    const pick = (name) => async () => {
        const rig = restoreRig({ answer: 1, picked: (usb) => path.join(usb, name) });
        rig.store.backupTo(path.join(rig.usb, name)); // its date is now
        await rig.system.ops.chooseRestoreBackupFile(null);
        rig.store.close();
        return rig.prompts[0];
    };
    const named = await pick("keryx-2026-11-02-abc.db")();
    assert.equal(named.message, "Restaurar o backup de 02/11/2026 substitui os dados atuais.");
    assert.doesNotMatch(named.detail, /data do arquivo/);
    // Downloaded twice, or an Explorer copy.
    assert.match((await pick("keryx-2026-11-02-abc (1).db")()).message, /02\/11\/2026/);
    // No day in the name: the file's date, said as such.
    const other = await pick("igreja.db")();
    assert.match(other.message, new RegExp(new Date().toLocaleDateString("pt-BR")));
    assert.match(other.detail, /O nome do arquivo não diz o dia do backup: esta é a data do arquivo\./);
});

test("a backup dated after today: the panel shows today's, the bell asks for the date, and stops when it is gone (DEZ-319)", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "keryx-usb-"));
    const notes = [];
    const notifications = {
        list: () => notes,
        add: (n) => { notifications.remove((o) => o.key === n.key); notes.push(n); },
        remove: (p) => { for (let i = notes.length - 1; i >= 0; i -= 1) if (p(notes[i])) notes.splice(i, 1); },
    };
    const { system, store } = sys({ backup: { dir } }, { notifications, screen: { getAllDisplays: () => [] }, outputs: { list: () => ({ outputs: [] }) } });
    const year = new Date().getFullYear() + 1;
    const future = path.join(dir, `keryx-${year}-11-02-${store.pcId}.db`);
    fs.writeFileSync(future, "x");
    fs.writeFileSync(path.join(dir, `keryx-${year}-12-02-outro.db`), "x"); // another computer's clock is its own
    const { file } = system.backupNow("manual");
    assert.deepEqual(notes.filter((n) => n.key === "backup-date"), [{ key: "backup-date", kind: "warn", title: "Confira a data deste computador", body: `Há um backup com data de 02/11/${year}, que ainda não chegou. O dia de cada backup é o da data do Windows.`, action: "settings:backup" }]);
    const now = await system.ops.info();
    assert.equal(now.backup.last.name, path.basename(file));
    assert.equal(now.backup.count, 2);
    fs.rmSync(future);
    system.backupNow("manual");
    assert.deepEqual(notes.filter((n) => n.key === "backup-date"), []);
    store.close();
});

test("a chosen folder with no room at all: today's copy goes to the default one, and the bell says why (DEZ-441)", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "keryx-usb-"));
    const notes = [];
    const full = Object.assign(new Error("database or disk is full"), { code: "ERR_SQLITE_ERROR", errcode: 13 });
    let everywhere = false;
    const store = { pcId: "pc1", backupTo: (file) => { if (everywhere || file.startsWith(dir)) throw full; fs.writeFileSync(file, "db"); } };
    const { system, dataDir } = sys({ backup: { dir } }, { store, notifications: { add: (n) => notes.push(n), remove() {} } });
    const { file } = system.backupNow("ao fechar");
    assert.equal(path.dirname(file), path.join(dataDir, "backups"));
    assert.ok(fs.existsSync(file));
    assert.deepEqual(notes, [{ key: "backup-fallback", kind: "warn", title: "Backup salvo na pasta padrão", body: `A pasta escolhida (${dir}) está sem espaço, então o backup foi para ${path.join(dataDir, "backups")}. Libere espaço nela ou escolha outra pasta.`, action: "settings:backup" }]);
    // No room anywhere: said in Portuguese, not as SQLite says it.
    notes.length = 0;
    everywhere = true;
    assert.throws(() => system.backupNow("ao fechar"), /Não há espaço no disco/);
    assert.deepEqual(notes.map((n) => [n.key, n.body]), [["backup-failed", "Não há espaço no disco. Confira a pasta de backup e o espaço disponível."]]);
});

test("what the operator reads counts in Portuguese, never 'arquivo(s)' (DEZ-245)", async () => {
    const source = fs.readFileSync(path.join(__dirname, "system.cjs"), "utf8");
    assert.doesNotMatch(source, /\b(arquivo|copiado|registro|mídia|apagado)\(s\)/);
    // The media copy with one file that will not go, then the restore's question.
    const notes = [];
    const rig = restoreRig({ answer: 1, extra: { notifications: { add: (n) => notes.push(n), remove() {} } } });
    const mediaDir = path.join(rig.dataDir, "media");
    fs.mkdirSync(mediaDir);
    fs.writeFileSync(path.join(mediaDir, "a.mp4"), "a");
    fs.mkdirSync(path.join(rig.usb, "media", "a.mp4", "ocupado"), { recursive: true });
    const { file } = rig.system.backupNow("manual");
    await rig.system.backupMedia("teste"); // the one running
    assert.equal(notes.find((n) => n.key === "backup-media").body, `1 arquivo não copiado para ${rig.usb}. Veja se o pen drive ou o disco tem espaço.`);
    fs.rmSync(path.join(rig.usb, "media"), { recursive: true });
    fs.mkdirSync(path.join(rig.usb, "media"));
    for (const n of ["b.mp4", "c.mp4"]) {
        fs.writeFileSync(path.join(rig.usb, "media", n), "volta");
        await rig.system.ops.restoreBackup(null, { name: path.basename(file) });
    }
    assert.match(rig.prompts[0].detail, / 1 arquivo de mídia apagado desde então volta da cópia no backup\./);
    assert.match(rig.prompts[1].detail, / 2 arquivos de mídia apagados desde então voltam da cópia no backup\./);
    rig.store.close();
});

test("Fazer backup agora copies the database off the main thread, and as before when it cannot (PERF-007)", async () => {
    const { system, store, dataDir } = sys();
    store.call("Song", "create", [{ title: "Hino" }]);
    const real = store.backupTo;
    let onMain = 0;
    store.backupTo = (file) => { onMain += 1; real(file); };
    await system.ops.backupNow(); // the button
    assert.equal(onMain, 0, "main goes on serving the outputs");
    const [a, b] = await Promise.all([system.backupSoon("manual"), system.backupSoon("manual")]);
    assert.equal(onMain, 0);
    assert.equal(a.file, b.file, "asked twice: one copy");
    const copy = new (require("node:sqlite").DatabaseSync)(a.file, { readOnly: true });
    assert.equal(copy.prepare("SELECT title FROM song").get().title, "Hino");
    copy.close();
    assert.deepEqual(fs.readdirSync(path.join(dataDir, "backups")), [path.basename(a.file)]);
    // No thread (or no database to open there): the copy is made as it was.
    fs.rmSync(a.file);
    const other = sys({}, { store: { pcId: store.pcId, backupTo: store.backupTo } });
    const { file } = await other.system.backupSoon("manual");
    assert.equal(onMain, 1);
    assert.ok(fs.existsSync(file));
    // Off: the opening one does not run.
    const off = sys({ backup: { enabled: false } });
    assert.equal(await off.system.backupSoon("ao abrir"), null);
    off.store.close();
    store.close();
});

// The Bíblias are in a file of their own beside the copies (mark 35d,
// PERF-007; backupBibles.cjs): every way of copying leaves them there.
test("the button's, the opening and the closing copies go without the Bíblias; a day copied alone says which it lacks", async () => {
    const { system, store, dataDir } = sys();
    const verses = (file) => { const db = new (require("node:sqlite").DatabaseSync)(file, { readOnly: true }); try { return db.prepare("SELECT COUNT(*) AS n FROM bible_verse").get().n; } finally { db.close(); } };
    store.importRows("BibleVerse", [1, 2, 3].map((verse) => ({ id: `NVI-${verse}`, version: "NVI", book: "João", chapter: 1, verse, text: "No princípio" })));
    for (const { file } of [await system.backupSoon("ao abrir"), await system.backupSoon("manual"), system.backupNow("ao fechar")]) {
        assert.equal(verses(file), 0);
        assert.deepEqual(fs.readdirSync(path.dirname(file)).sort(), [path.basename(file), `keryx-biblias-${store.pcId}.db`].sort());
        assert.equal(verses(path.join(path.dirname(file), `keryx-biblias-${store.pcId}.db`)), 3);
    }
    const [day] = fs.readdirSync(path.join(dataDir, "backups")).filter((n) => /^keryx-\d/.test(n));
    const rig = restoreRig({ answer: 1, picked: (usb) => path.join(usb, day) });
    fs.copyFileSync(path.join(dataDir, "backups", day), path.join(rig.usb, day));
    await rig.system.ops.chooseRestoreBackupFile(null);
    assert.match(rig.prompts[0].detail, /1 Bíblia não está junto deste backup \(NVI\)\. Instale de novo depois, em Configurações › Bíblias instaladas\./);
    fs.copyFileSync(path.join(dataDir, "backups", `keryx-biblias-${store.pcId}.db`), path.join(rig.usb, `keryx-biblias-${store.pcId}.db`));
    await rig.system.ops.chooseRestoreBackupFile(null);
    assert.doesNotMatch(rig.prompts[1].detail, /Bíblia/);
    rig.store.close();
    store.close();
});

// The console opens during the opening copy (PERF-010), so KERYX can close in it.
test("closed during the opening copy: the closing backup stays the day's, never the copy made before it", async () => {
    const { system, store, dataDir } = sys();
    store.call("Song", "create", [{ title: "Hino" }]);
    const opening = system.backupSoon("ao abrir");
    store.call("Song", "create", [{ title: "Feita no culto" }]);
    const { file } = system.backupNow("ao fechar");
    store.close();
    assert.equal(await opening, null);
    const copy = new (require("node:sqlite").DatabaseSync)(file, { readOnly: true });
    assert.equal(copy.prepare("SELECT COUNT(*) AS n FROM song").get().n, 2);
    copy.close();
    assert.ok(fs.existsSync(path.join(dataDir, "backups", path.basename(file))));
    assert.deepEqual(fs.readdirSync(path.join(dataDir, "backups")), [path.basename(file)], "nor does the copy not used stay beside it");
});

test("Fazer backup agora during the opening copy makes its own, with what changed since KERYX opened", async (t) => {
    const { system, store, dataDir } = sys();
    store.call("Song", "create", [{ title: "Hino" }]);
    // The opening copy made, and still on its way to a slow pen drive.
    const backup = require("./backup.cjs");
    const real = backup.prepareBackup;
    let made;
    let land;
    const copied = new Promise((r) => { made = r; });
    const landed = new Promise((r) => { land = r; });
    let copies = 0;
    t.mock.method(backup, "prepareBackup", async (args) => {
        copies += 1;
        const file = await real(args);
        if (copies === 1) { made(); await landed; }
        return file;
    });
    const opening = system.backupSoon("ao abrir");
    await copied;
    store.call("Song", "create", [{ title: "Feita agora" }]);
    const asked = Promise.all([system.ops.backupNow(), system.ops.backupNow()]);
    land();
    await asked;
    assert.ok((await opening).file);
    assert.equal(copies, 2, "the button asked twice is still one copy");
    const [file, ...others] = fs.readdirSync(path.join(dataDir, "backups"));
    assert.deepEqual(others, []);
    const copy = new (require("node:sqlite").DatabaseSync)(path.join(dataDir, "backups", file), { readOnly: true });
    assert.equal(copy.prepare("SELECT COUNT(*) AS n FROM song").get().n, 2);
    copy.close();
    store.close();
});

test("the backup-failed notice keeps the error's own words (DEZ-426)", () => {
    const bodies = [];
    const failing = (message) => {
        const { system } = sys({}, { store: { pcId: "x", backupTo: () => { throw new Error(message); } }, notifications: { add: (n) => bodies.push(n.body), remove() {} } });
        assert.throws(() => system.backupNow("manual"));
    };
    failing("Acesso negado aos arquivos");
    failing("Sem permissões. ");
    assert.deepEqual(bodies, ["Acesso negado aos arquivos. Confira a pasta de backup e o espaço disponível.", "Sem permissões. Confira a pasta de backup e o espaço disponível."]);
});

test("Console: confirm on close is on unless turned off; login only when installed", async () => {
    const { system, saved, store } = sys();
    assert.deepEqual(await system.ops.machineGet(), { confirmClose: true, login: { available: false, on: false, blocked: false } });
    await system.ops.machineSet(null, { confirmClose: false });
    assert.equal(saved.machine.confirmClose, false);
    await assert.rejects(() => system.ops.loginSet(null, { on: true }), /instalado/);
    assert.deepEqual(loginItemArgs(true, "C:/KERYX.exe"), { openAtLogin: true, path: "C:/KERYX.exe" });
    store.close();
});

test("Console: the zoom is this computer's, through the console's zoom", async () => {
    const { createConsoleZoom } = require("./consoleZoom.cjs");
    const holder = {};
    const { system, saved, store } = sys({}, { consoleZoom: { get: () => holder.zoom.get(), set: (z) => holder.zoom.set(z), command: (cmd) => holder.zoom.command(cmd) } });
    holder.zoom = createConsoleZoom({ settings: { get: (k, d) => (k in saved ? saved[k] : d), set: (k, v) => { saved[k] = v; } }, getWindow: () => null });
    assert.equal((await system.ops.machineGet()).zoom, 1);
    assert.equal((await system.ops.machineSet(null, { zoom: 1.25 })).zoom, 1.25);
    assert.equal(saved.consoleZoom, 1.25);
    assert.equal((await system.ops.machineSet(null, { confirmClose: false })).zoom, 1.25, "the other choice leaves it");
    assert.deepEqual(await system.ops.zoomStep(null, { dir: 1 }), { zoom: 1.5 }, "Ctrl+wheel up: one step in");
    assert.deepEqual(await system.ops.zoomStep(null, { dir: -1 }), { zoom: 1.25 });
    store.close();
});

test("Novidades: pending after an update until seen", async () => {
    const { system, saved, store } = sys({ whatsNew: { from: "0.2.13", to: "0.2.14" } });
    assert.deepEqual(await system.ops.whatsNew(), { pending: { from: "0.2.13", to: "0.2.14" }, version: "0.0.0" });
    await system.ops.whatsNewSeen();
    assert.equal(saved.whatsNew, null);
    assert.deepEqual((await system.ops.whatsNew()).pending, null);
    store.close();
});

// Relatar um problema: the report goes over the internet (a fetch answering
// from a script); offline it stays queued in <data>/relatos; the e-mail
// reserve puts the zip in Downloads, shows it, opens the mailto and takes the
// report out of the queue; `opened` false when no e-mail program takes it.
function reportRig({ openFails = false, answers = [] } = {}) {
    const downloads = fs.mkdtempSync(path.join(os.tmpdir(), "keryx-dl-"));
    const calls = { shown: [], opened: [], posted: [] };
    const shell = {
        showItemInFolder: (f) => calls.shown.push(f),
        openExternal: async (href) => { if (openFails) throw new Error("no handler"); calls.opened.push(href); },
    };
    const fetch = async (url, init) => {
        calls.posted.push(Buffer.from(init.body).toString("latin1"));
        const a = answers.shift() ?? "offline";
        if (a === "offline") throw new TypeError("fetch failed");
        return { status: a.status, json: async () => a.body ?? {} };
    };
    const logs = fs.mkdtempSync(path.join(os.tmpdir(), "keryx-logs-"));
    fs.writeFileSync(path.join(logs, "keryx-2026-10-20.log"), "10:00:00 error [renderer:Console] boom\n");
    const logger = { info() {}, warn() {}, error() {}, recentFiles: () => [path.join(logs, "keryx-2026-10-20.log")] };
    const screen = { getAllDisplays: () => [], getPrimaryDisplay: () => ({ id: 0 }) };
    const r = sys({}, {
        app: { getVersion: () => "0.2.20", isPackaged: false, getName: () => "KERYX", getPath: (k) => (k === "downloads" ? downloads : os.tmpdir()), getAppMetrics: () => [{ pid: 1, type: "Browser", cpu: { percentCPUUsage: 2 }, memory: { workingSetSize: 102400 } }], getGPUInfo: async () => ({ gpuDevice: [{ vendorId: 0x8086, deviceId: 0x5917, active: true }] }), getGPUFeatureStatus: () => ({ webgl: "enabled" }) },
        BrowserWindow: { getAllWindows: () => [] },
        shell, logger, screen, outputs: { list: () => ({ outputs: [] }) }, fetch,
    });
    return { ...r, calls, downloads };
}

test("Relatar um problema sends the report and its diagnostic, with no e-mail", async () => {
    const { system, store, calls, downloads, dataDir, saved } = reportRig({ answers: [{ status: 200, body: { code: "R-ABCD" } }] });
    const out = await system.ops.report(null, { text: "O vídeo travou", doing: "Apertei Esc", contact: "Pr. Marcos", include: true, church: "Igreja X" });
    assert.equal(out.status, "sent");
    assert.equal(out.code, "R-ABCD");
    assert.equal(calls.posted.length, 1);
    for (const piece of ["sistema.json", "desempenho.json", "relato.txt", "logs/keryx-2026-10-20.log", "\"contact\":\"Pr. Marcos\"", "\"church\":\"Igreja X\"", "\"version\":\"0.2.20\""]) assert.ok(calls.posted[0].includes(piece), piece);
    assert.ok(saved.installId, "one id per computer, for the daily limit");
    assert.ok(calls.posted[0].includes(`"install":"${saved.installId}"`));
    assert.deepEqual(fs.readdirSync(path.join(dataDir, "relatos")), [], "sent: nothing stays");
    assert.deepEqual(fs.readdirSync(downloads), []);
    assert.deepEqual(calls.opened, []);
    store.close();
});

test("Relatar um problema offline: queued, then the e-mail reserve takes it out", async () => {
    const { system, store, calls, downloads } = reportRig();
    const out = await system.ops.report(null, { text: "O vídeo travou", doing: "Apertei Esc", include: true, church: "Igreja X" });
    assert.equal(out.status, "queued");
    assert.match(out.code, /^R-[0-9A-Z]{4}$/);
    const queue = await system.ops.reportQueue();
    assert.deepEqual(queue.map((r) => [r.id, r.refused, r.hasZip]), [[out.id, null, true]]);
    const mail = await system.ops.reportMail(null, { id: out.id });
    assert.match(path.basename(mail.file), /^keryx-diagnostico-\d{4}-\d{2}-\d{2}-\d{4}\.zip$/);
    assert.equal(path.dirname(mail.file), downloads);
    assert.ok(fs.readFileSync(mail.file).includes(Buffer.from("relato.txt")));
    assert.deepEqual(calls.shown, [mail.file]);
    assert.equal(mail.opened, true);
    assert.match(calls.opened[0], /^mailto:davigoncalves207@gmail\.com\?subject=KERYX%200\.2\.20%20%C2%B7%20problema%20R-/);
    assert.match(mail.body, /Igreja X · KERYX 0\.2\.20/);
    assert.ok(mail.body.includes(`Anexe o arquivo ${path.basename(mail.file)}`));
    assert.deepEqual(await system.ops.reportQueue(), [], "out of the queue: it never arrives twice");
    await assert.rejects(system.ops.reportMail(null, { id: out.id }), /já não está na fila/);
    store.close();
});

test("the diagnostic comes out with a log that is gone (DEZ-044)", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "keryx-logs-"));
    const target = path.join(dir, "diag.zip");
    fs.writeFileSync(path.join(dir, "hoje.log"), "linha\n");
    const { system, store } = sys({}, {
        app: { getVersion: () => "0.0.0", isPackaged: false, getName: () => "KERYX" },
        dialog: { showSaveDialog: async () => ({ filePath: target }) }, BrowserWindow: { getFocusedWindow: () => null, getAllWindows: () => [] },
        screen: { getAllDisplays: () => [], getPrimaryDisplay: () => ({ id: 0 }) }, outputs: { list: () => ({ outputs: [] }) },
        logger: { info() {}, warn() {}, error() {}, recentFiles: () => [path.join(dir, "hoje.log"), path.join(dir, "apagado.log")] },
    });
    let timer;
    const late = new Promise((_, no) => { timer = setTimeout(() => no(new Error("ainda esperando")), 8000); });
    try {
        assert.equal((await Promise.race([system.ops.diagnostics(null), late])).file, target);
    } finally {
        clearTimeout(timer);
    }
    const zip = fs.readFileSync(target);
    assert.ok(zip.includes(Buffer.from("logs/hoje.log")) && !zip.includes(Buffer.from("apagado.log")));
    store.close();
});

test("Exportar tudo names what stayed out as the Mídia does (DEZ-044)", async () => {
    const target = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "keryx-out-")), "tudo.zip");
    const { system, store, dataDir } = sys({}, { dialog: { showSaveDialog: async () => ({ filePath: target }) }, BrowserWindow: { getFocusedWindow: () => null } });
    fs.mkdirSync(path.join(dataDir, "media"));
    for (const n of ["x1.mp4", "x2.png"]) fs.writeFileSync(path.join(dataDir, "media", n), "preso");
    store.call("Media", "create", [{ title: "Clipe de domingo", type: "video", file_url: "keryx-media://x1.mp4" }]);
    const { open } = fs.promises;
    fs.promises.open = async () => { throw Object.assign(new Error("EBUSY"), { code: "EBUSY" }); };
    try {
        const out = await system.ops.exportAll(null);
        assert.deepEqual([out.media, out.left], [0, ["Clipe de domingo", "x2.png"]]);
    } finally {
        fs.promises.open = open;
    }
    store.close();
});

test("Relatar um problema refused, without the diagnostic, and with no e-mail program", async () => {
    const { system, store, calls, downloads } = reportRig({ openFails: true, answers: [{ status: 429, body: { code: "rate" } }] });
    const out = await system.ops.report(null, { text: "Travou", include: false });
    assert.deepEqual([out.status, out.reason], ["refused", "rate"]);
    assert.ok(!calls.posted[0].includes("name=\"diag\""));
    const mail = await system.ops.reportMail(null, { id: out.id });
    assert.equal(mail.file, null);
    assert.equal(mail.opened, false, "the console then shows the address and the text");
    assert.deepEqual(fs.readdirSync(downloads), []);
    assert.deepEqual(calls.shown, []);
    assert.doesNotMatch(mail.body, /Anexe/);
    await assert.rejects(system.ops.report(null, { text: "  " }), /Escreva o que aconteceu/);
    store.close();
});

test("desempenho: every window by its page, the GPU, and a report even when Chromium says nothing", async () => {
    const win = (pid, url) => ({ isDestroyed: () => false, webContents: { getOSProcessId: () => pid, getURL: () => url } });
    const app = {
        getVersion: () => "0.2.20",
        isPackaged: false,
        getAppMetrics: () => [{ pid: 7, type: "Tab", cpu: { percentCPUUsage: 4 }, memory: { workingSetSize: 204800 } }],
        getGPUInfo: async () => ({ gpuDevice: [{ vendorId: 0x1002, deviceId: 0x15d8, active: true }] }),
        getGPUFeatureStatus: () => ({ webgl: "enabled" }),
    };
    const { system, store } = sys({}, { app, BrowserWindow: { getAllWindows: () => [win(7, "http://127.0.0.1:7700/Projection")] } });
    const perf = await system.performance();
    assert.equal(perf.processes[0].label, "Projeção");
    assert.equal(perf.processes[0].memMB, 200);
    assert.equal(perf.gpu.active.vendor, "AMD");
    assert.ok(perf.machine.threads > 0 && perf.machine.memoryGB > 0);
    store.close();

    const bare = sys({}, { app: { getVersion: () => "0", isPackaged: false, getGPUInfo: async () => { throw new Error("no gpu"); } }, BrowserWindow: {} });
    const none = await bare.system.performance();
    assert.deepEqual(none.processes, []);
    assert.equal(none.gpu.active, null);
    bare.store.close();
});

test("syncingFrom: a computer that syncs through the account is asked; not paired, or one that synced by the folder before, is not", () => {
    const engine = { computers: [{ pc: "a" }, { pc: "b", removed: { at: "x" } }] };
    assert.equal(syncingFrom({ folder: "G:/igreja", paired: true, engine }), null, "the folder went in PR 4");
    assert.deepEqual(syncingFrom({ store: "drive", folder: null, paired: true, engine }), { others: 1 });
    assert.equal(syncingFrom({ store: "drive", paired: false }), null);
    assert.equal(syncingFrom({ store: "folder", folder: null, paired: true }), null);
    assert.equal(syncingFrom(null), null);
});

// DEZ-024: the restart closed every window at once, unsaved changes and all.
test("Instalar e reiniciar: only after every page with unsaved changes let go", async () => {
    const calls = [];
    const updater = (status) => ({ state: () => ({ status }), enabled: () => true, installAndRestart: () => calls.push("install") });
    let answer = false;
    let quiet = null;
    const letGo = async (opts) => { calls.push("ask"); quiet = opts.quiet; return answer; };
    const ready = sys({}, { updater: updater("downloaded"), letGo }).system;
    const kept = await ready.ops.updateInstall(null, {});
    assert.equal(kept.kept, true, "the popup leaves Reiniciando…");
    assert.deepEqual(calls, ["ask"]);
    assert.equal(quiet, false, "a click: the question may come up");
    await ready.ops.updateInstall(null, { auto: true });
    assert.equal(quiet, true, "the countdown never asks");
    calls.length = 1;
    answer = true;
    const gone = await ready.ops.updateInstall(null, {});
    assert.equal(gone.kept, undefined);
    assert.deepEqual(calls, ["ask", "ask", "install"]);
    // Nothing downloaded: no window closes for it.
    calls.length = 0;
    await sys({}, { updater: updater("idle"), letGo }).system.ops.updateInstall(null, {});
    assert.deepEqual(calls, ["install"]);
});

// DEZ-323: the popup's countdown is a guess of the page; main knows the air.
test("the update's countdown never restarts KERYX over the air; a click still does", async () => {
    const calls = [];
    let air = true;
    const updater = { state: () => ({ status: "downloaded" }), enabled: () => true, installAndRestart: () => calls.push("install") };
    const { system, store } = sys({}, { updater, letGo: async () => true, onAir: () => air });
    assert.equal((await system.ops.updateInstall(null, { auto: true })).kept, true);
    assert.deepEqual(calls, []);
    await system.ops.updateInstall(null, {});
    assert.deepEqual(calls, ["install"], "Instalar mesmo assim");
    air = false;
    await system.ops.updateInstall(null, { auto: true });
    assert.deepEqual(calls, ["install", "install"]);
    store.close();
});

// DEZ-355: the popup's first minutes are KERYX's, not the console page's.
test("the update's state says when this KERYX opened, and whether after a crash", async () => {
    const { system, store } = sys({ updates: { auto: true } }, { launch: () => ({ launchedAt: 1000, afterCrash: true }) });
    assert.deepEqual(await system.ops.updateState(), { status: "disabled", auto: true, launchedAt: 1000, afterCrash: true });
    assert.equal((await system.ops.updateSetAuto(null, { on: false })).launchedAt, 1000);
    store.close();
});
