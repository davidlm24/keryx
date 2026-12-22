// The lyrics box of a theme, as the Editor de temas draws it: one rectangle
// on a 16:9 canvas (in % of the screen), inside the safe area (safeArea), mapped to the theme fields the
// renderer already understands — text_align (left/center/right),
// text_position (top/middle/bottom), text_max_width (40–100 %) and
// text_nudge (−20…20 % of the height). Dragging snaps to the 3×3 zones, a
// horizontal resize sets the width alone, and a vertical offset inside the zone is
// the nudge; "" always means the factory look (center / middle / full
// width / no nudge), so an untouched theme writes no field. Pure; tested in
// themeBox.test.mjs.

export const MIN_WIDTH = 40;
// The safe area the text fits in (owner 2026-10-29, F2 = A): .ks-content's
// padding in screen.css — the theme's Margem (owner 2026-10-30, M = A;
// `text_margin`, cqw of the screen's width, "" = 8) each side, 7/8 of it
// above and below on a 16:9 screen (56.25cqw tall) — in % of the screen.
// The renderer's width is a % of this area, not of the screen, and the
// editor draws it the same way.
export const MARGIN_DEFAULT = 8;
export const MARGIN_MAX = 20;
// The Margem's quick choices (Sem, P, M, G) in cqw.
export const MARGIN_PRESETS = [["0", "Sem"], ["4", "P"], ["8", "M"], ["12", "G"]];
const SCREEN_H = 56.25;
const round1 = (n) => Math.round(n * 10) / 10;
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

// A theme's Margem as a number: "" or nothing = the factory 8.
export function marginOf(style = {}) {
    const v = style.text_margin;
    if (v === "" || v == null) return MARGIN_DEFAULT;
    const n = Number(v);
    return Number.isFinite(n) ? clamp(n, 0, MARGIN_MAX) : MARGIN_DEFAULT;
}

// The safe area of a Margem, in % of the screen: { x, y, w, h }.
export function safeArea(margin = MARGIN_DEFAULT) {
    const m = clamp(Number(margin) || 0, 0, MARGIN_MAX);
    const y = ((m * 7) / 8 / SCREEN_H) * 100;
    return { x: m, y, w: 100 - 2 * m, h: 100 - 2 * y };
}
const shown = (s) => ({ x: round1(s.x), y: round1(s.y), w: round1(s.w), h: round1(s.h) });
// The factory's area, rounded (the editor's default drawing; tests).
export const SAFE = shown(safeArea());
export const SAFE_Y = safeArea().y;
// One vertical third of the factory safe area: the box's height on the
// canvas. The slide itself fits the whole area (ScreenRenderer useFit
// shrinks it); the third is the editor's honest guide for "top / middle / bottom".
export const BOX_H = safeArea().h / 3;

const ALIGNS = ["left", "center", "right"];
const POSITIONS = ["top", "middle", "bottom"];

function geometry(margin) {
    const a = safeArea(margin);
    const boxH = a.h / 3;
    // w: the box's width in % of the screen (the band's is the whole screen).
    const xFor = (align, w, band) => (band ? 0 : align === "left" ? a.x : align === "right" ? a.x + a.w - w : 50 - w / 2);
    const yFor = (position) => (position === "top" ? a.y : position === "bottom" ? a.y + a.h - boxH : 50 - boxH / 2);
    return { a, boxH, xFor, yFor, yMin: a.y, yMax: a.y + a.h - boxH };
}

// The canvas rectangle a style's text fields describe. Unset fields are the
// factory look: a centred box, full width, in the middle third.
export function themeBoxRect(style = {}) {
    const g = geometry(marginOf(style));
    const band = style.text_box === "band"; // a band stretches edge to edge
    const pct = clamp(Number(style.text_max_width) || 100, MIN_WIDTH, 100);
    const w = band ? 100 : (pct * g.a.w) / 100;
    const align = ALIGNS.includes(style.text_align) ? style.text_align : "center";
    const position = POSITIONS.includes(style.text_position) ? style.text_position : "middle";
    const nudge = clamp(Number(style.text_nudge) || 0, -20, 20);
    return {
        x: round1(g.xFor(align, w, band)),
        // The nudge never takes the box out of the safe area (as on screen).
        y: round1(clamp(g.yFor(position) + nudge, g.yMin, g.yMax)),
        w: round1(w),
        h: round1(g.boxH),
    };
}

