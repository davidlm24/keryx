const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { app, BrowserWindow, Menu, dialog, ipcMain, nativeTheme, net, powerMonitor, powerSaveBlocker, safeStorage, screen, session, shell } = require("electron");
const { startStaticServer, MEDIA_PREFIX } = require("./server.cjs");
const { createStore } = require("./db/store.cjs");
const { registerDataIpc } = require("./data-ipc.cjs");
const { sendToAll } = require("./broadcast.cjs");
const { createOutputManager, createReloadLimiter } = require("./outputs-manager.cjs");
const { createSettings, recoveredNote } = require("./settings.cjs");
const { outputKeyForUrl, outputForKey, trainingKeyForUrl } = require("./outputs.cjs");
const { createSoundEngine, ROUTE: SOUND_ROUTE, SILENT_NOTE } = require("./soundEngine.cjs");
const { createLyricVideo, registerLyricVideo } = require("./lyricVideo.cjs");
const { createVideoCuts, registerVideoCuts } = require("./videoCuts.cjs");
const { registerSoundOut } = require("./soundOut.cjs");
const { createLogger, captureConsole } = require("./logger.cjs");
const { createRendererLog } = require("./rendererLog.cjs");
const { applyPendingImport, importWords } = require("./archive.cjs");
const { cleanLeftovers } = require("./leftovers.cjs");
const { createUpdater, installedNote } = require("./updater.cjs");
const { createCheckSchedule } = require("./updateSchedule.cjs");
const { createNotifications } = require("./notifications.cjs");
const { createSystem } = require("./system.cjs");
const { createNetwork } = require("./network.cjs");
const { createNetworkAwake } = require("./networkAwake.cjs");
const { createRemoteRelay } = require("./remoteRelay.cjs");
const { createLive, loadLiveRules } = require("./live.cjs");
const { watchSleep, SLEPT_NOTE } = require("./liveClock.cjs");
const { createRunMarker, readMarker } = require("./runMarker.cjs");
const { backupPrefs } = require("./backup.cjs");
const { openOrRescue } = require("./dataRescue.cjs");
const { afterLimit, consoleQuestion } = require("./crashPlan.cjs");
const { startWatchdog } = require("./watchdog.cjs");
const closeGuard = require("./closeGuard.cjs");
const { createLyrics } = require("./lyrics.cjs");
const { createYouTube } = require("./youtube.cjs");
const { importMedia } = require("./mediaImport.cjs");
const { createDiskWatch } = require("./diskSpace.cjs");
const { createSyncControl, sealWith } = require("./syncControl.cjs");
const { createGerarLink } = require("./gerarLink.cjs");
const { createGerarInbox, supabaseRealtime } = require("./gerarInbox.cjs");
const { createGerarOutbox } = require("./gerarOutbox.cjs");
const { createGerarFiles, withoutFile, cameBefore, titleOf } = require("./gerarFiles.cjs");
const { createGerarLibrary } = require("./gerarLibrary.cjs");
const { createGerarCultos } = require("./gerarCultos.cjs");
const { createGerarAgenda } = require("./gerarAgenda.cjs");
const { gerarConfig } = require("./gerarConfig.cjs");
const { createGoogleAuth } = require("./googleAuth.cjs");
const { installedVersions, installedSiglas, installFromSource, recoverInstalls, SOURCES: BIBLE_SOURCES } = require("./bible.cjs");
const { createBibleSetup } = require("./bibleSetup.cjs");
const { createConsoleZoom, zoomCommand } = require("./consoleZoom.cjs");
const windowState = require("./windowState.cjs");
const { isAppPage, opensOutside } = require("./appUrls.cjs");
const { createSplash, splashEnabled } = require("./splash.cjs");
const { afterBackup } = require("./afterBackup.cjs");
const schema = require("./db/schema.json");

// A projection window covered by another window is still projecting. Windows
// marks covered windows "occluded", and Chromium then pauses their video-only
// media to save power — a muted video froze whenever its window sat behind
// the projector. No window of this app is ever background.
app.commandLine.appendSwitch("disable-features", "CalculateNativeWinOcclusion");
app.commandLine.appendSwitch("disable-background-media-suspend");
// The app speaks pt-BR whatever the system's language: Chromium's own
// strings (spelling, form validation, media controls) and what it tells
// Narrator follow this, with <html lang="pt-BR"> in index.html.
app.commandLine.appendSwitch("lang", "pt-BR");

const HOST = "127.0.0.1";
// KERYX_PORT=0 picks a free port; smoke runs do, so a test never collides with
// a KERYX that is open on the same machine.
const PORT = process.env.KERYX_PORT !== undefined ? Number(process.env.KERYX_PORT) : 7700;
// The console's own background (--bg-0 in docs/design-system/tokens.css): the
// window paints it before the page loads, and the Windows title bar uses it so
// the bar and the app read as one surface. Keep it in step with the token.
const BG = "#0d0d0c";
// A detached page's window (/Janela) is THE window's surface (--bg-1; Rodada
// O, O7): the system's caption buttons sit on the page's colour, never on a
// darker block. src/lib/designTokens.test.mjs holds both to tokens.json.
const JANELA_BG = "#171716";
const TITLEBAR_SYMBOLS = "#b9b6b1"; // --fg-2
const TITLEBAR_HEIGHT = 32;
// A detached page's bar (.win-bar in console.css, 40 px with its 1 px line
// under it) is its title bar: the system's buttons sit at its right end,
// down to that line.
const JANELA_BAR_HEIGHT = 39;

// KERYX_DEV_URL: a running Vite dev server (npm run desktop:dev).
// KERYX_DATA_DIR: where the database and media live (tests use a temp dir).
// KERYX_SMOKE: load the app, run the checks in smoke.cjs, print, exit.
const DEV_URL = process.env.KERYX_DEV_URL || "";
const SMOKE = process.env.KERYX_SMOKE === "1";
// KERYX_START_PATH: open the main window on this page (e.g. Console?config=telas).
// Without it the app opens on the operator console; smoke runs keep "/",
// which their checks start from.
const START_PATH = process.env.KERYX_START_PATH ? "/" + process.env.KERYX_START_PATH.replace(/^\/+/, "") : SMOKE ? "" : "/Console";
const DEVTOOLS = Boolean(DEV_URL) || process.env.KERYX_DEVTOOLS === "1";

// Everything the app keeps lives here: keryx.db, media/, and Chromium's own
// profile (localStorage). Back up this folder and nothing is lost.
const dataDir = process.env.KERYX_DATA_DIR || path.join(app.getPath("appData"), "KERYX");
fs.mkdirSync(dataDir, { recursive: true });
app.setPath("userData", dataDir);

// Logs go to <dataDir>/logs (kept 7 days); "Salvar diagnóstico" bundles them.
const logger = createLogger({ dir: path.join(dataDir, "logs") });
captureConsole(logger);
process.on("uncaughtException", (err) => logger.error("uncaughtException:", err && err.stack ? err.stack : err));
process.on("unhandledRejection", (reason) => logger.error("unhandledRejection:", reason && reason.stack ? reason.stack : reason));

// Only the first KERYX open holds it. Asked before the import below: a second
// double click during "Importando…" must never touch what the KERYX already
// open is preparing.
const gotLock = app.requestSingleInstanceLock();

// An import or a restore the operator confirmed is swapped in now, before the
// database is opened (an open database file cannot be replaced on Windows).
let importOutcome = null;
try {
    if (gotLock) importOutcome = applyPendingImport(dataDir, undefined, { log: (m) => logger.info(m) });
    if (importOutcome) logger.info(`[keryx-import] aplicado; dados anteriores em ${importOutcome.archived}; id de sincronização: ${importOutcome.pcId}`);
} catch (err) {
    logger.error(`[keryx-import] não foi possível aplicar: ${err.stack || err.message}`);
    importOutcome = { error: err.message, archived: err.archived || null };
}

const mediaDir = path.join(dataDir, "media");
if (gotLock) fs.mkdirSync(mediaDir, { recursive: true });

