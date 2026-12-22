const test = require("node:test");
const assert = require("node:assert/strict");
const { createOutputManager, createReloadLimiter } = require("./outputs-manager.cjs");
const { OUTPUTS } = require("./outputs.cjs");

const ORIGIN = "http://127.0.0.1:7700";
const display = (id, x, primary) => ({ id, label: `Tela ${id}`, bounds: { x, y: 0, width: 1920, height: 1080 }, workArea: { x, y: 0, width: 1920, height: 1040 }, scaleFactor: 1, primary });

// Stand-ins for Electron: a screen with the given monitors, windows that
// record what was done to them.
// options: what a BrowserWindow is made with (show, x, y, width, height).
// desk: whose keyboard it is ({ focused }), shared by the windows of a test;
// going full screen takes it, as on Windows.
function fakeWindow(options = {}, desk = { focused: null }) {
    const handlers = {};
    const pageHandlers = {};
    const calls = [];
    const listen = (map, event, fn, once = false) => (map[event] ||= []).push({ fn, once });
    const fire = (map, event) => {
        const all = map[event] || [];
        map[event] = all.filter((h) => !h.once);
        all.forEach((h) => h.fn());
    };
    const emit = (event) => fire(handlers, event);
    const { x = 0, y = 0, width = 1280, height = 720 } = options;
    const win = {
        calls,
        destroyed: false,
        fullScreen: false,
        visible: options.show !== false,
        bounds: { x, y, width, height },
        on: (event, fn) => { listen(handlers, event, fn); return win; },
        once: (event, fn) => { listen(handlers, event, fn, true); return win; },
        isDestroyed: () => win.destroyed,
        isFullScreen: () => win.fullScreen,
        isVisible: () => win.visible,
        isFocused: () => desk.focused === win,
        focus: () => { desk.focused = win; },
        // As Electron on Windows: a hidden window that leaves full screen is shown again.
        setFullScreen: (v) => {
            calls.push(["setFullScreen", v]);
            if (!v && win.fullScreen && !win.visible) win.visible = true;
            win.fullScreen = v;
            if (v) { desk.focused = win; emit("enter-full-screen"); }
        },
        isMinimized: () => Boolean(win.minimized),
        restore: () => { win.minimized = false; },
        setParentWindow: (parent) => { win.parent = parent; },
        setSkipTaskbar: (v) => calls.push(["setSkipTaskbar", v]),
        onTop: false,
        setAlwaysOnTop: (v, level) => { calls.push(["setAlwaysOnTop", v, level]); win.onTop = v; },
        isAlwaysOnTop: () => win.onTop,
        setBounds: (b) => { calls.push(["setBounds", b]); win.bounds = b; },
        getBounds: () => win.bounds,
        getContentBounds: () => ({ ...win.bounds, width: win.bounds.width - (options.frame === false ? 0 : 16), height: win.bounds.height - (options.frame === false ? 0 : 39) }),
        setAspectRatio: (ratio) => { win.aspectRatio = ratio; },
        setMaximizable: (on) => { win.maximizable = on; },
        hide: () => { calls.push(["hide"]); win.visible = false; },
        showInactive: () => { calls.push(["showInactive"]); win.visible = true; },
        moveTop: () => calls.push(["moveTop"]),
        close: () => { if (win.destroyed) return; emit("close"); win.destroyed = true; emit("closed"); },
        destroy: () => { if (win.destroyed) return; win.destroyed = true; emit("closed"); },
        setTitle: (title) => { win.title = title; },
        pageLoads: () => fire(pageHandlers, "did-finish-load"),
        webContents: {
            on: (event, fn) => listen(pageHandlers, event, fn),
            once: (event, fn) => listen(pageHandlers, event, fn, true),
            insertCSS: () => { calls.push(["insertCSS"]); return Promise.resolve("css"); },
            setAudioMuted: (on) => { win.muted = on; },
            removeInsertedCSS: (key) => { calls.push(["removeInsertedCSS", key]); return Promise.resolve(); },
        },
    };
    return win;
}

// A blocker that counts what was asked of it, as Electron's powerSaveBlocker.
function fakeBlocker() {
    const started = new Map();
    let next = 1;
    const b = {
        starts: [],
        stops: [],
        start: (type) => { const id = next++; started.set(id, type); b.starts.push(type); return id; },
        stop: (id) => { started.delete(id); b.stops.push(id); },
        isStarted: (id) => started.has(id),
        active: () => [...started.values()],
    };
    return b;
}

// monitors may change while the manager runs: plug and unplug them, then
// say so as Electron's screen does (screen.emit). desk: a window made takes
// the keyboard (fakeWindow); refuses: the outputs whose window cannot be made.
function manager({ monitors, settings = {}, consoleBounds = undefined, operatorWindow, onChange, desk = null, refuses = [], log = undefined }) {
    const opened = [];
    const store = { ...settings };
    const handlers = {};
    const screen = {
        monitors,
        getPrimaryDisplay: () => screen.monitors.find((d) => d.primary),
        getAllDisplays: () => screen.monitors,
        getDisplayMatching: (r) => screen.monitors.find((d) => r.x >= d.bounds.x && r.x < d.bounds.x + d.bounds.width) || screen.monitors[0],
        on: (event, fn) => { (handlers[event] ||= []).push(fn); },
        emit: (event) => (handlers[event] || []).forEach((fn) => fn()),
    };
    const blocker = fakeBlocker();
    const outputs = createOutputManager({
        screen,
        settings: { get: (k, d) => store[k] ?? d, set: (k, v) => { store[k] = v; } },
        getOrigin: () => ORIGIN,
        openWindow: (url, options) => {
            if (refuses.some((key) => url.endsWith(key))) throw new Error("a janela não abriu");
            const win = fakeWindow(options, desk || undefined);
            if (desk && win.visible) win.focus();
            opened.push({ url, options, win });
            return win;
        },
        BrowserWindow: { getFocusedWindow: () => desk?.focused || null },
        powerSaveBlocker: blocker,
        operatorWindow,
        onChange,
        ...(log ? { log } : {}),
        ...(consoleBounds ? { consoleBounds } : {}),
    });
    return { outputs, opened, screen, blocker };
}

