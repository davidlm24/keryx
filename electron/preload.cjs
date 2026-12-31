const { contextBridge, ipcRenderer, webUtils } = require("electron");

// Desktop API for the web app. src/api/backends/desktop.js is the only
// consumer; pages keep using keryx.entities.* as before.

const config = ipcRenderer.sendSync("keryx:config");

const changeListeners = new Set();
ipcRenderer.on("keryx:db-change", (_event, change) => {
    for (const listener of changeListeners) {
        try {
            listener(change);
        } catch (err) {
            console.error("[keryx] change listener failed:", err);
        }
    }
});

const liveListeners = new Set();
ipcRenderer.on("keryx:live-change", (_event, snapshot) => {
    for (const listener of liveListeners) {
        try {
            listener(snapshot);
        } catch (err) {
            console.error("[keryx] live listener failed:", err);
        }
    }
});

// Updates and the bell, pushed by the main process (electron/updater.cjs,
// electron/notifications.cjs).
// Controle remoto: commands from a phone, for the console to run and answer.
const remoteListeners = new Set();
ipcRenderer.on("keryx:remote", (_event, command) => {
    for (const listener of remoteListeners) {
        try { listener(command); } catch (err) { console.error("[keryx] remote listener failed:", err); }
    }
});
// Destacar em janela: the console and its detached pages (src/lib/janelaRelay.js).
const janelaListeners = new Set();
ipcRenderer.on("keryx:janela", (_event, msg) => {
    for (const listener of janelaListeners) {
        try { listener(msg); } catch (err) { console.error("[keryx] janela listener failed:", err); }
    }
});
const videoListeners = new Set();
ipcRenderer.on("keryx:lyricVideo", (_event, job) => {
    for (const listener of videoListeners) {
        try { listener(job); } catch (err) { console.error("[keryx] video listener failed:", err); }
    }
});
const youtubeListeners = new Set();
ipcRenderer.on("keryx:youtube", (_event, job) => {
    for (const listener of youtubeListeners) {
        try { listener(job); } catch (err) { console.error("[keryx] youtube listener failed:", err); }
    }
});
const updateListeners = new Set();
ipcRenderer.on("keryx:update", (_event, state) => {
    for (const listener of updateListeners) {
        try { listener(state); } catch (err) { console.error("[keryx] update listener failed:", err); }
    }
});
const notificationListeners = new Set();
ipcRenderer.on("keryx:notifications", (_event, list) => {
    for (const listener of notificationListeners) {
        try { listener(list); } catch (err) { console.error("[keryx] notifications listener failed:", err); }
    }
});
// Bíblias neste computador: the background downloads' state (electron/bibleSetup.cjs).
const bibleSetupListeners = new Set();
ipcRenderer.on("keryx:bible:setup", (_event, state) => {
    for (const listener of bibleSetupListeners) {
        try { listener(state); } catch (err) { console.error("[keryx] bible setup listener failed:", err); }
    }
});

// Saída de som (electron/soundOut.cjs): the device chosen changed; the test
// bell, rung in the sound engine.
const soundListeners = new Set();
const soundTestListeners = new Set();
ipcRenderer.on("keryx:sound", (_event, choice) => {
    for (const listener of soundListeners) {
        try { listener(choice); } catch (err) { console.error("[keryx] sound listener failed:", err); }
    }
});
ipcRenderer.on("keryx:sound-test", () => {
    for (const listener of soundTestListeners) {
        try { listener(); } catch (err) { console.error("[keryx] sound test listener failed:", err); }
    }
});
// The sound engine stopped, or is back (electron/soundEngine.cjs).
const soundStoppedListeners = new Set();
ipcRenderer.on("keryx:sound-stopped", (_event, stopped) => {
    for (const listener of soundStoppedListeners) {
        try { listener(stopped); } catch (err) { console.error("[keryx] sound state listener failed:", err); }
    }
});

// The console's zoom changed (Ctrl+= / Ctrl+− / Ctrl+0, electron/consoleZoom.cjs).
const zoomListeners = new Set();
ipcRenderer.on("keryx:zoom", (_event, zoom) => {
    for (const listener of zoomListeners) {
        try { listener(zoom); } catch (err) { console.error("[keryx] zoom listener failed:", err); }
    }
});