// The fields a canvas rectangle writes back onto the theme. The box snaps to
// the nearest of the nine zones; what is left over vertically is the nudge.
// "" clears a field (the factory look), so moving the box back to the centre
// leaves the theme as if it was never moved. margin: the theme's Margem.
export function rectToTheme(rect, { box = "", margin = MARGIN_DEFAULT } = {}) {
    const g = geometry(margin);
    const band = box === "band";
    // The width in % of the safe area (what the renderer reads).
    const pct = band ? 100 : Math.round(clamp(((Number(rect.w) || g.a.w) / g.a.w) * 100, MIN_WIDTH, 100));
    const w = band ? 100 : (pct * g.a.w) / 100;
    const x = band ? 0 : clamp(Number(rect.x) || 0, g.a.x, g.a.x + g.a.w - w);
    const y = clamp(Number(rect.y) || 0, g.yMin, g.yMax);
    // Ties (a full-width box sits on every anchor) go to the factory look.
    const align = ["center", "left", "right"].map((a) => [a, Math.abs(x - g.xFor(a, w, band))]).sort((p, q) => p[1] - q[1])[0][0];
    const position = ["middle", "top", "bottom"].map((p) => [p, Math.abs(y - g.yFor(p))]).sort((p, q) => p[1] - q[1])[0][0];
    const nudge = clamp(Math.round(y - g.yFor(position)), -20, 20);
    return {
        text_align: align === "center" ? "" : align,
        text_position: position === "middle" ? "" : position,
        text_max_width: band || pct >= 100 ? "" : pct,
        text_nudge: nudge === 0 ? "" : nudge,
    };
}

// A side handle ("e" or "w") dragged dx % of the screen: the width, and only
// it (DEZ-106: read as a whole box, narrowing a centred text also moved it to
// a side and to another height). Centro grows and shrinks on both sides, so
// the edge held stays under the pointer; Esq. and Dir. keep their own edge.
export function resizeWidth(style = {}, handle, dx, margin = marginOf(style)) {
    if (style.text_box === "band") return { text_max_width: "" };
    const area = safeArea(margin).w;
    const from = clamp(Number(style.text_max_width) || 100, MIN_WIDTH, 100);
    const by = (handle === "w" ? -1 : 1) * (Number(dx) || 0) * (alignOf(style) === "center" ? 2 : 1);
    const pct = Math.round(clamp(from + (by / area) * 100, MIN_WIDTH, 100));
    return { text_max_width: pct >= 100 ? "" : pct };
}

// The Margem a drag of the safe area's edge leaves (the editor's handles):
// the distance from the screen's left edge to the pointer, in cqw, whole
// numbers, 0…MARGIN_MAX; "" when it lands on the factory 8.
export function marginFromEdge(xPct) {
    const m = Math.round(clamp(Math.min(Number(xPct) || 0, 100 - (Number(xPct) || 0)), 0, MARGIN_MAX));
    return m === MARGIN_DEFAULT ? "" : m;
}