let appUrl = "";
let appOrigin = "";
let mediaOrigin = ""; // the local server's: the pages' too, except under the dev server
let mainWindow = null;
let store = null;
let outputs = null;
let system = null;
let network = null;
let live = null;
let sync = null;
// The GERAR on this computer (electron/gerarLink.cjs; owner 2026-11-18).
let gerar = null;
let gerarInbox = null;
let gerarOutbox = null;
let gerarWasOn = false;
let gerarLibrary = null;
let gerarCultos = null;
let gerarAgenda = null;
let gerarWasPublishing = false;
let youtube = null;
// The hidden window that plays every sound (electron/soundEngine.cjs).
let soundEngine = null;
let videoCuts = null; // "Achar os cortes da letra" (electron/videoCuts.cjs)
let lyricVideo = null; // "Exportar vídeo com a letra…" (electron/lyricVideo.cjs)
// When this KERYX opened, and whether a crash came just before: the update
// popup opens by itself only in the first minutes of a normal start (updates.js).
const launch = { launchedAt: Date.now(), afterCrash: false };
// running.json while KERYX runs (electron/runMarker.cjs): found at start, the
// last run died instead of quitting.
let runMarker = null;
// The live-state rules (shared/live-state.mjs) and this computer's settings,
// for the close guard (electron/closeGuard.cjs).
let liveRules = null;
let appSettings = null;
// The opening window while KERYX starts (electron/splash.cjs); gone once the
// console is on screen.
let splash = null;
// The console's zoom (Ctrl+= / Ctrl+− / Ctrl+0, electron/consoleZoom.cjs).
let consoleZoom = null;
// The bell, set once the notifications exist (a window can crash before then).
let notify = () => {};
// Bíblias neste computador: the background downloads (electron/bibleSetup.cjs).
let bibleSetup = null;
// The phone's commands on their way to the console (electron/remoteRelay.cjs).
let remoteRelay = null;
// A quit already decided (app.quit: the updater, the menu, the guard's
// "Fechar o KERYX"): the console's X no longer asks.
let quitting = false;
app.on("before-quit", () => { quitting = true; });
// The console's X is closing every other window before the quit (closeGuard):
// a dock panel's window closing then is not the operator taking it back.
let consoleClosing = false;
// The console's window was made once: before that KERYX is still opening.
let consoleMade = false;
// The open dock panels' windows (Painéis em janela), by kind (panel-<id>):
// one per panel, a second open only brings it forward.
const panelWindows = new Map();
// The panels whose windows closed while the console was closing; if the
// operator keeps KERYX open after all, they come back to the console.
const panelsClosedForQuit = new Set();
const panelBack = (module) => { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send("keryx:janela", { type: "panel.closed", module, from: "janela" }); };

// Same database, same port: a second launch just focuses the first.
if (!gotLock) app.quit();
app.on("second-instance", () => {
    // Still opening, or closing: nothing to bring forward. A console that is
    // gone while KERYX runs is made again: this click is the only way back to it.
    if (!mainWindow) {
        if (consoleMade && !quitting) createMainWindow(appSettings);
        return;
    }
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
});

const webPreferences = {
    preload: path.join(__dirname, "preload.cjs"),
    contextIsolation: true,
    nodeIntegration: false,
    sandbox: true,
    // Output windows play lyric backgrounds and videos with no click on them.
    autoplayPolicy: "no-user-gesture-required",
    // A projection window behind another is still projecting: never throttle,
    // and never let Chromium "pause video-only background media to save
    // power" (it freezes a muted video when the window is covered).
    backgroundThrottling: false,
};

// A page of the app, never a file of the media library, which shares its
// origin (appUrls.cjs): what may open as a window, and whom the IPC trusts.
const isAppUrl = (url) => isAppPage(url, appOrigin);
// Anything else that is a link of the internet goes to the system's browser.
const openOutside = (url) => { if (opensOutside(url, [appOrigin, mediaOrigin])) shell.openExternal(url); };

// A renderer that dies or hangs reloads itself (ARCH-001): the live state is
// held by the main process and pages ignore stale revisions, so a reload comes
// back on the same slide. Before, a dead projector stayed dead.
const UNRESPONSIVE_MS = 4000;
const RELOAD_DELAY_MS = 300;
function recoverFromCrashes(win) {
    const { webContents } = win;
    const limiter = createReloadLimiter();
    let hung = null;
    const name = () => {
        const output = outputForKey(outputKeyForUrl(webContents.getURL(), appOrigin) || "");
        return output ? `A saída ${output.label}` : win === mainWindow ? "O console" : "Uma janela do KERYX";
    };
    const alive = () => !quitting && !win.isDestroyed() && !webContents.isDestroyed();
    const reopen = () => {
        if (!alive()) return;
        webContents.reload();
        if (win === mainWindow) {
            webContents.once("did-finish-load", () => notify({ key: "console-restarted", kind: "info", title: "O console foi reiniciado", body: remoteRelay?.acted() ? "Enquanto isso, o celular mudou as telas." : "Nada saiu do ar." }));
        }
    };
    // The console alone, once it stopped coming back (crashPlan.cjs).
    const askReopen = async () => {
        const { response } = await (win.isVisible() ? dialog.showMessageBox(win, consoleQuestion) : dialog.showMessageBox(consoleQuestion));
        if (!alive()) return undefined;
        if (response === 0) {
            limiter.reset();
            return reopen();
        }
        return (await letGo()) ? app.quit() : askReopen();
    };

    webContents.on("render-process-gone", (_event, details) => {
        if (details.reason === "clean-exit" || !alive()) return;
        if (win === mainWindow) { outputs?.closeTrainings(); remoteRelay?.gone(); }
        const who = name();
        if (!limiter.allow()) {
            logger.error(`[keryx-crash] ${who} reiniciou 3 vezes em 1 minuto; não vai reiniciar de novo (${details.reason})`);
            const key = outputKeyForUrl(webContents.getURL(), appOrigin);
            const next = afterLimit({ console: win === mainWindow, output: key });
            if (next === "ask" && !SMOKE) {
                askReopen().catch((err) => logger.error(`[keryx-crash] ${err && err.message}`));
                return;
            }
            if (next === "markFailed") outputs?.markFailed(key, details.reason);
            notify({ key: `crash:${who}`, kind: "warn", title: `${who} reiniciou 3 vezes`, body: "Salve o diagnóstico em Configurações › Backup e atualizações.", action: "settings:backup" });
            return;
        }
        logger.error(`[keryx-crash] ${who} caiu (${details.reason}); reiniciando`);
        setTimeout(reopen, RELOAD_DELAY_MS);
    });
    // A page silent for 4 s is crashed on purpose, which goes through the
    // handler above (log, limit, reload).
    webContents.on("unresponsive", () => {
        if (win === mainWindow) remoteRelay?.hung(true);
        if (hung) return;
        hung = setTimeout(() => {
            hung = null;
            if (!alive()) return;
            logger.error(`[keryx-crash] ${name()} parou de responder; reiniciando`);
            webContents.forcefullyCrashRenderer();
        }, UNRESPONSIVE_MS);
    });
    webContents.on("responsive", () => {
        if (win === mainWindow) remoteRelay?.hung(false);
        if (hung) clearTimeout(hung);
        hung = null;
    });
    win.on("closed", () => { if (hung) clearTimeout(hung); });
}

