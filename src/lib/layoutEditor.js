// The Editor de telas' own logic (Rodada P, P8-3 = A, owner 2026-10-22), kept
// apart from layouts.js so the outputs that draw a layout never load it: the
// Adicionar picker's hints, the text bar's mapping, marking several elements
// to align and distribute them, the optional grid and the church's own models
// (ScreenLayout rows: "Salvar como modelo", beside the factory ones in
// "Começar de um modelo…" — owner's choice 2026-10-22, the old catalog's rows
// become the church's models). Pure (tested in layoutEditor.test.mjs).
import { normalizeLayout, layoutFields, MIN_SIDE, LAYOUT_CATEGORIES, PALCO_PARTS, PASTOR_PARTS, typeOf, oneLine } from "./layouts.js";

// The Aparece select: every rule of layouts.js (WHEN_IDS) with its words.
export const WHEN = [["always", "Sempre"], ["content", "Com algo no ar"], ["tool", "Com relógio ou timer no ar"], ["tool_only", "Com relógio ou timer, sem letra"], ["idle", "Sem letra nem timer"], ["blank", "Com a tela vazia"], ["video", "Com vídeo no ar"]];

// The rule as the editor's list says it, "" for Sempre (the Aparece select's words).
export const whenLabel = (when) => (when && when !== "always" ? WHEN.find(([k]) => k === when)?.[1] || "" : "");
// The editor's "Mostrar com" state where a rule shows its element.
export const WHEN_STATE = { content: "Exemplo (letra)", tool: "Timer", tool_only: "Timer", idle: "Sem nada no ar", blank: "Sem nada no ar", video: "Vídeo" };
// Why the editor outlines an element instead of drawing it, and what to do
// about it; "" when it is drawn (the canvas's tooltip and the line under it;
// owner 2026-12-16, E1 = A: it was drawn faint).
export function ghostReason(el, state) {
    if (state === "off") return "Escondido pelo olho na lista. Ligue o olho para ele voltar.";
    if (state === "rule") return `Fora deste estado: aparece só ${(whenLabel(el.when) || "").toLowerCase()}. Um clique no contorno mostra a tela em “${WHEN_STATE[el.when] || "No ar"}”, ou troque Aparece para Sempre.`;
    if (state === "empty") return "Sem nada para mostrar neste estado (uma Cifra numa música sem cifra, o Logo sem logo da igreja). Na tela ele só aparece quando tiver o que mostrar.";
    return "";
}

// One line per element type in the Adicionar picker.
export const ELEMENT_HINTS = {
    screen: "o que esta saída projeta (letras, Bíblia, mídia, avisos), em tela cheia ou numa parte; com um elemento Relógio ou timer no layout, o timer sai daqui e fica nele",
    clock: "a hora de agora",
    date: "sábado, 10 de outubro",
    timer: "o que a ferramenta no ar mostra: o tempo restante, o cronômetro, a hora, o texto livre",
    service_time: "há quanto tempo o culto começou",
    air_for: "há quanto tempo o item está no ar",
    air_title: "o nome do item no ar e a posição (2/6)",
    church: "o nome e a cidade da igreja",
    title: "o título e o artista do que está no ar",
    current: "o slide no ar; com a cifra sobre as sílabas quando a letra a tem",
    next: "o slide seguinte",
    next_items: "os itens que vêm depois do que está no ar",
    song_key: "o tom da música",
    bpm: "o andamento da música",
    song_time: "há quanto tempo a música está no ar",
    chords: "o bloco de cifra da música, transponível",
    notes: "as notas da música para a banda",
    monitor: "o que o projetor mostra, em miniatura",
    progress: "um ponto por slide, o do ar em verde; com tempo marcado, cada slide vira um segmento que enche",
    logo: "o logo de Configurações › Igreja",
    text: "um texto seu, sempre o mesmo",
    image: "uma imagem da Mídia",
    part: "o nome da parte no ar (Refrão, Ponte); Introdução antes do 1º slide; a página num PDF",
    band: "uma faixa de ponta a ponta atrás dos elementos; some quando nada nela aparece",
};