// ---- Where the text itself sits (owner 2026-12-20: the box jumped up when
// a drag began, and the text leapt when it crossed from Alto to Meio) ----
// The renderer does not place a third of the safe area: it puts the TEXT's
// top under the area's top (Alto, screen.css: 2cqw more padding), its centre
// on the screen's centre (Meio) or its foot over the area's foot (Baixo, 1cqw
// more), then moves it by the nudge (% of the screen's height), never out of
// that position's padding box (ScreenRenderer useFit, clampShift). With the
// text's measured height those are exact, so a drag can put the text where
// the pointer says and pick the fields that draw it there.
const CQW_H = 100 / SCREEN_H; // 1cqw in % of the screen's height
const TOP_EXTRA = 2 * CQW_H;
const BOTTOM_EXTRA = 1 * CQW_H;
export const NUDGE_STEP = 0.5;
// Within this of a position's own place (no nudge), the text lands on it.
export const NUDGE_SNAP = 1.5;
const NUDGE_MAX = 20;
const roundStep = (n) => Math.round(n / NUDGE_STEP) * NUDGE_STEP;

// The text's top with no nudge in each position, and the tops each one can
// reach with one: { top, middle, bottom } of { at, lo, hi } (% of the height).
// h: the text's height (% of the screen's height), as drawn.
export function textAnchors(h, margin = MARGIN_DEFAULT) {
    const a = safeArea(margin);
    const hh = clamp(Number(h) || 0, 0, a.h);
    const box = {
        top: [a.y + TOP_EXTRA, a.y + a.h],
        middle: [a.y, a.y + a.h],
        bottom: [a.y, a.y + a.h - BOTTOM_EXTRA],
    };
    const at = { top: a.y + TOP_EXTRA, middle: 50 - hh / 2, bottom: a.y + a.h - BOTTOM_EXTRA - hh };
    const out = {};
    for (const p of POSITIONS) {
        const [areaTop, areaBottom] = box[p];
        // The nudge moves it at most 20 % either way, and never out of its box.
        const lo = Math.max(areaTop, at[p] - NUDGE_MAX), hi = Math.min(areaBottom - hh, at[p] + NUDGE_MAX);
        out[p] = { at: at[p], lo: Math.min(lo, at[p]), hi: Math.max(hi, at[p]) };
    }
    return out;
}

// The fields that draw a text of height h with its top at `top` (or as near
// as the screen allows): the position whose third of the safe area holds the
// text's centre, else the one that gets closest, and the rest as the nudge,
// in steps of 0.5 %, landing on the position itself within 1.5 %. Moving the
// pointer a little never moves the text more than that: the tops on both
// sides of a change of position are the same. -> { text_position,
// text_nudge, top, limit } ("" = the factory Meio / no nudge; top = where it
// lands; limit = it was asked past what the screen allows).
export function placeText(top, h, margin = MARGIN_DEFAULT) {
    const a = safeArea(margin);
    const anchors = textAnchors(h, margin);
    const want = Number(top) || 0;
    const centre = want + (Number(h) || 0) / 2;
    const third = centre < a.y + a.h / 3 ? "top" : centre > a.y + (2 * a.h) / 3 ? "bottom" : "middle";
    const reach = (p) => clamp(want, anchors[p].lo, anchors[p].hi);
    const gap = (p) => Math.abs(reach(p) - want);
    const best = Math.min(...POSITIONS.map(gap));
    const pos = gap(third) <= best + 0.01 ? third : POSITIONS.find((p) => gap(p) <= best + 0.01);
    let nudge = roundStep(reach(pos) - anchors[pos].at);
    if (Math.abs(nudge) < NUDGE_SNAP) nudge = 0;
    nudge = clamp(nudge, -NUDGE_MAX, NUDGE_MAX);
    return {
        text_position: pos === "middle" ? "" : pos,
        text_nudge: nudge === 0 ? "" : nudge,
        top: round1(clamp(anchors[pos].at + nudge, anchors[pos].lo, anchors[pos].hi)),
        limit: best > 0.01,
    };
}

// ---- What the canvas shows and the keys do (owner 2026-12-20, mockup
// "Editor de temas · arrastar a letra", T1–T4 = A) ----
const posOf = (style) => (POSITIONS.includes(style?.text_position) ? style.text_position : "middle");
const alignOf = (style) => (ALIGNS.includes(style?.text_align) ? style.text_align : "center");
const nudgeOf = (style) => clamp(Number(style?.text_nudge) || 0, -NUDGE_MAX, NUDGE_MAX);