test("before the console window exists, its saved place says which monitor is the console's (2026-11-30)", () => {
    // The console saved on the second monitor: Automático takes the primary,
    // never the console's, though the outputs now open before the console.
    const m = manager({ monitors: [display(1, 0, true), display(2, 1920, false)], consoleBounds: () => ({ x: 2000, y: 40, width: 1280, height: 800 }) });
    m.outputs.open("/Projection");
    assert.equal(row(m.outputs, "/Projection").placement.displayId, 1);
    // No saved place: the primary is the console's, as before.
    const fresh = manager({ monitors: [display(1, 0, true), display(2, 1920, false)], consoleBounds: () => ({ width: 1280, height: 800 }) });
    fresh.outputs.open("/Projection");
    assert.equal(row(fresh.outputs, "/Projection").placement.displayId, 2);
});

const ref = (d) => ({ id: d.id, label: d.label, width: d.bounds.width, height: d.bounds.height });
const row = (outputs, key) => outputs.list().outputs.find((o) => o.key === key);
const tracked = (outputs, key) => outputs.trackedWindows().find((w) => w.key === key);

test("outputs stay out of the taskbar, full screen or in a window", () => {
    // Two monitors: the projector goes full screen on the second.
    const two = manager({ monitors: [display(1, 0, true), display(2, 1920, false)] });
    assert.equal(two.outputs.windowOptions("/Projection").skipTaskbar, true);
    assert.equal(two.outputs.windowOptions("/Projection").type, "toolbar", "tool window: not in Alt+Tab");
    assert.equal(two.outputs.windowOptions("/Projection").frame, false, "full screen: no frame");
    // One monitor: it opens in a window, still off the taskbar.
    const one = manager({ monitors: [display(1, 0, true)] });
    assert.deepEqual(one.outputs.windowOptions("/Projection"), { skipTaskbar: true, type: "toolbar" });
    assert.deepEqual(one.outputs.windowOptions("/StageView"), { skipTaskbar: true, type: "toolbar" });
});

test("a full-screen output stays on top on its own monitor, never over the console (0.2.18)", () => {
    // Two monitors, the console on the primary: the projector on the second stays on top.
    const two = manager({ monitors: [display(1, 0, true), display(2, 1920, false)] });
    assert.equal(two.outputs.windowOptions("/Projection").alwaysOnTop, true, "on creation");
    two.outputs.open("/Projection");
    const [{ win }] = two.opened;
    assert.ok(win.calls.some((c) => c[0] === "setAlwaysOnTop" && c[1] === true && c[2] === "screen-saver"));
    assert.equal(two.outputs.trackedWindows()[0].alwaysOnTop, true);
    // One monitor: a window, never on top (it would hide the console).
    const one = manager({ monitors: [display(1, 0, true)] });
    assert.equal(one.outputs.windowOptions("/Projection").alwaysOnTop, undefined);
    one.outputs.open("/Projection");
    assert.equal(one.opened[0].win.calls.some((c) => c[0] === "setAlwaysOnTop" && c[1] === true), false);
});

test("open passes skipTaskbar at creation; track sets it before full screen", () => {
    const { outputs, opened } = manager({ monitors: [display(1, 0, true), display(2, 1920, false)] });
    outputs.open("/Projection");
    assert.equal(opened.length, 1);
    assert.equal(opened[0].options.skipTaskbar, true, "on creation");
    assert.equal(opened[0].options.type, "toolbar", "on creation");
    const { calls } = opened[0].win;
    const skip = calls.findIndex((c) => c[0] === "setSkipTaskbar" && c[1] === true);
    const full = calls.findIndex((c) => c[0] === "setFullScreen" && c[1] === true);
    assert.ok(skip >= 0, "track sets it too");
    assert.ok(full > skip, "before going full screen");
    assert.deepEqual(outputs.trackedWindows().map((w) => [w.key, w.skipTaskbar]), [["/Projection", true]]);
});

test("a window made by a page's window.open is taken off the taskbar by track", () => {
    const { outputs } = manager({ monitors: [display(1, 0, true)] });
    const win = fakeWindow();
    assert.equal(outputs.track(win, `${ORIGIN}/LyricProjection`), "/LyricProjection");
    assert.ok(win.calls.some((c) => c[0] === "setSkipTaskbar" && c[1] === true));
    assert.equal(outputs.trackedWindows()[0].skipTaskbar, true);
    assert.equal(outputs.track(fakeWindow(), `${ORIGIN}/Console`), null, "the console is not an output");
});

test("removing an output closes its window, blocks open and skips the launch; re-adding restores it", () => {
    const { outputs, opened } = manager({ monitors: [display(1, 0, true), display(2, 1920, false)], settings: { outputs: { "/StageView": { target: "window", openAtLaunch: true } } } });
    outputs.open("/StageView");
    assert.equal(opened.length, 1);
    const after = outputs.setAssignment("/StageView", { removed: true });
    assert.equal(opened[0].win.destroyed, true, "the open window closes");
    const row = after.outputs.find((o) => o.key === "/StageView");
    assert.equal(row.removed, true);
    assert.equal(row.assignment.removed, true);
    assert.throws(() => outputs.open("/StageView"), /removida/i, "open refuses a removed output");
    assert.deepEqual(outputs.openAtLaunch(), [], "openAtLaunch skips it");
    // Re-add: the same screen and Abrir ao iniciar come back.
    const back = outputs.setAssignment("/StageView", { removed: false }).outputs.find((o) => o.key === "/StageView");
    assert.deepEqual(back.assignment, { target: "window", openAtLaunch: true, removed: false });
    assert.deepEqual(outputs.openAtLaunch(), ["/StageView"]);
});

