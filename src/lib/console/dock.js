// The console's arrangement as a tree (Ver › Editar painéis; the
// 2026-10-13 prototype "Disposição do console", model Livre): every module
// of an environment (the culto, the Bíblia) can go anywhere in it. Pure:
// the console renders what fitDock returns and reports drops and splitter
// moves; this module decides what they do. It took over from arrange.js's
// fixed columns.
//
// A dock is { env?, tree, hidden } (env "biblia" for the Bíblia's; absent:
// the culto's):
//   - tree: a node, either
//       a group  { tabs: [moduleId…], active }   modules as tabs, one showing
//       a split  { dir: "row"|"col", children: [node…], sizes: [px|null…] }
//     In a split exactly one child is flexible (size null: it takes what is
//     left); every other one has a size in pixels along the split, as the
//     side columns have today, so widening the window grows the flexible
//     one. Nodes have no ids: a place is a path of child indices from the
//     root ([] is the root), recomputed on every render.
//   - hidden: the modules in the tray (Ver › Editar painéis), in order.
// The player is the one module with a home: while it is not in the tree it
// rides under the Programa (owner's decision 2026-10-13, always visible), so
// it is never in the tray. The Programa, the Prévia and the Setlist are
// never in the tray either: without them the culto cannot run.
import { DEFAULT_ORDER, normalizeOrder } from "./arrange.js";

// The gutter between two children: the splitter is the gap (console.css).
export const GUTTER = 6;
const G = GUTTER;
// The player's slot under the Programa (.pslot 64, two rows since Rodada E1,
// + the gap above it); the Programa's header it replaced paid for most of it.
export const PLAYER_SLOT = 72;
// The player idle (nothing plays) is a 28 px strip (owner 2026-12-08, mockup
// "Auditoria de layout 08/12", G3 = A): its slot with the gap.
export const PLAYER_IDLE_SLOT = 36;
const PX_MIN = 40;
const PX_MAX = 4000;
// A new group's size along its split when nothing better is known.
export const NEW_PX = 320;
// The No ar strip's height in the default dock: its header and one row of
// cards (2026-10-14: one row across the whole window; 108 px since the
// header is 36, Rodada O5).
export const ONAIR_H = 108;
// A panel's header in Confortável (the token panel-head; Compacta passes its
// own as `head`, layout.js panelHead).
export const PANEL_HEAD = 36;
// The Temas card's height under Camadas: its header, a row of theme
// screens, Novo tema and the song's line.
export const TEMAS_H = 220;

// The smallest size each module is usable at, its panel's header included,
// and its environment (env; absent: the culto). The Slides keep a slide's
// lines whole down to 300 px (~33 letters a line); a longer line ends in
// "…" there and never wraps (owner 2026-10-14: the editor's lines stay lines).
export const MODULES = {
    // 260: the default four tabs fit with room (the (+) is in the header
    // since Rodada E1), and a wider row breaks into two lines, so no title
    // is ever cut (owner 2026-10-14).
    lib: { name: "Biblioteca", minW: 260, minH: 160 },
    slides: { name: "Slides", minW: 300, minH: 140 },
    // No header since Rodada E1 (its caption is a pill inside the screen):
    // the 28 px it gave back pay for the player's second row, so the column
    // needs what it did before (172 + PLAYER_SLOT = the old 200 + 44).
    // `noFold`: no chevron in its header (fitDock's `folded`): the Programa
    // and the Prévia are screens, the player a slot.
    programa: { name: "Programa", minW: 320, minH: 172, required: true, noFold: true },
    // `icon`: its glyph beside the name where it is a tab (owner 2026-10-28,
    // P2 = A: the Prévia's viewfinder wherever "Prévia" is written).
    previa: { name: "Prévia", icon: "prev", minW: 220, minH: 200, required: true, noFold: true },
    abas: { name: "Ferramentas", minW: 220, minH: 140 },
    // Never out of reach (the console audit, 2026-10-13).
    setlist: { name: "Setlist", minW: 220, minH: 120, required: true },
    camadas: { name: "Camadas", minW: 280, minH: 120 },
    // The themes, out of Camadas into a card of their own under it (owner
    // 2026-10-14). A save from before it comes with it under Camadas
    // (`below`), not in the tray.
    temas: { name: "Temas", minW: 240, minH: 120, below: "camadas" },
    // The slides of what is on air, whatever the Slides column holds (the
    // Holyrics strip, owner 2026-10-14): a band across the bottom of the
    // window at first. `fold`: while nothing with lyrics is on air it takes
    // no room wherever it is placed alone (fitDock's `gone`).
    // `pinned`: always its band at the bottom of the console (owner
    // 2026-10-14; which band: layout.onairSpan, bandOf): it is never dragged
    // nor moved beside another module, it can only leave for the tray and
    // come back there.
    onair: { name: "No ar", minW: 220, minH: 96, fold: true, pinned: "bottom" },
    // As a module of its own: the panel's header (36) over the slot (64); in
    // a column it comes in at its own height (`size.col`), not half of its
    // neighbour's.
    player: { name: "Player", minW: 280, minH: 100, home: "programa", size: { col: 100 }, noFold: true },
    // The Bíblia (BibleEnv.jsx): the three pickers (the version and the
    // search live in their headers since 2026-10-14; an old save's "Versão
    // e busca" module is dropped by clean); the text; what is on air with
    // Enviar ao ar. None of them folds (owner 2026-10-16: the Bíblia's
    // panels need no chevron).
    books: { name: "Livros", minW: 200, minH: 120, env: "biblia", noFold: true },
    chapters: { name: "Capítulos", minW: 200, minH: 90, env: "biblia", noFold: true },
    verses: { name: "Versículos", minW: 200, minH: 96, env: "biblia", noFold: true },
    reading: { name: "Texto", minW: 360, minH: 200, required: true, env: "biblia", noFold: true },
    air: { name: "No ar", minW: 300, minH: 300, required: true, env: "biblia", noFold: true },
};
export const ENVS = ["culto", "biblia"];
// A module the operator can fold (its header's chevron; layout.folded).
export const canFoldModule = (id) => Boolean(MODULES[id]) && !MODULES[id].noFold;
// A folded module across a row: a strip of this width, its name standing up
// (owner 2026-10-16, Rodada F4, pick A).
export const FOLD_STRIP = 28;
const envOf = (id) => MODULES[id]?.env || "culto";
export const envModules = (env) => Object.keys(MODULES).filter((id) => envOf(id) === env);
export const dockEnv = (d) => (d?.env === "biblia" ? "biblia" : "culto");
// A dock object for an environment (the culto's carries no env).
// `from`: the dock it came from — its Livre | Por % | Exato mode and its
// Travar fora da edição ride along (modeOf).
const make = (env, tree, hidden, from = null) => ({ ...(env === "culto" ? { tree, hidden } : { env, tree, hidden }), ...modeOf(from), ...wasOf(from, hidden) });

// ---------- Where a module in the tray was (owner 2026-11-17) ----------
// A module sent to the tray leaves a note of its place, `was[id]`: the
// modules of the neighbour it sat beside (`near`, the whole sibling node, so
// a column stays a column), the side it was on and its size; or, as a tab,
// the tabs it sat with. returnModule puts it back there, beside the smallest
// node holding those neighbours now, before falling back to the default
// place (the Slides came back over the Prévia instead of as its column).
// Only modules still in the tray keep a note; it rides with the dock.
function wasOf(from, hidden) {
    const w = from?.was;
    if (!w || typeof w !== "object") return {};
    const out = {};
    for (const id of hidden || []) {
        const e = w[id];
        if (!e || !Array.isArray(e.near)) continue;
        const near = e.near.filter((m) => MODULES[m] && m !== id);
        if (!near.length) continue;
        if (e.tab) { out[id] = { near, tab: true }; continue; }
        const px = pxOrNull(e.px);
        const nearPx = pxOrNull(e.nearPx);
        out[id] = { near, side: SIDES.includes(e.side) ? e.side : "left", ...(px !== null ? { px } : nearPx !== null ? { nearPx } : {}) };
    }
    return Object.keys(out).length ? { was: out } : {};
}
const SIDES = ["left", "right", "top", "bottom"];
// The note for `id` in `tree` (null when it has no neighbour).
function placeOf(tree, id) {
    const p = pathOf(tree, id);
    if (!p) return null;
    const own = nodeAt(tree, p);
    if (own.tabs.length > 1) return { near: own.tabs.filter((m) => m !== id), tab: true };
    if (!p.length) return null;
    const parent = nodeAt(tree, p.slice(0, -1));
    const i = p[p.length - 1];
    const row = parent.dir === "row";
    const after = i + 1 < parent.children.length;
    const sib = parent.children[after ? i + 1 : i - 1];
    if (!sib) return null;
    const side = row ? (after ? "left" : "right") : (after ? "top" : "bottom");
    // The split's flexible child: its neighbour's size is what comes back.
    const px = parent.sizes[i];
    return px === null ? { near: leaves(sib), side, nearPx: parent.sizes[after ? i + 1 : i - 1] } : { near: leaves(sib), side, px };
}
// A module that was its split's flexible child takes the rest again, and its
// neighbour the size it had then.
function flexBack(dock, id, was) {
    const p = pathOf(dock.tree, id);
    if (!p?.length) return dock;
    const tree = clone(dock.tree);
    const parent = nodeAt(tree, p.slice(0, -1));
    const i = p[p.length - 1];
    const j = was.side === "left" || was.side === "top" ? i + 1 : i - 1;
    if (!parent.children[j] || parent.dir !== (was.side === "left" || was.side === "right" ? "row" : "col")) return dock;
    if (!leaves(parent.children[j]).some((m) => was.near.includes(m))) return dock;
    parent.sizes = parent.sizes.map((x, k) => (k === i ? null : k === j ? was.nearPx : x === null ? NEW_PX : x));
    return normalizeDock(make(dockEnv(dock), tree, dock.hidden, dock));
}
// The smallest node of `tree` holding every one of `ids` that is there
// (their paths' common start), or null when none is.
function commonPath(tree, ids) {
    const ps = ids.map((m) => pathOf(tree, m)).filter(Boolean);
    if (!ps.length) return null;
    const out = [];
    for (let k = 0; ps.every((q) => k < q.length && q[k] === ps[0][k]); k++) out.push(ps[0][k]);
    return out;
}
export const MODULE_IDS = envModules("culto");