// T1: the lines the text snaps to while it is dragged — the text's top in
// Alto, the screen's centre (Meio), the text's foot in Baixo, and the three
// columns —, each `on` while the text sits on it; the third of the safe area
// of its position and its column, lightly marked. % of the screen.
export function snapGuides(style = {}, margin = MARGIN_DEFAULT) {
    const a = safeArea(margin);
    const pos = posOf(style), align = alignOf(style), at = nudgeOf(style) === 0;
    const band = style.text_box === "band";
    return {
        rows: [
            { y: a.y + TOP_EXTRA, on: at && pos === "top", label: "Alto" },
            { y: 50, on: at && pos === "middle", label: "Meio" },
            { y: a.y + a.h - BOTTOM_EXTRA, on: at && pos === "bottom", label: "Baixo" },
        ],
        cols: band ? [] : [
            { x: a.x, on: align === "left" }, { x: 50, on: align === "center" }, { x: a.x + a.w, on: align === "right" },
        ],
        zone: { x: a.x, y: a.y + (POSITIONS.indexOf(pos) * a.h) / 3, w: a.w, h: a.h / 3 },
        column: band ? null : { x: a.x + (ALIGNS.indexOf(align) * a.w) / 3, y: a.y, w: a.w / 3, h: a.h },
    };
}

// T2: the label beside the box — what the theme will keep, in the words of
// the Posição group. kind: "move" | "width" | "margin".
const POS_WORD = { top: "Alto", middle: "Meio", bottom: "Baixo" };
const ALIGN_WORD = { left: "Esq.", center: "Centro", right: "Dir." };
const pct = (n) => `${String(n).replace(".", ",")} %`;
export function boxReadout(style = {}, kind = "move", { limit = false } = {}) {
    if (kind === "width") return `Largura ${pct(style.text_box === "band" ? 100 : Number(style.text_max_width) || 100)}`;
    if (kind === "margin") return `Margem ${marginOf(style)}`;
    const n = nudgeOf(style);
    const parts = [POS_WORD[posOf(style)], style.text_box === "band" ? null : ALIGN_WORD[alignOf(style)], n ? pct(n > 0 ? `+${n}` : n) : null, limit ? "no limite" : null];
    return parts.filter(Boolean).join(" · ");
}

// T4: ↑/↓ on the focused box move the text by `delta` % of the height (0,5,
// Shift 2,5) — in its own position while it reaches, else through the next
// one (placeText) —, never snapping back to the position it is leaving.
export function stepText(style = {}, h, margin = MARGIN_DEFAULT, delta = 0) {
    const anchors = textAnchors(h, margin);
    const pos = posOf(style);
    const { at, lo, hi } = anchors[pos];
    const top = clamp(at + nudgeOf(style), lo, hi);
    const want = top + (Number(delta) || 0);
    if (want >= lo - 0.001 && want <= hi + 0.001) {
        const nudge = clamp(roundStep(want - at), -NUDGE_MAX, NUDGE_MAX);
        return { text_position: pos === "middle" ? "" : pos, text_nudge: nudge === 0 ? "" : nudge, limit: false };
    }
    const { text_position, text_nudge, limit } = placeText(want, h, margin);
    return { text_position, text_nudge, limit };
}
// ←/→: the column next to it ("" = Centro); the same one at either end.
export function stepColumn(style = {}, dir = 1) {
    const i = clamp(ALIGNS.indexOf(alignOf(style)) + (dir > 0 ? 1 : -1), 0, ALIGNS.length - 1);
    return ALIGNS[i] === "center" ? "" : ALIGNS[i];
}
// The double click: back to the factory place (Meio, Centro, no nudge); the
// width stays.
export const PLACE_DEFAULT = { text_align: "", text_position: "", text_nudge: "" };