test("after a crash the outputs that were open reopen, even without Abrir ao iniciar; removed ones never", () => {
    const { outputs, opened } = manager({ monitors: [display(1, 0, true)], settings: { outputs: { "/Projection": { target: "window", openAtLaunch: true }, "/LyricProjection": { target: "window", removed: true } } } });
    assert.deepEqual(outputs.openAtLaunch(["/StageView", "/LyricProjection", "/Nope"]), ["/Projection", "/StageView"]);
    assert.equal(opened.length, 2);
});

test("the main projection cannot be removed", () => {
    const { outputs } = manager({ monitors: [display(1, 0, true)] });
    assert.throws(() => outputs.setAssignment("/Projection", { removed: true }), /não pode ser removida/);
    assert.equal(outputs.list().outputs.find((o) => o.key === "/Projection").removed, false);
});

test("reassigning keeps it off the taskbar; opening again brings it forward", () => {
    const { outputs, opened } = manager({ monitors: [display(1, 0, true), display(2, 1920, false)] });
    outputs.open("/Projection");
    const { win } = opened[0];
    win.calls.length = 0;
    outputs.setAssignment("/Projection", { target: "window" });
    assert.ok(win.calls.some((c) => c[0] === "setSkipTaskbar" && c[1] === true), "windowed again: still off");
    outputs.open("/Projection");
    assert.equal(opened.length, 1, "no second window");
    assert.ok(win.calls.some((c) => c[0] === "showInactive") && win.calls.some((c) => c[0] === "moveTop"), "brought forward without taking focus");
    assert.equal(outputs.list().outputs.find((o) => o.key === "/Projection").open, true);
});

test("the reload limiter allows 3 reloads a minute, then refuses until the window passes", () => {
    let t = 0;
    const limiter = createReloadLimiter({ now: () => t });
    assert.deepEqual([limiter.allow(), limiter.allow(), limiter.allow(), limiter.allow()], [true, true, true, false]);
    t = 59000;
    assert.equal(limiter.allow(), false, "still inside the minute of the first reload");
    t = 60001;
    assert.equal(limiter.allow(), true, "the first reload aged out");
});

test("asked to, the limiter starts over (Reabrir o console)", () => {
    const limiter = createReloadLimiter({ now: () => 0 });
    for (let i = 0; i < 3; i += 1) limiter.allow();
    assert.equal(limiter.allow(), false);
    limiter.reset();
    assert.deepEqual([limiter.allow(), limiter.allow(), limiter.allow(), limiter.allow()], [true, true, true, false]);
});

test("open replaces an output whose renderer crashed instead of focusing the dead window", () => {
    const { outputs, opened } = manager({ monitors: [display(1, 0, true)] });
    outputs.open("/Projection");
    const dead = opened[0].win;
    dead.webContents.isCrashed = () => true;
    dead.destroy = () => { dead.destroyed = true; };
    outputs.open("/Projection");
    assert.equal(opened.length, 2, "a fresh window was opened");
    assert.equal(dead.destroyed, true, "the dead one is gone");
    assert.deepEqual(dead.calls.filter((c) => c[0] === "showInactive"), [], "the dead window was not just brought forward");
    // A healthy window is still only brought forward.
    opened[1].win.webContents.isCrashed = () => false;
    outputs.open("/Projection");
    assert.equal(opened.length, 2);
});

test("the displays stay awake while any output is open, with one blocker (WIN-01)", () => {
    const { outputs, opened, blocker } = manager({ monitors: [display(1, 0, true), display(2, 1920, false)] });
    assert.equal(outputs.keepsAwake(), false, "nothing open: Windows may sleep");
    assert.deepEqual(blocker.starts, []);
    outputs.open("/Projection");
    assert.deepEqual(blocker.starts, ["prevent-display-sleep"], "started with the first output");
    assert.equal(outputs.keepsAwake(), true);
    outputs.open("/StageView");
    outputs.open("/CommunicationProjection");
    outputs.open("/Projection"); // already open: brought forward
    assert.equal(blocker.starts.length, 1, "never started twice");
    assert.deepEqual(blocker.active(), ["prevent-display-sleep"]);
    // Closing all but one keeps it; the last one releases it.
    outputs.close("/Projection");
    outputs.close("/StageView");
    assert.deepEqual(blocker.stops, [], "held while one is still open");
    assert.equal(outputs.keepsAwake(), true);
    outputs.close("/CommunicationProjection");
    assert.deepEqual(blocker.stops, [1], "stopped after the last");
    assert.deepEqual(blocker.active(), []);
    assert.equal(outputs.keepsAwake(), false);
    // Opened again: a new blocker.
    outputs.open("/Projection");
    assert.equal(blocker.starts.length, 2);
    opened.at(-1).win.close();
    assert.deepEqual(blocker.active(), []);
});

test("a window replaced by a new one of the same output keeps one blocker", () => {
    const { outputs, blocker } = manager({ monitors: [display(1, 0, true)] });
    const first = fakeWindow();
    outputs.track(first, `${ORIGIN}/Projection`);
    outputs.track(fakeWindow(), `${ORIGIN}/Projection`);
    assert.equal(first.destroyed, true, "the old one closes");
    assert.equal(blocker.starts.length, 1);
    assert.equal(blocker.active().length, 1, "the new one still holds it");
    outputs.close("/Projection");
    assert.equal(blocker.active().length, 0);
});

