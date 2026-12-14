// Where the console window opens: as the operator left it on this computer
// (size, place, maximized), when that still fits a monitor connected now;
// else maximized on the primary monitor — a fixed 1440 × 900 was bigger than
// a 1366 × 768 notebook. Kept in the electron settings (settings.json, per
// computer) under SETTINGS_KEY, written when the console closes.
// A detached page (/Janela, one window per kind of page) is kept the same
// way, per kind, under JANELA_KEY; with nothing kept it opens at its default
// size, centred on the console's monitor and trimmed to it, not maximized.
// Pure: main.cjs gives it the displays and applies the answer.

const SETTINGS_KEY = "consoleWindow";
const JANELA_KEY = "janelaWindows";
// The console's own minimum (BrowserWindow minWidth/minHeight in main.cjs).
const MIN = { width: 960, height: 600 };
// The size it asks for when it is not maximized and nothing was kept.
const DEFAULT = { width: 1440, height: 900 };
// A detached page: the console's floating window's minimum (winLayout.js).
const JANELA = { min: { width: 760, height: 480 }, size: { width: 1280, height: 820 }, maximize: false };
// A dock panel in a window of its own (Painéis em janela, src/lib/console/
// detach.js): narrow and tall like the column it left; kept per panel.
const PANEL_JANELA = { min: { width: 300, height: 360 }, size: { width: 420, height: 820 }, maximize: false };
const PANEL_SMALL = { min: { width: 300, height: 300 }, size: { width: 360, height: 600 }, maximize: false };
// How much of the window's top strip (where the console's bar is, the one the
// operator drags it by) must lie on a monitor for the place to count: the
// whole width given here, half the height.
const GRIP = { width: 120, height: 32 };

const finite = (n) => typeof n === "number" && Number.isFinite(n);

// Only the shape this module writes; anything else is "nothing kept".
function normalizeWindowState(value) {
    if (!value || typeof value !== "object") return null;
    const { x, y, width, height } = value;
    if (![x, y, width, height].every(finite) || width <= 0 || height <= 0) return null;
    return { x: Math.round(x), y: Math.round(y), width: Math.round(width), height: Math.round(height), maximized: value.maximized === true };
}

function overlap(a, b) {
    const w = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
    const h = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
    return w > 0 && h > 0 ? { width: w, height: h } : null;
}

const areaOf = (d) => d.workArea || d.bounds;
const primaryOf = (displays) => displays.find((d) => d.primary) || displays[0] || null;

// The primary monitor's work area ("primary": the display the caller calls
// home), the default size centred in it (never larger than the area).
function onPrimary(displays, { size, maximize }) {
    const primary = primaryOf(displays);
    const area = primary ? areaOf(primary) : { x: 0, y: 0, ...size };
    const width = Math.min(size.width, area.width);
    const height = Math.min(size.height, area.height);
    return {
        bounds: { x: area.x + Math.round((area.width - width) / 2), y: area.y + Math.round((area.height - height) / 2), width, height },
        maximized: maximize,
    };
}

// saved: what normalizeWindowState read (or null); displays: [{ primary,
// bounds, workArea }]. Answers { bounds, maximized }: bounds are the window's
// normal (not maximized) bounds; maximized says to maximize it on show.
// The kept place counts when its top strip is on a monitor (GRIP); the size
// is then trimmed to that monitor's work area and the window pulled inside it,
// so a window kept on a big monitor never spills off a notebook. Too small
// for the minimum, or on no monitor: the default on the primary one
// (maximized for the console). opts: { min, size, maximize } (JANELA).
function restoreWindow(saved, displays = [], opts = {}) {
    const min = opts.min || MIN;
    const fallback = () => onPrimary(displays, { size: opts.size || DEFAULT, maximize: opts.maximize !== false });
    const state = normalizeWindowState(saved);
    if (!state || state.width < min.width || state.height < min.height || !displays.length) return fallback();
    const grip = { x: state.x, y: state.y, width: state.width, height: GRIP.height };
    let best = null;
    for (const d of displays) {
        const o = overlap(grip, areaOf(d));
        if (o && o.width >= GRIP.width && o.height >= GRIP.height / 2 && (!best || o.width > best.o.width)) best = { d, o };
    }
    if (!best) return fallback();
    const area = areaOf(best.d);
    const width = Math.min(state.width, area.width);
    const height = Math.min(state.height, area.height);
    if (width < min.width || height < min.height) return fallback();
    const x = Math.min(Math.max(state.x, area.x), area.x + area.width - width);
    const y = Math.min(Math.max(state.y, area.y), area.y + area.height - height);
    return { bounds: { x, y, width, height }, maximized: state.maximized };
}

// What to keep when the console closes. normal: getNormalBounds() (the size
// it goes back to when not maximized). A minimized window says nothing true
// about being maximized, so it keeps what was kept before.
function windowStateToSave({ normal, maximized, minimized }, previous) {
    const state = normalizeWindowState({ ...normal, maximized });
    if (!state) return normalizeWindowState(previous);
    if (minimized) state.maximized = normalizeWindowState(previous)?.maximized ?? false;
    return state;
}

// The kind of page a detached window shows (/Janela?page=…; the old
// /Editor lands there too), or "" for any other URL of the app.
function janelaKind(url, origin) {
    try {
        const u = new URL(url);
        if (u.origin !== origin || !/^\/(Janela|Editor)\/?$/i.test(u.pathname)) return "";
        const clean = (v) => (v || "").replace(/[^a-z0-9_-]/gi, "").slice(0, 32);
        const page = clean(u.searchParams.get("page"));
        // A dock panel: one kind per panel (its own place and size).
        if (page === "panel") { const m = clean(u.searchParams.get("module")); return m ? `panel-${m}` : "panel"; }
        return page || (u.searchParams.get("screen") ? "screen" : "theme");
    } catch {
        return "";
    }
}

// The minimum and default size of a kind of detached window (restoreWindow's opts).
function janelaSpec(kind) {
    if (kind === "simulacao") return { min: { width: 360, height: 240 }, size: { width: 640, height: 440 }, maximize: false };
    if (typeof kind !== "string" || !kind.startsWith("panel")) return JANELA;
    return kind === "panel-camadas" || kind === "panel-temas" ? PANEL_SMALL : PANEL_JANELA;
}
// The module a panel's window shows (its kind), or "".
const panelOfKind = (kind) => (typeof kind === "string" && kind.startsWith("panel-") ? kind.slice(6) : "");

module.exports = { SETTINGS_KEY, JANELA_KEY, MIN, DEFAULT, JANELA, PANEL_JANELA, normalizeWindowState, restoreWindow, windowStateToSave, janelaKind, janelaSpec, panelOfKind };
