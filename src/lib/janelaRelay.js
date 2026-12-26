// The relay between the console and its detached pages (Rodada F5,
// "Destacar em janela"). A page in a window of its own (/Janela,
// src/pages/Janela.jsx) reads the store and the live state like any window,
// but what goes to the Prévia or on air is the CONSOLE's business — its
// Prévia, its history of what was on air, its log of the service — so the
// page sends a message and the console runs it through its own setPrev,
// sendStage, songSaved and addMaterial. The console, for its part, tells
// the detached pages what its Prévia holds (the Escola bíblica shows it).
//
// On the desktop the main process relays `keryx:janela` (electron/main.cjs:
// from a detached page to the console, from the console to every detached
// page), the way `keryx:remote` reaches the console; in the browser preview
// (no Electron) a BroadcastChannel stands in. Either way the list of
// messages is closed and every one is checked where it arrives
// (checkMessage): anything else is dropped.
//
// A dock PANEL in a window of its own (owner 2026-11-09, "Painéis em
// janela": detach.js, PanelPage.jsx) talks over the same relay: the console
// stays the one that sends, logs and counts the Autoplay down.
import { canDetach } from "./console/detach.js";
import { MODULES } from "./console/dock.js";

// type -> who sends it ("janela": a detached page; "console") and what it
// carries (checked by `ok`).
export const JANELA_MESSAGES = {
    // Simular numa janela (2026-12-16): an output page with ?treino=1 reads
    // the console's practice copy (src/api/trainingLive.js). A detached
    // Configurações asks the console to open one (path: the output's).
    "simulation.open": { from: "janela", ok: (m) => m.path === undefined || isOutputPath(m.path) },
    // A training window asks for the copy; the console sends it (and on
    // every change) with its clock.
    "simulation.ready": { from: "janela", ok: () => true },
    "simulation.state": { from: "console", ok: (m) => isObj(m.live) && (m.now === undefined || Number.isFinite(m.now)) },
    // What the training window itself changes (screen keys, a video's end,
    // an aviso's advance): run on the console's copy, only while training.
    "simulation.op": { from: "janela", ok: (m) => typeof m.op === "string" && /^[a-z][a-zA-Z]*(\.[a-zA-Z]+)*$/.test(m.op) && isObj(m.args) },
    // O modo treino is the console's alone: while it is on, a detached
    // window, which shows the real air, changes nothing on it (DEZ-171).
    "console.training": { from: "console", ok: (m) => typeof m.on === "boolean" },
    // Pôr na prévia: the console's Prévia takes the stage (null empties it).
    "prev.set": { from: "janela", ok: (m) => m.stage === null || isStage(m.stage) },
    // Enviar ao ar: the stage goes to the Prévia and on air (sendStage).
    // On air, the console's Prévia left as it is (only the item it holds
    // leaves it when that is the one sent). keepPrev: a detached Setlist's
    // Item anterior / Próximo item, as the console's footer. by: the window
    // that asks, which hears why when the console refuses (console.refused).
    "stage.send": { from: "janela", ok: (m) => isStage(m.stage) && (m.keepPrev === undefined || typeof m.keepPrev === "boolean") && (m.by === undefined || isId(m.by)) },
    // Enter in a detached Escola bíblica: what the console's Prévia holds goes on air.
    "prev.send": { from: "janela", ok: (m) => m.by === undefined || isId(m.by) },
    // Why it did not go (telas travadas, a file still coming…), to the window
    // that asked: the console's own toast is on another monitor (DEZ-182).
    "console.refused": { from: "console", ok: (m) => isId(m.to) && typeof m.message === "string" && m.message.length > 0 },
    // ↑ / ↓ there: the Prévia's selection walks the slides (as the console's keys).
    "prev.step": { from: "janela", ok: (m) => m.d === 1 || m.d === -1 },
    // A song saved in a detached Editor de música (songSaved: the Prévia and
    // the song on air take its new slides).
    "song.saved": { from: "janela", ok: (m) => isRow(m.song) },
    // An Escola material saved in a detached editor (materialSaved, DEZ-344);
    // `restyled`: its colours or its background changed.
    "material.saved": { from: "janela", ok: (m) => isRow(m.material) && typeof m.restyled === "boolean" },
    // Escola bíblica › Setlist: a material at the end of the setlist.
    "setlist.media": { from: "janela", ok: (m) => m.mediaIds === undefined
        ? typeof m.mediaId === "string" && Boolean(m.mediaId)
        : Array.isArray(m.mediaIds) && m.mediaIds.length > 0 && m.mediaIds.every((id) => typeof id === "string" && Boolean(id)) },
    "setlist.material": { from: "janela", ok: (m) => isRow(m.material) && typeof m.material.title === "string" },
    // Novo aviso started from a detached Setlist's + › Aviso: the aviso just
    // saved goes into the Setlist under the Prévia's item (2026-11-09).
    "setlist.notice": { from: "janela", ok: (m) => isRow(m.notice) && typeof m.notice.title === "string" && (m.notice.duration === undefined || Number.isFinite(m.notice.duration)) },
    // What only the console has: its Novidades popover, its Configurações
    // (Console: the arrangement is the console's).
    "console.open": { from: "janela", ok: (m) => m.what === "novidades" || (m.what === "settings" && (m.section === undefined || isId(m.section))) },
    // A detached page asks for the console's state when it opens.
    "console.hello": { from: "janela", ok: () => true },
    // (Which culto the consoles show is the church's, User.active_service_id
    // since 2026-10-29: a detached planner writes it like any window.)
    // The console's Prévia now (null = empty), to every detached page.
    "console.prev": { from: "console", ok: (m) => m.stage === null || isStage(m.stage) },
    // How far each PDF's pages are (Rodada H, HB): only the console makes
    // them (usePagesBackfill), so a detached Mídia reads "Preparando páginas
    // 7/12", or why they failed, from here. By Media id: { done, total } or
    // { error: { cause, retryable, terminal? } }; the whole map each time.
    "pages.progress": { from: "console", ok: (m) => isPagesMap(m.pages) },
    // Tentar de novo on a detached page: the console tries that PDF again.
    "pages.retry": { from: "janela", ok: (m) => isId(m.id) },
    // -- A dock panel in a window of its own (Painéis em janela) --
    // What the panel changes of the console's layout (its tabs, the
    // Biblioteca's folders and second line): only these keys, the console
    // normalizes their values and saves.
    "layout.patch": { from: "janela", ok: (m) => isObj(m.patch) && Object.keys(m.patch).length > 0 && Object.keys(m.patch).every((k) => LAYOUT_PATCH_KEYS.includes(k)) },
    // The panel's window closed (main sends it on the window's close; the
    // page itself only in the browser preview): the module comes back.
    "panel.closed": { from: "janela", ok: (m) => isModule(m.module) },
    // Cancelar on a detached Setlist's Autoplay countdown.
    "autoplay.cancel": { from: "janela", ok: () => true },
    // The Autoplay's countdown (useSetlistAutoplay's pending), to every
    // detached Setlist; null when none.
    "console.autoplay": { from: "console", ok: (m) => m.pending === null || (isObj(m.pending) && ["count", "paused", "held"].includes(m.pending.kind) && isId(m.pending.nextId)) },
    // Ver › Ferramentas from a pedido's toast while the Ferramentas panel is in a window:
    // that window comes forward on the tab.
    "panel.focus": { from: "console", ok: (m) => isModule(m.module) && (m.tab === undefined || isId(m.tab)) },
    // Pedidos e chat while the Setlist is in a window of its own (owner
    // 2026-12-26): the balloon, Ver and the menus open the pane there, on the
    // tab asked for (none = the one with news); that window, and a Ferramentas
    // in one, say which tab is being read (null: closed, or nobody at it), so the console neither
    // counts it nor says it.
    "team.open": { from: "console", ok: (m) => m.tab === undefined || isTeamTab(m.tab) },
    "team.reading": { from: "janela", ok: (m) => (m.module === "setlist" || m.module === "abas") && (m.tab === null || isTeamTab(m.tab)) },
    // The module went back to the console (Ver, Restaurar, Voltar ao
    // console): its window closes.
    "panel.close": { from: "console", ok: (m) => isModule(m.module) },
    // Its window has a page open over the panel with changes not saved: it
    // asks there first (asking: the console brings it forward), and on
    // "Continuar" the panel stays in that window (DEZ-175).
    "panel.keep": { from: "janela", ok: (m) => isModule(m.module) && (m.asking === undefined || typeof m.asking === "boolean") },
    // The modules the console has placed (its dock, a window of their own
    // included): a detached Camadas shows the themes when Temas is in the
    // tray, a detached Slides its No ar · Prévia tabs when No ar is.
    "console.panels": { from: "console", ok: (m) => Array.isArray(m.placed) && m.placed.length <= 30 && m.placed.every((id) => typeof id === "string" && Object.prototype.hasOwnProperty.call(MODULES, id)) },
    // Esc in a panel's window with nothing open there (D4 = A): the console
    // ends what is on air, as its own Esc does, and says whether Desfazer
    // can put it back; Desfazer (the window's toast, Ctrl+Z) goes back.
    "air.end": { from: "janela", ok: () => true },
    "console.ended": { from: "console", ok: (m) => typeof m.undo === "boolean" },
    "air.undo": { from: "janela", ok: () => true },
    // The item Esc took off, kept in the Slides column (c.last, "parou
    // aqui"): the console's, to a detached Slides; its Anterior / Próximo
    // move it there.
    "console.last": { from: "console", ok: (m) => m.last === null || (isObj(m.last) && Array.isArray(m.last.slides)) },
    "last.move": { from: "janela", ok: (m) => m.d === 1 || m.d === -1 },
};