// ---------- Livre | Por % | Exato (owner 2026-10-15, Rodada D; Exato 2026-10-22, Rodada P4-2) ----------
// Editar painéis sizes the panels either freely (pixels, as always) or
// by percent: then the dock keeps `mode: "pct"` and `ref`, the box its sizes
// were made for, and fitDock scales every fixed size by the box on screen
// over `ref` — the proportions survive a smaller window or another monitor
// (minimums and locked heights still win). Splitters snap in PCT_STEP.
// Exato (`mode: "exact"`, with `ref` too) keeps the proportions as WEIGHTS:
// every split carries `weights` (one per child, summing 100) and its open
// children share the room by them, so 33 · 33 · 34 is exactly that at any
// window size, with no 5 % snap and no flexible child taking the rest.
// Minimums, locked heights and folds still win (fitNode); `sizes` stay in
// step with the weights as drawn in `ref` (syncExact), so a structural edit
// or leaving Exato keeps what is on screen.
export const DOCK_MODES = ["free", "pct", "exact"];
export const PCT_STEP = 5;
export const dockMode = (d) => (d?.mode === "pct" || d?.mode === "exact" ? d.mode : "free");
const scaled = (d) => d?.mode === "pct" || d?.mode === "exact";
const okRef = (r) => Number.isFinite(r?.w) && Number.isFinite(r?.h) && r.w > 0 && r.h > 0;
// The fields a dock carries over (make): its mode (nothing in free mode)
// and its lock.
function modeOf(d) {
    const lock = d?.lock === true ? { lock: true } : {};
    if (!scaled(d)) return lock;
    return { mode: d.mode, ...(okRef(d.ref) ? { ref: { w: Math.round(d.ref.w), h: Math.round(d.ref.h) } } : {}), ...lock };
}

// ---------- Travar fora da edição (owner 2026-10-22, Rodada P4-1 = A) ----------
// One switch per environment (the culto's dock, the Bíblia's): while it is on
// and the arrangement is not being edited, the splitters are inert (Dock.jsx
// draws plain gaps: no drag, no arrow keys, no double click). The flag rides
// on the dock (`lock: true`) beside its mode, so it survives normalizeDock,
// the named arrangements and the tier docks (layout.js switchTier carries
// it to the tier that comes in).
export const dockLocked = (d) => d?.lock === true;
export function setDockLock(dock, on) {
    if (!dock?.tree || dockLocked(dock) === Boolean(on)) return dock;
    const { lock: _l, ...rest } = dock; // eslint-disable-line no-unused-vars
    return on ? { ...rest, lock: true } : rest;
}
// `dock` with the lock of `from` (a named arrangement or another tier's
// dock coming in keeps the environment's switch as it is).
export const withLockOf = (dock, from) => (dock?.tree ? setDockLock(dock, dockLocked(from)) : dock);

// Every fixed size times kx across a row, ky down a column.
function scaleTree(node, kx, ky) {
    if (!isSplit(node)) return node;
    const k = node.dir === "row" ? kx : ky;
    return { ...node, sizes: node.sizes.map((s) => (s === null ? null : Math.round(s * k))), children: node.children.map((c) => scaleTree(c, kx, ky)) };
}
// The tree as it is drawn in a w × h box (pct and exact modes); the tree itself otherwise.
const treeFor = (d, w, h) => (scaled(d) && okRef(d.ref) && w > 0 && h > 0 ? scaleTree(d.tree, w / d.ref.w, h / d.ref.h) : d?.tree);
// A pct (or exact) dock made for the w × h box on screen (its sizes are
// what is drawn there), so a splitter's pixels apply to it as they are.
export function rebaseDock(dock, w, h) {
    if (!scaled(dock) || !dock.tree || !(w > 0 && h > 0)) return dock;
    return { ...dock, tree: treeFor(dock, w, h), ref: { w: Math.round(w), h: Math.round(h) } };
}
// Livre ↔ Por % ↔ Exato: what is on screen stays as it is, only how it
// follows the box changes. `frame`: what fitDock draws now in that box (its
// sizes become the weights going into Exato, and the pixels coming out).
export function setDockMode(dock, mode, w, h, frame = null) {
    if (!dock?.tree || !(w > 0 && h > 0) || dockMode(dock) === dockMode({ mode })) return dock;
    const fr = frame || fitDock(dock, w, h);
    const now = dock.mode === "exact" ? { ...dock, tree: drawnTree(dock.tree, fr) } : rebaseDock(dock, w, h);
    const ref = { w: Math.round(w), h: Math.round(h) };
    if (mode === "exact") return normalizeDock({ ...now, mode: "exact", ref, tree: weighedTree(now.tree, fr) });
    const tree = stripWeights(now.tree);
    if (mode === "pct") return { ...now, tree, mode: "pct", ref };
    const { mode: _m, ref: _r, ...free } = now; // eslint-disable-line no-unused-vars
    return { ...free, tree };
}
// px along a split of `total` px, snapped to the nearest step of PCT_STEP %
// (never 0 % or 100 %).
export function snapPct(px, total, step = PCT_STEP) {
    if (!(total > 0) || !Number.isFinite(px)) return px;
    const p = Math.min(100 - step, Math.max(step, Math.round((px / total) * 100 / step) * step));
    return Math.round((p / 100) * total);
}

// The weights of a split, one per child, or null when it has none that fit.
const okWeights = (node) => (isSplit(node) && Array.isArray(node.weights) && node.weights.length === node.children.length && node.weights.every((x) => Number.isFinite(x) && x > 0) ? node.weights : null);
// Numbers made a split's weights: in proportion, summing 100, two decimals.
export function toWeights(list) {
    const xs = (list || []).map((x) => (Number.isFinite(x) && x > 0 ? x : 0));
    const sum = xs.reduce((a, b) => a + b, 0);
    if (!(sum > 0)) return xs.map(() => Math.round(10000 / Math.max(1, xs.length)) / 100);
    return xs.map((x) => Math.round(Math.max(0.01, (x / sum) * 100) * 100) / 100);
}
function stripWeights(node) {
    if (!isSplit(node)) return node;
    const { weights: _w, ...rest } = node; // eslint-disable-line no-unused-vars
    return { ...rest, children: node.children.map(stripWeights) };
}
// The tree with every split's fixed sizes as `frame` draws them (leaving
// Exato: the pixels on screen become the dock's).
function drawnTree(tree, frame) {
    const t = stripWeights(clone(tree));
    const walk = (f) => {
        if (f?.kind !== "split") return;
        const node = nodeAt(t, f.path);
        if (!isSplit(node)) return;
        for (const ch of f.children) {
            if (ch.at.length === 1 && !ch.gone && node.sizes[ch.at[0]] !== null) node.sizes[ch.at[0]] = pxOrNull(ch.size) ?? node.sizes[ch.at[0]];
            walk(ch.frame);
        }
    };
    walk(frame);
    return t;
}
// The tree with weights from what `frame` draws (going into Exato): each
// split's children in proportion to their size on screen; one not drawn on
// its own (joined as tabs, gone) by its size in the dock. A split the frame
// does not draw gets its weights from its sizes (syncExact).
function weighedTree(tree, frame) {
    const t = stripWeights(clone(tree));
    const walk = (f) => {
        if (f?.kind !== "split") return;
        const node = nodeAt(t, f.path);
        if (!isSplit(node)) return;
        const px = node.sizes.map((s) => s ?? NEW_PX);
        for (const ch of f.children) {
            if (ch.at.length === 1 && !ch.gone && ch.size > 0) px[ch.at[0]] = ch.size;
            else if (!ch.gone) ch.at.forEach((i) => { px[i] = ch.size / ch.at.length; });
            walk(ch.frame);
        }
        node.weights = toWeights(px);
    };
    walk(frame);
    return t;
}
// Room shared by weights (Exato), each child kept at its minimum at least:
// a child whose share would be under its minimum takes the minimum, and the
// others share what is left, by their weights.
export function allocateWeights(weights, mins, avail) {
    const out = weights.map(() => 0);
    let open = weights.map((_, i) => i);
    let room = avail;
    while (open.length) {
        const sum = open.reduce((a, i) => a + Math.max(0, weights[i]), 0);
        const share = (i) => (sum > 0 ? (room * Math.max(0, weights[i])) / sum : room / open.length);
        const under = open.filter((i) => share(i) < mins[i]);
        if (!under.length) { open.forEach((i) => { out[i] = share(i); }); break; }
        under.forEach((i) => { out[i] = mins[i]; room -= mins[i]; });
        open = open.filter((i) => !under.includes(i));
    }
    return out;
}
// An exact dock's splits made whole: a split without weights that fit (a
// structural edit, a save from before) takes them from its sizes as drawn
// in `ref`; then every fixed size follows the weights there.
function syncExact(tree, ref) {
    const box = okRef(ref) ? ref : { w: 1908, h: 900 };
    const t = clone(tree);
    const ctx = contextOf(t);
    const walk = (node, w, h) => {
        if (!isSplit(node)) return;
        const row = node.dir === "row";
        const avail = Math.max(0, (row ? w : h) - G * (node.children.length - 1));
        const mins = node.children.map((c) => minSize(c, row, ctx));
        if (!okWeights(node)) node.weights = toWeights(allocate(node.sizes, mins, avail));
        const px = allocateWeights(node.weights, mins, avail);
        node.sizes = node.sizes.map((s, i) => (s === null ? null : pxOrNull(px[i]) ?? PX_MIN));
        node.children.forEach((c, i) => walk(c, row ? px[i] : w, row ? h : px[i]));
    };
    walk(t, box.w, box.h);
    return t;
}
// The weights of the split at `path` set to `list` (Editar painéis's
// 50 · 50, 33 · 33 · 34, 25 · 50 · 25, or what was typed): one number per
// child, in proportion. An exact dock only, and only a list as long as the
// split's children.
export function setSplitWeights(dock, path, list) {
    const d = normalizeDock(dock);
    if (d.mode !== "exact") return d;
    const tree = clone(d.tree);
    const sp = nodeAt(tree, path);
    if (!isSplit(sp) || !Array.isArray(list) || list.length !== sp.children.length || !list.every((x) => Number.isFinite(x) && x > 0)) return d;
    sp.weights = toWeights(list);
    return normalizeDock(make(dockEnv(d), tree, d.hidden, d));
}
// The one-click splits of the banner, by how many children a split has.
export const WEIGHT_PRESETS = [[50, 50], [33, 33, 34], [25, 50, 25]];
export const presetsForSplit = (n) => WEIGHT_PRESETS.filter((p) => p.length === n);
// A split's weights written for a person, one decimal at most: "33 · 33 · 34".
export const weightsLabel = (list) => (list || []).map((x) => String(Math.round(x * 10) / 10).replace(".", ",")).join(" · ");
// What the operator typed ("33 33 34", "33,5 · 66,5", "1/2") as numbers;
// null when it is not one positive number per child.
export function parseWeights(text, n) {
    const xs = String(text ?? "").replace(/(\d),(\d)/g, "$1.$2").split(/[^\d.]+/).filter(Boolean).map(Number);
    return xs.length === n && xs.every((x) => Number.isFinite(x) && x > 0) ? xs : null;
}
// A splitter of an exact split (Dock.jsx): the gap between the children
// `a` and `b` of the split frame `f` (indices into f.children, both open)
// moved so `a` is `px` along the split. Only those two trade weight, each
// kept at its minimum; `step`: what the weights round to (a drag and the
// arrows: whole %; 0: as typed).
export function resizeExact(dock, f, a, b, px, step = 1) {
    const d = normalizeDock(dock);
    const sp = nodeAt(d.tree, f?.path);
    const ca = f?.children?.[a];
    const cb = f?.children?.[b];
    if (d.mode !== "exact" || !okWeights(sp) || !ca || !cb || !(f.room > 0) || !(f.wsum > 0) || !Number.isFinite(px)) return d;
    const wOf = (ch) => ch.at.reduce((s, i) => s + sp.weights[i], 0);
    const pair = wOf(ca) + wOf(cb);
    const k = f.wsum / f.room;
    const lo = ca.min * k;
    const hi = pair - cb.min * k;
    if (hi < lo) return d;
    const r = (x) => (step > 0 ? Math.round(x / step) * step : x);
    const wa = Math.min(hi, Math.max(lo, r(px * k)));
    const tree = clone(d.tree);
    const node = nodeAt(tree, f.path);
    const spread = (ch, total) => { const was = wOf(ch); ch.at.forEach((i) => { node.weights[i] = (sp.weights[i] / was) * total; }); };
    spread(ca, wa);
    spread(cb, pair - wa);
    node.weights = toWeights(node.weights);
    return normalizeDock(make(dockEnv(d), tree, d.hidden, d));
}
// A splitter's double click in Exato: the two sides of the gap share their
// weight evenly.
export function evenExact(dock, f, a, b) {
    const ca = f?.children?.[a];
    const cb = f?.children?.[b];
    if (!ca || !cb || !(f.wsum > 0)) return normalizeDock(dock);
    const share = (ca.weight + cb.weight) / 2;
    return resizeExact(dock, f, a, b, (share * f.room) / f.wsum, 0);
}
export const ZONES = ["center", "left", "right", "top", "bottom"];