test("an output whose monitor leaves waits hidden, never as a window over the console; it comes back full screen (WIN-02)", () => {
    const console1 = display(1, 0, true);
    const tv = display(3, 1920, false);
    const { outputs, opened, screen } = manager({ monitors: [console1, tv], settings: { outputs: { "/StageView": { target: ref(tv) } } } });
    outputs.open("/StageView");
    const { win } = opened[0];
    assert.equal(win.fullScreen, true);
    assert.equal(win.onTop, true);
    win.calls.length = 0;

    // The cable comes out.
    screen.monitors = [console1];
    screen.emit("display-removed");
    assert.equal(win.visible, false, "hidden, even after leaving full screen");
    assert.equal(win.fullScreen, false);
    assert.equal(win.onTop, false, "nothing stays on top of the console");
    assert.equal(win.calls.some((c) => c[0] === "setBounds"), false, "never moved to a window on the console's monitor");
    assert.equal(win.calls.some((c) => c[0] === "showInactive"), false);
    assert.equal(win.destroyed, false, "the window stays: what is on air is still there");
    // The console's banner: open and missing ("Reconectando…"), not closed.
    const waiting = row(outputs, "/StageView");
    assert.equal(waiting.open, true);
    assert.deepEqual(waiting.placement, { mode: "hidden", displayId: null, missing: true });
    // Another monitor change while it waits: still hidden.
    screen.emit("display-metrics-changed");
    assert.equal(win.visible, false);
    // Bringing it forward from Saídas does not show it over the console.
    outputs.open("/StageView");
    assert.equal(win.visible, false);
    assert.equal(opened.length, 1, "no second window");

    // The monitor is back: shown there, full screen, on top.
    win.calls.length = 0;
    screen.monitors = [console1, tv];
    screen.emit("display-added");
    assert.equal(win.visible, true);
    assert.equal(win.fullScreen, true);
    assert.deepEqual(win.bounds, tv.bounds);
    assert.equal(win.onTop, true);
    const bounds = win.calls.findIndex((c) => c[0] === "setBounds");
    const show = win.calls.findIndex((c) => c[0] === "showInactive");
    const full = win.calls.findIndex((c) => c[0] === "setFullScreen" && c[1] === true);
    assert.ok(bounds >= 0 && bounds < show && show < full, "moved to its monitor while hidden, then shown, then full screen");
    assert.deepEqual(row(outputs, "/StageView").placement, { mode: "fullscreen", displayId: 3, missing: false });
});

test("auto: the projector unplugged hides the Projeção until a monitor returns (WIN-02)", () => {
    const console1 = display(1, 0, true);
    const projector = display(2, 1920, false);
    const { outputs, opened, screen } = manager({ monitors: [console1, projector] });
    outputs.open("/Projection");
    const { win } = opened[0];
    assert.equal(win.fullScreen, true);

    screen.monitors = [console1];
    screen.emit("display-removed");
    assert.equal(win.visible, false);
    assert.equal(win.calls.some((c) => c[0] === "setBounds" && c[1].width === 1280), false, "no 1280×720 box on the console");
    assert.equal(row(outputs, "/Projection").placement.missing, true, "the banner says Reconectando…");
    assert.equal(tracked(outputs, "/Projection").visible, false);

    screen.monitors = [console1, projector];
    screen.emit("display-added");
    assert.equal(win.visible, true);
    assert.equal(win.fullScreen, true);
    assert.deepEqual(win.bounds, projector.bounds);
    assert.equal(row(outputs, "/Projection").placement.missing, false);
});

test("auto on a notebook alone opens a window; once on a projector, it waits for it when it leaves", () => {
    const console1 = display(1, 0, true);
    const projector = display(2, 1920, false);
    const { outputs, opened, screen } = manager({ monitors: [console1] });
    outputs.open("/Projection");
    const { win } = opened[0];
    assert.equal(win.visible, true, "a window the operator can see");
    assert.equal(win.fullScreen, false);
    screen.emit("display-metrics-changed");
    assert.equal(win.visible, true, "a monitor change does not hide a window");

    screen.monitors = [console1, projector];
    screen.emit("display-added");
    assert.equal(win.fullScreen, true);
    assert.deepEqual(win.bounds, projector.bounds);

    screen.monitors = [console1];
    screen.emit("display-removed");
    assert.equal(win.visible, false, "it was on the projector: it waits");
    assert.equal(row(outputs, "/Projection").placement.missing, true);
});

test("an output set to Em janela stays a window the operator can see when monitors change", () => {
    const console1 = display(1, 0, true);
    const projector = display(2, 1920, false);
    const { outputs, opened, screen } = manager({ monitors: [console1, projector], settings: { outputs: { "/Projection": { target: "window" } } } });
    outputs.open("/Projection");
    const { win } = opened[0];
    screen.monitors = [console1];
    screen.emit("display-removed");
    assert.equal(win.visible, true);
    assert.equal(win.fullScreen, false);
    assert.equal(row(outputs, "/Projection").placement.missing, false);
    // Chosen while it was waiting hidden: shown as a window again.
    const tv = display(3, 1920, false);
    const other = manager({ monitors: [console1, tv], settings: { outputs: { "/StageView": { target: ref(tv) } } } });
    other.outputs.open("/StageView");
    other.screen.monitors = [console1];
    other.screen.emit("display-removed");
    const stage = other.opened[0].win;
    assert.equal(stage.visible, false);
    other.outputs.setAssignment("/StageView", { target: "window" });
    assert.equal(stage.visible, true);
    assert.equal(stage.fullScreen, false);
});

test("the pointer hides only over an output full screen; as a window it is back", async () => {
    const console1 = display(1, 0, true);
    const projector = display(2, 1920, false);
    const { outputs, opened } = manager({ monitors: [console1, projector] });
    outputs.open("/Projection");
    const { win } = opened[0];
    assert.equal(win.calls.filter((c) => c[0] === "insertCSS").length, 1, "full screen: no pointer");
    outputs.setAssignment("/Projection", { target: "window" });
    await new Promise((r) => setImmediate(r));
    assert.ok(win.calls.some((c) => c[0] === "removeInsertedCSS" && c[1] === "css"), "a window: the pointer is back");
    outputs.setAssignment("/Projection", { target: "auto" });
    assert.equal(win.calls.filter((c) => c[0] === "insertCSS").length, 2, "full screen again: hidden again");
    // Opened as a window: the pointer was never hidden.
    const one = manager({ monitors: [console1] });
    one.outputs.open("/Projection");
    assert.equal(one.opened[0].win.calls.some((c) => c[0] === "insertCSS"), false);
});

