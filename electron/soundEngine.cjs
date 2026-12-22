// The sound engine (owner 2026-11-08, after the service of 07/11: a video's
// sound came out once per open output window, two or three times over).
// As in ProPresenter, KERYX plays every sound of this computer in ONE place:
// a hidden window on /Som (src/pages/SoundEngine.jsx, what it plays is
// src/lib/soundPlan.js) that reads the live state like any output and shows
// nothing; every output window is muted (outputs-manager.cjs track()).
//
// Never shown, never focusable, no taskbar button, never in the Saídas list
// (its url is no output's, outputKeyForUrl). Made once the console is up and
// made again if its page dies, does not load or the window goes (a crash, the
// smoke closing every window), at most `maxRestarts` times in `windowMs`, so a page that
// cannot load never loops; stop() ends it for good (the app quitting). A page
// that throws loads again by itself (src/lib/screenGuard.js) and says so
// (pageFailed). Nobody sees this window: the bell says when the sound stopped.
const ROUTE = "/Som";
const NOTE = "sound-stopped";

function createSoundEngine({ BrowserWindow, url, webPreferences, log = console, notify = () => {}, dismiss = () => {}, maxRestarts = 5, windowMs = 60_000, retryMs = 1000, now = Date.now, schedule = setTimeout }) {
    let win = null;
    let stopped = false;
    let timer = null;
    const restarts = [];
    const silent = () => notify({ key: NOTE, kind: "warn", title: "O som do KERYX parou", body: "Vídeos e músicas tocam sem som. Feche o KERYX e abra de novo assim que puder." });

    function open() {
        timer = null;
        if (stopped || (win && !win.isDestroyed())) return win;
        const w = new BrowserWindow({
            show: false,
            width: 640,
            height: 360,
            frame: false,
            skipTaskbar: true,
            focusable: false,
            backgroundColor: "#000000",
            title: "KERYX · som",
            webPreferences,
        });
        win = w;
        w.webContents.on("render-process-gone", (_e, details) => {
            log.warn(`[keryx-som] a página do som parou (${details && details.reason}); abrindo de novo.`);
            if (!w.isDestroyed()) w.destroy();
        });
        w.on("closed", () => {
            if (win === w) win = null;
            again();
        });
        w.loadURL(url).catch((err) => {
            if (err.code === "ERR_ABORTED") return; // the page loading itself again
            log.error(`[keryx-som] não foi possível abrir ${url}: ${err.message}`);
            if (!w.isDestroyed()) w.destroy();
        });
        return w;
    }

    function again() {
        if (stopped || timer) return;
        const t = now();
        while (restarts.length && t - restarts[0] > windowMs) restarts.shift();
        if (restarts.length >= maxRestarts) {
            log.error(`[keryx-som] o som parou ${restarts.length} vezes em ${Math.round(windowMs / 1000)} s; não abre de novo até reiniciar o KERYX.`);
            silent();
            return;
        }
        restarts.push(t);
        timer = schedule(open, retryMs);
    }

    // The page threw, how many times in a row; 0: it plays again.
    function pageFailed(times) {
        if (times === 3) silent();
        else if (!times) dismiss(NOTE);
    }

    function start() {
        dismiss(NOTE); // the last run's
        return open();
    }

    function stop() {
        stopped = true;
        if (timer) clearTimeout(timer);
        timer = null;
        const w = win;
        win = null;
        if (w && !w.isDestroyed()) w.destroy();
    }

    return { start, stop, pageFailed, window: () => (win && !win.isDestroyed() ? win : null), isEngine: (w) => Boolean(w) && w === win };
}

module.exports = { createSoundEngine, ROUTE };
