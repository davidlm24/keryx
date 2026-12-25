// The day's backup leaves the Bíblias out (owner 2026-12-22, mark 35d = A;
// PERF-007): four editions were 41 MB in every daily copy, half a gigabyte in
// the 14 kept. They stay in ONE file beside the copies,
// keryx-biblias-<computer>.db, written again only when an edition is
// installed or changed here. An edition taken out of KERYX stays in it: an
// older day still finds its own, the ones the church brought from a file
// above all.
//
// What keeps it safe: a daily copy goes without the verses only when that
// file, there and then, holds every edition of this moment. Whatever fails
// with it (no room, a file held, an edition half-way in) and the copy is
// whole, as it always was. Exportar tudo is always whole (archive.cjs).
//
// Pure Node, tested (backupBibles.test.cjs).

const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { DatabaseSync } = require("node:sqlite");
const { diskIsFull } = require("./db/dbErrors.cjs");

const NAME = /^keryx-biblias(?:-([A-Za-z0-9_-]+))?\.db$/;
const biblesFile = (dir, owner = "") => path.join(dir, `keryx-biblias${owner ? `-${owner}` : ""}.db`);

// The copier, in one piece: a thread gets it as text (COPY below), so nothing
// of this module is read inside it but `node`, the parts of Node it uses.
// -> copy({ from: the live database, to: the day's copy, bibles: the file of
// the Bíblias }), which says why the copy is whole, or "".
function copier({ DatabaseSync, fs, path, pathToFileURL }) {
    // The live one is only read, whatever happens here.
    const reading = (file) => `${pathToFileURL(file).href}?mode=ro`;
    const quoted = (name) => `"${String(name).replaceAll('"', '""')}"`;

    // { NVI: "31105 <rev>" }: each edition, how many verses and which install
    // (`bible_revs`, bibleWrite.cjs: a corrected file may have as many).
    function editionsOf(db, at) {
        const meta = (key) => JSON.parse(db.prepare(`SELECT value FROM ${at}._meta WHERE key = ?`).get(key)?.value || "{}");
        if (Object.keys(meta("bible_swaps")).length) throw new Error("uma Bíblia está sendo instalada");
        const revs = meta("bible_revs");
        return Object.fromEntries(db.prepare(`SELECT version, COUNT(*) AS n FROM ${at}.bible_verse GROUP BY version`).all()
            .filter((r) => !String(r.version).startsWith("~")) // staged, not one yet
            .map((r) => [r.version, `${r.n} ${revs[r.version] || ""}`]));
    }

    // What a file of the Bíblias holds; null when it does not open (cut short,
    // not one): it is made again.
    function heldIn(file) {
        if (!fs.existsSync(file)) return null;
        let db = null;
        try {
            db = new DatabaseSync(file, { readOnly: true });
            return JSON.parse(db.prepare("SELECT editions FROM keryx_bibles").get().editions);
        } catch {
            return null;
        } finally {
            try { db?.close(); } catch { /* never opened */ }
        }
    }
    const holds = (held, editions) => Object.entries(editions).every(([v, of]) => held?.[v] === of);

    function writeBibles(from, file, held) {
        // One cut short before (the power gone) goes first; one still being
        // written by another thread stays, and has a name of its own.
        const dir = path.dirname(file);
        for (const n of fs.readdirSync(dir)) {
            if (!n.startsWith(`${path.basename(file)}.`) || !n.endsWith(".partial")) continue;
            try { fs.rmSync(path.join(dir, n), { force: true }); } catch { /* held */ }
        }
        const partial = `${file}.${Math.random().toString(36).slice(2, 10)}.partial`;
        const db = new DatabaseSync(partial);
        try {
            db.exec("PRAGMA journal_mode = MEMORY");
            db.prepare("ATTACH ? AS live").run(reading(from));
            if (held) db.prepare("ATTACH ? AS old").run(file);
            db.exec("BEGIN");
            const editions = editionsOf(db, "live");
            db.exec(db.prepare("SELECT sql FROM live.sqlite_master WHERE type = 'table' AND name = 'bible_verse'").get().sql);
            db.exec("INSERT INTO main.bible_verse SELECT * FROM live.bible_verse WHERE version NOT LIKE '~%'");
            if (held) {
                const cols = (at) => db.prepare(`PRAGMA ${at}.table_info(bible_verse)`).all().map((c) => c.name);
                const list = cols("main").filter((c) => cols("old").includes(c)).map(quoted).join(", ");
                db.exec(`INSERT OR IGNORE INTO main.bible_verse (${list}) SELECT ${list} FROM old.bible_verse WHERE version NOT IN (SELECT version FROM live.bible_verse WHERE version IS NOT NULL)`);
            }
            db.exec("CREATE TABLE keryx_bibles (editions TEXT)");
            db.prepare("INSERT INTO keryx_bibles (editions) VALUES (?)").run(JSON.stringify({ ...held, ...editions }));
            db.exec("COMMIT");
            db.close();
            fs.renameSync(partial, file);
        } catch (err) {
            try { db.close(); } catch { /* closed */ }
            try { fs.rmSync(partial, { force: true }); } catch { /* the next one takes it */ }
            throw err;
        }
    }

    // Every table but the verses, consistent while the database is in use (one
    // read transaction, as VACUUM INTO). The editions there were go in _meta,
    // for the restore (fillBibles).
    function copyApart(from, to, bibles) {
        const db = new DatabaseSync(to);
        try {
            db.exec("PRAGMA journal_mode = MEMORY");
            db.prepare("ATTACH ? AS live").run(reading(from));
            db.exec("BEGIN");
            const editions = editionsOf(db, "live");
            if (!holds(heldIn(bibles), editions)) throw new Error("as Bíblias mudaram durante a cópia");
            const all = db.prepare("SELECT type, name, sql FROM live.sqlite_master WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%'").all();
            for (const { name, sql } of all.filter((o) => o.type === "table")) {
                db.exec(sql);
                if (name !== "bible_verse") db.exec(`INSERT INTO main.${quoted(name)} SELECT * FROM live.${quoted(name)}`);
            }
            // The numbers already given (the outbox's), which the rows left do not say.
            if (db.prepare("SELECT 1 FROM live.sqlite_master WHERE name = 'sqlite_sequence'").get()) {
                db.exec("DELETE FROM main.sqlite_sequence; INSERT INTO main.sqlite_sequence SELECT * FROM live.sqlite_sequence");
            }
            for (const { sql } of all.filter((o) => o.type !== "table")) db.exec(sql);
            db.prepare("INSERT OR REPLACE INTO main._meta (key, value) VALUES ('bible_backup', ?)").run(JSON.stringify(Object.keys(editions)));
            db.exec("COMMIT");
        } finally {
            db.close();
        }
    }

    // How much room the day's copy needs: the database in use, without the
    // verses when the file of the Bíblias has every edition of now; whole when
    // it does not (that file, or the copy itself, has to be written with them).
    // The file also keeps the ones taken out of KERYX: only the share that is
    // still here comes off.
    function takes({ from, bibles }) {
        const live = new DatabaseSync(from, { readOnly: true });
        try {
            const pragma = (name) => Object.values(live.prepare(`PRAGMA ${name}`).get())[0];
            const used = (pragma("page_count") - pragma("freelist_count")) * pragma("page_size");
            const held = heldIn(bibles);
            let editions = null;
            try { editions = editionsOf(live, "main"); } catch { /* one half-way in: the copy is whole */ }
            if (!editions || !holds(held, editions)) return used;
            const verses = (list) => Object.values(list).reduce((n, of) => n + (parseInt(of, 10) || 0), 0);
            const share = verses(held) ? verses(editions) / verses(held) : 0;
            return Math.max(used - fs.statSync(bibles).size * share, 0);
        } finally {
            live.close();
        }
    }

    function copy({ from, to, bibles }) {
        try {
            const live = new DatabaseSync(from, { readOnly: true });
            let editions;
            try { editions = editionsOf(live, "main"); } finally { live.close(); }
            const held = heldIn(bibles);
            if (!holds(held, editions)) writeBibles(from, bibles, held);
            copyApart(from, to, bibles);
            return "";
        } catch (err) {
            fs.rmSync(to, { force: true });
            const live = new DatabaseSync(from, { readOnly: true });
            try { live.prepare("VACUUM INTO ?").run(to); } finally { live.close(); }
            return err.message;
        }
    }
    return Object.assign(copy, { takes });
}