// ---- One drawing per screen (owner 2026-11-12, "Editor de telas · Palco",
// and the Pastor in "Telas · fase 2", P = A) ----
// The screens whose page is a factory design dressed by their Ajustes'
// switches (outputPrefs pageDesign): which ids each switch hides, and the
// switch's name in Ajustes › Conteúdo.
export const PAGE_PARTS = {
    "/StageView": { parts: PALCO_PARTS, words: { chords: "Cifra", labels: "Nome da parte", clock: "Relógio e tempo", notes: "Notas para músicos", next: "Próximo", video: "Vídeo" } },
    "/PastorView": { parts: PASTOR_PARTS, words: { clock: "Relógio", next: "Próximos itens" } },
};
export const drawsItself = (path) => Boolean(PAGE_PARTS[path]);

// A design saved from the Palco or the Pastor before they became one
// drawing: seeded from the old factory (its ids start f_) and with no
// Faixa. The Editor says so, with "Voltar ao padrão".
export const fromOldDesign = (path, design) => drawsItself(path) && Boolean(design?.elements?.length) && design.elements.some((e) => String(e.id || "").startsWith("f_") && e.when !== "idle") && !design.elements.some((e) => e.type === "band");

// "Voltar ao padrão…": the question for each screen.
export function resetWords(path, name) {
    if (drawsItself(path)) return { title: "Voltar ao desenho padrão?", text: `O desenho salvo de ${name} sai; a tela volta ao desenho padrão, com as partes de Ajustes › Conteúdo.` };
    return { title: "Voltar à página padrão?", text: `O desenho próprio de ${name} sai; a tela volta a se desenhar sozinha.` };
}

// Why a part of a default drawing is off: a switch of its Ajustes, while
// the screen has no design of its own; "" otherwise.
export function switchReason(el, path, own) {
    const page = PAGE_PARTS[path];
    if (own || !page || !el?.hidden) return "";
    const k = Object.keys(page.parts).find((key) => page.parts[key].includes(el.id));
    return k ? `Desligado em Ajustes › Conteúdo › ${page.words[k]}. Ligue lá para ele voltar.` : "";
}

// The drawing with the switches of its Ajustes turned meanwhile (`was`, `now`:
// the page's drawing before and after, outputPrefs pageDesign): only what the
// switches moved, so a change not saved yet stays and the saved drawing has
// what the screen already shows.
export function followSwitches(design, was, now) {
    const moved = new Map();
    for (const e of now?.elements || []) {
        const b = was?.elements.find((x) => x.id === e.id);
        if (!b) continue;
        const props = Object.fromEntries(Object.entries(e.props || {}).filter(([k, v]) => b.props?.[k] !== v));
        const hidden = Boolean(b.hidden) !== Boolean(e.hidden) ? { hidden: Boolean(e.hidden) } : {};
        if (Object.keys(props).length || "hidden" in hidden) moved.set(e.id, { hidden, props });
    }
    if (!design || !moved.size) return design;
    return { ...design, elements: design.elements.map((e) => { const m = moved.get(e.id); return m ? { ...e, ...m.hidden, props: { ...e.props, ...m.props } } : e; }) };
}

// "Quantos" of Próximos itens: 1 to 10, since the screens draw at least one.
// The field is NumInput (numberField.js), as every number field.
export const COUNT_RANGE = [1, 10];

// ---- The drawing's Fundo (owner 2026-12-22, mark 13 = A) ----
// Picked in the background library like every other (BgChip), as its one spec:
// a picture or a colour, the picture first in a drawing from before that keeps
// both. The song's picture and Escurecer are not part of the pick.
export const fundoOf = (bg) => (bg?.image ? { kind: "image", value: bg.image } : bg?.color ? { kind: "color", value: bg.color } : null);
export const withFundo = (bg, spec) => ({ ...bg, image: spec?.kind === "image" ? spec.value : "", color: spec?.kind === "color" ? spec.value : "" });

// ---- The text bar (TextBar.jsx speaks the theme's keys) ----
// What the bar shows for an element: its weight, align and colour under the
// theme's names, the rest as they are.
export const elementBar = (el) => ({
    font_weight: el?.weight === "bold" ? "bold" : "",
    font_style: el?.font_style || "", text_decoration: el?.text_decoration || "", text_case: el?.text_case || "",
    text_align: el?.align || "left", text_justify: el?.text_justify || "",
    text_color: el?.color || "", text_outline_px: el?.text_outline_px ?? "", text_outline_color: el?.text_outline_color || "",
    line_height: el?.line_height ?? "", letter_spacing: el?.letter_spacing ?? "",
});
// A change from the bar, in the element's fields.
const RENAME = { font_weight: "weight", text_align: "align", text_color: "color" };
export function barToElement(patch) {
    const out = {};
    for (const [k, v] of Object.entries(patch || {})) {
        if (k === "font_weight") out.weight = v === "bold" ? "bold" : "normal";
        else out[RENAME[k] || k] = v;
    }
    return out;
}

