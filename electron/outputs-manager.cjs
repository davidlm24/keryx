// Applies the placement rules in outputs.cjs to real windows.
//
// Outputs render the live state, so either side can open one: a page with
// window.open (the main process decides where it lands: windowOptions), or the
// main process itself (open, and openAtLaunch for those set to open when
// KERYX starts). Either way it is tracked (track) and moved when monitors
// change or the operator reassigns it.

const {
    OUTPUTS, staysOnTop, inPlace, outputForKey, outputKeyForUrl, displayRef, autoScreens, resolvePlacement, OUTPUT_RATIO, fitOutputWindow, windowedBounds, normalizeAssignment, canRemove, identifyHtml, identifyPlan,
} = require("./outputs.cjs");
const OUTPUT_NAMES = require("../shared/outputNames.json");

const SETTINGS_KEY = "outputs";
const HIDE_CURSOR_CSS = "html, body, * { cursor: none !important; }";

// A window whose renderer keeps dying must not reload in a loop: at most `max`
// reloads in `windowMs`, then allow() says no and the caller warns instead.
function createReloadLimiter({ max = 3, windowMs = 60000, now = Date.now } = {}) {
    let times = [];
    return {
        allow() {
            const t = now();
            times = times.filter((at) => t - at < windowMs);
            if (times.length >= max) return false;
            times.push(t);
            return true;
        },
        // Somebody asked for it again (Reabrir o console, crashPlan.cjs).
        reset() { times = []; },
    };
}

