// Pedidos e chat under the Setlist (owner 2026-12-26, request 6): the pane
// the balloon of the top bar opens takes the lower part of the Setlist's OWN
// area, so nothing floats, nothing is covered and the dock keeps its
// arrangement (never fitDock's business). Pure: how the area is shared, which
// panels fold when it is short, the tab it opens on, the number on the
// balloon and the keys the empty chat field gives back to the slides.
// SetlistColumn.jsx and TeamPane.jsx draw it.
import { panelHead } from "./layout.js";
import { pathKey } from "./dock.js";
import { revealPanel } from "./panelFront.js";

export const PANE_GAP = 6; // the splitter is the gap (--gutter)
export const PANE_MIN = 180; // its header, two pedidos (or a message and the field)
const PANE_SHARE = 0.45;
const PANE_H = [240, 380]; // the first height: 45 % of the area, between these
const SIDE_W = 300;
const SIDE_MIN = 260;
const SIDE_AREA = 560; // as wide as this, a low Setlist has the pane beside it
const TABS_H = 32; // the strip of a group of tabs (.dock-tabs and its margin)
const FOOT_H = 37; // the Setlist's footer and its line
const ROW_H = { compact: 42, comfortable: 48 }; // a two-line row and the 2 px under it
export const ROWS_KEPT = 3; // the one before, the one on air and the next

// The least height of a Setlist showing `rows` whole rows.
export const setlistMin = (density, rows = ROWS_KEPT) => panelHead(density) + rows * (ROW_H[density] || ROW_H.comfortable) + FOOT_H;
// What the area needs for both at ease: 441 px in Compacta, 463 in Confortável.
export const teamNeeds = (density) => setlistMin(density) + PANE_GAP + PANE_H[0];

const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), Math.max(lo, hi));
const kept = (v) => (Number.isFinite(v) && v > 0 ? v : null);

// How the area { w, h } is shared: "below" (the pane under the Setlist),
// "beside" (a low and wide Setlist) or "cover" — too small for both, only in
// an arrangement the operator made: the pane has the Setlist's place until it
// closes. `size` is the pane's (height, or width beside), kept between `min`
// and `max`; what the operator chose (`teamH`, `teamW`, this computer's) wins
// inside them, and the Setlist keeps three rows while they fit.
export function teamFit({ w, h, density, teamH = null, teamW = null }) {
    if (h < teamNeeds(density) && w >= SIDE_AREA) {
        const max = w - PANE_GAP - SIDE_MIN;
        return { mode: "beside", size: clamp(kept(teamW) ?? SIDE_W, SIDE_MIN, max), min: SIDE_MIN, max };
    }
    let rows = ROWS_KEPT;
    const room = () => h - PANE_GAP - setlistMin(density, rows);
    while (rows > 1 && room() < PANE_MIN) rows -= 1;
    if (room() < PANE_MIN) return { mode: "cover", size: h, min: h, max: h };
    return { mode: "below", size: clamp(kept(teamH) ?? clamp(Math.round(h * PANE_SHARE), ...PANE_H), PANE_MIN, room()), min: PANE_MIN, max: room() };
}

// The panels to fold so the pane fits: Camadas, then Temas, with their
// ordinary fold (owner 2026-12-26), only while the area is short. Tried as
// sets, in that order, for the two may share one group (the window's size
// joined them) where a single fold gives nothing; the first with room for both
// at ease wins, else the one that gives the list most, as long as the pane goes
// under it. A set that joins the Setlist to other panels' tabs is no gain: it
// would leave the screen. `boxOf(folded)`: the Setlist's area with those
// folded (areaOf), or null. -> the same object when no fold helps.
export function foldForTeam(folded, { density, boxOf }) {
    const was = folded || {};
    const now = boxOf(was);
    const short = (box) => box.h < teamNeeds(density) && box.w < SIDE_AREA;
    if (!now || !short(now)) return folded;
    let best = null;
    for (const ids of [["camadas"], ["camadas", "temas"], ["temas"]]) {
        const open = ids.filter((id) => !was[id]);
        if (!open.length) continue;
        const set = { ...was, ...Object.fromEntries(open.map((id) => [id, true])) };
        const box = boxOf(set);
        if (!box || box.others > now.others || box.h <= now.h || teamFit({ ...box, density }).mode === "cover") continue;
        // A bigger set must earn its fold, and a smaller one as good takes its place.
        if (best && !(box.h > best.box.h || (box.h === best.box.h && open.length < best.n))) continue;
        if (best && !short(best.box) && open.length >= best.n) continue;
        best = { set, box, n: open.length };
    }
    return best ? best.set : folded;
}