// ---- The canvas's geometry (in % of it; out of layouts.js, which every output loads) ----
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const num = (v, d) => (v === "" || v == null || !Number.isFinite(Number(v)) ? d : Number(v));
const round1 = (n) => Math.round(n * 10) / 10;
export const clampRect = (r) => {
    const w = clamp(round1(num(r.w, MIN_SIDE)), MIN_SIDE, 100);
    const h = clamp(round1(num(r.h, MIN_SIDE)), MIN_SIDE, 100);
    return { x: clamp(round1(num(r.x, 0)), 0, 100 - w), y: clamp(round1(num(r.y, 0)), 0, 100 - h), w, h };
};

// A move or a resize snapped to the canvas's edges and centre and to the
// other elements' edges and centres, within `tol` %. -> { rect, guides }:
// the guides ([{ axis: "x" | "y", at }]) are the lines the editor draws.
export function snapRect(rect, others = [], { tol = 1.2, resize = null, margin = 0 } = {}) {
    const xs = [0, 50, 100], ys = [0, 50, 100];
    if (margin > 0) { xs.push(margin, 100 - margin); ys.push(margin, 100 - margin); }
    for (const o of others) { xs.push(o.x, o.x + o.w / 2, o.x + o.w); ys.push(o.y, o.y + o.h / 2, o.y + o.h); }
    const guides = [];
    let { x, y, w, h } = rect;
    const nearest = (cands, v) => { let best = null; for (const c of cands) { const d = Math.abs(c - v); if (d <= tol && (best === null || d < best.d)) best = { c, d }; } return best; };
    if (!resize) {
        // Moving: whichever of the left edge, centre and right edge is nearest a guide.
        const hx = [[x, 0], [x + w / 2, w / 2], [x + w, w]].map(([v, off]) => ({ off, hit: nearest(xs, v) })).filter((c) => c.hit).sort((a, b) => a.hit.d - b.hit.d)[0];
        if (hx) { x = hx.hit.c - hx.off; guides.push({ axis: "x", at: hx.hit.c }); }
        const hy = [[y, 0], [y + h / 2, h / 2], [y + h, h]].map(([v, off]) => ({ off, hit: nearest(ys, v) })).filter((c) => c.hit).sort((a, b) => a.hit.d - b.hit.d)[0];
        if (hy) { y = hy.hit.c - hy.off; guides.push({ axis: "y", at: hy.hit.c }); }
    } else {
        // Resizing: the edge being dragged snaps; the opposite edge stays.
        if (resize.includes("e")) { const hit = nearest(xs, x + w); if (hit) { w = hit.c - x; guides.push({ axis: "x", at: hit.c }); } }
        if (resize.includes("w")) { const hit = nearest(xs, x); if (hit) { w = x + w - hit.c; x = hit.c; guides.push({ axis: "x", at: hit.c }); } }
        if (resize.includes("s")) { const hit = nearest(ys, y + h); if (hit) { h = hit.c - y; guides.push({ axis: "y", at: hit.c }); } }
        if (resize.includes("n")) { const hit = nearest(ys, y); if (hit) { h = y + h - hit.c; y = hit.c; guides.push({ axis: "y", at: hit.c }); } }
    }
    return { rect: clampRect({ x, y, w, h }), guides };
}

// The rect after dragging a handle ("n", "s", "e", "w", "ne", "nw", "se",
// "sw") by dx, dy (%), never thinner than MIN_SIDE and never off the canvas.
export function resizeRect(rect, handle, dx, dy) {
    let { x, y, w, h } = rect;
    if (handle.includes("e")) w = clamp(w + dx, MIN_SIDE, 100 - x);
    if (handle.includes("s")) h = clamp(h + dy, MIN_SIDE, 100 - y);
    if (handle.includes("w")) { const nx = clamp(x + dx, 0, x + w - MIN_SIDE); w += x - nx; x = nx; }
    if (handle.includes("n")) { const ny = clamp(y + dy, 0, y + h - MIN_SIDE); h += y - ny; y = ny; }
    return clampRect({ x, y, w, h });
}

export const moveRect = (rect, dx, dy) => clampRect({ ...rect, x: rect.x + dx, y: rect.y + dy });

