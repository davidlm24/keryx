// "Os dados do KERYX não abriram" (owner's mark 3 of 2026-12-22 = A): the
// database is damaged and the backups are right there, but restoring one only
// exists inside the app that will not open. Before the console, before any
// window: the newest backup that opens is prepared as Restaurar does
// (archive.cjs), Windows asks, and the yes swaps it in and opens it. The
// damaged file goes to before-import-<time>/ with the rest of what was there,
// never deleted. Only for a database that is really damaged: one held by
// another program or a full disk is told as before.
//
// Pure Node (no Electron: the questions come in), so it is unit tested.
const fs = require("node:fs");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");
const archive = require("./archive.cjs");
const { listBackups, newestFirst } = require("./backup.cjs");
const { lostWords } = require("./backupBibles.cjs");

// SQLite: the file is malformed (11), cut short (522) or no database at all (26).
const isDamaged = (err) => err?.code === "ERR_SQLITE_ERROR" && ([11, 26].includes(err.errcode & 0xff) || err.errcode === 522);

// The PC itself went down with KERYX open (the power): its marker is still
// there (runMarker.cjs) and Windows started after its last sign, or the clock
// came back wrong. KERYX alone dying never hurts the database (its log is
// whole), and then the screens come back without waiting for a check.
const powerCut = (marker, now, uptimeMs) => Boolean(marker) && (marker.aliveAt > now || marker.aliveAt < now - uptimeMs);

// The pages of a database that opens: false = damaged. What stops the look
// itself (a file held) says nothing of them.
function looksWhole(file) {
    let db = null;
    try {
        db = new DatabaseSync(file);
        return Object.values(db.prepare("PRAGMA quick_check(1)").get() || {})[0] === "ok";
    } catch (err) {
        return !isDamaged(err);
    } finally {
        if (db) db.close();
    }
}

// The id this computer had, from what can still be read of its database.
function idIn(file) {
    let db = null;
    try {
        db = new DatabaseSync(file, { readOnly: true });
        return db.prepare("SELECT value FROM _meta WHERE key = 'pc_id'").get()?.value || null;
    } catch {
        return null;
    } finally {
        if (db) db.close();
    }
}

// The backups to offer, the best first: this computer's, then those from
// before their names said whose they are, then another computer's. `dirs`: the
// church's folder and the default one, which holds only this computer's; its
// newest name, or the only one there is, says the id nothing else says.
// -> [{ file, day, modified, owner, pcId, other, mirrorDir }]
function rescueBackups(dirs, known = null, now = new Date()) {
    const lists = [...new Set(dirs.filter(Boolean))].map((dir) => listBackups(dir).map((b) => ({ ...b, mirrorDir: path.join(dir, "media") })));
    const all = newestFirst(lists.flat().sort((a, b) => b.day.localeCompare(a.day) || b.modified.localeCompare(a.modified)), now);
    const owners = [...new Set(all.map((b) => b.owner).filter(Boolean))];
    const pcId = known || newestFirst(lists.at(-1) || [], now).find((b) => b.owner)?.owner || (owners.length === 1 ? owners[0] : null);
    const rank = (b) => (!pcId || b.owner === pcId ? 0 : b.owner ? 2 : 1);
    return all.map((b) => ({ ...b, pcId, other: rank(b) === 2 })).sort((a, b) => rank(a) - rank(b));
}

const pad = (n) => String(n).padStart(2, "0");
// "sábado, 19 de dezembro, 22:14": the day its name says; the hour only from a
// file that was not copied since (its own date is that day), the year only
// when it is another.
function whenOf({ day, modified }, now = new Date()) {
    const [y, m, d] = day.split("-").map(Number);
    const date = new Date(y, m - 1, d);
    const at = new Date(modified);
    const words = date.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long", ...(y === now.getFullYear() ? {} : { year: "numeric" }) });
    return `${words}${at.toDateString() === date.toDateString() ? `, ${pad(at.getHours())}:${pad(at.getMinutes())}` : ""}`;
}

// The question, as Electron's dialog takes it, with the Bíblias this backup
// comes without (backupBibles.cjs). Esc is Sair.
const rescueQuestion = (b, now, lost = []) => ({
    type: "warning",
    title: "KERYX",
    message: "Os dados do KERYX não abriram",
    detail: `Restaurar o backup de ${whenOf(b, now)}${b.other ? ", feito em outro computador" : ""}? O arquivo com problema fica guardado na pasta de dados.${lost.length ? `\n\n${lostWords(lost)}` : ""}`,
    buttons: ["Restaurar", "Abrir a pasta de dados", "Sair"],
    defaultId: 0,
    cancelId: 2,
    noLink: true,
});

// Opens the database, or rescues it.
//   open()          the store (db/store.cjs)
//   marker, uptimeMs   the last run's sign of life, how long Windows is up (powerCut)
//   known           this computer's id as the settings keep it
//   ask(question)   → the button pressed
//   showFolder()    the data folder, in Explorer (the question stays)
// -> { store, restored } (restored: what archive.importWords reads, or null),
// or null when the operator chose Sair. Throws what the opening threw when it
// is not a damage, or there is no backup that opens.
async function openOrRescue({ open, dataDir, mediaDir, dirs, marker = null, uptimeMs = Infinity, known = null, ask, showFolder = () => {}, log = () => {}, now = () => new Date() }) {
    const file = path.join(dataDir, "keryx.db");
    let failure = null;
    if (fs.existsSync(file)) {
        // Cut to nothing it would open as a new church's.
        if (!fs.statSync(file).size) failure = new Error("o arquivo está vazio");
        else if (powerCut(marker, now().getTime(), uptimeMs)) {
            const began = Date.now();
            if (!looksWhole(file)) failure = new Error("o arquivo está danificado (quick_check)");
            log(`[keryx-dados] o computador desligou com o KERYX aberto: banco conferido em ${Date.now() - began} ms`);
        }
    }
    const opens = Boolean(failure);
    if (!failure) {
        try {
            return { store: open(), restored: null };
        } catch (err) {
            if (!isDamaged(err)) throw err;
            failure = err;
        }
    }
    log(`[keryx-dados] ${file}: ${failure.message}`);
    for (const b of rescueBackups(dirs, idIn(file) || known, now())) {
        let lost;
        try {
            ({ lostBibles: lost } = await archive.stageRestore({ dataDir, dbFile: b.file, mediaDir, mirrorDir: b.mirrorDir, pcId: b.pcId, damaged: true }));
        } catch (err) {
            log(`[keryx-dados] ${b.file} não serve: ${err.message}`);
            continue; // the one before it
        }
        let answer;
        while ((answer = await ask(rescueQuestion(b, now(), lost))) === 1) await showFolder();
        if (answer !== 0) {
            archive.discardPendingImport(dataDir);
            return null;
        }
        archive.confirmPendingImport(dataDir, { kind: "restore", day: b.day.split("-").reverse().join("/"), pcId: b.pcId });
        const restored = archive.applyPendingImport(dataDir, now(), { log });
        log(`[keryx-dados] ${b.file} restaurado; o que havia está em ${restored.archived}`);
        return { store: open(), restored };
    }
    // No backup to offer: a database that opens all the same goes on as before.
    if (opens) return { store: open(), restored: null };
    throw failure;
}

module.exports = { openOrRescue, rescueBackups, rescueQuestion, whenOf, powerCut, looksWhole, isDamaged };
