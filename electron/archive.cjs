// "Exportar tudo" / "Importar": the database plus the media folder in one zip.
//
//   keryx-export.zip
//     manifest.json         { format, version, app, exportedAt, counts }
//     keryx.db              a consistent copy of the database
//     media/<file>          every uploaded file
//
// Import never touches the live database (it is open, and on Windows open
// files cannot be replaced). It validates the zip, extracts it into
// <dataDir>/pending-import/ and, once the operator said yes
// (confirmPendingImport), the next launch swaps it in before the database is
// opened (applyPendingImport). Staging nobody confirmed is thrown away there.
// The data it replaces is moved to <dataDir>/before-import-<time>/, never
// deleted.
//
// Pure Node (no Electron), so it is unit tested.

const fs = require("node:fs");
const path = require("node:path");
const { pipeline } = require("node:stream/promises");
const { DatabaseSync } = require("node:sqlite");
const yauzl = require("yauzl");
const { writeZipLeaving } = require("./zipWrite.cjs");
const { retrying, isBusy, pause } = require("./retry.cjs");
const { timeStamp } = require("./backup.cjs");
const { besideBackup, fillBibles } = require("./backupBibles.cjs");

const FORMAT = "keryx-export";
const VERSION = 1;
const PENDING = "pending-import";
// The operator's yes, inside the staging folder (DEZ-037): without it a
// staging cut short (KERYX closed during "Importando…", the power gone) or
// one that failed to go in was swapped in at a later launch.
const CONFIRMED = "confirmed.json";
const MAX_MANIFEST_BYTES = 64 * 1024;
// What an import may take (the 0.2.19 audit): the zip says each entry's size
// and yauzl checks the bytes against it while reading, so an entry that
// would not fit is refused before any of it is written, and staging never
// fills the disk. A church's export is its database (MBs) and its whole
// media folder (many GB of videos is normal), so there is no cap per media
// file: the disk's free space is the limit, keeping MIN_FREE_BYTES for the
// live database, the backups and Windows.
const MAX_ENTRIES = 100000;
const MAX_DB_BYTES = 4 * 1024 ** 3;
const MIN_FREE_BYTES = 512 * 1024 ** 2;
const freeSpaceOf = (dir) => {
    const st = fs.statfsSync(dir);
    return Number(st.bavail) * Number(st.bsize);
};
const ENTRY = /^(manifest\.json|keryx\.db|media\/|media\/[A-Za-z0-9][A-Za-z0-9._-]*)$/;

class ArchiveError extends Error {
    constructor(message) {
        super(message);
        this.name = "ArchiveError";
    }
}

// Already-compressed media is stored as is; recompressing a 500 MB video
// costs minutes and saves nothing.
const COMPRESSIBLE = new Set([".db", ".json", ".svg", ".txt"]);

// -> { file, media, bytes, left } (left: the media files that could not be
// read and stayed out; the manifest names them too, DEZ-044)
async function exportAll({ store, mediaDir, target, appVersion = "0", now = new Date() }) {
    const dbCopy = `${target}.db.partial`;
    const partial = `${target}.partial`;
    fs.rmSync(dbCopy, { force: true });
    fs.rmSync(partial, { force: true });
    try {
        store.backupTo(dbCopy);
        const mediaFiles = fs.existsSync(mediaDir)
            ? fs.readdirSync(mediaDir, { withFileTypes: true }).filter((e) => e.isFile() && /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(e.name))
            : [];

        // A file held or gone is known before many GB are written; one whose
        // reading fails half-way (a bad sector) makes the zip again without it.
        const closed = [];
        for (const { name } of mediaFiles) {
            try {
                await (await fs.promises.open(path.join(mediaDir, name), "r")).close();
            } catch {
                closed.push(`media/${name}`);
            }
        }
        const nameOf = (entry) => entry.slice("media/".length);
        let taken = [];
        const parts = (failed) => {
            const left = [...closed, ...failed];
            taken = mediaFiles.filter((f) => !left.includes(`media/${f.name}`));
            return [
                { entry: "manifest.json", buffer: Buffer.from(JSON.stringify({
                    format: FORMAT,
                    version: VERSION,
                    app: appVersion,
                    exportedAt: now.toISOString(),
                    counts: { media: taken.length },
                    // Only the first ones: an import reads 64 kB of manifest.
                    ...(left.length ? { left: left.slice(0, 200).map(nameOf) } : {}),
                }, null, 2)) },
                { entry: "keryx.db", file: dbCopy },
                ...taken.map((f) => ({ entry: `media/${f.name}`, file: path.join(mediaDir, f.name), compress: COMPRESSIBLE.has(path.extname(f.name).toLowerCase()) })),
            ];
        };
        const failed = await writeZipLeaving(partial, parts, (entry) => entry.startsWith("media/"));
        fs.renameSync(partial, target);
        return { file: target, media: taken.length, bytes: fs.statSync(target).size, left: [...closed, ...failed].map(nameOf) };
    } finally {
        fs.rmSync(dbCopy, { force: true });
        fs.rmSync(partial, { force: true });
    }
}