// ---- Several elements marked (Ctrl/Shift + click) ----
// The box around some elements, in % of the screen.
export function boxOf(els) {
    if (!els.length) return null;
    const x = Math.min(...els.map((e) => e.x)), y = Math.min(...els.map((e) => e.y));
    return { x, y, w: Math.max(...els.map((e) => e.x + e.w)) - x, h: Math.max(...els.map((e) => e.y + e.h)) - y };
}

// The Alinhar menu: [how, label]. With two or more marked they line up on
// the box around them; one alone lines up on the screen.
export const ALIGN_ACTIONS = [["left", "À esquerda"], ["hcenter", "Ao centro"], ["right", "À direita"], ["top", "Ao alto"], ["vmiddle", "Ao meio"], ["bottom", "Embaixo"]];
export function alignElements(elements, ids, how) {
    const marked = elements.filter((e) => ids.includes(e.id) && !e.locked);
    if (!marked.length) return elements;
    const box = marked.length > 1 ? boxOf(marked) : { x: 0, y: 0, w: 100, h: 100 };
    const at = (e) => {
        switch (how) {
            case "left": return { x: box.x };
            case "hcenter": return { x: box.x + (box.w - e.w) / 2 };
            case "right": return { x: box.x + box.w - e.w };
            case "top": return { y: box.y };
            case "vmiddle": return { y: box.y + (box.h - e.h) / 2 };
            case "bottom": return { y: box.y + box.h - e.h };
            default: return {};
        }
    };
    return elements.map((e) => (ids.includes(e.id) && !e.locked ? { ...e, ...clampRect({ ...e, ...at(e) }) } : e));
}

// Distribuir: three or more marked, the first and the last stay and the
// others move so the gaps between them are equal ("x" across, "y" down).
export function distributeElements(elements, ids, axis = "x") {
    const pos = axis === "x" ? "x" : "y", size = axis === "x" ? "w" : "h";
    const marked = elements.filter((e) => ids.includes(e.id) && !e.locked).sort((a, b) => a[pos] - b[pos]);
    if (marked.length < 3) return elements;
    const first = marked[0], last = marked[marked.length - 1];
    const span = last[pos] + last[size] - first[pos];
    const gap = (span - marked.reduce((n, e) => n + e[size], 0)) / (marked.length - 1);
    const next = new Map();
    let at = first[pos];
    for (const e of marked) { next.set(e.id, round1(at)); at += e[size] + gap; }
    return elements.map((e) => (next.has(e.id) ? { ...e, ...clampRect({ ...e, [pos]: next.get(e.id) }) } : e));
}

// Everything marked moved by dx, dy (%), as one: the group stops at the
// screen's edge instead of squeezing.
export function moveElements(elements, ids, dx, dy) {
    const marked = elements.filter((e) => ids.includes(e.id) && !e.locked);
    const box = boxOf(marked);
    if (!box) return elements;
    const mx = Math.min(100 - box.x - box.w, Math.max(-box.x, dx));
    const my = Math.min(100 - box.y - box.h, Math.max(-box.y, dy));
    return elements.map((e) => (ids.includes(e.id) && !e.locked ? { ...e, ...clampRect({ ...e, x: e.x + mx, y: e.y + my }) } : e));
}

// ---- The grid (optional; kept on this computer, never in the design) ----
export const GRID_STEPS = [["2.5", "2,5 %"], ["5", "5 %"], ["10", "10 %"]];
export const DEFAULT_GRID = { on: false, step: 5 };
// The grid as kept in localStorage: { on, step } with a step it offers.
export function cleanGrid(v) {
    const step = Number(v?.step);
    return { on: v?.on === true, step: GRID_STEPS.some(([k]) => Number(k) === step) ? step : DEFAULT_GRID.step };
}
const toGrid = (n, step) => Math.round(n / step) * step;
// A move or resize on the grid: a move puts the corner on it, a resize the
// edges its handle drags ("n", "se"…); never thinner than a grid square.
export function gridRect(rect, step, handle = null) {
    if (!step) return rect;
    let { x, y, w, h } = rect;
    if (!handle) return clampRect({ x: toGrid(x, step), y: toGrid(y, step), w, h });
    if (handle.includes("e")) w = Math.max(step, toGrid(x + w, step) - x);
    if (handle.includes("s")) h = Math.max(step, toGrid(y + h, step) - y);
    if (handle.includes("w")) { const nx = Math.min(toGrid(x, step), x + w - step); w += x - nx; x = nx; }
    if (handle.includes("n")) { const ny = Math.min(toGrid(y, step), y + h - step); h += y - ny; y = ny; }
    return clampRect({ x, y, w, h });
}