export const isGroup = (n) => Boolean(n) && Array.isArray(n.tabs);
export const isSplit = (n) => Boolean(n) && Array.isArray(n.children);
export const group = (tabs, active = tabs[0]) => ({ tabs: [...tabs], active });
export const split = (dir, children, sizes) => ({ dir, children, sizes });
const clone = (x) => JSON.parse(JSON.stringify(x));
const pxOrNull = (v) => (Number.isFinite(v) && v > 0 ? Math.min(PX_MAX, Math.max(PX_MIN, Math.round(v))) : null);

// The modules in a node, in order (tabs left to right, children in order).
export function leaves(node) {
    if (isGroup(node)) return [...node.tabs];
    if (isSplit(node)) return node.children.flatMap(leaves);
    return [];
}

export function nodeAt(tree, path) {
    let n = tree;
    for (const i of path || []) {
        if (!isSplit(n)) return null;
        n = n.children[i];
    }
    return n || null;
}

// The path of the group holding a module, or null.
export function pathOf(tree, id, path = []) {
    if (isGroup(tree)) return tree.tabs.includes(id) ? path : null;
    if (!isSplit(tree)) return null;
    for (let i = 0; i < tree.children.length; i++) {
        const p = pathOf(tree.children[i], id, [...path, i]);
        if (p) return p;
    }
    return null;
}

// A path as a key (Dock.jsx's cells, the tab shown in a joined group).
export const pathKey = (path) => JSON.stringify(path);
const firstGroupPath = (node, path = []) => (isSplit(node) ? firstGroupPath(node.children[0], [...path, 0]) : path);

// One flexible child per split: the one holding the Programa when there is a
// choice, else the largest (none flexible) or the first (several).
function withOneFlex(sp) {
    const sizes = [...sp.sizes];
    const prog = sp.children.findIndex((c) => leaves(c).includes("programa"));
    const flex = sizes.map((s, i) => (s === null ? i : -1)).filter((i) => i >= 0);
    let keep;
    if (flex.length === 1) return sp;
    if (flex.length === 0) keep = prog >= 0 ? prog : sizes.indexOf(Math.max(...sizes));
    else keep = flex.includes(prog) ? prog : flex[0];
    return { ...sp, sizes: sizes.map((s, i) => (i === keep ? null : s === null ? NEW_PX : s)) };
}

// A saved node made safe: unknown and repeated modules go, empty groups go,
// a split of one becomes its child, a split inside a split of the same
// direction merges into it.
function clean(node, seen, env) {
    if (isGroup(node)) {
        const tabs = [];
        for (const id of node.tabs) {
            if (MODULES[id] && envOf(id) === env && !seen.has(id)) { seen.add(id); tabs.push(id); }
        }
        if (!tabs.length) return null;
        return group(tabs, tabs.includes(node.active) ? node.active : tabs[0]);
    }
    if (!isSplit(node)) return null;
    const dir = node.dir === "col" ? "col" : "row";
    const kids = [];
    const sizes = [];
    // Exato's weights ride along (a child that leaves takes its own; a
    // merged split's children share their slot's), when the split has them.
    const ws = okWeights(node);
    const weights = [];
    node.children.forEach((c, i) => {
        const k = clean(c, seen, env);
        if (!k) return;
        const s = pxOrNull(Array.isArray(node.sizes) ? node.sizes[i] : null);
        if (isSplit(k) && k.dir === dir) {
            // The merged split's flexible child takes the slot's size when
            // the slot had one (what is left of it after its siblings).
            const fixed = k.sizes.reduce((a, x) => a + (x ?? 0), 0) + G * (k.children.length - 1);
            const kw = okWeights(k);
            const ksum = kw ? kw.reduce((a, x) => a + x, 0) : 0;
            k.children.forEach((cc, j) => {
                kids.push(cc);
                sizes.push(k.sizes[j] === null && s !== null ? pxOrNull(s - fixed) ?? PX_MIN : k.sizes[j]);
                weights.push(ws && kw ? (ws[i] * kw[j]) / ksum : null);
            });
        } else {
            kids.push(k);
            sizes.push(s);
            weights.push(ws ? ws[i] : null);
        }
    });
    if (!kids.length) return null;
    if (kids.length === 1) return kids[0];
    const sp = withOneFlex({ dir, children: kids, sizes });
    return weights.every((x) => x !== null) ? { ...sp, weights: toWeights(weights) } : sp;
}

// A required module that is missing comes back at the right of the console.
function addBeside(tree, id) {
    if (!tree) return group([id]);
    if (isSplit(tree) && tree.dir === "row") return withOneFlex({ ...tree, children: [...tree.children, group([id])], sizes: [...tree.sizes, NEW_PX] });
    return split("row", [tree, group([id])], [null, NEW_PX]);
}

// A new group under the group at `path`: in its column when it is in one
// (the column gives the new one its height from its flexible child), else
// the two become a column in the group's place.
function insertBelow(tree, path, id) {
    const size = MODULES[id].below === "camadas" ? TEMAS_H : NEW_PX;
    const parentPath = path.slice(0, -1);
    const parent = path.length ? nodeAt(tree, parentPath) : null;
    const t = clone(tree);
    if (parent && parent.dir === "col") {
        const p = nodeAt(t, parentPath);
        const i = path[path.length - 1];
        p.children.splice(i + 1, 0, group([id]));
        p.sizes.splice(i + 1, 0, size);
        return t;
    }
    const wrapped = split("col", [nodeAt(t, path), group([id])], [null, size]);
    if (!path.length) return wrapped;
    const p = nodeAt(t, parentPath);
    p.children[path[path.length - 1]] = wrapped;
    return t;
}

// A saved dock made safe. Every module ends up in exactly one place: the
// tree, the tray, or (the player) its home.
export function normalizeDock(saved) {
    const env = dockEnv(saved);
    const ids = envModules(env);
    const seen = new Set();
    let tree = clean(saved?.tree, seen, env);
    for (const id of ids) {
        if (MODULES[id].required && !seen.has(id)) { tree = addBeside(tree, id); seen.add(id); }
    }
    const trayable = (id) => ids.includes(id) && !MODULES[id].required && !MODULES[id].home && !seen.has(id);
    const savedHidden = Array.isArray(saved?.hidden) ? saved.hidden : [];
    // A module the save does not know that belongs under another (Temas
    // under Camadas) comes in there when that one is on screen.
    for (const id of ids) {
        const host = MODULES[id].below;
        if (!host || seen.has(id) || savedHidden.includes(id) || !tree || !pathOf(tree, host)) continue;
        const at = pathOf(tree, host);
        const hostGroup = nodeAt(tree, at);
        // Camadas among other tabs: Temas joins them as one more tab.
        if (hostGroup.tabs.length > 1) {
            tree = clone(tree);
            const gr = nodeAt(tree, at);
            gr.tabs.splice(gr.tabs.indexOf(host) + 1, 0, id);
        } else tree = insertBelow(tree, at, id);
        seen.add(id);
    }
    // A pinned module somewhere else (a save from before, a tab beside
    // Camadas) goes back to a band at the bottom (either one is kept).
    for (const id of ids) {
        if (MODULES[id].pinned !== "bottom" || !tree || !seen.has(id) || bandOf(tree, id)) continue;
        tree = withBand(tree, id, env);
    }
    const hidden = [];
    for (const id of savedHidden) if (trayable(id) && !hidden.includes(id)) hidden.push(id);
    // A module the save does not know (a newer KERYX) starts in the tray.
    for (const id of ids) if (trayable(id) && !hidden.includes(id)) hidden.push(id);
    // Exato keeps every split's weights whole; the other modes have none.
    if (tree) tree = saved?.mode === "exact" ? syncExact(tree, saved.ref) : stripWeights(tree);
    return make(env, tree, hidden, saved);
}