function openZip(file) {
    return new Promise((resolve, reject) => {
        yauzl.open(file, { lazyEntries: true }, (err, zip) => (err ? reject(new ArchiveError("O arquivo não é um zip válido.")) : resolve(zip)));
    });
}

const openEntry = (zip, entry) => new Promise((resolve, reject) => zip.openReadStream(entry, (err, stream) => (err ? reject(err) : resolve(stream))));

async function readAll(stream, limit) {
    const chunks = [];
    let size = 0;
    for await (const chunk of stream) {
        size += chunk.length;
        if (size > limit) throw new ArchiveError("O arquivo de exportação é inválido (manifest grande demais).");
        chunks.push(chunk);
    }
    return Buffer.concat(chunks);
}

function checkDatabase(file) {
    let db;
    try {
        db = new DatabaseSync(file, { readOnly: true });
        const ok = db.prepare("PRAGMA quick_check").get();
        if (!ok || Object.values(ok)[0] !== "ok") throw new Error("quick_check failed");
        db.prepare("SELECT 1 FROM profile LIMIT 1").get();
        db.prepare("SELECT 1 FROM song LIMIT 1").get();
    } catch {
        throw new ArchiveError("O banco de dados dentro do arquivo está corrompido ou não é do KERYX.");
    } finally {
        if (db) db.close();
    }
}

// The write-ahead log beside a database holds its latest changes (KERYX
// restarts with app.exit, or died): folded into the file, the database is
// whole on its own.
function foldWal(file) {
    const db = new DatabaseSync(file);
    try {
        db.exec("PRAGMA wal_checkpoint(TRUNCATE)");
    } finally {
        db.close();
    }
}

// The staged database takes this computer's id already here, before the
// question: one that cannot be written is refused then, not after the restart.
function prepareStaged(staging, dataDir, pcId = null) {
    try {
        keepComputerId(path.join(staging, "keryx.db"), path.join(dataDir, "keryx.db"), pcId);
    } catch (err) {
        throw new ArchiveError(`Não foi possível preparar os dados (${err.message}). Confira o espaço livre no disco e tente de novo.`);
    }
}

// Validates the zip and extracts it to <dataDir>/pending-import/. Nothing
// live is changed. Returns { media, manifest }. `freeSpace` and the limits
// are there for the tests.
async function stageImport({ zipFile, dataDir, freeSpace = freeSpaceOf, maxEntries = MAX_ENTRIES, maxDbBytes = MAX_DB_BYTES, minFree = MIN_FREE_BYTES }) {
    const staging = path.join(dataDir, PENDING);
    fs.rmSync(staging, { recursive: true, force: true });
    fs.mkdirSync(path.join(staging, "media"), { recursive: true });

    const zip = await openZip(zipFile);
    let manifest = null;
    let hasDb = false;
    let media = 0;
    try {
        if (zip.entryCount > maxEntries) throw new ArchiveError("O arquivo tem itens demais para uma exportação do KERYX.");
        await new Promise((resolve, reject) => {
            zip.on("error", reject);
            zip.on("end", resolve);
            zip.on("entry", async (entry) => {
                try {
                    const name = entry.fileName;
                    if (!ENTRY.test(name)) throw new ArchiveError(`O arquivo contém um item inesperado (${name.slice(0, 60)}). Importe apenas exportações do KERYX.`);
                    if (!name.endsWith("/")) {
                        const stream = await openEntry(zip, entry);
                        if (name === "manifest.json") {
                            manifest = JSON.parse((await readAll(stream, MAX_MANIFEST_BYTES)).toString("utf8"));
                        } else {
                            const size = Number(entry.uncompressedSize) || 0;
                            if (name === "keryx.db" && size > maxDbBytes) throw new ArchiveError("O banco de dados dentro do arquivo é grande demais para ser do KERYX.");
                            if (size + minFree > freeSpace(staging)) throw new ArchiveError("Não há espaço livre no disco para importar este arquivo. Libere espaço e tente de novo.");
                            await pipeline(stream, fs.createWriteStream(path.join(staging, name)));
                            if (name === "keryx.db") hasDb = true;
                            else media++;
                        }
                    }
                    zip.readEntry();
                } catch (err) {
                    reject(err);
                }
            });
            zip.readEntry();
        });
    } catch (err) {
        fs.rmSync(staging, { recursive: true, force: true });
        if (err instanceof SyntaxError) throw new ArchiveError("O arquivo de exportação é inválido (manifest ilegível).");
        // The zip library's own errors (no .code, unlike file-system errors).
        if (!(err instanceof ArchiveError) && !err.code) {
            throw new ArchiveError(/invalid relative path/.test(err.message)
                ? "O arquivo contém um item inesperado. Importe apenas exportações do KERYX."
                : "O arquivo zip está danificado ou incompleto.");
        }
        throw err;
    } finally {
        zip.close();
    }

    try {
        if (!manifest || manifest.format !== FORMAT) throw new ArchiveError("Este arquivo não é uma exportação do KERYX.");
        if (manifest.version > VERSION) throw new ArchiveError("Esta exportação foi feita por uma versão mais nova do KERYX. Atualize o KERYX e tente de novo.");
        if (!hasDb) throw new ArchiveError("A exportação não contém o banco de dados.");
        checkDatabase(path.join(staging, "keryx.db"));
        prepareStaged(staging, dataDir);
    } catch (err) {
        fs.rmSync(staging, { recursive: true, force: true });
        throw err;
    }
    return { media, manifest };
}