test("Abrir ao iniciar with its monitor off: made hidden and frameless, reported as waiting, shown when the monitor arrives", () => {
    const console1 = display(1, 0, true);
    const tv = display(3, 1920, false);
    const { outputs, opened, screen } = manager({ monitors: [console1], settings: { outputs: { "/StageView": { target: ref(tv), openAtLaunch: true } } } });
    const options = outputs.windowOptions("/StageView");
    assert.equal(options.show, false);
    assert.equal(options.frame, false);
    assert.equal(options.skipTaskbar, true);
    assert.deepEqual(outputs.openAtLaunch(), ["/StageView"]);
    const { win } = opened[0];
    assert.equal(win.visible, false, "never shown on the console's monitor");
    const r = row(outputs, "/StageView");
    assert.equal(r.open, true, "open: the banner says Reconectando…, not Fechada");
    assert.equal(r.placement.missing, true);
    assert.equal(r.assignment.openAtLaunch, true, "the choice is kept");

    screen.monitors = [console1, tv];
    screen.emit("display-added");
    assert.equal(win.visible, true);
    assert.equal(win.fullScreen, true);
    assert.deepEqual(win.bounds, tv.bounds);
});

test("a renderer that exhausted recovery is failed until the operator opens a fresh output", () => {
    const { outputs, opened } = manager({ monitors: [display(1, 0, true)] });
    outputs.open("/Projection");
    outputs.markFailed("/Projection", "crashed");
    assert.equal(row(outputs, "/Projection").open, true, "the native window can still exist");
    assert.equal(row(outputs, "/Projection").failure.reason, "crashed", "but it is no longer reported healthy");
    outputs.open("/Projection");
    assert.equal(opened.length, 2, "Abrir replaces the dead renderer");
    assert.equal(row(outputs, "/Projection").failure, null);
});

test("closing a failed output ends the failure too, its dead window gone (DEZ-283)", () => {
    const { outputs, opened } = manager({ monitors: [display(1, 0, true)] });
    outputs.open("/LyricProjection");
    outputs.markFailed("/LyricProjection", "crashed");
    // A crashed page answers no close: only destroy takes its window away.
    const dead = opened[0].win;
    dead.webContents.isCrashed = () => true;
    dead.close = () => {};
    outputs.close("/LyricProjection");
    assert.deepEqual([row(outputs, "/LyricProjection").open, row(outputs, "/LyricProjection").failure], [false, null]);
    assert.equal(dead.destroyed, true);
    // Its window already closed by hand: the failure still goes.
    outputs.open("/LyricProjection");
    outputs.markFailed("/LyricProjection", "crashed");
    opened[1].win.close();
    outputs.close("/LyricProjection");
    assert.equal(row(outputs, "/LyricProjection").failure, null);
    // Taken out of the lists and added again, it does not come back failed.
    outputs.open("/LyricProjection");
    outputs.markFailed("/LyricProjection", "render");
    outputs.setAssignment("/LyricProjection", { removed: true });
    outputs.setAssignment("/LyricProjection", { removed: false });
    assert.deepEqual([row(outputs, "/LyricProjection").open, row(outputs, "/LyricProjection").failure], [false, null]);
    // Nor when its dead window was closed by hand before.
    outputs.open("/LyricProjection");
    outputs.markFailed("/LyricProjection", "crashed");
    opened[3].win.close();
    outputs.setAssignment("/LyricProjection", { removed: true });
    outputs.setAssignment("/LyricProjection", { removed: false });
    assert.equal(row(outputs, "/LyricProjection").failure, null);
});

test("a page that throws marks only its own output, until it draws again (DEZ-263)", (t) => {
    let now = 1000;
    t.mock.method(Date, "now", () => now);
    const { outputs, opened } = manager({ monitors: [display(1, 0, true)] });
    outputs.open("/Projection");
    outputs.open("/LyricProjection");
    const page = (i) => opened[i].win.webContents;
    outputs.pageFailed(page(0), true);
    assert.deepEqual(row(outputs, "/Projection").failure, { at: 1000, reason: "render" });
    assert.equal(row(outputs, "/LyricProjection").failure, null);
    now = 9000;
    outputs.pageFailed(page(0), true);
    assert.equal(row(outputs, "/Projection").failure.at, 1000, "trying again is the same failure: the alert rings once");
    outputs.pageFailed({}, true); // a training window, or any other page
    assert.equal(row(outputs, "/LyricProjection").failure, null);
    outputs.pageFailed(page(0), false);
    assert.equal(row(outputs, "/Projection").failure, null, "it draws again");
    // A renderer that died too often is not cleared by a page that draws.
    outputs.markFailed("/Projection", "crashed");
    outputs.pageFailed(page(0), false);
    assert.equal(row(outputs, "/Projection").failure.reason, "crashed");
    // Reabrir makes a new window; the old one's word is worth nothing any more.
    const old = page(0);
    outputs.open("/Projection");
    outputs.pageFailed(old, true);
    assert.equal(row(outputs, "/Projection").failure, null);
});