// The layout keys a detached panel may change (layout.patch).
export const LAYOUT_PATCH_KEYS = ["tabs", "libGroup", "libFoldersOpen", "libShowArtist", "libShowKey", "libShowLength", "temasThumb", "temasNames", "teamH", "teamW"];

// The most a message may weigh (a song's slides ride in a stage); main
// relays nothing bigger either.
export const MAX_BYTES = 1024 * 1024;

const isObj = (v) => Boolean(v) && typeof v === "object" && !Array.isArray(v);
const isId = (v) => typeof v === "string" && v.length > 0 && v.length <= 200;
const isModule = (v) => typeof v === "string" && canDetach(v);
const isTeamTab = (v) => v === "pedidos" || v === "chat";
const isRow = (v) => isObj(v) && isId(v.id);
const isCount = (v) => Number.isInteger(v) && v >= 0 && v <= 100000;
const isFailure = (v) => isObj(v) && typeof v.cause === "string" && typeof v.retryable === "boolean" && (v.terminal === undefined || typeof v.terminal === "string");
const isProgress = (v) => isObj(v) && (v.error !== undefined ? isFailure(v.error) : isCount(v.done) && isCount(v.total) && v.done <= v.total);
// The pages map: at most 200 PDFs at a time, each id → its progress.
const isPagesMap = (v) => isObj(v) && Object.keys(v).length <= 200 && Object.entries(v).every(([id, p]) => isId(id) && isProgress(p));
// A stage (src/lib/console/stage.js): an id, a kind, a title and, when it
// has them, its slides. A sequence's id names every row it plays, so only
// MAX_BYTES holds it (at 200 characters six files were already refused,
// DEZ-422).
const isOutputPath = (v) => typeof v === "string" && /^\/[A-Za-z]+$/.test(v);
const isStage = (v) => isObj(v) && typeof v.id === "string" && v.id.length > 0 && typeof v.kind === "string" && (v.title === undefined || typeof v.title === "string") && (v.slides === undefined || Array.isArray(v.slides));