// The band the No ar strip lives in (layout.onairSpan; owner 2026-10-14):
//   "columns"  under the Biblioteca, the Slides and the centre, with the
//              Setlist's column running to the bottom beside it (the default);
//   "window"   under every column, edge to edge.
// In the tree: "window" is a module alone in the last child of a column at
// the root; "columns" the same at the end of a column that is a child of the
// root row (the Setlist's column being another child of that row).
export const ONAIR_SPANS = ["columns", "window"];
export const onairSpanOf = (v) => (ONAIR_SPANS.includes(v) ? v : "columns");
const isBand = (node, id) => isGroup(node) && node.tabs.length === 1 && node.tabs[0] === id;
const endsWithBand = (node, id) => isSplit(node) && node.dir === "col" && isBand(node.children[node.children.length - 1], id);
// Where a pinned module sits now: "window", "columns", or null (elsewhere).
export function bandOf(tree, id) {
    if (!isSplit(tree)) return null;
    if (endsWithBand(tree, id)) return "window";
    if (tree.dir === "row" && tree.children.some((c) => endsWithBand(c, id))) return "columns";
    return null;
}

// The tree with `id` (out of wherever it was) in the band of `span`. For
// "columns" the root must be a row with the Setlist's column as one child
// and the others beside it: those go over the strip in a column, the
// Setlist's keeps its width to the bottom. Otherwise the band crosses the
// window.
function withBand(tree, id, env, span = "columns") {
    const rest = clone(tree);
    strip(rest, [id]);
    const kept = clean(rest, new Set(), env);
    if (!kept) return group([id]);
    const windowBand = () => clean(split("col", [kept, group([id])], [null, ONAIR_H]), new Set(), env);
    if (onairSpanOf(span) !== "columns" || !isSplit(kept) || kept.dir !== "row" || kept.children.length < 2) return windowBand();
    const si = kept.children.findIndex((c) => leaves(c).includes("setlist"));
    if (si < 0) return windowBand();
    const others = kept.children.filter((_, i) => i !== si);
    const otherSizes = kept.sizes.filter((_, i) => i !== si);
    const over = others.length === 1 ? others[0] : withOneFlex(split("row", others, otherSizes));
    const band = split("col", [over, group([id])], [null, ONAIR_H]);
    const sideSize = kept.sizes[si] ?? 320;
    const row = si === 0 ? split("row", [kept.children[si], band], [sideSize, null]) : split("row", [band, kept.children[si]], [null, sideSize]);
    return clean(row, new Set(), env);
}

// The strip to the band of `span` (Editar painéis › No ar): the dock
// otherwise as it is; in the tray it stays there.
export function moveBand(dock, span) {
    const d = normalizeDock(dock);
    if (!pathOf(d.tree, "onair") || bandOf(d.tree, "onair") === onairSpanOf(span)) return d;
    return normalizeDock(make(dockEnv(d), withBand(d.tree, "onair", dockEnv(d), span), d.hidden, d));
}

export const isPinned = (id) => Boolean(MODULES[id]?.pinned);

// The default arrangement under the wide tier (owner 2026-12-08, mockup
// "Auditoria de layout 08/12", G1 = A; audit L2, L5). Until then the Setlist
// — the map of the service — was a box beside a small Prévia (5 rows at
// 1240 × 800, 3 on a notebook); now it has the column at the right, as in the
// wide console:
//   medium  Slides | Programa over (Prévia | Biblioteca) | Setlist. The
//           Slides keep the whole height; the Biblioteca, reached by the
//           search during a service, sits beside the Prévia;
//   narrow  Biblioteca over Slides | Programa over Prévia | Setlist. There
//           is no room for a band of two: the two screens are the same size,
//           as wide as the height lets both be.
// The centre is as wide as its screens can use (design audit C-51): at
// medium what is left widens the Slides (never a width of their own an old
// layout gave them), at narrow the Setlist. The old column order
// (layout.order, stacks.side) is the wide console's; here only the
// Biblioteca-over-Slides order (stacks.source) is read.
const SMALL_SETLIST_W = 260;
function smallArrangement({ width, height, narrow, hidden, pair, libW, slidesW }) {
    const cols = [];
    const sizes = [];
    // Two 16:9 screens and the player down a column of `h`: the widest both fit.
    const twoScreens = (h) => ((h - G - PLAYER_SLOT) * 16) / 9 / 2;
    if (narrow) {
        const left = pair.length ? slidesW + G : 0;
        const centre = Math.max(MODULES.programa.minW, Math.min(width - left - MODULES.setlist.minW - G, Math.floor(twoScreens(height))));
        if (pair.length) {
            cols.push(pair.length === 1 ? group(pair) : split("col", pair.map((m) => group([m])), [Math.max(PX_MIN, Math.round((height - G) * (pair[0] === "lib" ? 0.44 : 0.56))), null]));
            sizes.push(slidesW);
        }
        cols.push(split("col", [group(["programa"]), group(["previa"])], [null, Math.max(MODULES.previa.minH, Math.round((centre * 9) / 16))]));
        sizes.push(null);
        cols.push(group(["setlist"]));
        sizes.push(Math.max(MODULES.setlist.minW, width - left - centre - G));
    } else {
        // The band under the Programa: the Prévia and, beside it, the Biblioteca.
        const beside = hidden.lib ? 0 : libW + G;
        const room = width - (hidden.slides ? 0 : slidesW + G) - SMALL_SETLIST_W - G;
        // The centre whose Programa and band use its whole width at this height.
        const balanced = Math.round(twoScreens(height) + beside / 2);
        let centre = room;
        if (!hidden.slides && slidesW === 300) {
            const fill = Math.max(MODULES.programa.minW, beside + MODULES.previa.minW, balanced);
            if (fill < room) { slidesW += room - fill; centre = fill; }
        }
        const prevW = Math.max(MODULES.previa.minW, Math.min(900, Math.min(centre, balanced) - beside));
        const bottomH = Math.max(MODULES.previa.minH, Math.round((prevW * 9) / 16));
        const band = hidden.lib ? group(["previa"]) : split("row", [group(["previa"]), group(["lib"])], [prevW, null]);
        if (!hidden.slides) { cols.push(group(["slides"])); sizes.push(slidesW); }
        cols.push(split("col", [group(["programa"]), band], [null, bottomH]));
        sizes.push(null);
        cols.push(group(["setlist"]));
        sizes.push(SMALL_SETLIST_W);
    }
    const tray = [...["lib", "slides"].filter((id) => hidden[id]), "camadas", "temas", "abas", "onair"];
    return normalizeDock({ tree: split("row", cols, sizes), hidden: tray });
}

// The wide console on a big monitor (owner 2026-12-08, mockup "Auditoria de
// layout 08/12" round 2, J6 = B): from STACK_W of the console's grid (a
// 1920 × 1080 monitor) the Programa does not need a third of the screen — the
// operator sees the air on the projector — so the centre is the Programa over
// a Prévia of the same size, as wide as two 16:9 screens fit the height, and
// the Ferramentas panel (Pedidos, Chat, Notas) takes a column of its own beside it, with
// what is left. Only the default: a dock the operator arranged keeps its
// shape, and Padrão / Restaurar bring this one.
export const STACK_W = 1780;
const PAINEL_COL_W = 300;

