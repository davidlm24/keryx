// What the "Sistema" section of Settings can do: backups, export/import, the
// diagnostic bundle, updates. Electron-facing glue over backup.cjs,
// archive.cjs, logger.cjs and updater.cjs.

const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const crypto = require("node:crypto");
const { pathToFileURL } = require("node:url");
const { writeZip } = require("./zipWrite.cjs");
const backup = require("./backup.cjs");
const { biblesFile } = require("./backupBibles.cjs");
const archive = require("./archive.cjs");
const closeGuard = require("./closeGuard.cjs");
const { createReportQueue } = require("./reportQueue.cjs");
const { perfReport } = require("./perfMetrics.cjs");
const { consoleNote } = require("./notifications.cjs");

const SETTINGS_KEY = "backup";

// shared/support.mjs (ESM), loaded by the first report.
let supportModule = null;
const loadSupport = () => (supportModule ||= import(pathToFileURL(path.join(__dirname, "..", "shared", "support.mjs")).href));

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const notCopied = (n) => plural(n, "arquivo não copiado", "arquivos não copiados");
// "2026-11-02" -> "02/11/2026".
const brDay = (day) => day.split("-").reverse().join("/");

const pad2 = (n) => String(n).padStart(2, "0");
// keryx-diagnostico-2026-10-20-1432.zip: the local day and minute.
const fileStamp = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}-${pad2(d.getHours())}${pad2(d.getMinutes())}`;
// "Windows 11 Home" where Node knows it, else the platform.
function osName() {
    try { return os.version() || process.platform; } catch { return process.platform; }
}

function dirSize(dir) {
    let total = 0;
    try {
        for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
            const p = path.join(dir, e.name);
            total += e.isDirectory() ? dirSize(p) : fs.statSync(p).size;
        }
    } catch { /* unreadable: report what was counted */ }
    return total;
}

// The data folder's size, for Configurações (which asks every few seconds):
// walking the folder blocks the main process, so it is measured at most
// once a minute.
const SIZE_TTL_MS = 60000;
function cachedSize(measure = dirSize, ttl = SIZE_TTL_MS) {
    const memo = new Map();
    return (dir, now = Date.now()) => {
        const hit = memo.get(dir);
        if (hit && now - hit.at < ttl) return hit.bytes;
        const bytes = measure(dir);
        memo.set(dir, { at: now, bytes });
        return bytes;
    };
}

const UPDATES_KEY = "updates";

// Restoring a backup, or importing, on a computer that syncs with others
// (docs/desktop-architecture.md §8b; the owner's picks of 2026-10-16): the
// question, with "everyone" first and chosen by default, and what each
// answer means: "all" (the restored rows win on every computer; what was
// made after stays), "leave" (only this computer goes back, and it leaves
// the sync), null (cancel).
// Whether this computer syncs, from syncControl's status: through the folder
// or Google Drive, with the church's code -> { others }, else null.
function syncingFrom(st) {
    if (!st || st.store !== "drive" || !st.paired) return null;
    return { others: (st.engine?.computers || []).filter((c) => !c.removed).length };
}

function syncQuestion(kind, { day = "", others = 0 } = {}) {
    const many = others > 0 ? `mais ${others} ${others === 1 ? "computador" : "computadores"}` : "outros computadores";
    const q = kind === "restore"
        ? {
            title: "Restaurar backup",
            message: `Restaurar o backup de ${day}. Este computador sincroniza com ${many}: o que fazer com eles?`,
            detail: `Voltar todos a ${day}: as músicas, setlists e avisos do backup voltam como estavam em ${day} em todos os computadores. O que foi criado depois continua.\n\n`
                + "Só este computador: ele volta ao backup e sai da sincronização. Os outros continuam como estão.\n\n"
                + "Os dados de hoje deste computador ficam numa pasta “before-import-…” dentro da pasta de dados. O KERYX vai reiniciar agora.",
            buttons: [`Voltar todos a ${day}`, "Só este computador", "Cancelar"],
        }
        : {
            title: "Importar dados",
            message: `Importar substitui os dados deste computador pelos do arquivo. Este computador sincroniza com ${many}: o que fazer com eles?`,
            detail: "Usar em todos: as músicas, setlists e avisos do arquivo passam a valer em todos os computadores. O que só existe nos outros continua.\n\n"
                + "Só neste computador: ele fica com os dados do arquivo e sai da sincronização. Os outros continuam como estão.\n\n"
                + "Os dados de hoje ficam salvos numa pasta “before-import-…” dentro da pasta de dados. O KERYX vai reiniciar agora.",
            buttons: ["Usar em todos os computadores", "Só neste computador", "Cancelar"],
        };
    return { ...q, defaultId: 0, cancelId: 2, modes: ["all", "leave", null] };
}

// syncInfo() -> the sync's status (syncControl.status), or null: whether
// this computer syncs, and with how many others. letGo() -> whether KERYX may
// restart now (main.cjs). launch() -> { launchedAt, afterCrash }: when this
// KERYX opened, for the update popup that opens by itself (updates.js).
// onAir() -> whether the church sees or hears something now.
function createSystem({ app, dialog, shell, BrowserWindow, store, dataDir, mediaDir, settings, outputs, updater, logger, screen, notifications = null, consoleZoom = null, syncInfo = null, net = null, fetch = null, letGo = null, launch = null, onAir = null }) {
    const dataSize = cachedSize();
    const autoUpdates = () => Boolean((settings.get(UPDATES_KEY, {}) || {}).auto);
    const updateState = () => ({ ...updater.state(), auto: autoUpdates(), ...launch?.() });
    const notify = (n) => { try { notifications?.add(n); } catch (err) { logger.warn(`[keryx-notifications] ${err.message}`); } };
    const defaultBackupDir = path.join(dataDir, "backups");
    const prefs = () => backup.backupPrefs(settings.get(SETTINGS_KEY, {}) || {});
    // Every write keeps the other backup settings (the folder, on/off, keep).
    const setPrefs = (patch) => {
        const next = { ...(settings.get(SETTINGS_KEY, {}) || {}), ...patch };
        for (const k of Object.keys(next)) if (next[k] === undefined) delete next[k];
        settings.set(SETTINGS_KEY, next);
    };
    const configuredDir = () => prefs().dir;
    const parentWindow = (event) => (event ? BrowserWindow.fromWebContents(event.sender) : BrowserWindow.getFocusedWindow()) || undefined;
    const message = (event, options) => dialog.showMessageBox(parentWindow(event), { noLink: true, ...options });
    // Syncing with others: { others } (how many, none taken out), else null.
    const syncing = () => {
        let st = null;
        try {
            st = syncInfo ? syncInfo() : null;
        } catch { /* no sync */ }
        return syncingFrom(st);
    };
    // Importar and Restaurar restart KERYX: their one question says first
    // what the congregation would see (read as it opens: unpacking takes a while).
    const darkens = () => (onAir?.() ? "Há algo no ar: as telas apagam enquanto o KERYX reinicia.\n\n" : "");
    // The question for a computer that syncs: null when it does not, false
    // when cancelled, else the answer ("all" | "leave"), which the swap takes
    // to the next launch (restartToSwap).
    async function askSync(event, kind, day, before = "") {
        const sync = syncing();
        if (!sync) return null;
        const q = syncQuestion(kind, { day, others: sync.others });
        const answer = await message(event, { type: "warning", title: q.title, message: q.message, detail: darkens() + before + q.detail, buttons: q.buttons, defaultId: q.defaultId, cancelId: q.cancelId });
        const mode = q.modes[answer.response];
        if (!mode) return false;
        logger.info(`[keryx-sync] ${kind === "restore" ? "restaurar" : "importar"}: ${mode === "all" ? "para todos os computadores" : "só este computador, que sai da sincronização"}`);
        return mode;
    }
    // The operator said yes: only now may the next launch swap the staged
    // data in (archive.cjs, DEZ-037; main hands the sync's answer to
    // syncControl.afterImport once it is in).
    function restartToSwap(yes) {
        try {
            archive.confirmPendingImport(dataDir, yes);
        } catch (err) {
            archive.discardPendingImport(dataDir);
            throw err;
        }
        app.relaunch();
        app.exit(0);
        return { restarting: true };
    }

    // One at a time: the console and a detached Configurações share the
    // staging folder, and the yes to one must never take in what the other
    // put there.
    let preparing = false;
    async function alone(job) {
        if (preparing) throw new Error("Já há uma importação ou restauração em andamento.");
        preparing = true;
        try {
            return await job();
        } finally {
            preparing = false;
        }
    }

    // The chosen folder when it is usable (a USB stick may be unplugged), else
    // the default one, so a backup is never silently skipped.
    function backupDir() {
        const chosen = configuredDir();
        if (chosen) {
            try {
                fs.mkdirSync(chosen, { recursive: true });
                fs.accessSync(chosen, fs.constants.W_OK);
                return { dir: chosen, fallback: false };
            } catch (err) {
                logger.warn(`[keryx-backup] pasta ${chosen} indisponível (${err.message}); usando a pasta padrão`);
                return { dir: defaultBackupDir, fallback: true };
            }
        }
        return { dir: defaultBackupDir, fallback: false };
    }

    const liveDb = path.join(dataDir, "keryx.db");
    const sizeOf = (file) => { try { return fs.statSync(file).size; } catch { return 0; } };
    const databaseSize = () => sizeOf(liveDb);
    // What a day's copy takes in `dir`: the Bíblias already there are not in it.
    const daySize = (dir) => Math.max(databaseSize() - sizeOf(biblesFile(dir, store.pcId)), 1024 ** 2);

    // The media folder is mirrored only into a folder the church chose (a USB
    // stick, another disk, a Google Drive folder): a copy on the same disk as
    // the data would double the space and protect nothing. It runs in the
    // background (the first copy of the videos can take minutes) and never on
    // close, which cannot wait; files added since are copied the next time.
    let media = { running: false, last: null, error: "" };
    let mediaJob = null;
    let statsCache = null;
    function backupMedia(reason) {
        const { dir, fallback } = backupDir();
        if (!configuredDir() || fallback) return null;
        if (mediaJob) return mediaJob;
        media = { ...media, running: true, error: "" };
        // Room kept for the database: three more copies, 512 MB at least.
        const reserve = Math.max(512 * 1024 ** 2, 3 * databaseSize());
        mediaJob = backup.mirrorMedia({ mediaDir, dir, reserve }).then((r) => {
            media = { running: false, last: { at: new Date().toISOString(), copied: r.copied, bytes: r.bytes }, error: r.failed.length ? notCopied(r.failed.length) : "" };
            logger.info(`[keryx-backup] mídia (${reason}): ${r.copied} de ${r.files} copiados, ${r.bytes} bytes, em ${dir}`);
            for (const fail of r.failed.slice(0, 5)) logger.warn(`[keryx-backup] mídia: ${fail.name}: ${fail.error}`);
            if (r.failed.length) notify({ key: "backup-media", kind: "warn", title: "Algumas mídias não foram para o backup", body: `${notCopied(r.failed.length)} para ${dir}. Veja se o pen drive ou o disco tem espaço.`, action: "settings:backup" });
        }, (err) => {
            media = { running: false, last: media.last, error: err.message };
            notify({ key: "backup-media", kind: "warn", title: "As mídias não foram para o backup", body: err.message, action: "settings:backup" });
            logger.error(`[keryx-backup] mídia (${reason}) falhou: ${err.stack || err.message}`);
        }).finally(() => { mediaJob = null; statsCache = null; });
        return mediaJob;
    }
    function mediaInfo(dir, fallback) {
        if (!configuredDir() || fallback) return { enabled: false };
        if (!statsCache || statsCache.dir !== dir) statsCache = { dir, ...backup.mirrorStats(dir) };
        return { enabled: true, running: media.running, last: media.last, error: media.error, files: statsCache.files, bytes: statsCache.bytes };
    }

    // Automatic backups (opening and closing the KERYX) can be turned off;
    // the manual one and a new folder's first always run.
    const AUTOMATIC = ["ao abrir", "ao fechar"];
    function backupNow(reason, prepared = null) {
        if (AUTOMATIC.includes(reason) && !prefs().enabled) {
            logger.info(`[keryx-backup] ${reason}: backup automático desligado`);
            return null;
        }
        let { dir, fallback } = backupDir();
        // The fallback note comes back unread on every backup that falls back
        // (a pen drive forgotten for weeks), and goes once the folder is back.
        const fellBack = (why, fix) => {
            notifications?.remove?.((n) => n.key === "backup-fallback");
            notify({ key: "backup-fallback", kind: "warn", title: "Backup salvo na pasta padrão", body: `A pasta escolhida (${configuredDir()}) ${why}, então o backup foi para ${dir}. ${fix} ou escolha outra pasta.`, action: "settings:backup" });
        };
        if (fallback) fellBack("não estava disponível", "Conecte o pen drive");
        try {
            const run = () => backup.runBackup({ store, dir, from: liveDb, keep: prefs().keep, owner: store.pcId, need: daySize(dir), prepared: prepared && path.dirname(prepared) === path.join(dir, ".") ? prepared : null });
            let result;
            try {
                result = run();
            } catch (err) {
                // The chosen folder is full even without its old copies: the
                // day still gets its copy, in the default one (DEZ-441).
                if (!backup.isFull(err) || !configuredDir() || fallback) throw err;
                logger.warn(`[keryx-backup] ${reason}: ${dir} sem espaço (${err.message}); usando a pasta padrão`);
                ({ dir, fallback } = { dir: defaultBackupDir, fallback: true });
                result = run();
                fellBack("está sem espaço", "Libere espaço nela");
            }
            if (result.whole) logger.warn(backup.biblesInside(result.whole));
            logger.info(`[keryx-backup] ${reason}: ${result.file}${result.removed.length ? ` (removidos ${result.removed.length} antigos)` : ""}`);
            // A later successful backup resolves the persistent warning from
            // an unplugged drive, full disk, or another transient failure.
            notifications?.remove?.((n) => n.key === "backup-failed" || (!fallback && n.key === "backup-fallback"));
            checkDate(dir);
            if (reason === "ao fechar") closed = true;
            else backupMedia(reason);
            return result;
        } catch (error) {
            logger.error(`[keryx-backup] ${reason} falhou: ${error.stack || error.message}`);
            const err = backup.isFull(error) ? new Error("Não há espaço no disco") : error;
            notify({ key: "backup-failed", kind: "warn", title: "O backup não foi feito", body: `${String(err.message || "Erro desconhecido").replace(/[.\s]+$/, "")}. Confira a pasta de backup e o espaço disponível.`, action: "settings:backup" });
            throw err;
        }
    }

    // The same with the copy made off the main thread (backup.prepareBackup),
    // so the outputs go on being served: the opening one and the button.
    // Closing cannot wait: it uses backupNow. Asked twice, one copy; the button
    // during the opening copy waits for it and makes its own, with what was
    // changed since KERYX opened.
    let soon = null; // { reason, job }
    let closed = false; // the closing backup was made
    function backupSoon(reason) {
        if (AUTOMATIC.includes(reason) && !prefs().enabled) return Promise.resolve(backupNow(reason));
        if (soon && soon.reason !== reason) return soon.job.then(() => {}, () => {}).then(() => backupSoon(reason));
        soon ||= { reason, job: copySoon(reason).finally(() => { soon = null; }) };
        return soon.job;
    }
    async function copySoon(reason) {
        if (closed) return null;
        const prepared = await backup.prepareBackup({ from: liveDb, dir: backupDir().dir, owner: store.pcId, log: (m) => logger.warn(m) });
        try {
            if (closed) return null; // KERYX closed meanwhile: this copy is older than the day's
            return backupNow(reason, prepared);
        } finally {
            // Not used (closed, or another folder chosen meanwhile): it does not stay there.
            if (prepared) try { fs.rmSync(prepared, { force: true }); } catch { /* runBackup cleans it another day */ }
        }
    }

    // A backup of this computer from a day still to come: its date is wrong
    // now, or was (DEZ-319). Said until the file is gone.
    function checkDate(dir) {
        const today = backup.dayStamp(new Date());
        const ahead = backup.listBackups(dir).find((b) => b.owner === store.pcId && b.day > today);
        if (!ahead) notifications?.remove?.((n) => n.key === "backup-date");
        else notify({ key: "backup-date", kind: "warn", title: "Confira a data deste computador", body: `Há um backup com data de ${brDay(ahead.day)}, que ainda não chegou. O dia de cada backup é o da data do Windows.`, action: "settings:backup" });
    }

    // Iniciar com o Windows: the system's own setting (Task Manager can turn
    // it off), only for the installed app (a dev run would register electron.exe).
    function machineInfo() {
        const login = app.isPackaged && app.getLoginItemSettings ? app.getLoginItemSettings({ path: process.execPath }) : null;
        return {
            ...closeGuard.machinePrefs(settings.get(closeGuard.MACHINE_KEY, {})),
            // The console's zoom (electron/consoleZoom.cjs), this computer's.
            ...(consoleZoom ? { zoom: consoleZoom.get() } : {}),
            login: { available: Boolean(login), on: Boolean(login?.openAtLogin), blocked: Boolean(login?.openAtLogin && login.executableWillLaunchAtLogin === false) },
        };
    }

    function info() {
        const { dir, fallback } = backupDir();
        const list = backup.newestFirst(backup.listBackups(dir).filter((b) => mineOrOld(b)));
        return {
            version: app.getVersion(),
            packaged: app.isPackaged,
            dataDir,
            dataBytes: dataSize(dataDir),
            backup: {
                dir,
                custom: Boolean(configuredDir()),
                fallback,
                keep: prefs().keep,
                enabled: prefs().enabled,
                count: list.length,
                last: list[0] ? { name: list[0].name, modified: list[0].modified, size: list[0].size } : null,
                media: mediaInfo(dir, fallback),
            },
            pendingImport: archive.hasPendingImport(dataDir),
            update: updateState(),
        };
    }

    // The media files as the operator knows them: the Mídia's title, else
    // the file's own name.
    function mediaTitles(names) {
        if (!names.length) return names;
        let rows = [];
        try { rows = store.call("Media", "list", []); } catch { /* the names, then */ }
        return names.map((n) => rows.find((r) => JSON.stringify(r).includes(`/${n}"`))?.title || n);
    }

    async function exportAll(event) {
        const stamp = backup.dayStamp(new Date());
        const { canceled, filePath } = await dialog.showSaveDialog(parentWindow(event), {
            title: "Exportar tudo do KERYX",
            defaultPath: `keryx-exportacao-${stamp}.zip`,
            filters: [{ name: "Exportação do KERYX (zip)", extensions: ["zip"] }],
        });
        if (canceled || !filePath) return null;
        const result = await archive.exportAll({ store, mediaDir, target: filePath, appVersion: app.getVersion() });
        logger.info(`[keryx-export] ${result.file} (${result.media} arquivos de mídia, ${result.bytes} bytes)`);
        if (result.left.length) logger.warn(`[keryx-export] ficaram de fora (não foi possível ler): ${result.left.join(", ")}`);
        return { ...result, left: mediaTitles(result.left) };
    }

    async function importAll(event) {
        const { canceled, filePaths } = await dialog.showOpenDialog(parentWindow(event), {
            title: "Importar uma exportação do KERYX",
            filters: [{ name: "Exportação do KERYX (zip)", extensions: ["zip"] }],
            properties: ["openFile"],
        });
        if (canceled || !filePaths[0]) return null;

        // Validate and unpack first, so a bad file is reported before anything is decided.
        const staged = await archive.stageImport({ zipFile: filePaths[0], dataDir });
        const at = new Date(staged.manifest.exportedAt || "");
        const exported = Number.isNaN(at.getTime()) ? "data desconhecida" : at.toLocaleDateString("pt-BR");
        const holds = `O arquivo tem ${plural(staged.media, "arquivo", "arquivos")} de mídia (exportado em ${exported}).\n\n`;
        const synced = await askSync(event, "import", "", holds);
        if (synced === false) {
            archive.discardPendingImport(dataDir);
            return { cancelled: true };
        }
        const answer = synced ? { response: 0 } : await message(event, {
            type: "warning",
            title: "Importar dados",
            message: "Importar substitui todos os dados atuais pelos do arquivo.",
            detail: darkens() + holds +
                "Os dados de hoje não são apagados: ficam salvos numa pasta “before-import-…” dentro da pasta de dados. " +
                "O KERYX vai reiniciar agora.",
            buttons: ["Importar e reiniciar", "Cancelar"],
            defaultId: 1,
            cancelId: 1,
        });
        if (answer.response !== 0) {
            archive.discardPendingImport(dataDir);
            return { cancelled: true };
        }
        logger.info(`[keryx-import] ${filePaths[0]} preparado; reiniciando para aplicar`);
        return restartToSwap({ kind: "import", sync: synced });
    }

    // The daily backups in the backup folder, newest first, for "Restaurar".
    // A backup's owner as the restore list says it: this computer's, another
    // computer's (a shared pen drive), or one from before the names carried
    // the computer (KERYX 0.2.34 and older).
    const mineOrOld = (b) => !b.owner || b.owner === store.pcId;
    const ownerOf = (b) => (!b.owner ? "old" : b.owner === store.pcId ? "mine" : "other");
    function backupList() {
        const { dir } = backupDir();
        return {
            dir,
            backups: backup.newestFirst(backup.listBackups(dir)).map(({ name, day, size, modified, ...b }) => ({ name, day, size, modified, owner: ownerOf(b) })),
            mirror: backup.mirrorStats(dir),
        };
    }

    // "Restaurar um backup": staged like an import (archive.stageRestore), then
    // asked once more, then a restart applies it before the database opens.
    // Today's data is moved to before-import-<time>/, never deleted.
    // `named`: the day is the backup's own, said by its name; false = the
    // file's date, and the question says so. The Bíblias are in a file beside
    // the day's (backupBibles.cjs): a day copied alone to a computer that does
    // not have them comes without, said there too.
    const lostBibles = (list) => (list.length
        ? `${plural(list.length, "Bíblia não está", "Bíblias não estão")} junto deste backup (${list.join(", ")}). Instale de novo depois, em Configurações › Bíblias instaladas.`
        : "");
    async function restoreBackupFile(event, file, day, mirrorDir = null, named = true) {
        const staged = await archive.stageRestore({ dataDir, dbFile: file, mediaDir, mirrorDir: mirrorDir && fs.existsSync(mirrorDir) ? mirrorDir : null });
        const comesBack = plural(staged.fromBackup, "arquivo de mídia apagado desde então volta da cópia no backup.", "arquivos de mídia apagados desde então voltam da cópia no backup.");
        const unsure = named ? "" : "O nome do arquivo não diz o dia do backup: esta é a data do arquivo.\n\n";
        const lost = lostBibles(staged.lostBibles);
        const synced = await askSync(event, "restore", day, unsure + (lost ? `${lost}\n\n` : "") + (staged.fromBackup ? `${comesBack}\n\n` : ""));
        if (synced === false) {
            archive.discardPendingImport(dataDir);
            return { cancelled: true };
        }
        const answer = synced ? { response: 0 } : await message(event, {
            type: "warning",
            title: "Restaurar backup",
            message: `Restaurar o backup de ${day} substitui os dados atuais.`,
            detail: `${darkens()}${unsure}Músicas, setlists, avisos, anotações e configurações das telas voltam a como estavam em ${day}.` +
                (staged.fromBackup ? ` ${comesBack}` : "") + (lost ? `\n\n${lost}` : "") +
                "\n\nOs dados de hoje não são apagados: ficam numa pasta “before-import-…” dentro da pasta de dados. O KERYX vai reiniciar agora.",
            buttons: ["Restaurar e reiniciar", "Cancelar"],
            defaultId: 1,
            cancelId: 1,
        });
        if (answer.response !== 0) {
            archive.discardPendingImport(dataDir);
            return { cancelled: true };
        }
        logger.info(`[keryx-restore] ${file} preparado (${staged.media} mídias, ${staged.fromBackup} do backup); reiniciando para aplicar`);
        return restartToSwap({ kind: "restore", day: named ? day : "", sync: synced });
    }

    async function restoreBackup(event, name) {
        const { dir } = backupDir();
        const found = backup.listBackups(dir).find((b) => b.name === name);
        if (!found) throw new Error("Esse backup não está mais na pasta de backup.");
        return restoreBackupFile(event, found.file, brDay(found.day), path.join(dir, "media"));
    }

    async function chooseRestoreBackupFile(event) {
        const { canceled, filePaths } = await dialog.showOpenDialog(parentWindow(event), {
            title: "Restaurar um arquivo de backup",
            filters: [{ name: "Backup do KERYX (.db)", extensions: ["db"] }],
            properties: ["openFile"],
        });
        if (canceled || !filePaths[0]) return { cancelled: true };
        const file = filePaths[0];
        // The live database (and anything beside it) is being written while
        // KERYX runs: a copy of it can miss its latest pages.
        const inside = path.relative(dataDir, file);
        if (!inside.startsWith("..") && !path.isAbsolute(inside)) throw new Error("Esse arquivo é o banco de dados em uso. Escolha um backup de uma pasta de backup ou do pen drive.");
        // The day from the name (a copy changes the file's date), else the file's date.
        const named = backup.dayOf(path.basename(file));
        const day = named ? brDay(named) : fs.statSync(file).mtime.toLocaleDateString("pt-BR");
        return restoreBackupFile(event, file, day, path.join(path.dirname(file), "media"), Boolean(named));
    }

    async function chooseBackupDir(event) {
        const { canceled, filePaths } = await dialog.showOpenDialog(parentWindow(event), {
            title: "Pasta para os backups automáticos",
            properties: ["openDirectory", "createDirectory"],
        });
        // Closing the picker changes nothing (and says nothing).
        if (canceled || !filePaths[0]) return { ...info(), canceled: true };
        const existing = backup.listBackups(filePaths[0]).filter((b) => b.owner !== store.pcId);
        let restore = false;
        if (existing.length) {
            const answer = await message(event, {
                type: "warning",
                title: "Esta pasta já tem backups",
                message: `Há ${existing.length} ${existing.length === 1 ? "backup" : "backups"} nesta pasta.`,
                detail: "Escolha Restaurar um backup se estes dados são os que você quer trazer para este computador. Usar a pasta para este computador não altera os backups que já estão nela.",
                buttons: ["Restaurar um backup…", "Usar para meus backups", "Cancelar"],
                defaultId: 2,
                cancelId: 2,
            });
            if (answer.response === 2) return { ...info(), canceled: true };
            restore = answer.response === 0;
        }
        setPrefs({ dir: filePaths[0] });
        // Never back up while choosing a folder: that was able to replace the
        // only good copy on a new computer. The next scheduled/manual backup
        // uses the pc_id suffix and cannot overwrite a pre-existing file.
        return { ...info(), restore, restoreList: restore ? backupList() : null };
    }

    function resetBackupDir() {
        setPrefs({ dir: undefined });
        return info();
    }

    function gatherDiagnostics() {
        const displays = screen.getAllDisplays().map((d) => ({ id: d.id, label: d.label, bounds: d.bounds, scaleFactor: d.scaleFactor, primary: d.id === screen.getPrimaryDisplay().id }));
        let bibles = {};
        try {
            bibles = require("./bible.cjs").installedVersions(store);
        } catch { /* not fatal */ }
        return {
            generatedAt: new Date().toISOString(),
            app: { name: app.getName(), version: app.getVersion(), packaged: app.isPackaged },
            versions: { electron: process.versions.electron, chrome: process.versions.chrome, node: process.versions.node },
            system: { platform: process.platform, arch: process.arch },
            displays,
            outputs: outputs.list().outputs.map(({ key, assignment, placement, open }) => ({ key, assignment, placement, open })),
            data: { dataDir, bytes: dirSize(dataDir), bibles, backups: info().backup },
            update: updater.state(),
        };
    }

    async function diagnostics(event) {
        const stamp = backup.dayStamp(new Date());
        const { canceled, filePath } = await dialog.showSaveDialog(parentWindow(event), {
            title: "Salvar diagnóstico",
            defaultPath: `keryx-diagnostico-${stamp}.zip`,
            filters: [{ name: "Diagnóstico (zip)", extensions: ["zip"] }],
        });
        if (canceled || !filePath) return null;
        return { file: await writeDiagnostics(filePath) };
    }

    // What KERYX spends now (perfMetrics.cjs): memory and CPU per process,
    // each window by its page, the graphics card and whether it draws in
    // software, and the machine. The soak run (soak.cjs) samples it too.
    async function performance() {
        const windows = [];
        for (const w of (BrowserWindow.getAllWindows ? BrowserWindow.getAllWindows() : [])) {
            try {
                if (!w.isDestroyed()) windows.push({ pid: w.webContents.getOSProcessId(), url: w.webContents.getURL() });
            } catch { /* closing */ }
        }
        let gpu = null;
        try {
            gpu = await app.getGPUInfo("basic");
        } catch { /* no GPU info: the report has no devices */ }
        let features = null;
        try {
            features = app.getGPUFeatureStatus();
        } catch { /* idem */ }
        const cpus = os.cpus();
        const machine = {
            os: osName(),
            cpu: cpus[0] ? cpus[0].model.trim() : "",
            threads: cpus.length,
            memoryGB: Math.round((os.totalmem() / 2 ** 30) * 10) / 10,
            freeGB: Math.round((os.freemem() / 2 ** 30) * 10) / 10,
            uptimeMin: Math.round(process.uptime() / 60),
        };
        return perfReport({ metrics: app.getAppMetrics ? app.getAppMetrics() : [], windows, gpu, features, machine });
    }

    // The diagnostic zip: sistema.json, desempenho.json and the 3 newest
    // logs, plus the report's own text when there is one (relato.txt).
    // Salvar diagnóstico and Relatar um problema both write it.
    async function writeDiagnostics(filePath, relato) {
        const system = gatherDiagnostics();
        let perf;
        try {
            perf = await performance();
        } catch (err) {
            perf = { error: err.message };
        }
        const parts = [
            { entry: "sistema.json", buffer: Buffer.from(JSON.stringify(system, null, 2)) },
            { entry: "desempenho.json", buffer: Buffer.from(JSON.stringify(perf, null, 2)) },
        ];
        if (relato) parts.push({ entry: "relato.txt", buffer: Buffer.from(relato) });
        // Read whole: today's log goes on being written meanwhile.
        for (const file of logger.recentFiles(3)) {
            try {
                parts.push({ entry: `logs/${path.basename(file)}`, buffer: fs.readFileSync(file) });
            } catch { /* gone or held: the report goes without it */ }
        }
        await writeZip(filePath, parts);
        return filePath;
    }

    // Relatar um problema (owner 2026-10-20): the report goes over the internet
    // to support (electron/reportQueue.cjs, the queue in <data>/relatos). The
    // diagnostic zip (relato.txt inside) is written beside it; the first try
    // waits REPORT_WAIT_MS, then the report stays queued and goes by itself.
    // The answer is { id, code, status: sent | queued | refused, reason }.
    // The e-mail is the reserve (`reportMail`).
    const reports = createReportQueue({
        dir: path.join(dataDir, "relatos"),
        fetch: fetch || (net?.fetch ? (url, init) => net.fetch(url, init) : globalThis.fetch),
        support: loadSupport,
        logger,
    });
    // One random id per computer, for the function's daily limit.
    function installId() {
        let id = settings.get("installId", null);
        if (!id) { id = crypto.randomUUID(); settings.set("installId", id); }
        return id;
    }
    async function report({ text = "", doing = "", contact = "", include = true, church = "" } = {}) {
        const what = String(text || "").trim().slice(0, 4000);
        if (!what) throw Object.assign(new Error("Escreva o que aconteceu."), { status: 400 });
        const how = String(doing || "").trim().slice(0, 4000);
        const who = String(contact || "").trim().slice(0, 200);
        const now = new Date();
        const id = crypto.randomUUID();
        const { reportCode, REPORT_WAIT_MS } = await loadSupport();
        const code = reportCode(id);
        if (include) {
            const relato = [`Relato ${code} de ${now.toLocaleString("pt-BR")}`, "", "O que aconteceu:", what,
                ...(how ? ["", "O que eu estava fazendo:", how] : []), ...(who ? ["", `Contato: ${who}`] : [])].join("\r\n");
            await writeDiagnostics(reports.zipPath(id), relato);
        }
        reports.add({ id, writtenAt: now.toISOString(), church: String(church || "").slice(0, 120), version: app.getVersion(), os: osName(), install: installId(), text: what, doing: how, contact: who });
        logger.info(`[keryx-relato] ${code} escrito${include ? " com o diagnóstico" : ""}`);
        const out = await reports.send(id, { timeoutMs: REPORT_WAIT_MS });
        return { id, code: out.code || code, status: out.status, reason: out.reason || null };
    }

    // The reserve: the queued report's diagnostic goes to Downloads, the
    // folder shows it, the e-mail program opens addressed to support with the
    // text filled in (shared/support.mjs), and the report leaves the queue so
    // it never arrives twice. `opened` is false when no program took the
    // mailto, and the console then shows the address and the text to copy.
    async function reportMail({ id } = {}) {
        const meta = reports.read(String(id || ""));
        if (!meta) throw Object.assign(new Error("Este relato já não está na fila."), { status: 404 });
        const { reportMail: mailOf, reportCode } = await loadSupport();
        let file = null;
        const zip = reports.zipFile(meta.id);
        if (fs.existsSync(zip)) {
            const dir = app.getPath("downloads");
            fs.mkdirSync(dir, { recursive: true });
            file = path.join(dir, `keryx-diagnostico-${fileStamp(new Date(meta.writtenAt || Date.now()))}.zip`);
            fs.copyFileSync(zip, file);
            logger.info(`[keryx-relato] diagnóstico salvo em ${file}`);
        }
        const mail = mailOf({ text: meta.text, doing: meta.doing, contact: meta.contact, church: meta.church, version: meta.version, os: meta.os, file: file ? path.basename(file) : "", code: reportCode(meta.id) });
        if (file) {
            try { shell.showItemInFolder(file); } catch { /* the toast still says where */ }
        }
        let opened = true;
        try {
            await shell.openExternal(mail.href);
        } catch (err) {
            opened = false;
            logger.warn(`[keryx-relato] nenhum programa de e-mail abriu: ${err.message}`);
        }
        reports.remove(meta.id);
        return { file, opened, ...mail };
    }

    return {
        backupNow,
        backupSoon,
        reports,
        backupMedia,
        notifications,
        info,
        performance,
        ops: {
            info: async () => info(),
            backupNow: async () => { await backupSoon("manual"); return info(); },
            // Configurações › Console: this computer's choices.
            machineGet: async () => machineInfo(),
            machineSet: async (_event, { confirmClose, zoom } = {}) => {
                const cur = settings.get(closeGuard.MACHINE_KEY, {}) || {};
                if (confirmClose !== undefined) settings.set(closeGuard.MACHINE_KEY, { ...cur, confirmClose: Boolean(confirmClose) });
                if (zoom !== undefined && consoleZoom) consoleZoom.set(zoom);
                return machineInfo();
            },
            // Ctrl+wheel on the console (audit C-91): one step in or out.
            zoomStep: async (_event, { dir } = {}) => ({ zoom: consoleZoom ? consoleZoom.command(Number(dir) > 0 ? "in" : "out") : 1 }),
            loginSet: async (_event, { on } = {}) => {
                if (!app.isPackaged) throw Object.assign(new Error("Só no KERYX instalado."), { status: 400 });
                app.setLoginItemSettings(loginItemArgs(Boolean(on), process.execPath));
                return machineInfo();
            },
            // Novidades after an update: { from, to } until seen, and the version.
            whatsNew: async () => ({ pending: settings.get("whatsNew", null) || null, version: app.getVersion() }),
            whatsNewSeen: async () => { settings.set("whatsNew", null); return null; },
            backupSet: async (_event, { enabled, keep } = {}) => {
                const patch = {};
                if (enabled !== undefined) patch.enabled = Boolean(enabled);
                if (keep !== undefined) patch.keep = backup.normalizeKeep(keep);
                setPrefs(patch);
                return info();
            },
            chooseBackupDir: async (event) => chooseBackupDir(event),
            resetBackupDir: async () => resetBackupDir(),
            openBackupDir: async () => { await shell.openPath(backupDir().dir); return null; },
            openDataDir: async () => { await shell.openPath(dataDir); return null; },
            exportAll: async (event) => exportAll(event),
            importAll: async (event) => alone(() => importAll(event)),
            backupList: async () => backupList(),
            restoreBackup: async (event, { name }) => alone(() => restoreBackup(event, name)),
            chooseRestoreBackupFile: async (event) => alone(() => chooseRestoreBackupFile(event)),
            diagnostics: async (event) => diagnostics(event),
            report: async (_event, args) => report(args),
            reportMail: async (_event, args) => reportMail(args),
            reportQueue: async () => reports.list(),
            reportRetry: async () => { await reports.flush(); return reports.list(); },
            updateCheck: async () => { await updater.check(); return info(); },
            updateState: async () => updateState(),
            updateSetAuto: async (_event, { on }) => {
                settings.set(UPDATES_KEY, { ...(settings.get(UPDATES_KEY, {}) || {}), auto: Boolean(on) });
                if (on && updater.state().status === "available") updater.download();
                else if (on && updater.enabled() && ["idle", "none", "error"].includes(updater.state().status)) updater.check();
                return updateState();
            },
            notifications: async () => notifications?.list() || [],
            notificationsRead: async () => notifications?.markAllRead() || [],
            notificationDismiss: async (_event, { id }) => notifications?.dismiss(id) || [],
            notificationsClear: async () => notifications?.clear() || [],
            // The console's own notes (a pedido of the Equipe): checked by consoleNote.
            notificationAdd: async (_event, n) => {
                const note = consoleNote(n);
                if (note && notifications) notifications.add(note);
                return notifications?.list() || [];
            },
            updateDownload: async () => { updater.download(); return info(); },
            // The restart closes every window: the pages with unsaved changes
            // answer first (closeGuard.letGo). kept: one of them stayed, and
            // so did KERYX. auto: the popup's countdown, not a click: never
            // over the air, whatever the page had seen of it (DEZ-323).
            updateInstall: async (_event, { auto = false } = {}) => {
                if (auto === true && onAir?.()) return { ...info(), kept: true };
                if (letGo && updater.state().status === "downloaded" && !(await letGo({ quiet: auto === true }))) return { ...info(), kept: true };
                updater.installAndRestart();
                return info();
            },
        },
    };
}

// The arguments for app.setLoginItemSettings.
const loginItemArgs = (on, exe) => ({ openAtLogin: Boolean(on), path: exe });

module.exports = { createSystem, cachedSize, loginItemArgs, syncQuestion, syncingFrom };