// "Restaurar um backup": a daily backup (keryx-YYYY-MM-DD.db) staged like an
// import, so the next launch swaps it in and keeps today's data in
// before-import-<time>/. The media folder staged with it is today's (hard
// links: instant, no extra space; a copy where links are not possible) plus
// whatever only the backup's media mirror still has (files deleted since),
// so the songs and avisos brought back find their files. Returns
// { media, fromBackup, lostBibles }. `damaged`: the database here is the one
// being rescued (dataRescue.cjs), so nothing of it is brought; `pcId`: this
// computer's id, which it may not be able to say.
const MEDIA_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

async function stageRestore({ dataDir, dbFile, mediaDir, mirrorDir = null, pcId = null, damaged = false }) {
    const staging = path.join(dataDir, PENDING);
    const target = path.join(staging, "media");
    fs.rmSync(staging, { recursive: true, force: true });
    fs.mkdirSync(target, { recursive: true });
    const names = (dir) => {
        try {
            return fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isFile() && MEDIA_NAME.test(e.name) && !e.name.endsWith(".partial")).map((e) => e.name);
        } catch {
            return [];
        }
    };
    try {
        const stagedDb = path.join(staging, "keryx.db");
        // Each copy keeps the source's read-only mark (a CD, a protected
        // file), and KERYX could never open on it: taken off.
        const bring = async (from, to) => {
            await fs.promises.copyFile(from, to);
            await fs.promises.chmod(to, 0o666);
        };
        await bring(dbFile, stagedDb);
        const wal = fs.existsSync(`${dbFile}-wal`);
        if (wal) await bring(`${dbFile}-wal`, `${stagedDb}-wal`);
        try {
            if (wal) foldWal(stagedDb);
            checkDatabase(stagedDb);
        } catch {
            throw new ArchiveError("Este backup está corrompido ou não é do KERYX. Escolha outro dia.");
        }
        prepareStaged(staging, dataDir, pcId);
        const lostBibles = bringBibles(stagedDb, damaged ? null : path.join(dataDir, "keryx.db"), dbFile);
        let media = 0;
        let fromBackup = 0;
        for (const name of names(mediaDir)) {
            const from = path.join(mediaDir, name);
            const to = path.join(target, name);
            try {
                fs.linkSync(from, to);
            } catch {
                await fs.promises.copyFile(from, to);
            }
            media += 1;
        }
        if (mirrorDir) {
            for (const name of names(mirrorDir)) {
                const to = path.join(target, name);
                if (fs.existsSync(to)) continue;
                await bring(path.join(mirrorDir, name), to);
                media += 1;
                fromBackup += 1;
            }
        }
        return { media, fromBackup, lostBibles };
    } catch (err) {
        fs.rmSync(staging, { recursive: true, force: true });
        throw err;
    }
}

// A day's copy has no Bíblias of its own (backupBibles.cjs): the staged one
// gets them from the database it takes the place of (`live`), else from the
// file beside the backup. A damaged one could give half an edition and say
// nothing: null then. -> the siglas neither has.
function bringBibles(staged, live, dbFile) {
    try {
        return fillBibles({ staged, live, files: besideBackup(dbFile) });
    } catch (err) {
        throw new ArchiveError(`Não foi possível preparar os dados (${err.message}). Confira o espaço livre no disco e tente de novo.`);
    }
}