// The dock that matches the console before Editar painéis became a tree,
// from the layout saved then (the column order, the order of the stacked
// cards, the hidden modules, the sizes) and, as the console did then, the
// width it is shown at (`tier`, layout.js tierFor):
//   wide    the four columns of the 2026-10-13 console audit, the No ar
//           strip under all of them, edge to edge (2026-10-14);
//   medium, narrow   `smallArrangement`, below (Camadas, Temas, the Ferramentas panel
//           and No ar in the tray).
// `width`, `height`: the console's grid, to turn the Prévia's percentage
// and a stacked column into pixels.
export function fromArrangement(layout = {}, { width = 1908, height = 900, tier = "wide", onairSpan = "columns", stack: stackOpt = width >= STACK_W } = {}) {
    const hidden = layout?.hidden || {};
    const px = (k, d) => pxOrNull(layout?.[k]) ?? d;
    const libW = px("libW", 260);
    let slidesW = px("slidesW", 300);
    const rightW = px("rightW", 320);
    const camadasH = px("camadasH", 280);
    const wide = tier !== "medium" && tier !== "narrow";
    const narrow = tier === "narrow";
    // Narrow: the Biblioteca and the Slides share a column, in the stack's order.
    const pair = normalizeOrder(layout?.stacks?.source, ["lib", "slides"]).filter((id) => !hidden[id]);
    if (!wide) return smallArrangement({ width, height, narrow, hidden, pair, libW, slidesW });
    let centre = width - (wide ? rightW + G : 0);
    const slidesShown = narrow ? pair.length > 0 : !hidden.slides;
    if (narrow) { if (pair.length) centre -= slidesW + G; }
    else {
        if (!hidden.lib) centre -= libW + G;
        if (!hidden.slides) centre -= slidesW + G;
    }
    // Stacked (J6): the centre as wide as two 16:9 screens and the player fit
    // the height, never past what the Ferramentas panel's column leaves; the Ferramentas panel takes
    // the rest. The Programa keeps its size when the No ar strip comes: the
    // Prévia under it gives the room.
    const stacked = wide && stackOpt;
    let stackW = 0;
    if (stacked) {
        const fit = Math.floor(((height - G - PLAYER_SLOT) * 16) / 9 / 2);
        stackW = Math.max(MODULES.programa.minW, Math.min(fit, centre - PAINEL_COL_W - G));
    }
    const pct = Number.isFinite(layout?.prevPct) ? layout.prevPct : 44;
    const prevW = Math.round(Math.min(900, Math.max(MODULES.previa.minW, (centre * pct) / 100)));
    // The bottom band is as tall as the Prévia's 16:9 screen: it has no
    // header nor Enviar ao ar since 2026-10-14 (the 84 px they took left an
    // empty band under it and squeezed the Programa; design audit C-51).
    // What the Programa cannot use comes back to it (fitDock, programaNatural).
    const bottomH = Math.max(MODULES.previa.minH, Math.round((prevW * 9) / 16));
    // Medium and narrow (the No ar strip in the tray, so the Programa's
    // height never changes during a service): the Slides start wider by what
    // the Programa's 16:9 cannot use at this height (design audit C-51), so
    // the centre is as wide as its screen; the Prévia keeps its width and
    // the Setlist beside it gives the room, down to its minimum. Never over a
    // width of its own an old layout gave the Slides (layout.js keeps the
    // default 300 in every layout; nothing writes another since the dock).
    // The wide console keeps its columns: there the strip comes and goes
    // with the lyrics, and the columns would move with it.
    if (!wide && slidesShown && slidesW === 300) {
        const fill = Math.max(MODULES.programa.minW, prevW + G + MODULES.setlist.minW, programaNatural(true, 0, height - bottomH - G));
        if (fill < centre) { slidesW += Math.round(centre - fill); centre = fill; }
    }
    const band = split("row", [group(["previa"]), group([wide ? "abas" : "setlist"])], [prevW, null]);
    const live = stacked
        ? split("col", [group(["programa"]), group(["previa"])], [Math.round((stackW * 9) / 16) + PLAYER_SLOT, null])
        : split("col", [group(["programa"]), band], [null, bottomH]);
    // Camadas over the Setlist (or under it), Camadas with its own height and
    // Temas, a card of its own, right under it (owner 2026-10-14).
    const stack = normalizeOrder(layout?.stacks?.side, ["camadas", "roteiro"]).filter((id) => id !== "camadas" || !hidden.camadas)
        .flatMap((id) => (id === "camadas" ? ["camadas", "temas"] : [id]));
    const side = split("col", stack.map((id) => group([id === "roteiro" ? "setlist" : id])), stack.map((id) => (id === "camadas" ? camadasH : id === "temas" ? TEMAS_H : null)));
    const cols = [];
    const sizes = [];
    let pairDone = false;
    for (const id of normalizeOrder(layout?.order?.culto, DEFAULT_ORDER.culto)) {
        if (id === "live") {
            if (stacked) { cols.push(live, group(["abas"])); sizes.push(stackW, null); }
            else { cols.push(live); sizes.push(null); }
        }
        else if (id === "side") { if (wide) { cols.push(side); sizes.push(rightW); } }
        else if (narrow) {
            if (pairDone || !pair.length) continue;
            pairDone = true;
            cols.push(pair.length === 1 ? group(pair) : split("col", pair.map((m) => group([m])), [Math.max(PX_MIN, Math.round((height - G) / 2)), null]));
            sizes.push(slidesW);
        }
        else if (!hidden[id]) { cols.push(group([id])); sizes.push(id === "lib" ? libW : slidesW); }
    }
    const tray = ["lib", "slides", "camadas", "onair"].filter((id) => hidden[id]);
    // Temas goes where Camadas goes: in the tray it rides in Camadas' drawer.
    if (hidden.camadas) tray.splice(tray.indexOf("camadas") + 1, 0, "temas");
    if (!wide) tray.push("camadas", "temas", "abas", "onair");
    const row = split("row", cols, sizes);
    // Wide: the No ar strip in its band (onairSpan): under the columns beside
    // the Setlist's, or under every column (withBand decides, and falls back).
    const tree = wide && !hidden.onair ? withBand(row, "onair", "culto", onairSpan) : row;
    return normalizeDock({ tree, hidden: tray });
}

// The Bíblia's dock from the columns it had before (2026-10-12: Livro ·
// Capítulo · Versículo stacked on the left under the version and search,
// the text, No ar), with their saved order and widths.
export function fromBibleArrangement(layout = {}) {
    const px = (k, d) => pxOrNull(layout?.[k]) ?? d;
    const HEIGHT = { books: 320, chapters: 200, verses: null };
    const stack = normalizeOrder(layout?.stacks?.picker, ["books", "chapters", "verses"]);
    // The last picker takes the rest of the column; the others their height.
    const sizes = stack.map((id, i) => (i === stack.length - 1 ? null : HEIGHT[id] ?? 200));
    const picker = split("col", stack.map((id) => group([id])), sizes);
    const cols = [];
    const widths = [];
    for (const id of normalizeOrder(layout?.order?.biblia, DEFAULT_ORDER.biblia)) {
        if (id === "picker") { cols.push(picker); widths.push(px("bibleSelW", 300)); }
        else if (id === "reading") { cols.push(group(["reading"])); widths.push(null); }
        else if (id === "air") { cols.push(group(["air"])); widths.push(px("bibleAirW", 400)); }
    }
    return normalizeDock({ env: "biblia", tree: split("row", cols, widths), hidden: [] });
}

export const defaultDock = (opts) => (opts?.env === "biblia" ? fromBibleArrangement({}) : fromArrangement({}, opts));

// ---------- changes (each returns a new, normalized dock) ----------

function strip(node, mods) {
    if (isGroup(node)) node.tabs = node.tabs.filter((m) => !mods.includes(m));
    else if (isSplit(node)) node.children.forEach((c) => strip(c, mods));
}

// Modules moved to a place:
//   { kind: "group", path, zone }  zone "center": as tabs of that group;
//                                  "left"/"right"/"top"/"bottom": a new group
//                                  on that side, splitting the space;
//   { kind: "edge", zone }         a band along that side of the whole
//                                  console ("left"/"right"/"top"/"bottom");
//   { kind: "tray" }               out of the console (never a required
//                                  module; the player goes home instead);
//   { kind: "home" }               the player back under the Programa.
// Beside a fixed neighbour the new group takes half of its size (each kept
// at its minimum at least); beside the flexible one, or when a new split is
// made, it gets `px`. share: false gives it `px` and leaves the neighbour be.
export function moveModules(dock, mods, target, { px = NEW_PX, share = true } = {}) {
    const d = normalizeDock(dock);
    const list = (mods || []).filter((m, i, a) => MODULES[m] && a.indexOf(m) === i);
    if (!list.length || !target) return d;
    // A pinned module only leaves for the tray (returnModule brings it back);
    // nothing joins it or goes beside it.
    if (target.kind !== "tray" && list.some(isPinned)) return d;
    if (target.kind === "group" && (nodeAt(d.tree, target.path)?.tabs || []).some(isPinned)) return d;
    if (target.kind === "tray" || target.kind === "home") {
        if (list.some((m) => MODULES[m].required)) return d;
        if (target.kind === "home" && list.some((m) => !MODULES[m].home)) return d;
        const tree = clone(d.tree);
        const was = { ...(d.was || {}) };
        if (target.kind === "tray") for (const m of list) { const at = placeOf(d.tree, m); if (at) was[m] = at; }
        strip(tree, list);
        return normalizeDock(make(dockEnv(d), tree, [...d.hidden, ...list.filter((m) => !MODULES[m].home)], { ...d, was }));
    }
    if (target.kind === "edge") {
        const zone = ZONES.includes(target.zone) && target.zone !== "center" ? target.zone : "bottom";
        const axis = zone === "left" || zone === "right" ? "row" : "col";
        const before = zone === "left" || zone === "top";
        const tree = clone(d.tree);
        strip(tree, list);
        const fresh = group(list);
        const size = pxOrNull(px) ?? NEW_PX;
        const next = split(axis, before ? [fresh, tree] : [tree, fresh], before ? [size, null] : [null, size]);
        return normalizeDock(make(dockEnv(d), next, d.hidden.filter((m) => !list.includes(m)), d));
    }
    // { kind: "node", path, zone }: beside any node (a whole column), never "center".
    if (target.kind !== "group" && target.kind !== "node") return d;
    const tg = nodeAt(d.tree, target.path);
    if (target.kind === "group" ? !isGroup(tg) : !tg) return d;
    const zone = ZONES.includes(target.zone) ? target.zone : "center";
    if (target.kind === "node" && (zone === "center" || leaves(tg).some((m) => list.includes(m)))) return d;
    const rest = isGroup(tg) ? tg.tabs.filter((m) => !list.includes(m)) : [];
    // Onto the group it comes from: as tabs there, or all of it beside itself.
    if (isGroup(tg) && rest.length < tg.tabs.length && (zone === "center" || !rest.length)) return d;
    let tree = clone(d.tree);
    strip(tree, list); // paths stay valid: nothing is restructured before normalizing
    const node = nodeAt(tree, target.path);
    const fresh = group(list);
    if (zone === "center") {
        node.tabs.push(...list);
        node.active = list[0];
    } else {
        const axis = zone === "left" || zone === "right" ? "row" : "col";
        const before = zone === "left" || zone === "top";
        const i = target.path[target.path.length - 1];
        const parent = target.path.length ? nodeAt(tree, target.path.slice(0, -1)) : null;
        // A module with a size of its own along this axis (the player in a column) takes it.
        const own = list.length === 1 ? MODULES[list[0]].size?.[axis] ?? null : null;
        const size = own ?? pxOrNull(px) ?? NEW_PX;
        if (parent && parent.dir === axis) {
            const s = parent.sizes[i];
            let mine = size;
            if (s !== null && own !== null) parent.sizes[i] = Math.max(minSize(node, axis === "row", contextOf(tree), false), s - G - own);
            else if (s !== null && share) {
                const row = axis === "row";
                const ctx = contextOf(tree);
                mine = Math.max(minSize(fresh, row, ctx, false), Math.round((s - G) / 2));
                parent.sizes[i] = Math.max(minSize(node, row, ctx, false), s - G - mine);
            }
            const at = before ? i : i + 1;
            parent.children.splice(at, 0, fresh);
            parent.sizes.splice(at, 0, mine);
        } else {
            const wrapped = split(axis, before ? [fresh, node] : [node, fresh], before ? [size, null] : [null, size]);
            if (parent) parent.children[i] = wrapped;
            else tree = wrapped;
        }
    }
    return normalizeDock(make(dockEnv(d), tree, d.hidden.filter((m) => !list.includes(m)), d));
}