test("a monitor change elsewhere leaves a full-screen output alone; its own monitor changing moves it (WIN-16)", () => {
    const console1 = display(1, 0, true);
    const projector = display(2, 1920, false);
    const { outputs, opened, screen } = manager({ monitors: [console1, projector] });
    outputs.open("/Projection");
    const { win } = opened[0];
    win.calls.length = 0;
    // The console's taskbar moved, a scale changed on another monitor...
    screen.monitors = [{ ...console1, workArea: { x: 0, y: 40, width: 1920, height: 1040 } }, projector];
    screen.emit("display-metrics-changed");
    assert.equal(win.calls.some((c) => c[0] === "setFullScreen"), false, "no leaving and entering full screen");
    assert.equal(win.calls.some((c) => c[0] === "setBounds"), false);
    assert.equal(win.fullScreen, true);
    assert.equal(win.onTop, true, "still on top");
    // The projector's own resolution changed: presented again at its new size.
    const smaller = { ...projector, bounds: { x: 1920, y: 0, width: 1280, height: 720 } };
    screen.monitors = [console1, smaller];
    screen.emit("display-metrics-changed");
    assert.ok(win.calls.some((c) => c[0] === "setFullScreen" && c[1] === true));
    assert.deepEqual(win.bounds, smaller.bounds);
});

// Owner 2026-11-08: a third monitor stayed dark with Letras on Automático.
test("auto: a third monitor takes the next public output; nothing already on a monitor moves", () => {
    const console1 = display(1, 0, true);
    const tela2 = display(2, 1920, false);
    const tela3 = display(3, 3840, false);
    const { outputs, opened, screen } = manager({ monitors: [console1, tela2] });
    outputs.open("/LyricProjection");
    outputs.open("/Projection");
    const lyrics = opened[0].win;
    const proj = opened[1].win;
    // Letras opened first and took Tela 2; no monitor left for the Projeção.
    assert.equal(lyrics.fullScreen, true);
    assert.deepEqual(lyrics.bounds, tela2.bounds);
    assert.equal(proj.fullScreen, false);
    assert.equal(row(outputs, "/Projection").placement.mode, "window");

    screen.monitors = [console1, tela2, tela3];
    screen.emit("display-added");
    assert.deepEqual(lyrics.bounds, tela2.bounds, "Letras stays where the church sees it");
    assert.equal(proj.fullScreen, true);
    assert.deepEqual(proj.bounds, tela3.bounds);
    assert.equal(row(outputs, "/Projection").placement.displayId, 3);
    // A closed output says where it would go: nowhere free now.
    assert.equal(row(outputs, "/VideoProjection").placement.mode, "window");
});

test("auto: naming a monitor for one output moves an auto output off it", () => {
    const console1 = display(1, 0, true);
    const tela2 = display(2, 1920, false);
    const tela3 = display(3, 3840, false);
    const { outputs, opened } = manager({ monitors: [console1, tela2, tela3] });
    outputs.open("/Projection");
    outputs.open("/LyricProjection");
    const proj = opened[0].win;
    const lyrics = opened[1].win;
    assert.deepEqual(proj.bounds, tela2.bounds);
    assert.deepEqual(lyrics.bounds, tela3.bounds);
    outputs.setAssignment("/LyricProjection", { target: ref(tela2) });
    assert.deepEqual(lyrics.bounds, tela2.bounds);
    assert.deepEqual(proj.bounds, tela3.bounds);
});

test("manual window comes forward over the console and restores without changing the operator’s size", () => {
    const parent = fakeWindow({ x: 40, y: 30, width: 1200, height: 680 });
    const { outputs, opened } = manager({ monitors: [display(1, 0, true)], operatorWindow: () => parent });
    outputs.setAssignment("/Projection", { target: "window" });
    outputs.open("/Projection");
    const [{ win }] = opened;
    assert.equal(win.parent, undefined);
    win.minimized = true;
    outputs.open("/Projection", true);
    assert.equal(win.minimized, false);
    assert.equal(win.parent, parent);
    assert.ok(win.bounds.width < parent.bounds.width);
    assert.equal(win.onTop, false);
    assert.equal(win.aspectRatio, 16 / 9);
    assert.equal(win.maximizable, false);
    const content = win.getContentBounds();
    assert.ok(Math.abs(content.height - content.width * 9 / 16) <= 1);
    const resized = { x: 50, y: 80, width: 656, height: 399 };
    win.setBounds(resized);
    outputs.setAssignment("/Projection", { openAtLaunch: true });
    outputs.open("/Projection", true);
    assert.deepEqual(win.bounds, resized);
    assert.equal(opened.length, 1);
    assert.equal(win.calls.at(-1)[0], "moveTop");
    outputs.setAssignment("/Projection", { target: { id: 8, label: "Tela desligada", width: 1920, height: 1080 } });
    assert.equal(win.aspectRatio, 0);
    assert.equal(win.parent, null);
});

test("switching a fullscreen output to a manual window restores a movable frame", () => {
    const parent = fakeWindow();
    const { outputs, opened } = manager({ monitors: [display(1, 0, true), display(2, 1920, false)], operatorWindow: () => parent });
    outputs.open("/Projection");
    assert.equal(opened[0].options.frame, false);
    outputs.setAssignment("/Projection", { target: "window" });
    outputs.open("/Projection", true);
    assert.equal(opened[0].win.isDestroyed(), true);
    assert.notEqual(opened[1].options.frame, false);
    assert.equal(opened[1].win.parent, parent);
    assert.equal(outputs.list().outputs.find((o) => o.key === "/Projection").open, true);
});

test("the console starts again: its training windows close, the church's outputs stay (DEZ-155)", () => {
    const m = manager({ monitors: [display(1, 0, true), display(2, 1920, false)], operatorWindow: () => null });
    m.outputs.open("/Projection");
    const projector = m.opened[0].win;
    const training = [fakeWindow(), fakeWindow()];
    m.outputs.dressTraining(training[0], "/Projection");
    m.outputs.dressTraining(training[1], "/StageView");
    training[1].close(); // closed by hand before
    m.outputs.closeTrainings();
    assert.deepEqual(training.map((w) => w.isDestroyed()), [true, true]);
    assert.equal(projector.isDestroyed(), false);
    assert.equal(row(m.outputs, "/Projection").open, true);
    m.outputs.closeTrainings(); // nothing left: nothing to do
});

