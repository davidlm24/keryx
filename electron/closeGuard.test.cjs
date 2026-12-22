const test = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const { machinePrefs, shouldConfirmClose, setAsk, askClose, setAskLeave, askLeave, KEPT_OPEN, closeAll, letGo } = require("./closeGuard.cjs");

test("closing asks with the option on, unless a quit is already decided", () => {
    assert.equal(shouldConfirmClose({ enabled: true, quitting: false }), true);
    assert.equal(shouldConfirmClose({ enabled: false, quitting: false }), false, "turned off");
    assert.equal(shouldConfirmClose({ enabled: true, quitting: true }), false, "updater, import or restore");
});

test("the option is on unless turned off", () => {
    assert.deepEqual(machinePrefs(undefined), { confirmClose: true });
    assert.deepEqual(machinePrefs({ confirmClose: false }), { confirmClose: false });
});

test("the question can be answered by a test", async () => {
    setAsk(async () => false);
    assert.equal(await askClose(null, null), false);
    setAsk(async () => true);
    assert.equal(await askClose(null, null), true);
    setAsk(null);
});

// Windows order (audit C-74): the action, then the safe answer on the
// right, which is the default and what Esc answers (C-10).
test("closing KERYX: Fechar o KERYX first, the safe answer the default", async () => {
    let shown = null;
    const dialog = (response) => ({ showMessageBox: async (_win, opts) => { shown = opts; return { response }; } });
    assert.equal(await askClose(dialog(1), null), false, "the default keeps KERYX open");
    assert.deepEqual(shown.buttons, ["Fechar o KERYX", "Cancelar"]);
    assert.equal(shown.defaultId, 1);
    assert.equal(shown.cancelId, 1, "Esc keeps it too");
    assert.equal(await askClose(dialog(0), null, true), true);
    assert.deepEqual(shown.buttons, ["Fechar o KERYX", "Continuar projetando"]);
});

test("unsaved changes: the question, or its stand-in, says whether the window may go", () => {
    let shown = null;
    const dialog = { showMessageBoxSync: (_win, opts) => { shown = opts; return opts.defaultId; } };
    assert.equal(askLeave(dialog, null), false, "the default keeps the window");
    assert.deepEqual(shown.buttons, ["Descartar as mudanças", "Continuar editando"]);
    assert.equal(shown.cancelId, 1, "Esc keeps it too");
    assert.equal(askLeave({ showMessageBoxSync: () => 0 }, null), true);
    setAskLeave(() => true);
    assert.equal(askLeave(null, null), true);
    setAskLeave(null);
});

// A window as closeAll sees it: close() runs its page's unload, which either
// closes it, or (unsaved changes, "Continuar editando") keeps it.
function fakeWindow(onClose) {
    const w = new EventEmitter();
    let destroyed = false;
    w.isDestroyed = () => destroyed;
    w.destroy = () => { if (!destroyed) { destroyed = true; w.emit("closed"); } };
    w.close = () => onClose(w);
    return w;
}
const closes = (w) => setTimeout(() => w.destroy(), 5);
const keeps = (w) => setTimeout(() => w.emit(KEPT_OPEN), 5);
const hangs = () => {};

test("closing KERYX: the other windows close first, and one kept open stops the quit", async () => {
    assert.equal(await closeAll([]), true, "nothing else open");
    const a = fakeWindow(closes);
    const b = fakeWindow(closes);
    assert.equal(await closeAll([a, b]), true);
    assert.equal(a.isDestroyed() && b.isDestroyed(), true);
    const clean = fakeWindow(closes);
    const dirty = fakeWindow(keeps);
    assert.equal(await closeAll([clean, dirty]), false, "Continuar editando");
    assert.equal(dirty.isDestroyed(), false, "the kept window stays");
    assert.equal(dirty.listenerCount("closed") + dirty.listenerCount(KEPT_OPEN), 0, "and closing it later does not quit");
    const stuck = fakeWindow(hangs);
    assert.equal(await closeAll([stuck], { wait: 20 }), true, "a page that never answers is closed anyway");
    assert.equal(stuck.isDestroyed(), true);
});

// DEZ-033: each window's "Há mudanças não salvas" stops the main process
// while it is on screen; the other windows' 3 s ran out meanwhile and they
// were destroyed with their question never asked.
test("closing KERYX: one window at a time, so a long answer to the first never costs the second its own question", async () => {
    const blocks = (ms) => (w) => { const until = Date.now() + ms; while (Date.now() < until); w.destroy(); };
    const slow = fakeWindow((w) => setTimeout(() => blocks(60)(w), 1));
    const dirty = fakeWindow((w) => setTimeout(() => w.emit(KEPT_OPEN), 5));
    let asked = 0;
    const third = fakeWindow(() => { asked += 1; });
    assert.equal(await closeAll([slow, dirty, third], { wait: 25 }), false);
    assert.equal(slow.isDestroyed(), true);
    assert.equal(dirty.isDestroyed(), false, "it answered Continuar editando");
    assert.equal(asked, 0, "and what comes after it is not touched");
    assert.equal(third.isDestroyed(), false);
});