// What pressing the balloon does to the layout: the Setlist in front, whatever
// hides it, and the folds above. The tab to bring forward is read from the
// frame AFTER the folds: they change which panels the window's size joins.
// `fit(layout)`: the dock fitted with that layout. -> { layout, shown }, as
// revealPanel.
export function openTeamLayout(layout, { dock, density, fit }) {
    const to = revealPanel(layout, { dock, frame: fit(layout), fit, id: "setlist" });
    const folded = foldForTeam(to.layout.folded, { density, boxOf: (f) => areaOf(fit({ ...to.layout, folded: f }), "setlist") });
    if (folded === to.layout.folded) return to;
    const next = { ...layout, folded };
    return revealPanel(next, { dock, frame: fit(next), id: "setlist" });
}

// The area of the group that holds a module in a fitted dock (fitDock),
// without the strip of a group of tabs; `others`: the panels it shares its
// tabs with. Null: not there, or folded.
export function areaOf(frame, id) {
    if (!frame) return null;
    if (frame.kind !== "group") {
        for (const ch of frame.children || []) {
            const box = ch.gone ? null : areaOf(ch.frame, id);
            if (box) return box;
        }
        return null;
    }
    if (!frame.tabs.includes(id) || frame.fold?.on) return null;
    return { w: frame.w, h: frame.h - (frame.tabs.length > 1 ? TABS_H : 0), others: frame.tabs.length - 1, key: pathKey(frame.path) };
}

// Where the pane opens: in the Setlist's own window while it has one, whatever
// the console shows; in the Bíblia, where no Setlist is in sight, under the
// Texto (never under No ar); else under the Setlist.
export const teamHost = ({ env, detached = false }) => (detached ? "window" : env === "biblia" ? "reading" : "setlist");

// Pôr na prévia pressed in the Bíblia, which has no Prévia on screen: what was
// done, unless it already said something (a file on its way) or a question was
// answered Cancelar. `put`: what setPrev gives back.
export function awaySay(put) {
    if (!put?.stage || put.said) return null;
    return put.stage.blocked || `${put.stage.title || "O pedido"} na prévia do Console.`;
}

// The tab the balloon and the menus open: the one asked for, else the one
// with something new, else the last one used.
export function openingTab({ ask = null, last = "pedidos", unread = {} }) {
    if (ask) return ask === "chat" ? "chat" : "pedidos";
    const other = last === "chat" ? "pedidos" : "chat";
    return !unread[last] && unread[other] ? other : last;
}

// The number on the balloon: it stays inside its 32 px.
export const countLabel = (n) => (n > 9 ? "9+" : n > 0 ? String(n) : "");
// Its name: the news, and the pedidos still open.
export function teamTitle({ count = 0, open = 0 } = {}) {
    return [
        "Pedidos e chat",
        count > 0 && (count === 1 ? "1 novo" : `${count} novos`),
        open > 0 && (open === 1 ? "1 pedido em aberto" : `${open} pedidos em aberto`),
    ].filter(Boolean).join(" · ");
}

// The chat field while it is empty gives back the slides' keys: ← → PageUp
// PageDown move what is on air, for the cursor stays in the field after
// Enviar. -> +1, -1 or null (typing). Never in liveKeys.js: the outputs load it.
const STEP = { ArrowRight: 1, PageDown: 1, ArrowLeft: -1, PageUp: -1 };
export function emptyFieldStep(e, value) {
    if (value || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey || e.isComposing) return null;
    return STEP[e.key] ?? null;
}
