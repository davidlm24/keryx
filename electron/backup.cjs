// Automatic backups of keryx.db: one file per day, newest 14 kept, with the
// Bíblias in a file of their own beside them (backupBibles.cjs), plus a mirror
// of the media folder (mirrorMedia). Pure Node (no Electron), so it is unit
// tested.

const fs = require("node:fs");
const path = require("node:path");
const { Worker } = require("node:worker_threads");
const { diskIsFull: isFull } = require("./db/dbErrors.cjs");
const { biblesFile, copyDay, COPY } = require("./backupBibles.cjs");

const KEEP = 14;
// How many daily backups the church keeps (Configurações › Backup): 3 to 90.
const KEEP_RANGE = [3, 90];
function normalizeKeep(value) {
    const n = Math.round(Number(value));
    if (!Number.isFinite(n) || value === null || value === "") return KEEP;
    return Math.min(KEEP_RANGE[1], Math.max(KEEP_RANGE[0], n));
}
// The backup settings (settings.json "backup"): the folder, automatic on or
// off (on unless turned off), how many to keep.
const backupPrefs = (raw) => ({ dir: raw?.dir || "", enabled: raw?.enabled !== false, keep: normalizeKeep(raw?.keep) });
// Older backups have no owner. New ones carry the local store's pc_id, so a
// second computer using the same USB folder can never replace or prune them.
const NAME = /^keryx-(\d{4}-\d{2}-\d{2})(?:-([A-Za-z0-9_-]+))?\.db$/;

// The day a backup's name says ("2026-11-02"), a copy's too ("… (1).db"), or
// "". The file's own date is the copy's, never the backup's (DEZ-047).
const dayOf = (name) => (/^keryx-(\d{4}-\d{2}-\d{2})/.exec(name) || ["", ""])[1];