// Sync between the church's computers: media files rows name that have not
// come down yet (electron/sync.cjs), as keryx-media names.
const syncMissingListeners = new Set();
const gerarListeners = new Set();
ipcRenderer.on("keryx:gerar", (_event, status) => {
    for (const listener of gerarListeners) listener(status);
});
const gerarAgendaListeners = new Set();
ipcRenderer.on("keryx:gerar:agenda", (_event, agenda) => {
    for (const listener of gerarAgendaListeners) listener(agenda);
});
// What the GERAR sends, for the console to write (gerarInbox.cjs); one
// listener answers.
let gerarImporter = null;
ipcRenderer.on("keryx:gerar:import", async (_event, message) => {
    if (!gerarImporter || !message) return;
    let results = null;
    try {
        results = await gerarImporter(message.items || []);
    } catch { /* answered as refused */ }
    ipcRenderer.send("keryx:gerar:imported", { id: message.id, results });
});
ipcRenderer.on("keryx:sync:missing", (_event, names) => {
    for (const listener of syncMissingListeners) {
        try { listener(names); } catch (err) { console.error("[keryx] sync listener failed:", err); }
    }
});

const levelListeners = new Set();
ipcRenderer.on("keryx:audio-level", (_event, level) => {
    for (const listener of levelListeners) {
        try {
            listener(level);
        } catch (err) {
            console.error("[keryx] audio level listener failed:", err);
        }
    }
});

const meterListeners = new Set();
ipcRenderer.on("keryx:meter", (_event, level) => {
    for (const listener of meterListeners) {
        try {
            listener(level);
        } catch (err) {
            console.error("[keryx] meter listener failed:", err);
        }
    }
});

