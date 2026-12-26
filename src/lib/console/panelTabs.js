// The console's tab rows that the operator trims (owner's design
// 2026-10-13): the panel beside the Prévia and the Biblioteca. Each ends in
// a (+) that lists every tab with a check mark: checked = the tab shows, in
// the list's order; at least one always stays; "Restaurar abas padrão" puts
// the defaults back. Saved per computer with the console's arrangement
// (`layout.tabs`, layout.js). Pure: Console.jsx and the panels render it.

// Every tab a row can show, in the order the row and the (+) list them.
// `on`: checked by default.
export const PANEL_TABS = {
    panel: [
        { id: "notas", name: "Notas", on: true },
        // Avisos (owner 2026-11-09, mockup "Avisos · um lugar só", A1 = A):
        // the Aviso rápido on top and the church's avisos under it, the one
        // place they live (the Biblioteca is for songs and media only). It
        // was "aviso", the Aviso rápido alone: RENAMED carries old saves.
        { id: "avisos", name: "Avisos", on: true },
        { id: "timers", name: "Timers", on: true },
        // The Equipe's song requests and the chat with it (PedidosTab.jsx,
        // ChatTab.jsx). Off since 2026-12-26: their door is the balloon of the
        // top bar, under the Setlist (TeamPane.jsx); here for who wants them in
        // Ferramentas too, its own window above all.
        { id: "pedidos", name: "Pedidos" },
        { id: "chat", name: "Chat" },
        // "Relógio" since the panel itself is Ferramentas (owner 2026-12-26).
        { id: "ferramentas", name: "Relógio", hint: "relógio, cronômetro, timer" },
        { id: "historico", name: "Esteve no ar" },
    ],
    lib: [
        { id: "letras", name: "Letras", on: true },
        { id: "imagens", name: "Imagens", on: true },
        { id: "videos", name: "Vídeos", on: true },
        // Off at first (owner 2026-10-14): checked in the (+), each takes its
        // files out of the tab that held them (libMediaKinds).
        { id: "audios", name: "Áudios", hint: "músicas, playbacks, efeitos" },
        { id: "apresentacoes", name: "Apresentações", hint: "PDF e PowerPoint" },
    ],
};

// The Media types a Biblioteca tab lists. Áudios and Apresentações, when
// shown, take their files out of Vídeos and Imagens; hidden, those tabs keep
// them, so no file is ever out of reach. `shown`: the ids of the tabs shown.
const MEDIA_TABS = {
    imagens: ["image", "gif", "pdf", "powerpoint"],
    videos: ["video", "audio"],
    audios: ["audio"],
    apresentacoes: ["pdf", "powerpoint"],
};
export function libMediaKinds(tab, shown = []) {
    const kinds = MEDIA_TABS[tab];
    if (!kinds) return null;
    if (tab === "imagens" && shown.includes("apresentacoes")) return kinds.filter((k) => !MEDIA_TABS.apresentacoes.includes(k));
    if (tab === "videos" && shown.includes("audios")) return kinds.filter((k) => k !== "audio");
    return kinds;
}

// What each (+) list is headed with.
export const TABS_MENU_TITLE = { panel: "Mostrar neste painel", lib: "Mostrar na Biblioteca" };

const ids = (row) => PANEL_TABS[row].map((t) => t.id);

export const DEFAULT_TABS = Object.fromEntries(Object.keys(PANEL_TABS).map((row) => [row, PANEL_TABS[row].filter((t) => t.on).map((t) => t.id)]));

// Tabs that changed id: a saved list keeps them under the new one. The
// Ferramentas panel's "aviso" (the Aviso rápido alone) is "avisos" since 2026-11-09;
// the Biblioteca's "avisos" is gone (the avisos live in the Ferramentas panel).
const RENAMED = { panel: { aviso: "avisos" }, lib: {} };
const renamed = (row, list) => list.map((id) => RENAMED[row]?.[id] || id);

// One row's saved list made safe: known ids only, in the list's order, no
// repeats; nothing left (or not a list) is the defaults.
export function normalizeRow(row, saved) {
    const want = new Set(Array.isArray(saved) ? renamed(row, saved) : []);
    const out = ids(row).filter((id) => want.has(id));
    return out.length ? out : [...DEFAULT_TABS[row]];
}

// The tabs a save from before `seen` already knew: every one that existed
// before Pedidos and Chat (Rodada Q). Never add to it.
const KNOWN_BEFORE_SEEN = {
    panel: ["notas", "aviso", "timers", "ferramentas", "historico"],
    lib: ["letras", "imagens", "videos", "avisos", "audios", "apresentacoes"],
};

// Every row of a saved `layout.tabs` (an old save has none: the defaults).
// A tab that comes checked by default appears once on a computer whose list
// was saved before it existed (owner 2026-10-24: the Chat stayed hidden after
// the update); `seen` keeps, per row, every tab that computer has met, so a
// tab the operator hides afterwards stays hidden.
// Pedidos and Chat leave a saved list once per computer (`teamMoved`, owner
// 2026-12-26: they have the balloon); a list that held nothing else is the
// defaults, and checked again they stay. `teamStays`: Ferramentas lives in a
// window of its own, for whoever reads them on another monitor, so the list
// is left alone until it comes back.
const TEAM = ["pedidos", "chat"];
export function normalizeTabs(saved, { teamStays = false } = {}) {
    const out = {};
    const moved = saved?.teamMoved === true;
    for (const row of Object.keys(PANEL_TABS)) {
        const list = saved?.[row];
        if (!Array.isArray(list)) { out[row] = [...DEFAULT_TABS[row]]; continue; }
        const seen = Array.isArray(saved?.seen?.[row]) ? saved.seen[row] : KNOWN_BEFORE_SEEN[row];
        const fresh = DEFAULT_TABS[row].filter((id) => !seen.includes(id));
        const known = normalizeRow(row, [...list, ...fresh]);
        out[row] = row === "panel" && !moved && !teamStays ? normalizeRow(row, known.filter((id) => !TEAM.includes(id))) : known;
    }
    if (moved || !teamStays) out.teamMoved = true;
    out.seen = Object.fromEntries(Object.keys(PANEL_TABS).map((row) => [row, ids(row)]));
    return out;
}

// A tab checked or unchecked in the (+). The last one shown stays (the same
// list back, so the caller can tell nothing changed).
export function toggleTab(row, list, id) {
    const cur = normalizeRow(row, list);
    if (!ids(row).includes(id)) return cur;
    if (cur.includes(id)) return cur.length > 1 ? cur.filter((x) => x !== id) : cur;
    return normalizeRow(row, [...cur, id]);
}

// A tab made sure to show (a menu that leads to it, as KERYX › Avisos).
export const showTab = (row, list, id) => normalizeRow(row, [...normalizeRow(row, list), id]);

// The (+) list: every tab with its check.
export const tabsMenu = (row, list) => {
    const cur = normalizeRow(row, list);
    return PANEL_TABS[row].map((t) => ({ ...t, checked: cur.includes(t.id), last: cur.length === 1 && cur[0] === t.id }));
};

// The tabs on screen, in order.
export const shownTabs = (row, list) => {
    const cur = normalizeRow(row, list);
    return PANEL_TABS[row].filter((t) => cur.includes(t.id));
};

// The tab in front: the one chosen while it shows, else the first shown.
export const activeTab = (row, list, current) => {
    const cur = normalizeRow(row, list);
    return cur.includes(current) ? current : cur[0];
};