export const hideModule = (dock, id) => moveModules(dock, [id], { kind: "tray" });

// A module back from the tray to where the default console has it (the
// wide one: every module has a place there): beside the first module after
// it in its default split that is on screen now (or the last one before
// it), with its default size; failing that, one level up. `opts`: as
// defaultDock's.
export function returnModule(dock, id, opts) {
    const d = normalizeDock(dock);
    if (!d.hidden.includes(id)) return d;
    if (MODULES[id].pinned === "bottom") {
        const env = dockEnv(d);
        const tree = d.tree ? withBand(d.tree, id, env, opts?.onairSpan) : group([id]);
        return normalizeDock(make(env, tree, d.hidden.filter((m) => m !== id), d));
    }
    const onScreen = (m) => m !== id && pathOf(d.tree, m);
    // Where it was: beside the same neighbours (or among the same tabs).
    const was = d.was?.[id];
    const near = was ? commonPath(d.tree, was.near.filter(onScreen)) : null;
    if (near && was.tab) return moveModules(d, [id], { kind: "group", path: pathOf(d.tree, was.near.find(onScreen)), zone: "center" });
    if (near) {
        const back = moveModules(d, [id], { kind: "node", path: near, zone: was.side }, { px: was.px ?? NEW_PX, share: false });
        return was.px == null && was.nearPx != null ? flexBack(back, id, was) : back;
    }
    const def = defaultDock({ ...opts, tier: "wide", env: dockEnv(d) }).tree;
    let p = pathOf(def, id);
    while (p && p.length) {
        const parent = nodeAt(def, p.slice(0, -1));
        const i = p[p.length - 1];
        const row = parent.dir === "row";
        const px = parent.sizes[i] ?? NEW_PX;
        // A band across the whole default console (the No ar strip): across
        // the whole console now too.
        if (p.length === 1 && parent.children.length === 2 && isSplit(parent.children[1 - i])) {
            const zone = row ? (i === 0 ? "left" : "right") : (i === 0 ? "top" : "bottom");
            return moveModules(d, [id], { kind: "edge", zone }, { px });
        }
        // Beside the whole sibling as it is now (the smallest node holding
        // its modules), never one module inside it: the Slides beside the
        // centre column, not beside the Programa over the Prévia.
        const sideOf = (kids) => kids.map((c) => commonPath(d.tree, leaves(c).filter(onScreen))).find(Boolean);
        const after = sideOf(parent.children.slice(i + 1));
        if (after) return moveModules(d, [id], { kind: "node", path: after, zone: row ? "left" : "top" }, { px, share: false });
        const before = sideOf(parent.children.slice(0, i).reverse());
        if (before) return moveModules(d, [id], { kind: "node", path: before, zone: row ? "right" : "bottom" }, { px, share: false });
        p = p.slice(0, -1);
    }
    return moveModules(d, [id], { kind: "group", path: firstGroupPath(d.tree), zone: "left" }, { share: false });
}

// Ver's module switches over the tray: { id: true } = hidden. -> the modules
// of `ids` as they are in the dock, and the dock after a switch: each one
// switched off goes to the tray, each switched on comes back to its place
// (the same dock when nothing changed).
export const trayFlags = (dock, ids) => Object.fromEntries(ids.map((id) => [id, Boolean(dock?.hidden?.includes(id))]));
export function applyTrayFlags(dock, flags = {}, ids = [], opts) {
    const now = trayFlags(dock, ids);
    let d = dock;
    for (const id of ids) {
        const want = Boolean(flags[id]);
        if (want !== now[id]) d = want ? hideModule(d, id) : returnModule(d, id, opts);
    }
    return d;
}

// The splitters ask for the default at every render: the last one built stays.
let lastDefault = { key: null, tree: null };
const defaultTree = (opts) => {
    const key = JSON.stringify(opts);
    if (lastDefault.key !== key) lastDefault = { key, tree: defaultDock(opts).tree };
    return lastDefault.tree;
};
// A fixed child's size in the default console, for a splitter's "restore":
// the slot there that holds the same modules; null when there is none.
export function defaultSize(dock, path, index, opts) {
    const sp = nodeAt(dock?.tree, path);
    if (!isSplit(sp) || !sp.children[index]) return null;
    const want = leaves(sp.children[index]).join();
    const find = (n) => {
        if (!isSplit(n)) return null;
        for (let i = 0; i < n.children.length; i++) {
            if (n.dir === sp.dir && leaves(n.children[i]).join() === want) return n.sizes[i];
            const r = find(n.children[i]);
            if (r !== null) return r;
        }
        return null;
    };
    return find(defaultTree({ ...opts, env: dockEnv(dock) }));
}

// Every module's place on screen, for "Mover para…" and the tray:
// [{ id, path }] in the tree's order.
export const placed = (dock) => leaves(dock?.tree).map((id) => ({ id, path: pathOf(dock.tree, id) }));
export const canTray = (id) => Boolean(MODULES[id]) && !MODULES[id].required;

export function setActive(dock, path, id) {
    const d = normalizeDock(dock);
    const tree = clone(d.tree);
    const n = nodeAt(tree, path);
    if (!isGroup(n) || !n.tabs.includes(id) || n.active === id) return d;
    n.active = id;
    return make(dockEnv(d), tree, d.hidden, d);
}

// A splitter moved: the fixed child at `index` of the split at `path` gets
// `px` along the split, never under its minimum. The flexible one has no
// size of its own (it takes the rest).
export function resizeChild(dock, path, index, px) {
    const d = normalizeDock(dock);
    const tree = clone(d.tree);
    const sp = nodeAt(tree, path);
    if (!isSplit(sp) || !(index in sp.sizes) || sp.sizes[index] === null) return d;
    const ctx = contextOf(tree);
    const min = minSize(sp.children[index], sp.dir === "row", ctx, false);
    if (!Number.isFinite(px)) return d;
    // A drag far past the edge (even below zero) stops at the minimum.
    sp.sizes[index] = Math.min(PX_MAX, Math.max(min, Math.round(px)));
    return make(dockEnv(d), tree, d.hidden, d);
}

// ---------- sizes and fitting ----------

const contextOf = (tree) => ({ playerDocked: !leaves(tree).includes("player") });

// A module in a window of its own (fitDock's `away`, detach.js) takes no
// room in the dock: its minimum is not counted.
const awayIn = (ctx, id) => Boolean(ctx?.away?.has(id));
const allAway = (node, ctx) => Boolean(ctx?.away?.size) && leaves(node).length > 0 && leaves(node).every((id) => ctx.away.has(id));

function groupMin(tabs, row, ctx) {
    const shown = tabs.filter((id) => !awayIn(ctx, id));
    if (!shown.length) return 0;
    let m = Math.max(...shown.map((id) => (row ? MODULES[id].minW : MODULES[id].minH)));
    if (!row && ctx.playerDocked && shown.includes("programa")) m += PLAYER_SLOT;
    return m;
}

// The smallest a node can be along an axis (row: its width). eff: a split
// may also become one group of tabs (fitDock), so it is never bigger than that.
export function minSize(node, row, ctx = contextOf(node), eff = true) {
    if (isGroup(node)) return groupMin(node.tabs, row, ctx);
    const along = (node.dir === "row") === row;
    const kids = node.children.filter((c) => !allAway(c, ctx));
    if (!kids.length) return 0;
    const ms = kids.map((c) => minSize(c, row, ctx, eff));
    const normal = along ? ms.reduce((a, b) => a + b, 0) + G * (ms.length - 1) : Math.max(...ms);
    return eff ? Math.min(normal, groupMin(leaves(node), row, ctx)) : normal;
}

// The children's sizes along a split of `avail` pixels (gutters taken out):
// the fixed ones keep theirs and the flexible one takes the rest; when that
// is not enough, the fixed ones give way toward their minimums, each in
// proportion to the room it has, as the side columns shrink today.
export function allocate(sizes, mins, avail) {
    const fi = sizes.indexOf(null);
    const out = sizes.map((s, i) => (i === fi ? 0 : Math.max(mins[i], s)));
    const flexMin = fi >= 0 ? mins[fi] : 0;
    const fixed = () => out.reduce((a, b, i) => (i === fi ? a : a + b), 0);
    const over = fixed() + flexMin - avail;
    if (over > 0) {
        const room = out.map((s, i) => (i === fi ? 0 : s - mins[i]));
        const total = room.reduce((a, b) => a + b, 0);
        const k = total > 0 ? Math.min(1, over / total) : 0;
        room.forEach((r, i) => { if (i !== fi) out[i] -= r * k; });
    }
    if (fi >= 0) out[fi] = Math.max(flexMin, avail - fixed());
    return out;
}