// BrowserWindow and powerSaveBlocker are injectable for tests. Electron is
// loaded only when one is not given: in plain Node, with the binary skipped
// (CI), require("electron") tries to download it and fails when GitHub does.
function createOutputManager({
    screen, settings, getOrigin, openWindow = null, operatorWindow = () => null, consoleBounds = () => null, log = console.warn,
    onChange = () => {}, // an output opened or closed (runMarker.cjs)
    BrowserWindow: Win = require("electron").BrowserWindow, powerSaveBlocker: blocker = require("electron").powerSaveBlocker,
}) {
    const windows = new Map(); // output key -> BrowserWindow
    // A renderer that exhausted its automatic restart budget stays visibly
    // failed until the operator opens it again. A live BrowserWindow alone is
    // not proof that its renderer can still draw.
    const failures = new Map(); // output key -> { at, reason }
    // What present (or track) last made of each window: "fullscreen",
    // "window" or "hidden". One that went full screen on a monitor waits for
    // it when the monitor leaves (resolvePlacement's waiting).
    const shown = new WeakMap();
    const waiting = (win) => Boolean(win && !win.isDestroyed() && (shown.get(win) === "fullscreen" || shown.get(win) === "hidden"));
    // The monitor each window was put full screen on: an output on
    // "Automático" keeps it while it is free (autoScreens), and hidden it
    // waits for that one.
    const heldOn = new WeakMap();
    // The windows whose monitor left -> the ids of the other monitors there
    // were (autoScreens' passed), until each is full screen again.
    const passed = new WeakMap();
    let known = new Set(); // the ids at the last look
    // Which monitor is gone, looked at when Windows says they changed.
    const noteMonitors = (current) => {
        const ids = current.map((d) => d.id);
        for (const w of windows.values()) {
            const held = heldOn.get(w);
            if (held === undefined || passed.has(w) || ids.includes(held)) continue;
            // Only those of before: Windows may give the same projector
            // another id (another port), out and in within one look.
            passed.set(w, new Set([...known].filter((id) => id !== held)));
        }
        known = new Set(ids);
    };
    // Windows this manager took off the taskbar (Electron has no getter).
    const offTaskbar = new WeakSet();
    // Outputs are not in the taskbar (as in Holyrics): only the console is.
    // Set before going full screen: on Windows, changing it on a window that
    // is already full screen can bring the button back or flicker.
    const hideFromTaskbar = (win) => {
        if (win.isDestroyed()) return;
        win.setSkipTaskbar(true);
        offTaskbar.add(win);
    };

    // Primary first, then left to right, so "Tela 1" is always the operator's own screen
    // and the numbers match what Identificar telas shows.
    const displays = () => {
        const primaryId = screen.getPrimaryDisplay().id;
        return screen.getAllDisplays()
            .map((d) => ({
                id: d.id,
                label: d.label || "",
                primary: d.id === primaryId,
                bounds: d.bounds,
                workArea: d.workArea,
                scaleFactor: d.scaleFactor,
            }))
            .sort((a, b) => Number(b.primary) - Number(a.primary) || a.bounds.x - b.bounds.x || a.bounds.y - b.bounds.y);
    };

    // The monitor the console is on (the operator's): an output full screen
    // anywhere else stays on top (staysOnTop), and Automático never takes it.
    // Before the console exists (the outputs open first), the monitor its
    // saved place is on; with none, the primary, where it opens.
    const operatorDisplayId = () => {
        const w = operatorWindow();
        try {
            if (w && !w.isDestroyed() && screen.getDisplayMatching) return screen.getDisplayMatching(w.getBounds()).id;
            const b = consoleBounds();
            if (b && Number.isFinite(b.x) && Number.isFinite(b.y) && screen.getDisplayMatching) return screen.getDisplayMatching({ width: 800, height: 600, ...b }).id;
        } catch { /* the primary below */ }
        return screen.getPrimaryDisplay().id;
    };
    const onTop = (placement) => staysOnTop(placement, operatorDisplayId());
    const applyOnTop = (win, placement) => {
        if (win.isDestroyed() || !win.setAlwaysOnTop) return;
        const on = onTop(placement);
        // "screen-saver": above the taskbar and other topmost windows too.
        if (on) win.setAlwaysOnTop(true, "screen-saver"); else win.setAlwaysOnTop(false);
    };

    const assignments = () => settings.get(SETTINGS_KEY, {});
    const assignmentFor = (key) => normalizeAssignment(assignments()[key]);
    // The outputs open now, plus `key` (the one being opened, or asked about
    // in the list: where it would go if it opened now).
    const openNow = (key) => {
        const open = [];
        for (const [k, w] of windows) if (!w.isDestroyed()) open.push({ key: k, assignment: assignmentFor(k), held: heldOn.get(w) ?? null, passed: passed.get(w) });
        if (key && !open.some((o) => o.key === key)) open.push({ key, assignment: assignmentFor(key), held: null });
        return open;
    };
    const placementFor = (key, current = displays()) => resolvePlacement(outputForKey(key), current, assignmentFor(key), {
        waiting: waiting(windows.get(key)),
        auto: autoScreens(openNow(key), current, operatorDisplayId()).get(key) ?? null,
    });

    // Windows turns the displays off after a few idle minutes, and sleeps
    // later; Chromium holds a wake lock only while a video plays. A verse on
    // air through a 30-minute sermon went black (audit WIN-01): while any
    // output is open (hidden waiting for its monitor too) the displays and
    // the PC stay awake. One blocker, started with the first output and
    // stopped after the last.
    let awakeId = null;
    const keepAwake = () => {
        if (!blocker) return;
        const any = [...windows.values()].some((w) => !w.isDestroyed());
        try {
            if (any && awakeId === null) awakeId = blocker.start("prevent-display-sleep");
            else if (!any && awakeId !== null) {
                blocker.stop(awakeId);
                awakeId = null;
            }
        } catch (err) {
            log(`[keryx-outputs] não foi possível manter as telas ligadas: ${err.message}`);
        }
    };

    // Nobody sits at a projector: no pointer over an output full screen (or
    // hidden, on its way back to full screen). Over a window the pointer is
    // back. The CSS goes with each page load, so did-finish-load puts it back.
    const noPointer = new WeakSet();
    const pointerCss = new WeakMap(); // win -> promise of the insertCSS key
    const syncPointer = (win) => {
        if (win.isDestroyed()) return;
        const { webContents } = win;
        const css = pointerCss.get(win);
        if (noPointer.has(win) && !css) pointerCss.set(win, webContents.insertCSS(HIDE_CURSOR_CSS).catch(() => null));
        else if (!noPointer.has(win) && css) {
            pointerCss.delete(win);
            css.then((key) => { if (key && !win.isDestroyed()) webContents.removeInsertedCSS(key).catch(() => {}); });
        }
    };
    const setPointer = (win, hidden) => {
        if (hidden) noPointer.add(win); else noPointer.delete(win);
        syncPointer(win);
    };

    // An output never keeps the keyboard: the operator's keys (arrows,
    // Enter, Esc) belong to the console. Back to the window that opened it,
    // else the operator's main window.
    const giveBack = (win, opener = null) => {
        const back = opener && opener !== win && !opener.isDestroyed() ? opener : operatorWindow();
        if (back && back !== win && !back.isDestroyed() && !win.isDestroyed() && win.isFocused()) back.focus();
    };

    // Extra BrowserWindow options for an output, whichever way it opens
    // (a page's window.open, or open). Never in the taskbar nor in Alt+Tab,
    // full screen or not: skipTaskbar covers the taskbar, and type "toolbar"
    // makes the window a Windows tool window (WS_EX_TOOLWINDOW), which Alt+Tab
    // does not list. It can only be set at creation.
    // An output whose monitor is off (Abrir ao iniciar before the projector
    // is on) is made hidden, and frameless as it will be full screen.
    function windowOptions(key) {
        const placement = placementFor(key);
        if (placement.mode === "hidden") return { show: false, frame: false, backgroundColor: "#000000", autoHideMenuBar: true, skipTaskbar: true, type: "toolbar" };
        if (placement.mode !== "fullscreen") return { skipTaskbar: true, type: "toolbar" };
        const { x, y, width, height } = placement.display.bounds;
        return { x, y, width, height, frame: false, backgroundColor: "#000000", autoHideMenuBar: true, skipTaskbar: true, type: "toolbar", ...(onTop(placement) ? { alwaysOnTop: true } : {}) };
    }

    // Only a manually requested window stays above the console. Automatic
    // projection must leave the operator's workspace unobstructed.
    const manual = new WeakSet();
    const frameless = new WeakSet();
    function frameOf(win) {
        const bounds = win.getBounds();
        const content = win.getContentBounds();
        return { width: Math.max(0, bounds.width - content.width), height: Math.max(0, bounds.height - content.height) };
    }

    function enterWindowMode(win) {
        win.setMaximizable(false);
        win.setAspectRatio(OUTPUT_RATIO);
        win.setBounds(windowedBounds(displays(), frameOf(win)));
    }

    function reveal(win, placement) {
        if (win.isMinimized?.()) win.restore();
        if (placement.mode === "window" && !manual.has(win)) {
            const parent = operatorWindow();
            if (parent && !parent.isDestroyed()) {
                const b = parent.getBounds();
                win.setBounds(fitOutputWindow(b, frameOf(win), Math.min(800, b.width * 0.62)));
                win.setParentWindow(parent);
                manual.add(win);
            }
        }
        win.showInactive();
        win.moveTop();
    }

    function present(win, placement) {
        if (win.isDestroyed()) return;
        const wasWindow = shown.get(win) === "window";
        if (placement.mode !== "window" && wasWindow) {
            win.setAspectRatio(0);
            win.setMaximizable(true);
            if (manual.delete(win)) win.setParentWindow(null);
        }
        if (placement.mode === "fullscreen") {
            const current = { fullScreen: win.isFullScreen(), visible: win.isVisible(), bounds: win.getBounds() };
            if (!inPlace(placement, current)) {
                if (win.isFullScreen()) win.setFullScreen(false);
                win.setBounds(placement.display.bounds);
                hideFromTaskbar(win);
                // Back from waiting: shown where its monitor is (never on the
                // console's first), then full screen. That activates it on
                // Windows, one already on screen too (sent to another monitor):
                // the keyboard goes back either way.
                if (!current.visible) win.showInactive();
                win.setFullScreen(true);
                setTimeout(() => giveBack(win), 50);
            }
            setPointer(win, true);
            heldOn.set(win, placement.display.id);
            passed.delete(win);
        } else if (placement.mode === "hidden") {
            // Hidden first (Windows has moved it onto the console's monitor).
            // On Windows, leaving full screen shows a hidden window again, at
            // its bounds from before (on the monitor that left): hide it once
            // more after. Off the top too (applyOnTop, below).
            win.hide();
            if (win.isFullScreen()) {
                win.setFullScreen(false);
                if (win.isVisible()) win.hide();
            }
            setPointer(win, true);
        } else {
            heldOn.delete(win);
            passed.delete(win);
            if (win.isFullScreen()) win.setFullScreen(false);
            if (!wasWindow) enterWindowMode(win);
            hideFromTaskbar(win);
            if (!win.isVisible()) win.showInactive();
            setPointer(win, false);
        }
        shown.set(win, placement.mode);
        applyOnTop(win, placement);
    }

    function track(win, url) {
        const key = outputKeyForUrl(url, getOrigin());
        if (!key) return null;
        failures.delete(key);
        // The new one first, so the old one closing never leaves the output
        // without a window (nor the displays without their blocker).
        const previous = windows.get(key);
        windows.set(key, win);
        if (previous && previous !== win && !previous.isDestroyed()) previous.close();
        // Forget it as soon as it starts closing, so opening the output again
        // right away makes a new window instead of focusing the closing one.
        const forget = () => {
            const mine = windows.get(key) === win;
            if (mine) windows.delete(key);
            keepAwake();
            if (mine) onChange();
        };
        win.on("close", forget);
        win.on("closed", forget);
        keepAwake();
        // Whatever path created it (the options may not have said so).
        hideFromTaskbar(win);
        // Silent, every one, Projeção included: every sound of this computer
        // plays in the sound engine (soundEngine.cjs; owner 2026-11-08, after
        // a video sounded once per open output on 07/11).
        win.webContents.setAudioMuted(true);

        // Opening one (and going full screen) activates it on Windows, so
        // the keyboard goes back (giveBack) once it is up.
        const opener = Win.getFocusedWindow();
        const back = () => setTimeout(() => giveBack(win, opener), 50);
        win.once("ready-to-show", back);
        win.once("show", back);
        win.once("enter-full-screen", back);
        // A windowed output has no full-screen event after the page loads.
        win.webContents.once("did-finish-load", back);
        setTimeout(() => giveBack(win, opener), 1000);

        known = new Set(displays().map((d) => d.id));
        const placement = placementFor(key);
        const { webContents } = win;
        if (placement.mode !== "window") frameless.add(win);
        else enterWindowMode(win);
        if (placement.mode === "fullscreen") {
            win.setFullScreen(true);
            applyOnTop(win, placement);
            heldOn.set(win, placement.display.id);
        } else if (placement.mode === "hidden") {
            // Its monitor is off already: made hidden (windowOptions), it
            // waits; one made visible elsewhere is hidden here.
            if (win.isVisible()) win.hide();
        }
        shown.set(win, placement.mode);
        // A Windows tool window can bypass the native ratio constraint after
        // it is parented to the console. Constrain the proposed bounds as well.
        if (process.platform === "win32") win.on("will-resize", (event, bounds, { edge }) => {
            if (shown.get(win) !== "window") return;
            const frame = frameOf(win);
            const current = win.getBounds();
            const horizontal = edge === "left" || edge === "right";
            const vertical = edge === "top" || edge === "bottom";
            const byWidth = horizontal || (!vertical && Math.abs(bounds.width - current.width) >= Math.abs(bounds.height - current.height) * OUTPUT_RATIO);
            const contentWidth = Math.max(1, byWidth ? bounds.width - frame.width : Math.round((bounds.height - frame.height) * OUTPUT_RATIO));
            const width = contentWidth + frame.width;
            const height = Math.round(contentWidth / OUTPUT_RATIO) + frame.height;
            if (width === bounds.width && height === bounds.height) return;
            event.preventDefault();
            win.setBounds({
                x: edge.includes("left") ? bounds.x + bounds.width - width : bounds.x,
                y: edge.includes("top") ? bounds.y + bounds.height - height : bounds.y,
                width,
                height,
            });
        });
        webContents.on("did-finish-load", () => {
            pointerCss.delete(win);
            syncPointer(win);
        });
        setPointer(win, placement.mode !== "window");
        onChange();
        // An output has no title bar to close it by: Ctrl+W, or Fechar in Settings.
        webContents.on("before-input-event", (event, input) => {
            if (input.type === "keyDown" && input.control && !input.shift && !input.alt && input.key.toLowerCase() === "w") {
                event.preventDefault();
                win.close();
            }
        });
        return key;
    }

    // Every placement worked out first, then applied: one output moving
    // never changes where the next goes in the same pass.
    function reapplyAll() {
        const current = displays();
        noteMonitors(current);
        const placements = [...windows].map(([key, win]) => [key, win, placementFor(key, current)]);
        for (const [key, win, placement] of placements) {
            try {
                present(win, placement);
            } catch (err) {
                log(`[keryx-outputs] não foi possível mover ${key}: ${err.message}`);
            }
        }
    }

    for (const event of ["display-added", "display-removed", "display-metrics-changed"]) {
        screen.on(event, reapplyAll);
    }

    function list() {
        const current = displays();
        return {
            displays: current.map((d) => ({ ...displayRef(d), primary: d.primary, bounds: d.bounds, scaleFactor: d.scaleFactor })),
            outputs: OUTPUTS.map((o) => {
                const win = windows.get(o.key);
                const assignment = assignmentFor(o.key);
                const placement = placementFor(o.key, current);
                return {
                    key: o.key,
                    label: o.label,
                    windowName: o.windowName,
                    assignment,
                    removed: assignment.removed,
                    placement: { mode: placement.mode, displayId: placement.display ? placement.display.id : null, missing: Boolean(placement.missing) },
                    open: Boolean(win && !win.isDestroyed()),
                    failure: failures.get(o.key) || null,
                };
            }),
        };
    }

    // A partial change ({ target }, { openAtLaunch } or { removed }) keeps the
    // rest. Removing closes the open window; the entry stays, so re-adding
    // restores the same screen and "Abrir ao iniciar".
    function setAssignment(key, assignment) {
        if (!outputForKey(key)) throw new Error(`Saída desconhecida: ${key}`);
        if (assignment && assignment.removed === true && !canRemove(key)) throw new Error("A Projeção não pode ser removida.");
        const next = normalizeAssignment({ ...assignmentFor(key), ...(assignment || {}) });
        settings.set(SETTINGS_KEY, { ...assignments(), [key]: next });
        const win = windows.get(key);
        // A new choice of Destino: no more waiting for the monitor that left.
        if (win && assignment && assignment.target !== undefined && passed.has(win)) {
            passed.delete(win);
            heldOn.delete(win);
        }
        // Every open output again: one named on a monitor sends an output on
        // "Automático" that was there to the next free one (autoScreens).
        const closing = next.removed && win && !win.isDestroyed();
        if (next.removed) close(key);
        if (!closing) reapplyAll();
        return list();
    }

    // Opens (or brings forward) an output from the main process.
    function open(key, foreground = false) {
        if (!outputForKey(key)) throw new Error(`Saída desconhecida: ${key}`);
        if (assignmentFor(key).removed) throw new Error("Saída removida. Adicione-a de novo em Telas e saídas.");
        let existing = windows.get(key);
        // A renderer that stopped after its retry budget gets a genuinely new
        // window when the operator chooses Abrir/Reabrir.
        if (failures.has(key)) {
            failures.delete(key);
            windows.delete(key);
            if (existing && !existing.isDestroyed()) existing.close();
            existing = null;
        }
        // A crashed renderer is a dead window: focusing it changes nothing.
        // Drop it and open a fresh one (ARCH-001).
        if (existing && !existing.isDestroyed() && existing.webContents.isCrashed && existing.webContents.isCrashed()) {
            log(`[keryx-outputs] ${key} travou; abrindo de novo`);
            windows.delete(key);
            existing.destroy();
            existing = null;
        }
        // Electron cannot add a native frame after creation. Reopen a
        // former fullscreen surface with a title bar for dragging/resizing.
        const needsFrame = foreground && placementFor(key).mode === "window" && frameless.has(existing);
        if (existing && !existing.isDestroyed() && !needsFrame) {
            // Waiting for its monitor, it stays hidden: the banner says so.
            if (placementFor(key).mode !== "hidden") {
                if (foreground) reveal(existing, placementFor(key));
                else { existing.showInactive(); existing.moveTop(); }
            }
            return list();
        }
        if (!openWindow) throw new Error("Abrir saídas não está disponível.");
        const url = getOrigin() + key;
        const win = openWindow(url, windowOptions(key));
        track(win, url);
        if (foreground && placementFor(key).mode === "window") reveal(win, placementFor(key));
        return list();
    }

    // `alsoOpen`: the outputs that were open when KERYX crashed a moment ago
    // (electron/runMarker.cjs), reopened even without "Abrir ao iniciar".
    function openAtLaunch(alsoOpen = []) {
        const opened = [];
        const also = new Set(Array.isArray(alsoOpen) ? alsoOpen : []);
        for (const o of OUTPUTS) {
            const a = assignmentFor(o.key);
            if (a.removed || !(a.openAtLaunch || also.has(o.key))) continue;
            try {
                open(o.key);
                opened.push(o.key);
            } catch (err) {
                log(`[keryx-outputs] não foi possível abrir ${o.key}: ${err.message}`);
            }
        }
        return opened;
    }

    // A failure ends with its window (Esquecer, DEZ-283). A crashed page may
    // never answer a close: its window is destroyed.
    function close(key) {
        const win = windows.get(key);
        failures.delete(key);
        if (!win || win.isDestroyed()) return;
        if (win.webContents.isCrashed?.()) win.destroy();
        else win.close();
    }

    function markFailed(key, reason = "") {
        if (!outputForKey(key)) return list();
        failures.set(key, { at: Date.now(), reason: String(reason || "").slice(0, 240) });
        return list();
    }

    // An output's page threw while drawing (true) or draws again (false):
    // src/lib/screenGuard.js. Only a window tracked as an output counts, so a
    // training window marks nothing. The mark keeps when it began (the alert
    // would ring at every try), and drawing again never clears a renderer
    // that died too often.
    function pageFailed(webContents, on) {
        for (const [key, win] of windows) {
            if (win.isDestroyed() || win.webContents !== webContents) continue;
            if (on && !failures.has(key)) markFailed(key, "render");
            else if (!on && failures.get(key)?.reason === "render") failures.delete(key);
        }
    }

    // Identificar telas (one for all, owner 2026-11-09; identifyPlan in
    // outputs.cjs): every monitor its number and the outputs full screen on
    // it, every windowed output "Janela" and its name over its own box.
    // `names`: the console's (it knows a name the church gave an output),
    // else the factory one. Above the outputs, which may be on top of
    // everything themselves. -> how many monitors it marked.
    function identify(names = {}, durationMs = 3000) {
        const nameOf = (key) => (typeof names?.[key] === "string" && names[key].trim() ? names[key].trim().slice(0, 80) : outputForKey(key).label);
        const open = [];
        for (const [key, out] of windows) {
            if (out.isDestroyed() || !out.isVisible()) continue;
            open.push({ key, name: nameOf(key), full: shown.get(out) === "fullscreen", displayId: heldOn.get(out) ?? null, bounds: out.getBounds() });
        }
        const plan = identifyPlan({ displays: displays(), outputs: open, consoleId: operatorDisplayId() });
        const veil = (box, html) => {
            const win = new Win({
                x: box.x, y: box.y, width: box.width, height: box.height,
                frame: false, transparent: true, focusable: false, skipTaskbar: true, alwaysOnTop: true, show: false,
                webPreferences: { sandbox: true, contextIsolation: true, javascript: false },
            });
            win.setIgnoreMouseEvents(true);
            if (win.setAlwaysOnTop) win.setAlwaysOnTop(true, "screen-saver");
            win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
            win.once("ready-to-show", () => { if (!win.isDestroyed()) win.showInactive(); });
            setTimeout(() => { if (!win.isDestroyed()) win.close(); }, durationMs);
        };
        for (const sc of plan.screens) veil(sc.bounds, identifyHtml(sc));
        for (const w of plan.windows) veil(w.bounds, identifyHtml(w));
        return plan.screens.length;
    }
    // The popover's old name: the same thing now.
    const identifyOutputs = (names = {}, durationMs = 3000) => identify(names, durationMs);

    // A training window (owner 2026-12-16, "uma janela só": the console's
    // "Simular numa janela", ?treino=1): drawn as an output in a window —
    // framed, 16:9, over the console, out of the taskbar, silent — but never
    // tracked: no placement, health, Abrir ao iniciar nor display blocker of
    // the output's. Its page reads the console's practice copy, never main's
    // (src/api/trainingLive.js). One per output; each next one steps aside.
    const trainingWindowOptions = () => ({ skipTaskbar: true, type: "toolbar", minWidth: 320, minHeight: 180 });
    const trainings = new Set();
    function dressTraining(win, key) {
        if (!win || win.isDestroyed()) return;
        trainings.add(win);
        win.on("closed", () => trainings.delete(win));
        win.webContents.setAudioMuted(true);
        win.setMaximizable(false);
        win.setAspectRatio(OUTPUT_RATIO);
        const parent = operatorWindow();
        if (parent && !parent.isDestroyed()) {
            const b = parent.getBounds();
            const fit = fitOutputWindow(b, frameOf(win), Math.min(800, b.width * 0.62));
            const step = 28 * (trainings.size - 1);
            win.setBounds({ ...fit, x: fit.x + step, y: fit.y + step });
            win.setParentWindow(parent);
        }
        const title = `${outputForKey(key)?.label || OUTPUT_NAMES[key] || "Saída"} · Treino`;
        win.setTitle(title);
        win.on("page-title-updated", (event) => event.preventDefault());
        // Like an output: Ctrl+W closes it.
        win.webContents.on("before-input-event", (event, input) => {
            if (input.type === "keyDown" && input.control && !input.shift && !input.alt && input.key.toLowerCase() === "w") {
                event.preventDefault();
                win.close();
            }
        });
    }

    // The console's page started again (a crash, a reload): the training it
    // held is over and it no longer knows its windows, which would stay over
    // it on an old slide (DEZ-155). Never an output.
    function closeTrainings() {
        for (const win of [...trainings]) if (!win.isDestroyed()) win.destroy();
        trainings.clear();
    }

    return {
        windowOptions,
        trainingWindowOptions,
        dressTraining,
        closeTrainings,
        track,
        identifyOutputs,
        list,
        setAssignment,
        open,
        openAtLaunch,
        close,
        markFailed,
        pageFailed,
        identify,
        // For tests and the smoke run.
        keepsAwake: () => awakeId !== null && (!blocker.isStarted || blocker.isStarted(awakeId)),
        trackedWindows: () => [...windows].map(([key, win]) => ({
            key,
            fullScreen: win.isFullScreen(),
            visible: win.isVisible(),
            bounds: win.getBounds(),
            destroyed: win.isDestroyed(),
            skipTaskbar: offTaskbar.has(win),
            alwaysOnTop: Boolean(win.isAlwaysOnTop && win.isAlwaysOnTop()),
        })),
    };
}

module.exports = { createOutputManager, createReloadLimiter };