// DEZ-036: running.json learned of it up to 15 s later.
test("the manager says at once that an output opened or closed, once each", () => {
    const seen = [];
    const { outputs, opened } = manager({ monitors: [display(1, 0, true), display(2, 1920, false)], onChange: () => seen.push(outputs.trackedWindows().map((w) => w.key).join()) });
    outputs.open("/Projection");
    outputs.open("/StageView");
    assert.deepEqual(seen, ["/Projection", "/Projection,/StageView"]);
    outputs.open("/Projection"); // brought forward
    assert.equal(seen.length, 2);
    opened[0].win.close();
    assert.deepEqual(seen.slice(2), ["/StageView"]);
});

// ARCH-002: with a third monitor free, a projector that dropped for a second
// sent the Projeção there for good, the projector dark and no banner.
test("auto: a monitor that leaves is waited for even with another one free, and the output goes back to it (WIN-02)", () => {
    const console1 = display(1, 0, true);
    const projector = display(2, 1920, false);
    const tela3 = display(3, 3840, false);
    const m = () => {
        const rig = manager({ monitors: [console1, projector, tela3] });
        rig.outputs.open("/Projection");
        rig.win = rig.opened[0].win;
        assert.deepEqual(rig.win.bounds, projector.bounds);
        rig.screen.monitors = [console1, tela3];
        rig.screen.emit("display-removed");
        assert.equal(rig.win.visible, false, "hidden, never full screen over what the operator has on Tela 3");
        assert.deepEqual(row(rig.outputs, "/Projection").placement, { mode: "hidden", displayId: null, missing: true }, "the banner says Reconectando…");
        rig.screen.emit("display-metrics-changed");
        assert.equal(rig.win.visible, false);
        return rig;
    };
    // The cable is back.
    const back = m();
    back.screen.monitors = [console1, projector, tela3];
    back.screen.emit("display-added");
    assert.equal(back.win.visible && back.win.fullScreen, true);
    assert.deepEqual(back.win.bounds, projector.bounds);
    // Another output opened meanwhile takes the free one, as always.
    const other = m();
    other.outputs.open("/LyricProjection");
    assert.deepEqual(other.opened[1].win.bounds, tela3.bounds);
    assert.equal(other.win.visible, false);
    // A monitor that was not there (another projector, another port): taken.
    const swapped = m();
    const spare = { ...display(9, 1920, false), label: "Outro" };
    swapped.screen.monitors = [console1, spare, tela3];
    swapped.screen.emit("display-added");
    assert.equal(swapped.win.visible, true);
    assert.deepEqual(swapped.win.bounds, spare.bounds);
    // The operator decides not to wait: a new choice of Destino, or closing
    // and opening it, uses the monitor that is free.
    const chosen = m();
    chosen.outputs.setAssignment("/Projection", { openAtLaunch: true });
    assert.equal(chosen.win.visible, false, "Abrir ao iniciar is not a new place");
    chosen.outputs.setAssignment("/Projection", { target: "auto" });
    assert.equal(chosen.win.visible, true);
    assert.deepEqual(chosen.win.bounds, tela3.bounds);
    const reopened = m();
    reopened.outputs.close("/Projection");
    reopened.outputs.open("/Projection");
    assert.deepEqual(reopened.opened[1].win.bounds, tela3.bounds);
});

test("auto: every monitor gone for a moment (Win+P): each output goes back to its own", () => {
    const console1 = display(1, 0, true);
    const tela2 = display(2, 1920, false);
    const tela3 = display(3, 3840, false);
    const { outputs, opened, screen } = manager({ monitors: [console1, tela2, tela3] });
    outputs.open("/Projection");
    outputs.open("/LyricProjection");
    const [proj, lyrics] = opened.map((o) => o.win);
    assert.deepEqual([proj.bounds, lyrics.bounds], [tela2.bounds, tela3.bounds]);
    screen.monitors = [console1];
    screen.emit("display-removed");
    assert.deepEqual([proj.visible, lyrics.visible], [false, false]);
    // They come back one at a time, the right-hand one first.
    screen.monitors = [console1, tela3];
    screen.emit("display-added");
    assert.deepEqual([proj.visible, lyrics.visible], [false, true], "the Projeção waits for its own");
    screen.monitors = [console1, tela2, tela3];
    screen.emit("display-added");
    assert.deepEqual([proj.bounds, lyrics.bounds], [tela2.bounds, tela3.bounds]);
    assert.equal(proj.visible, true);
    // The same with the right-hand one dark: it was free before, and it is no
    // place to go just because Windows listed it first.
    const alone = manager({ monitors: [console1, tela2, tela3] });
    alone.outputs.open("/Projection");
    for (const monitors of [[console1], [console1, tela3]]) {
        alone.screen.monitors = monitors;
        alone.screen.emit("display-added");
        assert.equal(alone.opened[0].win.visible, false);
    }
    alone.screen.monitors = [console1, tela2, tela3];
    alone.screen.emit("display-added");
    assert.deepEqual(alone.opened[0].win.bounds, tela2.bounds);
    assert.equal(alone.opened[0].win.visible, true);
});

test("auto: the projector that comes back under another id in the same change is taken at once, with two monitors or three", () => {
    const console1 = display(1, 0, true);
    const projector = display(2, 1920, false);
    const tela3 = display(3, 3840, false);
    const again = { ...display(7, 1920, false), label: projector.label };
    for (const rest of [[], [tela3]]) {
        const { outputs, opened, screen } = manager({ monitors: [console1, projector, ...rest] });
        outputs.open("/Projection");
        const [{ win }] = opened;
        screen.monitors = [console1, again, ...rest];
        screen.emit("display-removed");
        assert.equal(win.visible && win.fullScreen, true);
        assert.deepEqual(row(outputs, "/Projection").placement.displayId, again.id);
    }
});