// A message as it arrived -> the message (a fresh copy) when it is one of
// the list, sent by `from`'s side; else null.
export function checkMessage(msg, from) {
    if (!isObj(msg) || typeof msg.type !== "string") return null;
    const spec = Object.prototype.hasOwnProperty.call(JANELA_MESSAGES, msg.type) ? JANELA_MESSAGES[msg.type] : null;
    if (!spec || spec.from !== from) return null;
    let copy;
    try {
        const text = JSON.stringify(msg);
        if (text.length > MAX_BYTES) return null;
        copy = JSON.parse(text);
    } catch { return null; }
    return spec.ok(copy) ? copy : null;
}

// -- Transport (a window; nothing here runs under node --test) -------------

const CHANNEL = "keryx-janela";
let channel = null;
const bc = () => {
    if (channel || typeof BroadcastChannel === "undefined") return channel;
    try { channel = new BroadcastChannel(CHANNEL); } catch { channel = null; }
    return channel;
};
const desktop = () => (typeof window !== "undefined" ? window.keryxDesktop?.janela || null : null);

// role: "janela" (a detached page) or "console". Sends one message of the
// list from that side; false when it is not one (nothing is sent).
export function relaySend(role, type, payload = {}) {
    // The checked copy goes: plain data, whatever the payload held.
    const msg = checkMessage({ ...payload, type }, role);
    if (!msg) return false;
    const d = desktop();
    if (d) { d.send({ ...msg, from: role }); return true; }
    const ch = bc();
    if (!ch) return false;
    try { ch.postMessage({ ...msg, from: role }); return true; } catch { return false; }
}

// Listens to what the OTHER side sends, checked: role "console" hears the
// detached pages, role "janela" hears the console. -> unsubscribe.
export function relayListen(role, cb) {
    const other = role === "console" ? "janela" : "console";
    const take = (raw) => {
        if (!raw || raw.from !== other) return;
        const { from, ...msg } = raw;
        const ok = checkMessage(msg, from);
        if (ok) cb(ok);
    };
    const d = desktop();
    if (d) return d.onMessage(take);
    const ch = bc();
    if (!ch) return () => {};
    const on = (e) => take(e.data);
    ch.addEventListener("message", on);
    return () => ch.removeEventListener("message", on);
}