// The yes goes first: whatever cannot be removed after it is only a leftover.
function discardPendingImport(dataDir) {
    const staging = path.join(dataDir, PENDING);
    try {
        fs.rmSync(path.join(staging, CONFIRMED), { force: true, maxRetries: 5, retryDelay: 100 });
    } finally {
        fs.rmSync(staging, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
}

// The folders the replaced data went to, the oldest name first.
const asides = (dataDir) => fs.readdirSync(dataDir).filter((n) => /^before-import-\d{8}-\d{6}$/.test(n)).sort();

// Written only after the operator's answer, right before the restart: what
// it is ("import" | "restore"), the backup's day and, on a computer that
// syncs, their choice ("all" | "leave"), which so never outlives the swap.
// `had`: the folders older imports left here (begunSwap). `pcId`: as in stageRestore.
function confirmPendingImport(dataDir, { kind = "import", day = "", sync = null, pcId = null, now = new Date() } = {}) {
    const file = path.join(dataDir, PENDING, CONFIRMED);
    fs.writeFileSync(`${file}.partial`, JSON.stringify({ kind, day, sync, pcId, at: now.toISOString(), had: asides(dataDir) }), { flush: true });
    fs.renameSync(`${file}.partial`, file);
}

function confirmedImport(dataDir) {
    try {
        const yes = JSON.parse(fs.readFileSync(path.join(dataDir, PENDING, CONFIRMED), "utf8"));
        return yes && typeof yes === "object" && yes.kind ? yes : null;
    } catch {
        return null;
    }
}

function hasPendingImport(dataDir) {
    return fs.existsSync(path.join(dataDir, PENDING, "keryx.db"));
}

// The computer's sync id (_meta.pc_id, store.cjs) belongs to the computer,
// not to the data: an export imported on another computer, or a backup
// restored there, would otherwise bring the first one's id and both would
// write the same folder of the sync (docs/desktop-architecture.md §8b). The
// staged database takes the id of the database it replaces; with none here,
// it loses its own and the store makes a new one. `known`: the id when that
// database cannot be read. Returns "kept" | "new".
function keepComputerId(stagedDb, liveDb, known = null) {
    let liveId = null;
    if (fs.existsSync(liveDb)) {
        let db;
        try {
            db = new DatabaseSync(liveDb, { readOnly: true });
            liveId = db.prepare("SELECT value FROM _meta WHERE key = 'pc_id'").get()?.value || null;
        } catch { /* no _meta yet (before 0.2.18): a new id */ } finally {
            if (db) db.close();
        }
    }
    liveId ||= known;
    const db = new DatabaseSync(stagedDb);
    try {
        db.exec("CREATE TABLE IF NOT EXISTS _meta (key TEXT PRIMARY KEY, value TEXT)");
        if (liveId) db.prepare("INSERT OR REPLACE INTO _meta (key, value) VALUES ('pc_id', ?)").run(liveId);
        else db.prepare("DELETE FROM _meta WHERE key = 'pc_id'").run();
    } finally {
        db.close();
    }
    return liveId ? "kept" : "new";
}

// An antivirus or Explorer holds a file for a moment (retry.cjs): the rename
// is tried again for about 3 seconds before the swap gives up.
const RENAME_WAITS = Array(11).fill(250);
const renameHeld = (from, to, wait) => retrying(() => fs.renameSync(from, to), RENAME_WAITS, { wait });

// Call at startup, before the database is opened and only by the KERYX that
// holds the single-instance lock (another one's staging may still be going
// on). Returns null when nothing was confirmed (a leftover is thrown away),
// else { archived, pcId: "kept" | "new", kind, day, sync }. When it throws,
// the live data is as it was (what could not be put back is in the error's
// `archived`) and the staging is gone: that import is over.
function applyPendingImport(dataDir, now = new Date(), { wait = pause, log = () => {} } = {}) {
    if (!fs.existsSync(path.join(dataDir, PENDING))) return null;
    const yes = confirmedImport(dataDir);
    try {
        if (!yes) {
            log("[keryx-import] preparação não confirmada (o KERYX fechou antes da resposta): descartada");
            return null;
        }
        return { ...swapIn(dataDir, now, wait, yes.had, yes.pcId), kind: yes.kind, day: yes.day || "", sync: yes.sync || null };
    } finally {
        try {
            discardPendingImport(dataDir);
        } catch { /* a file still held: without the yes, the next launch only removes it */ }
    }
}

// What the operator reads about it at the next start: { title, body } for the
// bell when it went in, the body of the error box when it did not.
function importWords({ error = "", archived = null, kind = "import", day = "" }) {
    if (error) {
        const kept = archived
            ? `Parte dos dados anteriores ficou na pasta ${archived}. Feche o KERYX e devolva esses arquivos à pasta de dados.`
            : "Os dados anteriores foram mantidos. Para tentar de novo, faça a importação ou a restauração outra vez.";
        return { body: `${kept}\n\n${error}` };
    }
    return {
        title: kind === "restore" ? `Backup${day ? ` de ${day}` : ""} restaurado` : "Importação concluída",
        body: `Os dados de antes estão na pasta “${path.basename(archived || "")}”, dentro da pasta de dados.`,
    };
}

const LIVE = ["media", "keryx.db", "keryx.db-wal", "keryx.db-shm"];

// The folder this very swap already set the old data aside in: one that was
// not here at the yes, so it is never an older import's (their names do not
// say: up to 0.2.39 they were in UTC, DEZ-327). Null when it had not begun.
function begunSwap(dataDir, had) {
    if (!Array.isArray(had)) return null;
    const name = asides(dataDir).filter((n) => !had.includes(n)).at(-1);
    return name ? path.join(dataDir, name) : null;
}

function swapIn(dataDir, now, wait, had, known = null) {
    const staging = path.join(dataDir, PENDING);
    const stagedDb = path.join(staging, "keryx.db");
    const liveDb = path.join(dataDir, "keryx.db");
    const has = (dir, n) => fs.existsSync(path.join(dir, n));
    // The power went in the middle of the swap: it goes on from where it
    // stopped, with the same folder, whatever was already moved or placed.
    let begun = begunSwap(dataDir, had);
    const dbIsIn = Boolean(begun) && has(begun, "keryx.db") && !has(staging, "keryx.db");
    // Never over what is already set aside: another folder, then.
    if (begun && !dbIsIn && LIVE.some((n) => has(begun, n) && has(dataDir, n))) begun = null;
    const archived = begun || path.join(dataDir, `before-import-${timeStamp(now)}`);
    fs.mkdirSync(archived, { recursive: true });
    const moved = begun ? LIVE.filter((n) => has(begun, n)) : []; // live items now in `archived`
    const placed = dbIsIn ? ["keryx.db", "media"].filter((n) => !has(staging, n)) : []; // imported items now in dataDir
    let pcId = "kept";
    try {
        if (!dbIsIn) {
            // Checked again here: nothing live is moved for a database that will not open.
            checkDatabase(stagedDb);
            pcId = keepComputerId(stagedDb, moved.includes("keryx.db") ? path.join(archived, "keryx.db") : liveDb, known);
            // What is set aside is whole in its keryx.db (one day it is copied
            // out and restored); a database that does not open goes as it is.
            if (fs.existsSync(liveDb)) {
                try {
                    foldWal(liveDb);
                } catch { /* its -wal goes beside it */ }
            }
        }
        // The media folder first: it is the one another program holds.
        for (const n of LIVE.filter((x) => has(dataDir, x) && !placed.some((p) => x.startsWith(p)))) {
            renameHeld(path.join(dataDir, n), path.join(archived, n), wait);
            moved.push(n);
        }
        for (const n of ["keryx.db", "media"].filter((x) => !placed.includes(x))) {
            renameHeld(path.join(staging, n), path.join(dataDir, n), wait);
            placed.push(n);
        }
    } catch (err) {
        // Put everything back so the app opens on the data it had. Only what
        // this swap put in place is removed; the live data is never deleted.
        for (const n of placed) {
            try {
                fs.rmSync(path.join(dataDir, n), { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
            } catch { /* the rename below says it */ }
        }
        for (const n of moved) {
            try {
                renameHeld(path.join(archived, n), path.join(dataDir, n), wait);
            } catch { /* best effort */ }
        }
        const failed = isBusy(err) ? new ArchiveError(`Outro programa está usando um arquivo da pasta de dados do KERYX (${err.message}).`) : err;
        try {
            fs.rmdirSync(archived);
        } catch {
            failed.archived = archived; // not empty: something could not be put back; keep it, and say where
        }
        throw failed;
    }
    return { archived, pcId };
}

module.exports = { ArchiveError, FORMAT, exportAll, stageImport, stageRestore, confirmPendingImport, applyPendingImport, discardPendingImport, hasPendingImport, importWords };
