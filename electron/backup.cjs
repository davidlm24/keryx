// Automatic backups of keryx.db: one file per day, newest 14 kept, plus a
// mirror of the media folder (mirrorMedia). Pure Node (no Electron), so it
// is unit tested.

const fs = require("node:fs");
const path = require("node:path");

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
function runBackup({ store, dir, now = new Date(), keep = KEEP, owner = "" }) {
    fs.mkdirSync(dir, { recursive: true });
    const mine = ownerPart(owner);
    const final = path.join(dir, `keryx-${dayStamp(now)}${mine ? `-${mine}` : ""}.db`);
    const temp = `${final}.partial`;
    fs.rmSync(temp, { force: true });
    try {
        store.backupTo(temp);
        fs.renameSync(temp, final);
    } catch (err) {
        fs.rmSync(temp, { force: true });
        throw err;
    }
    const removed = [];
    const candidates = mine ? listBackups(dir).filter((b) => b.owner === mine) : listBackups(dir);
    for (const old of newestFirst(candidates, now).slice(keep)) {
        fs.rmSync(old.file, { force: true });
        removed.push(old.name);
    }
    return { file: final, removed };
}

// The media folder mirrored into <dir>/media: only files that are new or
// changed (size or modification time) are copied, so after the first run a
// backup costs only what was added since. A file deleted from KERYX stays in
// the mirror: a backup never throws away what a church may want back. Each
// copy lands under a temporary name first and keeps the source's times.
const MEDIA_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

async function mirrorMedia({ mediaDir, dir }) {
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

module.exports = { KEEP, KEEP_RANGE, normalizeKeep, backupPrefs, listBackups, newestFirst, runBackup, dayOf, dayStamp, mirrorMedia, mirrorStats };
