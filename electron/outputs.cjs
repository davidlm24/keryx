// Which pages are outputs (they render on a projector, TV or monitor) and
// where each one goes. Pure logic with no Electron import, so it is unit
// tested; outputs-manager.cjs applies it to real windows.

// key is the page path. windowName is what the pages pass to window.open.
// autoScreen outputs (the church's public screens) left on "Automático" take
// the free monitors, one each (autoScreens, below); the others (Palco,
// Pastor) open as a window. The label is the output's one factory name, the
// same the renderer shows (shared/outputNames.json).
const NAMES = require("../shared/outputNames.json");
const OUTPUTS = [
    { key: "/Projection", label: NAMES["/Projection"], windowName: "keryx_projection", autoScreen: true },
    { key: "/LyricProjection", label: NAMES["/LyricProjection"], windowName: "lyricProjection", autoScreen: true },
    { key: "/VideoProjection", label: NAMES["/VideoProjection"], windowName: "videoProjection", autoScreen: true },
    { key: "/StageView", label: NAMES["/StageView"], windowName: "stageView" },
    { key: "/PastorView", label: NAMES["/PastorView"], windowName: "pastorView" },
    { key: "/CommunicationProjection", label: NAMES["/CommunicationProjection"], windowName: "communicationProjection", autoScreen: true },
];

const OUTPUT_RATIO = 16 / 9;
const WINDOWED = { width: 1280, height: 720 };

function outputForKey(key) {
    return OUTPUTS.find((o) => o.key === key) || null;
}

// The output a window.open URL points at, if it is on the app's own origin.
function outputKeyForUrl(url, origin) {
    try {
        const parsed = new URL(url);
        if (parsed.origin !== origin) return null;
        // A training window ("Simular numa janela", ?treino=1) is never the
        // output itself: it is not tracked, placed or counted.
        if (parsed.searchParams.get("treino") === "1") return null;
        const pathname = parsed.pathname.replace(/\/+$/, "") || "/";
        return outputForKey(pathname) ? pathname : null;
    } catch {
        return null;
    }
}

// The output a training window shows (owner 2026-12-16, "uma janela só"):
// the output's own page with ?treino=1, opened by the console's "Simular
// numa janela"; it reads the console's practice copy (src/api/trainingLive.js).
function trainingKeyForUrl(url, origin) {
    try {
        const parsed = new URL(url);
        if (parsed.origin !== origin || parsed.searchParams.get("treino") !== "1") return null;
        const pathname = parsed.pathname.replace(/\/+$/, "") || "/";
        return Object.prototype.hasOwnProperty.call(NAMES, pathname) ? pathname : null;
    } catch {
        return null;
    }
}

// Assignments are stored by display id, with label and size kept so a display
// whose id changed (new GPU driver, reboot) can still be recognised.
function displayRef(display) {
    return { id: display.id, label: display.label || "", width: display.bounds.width, height: display.bounds.height };
}

function findDisplay(displays, ref) {
    if (!ref || typeof ref !== "object") return null;
    const byId = displays.find((d) => d.id === ref.id);
    if (byId) return byId;
    const similar = displays.filter(
        (d) => ref.label && d.label === ref.label && d.bounds.width === ref.width && d.bounds.height === ref.height,
    );
    return similar.length === 1 ? similar[0] : null;
}

const byPosition = (a, b) => a.bounds.x - b.bounds.x || a.bounds.y - b.bounds.y;