const copyDay = copier({ DatabaseSync, fs, path, pathToFileURL });
// The same in a thread (workerData: from, to, bibles); it posts why the copy
// is whole.
const COPY = `const { workerData, parentPort } = require("node:worker_threads");
const { DatabaseSync } = require("node:sqlite");
const { pathToFileURL } = require("node:url");
const why = (${copier})({ DatabaseSync, fs: require("node:fs"), path: require("node:path"), pathToFileURL })(workerData);
if (why) parentPort.postMessage(why);`;

// The files of Bíblias beside a backup, its own computer's first.
function besideBackup(dbFile) {
    const dir = path.dirname(dbFile);
    const owner = (/^keryx-\d{4}-\d{2}-\d{2}-([A-Za-z0-9_-]+)/.exec(path.basename(dbFile)) || [])[1] || "";
    let names = [];
    try { names = fs.readdirSync(dir).filter((n) => NAME.test(n)); } catch { /* none */ }
    const rank = (n) => (NAME.exec(n)[1] === owner ? 0 : 1);
    return names.sort((a, b) => rank(a) - rank(b) || a.localeCompare(b)).map((n) => path.join(dir, n));
}

// A backup about to be restored (`staged`, KERYX's own copy of it) gets back
// the editions it had: from the database it takes the place of (`live`), else
// from the files beside it. A whole one, from before this, has its verses and
// nothing is done. Each comes with which install it is of there (editionsOf):
// the day's own would say the file beside the copies holds a text that it does
// not, and it would never be written there. -> the siglas found nowhere.
function fillBibles({ staged, live = null, files = [] }) {
    const db = new DatabaseSync(staged);
    try {
        const said = db.prepare("SELECT value FROM _meta WHERE key = 'bible_backup'").get()?.value;
        if (!said) return [];
        const left = () => {
            const has = new Set(db.prepare("SELECT DISTINCT version FROM main.bible_verse").all().map((r) => r.version));
            return JSON.parse(said).filter((v) => !has.has(v));
        };
        const cols = (at) => db.prepare(`PRAGMA ${at}.table_info(bible_verse)`).all().map((c) => `"${c.name}"`);
        const metaOf = (at, key) => JSON.parse(db.prepare(`SELECT value FROM ${at}._meta WHERE key = ?`).get(key)?.value || "{}") || {};
        for (const file of [live, ...files].filter((f) => f && fs.existsSync(f))) {
            if (!left().length) break;
            let attached = false;
            try {
                // The live one is only read; a share's path has no file: address.
                db.prepare("ATTACH ? AS source").run(file === live ? `${pathToFileURL(file).href}?mode=ro` : file);
                attached = true;
                // An edition still coming in there is not whole.
                const busy = file === live ? metaOf("source", "bible_swaps") : {};
                const list = cols("main").filter((c) => cols("source").includes(c)).join(", ");
                const bring = db.prepare(`INSERT OR IGNORE INTO main.bible_verse (${list}) SELECT ${list} FROM source.bible_verse WHERE version = ?`);
                const came = left().filter((v) => !busy[v] && bring.run(v).changes > 0);
                if (!came.length) continue;
                const installs = file === live ? metaOf("source", "bible_revs") : JSON.parse(db.prepare("SELECT editions FROM source.keryx_bibles").get().editions);
                const revs = Object.fromEntries(came.map((v) => [v, String(installs[v] || "").split(" ").at(-1)])); // a file says "31105 <rev>"
                db.prepare("INSERT OR REPLACE INTO main._meta (key, value) VALUES ('bible_revs', ?)").run(JSON.stringify({ ...metaOf("main", "bible_revs"), ...revs }));
            } catch (err) {
                if (diskIsFull(err)) throw err; // one that does not open or read: the next one
            } finally {
                if (attached) db.exec("DETACH source");
            }
        }
        db.exec("DELETE FROM _meta WHERE key = 'bible_backup'");
        return left();
    } finally {
        db.close();
    }
}

// What a restore says of the ones that did not come, or "".
const lostWords = (list) => (list.length
    ? `${list.length} ${list.length === 1 ? "Bíblia não está" : "Bíblias não estão"} junto deste backup (${list.join(", ")}). Instale de novo depois, em Configurações › Bíblia e músicas.`
    : "");

module.exports = { biblesFile, besideBackup, copyDay, fillBibles, lostWords, COPY };
