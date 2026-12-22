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
// smoke closing every window), at most `maxRestarts` times in `windowMs`, so
// a page that cannot load never loops: past that the bell says the sound
// stopped (onSilent) and it tries again after `windowMs`, until it loads and
// stays up (onBack). A page that throws while drawing loads again by itself
// (src/lib/screenGuard.js) and says so (pageFailed): the bell hears of the
// third time in a row, and a page still throwing is not "up" for having
// loaded. stop() ends it for good (the app quitting).
const ROUTE = "/Som";
// Loaded and alive this long: the sound is back.
const STEADY_MS = 5000;

// The bell's note while the sound is off.
const SILENT_NOTE = {
    kind: "warn", key: "sound-stopped",
    title: "O som do KERYX parou",
    body: "O KERYX tenta de novo a cada minuto. Se o som não voltar, feche e abra o KERYX.",
};

function createSoundEngine({ BrowserWindow, url, webPreferences, log = console, maxRestarts = 5, windowMs = 60_000, retryMs = 1000, now = Date.now, schedule = setTimeout, onSilent = () => {}, onBack = () => {} }) {
    let win = null;
    let stopped = false;
    let timer = null;
    let silent = false; // the bell says so
    let throwing = false; // this window's page threw and has not drawn since
    const restarts = [];
    const gone = () => { if (!silent) { silent = true; onSilent(); } };
    const back = () => { silent = false; onBack(); };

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
        throwing = false;
        w.webContents.on("render-process-gone", (_e, details) => {
            log.warn(`[keryx-som] a página do som parou (${details && details.reason}); abrindo de novo.`);
            if (!w.isDestroyed()) w.destroy();
        });
        w.on("closed", () => {
            if (win === w) win = null;
            again();
        });
        w.webContents.on("did-finish-load", () => schedule(() => {
            if (!stopped && win === w && !w.isDestroyed() && !throwing) back();
        }, STEADY_MS));
        w.loadURL(url).catch((err) => {
            // Replaced by another load of the same page (a reload): not a failure.
            if (err.code === "ERR_ABORTED" || w.isDestroyed()) return;
            log.error(`[keryx-som] não foi possível abrir ${url}: ${err.message}`);
            w.destroy();
        });
        return w;
    }

    function again() {
        if (stopped || timer) return;
        const t = now();
        while (restarts.length && t - restarts[0] > windowMs) restarts.shift();
        if (restarts.length >= maxRestarts) {
            if (!silent) log.error(`[keryx-som] o som parou ${restarts.length} vezes em ${Math.round(windowMs / 1000)} s; tentando de novo a cada ${Math.round(windowMs / 1000)} s.`);
            gone();
            timer = schedule(open, windowMs);
            return;
        }
        restarts.push(t);
        timer = schedule(open, retryMs);
    }

    // The page threw, how many times in a row; 0: it has been drawing again.
    function pageFailed(times) {
        throwing = times > 0;
        if (times >= 3) gone();
        else if (!throwing) back();
    }

    function stop() {
        stopped = true;
        if (timer) clearTimeout(timer);
        timer = null;
        const w = win;
        win = null;
        if (w && !w.isDestroyed()) w.destroy();
    }

    return { start: open, stop, pageFailed, window: () => (win && !win.isDestroyed() ? win : null), isEngine: (w) => Boolean(w) && w === win };
}

module.exports = { createSoundEngine, ROUTE, SILENT_NOTE };
