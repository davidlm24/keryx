// An unattended page whose drawing threw (ErrorBoundary.jsx): an output
// window, a TV and the sound engine have nobody to press "Recarregar". The
// boundary draws it again when what is on air changes, and this loads it
// again by itself, after 1 s, then 2, 4, 8 and every 10 s, once the computer
// answers (KERYX closed for a moment: a TV would stay on the browser's own
// error page, with no script to leave it). `report` says how
// many times in a row it failed, and 0 once it has been drawing for DRAWN_MS
// (a page that throws loads fine first). The count is the window's: it
// outlives the reload and rides the event stream of a screen on the network
// (network.js). Every output loads this: it stays tiny.
import OUTPUT_NAMES from "../../shared/outputNames.json" with { type: "json" };

export const DRAWN_MS = 5000;
const KEY = "keryx.failed";

export const unattended = (path) => path.replace(/\/$/, "") in OUTPUT_NAMES || path === "/Som";

export function failedTimes() {
    try { return Number(sessionStorage.getItem(KEY)) || 0; } catch { return 0; }
}

export function createScreenGuard({ report, reload }) {
    let again = null;
    let drawn = null;
    const say = (n) => {
        try { sessionStorage.setItem(KEY, n); } catch { /* a private tab: always the first time */ }
        report(n);
    };
    const load = () => fetch("/").then(() => again && reload(), () => { if (again) again = setTimeout(load, DRAWN_MS); });
    const stop = () => {
        clearTimeout(again);
        clearTimeout(drawn);
        again = null;
    };
    return {
        stop,
        failed() {
            clearTimeout(drawn);
            const n = failedTimes() + 1;
            say(n);
            again ??= setTimeout(load, Math.min(500 * 2 ** n, 10000));
        },
        // It drew: well again if that lasts.
        ok() {
            stop();
            drawn = setTimeout(() => { if (failedTimes()) say(0); }, DRAWN_MS);
        },
    };
}