contextBridge.exposeInMainWorld("keryxDesktop", {
    isDesktop: true,
    platform: process.platform,
    versions: { electron: process.versions.electron, chrome: process.versions.chrome },
    mediaBaseUrl: config.mediaBaseUrl,
    db: {
        call: (entity, op, args) => ipcRenderer.invoke("keryx:db", { entity, op, args }),
        onChange(listener) {
            changeListeners.add(listener);
            return () => changeListeners.delete(listener);
        },
    },
    displays: {
        list: () => ipcRenderer.invoke("keryx:displays:list"),
        set: (key, assignment) => ipcRenderer.invoke("keryx:displays:set", { key, assignment }),
        open: (key, foreground = false) => ipcRenderer.invoke("keryx:displays:open", { key, foreground }),
        close: (key) => ipcRenderer.invoke("keryx:displays:close", { key }),
        identify: (names) => ipcRenderer.invoke("keryx:displays:identify", { names }),
        identifyOutputs: (names) => ipcRenderer.invoke("keryx:displays:identify-outputs", { names }),
        // Exportar / Importar ajustes das saídas: save the file the console built, read one back.
        exportFile: (json, name) => ipcRenderer.invoke("keryx:displays:export-file", { json, name }),
        importFile: () => ipcRenderer.invoke("keryx:displays:import-file"),
    },
    // The KERYX package (electron/keryxPackage.cjs): export where the operator
    // chooses; open one picked in main, or a File the page was given (its
    // path, which only the preload can read); whether the files chosen fit;
    // take one of its files into the media folder; close.
    packages: {
        export: ({ manifest, items, files, name }) => ipcRenderer.invoke("keryx:package", { op: "export", manifest, items, files, name }),
        open(file) {
            let sourcePath = "";
            if (file) {
                try { sourcePath = webUtils.getPathForFile(file); } catch { sourcePath = ""; }
                if (!sourcePath) return Promise.resolve({ error: { message: "Abra o pacote por Abrir pacote do KERYX…", status: 400 } });
            }
            return ipcRenderer.invoke("keryx:package", { op: "open", sourcePath });
        },
        fits: (id, entries) => ipcRenderer.invoke("keryx:package", { op: "fits", id, entries }),
        read: (id, entry, offset, length) => ipcRenderer.invoke("keryx:package", { op: "read", id, entry, offset, length }),
        take: (id, entry) => ipcRenderer.invoke("keryx:package", { op: "take", id, entry }),
        close: (id) => ipcRenderer.invoke("keryx:package", { op: "close", id }),
    },
    // The PC's installed fonts (electron/systemFonts.cjs), for the Editor de temas.
    fonts: {
        list: () => ipcRenderer.invoke("keryx:fonts", { op: "list" }),
        read: (id) => ipcRenderer.invoke("keryx:fonts", { op: "read", id }),
    },
    bible: {
        status: () => ipcRenderer.invoke("keryx:bible:status"),
        // One chapter from bolls.life (electron/bible.cjs): its edition code, the book 1–66, the chapter.
        onlineChapter: (code, book, chapter) => ipcRenderer.invoke("keryx:bible:online-chapter", { code, book, chapter }),
        install: (version) => ipcRenderer.invoke("keryx:bible:install", { version }),
        installFromFile: (version) => ipcRenderer.invoke("keryx:bible:install-file", { version }),
        // Verses with every one of the folded `terms` -> { total, verses } (electron/bibleSearch.cjs).
        search: (args) => ipcRenderer.invoke("keryx:bible:search", args),
        // Bíblias neste computador (electron/bibleSetup.cjs): the first
        // opening's question and the downloads it starts, in the background.
        setup: () => ipcRenderer.invoke("keryx:bible:setup", { op: "state" }),
        setupChoose: (versions) => ipcRenderer.invoke("keryx:bible:setup", { op: "choose", versions }),
        setupDismiss: () => ipcRenderer.invoke("keryx:bible:setup", { op: "dismiss" }),
        setupRetry: () => ipcRenderer.invoke("keryx:bible:setup", { op: "retry" }),
        onSetup(listener) {
            bibleSetupListeners.add(listener);
            return () => bibleSetupListeners.delete(listener);
        },
        // An edition of the church's own (electron/bible.cjs createOwnInstaller):
        // pick and read a file, install the reading, or delete one.
        readOwn: () => ipcRenderer.invoke("keryx:bible:own", { op: "read" }),
        installOwn: (args) => ipcRenderer.invoke("keryx:bible:own", { op: "install", ...args }),
        removeOwn: (sigla) => ipcRenderer.invoke("keryx:bible:own", { op: "remove", sigla }),
    },
    // What every output shows right now; pages use keryx.live, not this.
    live: {
        get: () => ipcRenderer.invoke("keryx:live:get"),
        call: (op, args) => ipcRenderer.invoke("keryx:live:call", { op, args }),
        onChange(listener) {
            liveListeners.add(listener);
            return () => liveListeners.delete(listener);
        },
    },
    network: {
        call: (op, args) => ipcRenderer.invoke("keryx:network", { op, args }),
    },
    remote: {
        // main knows whether anyone here runs them (electron/remoteRelay.cjs).
        onCommand(listener) {
            remoteListeners.add(listener);
            ipcRenderer.send("keryx:remote:listening", true);
            return () => {
                remoteListeners.delete(listener);
                if (!remoteListeners.size) ipcRenderer.send("keryx:remote:listening", false);
            };
        },
        reply: (id, answer) => ipcRenderer.send("keryx:remote:result", { id, ...answer }),
    },
    // Destacar em janela: messages between the console and its detached
    // pages, relayed by main (checked on arrival, src/lib/janelaRelay.js).
    janela: {
        send: (msg) => ipcRenderer.send("keryx:janela", msg),
        onMessage(listener) {
            janelaListeners.add(listener);
            return () => janelaListeners.delete(listener);
        },
    },
    // Lyrics from the web (LRCLIB + letras.mus.br search), main process.
    lyrics: {
        call: (op, args) => ipcRenderer.invoke("keryx:lyrics", { op, args }),
    },
    // Exportar vídeo com a letra (electron/lyricVideo.cjs): the console's
    // start/cancel/status and the hidden page's doc/frame/drawn.
    lyricVideo: {
        call: (op, args) => ipcRenderer.invoke("keryx:lyricVideo", { op, args }),
        onJob(listener) {
            videoListeners.add(listener);
            return () => videoListeners.delete(listener);
        },
    },
    // Achar os cortes da letra (electron/videoCuts.cjs): status, start,
    // poll and cancel a reading of where a lyric video's picture changes.
    videoCuts: {
        call: (op, args) => ipcRenderer.invoke("keryx:videoCuts", { op, args }),
    },
    // YouTube links: may it play here, Baixar para a Mídia (electron/youtube.cjs).
    youtube: {
        call: (op, args) => ipcRenderer.invoke("keryx:youtube", { op, args }),
        onJob(listener) {
            youtubeListeners.add(listener);
            return () => youtubeListeners.delete(listener);
        },
    },
    // Audio levels: outputs report where the sound plays, the console listens.
    meters: {
        report: (level) => ipcRenderer.send("keryx:meter", level),
        onLevel(listener) {
            meterListeners.add(listener);
            return () => meterListeners.delete(listener);
        },
        // The system output's level (0..1): the console sends, the outputs listen.
        sendLevel: (level) => ipcRenderer.send("keryx:audio-level", level),
        onSystemLevel(listener) {
            levelListeners.add(listener);
            return () => levelListeners.delete(listener);
        },
    },
    // This window's errors into the daily log (src/lib/rendererLog.js; main
    // limits and writes them, electron/rendererLog.cjs).
    log: (entry) => ipcRenderer.send("keryx:log", entry),
    // An output's page (or the sound engine's) threw while drawing, how many
    // times in a row; 0: it draws again (src/lib/screenGuard.js).
    screenFailed: (times) => ipcRenderer.send("keryx:screen-failed", times),
    system: {
        call: (op, args) => ipcRenderer.invoke("keryx:system", { op, args }),
        onUpdate(listener) {
            updateListeners.add(listener);
            return () => updateListeners.delete(listener);
        },
        onNotifications(listener) {
            notificationListeners.add(listener);
            return () => notificationListeners.delete(listener);
        },
        onZoom(listener) {
            zoomListeners.add(listener);
            return () => zoomListeners.delete(listener);
        },
    },
    // Saída de som: the device every sound of KERYX comes out of (the sound engine's).
    sound: {
        get: () => ipcRenderer.invoke("keryx:sound", { op: "get" }),
        set: (choice) => ipcRenderer.invoke("keryx:sound", { op: "set", choice }),
        test: () => ipcRenderer.invoke("keryx:sound", { op: "test" }),
        stopped: () => ipcRenderer.invoke("keryx:sound", { op: "stopped" }),
        restart: () => ipcRenderer.invoke("keryx:sound", { op: "restart" }),
        onStopped(listener) {
            soundStoppedListeners.add(listener);
            return () => soundStoppedListeners.delete(listener);
        },
        onChange(listener) {
            soundListeners.add(listener);
            return () => soundListeners.delete(listener);
        },
        onTest(listener) {
            soundTestListeners.add(listener);
            return () => soundTestListeners.delete(listener);
        },
    },
    media: {
        // Files picked from disk are copied by path in the main process, so a
        // large video never travels over IPC; anything else is sent as bytes,
        // up to the main process's limit: past it the file is not even read,
        // and the main process answers with the refusal
        // (electron/mediaImport.cjs).
        async importFile(file) {
            let sourcePath = "";
            try {
                sourcePath = webUtils.getPathForFile(file);
            } catch {
                sourcePath = "";
            }
            if (sourcePath) return ipcRenderer.invoke("keryx:media-import", { sourcePath, name: file.name });
            if (file.size > config.mediaImportMaxBytes) return ipcRenderer.invoke("keryx:media-import", { size: file.size, name: file.name });
            const bytes = new Uint8Array(await file.arrayBuffer());
            return ipcRenderer.invoke("keryx:media-import", { bytes, name: file.name });
        },
        info: (names) => ipcRenderer.invoke("keryx:media-info", { names }),
    },
    // Configurações › Sincronização (electron/syncControl.cjs), and the media
    // rows name that have not come down yet.
    // The GERAR on this computer (electron/gerarLink.cjs): its status comes
    // pushed on every change.
    gerar: {
        call: (op, args) => ipcRenderer.invoke("keryx:gerar", { op, args }),
        onStatus(listener) {
            gerarListeners.add(listener);
            return () => gerarListeners.delete(listener);
        },
        // The GERAR's cultos to choose from (gerarAgenda.cjs), as the op "agenda" returns them.
        onAgenda(listener) {
            gerarAgendaListeners.add(listener);
            return () => gerarAgendaListeners.delete(listener);
        },
        // The console writes what the GERAR sends: listener(items) -> [{ key, id }].
        onImport(listener) {
            gerarImporter = listener;
            return () => { if (gerarImporter === listener) gerarImporter = null; };
        },
    },
    sync: {
        call: (op, args) => ipcRenderer.invoke("keryx:sync", { op, args }),
        missing: () => ipcRenderer.invoke("keryx:sync:missing"),
        onMissing(listener) {
            syncMissingListeners.add(listener);
            return () => syncMissingListeners.delete(listener);
        },
    },
});