// DEZ-250: every sound plays in the sound engine; an output that is heard too
// is the echo of 07/11.
test("every output is silent, whichever way it opens, and so is a training window", () => {
    const monitors = [display(1, 0, true), display(2, 1920, false)];
    const keys = OUTPUTS.map((o) => o.key);
    const silent = (wins) => assert.deepEqual(wins.map((w) => w.muted), keys.map(() => true));

    const byHand = manager({ monitors });
    for (const key of keys) byHand.outputs.open(key);
    silent(byHand.opened.map((o) => o.win));

    const atLaunch = manager({ monitors, settings: { outputs: Object.fromEntries(keys.map((key) => [key, { openAtLaunch: true }])) } });
    assert.deepEqual(atLaunch.outputs.openAtLaunch(), keys);
    silent(atLaunch.opened.map((o) => o.win));

    const byPage = manager({ monitors });
    silent(keys.map((key) => {
        const win = fakeWindow();
        assert.equal(byPage.outputs.track(win, ORIGIN + key), key);
        return win;
    }));

    const training = manager({ monitors, operatorWindow: () => fakeWindow() });
    silent(keys.map((key) => {
        const win = fakeWindow();
        training.outputs.dressTraining(win, key);
        return win;
    }));
});

// DEZ-251: Enter, the arrows and a typed reference are the console's; an
// output that keeps the keyboard leaves it deaf, with no word about it.
test("the keyboard goes back to the console when an output opens, comes back or changes monitor", (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const desk = { focused: null };
    const consoleWin = fakeWindow({}, desk);
    const [console1, tela2, tela3] = [display(1, 0, true), display(2, 1920, false), display(3, 3840, false)];
    const { outputs, opened, screen } = manager({ monitors: [console1, tela2, tela3], operatorWindow: () => consoleWin, desk });
    consoleWin.focus();
    // What was done took the keyboard to the output, which gives it back at
    // once. The rest of the clock runs before the next step, so that the late
    // look of an opening (1 s) never covers for it.
    const givesBack = (what, act) => {
        act();
        const { win } = opened[0];
        assert.equal(desk.focused, win, `${what}: the output took it`);
        t.mock.timers.tick(50);
        assert.equal(desk.focused, consoleWin, what);
        t.mock.timers.tick(5000);
    };
    givesBack("opened", () => outputs.open("/Projection"));
    const { win } = opened[0];
    screen.monitors = [console1, tela3];
    screen.emit("display-removed");
    assert.equal(win.visible, false);
    givesBack("its monitor came back", () => { screen.monitors = [console1, tela2, tela3]; screen.emit("display-added"); });
    givesBack("sent to another monitor", () => outputs.setAssignment("/Projection", { target: ref(tela3) }));
    assert.deepEqual(win.bounds, tela3.bounds);
    const moved = { ...tela3, bounds: { ...tela3.bounds, x: 5760 } };
    givesBack("its monitor moved", () => { screen.monitors = [console1, tela2, moved]; screen.emit("display-metrics-changed"); });
    assert.deepEqual(win.bounds, moved.bounds);

    // The operator clicked another window meanwhile: it stays there.
    const editor = fakeWindow({}, desk);
    outputs.setAssignment("/Projection", { target: ref(tela2) });
    editor.focus();
    t.mock.timers.tick(5000);
    assert.equal(desk.focused, editor);
    // Opened by a page of its own window: back to that one.
    outputs.track(fakeWindow({}, desk), `${ORIGIN}/LyricProjection`);
    assert.notEqual(desk.focused, editor);
    t.mock.timers.tick(50);
    assert.equal(desk.focused, editor);
});

test("an output in a window gives the keyboard back once its page is there", (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const desk = { focused: null };
    const consoleWin = fakeWindow({}, desk);
    const { outputs, opened } = manager({ monitors: [display(1, 0, true)], operatorWindow: () => consoleWin, desk });
    consoleWin.focus();
    outputs.open("/Projection");
    const [{ win }] = opened;
    assert.equal(desk.focused, win);
    win.pageLoads();
    t.mock.timers.tick(50);
    assert.equal(desk.focused, consoleWin);
});

// DEZ-252: after a crash in the middle of the culto, or a cable that comes
// back, one output that fails never leaves the others dark.
test("one output that cannot open at launch does not hold the others", () => {
    const said = [];
    const outs = { "/Projection": { openAtLaunch: true }, "/LyricProjection": { openAtLaunch: true }, "/StageView": { openAtLaunch: true } };
    const { outputs, opened } = manager({ monitors: [display(1, 0, true), display(2, 1920, false)], settings: { outputs: outs }, refuses: ["/Projection"], log: (line) => said.push(line) });
    const launched = outputs.openAtLaunch();
    assert.deepEqual([...launched].sort(), ["/LyricProjection", "/StageView"]);
    assert.equal(opened.length, 2);
    assert.equal(row(outputs, "/Projection").open, false);
    assert.equal(said.length, 1);
    assert.match(said[0], /\/Projection/);
});

test("one output that cannot be moved does not hold the others when a monitor comes back", () => {
    const said = [];
    const [console1, tela2, tela3] = [display(1, 0, true), display(2, 1920, false), display(3, 3840, false)];
    const { outputs, opened, screen } = manager({ monitors: [console1, tela2, tela3], log: (line) => said.push(line) });
    outputs.open("/Projection");
    outputs.open("/LyricProjection");
    const [proj, lyrics] = opened.map((o) => o.win);
    screen.monitors = [console1];
    screen.emit("display-removed");
    assert.deepEqual([proj.visible, lyrics.visible], [false, false]);
    proj.setBounds = () => { throw new Error("Object has been destroyed"); };
    screen.monitors = [console1, tela2, tela3];
    screen.emit("display-added");
    assert.equal(lyrics.visible && lyrics.fullScreen, true);
    assert.deepEqual(lyrics.bounds, tela3.bounds);
    assert.match(said.join(), /\/Projection/);
});