// ---- One state at a time (owner 2026-12-16, mockup "Editor de telas ·
// revisão", E1–E5 = A) ----
// The canvas draws only what shows in the state "Mostrar com" picks; the rest
// is an outline with its name ("Contornos") or nothing ("Esconder"), and the
// magnet is a switch. Both are this computer's, never the design's.
export const OTHERS_MODES = [["contornos", "Contornos"], ["esconder", "Esconder"]];
export const DEFAULT_CANVAS = { others: "contornos", snap: true };
export function cleanCanvas(v) {
    return { others: OTHERS_MODES.some(([k]) => k === v?.others) ? v.others : DEFAULT_CANVAS.others, snap: v?.snap !== false };
}

// The "Mostrar com" state where an element shows (null: any — Sempre). A
// Próximo slide that shows only the page needs a PDF on air.
const WHEN_SOURCE = { content: "sample", tool: "tool", tool_only: "tool", idle: "idle", blank: "idle", video: "video" };
export const homeSource = (el) => (el?.type === "next" && el.props?.show === "page" ? "pdf" : WHEN_SOURCE[el?.when] || null);
// Where a click on an element takes "Mostrar com" (E2 = A): to the state it
// shows in, when it does not show in this one; null = stay (shown, or hidden
// by its eye, or with nothing to say in any state).
export function targetSource(el, state, source) {
    if (state === "shown" || state === "off") return null;
    const home = homeSource(el);
    return home && home !== source ? home : null;
}
// Which elements belong to this state and which to others (the list's two
// groups, E3 = A): another state's is one left out by its rule, or one with
// nothing to say here that would have something in another state.
export const inOtherState = (el, state, source) => Boolean(targetSource(el, state, source));
// The chip of a row: its rule, only where it is not the common one ("Com algo
// no ar"); a row of another state always says where it shows.
export function rowChip(el, other) {
    if (other) return homeSource(el) === "pdf" ? "Com PDF no ar" : whenLabel(el.when);
    return el.when === "content" ? "" : whenLabel(el.when);
}

// The names the editor gives the elements (E3 = A): by their role, so the
// Palco's list never says "Faixa" twice — the strip on top and the bar at the
// bottom, the big clock, the next page, the video, a Texto fixo by its words.
// What is still the same name after that is numbered in the list's order.
const clip = (s, n) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
function roleName(el) {
    const t = typeOf(el.type);
    if (!t) return "";
    if (el.type === "band") return el.y <= 0.5 ? "Faixa de cima" : el.y + el.h >= 99.5 ? "Faixa de baixo" : t.name;
    if (el.type === "text") { const s = oneLine(el.props?.text || ""); return s ? clip(s, 32) : t.name; }
    if (el.type === "next" && el.props?.show === "page") return "Próxima página";
    if (el.type === "screen" && el.when === "video") return "Vídeo no ar";
    if (el.label && el.label !== (t.label || "")) return `${t.name} · ${el.label}`;
    return t.name;
}
// -> Map id -> name, for `elements` in drawing order (the list shows them top first).
export function elementNames(elements) {
    const els = (elements || []).slice().reverse();
    const names = new Map(els.map((e) => [e.id, roleName(e)]));
    const byName = new Map();
    for (const e of els) { const n = names.get(e.id); byName.set(n, [...(byName.get(n) || []), e]); }
    for (const [n, same] of byName) {
        if (same.length < 2) continue;
        // Two clocks: the biggest is the "Hora grande".
        if (same.every((e) => e.type === "clock")) {
            const top = Math.max(...same.map((e) => e.size));
            const big = same.filter((e) => e.size === top);
            if (big.length === 1) { names.set(big[0].id, `${n} grande`); same.splice(same.indexOf(big[0]), 1); }
        }
        if (same.length > 1) same.forEach((e, i) => { if (i) names.set(e.id, `${n} ${i + 1}`); });
    }
    return names;
}