function guardWindow(win) {
    const { webContents } = win;

    // Pages open projection windows with window.open. Keep those in the app;
    // anything else (YouTube, docs links) goes to the system browser.
    webContents.setWindowOpenHandler(({ url }) => {
        if (isAppUrl(url) || url === "about:blank") {
            // Outputs (projector, stage, ...) land on the display the operator
            // chose; a detached page (/Janela) where it was left; any other
            // popup opens where the page asked.
            const key = outputKeyForUrl(url, appOrigin);
            // An output's training window ("Simular numa janela", ?treino=1).
            const training = !key && trainingKeyForUrl(url, appOrigin);
            const kind = !key && !training && windowState.janelaKind(url, appOrigin);
            // A dock panel already in its window: that one, never a second.
            const open = kind && windowState.panelOfKind(kind) ? panelWindows.get(kind) : null;
            if (open && !open.isDestroyed()) {
                if (open.isMinimized()) open.restore();
                open.focus();
                return { action: "deny" };
            }
            return {
                action: "allow",
                overrideBrowserWindowOptions: {
                    backgroundColor: "#000000",
                    autoHideMenuBar: true,
                    ...(key && outputs ? outputs.windowOptions(key) : {}),
                    ...(training && outputs ? outputs.trainingWindowOptions() : {}),
                    ...(kind ? janelaWindowOptions(kind) : {}),
                    webPreferences,
                },
            };
        }
        openOutside(url);
        return { action: "deny" };
    });

    webContents.on("will-navigate", (event, url) => {
        if (isAppUrl(url)) return;
        event.preventDefault();
        openOutside(url);
    });

    // No free zoom in any window (audit C-91): pinch stays at 100 % (Electron's
    // default, pinned), and should Chromium zoom on its own (the page blocks
    // Ctrl+wheel, src/main.jsx) the console goes back to its saved step and
    // any other window to 100 % — the projector never zooms.
    webContents.on("did-finish-load", () => { webContents.setVisualZoomLevelLimits(1, 1).catch(() => {}); });
    webContents.on("zoom-changed", () => {
        if (win === mainWindow && consoleZoom) consoleZoom.apply(win);
        else if (!win.isDestroyed()) webContents.setZoomFactor(1);
    });

    webContents.on("did-create-window", (child, details) => {
        guardWindow(child);
        if (outputs) outputs.track(child, details.url);
        const training = trainingKeyForUrl(details.url, appOrigin);
        if (training && outputs) outputs.dressTraining(child, training);
        const kind = windowState.janelaKind(details.url, appOrigin);
        if (kind) {
            if (janelaPlacement(kind).maximized) child.maximize();
            child.on("close", () => keepJanelaPlacement(child, kind));
            // A dock panel's window (Painéis em janela): closing it brings the
            // panel back to the console, where it was — unless the console
            // itself is closing (it reopens the panel at the next launch).
            const panelId = windowState.panelOfKind(kind);
            if (panelId) {
                panelWindows.set(kind, child);
                child.on("close", () => {
                    if (quitting) return;
                    if (consoleClosing) { panelsClosedForQuit.add(panelId); return; }
                    panelBack(panelId);
                });
                child.on("closed", () => { if (panelWindows.get(kind) === child) panelWindows.delete(kind); });
            }
        }
    });

    // A page with unsaved changes (the Editor) holds its window with
    // beforeunload, and Electron would then keep it without a word: ask
    // (closeGuard.askLeave). A quit already decided (the updater, an import)
    // is never held up; the console's X closes such windows first
    // (closeGuard.closeAll), so the question comes while the console is up.
    webContents.on("will-prevent-unload", (event) => {
        if (quitting || closeGuard.askLeave(dialog, win)) event.preventDefault();
        else win.emit(closeGuard.KEPT_OPEN);
    });

    // Right click: in a text field, the spellchecker's suggestions (when it
    // marked the word), Desfazer / Refazer and the system's own Recortar /
    // Copiar / Colar; everywhere else the console draws its own menus
    // (src/components/console/ContextMenu.jsx), and a page that shows none
    // gets nothing.
    webContents.on("context-menu", (_event, params) => {
        if (!params.isEditable) return;
        const can = params.editFlags || {};
        const words = params.misspelledWord ? (params.dictionarySuggestions || []).slice(0, 5) : [];
        Menu.buildFromTemplate([
            ...words.map((word) => ({ label: word, click: () => webContents.replaceMisspelling(word) })),
            ...(words.length ? [{ type: "separator" }] : []),
            { label: "Desfazer", role: "undo", enabled: Boolean(can.canUndo) },
            { label: "Refazer", role: "redo", enabled: Boolean(can.canRedo) },
            { type: "separator" },
            { label: "Recortar", role: "cut", enabled: Boolean(can.canCut) },
            { label: "Copiar", role: "copy", enabled: Boolean(can.canCopy) },
            { label: "Colar", role: "paste", enabled: Boolean(can.canPaste) },
            { type: "separator" },
            { label: "Selecionar tudo", role: "selectAll", enabled: Boolean(can.canSelectAll) },
        ]).popup({ window: BrowserWindow.fromWebContents(webContents) || undefined });
    });

    recoverFromCrashes(win);

    if (DEVTOOLS) {
        webContents.on("before-input-event", (event, input) => {
            const toggle = input.key === "F12" || (input.control && input.shift && input.key.toLowerCase() === "i");
            if (input.type === "keyDown" && toggle) {
                webContents.toggleDevTools();
                event.preventDefault();
            }
        });
    }
}

// An output the main process opens itself (open at launch, or on request
// from a page): the same window a page's window.open would get.
function openOutputWindow(url, placement) {
    const win = new BrowserWindow({
        width: 1280,
        height: 720,
        backgroundColor: "#000000",
        autoHideMenuBar: true,
        ...placement,
        webPreferences,
    });
    guardWindow(win);
    win.loadURL(url).catch((err) => logger.error(`[keryx-outputs] não foi possível abrir ${url}: ${err.message}`));
    return win;
}

// Where the console opens (windowState.cjs): as it was left on this computer
// when that fits a monitor connected now, else maximized on the primary one.
// Smoke runs keep the fixed size their checks resize from.
function consolePlacement(settings) {
    if (SMOKE) return { bounds: { ...windowState.DEFAULT }, maximized: false };
    const primaryId = screen.getPrimaryDisplay().id;
    const displays = screen.getAllDisplays().map((d) => ({ primary: d.id === primaryId, bounds: d.bounds, workArea: d.workArea }));
    return windowState.restoreWindow(settings.get(windowState.SETTINGS_KEY, null), displays);
}

// Kept when the console closes: its normal bounds and whether it was maximized.
function keepConsolePlacement(win, settings) {
    if (SMOKE || win.isDestroyed()) return;
    const previous = settings.get(windowState.SETTINGS_KEY, null);
    const state = windowState.windowStateToSave({ normal: win.getNormalBounds(), maximized: win.isMaximized() || win.isFullScreen(), minimized: win.isMinimized() }, previous);
    if (state) settings.keep(windowState.SETTINGS_KEY, state);
}

// A detached page (/Janela, one window per kind of page): the console's
// chrome — no native bar, the system's buttons over the page's own bar (its
// WinBar, which leaves them room and drops its ×) — at least 760 × 480, where
// that kind was left on this computer, else its default size centred on the
// console's monitor (windowState.cjs).
function janelaPlacement(kind) {
    const saved = (appSettings?.get(windowState.JANELA_KEY, {}) || {})[kind] || null;
    let home = null;
    try {
        if (mainWindow && !mainWindow.isDestroyed()) home = screen.getDisplayMatching(mainWindow.getBounds()).id;
    } catch { /* the primary below */ }
    if (home === null) home = screen.getPrimaryDisplay().id;
    const displays = screen.getAllDisplays().map((d) => ({ primary: d.id === home, bounds: d.bounds, workArea: d.workArea }));
    return windowState.restoreWindow(saved, displays, windowState.janelaSpec(kind));
}

function janelaWindowOptions(kind) {
    return {
        ...janelaPlacement(kind).bounds,
        minWidth: windowState.janelaSpec(kind).min.width,
        minHeight: windowState.janelaSpec(kind).min.height,
        backgroundColor: JANELA_BG,
        ...(process.platform === "win32"
            ? { titleBarStyle: "hidden", titleBarOverlay: { color: JANELA_BG, symbolColor: TITLEBAR_SYMBOLS, height: JANELA_BAR_HEIGHT } }
            : {}),
    };
}

function keepJanelaPlacement(win, kind) {
    if (SMOKE || !appSettings || win.isDestroyed()) return;
    const all = appSettings.get(windowState.JANELA_KEY, {}) || {};
    const state = windowState.windowStateToSave({ normal: win.getNormalBounds(), maximized: win.isMaximized(), minimized: win.isMinimized() }, all[kind]);
    if (state) appSettings.keep(windowState.JANELA_KEY, { ...all, [kind]: state });
}