// Where each public output left on "Automático" goes (owner 2026-11-08,
// after a third monitor stayed dark on 07/11: before, only the Projeção
// went to a monitor and every other auto output opened as a window behind
// the console). The free monitors are every one but the console's
// (operatorId; the primary when it is not known) and those an open output
// names in its Destino; left to right. The outputs on auto take them in the
// list's order (Projeção, Letras, Vídeo, Avisos), and one already full
// screen on a free monitor keeps it, so opening or closing another never
// moves what the church is looking at. One whose monitor left waits for it
// (WIN-02) and never jumps to another that was free all along: a cable bumped
// for a second left the projector dark for good, and the Projeção over what
// the operator had there (ARCH-002). A monitor that was not there is taken.
// open: [{ key, assignment, held, passed }] — the outputs open now and the one
// being opened; held = the id of the monitor its window is (or was) full
// screen on; passed = the ids an output waiting for its monitor does not take.
// -> Map key -> display | null (null: no monitor left for it)
function autoScreens(open, displays, operatorId = null) {
    const operator = operatorId ?? (displays.find((d) => d.primary) || {}).id;
    const named = new Set();
    for (const o of open) {
        const t = o.assignment && o.assignment.target;
        const d = t && typeof t === "object" ? findDisplay(displays, t) : null;
        if (d) named.add(d.id);
    }
    const free = displays.filter((d) => d.id !== operator && !named.has(d.id)).sort(byPosition);
    const order = OUTPUTS.map((o) => o.key);
    const auto = open
        .filter((o) => outputForKey(o.key) && outputForKey(o.key).autoScreen && (!o.assignment || o.assignment.target === undefined || o.assignment.target === "auto"))
        .sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));
    const result = new Map();
    const used = new Set();
    for (const o of auto) {
        const d = free.find((x) => x.id === o.held);
        if (d && !used.has(d.id)) { result.set(o.key, d); used.add(d.id); }
    }
    for (const o of auto) {
        if (result.has(o.key)) continue;
        const d = free.find((x) => !used.has(x.id) && !(o.passed && o.passed.has(x.id))) || null;
        if (d) used.add(d.id);
        result.set(o.key, d);
    }
    return result;
}

// An output whose monitor is gone (a cable bumped, the projector off, Win+P ›
// Duplicar) waits hidden, and comes back full screen when the monitor does
// (audit WIN-02). As a window it would land on the console's monitor: made
// full screen, it has no frame, no taskbar button and no pointer, and it
// covered the console and its "Reconectando…" banner. The banner is the
// signal; the choice is kept, so the output returns with the monitor.
const WAITING = Object.freeze({ mode: "hidden", missing: true });

// assignment: undefined | { target: "auto" | "window" | <display ref> }
// waiting: this output's window was full screen on a monitor (or is hidden
// waiting for one): the manager knows, from what it did to the window.
// auto: the monitor autoScreens gave it among the outputs open (null: none
// left); not given, it is worked out for this output alone.
// -> { mode: "fullscreen", display } | { mode: "window" } | { mode: "hidden", missing: true }
function resolvePlacement(output, displays, assignment, { waiting = false, auto } = {}) {
    const target = assignment && assignment.target !== undefined ? assignment.target : "auto";
    if (target === "window") return { mode: "window" };
    if (target === "auto") {
        if (!output.autoScreen) return { mode: "window" };
        const external = auto !== undefined ? auto : autoScreens([{ key: output.key, assignment, held: null }], displays).get(output.key);
        if (external) return { mode: "fullscreen", display: external };
        // Only the console's monitor: opened so (a notebook alone), a window
        // the operator can see; the projector it was on left, it waits.
        return waiting ? WAITING : { mode: "window" };
    }
    const display = findDisplay(displays, target);
    return display ? { mode: "fullscreen", display } : WAITING;
}

// Already where a full-screen placement puts it: shown, full screen, at its
// monitor's bounds. A change on another monitor (the taskbar, a scale, a
// resolution) then leaves it alone — leaving and entering full screen again
// flashed the projector's desktop in front of the church (audit WIN-16).
// current: { fullScreen, visible, bounds } of the window now.
function inPlace(placement, current) {
    if (!placement || placement.mode !== "fullscreen" || !current) return false;
    const want = placement.display.bounds;
    const have = current.bounds || {};
    return Boolean(current.fullScreen && current.visible) && ["x", "y", "width", "height"].every((k) => have[k] === want[k]);
}

// An output stays above every other window while it is full screen on a
// monitor of its own (owner 2026-10-16, as Holyrics): nothing the operator
// opens or drags there can cover what the church sees. Never on the
// console's own monitor (one screen only, or the smoke's full-screen run),
// where it would hide the console for good, and never as a window.
function staysOnTop(placement, operatorDisplayId) {
    return Boolean(placement && placement.mode === "fullscreen" && placement.display && placement.display.id !== operatorDisplayId);
}

// Window bounds for windowed mode: centred on the primary display.
function fitOutputWindow(area, frame, maxWidth = WINDOWED.width) {
    const contentWidth = Math.max(1, Math.floor(Math.min(maxWidth, area.width - frame.width, (area.height - frame.height) * OUTPUT_RATIO)));
    const width = contentWidth + frame.width;
    const height = Math.round(contentWidth / OUTPUT_RATIO) + frame.height;
    return { x: area.x + Math.round((area.width - width) / 2), y: area.y + Math.round((area.height - height) / 2), width, height };
}