const pad = (n) => String(n).padStart(2, "0");
const dayStamp = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
// "20261220-213015": the name of what is set aside (before-import-…). The
// operator reads it, so it is the church's time too, never UTC (DEZ-327).
const timeStamp = (date) => `${dayStamp(date).replaceAll("-", "")}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;

function listBackups(dir) {
    let names;
    try {
        names = fs.readdirSync(dir);
    } catch {
        return [];
    }
    return names
        .map((name) => ({ name, match: NAME.exec(name) }))
        .filter(({ match }) => match)
        .sort((a, b) => b.name.localeCompare(a.name))
        .map(({ name, match }) => {
            const stat = fs.statSync(path.join(dir, name));
            return { name, file: path.join(dir, name), day: match[1], owner: match[2] || null, size: stat.size, modified: stat.mtime.toISOString() };
        });
}

// The last copy made first. A file dated after today was made with another
// date on the computer (a dead battery's 2021, a year ahead): it goes last, so
// the copy just made is never the one pruned (DEZ-319).
function newestFirst(list, now = new Date()) {
    const today = dayStamp(now);
    return [...list.filter((b) => b.day <= today), ...list.filter((b) => b.day > today)];
}

function ownerPart(owner) {
    const safe = String(owner || "").replace(/[^A-Za-z0-9_-]/g, "");
    return safe || "";
}

// Writes keryx-YYYY-MM-DD[-computer].db (replacing only this computer's
// earlier copy) and prunes only its own dated files. A legacy file without an
// owner is deliberately treated as another computer's file.
// The copy lands under a temporary name first, so a crash or a full disk
// never leaves a half-written file where a good backup used to be.
// With the disk full, this computer's oldest copies give their place, one at a
// time and never the newest, as long as they can make the room (`need`: what
// the copy takes; else, asked after each try, copyDay.takes: the Bíblias may
// have to go in it; else the size of the last one; DEZ-441). With room to spare,
// or on a disk that does not say, the trouble is another (a quota, a limit of
// the share): no copy goes for nothing.
// `from`: the live database's file, for a copy without the Bíblias
// (backupBibles.cjs); without it the store copies itself whole.
// `prepared`: the copy already made by prepareBackup, which only takes its place.
// -> { file, removed, whole: why the Bíblias are inside this copy, or "" }
function runBackup({ store, dir, from = "", now = new Date(), keep = KEEP, owner = "", need = 0, freeSpace = freeSpaceOf, prepared = null, copyTo = copyDay }) {
    fs.mkdirSync(dir, { recursive: true });
    const mine = ownerPart(owner);
    let whole = "";
    const live = from && fs.existsSync(from) ? { from, bibles: biblesFile(dir, mine) } : null;
    const copy = (to) => {
        if (live) whole = copyTo({ ...live, to });
        else store.backupTo(to);
    };
    const final = path.join(dir, `keryx-${dayStamp(now)}${mine ? `-${mine}` : ""}.db`);
    const temp = `${final}.partial`;
    const own = () => newestFirst(mine ? listBackups(dir).filter((b) => b.owner === mine) : listBackups(dir), now);
    const removed = [];
    const remove = (old) => {
        fs.rmSync(old.file, { force: true });
        removed.push(old.name);
    };
    // Its own copies cut short on another day (a crash, the power gone).
    for (const name of fs.readdirSync(dir)) {
        const whole = name.replace(/(\.bg)?\.partial$/, "");
        if (whole === name || !NAME.test(whole) || (NAME.exec(whole)[2] || "") !== mine || path.join(dir, name) === prepared) continue;
        try {
            fs.rmSync(path.join(dir, name), { force: true });
        } catch { /* still being written, off the main thread */ }
    }
    let ready = prepared;
    for (;;) {
        try {
            if (ready) {
                const made = ready;
                ready = null;
                try { fs.renameSync(made, temp); } catch { copy(temp); } // held a moment: copied here
            } else copy(temp);
            fs.renameSync(temp, final);
            break;
        } catch (err) {
            fs.rmSync(temp, { force: true });
            const [last, ...older] = isFull(err) ? own() : [];
            const takes = need || (last && live && roomFor(live)) || last?.size || 0;
            const free = freeSpace(dir);
            if (!older.length || free > 2 * takes || older.reduce((n, b) => n + b.size, free) < takes) throw err;
            remove(older.at(-1));
        }
    }
    own().slice(keep).forEach(remove);
    return { file: final, removed, whole };
}

// The copy written by a thread of its own, on a connection of its own (the
// same copyDay, consistent while the database is in use): a moment for the
// church's data, seconds for the Bíblias' file or on a slow pen drive, and
// the main process also serves the outputs' pages and the live state
// (PERF-007). -> the file for runBackup, or null (logged): what fails here is
// done again there, on the main thread, which knows about a full disk. Only
// its start has a limit: a thread cannot be ended in the middle of the copy
// (terminate waits for it), so a slow one is waited for, never made twice.
async function prepareBackup({ from, dir, now = new Date(), owner = "", timeout = 60000, log = () => {}, copy = COPY }) {
    const mine = ownerPart(owner);
    const to = path.join(dir, `keryx-${dayStamp(now)}${mine ? `-${mine}` : ""}.db.bg.partial`);
    let worker = null;
    let timer = null;
    try {
        fs.mkdirSync(dir, { recursive: true });
        fs.rmSync(to, { force: true });
        await new Promise((resolve, reject) => {
            worker = new Worker(copy, { eval: true, workerData: { from, to, bibles: biblesFile(dir, mine) } });
            worker.on("error", reject);
            worker.on("message", (why) => log(biblesInside(why)));
            worker.on("exit", (code) => (code ? reject(new Error(`a cópia parou (${code})`)) : resolve()));
            timer = setTimeout(() => reject(new Error("a cópia não começou")), timeout);
            worker.on("online", () => clearTimeout(timer));
        });
        return to;
    } catch (err) {
        log(`[keryx-backup] cópia em segundo plano não feita: ${err.message}`);
        await worker?.terminate().catch(() => {});
        try { fs.rmSync(to, { force: true }); } catch { /* runBackup cleans it another day */ }
        return null;
    } finally {
        clearTimeout(timer);
    }
}

// 0: the database does not say (it does not open), the last copy's size does.
function roomFor(live) {
    try { return copyDay.takes(live); } catch { return 0; }
}

const biblesInside = (why) => `[keryx-backup] as Bíblias foram dentro da cópia do dia: ${why}`;

// Unknown (a share that does not say) reads as room enough.
function freeSpaceOf(dir) {
    try {
        const st = fs.statfsSync(dir);
        return Number(st.bavail) * Number(st.bsize);
    } catch {
        return Infinity;
    }
}

// The media folder mirrored into <dir>/media: only files that are new or
// changed (size or modification time) are copied, so after the first run a
// backup costs only what was added since. A file deleted from KERYX stays in
// the mirror: a backup never throws away what a church may want back. Each
// copy lands under a temporary name first and keeps the source's times.
// The database comes first: a file that would leave less than `reserve` bytes
// free stays out (and is said so), so the mirror never takes the room of the
// next days' copies.
const MEDIA_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

async function mirrorMedia({ mediaDir, dir, reserve = 0, freeSpace = freeSpaceOf }) {
    const target = path.join(dir, "media");
    await fs.promises.mkdir(target, { recursive: true });
    let entries = [];
    try {
        entries = await fs.promises.readdir(mediaDir, { withFileTypes: true });
    } catch { /* no media yet */ }
    const result = { files: 0, copied: 0, bytes: 0, failed: [] };
    for (const e of entries) {
        if (!e.isFile() || !MEDIA_NAME.test(e.name)) continue;
        result.files += 1;
        const from = path.join(mediaDir, e.name);
        const to = path.join(target, e.name);
        try {
            const src = await fs.promises.stat(from);
            const dst = await fs.promises.stat(to).catch(() => null);
            if (dst && dst.size === src.size && Math.abs(dst.mtimeMs - src.mtimeMs) < 2000) continue;
            if (reserve && freeSpace(target) - src.size < reserve) throw new Error("sem espaço: ficaria menos do que a reserva dos backups");
            const temp = `${to}.partial`;
            await fs.promises.copyFile(from, temp);
            await fs.promises.utimes(temp, src.atime, src.mtime);
            await fs.promises.rename(temp, to);
            result.copied += 1;
            result.bytes += src.size;
        } catch (err) {
            await fs.promises.rm(`${to}.partial`, { force: true }).catch(() => {});
            result.failed.push({ name: e.name, error: err.message });
        }
    }
    return result;
}

// What the mirror holds: number of files and bytes.
function mirrorStats(dir) {
    const target = path.join(dir, "media");
    let names = [];
    try {
        names = fs.readdirSync(target).filter((n) => MEDIA_NAME.test(n) && !n.endsWith(".partial"));
    } catch {
        return { files: 0, bytes: 0 };
    }
    let bytes = 0;
    for (const n of names) {
        try { bytes += fs.statSync(path.join(target, n)).size; } catch { /* vanished */ }
    }
    return { files: names.length, bytes };
}

module.exports = { KEEP, KEEP_RANGE, normalizeKeep, backupPrefs, listBackups, newestFirst, runBackup, prepareBackup, biblesInside, isFull, dayOf, dayStamp, timeStamp, mirrorMedia, mirrorStats };