// What goes on screen in a box of w × h pixels: the tree with each node's
// size. When the children of a split cannot all fit side by side (or one
// over the other) at their minimums, neighbours join as the tabs of one
// group, a pair at a time, until they fit: first the pair that gives back
// the most room without touching the Programa, the Programa's last. Nothing
// in the dock changes: a bigger screen splits them again. -> a frame:
//   { kind: "group", path, tabs, active, w, h }
//   { kind: "group", path, tabs, active, w, h, collapsed: true, target }
//       (target: the first real group inside, where a drop lands)
//   { kind: "split", path, dir, w, h, children: [{ index, at, size, fixed, frame }] }
//       (at: the children of the dock's split this one stands for — several
//       when they joined as tabs — and index the first of them)
// `gone`: folding modules (MODULES[id].fold) with nothing to show now (the
// No ar strip while no lyrics are on air). A child of a split made only of
// them takes no room: size 0, `gone: true`, and the others are laid out as
// if it were not there (no gutter, no joining as tabs). Its path stays, so
// the dock, its drops and its splitters are untouched. In a group with
// other modules (No ar as a tab beside Camadas) it stays as it is. Every
// child made only of folding modules carries `fold: true` (the Dock
// animates its size).
//
// `locked`: { [moduleId]: px }, heights the console decides, never a
// splitter (owner 2026-10-14: the No ar strip as tall as its slides' lines,
// Camadas as tall as its list). A child of a column split that is that
// module alone takes exactly that height, comes out `locked: true` (no
// splitter beside it, Dock.jsx) and never gives way; across a row, or as a
// tab beside other modules, the lock does not apply. Only the No ar strip's
// height stops where the others would join as tabs (never under ONAIR_H).
//
// The Programa alone in a split never takes more than its screen can use
// (programaNatural; design audit C-51): what it would get past that goes to
// its neighbour in the split (the next one, else the one before; never a
// locked or folded one), so no empty band sits under the player or beside
// the screen. The operator's sizes are untouched: a splitter still makes
// the neighbour bigger, only not the Programa past its 16:9.
//
// `folded`: the modules the operator folded (their header's chevron, owner
// 2026-10-16, Rodada F4; layout.folded). A child of a split that is one of
// them alone locks, as above, to its header (`head` px, the density's)
// down a column and to a FOLD_STRIP strip across a row, `folded: true`;
// the fold wins over a measured lock (Camadas, Temas). A split keeps one
// open child: when every child left would fold, its flexible one (else the
// last) stays open, and when only locked heights stay open, the last of
// them takes the rest. Every group alone in a split carries `fold`:
// { dir, on, can } — how it folds there, whether it is folded, whether its
// chevron may act (folded, or another child of the split is open).
// What the dock moves by itself (Dock.jsx eases it, POL-01): every cell of
// a fitted frame, keyed by its split's path and its place there, with its
// size along the split. `shape` names the cells; `motion` adds what folds,
// goes or locks. Between two frames of one window size and one shape, a
// different `motion` is a panel folded or opened, the No ar strip coming or
// going, or a measured height changing: eased. A new shape (another
// arrangement, editing it, a group joined as tabs) or a new window size is
// drawn at once, and so is a splitter drag (it moves no lock).
export function dockMotion(frame) {
    const cells = [];
    const sizes = {};
    const walk = (f) => {
        if (!f || f.kind !== "split") return;
        for (const ch of f.children) {
            const k = `${JSON.stringify(f.path)}/${ch.at.join(",")}`;
            sizes[k] = ch.size;
            cells.push({ k, m: `${ch.folded ? "f" : ""}${ch.gone ? "g" : ""}${ch.locked ? Math.round(ch.size) : ""}` });
            walk(ch.frame);
        }
    };
    walk(frame);
    return {
        w: frame?.w ?? 0,
        h: frame?.h ?? 0,
        shape: cells.map((c) => c.k).join("|"),
        motion: cells.map((c) => `${c.k}:${c.m}`).join("|"),
        sizes,
    };
}

// Whether the change from one dockMotion to the next is eased (see above).
export const easesBetween = (a, b) => Boolean(a && b) && a.w === b.w && a.h === b.h && a.shape === b.shape && a.motion !== b.motion;

// `away`: the modules in a window of their own (detach.js, layout.detached).
// Each stays in its place in the tree — the window closing brings it back
// there — and takes no room: a child made only of away modules is laid out
// like a gone one (size 0, its path kept, easing out and in), and a group of
// tabs simply leaves its away tabs out. The culto's modules only.
export function fitDock(dock, w, h, { gone = [], locked = {}, folded = [], head = PANEL_HEAD, away = [], merged = [], playerIdle = false } = {}) {
    if (!dock?.tree) return null;
    const folding = new Set(gone.filter((id) => MODULES[id]?.fold));
    const shut = new Set(folded.filter(canFoldModule));
    // `merged`: modules another panel is drawing now (the Bíblia in steps:
    // Capítulos and Versículos inside Livros, bibleStepped). They keep their
    // place in the dock and take no room, like the away ones.
    const off = new Set([...away.filter((id) => MODULES[id] && !MODULES[id].env), ...merged.filter((id) => MODULES[id])]);
    const tree = treeFor(dock, w, h);
    return fitNode(tree, [], w, h, { ...contextOf(tree), folding, locked, shut, head, away: off, exact: dock.mode === "exact", playerIdle: playerIdle === true });
}

// The Bíblia's Livros, Capítulos and Versículos as tall as their cells
// (Rodada P, P4-3), for fitDock's `locked`. `fit`: the heights the panels
// report (0 = not measured), `h`: the column's height, `head`: the
// density's header. Capítulos and Versículos go up to 40 % of the column
// each and page past it (bibleFit.js). Livros is never capped at 40 % and
// never gives way (owner 2026-10-29, mockup R6: the 66 books always whole;
// its cells step down in size to fit instead): in the default column it
// takes up to what Capítulos' and Versículos' minimums leave
// (bibleBooksRoom), and when Livros and Capítulos leave Versículos less
// than its cells want (up to half of what the books leave, at least its
// minimum), Capítulos gives way — otherwise fitDock joined Livros
// and Capítulos as tabs at 1366 × 768 with Salmos open, and they stayed
// joined after a short book, the hidden Capítulos no longer measuring.
export const BIBLE_FIT_MAX = 0.4;
// The default column: Livros, Capítulos and Versículos alone, in that one
// column (the operator may arrange them otherwise).
function bibleColumn(dock) {
    const tree = dock?.tree;
    const at = (id) => pathOf(tree, id);
    const pb = at("books"), pc = at("chapters"), pv = at("verses");
    const parent = (p) => (p && p.length ? JSON.stringify(p.slice(0, -1)) : null);
    const col = pb && pc && pv && parent(pb) === parent(pc) && parent(pc) === parent(pv) ? nodeAt(tree, pb.slice(0, -1)) : null;
    return Boolean(col && col.dir === "col" && col.children.length === 3 && [pb, pc, pv].every((p) => nodeAt(tree, p).tabs.length === 1));
}
// The most Livros' body may take in the default column (its header out):
// the column less Capítulos' and Versículos' minimums and the gaps; 0 in
// any other arrangement (BibleEnv then fits the books to the box it has).
export function bibleBooksRoom(dock, h, head = PANEL_HEAD) {
    if (!bibleColumn(dock)) return 0;
    return Math.max(MODULES.books.minH - head, h - 2 * G - MODULES.chapters.minH - MODULES.verses.minH - head);
}
// The Bíblia in steps (owner 2026-12-08, audit L1, H1 = A): a default column
// too short to hold the three grids shows ONE, in Livros' panel — the books,
// then every chapter of the book, then every verse — instead of books cut
// off and chapters in pages of 3. Under 660 px of column (a 720 or 600 px
// window; 1366 × 768 keeps the three grids). Only the default column: any
// other arrangement is the operator's.
export const BIBLE_STEPS_H = 660;
export const BIBLE_STEP_MODULES = ["chapters", "verses"];
export const bibleStepped = (dock, h) => h > 0 && h < BIBLE_STEPS_H && bibleColumn(dock);
export function bibleLocks(dock, { books = 0, chapters = 0, verses = 0 } = {}, h, head = PANEL_HEAD) {
    const cap = (px) => (px > 0 ? head + Math.min(px, Math.round(h * BIBLE_FIT_MAX)) : 0);
    const out = { books: books > 0 ? head + Math.min(books, Math.max(0, h - head)) : 0, chapters: cap(chapters), verses: cap(verses) };
    // Only a column of exactly these three, alone (the default's).
    if (!bibleColumn(dock) || !out.books) return out;
    out.books = Math.min(out.books, head + bibleBooksRoom(dock, h, head));
    if (!out.chapters) return out;
    // What the books leave: Versículos keeps up to half of it (at least its
    // minimum) when it has that many cells, Capítulos the rest.
    const rest = h - 2 * G - out.books;
    const keep = Math.max(MODULES.verses.minH, Math.min(out.verses || MODULES.verses.minH, Math.floor(rest / 2)));
    if (out.chapters > rest - keep) out.chapters = Math.max(MODULES.chapters.minH, rest - keep);
    return out;
}

// The module a node is when the operator can fold it there: a group of one.
const foldable = (node) => (isGroup(node) && node.tabs.length === 1 && canFoldModule(node.tabs[0]) ? node.tabs[0] : null);

// A node's locked height (fitDock's `locked`): a group of one module that has one.
const lockedPx = (node, ctx) => {
    if (!isGroup(node) || node.tabs.length !== 1) return null;
    const px = ctx.locked?.[node.tabs[0]];
    return Number.isFinite(px) && px > 0 ? Math.round(px) : null;
};

// The No ar strip's height for the slides on air: its header and one row of
// cards as tall as the slide with the most lines (the song's editor decides
// them: a stanza, 2 or 4 lines; each line stays one line, SlideText), never
// under ONAIR_H.
export const ONAIR_LINE = 18;
// The panel's header, the list's padding, a card's label (Verso, Refrão…)
// and its padding.
const ONAIR_CHROME = PANEL_HEAD + 12 + 16 + 12;
// `head`: the panel header at the density on screen (32 compact, else 36).
// A presentation's page (a picture, no text: Rodada F3) is a thumbnail as
// tall as this many lines (console.css, .kx-slide-page).
export const ONAIR_PAGE_LINES = 3;
export function onAirHeight(slides, head = PANEL_HEAD) {
    const lines = Math.max(1, ...(slides || []).map((s) => (!s?.text && s?.image_url ? ONAIR_PAGE_LINES : String(s?.text ?? "").split("\n").length)));
    return Math.max(ONAIR_H, ONAIR_CHROME + lines * ONAIR_LINE) - (PANEL_HEAD - head);
}

const folds = (node) => leaves(node).every((id) => MODULES[id]?.fold);

// The Programa's size along a split when its other side is `w` × `h`: its
// screen is 16:9 (CenterPanel's .liveblock, the Multiview too) and the player
// slot rides under it while the player is not placed elsewhere (console.css
// --live-k = PLAYER_SLOT). Down a column, as tall as its width allows; across
// a row, as wide as its height allows.
export const PROGRAMA_RATIO = 16 / 9;
export function programaNatural(row, w, h, playerDocked = true) {
    const slot = playerDocked ? PLAYER_SLOT : 0;
    return row ? Math.round(Math.max(0, h - slot) * PROGRAMA_RATIO) : Math.round(w / PROGRAMA_RATIO) + slot;
}
const isProgramaAlone = (node) => isGroup(node) && node.tabs.length === 1 && node.tabs[0] === "programa";