function windowedBounds(displays, frame = { width: 0, height: 0 }) {
    const primary = displays.find((d) => d.primary) || displays[0];
    const area = primary ? primary.workArea || primary.bounds : { x: 0, y: 0, ...WINDOWED };
    return fitOutputWindow(area, frame);
}

// Accept only shapes the app writes; anything else means "auto", closed at launch.
// openAtLaunch: the main process opens this output when KERYX starts.
// removed: the operator took this output off the list (Saídas, the settings
// tabs, Verificar); the window never opens, not even at launch. The entry —
// screen, openAtLaunch, the OutputPref row — is kept, so "Adicionar saída"
// brings it back exactly as it was.
function normalizeAssignment(value) {
    if (!value || typeof value !== "object") return { target: "auto", openAtLaunch: false, removed: false };
    const { target } = value;
    const openAtLaunch = value.openAtLaunch === true;
    const removed = value.removed === true;
    if (target === "auto" || target === "window") return { target, openAtLaunch, removed };
    if (target && typeof target === "object" && Number.isFinite(target.id)) {
        return {
            target: {
                id: target.id,
                label: String(target.label || ""),
                width: Number(target.width) || 0,
                height: Number(target.height) || 0,
            },
            openAtLaunch,
            removed,
        };
    }
    return { target: "auto", openAtLaunch, removed };
}

// Identificar telas (owner 2026-11-09, one identify for all; there were two,
// the Saídas popover's covering only the open outputs): for a few seconds
// every connected monitor shows its number big and, under it, the outputs
// full screen on it by the console's names ("Projeção · Letras") —
// "Console" on the operator's own, "livre" on one with nothing —, and every
// output open in a window gets "Janela" and its name over its own box.
// Text only, escaped: a name may be one the church typed. `muted`: the
// line in grey ("livre"), else the brand's gold.
const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
function identifyHtml({ where, name, muted = false }) {
    return "<!doctype html><html lang=\"pt-BR\"><meta charset=\"utf-8\"><body style=\"margin:0;height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3vh;background:rgba(0,0,0,.72);font-family:Geist,'Segoe UI',system-ui,sans-serif;overflow:hidden\">"
        + `<div style="font-size:17vh;font-weight:700;color:#fff;line-height:1">${escapeHtml(where)}</div>`
        + `<div style="font-size:5.6vh;font-weight:500;color:${muted ? "#b9b6b1" : "#e2c08a"};line-height:1.1;text-align:center;padding:0 4vw">${escapeHtml(name)}</div></body></html>`;
}

// What Identificar telas draws. `displays`: in their order ("Tela 1" first,
// as everywhere); `outputs`: the open, visible ones, { key, name, full,
// displayId, bounds }; `consoleId`: the operator's monitor. -> { screens:
// [{ id, bounds, where, name, muted }], windows: [{ key, bounds, where, name }] }.
function identifyPlan({ displays = [], outputs = [], consoleId = null } = {}) {
    const screens = displays.map((d, i) => {
        const here = outputs.filter((o) => o.full && o.displayId === d.id).map((o) => o.name);
        const name = here.length ? here.join(" · ") : d.id === consoleId ? "Console" : "livre";
        return { id: d.id, bounds: d.bounds, where: `Tela ${i + 1}`, name, muted: !here.length && d.id !== consoleId };
    });
    const windows = outputs.filter((o) => !o.full).map((o) => ({ key: o.key, bounds: o.bounds, where: "Janela", name: o.name }));
    return { screens, windows };
}

// The main projection is the output the console mirrors (the Prévia) and
// auto-opens on send: KERYX without it is not a use case, so it cannot be
// removed from the list.
const canRemove = (key) => key !== "/Projection";

module.exports = {
    identifyPlan,
    staysOnTop,
    inPlace,
    OUTPUTS,
    outputForKey,
    outputKeyForUrl,
    trainingKeyForUrl,
    displayRef,
    findDisplay,
    autoScreens,
    resolvePlacement,
    OUTPUT_RATIO,
    fitOutputWindow,
    windowedBounds,
    normalizeAssignment,
    canRemove,
    identifyHtml,
};