test("closing KERYX: a page that hung goes after its own wait, and the next one still answers", async () => {
    const stuck = fakeWindow(hangs);
    const gone = fakeWindow(closes);
    gone.destroy();
    const fine = fakeWindow(closes);
    assert.equal(await closeAll([gone, stuck, fine], { wait: 20 }), true);
    assert.equal(stuck.isDestroyed() && fine.isDestroyed(), true);
});

// DEZ-024: what may restart or close KERYX (the X, Instalar e reiniciar).
test("everything with unsaved changes answers before KERYX closes: the console's own pages, then the other windows", async () => {
    const page = (unsaved) => ({ isDestroyed: () => false, webContents: { executeJavaScript: async () => unsaved } });
    const steps = [];
    const run = (win, others, leave) => {
        steps.length = 0;
        const dialog = { showMessageBoxSync: () => { steps.push("ask"); return leave ? 0 : 1; } };
        return letGo({ dialog, win, others: () => others, closing: () => steps.push("closing"), keptOpen: () => steps.push("kept") });
    };
    assert.equal(await run(page(false), [], false), true);
    assert.deepEqual(steps, ["closing"], "nothing to ask");
    const other = fakeWindow(closes);
    assert.equal(await run(page(true), [other], false), false, "Continuar editando");
    assert.deepEqual(steps, ["ask", "kept"]);
    assert.equal(other.isDestroyed(), false, "no window closed");
    assert.equal(await run(page(true), [other], true), true, "Descartar as mudanças");
    assert.equal(other.isDestroyed(), true);
    assert.equal(await run(page(false), [fakeWindow(keeps)], true), false);
    assert.deepEqual(steps, ["closing", "kept"], "a detached page stayed: KERYX stays");
});

test("the update's countdown asks nothing: with a page unsaved anywhere, a detached one too, KERYX stays and no window closes", async () => {
    const page = (unsaved) => Object.assign(fakeWindow(closes), { webContents: { executeJavaScript: async () => unsaved } });
    let asked = 0;
    const dialog = { showMessageBoxSync: () => { asked += 1; return 0; } };
    const run = (win, others) => letGo({ dialog, win, others: () => others, quiet: true });
    const clean = page(false);
    assert.equal(await run(page(false), [clean, page(true)]), false);
    assert.equal(clean.isDestroyed(), false, "the clean one stays too");
    assert.equal(await run(page(true), [clean]), false);
    assert.equal(asked, 0);
    assert.equal(await run(page(false), [clean]), true, "nothing unsaved: it goes");
    assert.equal(clean.isDestroyed(), true);
});

// DEZ-403: the console's popup sees only its own window.
test("the update's countdown waits for a detached page the operator is using; a click does not", async () => {
    const page = (win) => Object.assign(fakeWindow(closes), { webContents: { executeJavaScript: async (code) => new Function("window", `return ${code}`)(win) } });
    const consoleWin = page({ keryxUnsaved: () => false });
    const run = (others, quiet) => letGo({ dialog: { showMessageBoxSync: () => 0 }, win: consoleWin, others: () => others, quiet });
    const midia = page({ keryxUnsaved: () => false, keryxBusy: () => true });
    assert.equal(await run([midia], true), false, "files being copied there");
    assert.equal(midia.isDestroyed(), false);
    assert.equal(await run([page({ keryxUnsaved: () => true, keryxBusy: () => false })], true), false);
    assert.equal(await run([page({ keryxUnsaved: () => false, keryxBusy: () => false }), page({})], true), true);
    assert.equal(await run([midia], false), true, "Instalar e reiniciar, clicked");
});

test("a console that does not answer whether it has changes never holds the way out", async () => {
    const win = { isDestroyed: () => false, webContents: { executeJavaScript: () => new Promise(() => {}) } };
    assert.equal(await letGo({ dialog: null, win, others: () => [], wait: 10 }), true);
    const broken = { isDestroyed: () => false, webContents: { executeJavaScript: async () => { throw new Error("frame gone"); } } };
    assert.equal(await letGo({ dialog: null, win: broken, others: () => [] }), true);
    assert.equal(await letGo({ dialog: null, win: null, others: () => [] }), true);
});
