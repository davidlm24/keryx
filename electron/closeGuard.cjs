// Closing the console closes the KERYX and blanks every screen. With
// "Perguntar antes de fechar" on (Configurações › Console) the X always asks
// first, and says so when something is on air. Never in the way of a quit already decided: the updater
// (which let every page answer before it, letGo), an import or a restore
// (app.exit or app.quit, which say so through before-quit), nor of the smoke
// run unless it is testing this.

// This computer's console preferences (settings.json "machine").
const MACHINE_KEY = "machine";
const machinePrefs = (raw) => ({ confirmClose: raw?.confirmClose !== false });

// -> true when the X should ask before closing.
function shouldConfirmClose({ enabled, quitting }) {
    return Boolean(enabled && !quitting);
}

// The question; replaceable so the smoke can answer it.
// -> resolves true to close.
let ask = null;
const setAsk = (fn) => { ask = fn; };
const askClose = (dialog, win, onAir = false) => (ask ? ask() : dialog.showMessageBox(win, {
    type: "question",
    buttons: ["Fechar o KERYX", onAir ? "Continuar projetando" : "Cancelar"],
    defaultId: 1,
    cancelId: 1,
    noLink: true,
    title: "KERYX",
    message: onAir ? "Há algo no ar." : "Fechar o KERYX?",
    detail: onAir
        ? "Fechar o KERYX tira tudo das telas, inclusive das telas na rede."
        : "As telas de projeção e as telas na rede também serão fechadas.",
}).then(({ response }) => response === 0));

// A page with unsaved changes (the Editor) holds its window with its
// beforeunload; Electron then keeps the window without a word (and a quit
// with it). main.cjs asks this instead, synchronously, from the window's
// "will-prevent-unload". Replaceable so the smoke can answer it.
// -> true to let the window go (the changes are lost).
let askLeaveFn = null;
const setAskLeave = (fn) => { askLeaveFn = fn; };
const askLeave = (dialog, win) => (askLeaveFn ? askLeaveFn() : dialog.showMessageBoxSync(win, {
    type: "question",
    buttons: ["Descartar as mudanças", "Continuar editando"],
    defaultId: 1,
    cancelId: 1,
    noLink: true,
    title: "KERYX",
    message: "Há mudanças não salvas.",
    detail: "Se continuar, o que não foi salvo nesta janela se perde.",
}) === 0);

// What a window emits when the operator chose "Continuar editando".
const KEPT_OPEN = "keryx:kept-open";

// One window's page unloads. -> true once it closed, false when it stayed (it
// emitted KEPT_OPEN). One that does neither within `wait` ms (a page that
// hung) is destroyed; while its question is on screen the main process waits
// for it, so that clock never runs out under it.
function closeOne(w, wait) {
    return new Promise((resolve) => {
        const done = (ok) => { clearTimeout(timer); w.removeListener("closed", onClosed); w.removeListener(KEPT_OPEN, onKept); resolve(ok); };
        const onClosed = () => done(true);
        const onKept = () => done(false);
        const timer = setTimeout(() => { if (!w.isDestroyed()) w.destroy(); }, wait);
        w.once("closed", onClosed);
        w.once(KEPT_OPEN, onKept);
        w.close();
    });
}

// Closing KERYX: these windows (the detached pages) close first, so one with
// unsaved changes asks while the console is still up. -> resolves true once
// all of them closed, false as soon as one stayed; the quit then does not
// happen. One at a time, each with its own clock: the first one's question
// holds the main process, and the clocks of the others ran out behind it.
async function closeAll(windows, { wait = 3000 } = {}) {
    for (const w of windows || []) if (!w.isDestroyed() && !(await closeOne(w, wait))) return false;
    return true;
}

// Whether a page inside the console's own window has changes not saved
// (src/lib/console/unsaved.js). One that does not answer has nothing to save.
// busy: a detached page the operator is using counts too (window.keryxBusy,
// Janela.jsx): typing, a question, a copy into the Mídia (DEZ-403).
const UNSAVED = "window.keryxUnsaved && window.keryxUnsaved()";
const BUSY = "window.keryxBusy && window.keryxBusy()";
async function hasUnsaved(win, wait, busy = false) {
    if (!win || win.isDestroyed()) return false;
    let timer = null;
    const late = new Promise((resolve) => { timer = setTimeout(resolve, wait, false); });
    try {
        return Boolean(await Promise.race([win.webContents.executeJavaScript(`Boolean((${UNSAVED})${busy ? ` || (${BUSY})` : ""})`), late]));
    } catch {
        return false;
    } finally {
        clearTimeout(timer);
    }
}

// Before KERYX closes (the console's X) or restarts (Instalar e reiniciar):
// the console's own pages answer for their changes, then the other windows
// close. closing(): they are closing for the quit; keptOpen(): KERYX stays
// after all. quiet: nobody clicked (the update's countdown), so with anything
// unsaved or in use, in a detached page too, KERYX stays and no question comes
// up by itself. -> true when it may go.
async function letGo({ dialog, win, others, closing = () => {}, keptOpen = () => {}, wait = 1500, quiet = false }) {
    let ok = false;
    try {
        if (quiet) for (const w of others()) if (await hasUnsaved(w, wait, true)) return false;
        ok = !(await hasUnsaved(win, wait)) || (!quiet && askLeave(dialog, win));
        if (ok) {
            closing();
            ok = await closeAll(others());
        }
    } finally {
        if (!ok) keptOpen();
    }
    return ok;
}

module.exports = { MACHINE_KEY, machinePrefs, shouldConfirmClose, setAsk, askClose, setAskLeave, askLeave, KEPT_OPEN, closeAll, letGo };