// Lyrics on air, so the No ar strip has something to show: text slides on
// the projector (a song, a passage, free text, an Escola material) or a
// presentation's pages, not covered by Tela preta, the Logo, a timer, an
// aviso, a picture or a video.
export function lyricsOnAir(live) {
    if (!live?.content?.slides?.length) return false;
    if (live.screen && live.screen !== "show") return false;
    return !(live.tool || live.communication || live.media);
}

// Whether the Programa's frame has the idle player's short slot under it.
export function idlePlayerIn(frame) {
    if (!frame) return false;
    if (frame.kind === "group") return frame.idlePlayer === true;
    return (frame.children || []).some((c) => idlePlayerIn(c.frame));
}

// The folding modules with nothing to show for this live state (fitDock's gone).
export const goneModules = (live) => (lyricsOnAir(live) ? [] : ["onair"]);

// Several nodes shown as the tabs of one group (the first one's tab in front).
function tabsFrame(nodes, path, w, h, target, ctx) {
    const tabs = nodes.flatMap(leaves).filter((id) => !awayIn(ctx, id));
    const first = nodeAt(nodes[0], target.slice(path.length));
    return { kind: "group", path, tabs, active: tabs.includes(first?.active) ? first.active : tabs[0], w, h, collapsed: true, target };
}

function fitNode(node, path, w, h, ctx) {
    if (isGroup(node)) {
        if (!ctx.away?.size) return { kind: "group", path, tabs: node.tabs, active: node.active, w, h };
        // Its away tabs left out; all of them away, the group is an empty
        // place that still names them (`away`: Dock.jsx keys its cell by it).
        const tabs = node.tabs.filter((id) => !ctx.away.has(id));
        const active = tabs.includes(node.active) ? node.active : tabs[0] || null;
        return { kind: "group", path, tabs, active, w, h, ...(tabs.length < node.tabs.length ? { away: node.tabs.filter((id) => ctx.away.has(id)) } : {}) };
    }
    const row = node.dir === "row";
    const out = node.children.map((c, i) => ((folds(c) && leaves(c).every((id) => ctx.folding?.has(id))) || allAway(c, ctx) ? i : -1)).filter((i) => i >= 0);
    // The operator's folds (fitDock's `folded`): one open child stays.
    const shown = node.children.map((_, i) => i).filter((i) => !out.includes(i));
    let shut = shown.filter((i) => ctx.shut?.has(foldable(node.children[i])));
    if (shut.length && shut.length === shown.length) {
        const keep = shown.find((i) => node.sizes[i] === null) ?? shown[shown.length - 1];
        shut = shut.filter((i) => i !== keep);
    }
    const open = shown.length - shut.length;
    const foldOf = (i) => (foldable(node.children[i]) ? { dir: node.dir, on: shut.includes(i), can: shut.includes(i) || open > 1 } : null);
    const foldPx = row ? FOLD_STRIP : Math.round(ctx.head || PANEL_HEAD);
    let items = node.children.map((c, i) => {
        if (shut.includes(i)) return { at: [i], min: foldPx, size: foldPx, locked: true, folded: true };
        const px = row ? null : lockedPx(c, ctx);
        return px === null ? { at: [i], min: minSize(c, row, ctx), size: node.sizes[i] } : { at: [i], min: px, size: px, locked: true };
    }).filter((it) => !out.includes(it.at[0]));
    // The No ar strip, as tall as its slides, stops where the panels over it
    // still fit apart: lyrics typed as one slide of 25 lines joined the
    // Programa and the Prévia as tabs (DEZ-363). `capped`: it scrolls then.
    if (!row) for (const it of items) {
        if (!it.locked || it.folded || !folds(node.children[it.at[0]])) continue;
        const others = items.reduce((a, o) => (o === it ? a : a + G + (o.locked ? o.min : minSize(node.children[o.at[0]], row, ctx, false))), 0);
        const px = Math.min(it.size, Math.max(ONAIR_H, h - others));
        if (px < it.size) Object.assign(it, { min: px, size: px, capped: true });
    }
    // The flexible child gone (or locked): the largest free one left takes the rest.
    if (items.length && !items.some((it) => it.size === null)) {
        let free = items.filter((it) => !it.locked);
        // Only locked heights open (Camadas and Temas over a folded Setlist):
        // the last of them takes the rest, never an empty band under them.
        if (!free.length) {
            const last = items.findLast((it) => !it.folded);
            if (last) {
                last.locked = false;
                last.min = minSize(node.children[last.at[0]], row, ctx);
                free = [last];
            }
        }
        if (free.length) free.reduce((a, it) => (it.size > a.size ? it : a), free[0]).size = null;
    }
    const need = () => items.reduce((a, it) => a + it.min, 0) + G * (items.length - 1);
    const avail = row ? w : h;
    while (items.length > 1 && need() > avail + 0.5) {
        let best = -1;
        let bestGain = -Infinity;
        let bestProg = true;
        for (let k = 0; k < items.length - 1; k++) {
            const mods = [...items[k].at, ...items[k + 1].at].flatMap((i) => leaves(node.children[i]));
            const prog = mods.includes("programa");
            const gain = items[k].min + items[k + 1].min + G - groupMin(mods, row, ctx);
            if ((bestProg && !prog) || (prog === bestProg && gain > bestGain)) { best = k; bestGain = gain; bestProg = prog; }
        }
        const a = items[best];
        const b = items[best + 1];
        const at = [...a.at, ...b.at];
        const size = a.size === null || b.size === null ? null : Math.max(a.size, b.size);
        items.splice(best, 2, { at, min: groupMin(at.flatMap((i) => leaves(node.children[i])), row, ctx), size });
    }
    if (items.length === 1 && node.children.length - out.length > 1) {
        const target = firstGroupPath(node, path);
        return tabsFrame([node], path, w, h, target, ctx);
    }
    // Exato: the open children share what the locked and folded ones leave
    // by their weights (a group of tabs by the sum of its children's), each
    // at its minimum at least; the last open one takes the rounding.
    const ws = ctx.exact ? okWeights(node) : null;
    const wOf = (it) => it.at.reduce((a, i) => a + ws[i], 0);
    const room = avail - G * (items.length - 1);
    let dims;
    let exact = null;
    if (ws) {
        const free = items.map((it, k) => (it.locked ? -1 : k)).filter((k) => k >= 0);
        const taken = items.reduce((a, it) => a + (it.locked ? it.size : 0), 0);
        const share = allocateWeights(free.map((k) => wOf(items[k])), free.map((k) => items[k].min), Math.max(0, room - taken));
        dims = items.map((it) => (it.locked ? it.size : 0));
        free.forEach((k, j) => { dims[k] = share[j]; });
        exact = { room: Math.max(0, room - taken), wsum: free.reduce((a, k) => a + wOf(items[k]), 0), flex: free[free.length - 1] ?? -1 };
    } else dims = allocate(items.map((it) => it.size), items.map((it) => it.min), room);
    // The Programa's room past its 16:9 goes to its neighbour.
    const pi = items.findIndex((it) => it.at.length === 1 && !it.locked && isProgramaAlone(node.children[it.at[0]]));
    // With the player idle (`playerIdle`: a 28 px strip under the screen) the
    // other 36 px of its slot go too — only down a column and only when the
    // Programa is not squeezed, so its screen is the same size with the strip
    // and with the player's two rows: nothing but the neighbour moves when a
    // media starts. `idlePlayer` on its frame says the slot is the short one.
    let idleAt = -1;
    if (pi >= 0) {
        const spare = Math.floor(dims[pi] - Math.max(items[pi].min, programaNatural(row, w, h, ctx.playerDocked)));
        const to = [pi + 1, pi - 1].find((k) => items[k] && !items[k].locked);
        const idle = !row && ctx.playerDocked && ctx.playerIdle && spare >= 0 ? PLAYER_SLOT - PLAYER_IDLE_SLOT : 0;
        if (spare + idle > 0 && to !== undefined) { dims[pi] -= spare + idle; dims[to] += spare + idle; if (idle) idleAt = pi; }
    }
    const children = items.map((it, k) => {
        const cw = row ? dims[k] : w;
        const ch = row ? h : dims[k];
        const first = [...path, it.at[0]];
        const one = it.at.length === 1;
        const fold = one ? foldOf(it.at[0]) : null;
        const sub = one
            ? fitNode(node.children[it.at[0]], first, cw, ch, ctx)
            : tabsFrame(it.at.map((i) => node.children[i]), first, cw, ch, firstGroupPath(node.children[it.at[0]], first), ctx);
        const frame = k === idleAt ? { ...sub, idlePlayer: true } : fold ? { ...sub, fold } : sub;
        const fixed = exact ? k !== exact.flex : it.size !== null;
        const child = { index: it.at[0], at: it.at, size: dims[k], fixed, frame, ...(it.locked && one ? { locked: true } : {}), ...(it.capped && one ? { capped: true } : {}), ...(it.folded && one ? { folded: true } : {}), ...(exact ? { min: it.min, weight: wOf(it) } : {}) };
        return it.at.length === 1 && folds(node.children[it.at[0]]) ? { ...child, fold: true, gone: false } : child;
    });
    // The gone ones in their places, at no size.
    for (const i of out) {
        const frame = fitNode(node.children[i], [...path, i], row ? 0 : w, row ? h : 0, ctx);
        children.splice(children.filter((c) => c.index < i).length, 0, { index: i, at: [i], size: 0, fixed: true, fold: true, gone: true, frame });
    }
    // Exato: the room the weights share and their sum, for its splitters
    // (resizeExact turns a splitter's pixels into weight).
    return { kind: "split", path, dir: node.dir, w, h, children, ...(exact ? { exact: true, room: exact.room, wsum: exact.wsum } : {}) };
}

// Where the Bíblia's version controls live (Rodada R, owner 2026-10-29,
// R2b = C): a band on top of Livros while Livros is in the dock (it never
// folds), else — Livros in the tray — the line above the No ar screen (`air`
// never leaves), so the version is never out of reach. Livros as a tab
// behind another module keeps it: its tab is a click.
export const bibleVersionsHome = (dock) => (pathOf(dock?.tree, "books") ? "books" : "air");
