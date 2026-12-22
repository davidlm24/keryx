// The way out when the whole console fails while drawing (ConsoleError.jsx;
// DEZ-262, owner 2026-12-22, audit of December, mark 2 = A). What is on air
// is held by the main process, so Encerrar and Tela preta there go straight
// to it: with the item off the screens, the console that opens again does not
// draw it again. Pure but for noteOpened (node --test checks it).
import { liveAction } from "./liveKeys.js";
import { withTransitions } from "./transitions.js";

// Esc is Encerrar and B is Tela preta, by the church's choices (User.esc_key,
// letter_keys): with "pergunta antes" Esc does nothing here, as on an output
// window, which cannot ask either (screenKeys.js). A held key acts once.
export function errorKey(e, prefs) {
    if (e.repeat) return null;
    const action = liveAction(e, prefs?.letter_keys);
    if (action === "end") return !prefs?.esc_key || prefs.esc_key === "end" ? "end" : null;
    return action === "black" ? "black" : null;
}

// Tela preta, and the way back from it.
export const blackArgs = (live, prefs) => withTransitions("screen.set", { mode: live?.screen === "black" ? "show" : "black" }, prefs);

// Everything off the screens first, then the console again; refused by main,
// the console opens again all the same.
export async function leaveAir({ call, reload }, prefs) {
    try { await call("clear", withTransitions("clear", {}, prefs)); } catch (error) { console.error("[keryx] a projeção não encerrou:", error); }
    reload();
}

// What this window keeps in hands for a console that opens again (useConsole:
// the Prévia and the item Esc took off). One of them may be what makes it
// fail, so at the second fall in a row, each within a minute of opening, the
// next one opens without them. The count is of this window (sessionStorage),
// its first opening is no fall, and staying up starts it over; a page error
// and a renderer that died (main.cjs loads it again) count alike.
export const HAND = ["keryx.console.prev", "keryx.console.last"];
export const STAYS_MS = 60_000;
const FALLS = "keryx.console.falls";
let noted = false; // once per page, whatever React asks
export function noteOpened() {
    if (noted) return;
    noted = true;
    try {
        const before = sessionStorage.getItem(FALLS);
        const falls = before === null ? 0 : (Number(before) || 0) + 1;
        sessionStorage.setItem(FALLS, String(falls));
        if (falls >= 2) for (const key of HAND) sessionStorage.removeItem(key);
    } catch { /* nothing kept, nothing to let go */ }
}
export const noteStayed = () => { try { sessionStorage.setItem(FALLS, "0"); } catch { /* as noteOpened */ } };