// The windows that are neither the console nor an output (the detached pages).
const otherWindows = () => BrowserWindow.getAllWindows().filter((w) => w !== mainWindow && !w.isDestroyed() && !outputKeyForUrl(w.webContents.getURL(), appOrigin) && !(soundEngine && soundEngine.isEngine(w)));
// While the other windows close for the quit, a dock panel's closing
// keeps it detached (consoleClosing); kept open, it counts again.
const keptOpen = () => {
    consoleClosing = false;
    for (const m of panelsClosedForQuit) panelBack(m);
    panelsClosedForQuit.clear();
};
// Something the church sees or hears right now (isOnAir), whoever asks.
const airNow = () => Boolean(liveRules?.isOnAir && live && liveRules.isOnAir(live.get()));
// Whether KERYX may close or restart now: every page with unsaved changes
// answers first, "Continuar editando" keeps it open (closeGuard.letGo).
const letGo = (opts) => closeGuard.letGo({ ...opts, dialog, win: mainWindow, others: otherWindows, closing: () => { consoleClosing = true; }, keptOpen });
// The same for Instalar e reiniciar. An installer that never started leaves
// KERYX running: the panels whose windows closed for it come back.
const letGoToInstall = async (opts) => {
    const ok = await letGo(opts);
    if (ok) setTimeout(() => { if (!quitting) keptOpen(); }, 10000).unref();
    return ok;
};

function createMainWindow(settings) {
    const placement = consolePlacement(settings);
    mainWindow = new BrowserWindow({
        ...placement.bounds,
        minWidth: windowState.MIN.width,
        minHeight: windowState.MIN.height,
        show: false,
        backgroundColor: BG,
        title: "KERYX",
        autoHideMenuBar: true,
        // Windows: no native bar. The minimize/maximize/close buttons stay (drawn
        // by the system over the page) in the console's colour; the page leaves
        // the strip to them with env(titlebar-area-height) (console.css).
        ...(process.platform === "win32"
            ? { titleBarStyle: "hidden", titleBarOverlay: { color: BG, symbolColor: TITLEBAR_SYMBOLS, height: TITLEBAR_HEIGHT } }
            : {}),
        // Zoom per window, never per host: every output is on the same
        // 127.0.0.1, and the default mode would zoom the projector with the
        // console (electron/consoleZoom.cjs).
        webPreferences: { ...webPreferences, zoomMode: "isolated", zoomFactor: consoleZoom ? consoleZoom.get() : 1 },
    });
    consoleMade = true;
    guardWindow(mainWindow);
    // Its page opens again: the training it held is gone, its windows too.
    mainWindow.webContents.on("did-start-navigation", (details) => {
        if (details.isMainFrame && !details.isSameDocument) outputs?.closeTrainings();
    });
    // For the phones it is gone only when another page takes its place: one that
    // guardWindow refuses (a link dropped here) starts too, and this page stays.
    mainWindow.webContents.on("did-navigate", () => remoteRelay?.gone());
    mainWindow.webContents.on("before-input-event", (event, input) => {
        const cmd = consoleZoom && zoomCommand(input);
        if (!cmd) return;
        event.preventDefault();
        consoleZoom.command(cmd);
    });
    mainWindow.once("ready-to-show", () => {
        if (placement.maximized) mainWindow.maximize();
        mainWindow.show();
        // The console is on screen first, then the opening window goes: no blank in between.
        if (splash) { splash.close(); splash = null; }
    });
    // Closing the console closes KERYX. The outputs are not in the taskbar, so
    // otherwise the app could keep running unseen (and the network server up).
    // "close" (not "closed"): the import restart's app.exit() destroys windows
    // without it, so that restart is untouched; the updater's quitAndInstall
    // is already quitting, and app.quit() then does nothing more.
    // The X always asks first (closeGuard.cjs): staying open is the default; the smoke answers through setAsk.
    // Then what has unsaved changes asks (letGo), before the quit: "Continuar
    // editando" keeps KERYX open, console and all.
    mainWindow.on("close", (event) => {
        // Held before anything else: an error below left the console closed
        // and KERYX running behind it, the screens lit (DEZ-026).
        if (!quitting) event.preventDefault();
        keepConsolePlacement(mainWindow, settings);
        if (quitting) return; // a quit already decided closes every window
        const enabled = closeGuard.machinePrefs(appSettings?.get(closeGuard.MACHINE_KEY, {})).confirmClose;
        const onAir = airNow();
        const asked = closeGuard.shouldConfirmClose({ enabled, quitting }) ? closeGuard.askClose(dialog, mainWindow, onAir) : Promise.resolve(true);
        asked.then((close) => (close ? letGo() : false))
            .then((closed) => { if (closed) app.quit(); })
            .catch((err) => logger.warn(`[keryx] ao fechar o console: ${err && err.message}`));
    });
    mainWindow.on("closed", () => { mainWindow = null; });
    // Windows is shutting down or logging off (it may not wait for will-quit):
    // not a crash, so neither the watchdog nor the next start brings anything back.
    mainWindow.on("session-end", () => {
        if (live) live.flush();
        if (gerarOutbox) gerarOutbox.stop();
        if (gerarAgenda) gerarAgenda.stop();
        if (appSettings) appSettings.flush();
        if (runMarker) runMarker.clear();
    });
    mainWindow.loadURL(appUrl + START_PATH).catch((err) => {
        // Also what a bad KERYX_START_PATH looks like (Git Bash rewrites "/Console"
        // to a Windows path; use MSYS_NO_PATHCONV=1 or "Console" without a slash).
        console.error(`[keryx] não foi possível abrir ${appUrl + START_PATH}: ${err.message}`);
        if (SMOKE) {
            console.log(`SMOKE FAIL ${JSON.stringify({ load: err.message })}`);
            app.exit(1);
        }
    });
    return mainWindow;
}

function fatal(title, message) {
    if (splash) { splash.close(); splash = null; }
    // A dialog would block a test run forever; report instead.
    if (SMOKE) console.log(`SMOKE FAIL ${JSON.stringify({ fatal: title, message })}`);
    else dialog.showErrorBox(title, message);
    app.exit(1);
}

app.on("render-process-gone", (_e, contents, details) => logger.error(`render-process-gone: ${details.reason} (${contents.getURL()})`));
app.on("child-process-gone", (_e, details) => logger.error(`child-process-gone: ${details.type} ${details.reason}`));