// ---- Precision (E5 = A) ----
// What the canvas measures in, a 1920 × 1080 screen.
const PX = { x: 19.2, y: 10.8 };
export const toPx = (pct, axis) => Math.round(pct * PX[axis]);
// Arrows 0,1 % (about 2 px), Shift 1 %; the fields step the same.
export const NUDGE = { step: 0.1, big: 1 };
// What a drag says beside the element: where it is (moving) or its size
// (resizing) in px, and the gap to the nearest neighbour or edge on each axis
// (`others`: what is drawn now). Gaps: [{ axis, from, to, at, px }] in %,
// `at` the line's place across it.
const overlap = (a0, a1, b0, b1) => a0 < b1 - 0.01 && b0 < a1 - 0.01;
export function dragMeasure(rect, others = [], handle = null) {
    const label = handle ? `L ${toPx(rect.w, "x")} × A ${toPx(rect.h, "y")} px` : `X ${toPx(rect.x, "x")} · Y ${toPx(rect.y, "y")} px`;
    const gap = (axis) => {
        const [p, s, q, t] = axis === "x" ? ["x", "w", "y", "h"] : ["y", "h", "x", "w"];
        const r0 = rect[p], r1 = rect[p] + rect[s], mid = rect[q] + rect[t] / 2;
        let best = { d: r0, from: 0, to: r0, at: mid };
        if (100 - r1 < best.d) best = { d: 100 - r1, from: r1, to: 100, at: mid };
        for (const o of others) {
            if (!overlap(o[q], o[q] + o[t], rect[q], rect[q] + rect[t])) continue;
            const at = (Math.max(o[q], rect[q]) + Math.min(o[q] + o[t], rect[q] + rect[t])) / 2;
            if (o[p] >= r1 - 0.01 && o[p] - r1 < best.d) best = { d: o[p] - r1, from: r1, to: o[p], at };
            if (o[p] + o[s] <= r0 + 0.01 && r0 - (o[p] + o[s]) < best.d) best = { d: r0 - (o[p] + o[s]), from: o[p] + o[s], to: r0, at };
        }
        return best.d >= 0.05 ? { axis, from: best.from, to: best.to, at: best.at, px: toPx(best.d, axis) } : null;
    };
    return { label, gaps: [gap("x"), gap("y")].filter(Boolean) };
}

// Alt + clique picks the element under another (E5 = A): what takes the
// click at a point, top first, and the one below the current pick (the one
// under the top first; past the last, the top again).
export const stackAt = (elements, p, canHit = () => true) =>
    (elements || []).filter((e) => canHit(e) && p.x >= e.x && p.x <= e.x + e.w && p.y >= e.y && p.y <= e.y + e.h).reverse();
export function nextBelow(stack, current) {
    if (!stack.length) return null;
    if (stack.length === 1) return stack[0].id;
    const i = stack.findIndex((e) => e.id === current);
    return stack[i < 0 ? 1 : (i + 1) % stack.length].id;
}

// Zoom from 100 to 400 %: the − and + steps, and Ctrl + the wheel.
export const ZOOM = { min: 1, max: 4 };
export const ZOOM_STEPS = [1, 1.25, 1.5, 2, 2.5, 3, 4];
export function zoomStep(z, dir) {
    if (dir > 0) return ZOOM_STEPS.find((s) => s > z + 0.001) ?? ZOOM.max;
    return [...ZOOM_STEPS].reverse().find((s) => s < z - 0.001) ?? ZOOM.min;
}
export const zoomWheel = (z, deltaY) => Math.round(Math.min(ZOOM.max, Math.max(ZOOM.min, z * (deltaY < 0 ? 1.1 : 1 / 1.1))) * 100) / 100;

// ---- The church's models (ScreenLayout rows) ----
// The rows as models, by name; an unnamed one is "Modelo sem nome".
export function churchModels(rows) {
    return (rows || []).map((r) => normalizeLayout(r)).filter((l) => l.id && l.elements.length)
        .map((l) => ({ ...l, name: l.name || "Modelo sem nome" }))
        .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
}
// The category a screen's model is filed under.
const CATEGORY = { "/StageView": "palco", "/PastorView": "pastor" };
export const modelCategory = (path) => CATEGORY[path] || "publico";
export const categoryLabel = (cat) => LAYOUT_CATEGORIES.find(([k]) => k === cat)?.[1] || "Outros";
// What "Salvar como modelo" writes: the drawing with a name and a category.
export function modelFields(draft, name, path) {
    const f = layoutFields(normalizeLayout({ ...draft, name, category: modelCategory(path) }));
    return { ...f, elements: f.elements.map(({ id: _id, ...e }) => e) };
}
// A name already taken by another model (asked again, never overwritten).
export const modelNameTaken = (models, name) => (models || []).some((m) => m.name.trim().toLocaleLowerCase("pt-BR") === String(name || "").trim().toLocaleLowerCase("pt-BR"));
