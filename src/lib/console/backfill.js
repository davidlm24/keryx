// What the console prepares behind the operator for the Mídia's files: stills
// and lengths (usePosterBackfill), codecs (useCodecBackfill) and PDF pages
// (usePagesBackfill). When it may run, which file is next, and what to do with
// one that took the console down with it. Pure (backfill.test.mjs).
import { isOnAir } from "../../../shared/live-state.mjs";

// That work decodes, draws and writes rows in the very window that runs the
// service, so it waits while something is on the screens or sounds (PERF-008).
// A cover with nothing playing under it is free: KERYX opens on the Tela preta.
const playing = (item) => (["video", "youtube"].includes(item?.kind) && !item.playback?.paused ? item : null);
export function airBusy(live) {
    if (!isOnAir(live)) return false;
    if (live.screen !== "black" && live.screen !== "logo") return true;
    return isOnAir({ ...live, content: null, tool: null, communication: null, media: playing(live.media), video: playing(live.video) });
}

// The next file to prepare, or null: the ones needed now (`urgent`) come first
// and go even while the air is busy (`hold`), and one that already took the
// console down (`strikes`) waits for all the others.
export function nextFile(rows, { hold = false, urgent = () => false, strikes = () => 0 } = {}) {
    const rank = (row) => strikes(row) * 2 + (urgent(row) ? 0 : 1);
    return rows.filter((row) => !hold || urgent(row)).reduce((best, row) => (best && rank(best) <= rank(row) ? best : row), null);
}

// Files that brought the window down while they were prepared (DEZ-359). A
// caught error never gets here; a page that dies forgets everything and, once
// reloaded, took the same file again, and again, until the console stayed
// blank. So each start is counted in `storage` before the work and taken back
// when it ends, or when the window closes by itself (`leave`, on pagehide,
// which a page that dies never fires). What is left is a death: once may be a
// power cut and the file is tried again, twice is the file's doing.
export const GIVES_UP = 2;
const KEEP = 50;
export function createStrikes(storage, name) {
    let working = null;
    const read = () => {
        try { const v = JSON.parse(storage.getItem(name) || "{}"); return v && typeof v === "object" && !Array.isArray(v) ? v : {}; } catch { return {}; }
    };
    const write = (all) => {
        try { storage.setItem(name, JSON.stringify(Object.fromEntries(Object.entries(all).filter(([, n]) => n > 0).slice(-KEEP)))); } catch { /* no storage: as before, this window only */ }
    };
    const of = (key) => Number(read()[key]) || 0;
    return {
        of,
        gaveUp: (key) => of(key) >= GIVES_UP,
        begin(key) { working = key; const { [key]: n = 0, ...rest } = read(); write({ ...rest, [key]: n + 1 }); },
        done(key) { working = null; write({ ...read(), [key]: 0 }); },
        leave() { if (working) write({ ...read(), [working]: of(working) - 1 }); working = null; },
        // Tentar de novo: every file this row had.
        forget(id) { write(Object.fromEntries(Object.entries(read()).filter(([key]) => !key.startsWith(`${id}|`)))); },
    };
}

// This window's, over localStorage.
export function strikesIn(name) {
    if (typeof window === "undefined") return createStrikes(null, name);
    const strikes = createStrikes(window.localStorage, name);
    window.addEventListener("pagehide", strikes.leave);
    return strikes;
}

// A unit of that work after `pause` ms, when the window has a free moment.
// -> cancel
export function startLater(start, pause, timeout = 2000) {
    let idle = null;
    const id = setTimeout(() => {
        if (typeof requestIdleCallback === "function") idle = requestIdleCallback(start, { timeout });
        else start();
    }, pause);
    return () => { clearTimeout(id); if (idle !== null) cancelIdleCallback(idle); };
}