app.whenReady().then(async () => {
    if (!gotLock) return;
    Menu.setApplicationMenu(null);
    // KERYX is dark only (the owner's decision): Windows draws the title bars
    // of the detached pages and windowed outputs, the text fields' Recortar /
    // Copiar / Colar menu and the native dialogs dark too, whatever the
    // system's own theme.
    nativeTheme.themeSource = "dark";
    logger.info(`KERYX ${app.getVersion()} iniciado (Electron ${process.versions.electron}, ${process.platform})`);
    if (importOutcome && importOutcome.error) {
        dialog.showErrorBox("Importação não aplicada", importWords(importOutcome).body);
    }

    // This computer's settings (settings.json): read first, so the opening
    // window opens where the console will (its saved place, else maximized
    // on the primary monitor).
    const settings = createSettings(path.join(dataDir, "settings.json"), (m) => console.warn(m));
    appSettings = settings;
    // The sync's answer came with the swap: kept until it is carried out
    // (below), so a start that stops half-way still does it at the next one.
    // This start goes by its own copy: a settings.json held by another program
    // wins over what was kept before it opened.
    const syncAnswer = importOutcome?.sync ? { mode: importOutcome.sync, kind: importOutcome.kind, archived: importOutcome.archived, swapped: true } : null;
    if (syncAnswer) settings.keep("syncAfterImport", syncAnswer);
    if (splashEnabled()) {
        try {
            const placement = consolePlacement(settings);
            const box = placement.maximized ? screen.getDisplayMatching(placement.bounds).workArea : placement.bounds;
            splash = createSplash({ BrowserWindow, box, version: app.getVersion(), appPath: app.getAppPath(), log: (m) => logger.warn(m), took: (m) => logger.info(m) });
            // On screen before the long steps start (it opens in well under a second).
            await Promise.race([splash.ready, new Promise((r) => setTimeout(r, 1500))]);
            await splash.step("data");
        } catch (err) {
            logger.warn(`[keryx-abertura] ${err.message}`);
            if (splash) { splash.close(); splash = null; }
        }
    }

    // A damaged database: Windows asks to restore the newest backup that opens
    // (electron/dataRescue.cjs), and KERYX goes on opening with it.
    let rescued = null;
    try {
        const open = () => createStore({ file: path.join(dataDir, "keryx.db"), schema, log: (m) => console.warn(m) });
        const opened = SMOKE ? { store: open(), restored: null } : await openOrRescue({
            open,
            dataDir,
            mediaDir,
            dirs: [backupPrefs(settings.get("backup", {})).dir, path.join(dataDir, "backups")],
            marker: readMarker(path.join(dataDir, "running.json")),
            uptimeMs: os.uptime() * 1000,
            known: settings.get("pcId", null),
            ask: async (question) => {
                if (splash) { splash.close(); splash = null; }
                return (await dialog.showMessageBox(question)).response;
            },
            showFolder: () => shell.openPath(dataDir),
            log: (m) => logger.warn(m),
        });
        if (!opened) { app.exit(0); return; }
        ({ store, restored: rescued } = opened);
    } catch (err) {
        fatal("KERYX não conseguiu abrir os dados", `Não foi possível abrir ${path.join(dataDir, "keryx.db")}:\n${err.message}`);
        return;
    }
    // Kept outside the database too: one damaged beyond reading still goes on as this computer.
    if (settings.get("pcId", null) !== store.pcId) settings.keep("pcId", store.pcId);

    // Copies and downloads cut short last time, before anything makes new ones.
    cleanLeftovers({ dataDir, mediaDir, tmpDir: os.tmpdir(), log: (m) => logger.info(m) });

    // The loopback server runs in dev too: it serves the media library.
    let serverUrl;
    try {
        ({ url: serverUrl } = await startStaticServer({
            root: path.join(app.getAppPath(), "dist"),
            mediaDir,
            bundledDir: path.join(app.getAppPath(), "resources"),
            host: HOST,
            port: PORT,
        }));
    } catch (err) {
        fatal(
            "KERYX não conseguiu iniciar",
            err && err.code === "EADDRINUSE"
                ? `A porta ${PORT} já está em uso por outro programa. Feche-o e abra o KERYX novamente.`
                : `Não foi possível iniciar o servidor local: ${err && err.message}`,
        );
        return;
    }

    appUrl = DEV_URL || serverUrl;
    appOrigin = new URL(appUrl).origin;
    mediaOrigin = new URL(serverUrl).origin;

    // The spellchecker reads Portuguese whatever the PC's language: on an
    // English Windows "palavrra" offered "palabra" and "palaver".
    try { session.defaultSession.setSpellCheckerLanguages(["pt-BR"]); } catch (err) { console.warn("[keryx] spellchecker:", err?.message || err); }

    // The console's level meters read the sound the PC is putting out
    // (system loopback, Windows), so measuring can never disturb playback.
    // getDisplayMedia needs a video source; the page is given its own frame
    // and stops that track at once. Anything not the app is denied.
    session.defaultSession.setDisplayMediaRequestHandler((request, callback) => {
        if (process.platform !== "win32" || !isAppUrl(request.frame?.url || "")) {
            callback({});
            return;
        }
        try {
            callback({ video: request.frame, audio: "loopback" });
        } catch {
            callback({});
        }
    }, { useSystemPicker: false });

    // No page reads the PC's font list through the browser (Local Font
    // Access, window.queryLocalFonts): KERYX lists the fonts itself, in this
    // process (systemFonts.cjs, keryx:fonts; owner 2026-10-20), so the
    // permission is refused everywhere. Electron grants every permission by
    // default; naming this one keeps the rest as they were.
    session.defaultSession.setPermissionCheckHandler((_wc, permission) => permission !== "local-fonts");
    session.defaultSession.setPermissionRequestHandler((_wc, permission, callback) => callback(permission !== "local-fonts"));

    consoleZoom = createConsoleZoom({
        settings,
        getWindow: () => mainWindow,
        notify: (z) => { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send("keryx:zoom", z); },
    });
    // First run: the main projector opens with the app (the operator can
    // turn it off in Telas e saídas). Smoke runs manage outputs themselves.
    // Never when the settings are there and could not be read yet: that is
    // not a first run.
    if (!SMOKE && settings.get("outputs") === undefined && !settings.unread()) {
        settings.keep("outputs", { "/Projection": { target: "auto", openAtLaunch: true } });
    }
    outputs = createOutputManager({
        screen,
        settings,
        getOrigin: () => appOrigin,
        openWindow: openOutputWindow,
        operatorWindow: () => mainWindow,
        // Before the console exists (the outputs open first, 2026-11-30): the
        // monitor it will open on, so an output never goes full screen there.
        consoleBounds: () => consolePlacement(settings).bounds,
        onChange: () => { if (runMarker) runMarker.touch(); },
        log: (m) => console.warn(m),
    });

    // The bell (notifications.cjs) and the updater push to every window; the
    // console listens (system.onNotifications / onUpdate in preload.cjs).
    const broadcast = (channel, payload) => sendToAll(BrowserWindow.getAllWindows(), channel, payload, { log: (m) => logger.warn(m) });
    const notifications = createNotifications({ settings, onChange: (list) => broadcast("keryx:notifications", list), log: (m) => logger.warn(m) });
    notify = (n) => notifications.add(n);
    const applied = rescued || (importOutcome?.error ? null : importOutcome);
    if (applied) notify({ key: "import-applied", kind: "info", ...importWords(applied), action: "settings:backup" });
    const recovered = recoveredNote(settings.recovered());
    if (recovered) notify(recovered);
    const autoUpdates = () => Boolean((settings.get("updates", {}) || {}).auto);
    const updater = createUpdater({
        app,
        log: (m) => logger.info(m),
        isAuto: autoUpdates,
        onChange: (state, before) => {
            broadcast("keryx:update", { ...state, auto: autoUpdates(), ...launch });
            const v = state.version;
            if (state.status === "available" && before.status !== "available") {
                notifications.add({ key: `update:${v}`, kind: "update", title: `Nova versão do KERYX: ${v}`, body: autoUpdates() ? "Baixando automaticamente." : "Atualize pelo menu do KERYX (Atualizar agora) ou em Configurações.", action: "update" });
            } else if (state.status === "downloaded" && before.status !== "downloaded") {
                // Kept for after the restart: the bell says what this version brings.
                settings.keep("pendingNotes", { version: v, notes: state.notes || "" });
                notifications.add({ key: `update:${v}`, kind: "update", title: `Versão ${v} pronta para instalar`, body: "O KERYX fecha e abre de novo em uns 30 segundos, e as telas apagam nesse tempo. Instale fora do culto.", action: "update" });
            } else if (state.status === "error" && before.status === "downloading") {
                notifications.add({ key: "update-error", kind: "warn", title: "A atualização não foi baixada", body: state.message, action: "update" });
            }
        },
    });
    // After an update: say so once, and drop the notes it answered.
    const version = app.getVersion();
    const lastVersion = settings.get("lastVersion", null);
    const updated = installedNote({ lastVersion, version, pending: settings.get("pendingNotes", null) });
    if (updated) {
        notifications.remove((n) => n.key.startsWith("update:") || n.key === "update-error");
        notifications.add(updated);
        // The console opens "Novidades" once, with every version since this
        // one (cleared when the operator closes it: whatsNewSeen).
        settings.keep("whatsNew", { from: lastVersion, to: version });
    }
    if (lastVersion !== version) {
        settings.keep("lastVersion", version);
        settings.keep("pendingNotes", null);
    }
    system = createSystem({ app, dialog, shell, BrowserWindow, store, dataDir, mediaDir, settings, outputs, updater, logger, screen, notifications, consoleZoom, net, syncInfo: () => (sync ? sync.status() : null), letGo: letGoToInstall, launch: () => launch, onAir: airNow });
    // Relatar um problema: the reports a computer offline kept go now, every
    // 10 min while any waits, and when the PC wakes (electron/reportQueue.cjs).
    if (!SMOKE) {
        system.reports.start().catch((err) => logger.warn(`[keryx-relato] ${err.message}`));
        powerMonitor.on("resume", () => { system.reports.flush().catch(() => {}); });
    }
    // The disk almost full: the bell, while there is room to act (electron/diskSpace.cjs).
    if (!SMOKE) {
        const disk = createDiskWatch({ dir: dataDir, notify: (n) => notifications.add(n), dismiss: (key) => notifications.remove((n) => n.key === key) });
        store.onChange((e) => { if (e.entity === "Media" && e.type === "create") disk.poke(); });
        disk.start().catch((err) => logger.warn(`[keryx-disco] ${err.message}`));
    }
    // Bíblias neste computador (owner 2026-10-27, electron/bibleSetup.cjs):
    // the editions ticked at the first opening download in the background,
    // the ones still waiting at launch, every 10 min and when the PC wakes.
    // A smoke run never asks (its data folder is new every time).
    bibleSetup = createBibleSetup({
        settings,
        known: Object.keys(BIBLE_SOURCES),
        install: (version, { ready }) => installFromSource(store, version, undefined, { ready }),
        // Never while the church sees something (Tela preta and the Logo cover it).
        busy: () => { const now = live && live.get(); return Boolean(now && now.screen === "show" && liveRules.isOnAir(now)); },
        installed: () => installedVersions(store),
        notify: (n) => notifications.add(n),
        onChange: (state) => broadcast("keryx:bible:setup", state),
        logger,
    });
    if (SMOKE) settings.set("bibleSetup", { asked: new Date().toISOString(), wanted: [] });

    // Did the last run end normally? A crash a few minutes ago brings the
    // screens back as the audience saw them and reopens the outputs that were
    // open (owner 2026-10-20). A restart KERYX asked for itself (an import or
    // a restore swapped in at this start, app.exit without will-quit) is not one.
    const markerFile = path.join(dataDir, "running.json");
    runMarker = createRunMarker({ file: markerFile, log: (m) => logger.warn(m) });
    const crash = importOutcome ? null : runMarker.plan;
    if (crash) logger.warn(`[keryx-crash] o KERYX não fechou normalmente (último sinal ${new Date(crash.diedAt).toISOString()}); ${crash.lit ? `voltando como estava, saídas: ${crash.outputs.join(", ") || "nenhuma"}` : "faz tempo: telas pretas, como num início normal"}`);

    // What every output shows right now (shared/live-state.mjs).
    if (splash) await splash.step("live");
    try {
        liveRules = await loadLiveRules();
        live = createLive({ file: path.join(dataDir, "live.json"), rules: liveRules, steady: () => performance.now(), log: (m) => logger.warn(m), afterCrash: Boolean(crash && crash.lit) });
        // A live state starting empty takes the church's logo look and idle
        // screen (Configurações › Igreja and Aparência, liveSeed.cjs).
        if (live.fresh) {
            try {
                const profile = store.call("User", "get", ["local"]);
                for (const [op, args] of require("./liveSeed.cjs").seedOps(profile)) live.call(op, args);
            } catch (err) { logger.warn(`[keryx-live] não foi possível aplicar o logo e a tela ociosa da igreja: ${err.message}`); }
        }
    } catch (err) {
        fatal("KERYX não conseguiu iniciar", `Não foi possível carregar o estado da projeção: ${err && err.message}`);
        return;
    }
    runMarker.start(() => outputs.list().outputs.filter((o) => o.open).map((o) => o.key));
    if (crash && crash.lit) {
        launch.afterCrash = true;
        notify({ key: "keryx-crashed", kind: "warn", title: "O KERYX fechou sozinho e abriu de novo", body: "As telas voltaram como estavam. O som e os vídeos estão pausados: dê play no player para continuar." });
    }
    // This computer asleep, or its clock put right, with something on air
    // (electron/liveClock.cjs). The note comes back unread each time.
    watchSleep({
        live, powerMonitor, now: Date.now, steady: () => performance.now(),
        onHeld: () => { notifications.remove((n) => n.key === SLEPT_NOTE.key); notify(SLEPT_NOTE); },
    });
    // If main itself dies, the watchdog opens KERYX again (electron/watchdog.cjs).
    // Only the installed app: in desktop:dev Ctrl+C would bring it back, and
    // smoke runs manage their own windows.
    if (app.isPackaged && !SMOKE && !process.env.KERYX_DATA_DIR) {
        startWatchdog({
            spawn: require("node:child_process").spawn,
            execPath: process.execPath,
            pid: process.pid,
            markerFile,
            relaunch: { command: process.execPath, args: process.argv.slice(1), cwd: process.cwd() },
            log: (m) => logger.warn(m),
        });
    }

    // The windows' own errors into the daily log (electron/rendererLog.cjs:
    // rate-limited per window). Only the app's windows have the preload, so
    // network screens never send here.
    const rendererLog = createRendererLog({ logger });
    const rendererSeen = new Set();
    ipcMain.on("keryx:log", (event, payload) => {
        const url = event.senderFrame && event.senderFrame.url;
        if (!isAppUrl(url)) return;
        const id = event.sender.id;
        if (!rendererSeen.has(id)) {
            rendererSeen.add(id);
            event.sender.once("destroyed", () => { rendererSeen.delete(id); rendererLog.forget(id); });
        }
        rendererLog.write(id, url, payload);
    });
    // A page that threw while drawing (src/lib/screenGuard.js): its output is
    // "Falhou" until it draws again. Which one is told by the window itself.
    ipcMain.on("keryx:screen-failed", (event, times) => {
        if (!isAppUrl(event.senderFrame && event.senderFrame.url) || !Number.isInteger(times)) return;
        if (soundEngine && soundEngine.window()?.webContents === event.sender) soundEngine.pageFailed(times);
        else outputs?.pageFailed(event.sender, times > 0);
    });

    // Controle remoto: a phone's command (electron/lan.cjs, checked there
    // against shared/remoteProtocol.json) goes to the console, which runs it
    // as its own keys would and answers; its refusal code goes back too.
    // With the console down, what takes off or covers runs here (remoteRelay.cjs).
    const fromConsole = (event) => Boolean(mainWindow && !mainWindow.isDestroyed() && event.sender === mainWindow.webContents);
    remoteRelay = createRemoteRelay({
        live: () => live,
        send: (command) => {
            if (!mainWindow || mainWindow.isDestroyed()) return false;
            mainWindow.webContents.send("keryx:remote", command);
            return true;
        },
        log: (m) => logger.info(m),
    });
    ipcMain.on("keryx:remote:listening", (event, on) => { if (fromConsole(event)) remoteRelay.listening(on === true); });
    ipcMain.on("keryx:remote:result", (event, answer) => { if (fromConsole(event)) remoteRelay.answer(answer || {}); });

    // Destacar em janela (Rodada F5): a page in a window of its own (/Janela;
    // /Editor is its old name) and the console talk through here — a page's
    // message goes to the console, the console's to every detached page.
    // Main only says who sent it; the side that receives checks the message
    // against its closed list (src/lib/janelaRelay.js, checkMessage).
    const isJanelaUrl = (url) => {
        // A training window ("Simular numa janela") talks over the relay too:
        // it reads the console's practice copy (src/api/trainingLive.js).
        try { const u = new URL(url); return u.origin === appOrigin && (u.pathname === "/Janela" || u.pathname === "/Editor" || Boolean(trainingKeyForUrl(url, appOrigin))); } catch { return false; }
    };
    ipcMain.on("keryx:janela", (event, msg) => {
        if (!mainWindow || mainWindow.isDestroyed() || !msg || typeof msg !== "object" || typeof msg.type !== "string") return;
        try { if (JSON.stringify(msg).length > 1024 * 1024) return; } catch { return; }
        if (event.sender === mainWindow.webContents) {
            const out = { ...msg, from: "console" };
            sendToAll(BrowserWindow.getAllWindows().filter((w) => w !== mainWindow && !w.isDestroyed() && isJanelaUrl(w.webContents.getURL())), "keryx:janela", out, { log: (m) => logger.warn(m) });
        } else if (isJanelaUrl(event.senderFrame && event.senderFrame.url)) {
            mainWindow.webContents.send("keryx:janela", { ...msg, from: "janela" });
        }
    });

    if (splash) await splash.step("network");
    // Tablets and TVs on the church network (off until enabled in Settings).
    // KERYX_LAN_PORT=0 lets a smoke run use a free port.
    const networkAwake = createNetworkAwake({ blocker: powerSaveBlocker, log: (m) => logger.warn(m) });
    network = createNetwork({
        onRemote: remoteRelay.command,
        onClients: networkAwake.clients,
        // Unread again each time it happens.
        notify: (n) => { notifications.remove((x) => x.key === n.key); notifications.add(n); },
        store,
        live,
        settings,
        distDir: path.join(app.getAppPath(), "dist"),
        mediaDir,
        bundledDir: path.join(app.getAppPath(), "resources"),
        logger,
        port: process.env.KERYX_LAN_PORT !== undefined ? Number(process.env.KERYX_LAN_PORT) : undefined,
    });
    await network.startIfEnabled();
    // Finds out on launch (at once with Atualizar automaticamente, which also
    // downloads), every 6 hours for a PC left on, again soon after a check
    // that failed (a PC that boots before its network does) and when the PC
    // wakes (electron/updateSchedule.cjs). The bell tells; it never installs
    // by itself: the console does, from its popup, only with nothing on air.
    if (updater.enabled() && !SMOKE && !DEV_URL) {
        const checks = createCheckSchedule({ updater, firstMs: autoUpdates() ? 2000 : 8000 });
        checks.start();
        powerMonitor.on("resume", () => checks.resume());
    }

    // Sync with the church's other computers through the church's Google
    // account (electron/sync.cjs over the hidden appDataFolder), set up in
    // Configurações › Sincronização (electron/syncControl.cjs): off until
    // someone enters with the account here. A pass every 30 s and 3 s after a
    // local change.
    let missingSent = "";
    if (splash) await splash.step("sync");
    // The church's account, entered in the system's browser; Chromium's
    // network stack (the system's proxy).
    const protect = sealWith(safeStorage);
    const googleFetch = (url, init) => net.fetch(url, init);
    const google = createGoogleAuth({
        settings,
        protect,
        openExternal: (url) => shell.openExternal(url),
        fetchImpl: googleFetch,
        log: (m) => logger.warn(m),
        onChange: () => { if (sync) sync.poke(); },
    });
    sync = createSyncControl({
        store,
        mediaDir,
        settings,
        protect,
        google,
        driveOptions: { fetchImpl: googleFetch },
        // The Bible editions installed here (never the text) are for the
        // others' "Falta a NVI aqui": only a pass asks for them.
        describe: ({ bibles = false } = {}) => ({ name: os.hostname(), version: app.getVersion(), ...(bibles ? { bibles: installedSiglas(store) } : {}) }),
        notify: (n) => notifications.add(n),
        dismiss: (key) => notifications.remove((n) => n.key === key),
        log: (m) => logger.warn(m),
        onStatus: () => {
            const names = sync ? sync.missing() : [];
            const key = names.join("|");
            if (key === missingSent) return;
            missingSent = key;
            broadcast("keryx:sync:missing", names);
        },
    });
    if (rescued) sync.afterRescue();

    // Baixar para a Mídia (electron/youtube.cjs): the installer's yt-dlp and
    // ffmpeg (resources/youtube; vendor/youtube in development), a copy of
    // yt-dlp that updates itself in the data folder, and KERYX itself in Node
    // mode as the JavaScript runtime yt-dlp needs for YouTube.
    youtube = createYouTube({
        toolsDir: app.isPackaged ? path.join(process.resourcesPath, "youtube") : path.join(__dirname, "..", "vendor", "youtube"),
        workDir: path.join(dataDir, "youtube"),
        mediaDir,
        importMedia,
        store,
        runtime: { path: process.execPath, env: { ELECTRON_RUN_AS_NODE: "1" } },
        emit: (job) => broadcast("keryx:youtube", job),
        // A download that ended also goes to the bell (youtubeNote).
        notify: (note) => notifications.add(note),
        log: (m) => logger.warn(m),
    });

    // The GERAR (owner 2026-11-18, "a mesa do culto"): this computer as a
    // device of the church's GERAR, only outgoing requests (Chromium's network
    // stack, as the Google sign-in). Off until someone connects it in
    // Configurações › Conexões; "precisa de você" never retries by itself.
    gerar = createGerarLink({
        settings,
        protect,
        config: gerarConfig(),
        fetchImpl: googleFetch,
        notify: (n) => notifications.add(n),
        dismiss: (key) => notifications.remove((n) => n.key === key),
        log: (m) => logger.warn(m),
        onStatus: (status) => {
            broadcast("keryx:gerar", status);
            if (gerarInbox) gerarInbox.follow();
            if (gerarCultos) gerarCultos.follow();
            if (gerarAgenda) gerarAgenda.follow();
            // What waits to go back goes when the connection COMES on (never on
            // every status: flush -> changed -> status -> flush hung main, 18/11).
            const on = status.state === "on";
            if (gerarOutbox && on && !gerarWasOn) gerarOutbox.flush().then(() => gerar.changed()).catch(() => {});
            gerarWasOn = on;
            // The library index (C8) goes when this computer starts receiving.
            const publishing = on && Boolean(status.receive);
            if (gerarLibrary && publishing && !gerarWasPublishing) gerarLibrary.publish();
            gerarWasPublishing = publishing;
        },
    });
    // What the GERAR sends (electron/gerarInbox.cjs): handed to the console,
    // which writes the rows in the culto it shows (useGerarImport); with the
    // console closed nothing is taken and it waits in the GERAR.
    const gerarPending = new Map();
    let gerarSeq = 0;
    ipcMain.on("keryx:gerar:imported", (event, answer = {}) => {
        if (!mainWindow || mainWindow.isDestroyed() || event.sender !== mainWindow.webContents) return;
        const done = gerarPending.get(answer.id);
        if (!done) return;
        gerarPending.delete(answer.id);
        done(Array.isArray(answer.results) ? { results: answer.results.map((r) => ({ key: String(r && r.key || ""), id: String(r && r.id || "") })) } : { error: "refused" });
    });
    const gerarDeliver = (payload) => new Promise((resolve) => {
        if (!mainWindow || mainWindow.isDestroyed()) return resolve({ error: "closed" });
        const id = ++gerarSeq;
        gerarPending.set(id, resolve);
        setTimeout(() => { if (gerarPending.delete(id)) resolve({ error: "timeout" }); }, 15000).unref();
        mainWindow.webContents.send("keryx:gerar:import", { id, ...payload });
    });
    const gerarSettingsConfig = gerarConfig();
    // The files attached to a request (gerarFiles.cjs): into the media folder
    // by importMedia, then the console makes the Media row.
    const gerarFiles = createGerarFiles({
        link: gerar,
        settings,
        config: gerarSettingsConfig,
        deliver: gerarDeliver,
        importFile: ({ sourcePath, name }) => importMedia({ mediaDir, sourcePath, name }, { log: (m) => logger.warn(m) }),
        tmpDir: path.join(dataDir, "gerar-anexos"),
        failedBefore: () => withoutFile(store.call("ServiceMessage", "filter", [{ source: "gerar", kind: "pedido" }, "sentAt"])),
        hasFile: (requestId, name) => cameBefore(name, store.call("Media", "filter", [{ title: titleOf(name) }]), store.call("ServiceMessage", "filter", [{ external_id: requestId, kind: "pedido" }])[0]),
        fetchImpl: googleFetch,
        log: (m) => logger.warn(m),
    });
    gerarInbox = createGerarInbox({
        link: gerar,
        deliver: gerarDeliver,
        files: gerarFiles,
        settings,
        realtime: gerarSettingsConfig.configured ? supabaseRealtime({ config: gerarSettingsConfig, link: gerar }) : null,
        log: (m) => logger.warn(m),
    });
    // The GERAR's cultos the chat may go to (gerarCultos.cjs).
    gerarCultos = createGerarCultos({ link: gerar, settings, onRead: (what) => gerarAgenda.near(what), log: (m) => logger.warn(m) });
    gerar.ops.culto = (args) => { gerarCultos.choose(args && args.id); return gerar.status(); };
    // Every culto to choose from, and the used ones kept as the GERAR has them.
    gerarAgenda = createGerarAgenda({
        link: gerar, store, settings, from: gerarSettingsConfig.url,
        // Until the link can say it, no culto is ever marked as gone.
        stillLinked: async () => (gerar.stillLinked ? gerar.stillLinked() : false),
        onChange: (agenda) => broadcast("keryx:gerar:agenda", agenda),
        log: (m) => logger.warn(m),
    });
    gerar.ops.agenda = () => gerarAgenda.view();
    gerar.setCatchUp(() => Promise.all([gerarCultos.read(), gerarAgenda.read(), gerarInbox.running() ? gerarInbox.pass() : null]));
    // What goes back to the GERAR (electron/gerarOutbox.cjs): Atendido,
    // Desfazer, Excluir and the operator's reply, queued until they can go.
    gerarOutbox = createGerarOutbox({ link: gerar, settings, store, log: (m) => logger.warn(m) });
    gerar.setPending(() => gerarOutbox.pending());
    gerar.setLeaving(() => { gerarOutbox.leaving(); gerarFiles.leaving(); });
    // The KERYX library in the GERAR (contract C8, gerarLibrary.cjs): published
    // by the computer that receives, again 30 s after the Mídia or the songs stop changing.
    gerarLibrary = createGerarLibrary({ link: gerar, store, settings, mediaDir, log: (m) => logger.warn(m) });
    store.onChange((change) => { if (change && (change.entity === "Media" || change.entity === "Song")) gerarLibrary.schedule(); });
    gerar.ops.push = (args) => {
        const out = gerarOutbox.add(args);
        gerar.changed();
        gerarOutbox.flush().then(() => gerar.changed()).catch(() => {});
        return out;
    };
    // "Tentar de novo" on a pedido whose file did not come: asked for now, the
    // download itself goes on in the inbox's own pass over the files.
    gerar.ops.retryFile = async ({ requestId } = {}) => {
        const state = await gerarFiles.retry(requestId);
        if (state === "coming") gerarInbox.files();
        return { state };
    };

    registerDataIpc({
        store,
        outputs,
        system,
        network,
        sync,
        gerar,
        live,
        lyrics: createLyrics(),
        youtube,
        bibleSetup,
        mediaDir,
        mediaBaseUrl: serverUrl + MEDIA_PREFIX,
        isTrustedSender: (event) => isAppUrl(event.senderFrame && event.senderFrame.url),
        log: (m) => console.error(m),
    });
    // Saída de som: the device the sound engine plays on (electron/soundOut.cjs).
    registerSoundOut({
        ipcMain,
        settings,
        isTrusted: (event) => isAppUrl(event.senderFrame && event.senderFrame.url),
        broadcast,
        engine: () => (soundEngine ? soundEngine.window() : null),
        sound: () => soundEngine,
    });

    // The congregation's screens first (owner 2026-11-30, the audit's card =
    // Trazer): the outputs set to "Abrir ao iniciar" — after a recent crash,
    // also the ones that were open then — open as soon as the live state and
    // every IPC they read are ready, before the backup and the console window
    // (it waited for the console's ready-to-show). They are placed by the
    // monitor the console will open on (consoleBounds above).
    outputs.openAtLaunch(crash && crash.lit ? crash.outputs : []);
    runMarker.settled();
    // A backup restored, or an export imported, on a computer that syncs:
    // what the operator chose before the restart (system.cjs syncQuestion),
    // now that the swapped-in database is open. Without `swapped` it is an
    // older version's answer, whose swap is not known to have happened. The
    // sync carries it out as it starts (below).
    const afterImport = syncAnswer || settings.get("syncAfterImport", null);
    const answered = () => settings.keep("syncAfterImport", null);
    if (afterImport && !afterImport.swapped) answered();
    // The windows hear which media files rows name that have not come down
    // yet ("Baixando…", and the console refuses to send them): asked once,
    // then pushed when the list changes (syncControl's onStatus, above).
    ipcMain.handle("keryx:sync:missing", (event) => (isAppUrl(event.senderFrame && event.senderFrame.url)
        ? { data: sync.missing() }
        : { error: { message: "Origem não autorizada.", status: 403 } }));
    // The opening backup, then what may write to the store by itself (the
    // Bíblias downloading, the sync), so the backup is still taken before
    // anything of this session changes the data. The copy is made off the
    // main thread, of the database as it finds it, and the console opens
    // meanwhile: on a slow pen drive it takes seconds (PERF-010).
    if (splash) await splash.step("backup");
    const begun = afterBackup({
        backup: () => system.backupSoon("ao abrir"),
        left: () => quitting,
        log: (m) => logger.error(m),
        parts: [
            () => {
                if (SMOKE) return;
                // An edition a closed KERYX left half-way first (bibleWrite.cjs).
                recoverInstalls(store).catch((err) => logger.warn(`[keryx-biblias] ${(err.cause || err).message}`))
                    .then(() => bibleSetup.start()).catch((err) => logger.warn(`[keryx-biblias] ${err.message}`));
                powerMonitor.on("resume", () => { bibleSetup.flush().catch(() => {}); });
            },
            () => {
                sync.start(afterImport?.swapped ? { answer: afterImport, answered } : undefined);
                powerMonitor.on("resume", () => sync.poke());
            },
            () => {
                if (!SMOKE) gerar.start();
                powerMonitor.on("resume", () => { gerar.resume(); });
            },
        ],
    });
    // A restore's answer goes before any pass, and the console can ask for one
    // (Sincronizar agora): then it waits.
    if (afterImport?.swapped) await begun;

    if (splash) await splash.step("console");
    const win = createMainWindow(settings);
    // Every sound of this computer plays in one hidden window, the sound
    // engine; the outputs are muted (owner 2026-11-08).
    soundEngine = createSoundEngine({
        BrowserWindow, url: appUrl + SOUND_ROUTE, webPreferences, log: logger,
        // The bell's note, and the top bar's alert with Reiniciar o som.
        onSilent: () => { notify(SILENT_NOTE); broadcast("keryx:sound-stopped", true); },
        onBack: () => { notifications.remove((n) => n.key === SILENT_NOTE.key); broadcast("keryx:sound-stopped", false); },
    });
    // "Exportar vídeo com a letra…" (electron/lyricVideo.cjs): a hidden page
    // draws the slides, the installer's ffmpeg (the YouTube tools' folder)
    // joins them with the playback's sound.
    lyricVideo = createLyricVideo({
        BrowserWindow,
        dialog,
        url: appUrl + "/Render",
        webPreferences,
        toolsDir: app.isPackaged ? path.join(process.resourcesPath, "youtube") : path.join(__dirname, "..", "vendor", "youtube"),
        mediaDir,
        emit: (job) => broadcast("keryx:lyricVideo", job),
        log: logger,
    });
    registerLyricVideo({ ipcMain, BrowserWindow, isTrusted: (event) => isAppUrl(event.senderFrame && event.senderFrame.url), log: logger, video: lyricVideo });
    // "Achar os cortes da letra" (electron/videoCuts.cjs): the same ffmpeg
    // reads where a lyric video's picture changes, for Marcar os tempos.
    videoCuts = createVideoCuts({
        toolsDir: app.isPackaged ? path.join(process.resourcesPath, "youtube") : path.join(__dirname, "..", "vendor", "youtube"),
        mediaDir,
        log: logger,
    });
    registerVideoCuts({ ipcMain, isTrusted: (event) => isAppUrl(event.senderFrame && event.senderFrame.url), cuts: videoCuts, log: logger });
    win.once("ready-to-show", () => soundEngine.start());
    if (SMOKE) require("./smoke.cjs").runSmokeTest(win, { dev: Boolean(DEV_URL), outputs, screen, system, settings, network, live, dataDir, importOutcome });
}).catch((err) => {
    // A step of the start failed where nothing answers for it: said out loud,
    // never a KERYX running with no window (the next click on its icon would
    // find it "open" and show nothing).
    logger.error("[keryx] a abertura parou:", err && err.stack ? err.stack : err);
    if (mainWindow && !mainWindow.isDestroyed()) return;
    fatal("KERYX não conseguiu iniciar", `A abertura parou no meio: ${err && err.message ? err.message : err}\n\nAbra o KERYX de novo.`);
});

// Before the console's window exists the only one is the opening window's, and
// its going is not the operator closing KERYX.
app.on("window-all-closed", () => { if (consoleMade) app.quit(); });
app.on("will-quit", () => {
    // One that fails never keeps what is on air, the marker or the backup
    // below from being put away.
    for (const part of [soundEngine, videoCuts, lyricVideo, sync, bibleSetup, gerarInbox, gerarOutbox, gerarLibrary, gerarCultos, gerarAgenda, gerar, youtube, network]) {
        try { if (part) part.stop(); } catch (err) { logger.warn(`[keryx] ao fechar: ${err && err.message}`); }
    }
    if (live) live.flush();
    // A normal quit: nothing to recover, and the watchdog lets it go.
    if (runMarker) runMarker.clear();
    // Last word of this computer's settings: a save the disk refused gets one more try.
    if (appSettings) appSettings.flush();
    if (system) {
        try {
            system.backupNow("ao fechar");
        } catch { /* logged */ }
    }
    if (store) store.close();
});
