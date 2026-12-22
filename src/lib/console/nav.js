// The window stack (owner 2026-10-14, Rodada C: "uma janela, com Voltar").
// Every floating page — Configurações, the six views and the two editors —
// lives in ONE window over the console, with the Configurações frame: the
// title bar, the page's tools and the (x) "Fechar · Esc". Opening something
// from INSIDE a window pushes a page onto this stack in the same window,
// with "← where it came from"; Voltar and Esc pop one level (the first
// level closes), the (x) closes the whole stack, and every exit goes
// through the top page's unsaved guard (Console.jsx routes it). Pure data,
// no DOM, so node --test checks it (nav.test.mjs).
//
// An entry: { page, props, back, key }.
//   page  — one of PAGE_TITLES' keys.
//   props — what the page needs (a song id, a screen path…).
//   back  — the Voltar chip's label: the TITLE of where it came from
//           ("Temas", "Planejar o culto"); null on a first level.
//   key   — remount identity: a new key remounts the page, the same key
//           keeps it (retitling a new row after its first save).
import { panelTitle, panelFromParams } from "./detach.js";

// The window title of each page (the bar's kx-section).
export const PAGE_TITLES = {
    config: "Configurações",
    planner: "Planejar o culto",
    media: "Mídia",
    notice: "Aviso",
    song: "Editor de música",
    // Rodada D4: the song's marks, pushed from the Editor de música.
    sync: "Marcar os tempos",
    // Editar vídeo / Editar áudio (owner 2026-12-07): a Mídia file's ONE
    // window — its information, its cut and, if wanted, a lyric
    // (MediaEditor.jsx). props { id, song? }.
    mediaedit: "Editar vídeo",
    school: "Escola bíblica",
    material: "Material",
    reports: "Relatórios",
    theme: "Editor de temas",
    screen: "Editor da tela",
    // A dock panel in a window of its own (detach.js, PanelPage.jsx): the
    // bar reads the module's name (pageTitle); never on the console's stack.
    panel: "Painel",
};
// The title an entry's bar shows: a panel's is its module's name.
export const pageTitle = (e) => (e?.page === "panel" ? panelTitle(e.props?.module) : PAGE_TITLES[e?.page] || "");

// The pages that take the larger Editor window (CSS .win-dialog.is-editor);
// navigating between sizes animates the frame (console.css).
const EDITOR_PAGES = new Set(["theme", "screen", "sync", "mediaedit"]);
export const isEditorPage = (page) => EDITOR_PAGES.has(page);
// The window's size class follows the page on top.
export const winSize = (stack) => (isEditorPage(top(stack)?.page) ? "editor" : "standard");

let seq = 0;
const entry = ({ page, props = {}, back = null, key = null }) => {
    if (!PAGE_TITLES[page]) throw new Error(`unknown window page: ${page}`);
    seq += 1;
    return { page, props, back, key: key ?? `w${seq}` };
};

// A window opened from the console (the menu, the Biblioteca, a URL):
// one level, no Voltar.
export const openStack = (spec) => [entry({ ...spec, back: null })];

// Opened from INSIDE the window: a new level with "← from" (the title of
// the page, or the Configurações section, it came from).
export const push = (stack, spec, from) => [...stack, entry({ ...spec, back: from || PAGE_TITLES[top(stack)?.page] || null })];

// Voltar / Esc: one level up (closing the window is the caller's business
// when only one level is left).
export const pop = (stack) => stack.slice(0, -1);

export const top = (stack) => (stack && stack.length ? stack[stack.length - 1] : null);
export const backLabel = (stack) => top(stack)?.back || null;

// The same page with other props. A remount (another theme, another
// screen) gets a new key; keep: true keeps the key, so the page only
// retitles (a new row saved for the first time keeps its state).
export const replaceTop = (stack, props, { keep = false } = {}) => {
    const t = top(stack);
    if (!t) return stack;
    return [...pop(stack), entry({ page: t.page, props, back: t.back, key: keep ? t.key : null })];
};

// The ?song= / ?config= style query params still open their page at launch
// (the old desktop routes land here), and they are what a detached page's
// window opens with (/Janela, detachSpec below); null when none asks for a
// window. "1" (and a planner's "new") means "no row in particular".
const some = (v) => (v && v !== "1" ? v : null);
// addTo: where a new song, aviso or file goes once saved — "setlist" or
// { serviceId }, the culto it was opened from (WinPages addNoticeTo) —, in a
// URL as one word (DEZ-180).
const addToQuery = (p) => (p.addTo === "setlist" ? { addTo: "setlist" } : p.addTo?.serviceId ? { addTo: p.addTo.serviceId } : {});
const addToProps = (v) => (v ? { addTo: v === "setlist" ? v : { serviceId: v } } : {});
export const stackFromParams = (params) => {
    const get = (k) => params.get(k);
    // A dock panel's window (Painéis em janela): ?page=panel&module=<id>.
    if (get("page") === "panel") { const m = panelFromParams(params); return m ? openStack({ page: "panel", props: { module: m } }) : null; }
    if (get("config")) return openStack({ page: "config", props: some(get("config")) ? { section: get("config") } : {} });
    // ?mediaedit=<media id>&song=<id>: Editar vídeo, on that lyric (before
    // ?song=, which alone is the Editor de música).
    if (get("mediaedit")) return openStack({ page: "mediaedit", props: { id: get("mediaedit"), ...(some(get("song")) ? { song: get("song") } : {}) } });
    // ?song=<id>&sync=1: the Editor de música, Sincronizar opening on top.
    if (get("song")) return openStack({ page: "song", props: { id: get("song"), ...(get("sync") ? { sync: true } : {}), ...addToProps(get("addTo")) } });
    if (get("planner")) { const id = some(get("planner")); return openStack({ page: "planner", props: id && id !== "new" ? { serviceId: id } : {} }); }
    if (get("media")) return openStack({ page: "media", props: addToProps(get("addTo")) });
    if (get("notice")) return openStack({ page: "notice", props: { id: get("notice"), ...addToProps(get("addTo")) } });
    if (get("material")) return openStack({ page: "material", props: { id: get("material") === "new" ? null : get("material"), classId: get("class") || "" } });
    if (get("school")) return openStack({ page: "school" });
    if (get("reports")) return openStack({ page: "reports" });
    // The editors (the old /Editor window's deep links too).
    if (get("theme")) return openStack({ page: "theme", props: { id: get("theme") } });
    if (get("screen")) return openStack({ page: "screen", props: { path: get("screen") } });
    return null;
};

// "Destacar em janela" (Rodada F5, owner 2026-10-16: every page of THE
// window): the page on top moves to a window of its own, /Janela
// (src/pages/Janela.jsx), for whoever works watching another monitor.
// -> { pop, page, query }: how many levels leave the console's window,
// the page the new window shows (its window name, keryx-janela-<page>)
// and its params, which stackFromParams reads back; null when the page on
// top cannot stand alone. Sincronizar answers to the Editor de música
// below it (its Aplicar fills that editor's draft), so the two go
// together: ?song=<id>&sync=1. What the console keeps outside the stack
// comes in `at`: the Configurações section. Planejar o culto keeps the culto
// of its tab in front in its props (Rodada O, O9: its tabs are its own, not
// the console's culto), so the detached window opens on that tab. And the
// page's own Salvar, when its guard asked on the way out: `saved` { key,
// props } is that page as it was retitled — a new aviso, now a row, or one
// whose row was gone and that Salvar made anew ("Salvar como novo",
// rowSave.js, DEZ-442); a song on its open timeline stays on it, which its
// Salvar does not say.
export const detachSpec = (stack, at = {}) => {
    const t = top(stack);
    if (!t) return null;
    const p = (at.saved?.key === t.key ? at.saved.props : t.props) || {};
    const one = (page, query) => ({ pop: 1, page, query: new URLSearchParams({ page, ...query }).toString() });
    switch (t.page) {
        case "config": return one("config", { config: at.section || "1" });
        case "planner": return one("planner", { planner: p.serviceId || "1" });
        case "media": return one("media", { media: "1", ...addToQuery(p) });
        case "notice": return one("notice", { notice: p.id || "new", ...addToQuery(p) });
        // A pasted lyric (draft) lives in the page alone until it is saved.
        case "song": return p.draft ? null : one("song", { song: p.id || "new", ...(("sync" in p ? p.sync : t.props?.sync) ? { sync: "1" } : {}), ...addToQuery(p) });
        case "school": return one("school", { school: "1" });
        case "material": return one("material", { material: p.id || "new", ...(p.classId ? { class: p.classId } : {}) });
        case "reports": return one("reports", { reports: "1" });
        case "theme": return one("theme", { theme: p.id || "new" });
        case "screen": return one("screen", { screen: p.path || "/Projection" });
        // Only ever a /Janela's own first level (its URL follows it on F5).
        case "panel": return p.module ? one("panel", { module: p.module }) : null;
        // Its props are ids only (the lyric in front rides in them), so it stands alone.
        case "mediaedit": return p.id ? one("mediaedit", { mediaedit: p.id, ...(p.song ? { song: p.song } : {}) }) : null;
        case "sync": {
            const below = stack.length > 1 ? stack[stack.length - 2] : null;
            if (below?.page !== "song" || !below.props?.id || below.props.id === "new") return null;
            return { pop: 2, page: "song", query: new URLSearchParams({ page: "song", song: below.props.id, sync: "1" }).toString() };
        }
        default: return null;
    }
};
// A detach under way (`request`: { spec, keys }, the levels still to leave)
// asked page `key` to leave, and this is what the page answered: a promise,
// settled once its guard is done. -> true when it is still there (Continuar,
// a save that failed, or it only closed something of its own): the request is
// over. Left pending, a Salvar made much later opened a window by surprise
// (audit 2026-12-22, DEZ-141). A page that answers nothing is not judged.
export async function staysPut(request, key, answer) {
    if (typeof answer?.then !== "function") return false;
    await answer;
    return request.keys[request.keys.length - 1] === key;
}
// Levels of the window leaving one at a time, top first, each through its
// own guard (mode "detach"): Destacar, the (x) over several pages, what is
// asked from outside while a page is open (a toast's button, a detached
// window). `ask(key)` runs that page's guard and gives back its answer; the
// guard, once the page may leave, calls `left`: true when that was a step of
// the request (`gone` pops the page, the next one is asked). `run` comes
// after the last one; `stay` when a page stays (Continuar, a save that
// failed, Esc, another request), and then nothing runs later by surprise.
export function createLeaving(ask) {
    let now = null;
    const end = (d, how) => { if (d && now === d) { now = null; d[how]?.(); } };
    const step = () => {
        const d = now;
        const key = d.keys[d.keys.length - 1];
        staysPut(d, key, ask(key)).then((stays) => { if (stays) end(d, "stay"); }).catch(() => {});
    };
    return {
        // `keys`: the levels to leave, the top one last.
        start(keys, { run = null, stay = null } = {}) {
            end(now, "stay");
            if (!keys.length) { run?.(); return; }
            now = { keys: [...keys], run, stay };
            step();
        },
        left(key, gone) {
            const d = now;
            if (!d || d.keys[d.keys.length - 1] !== key) { end(d, "stay"); return false; }
            d.keys.pop();
            gone();
            if (d.keys.length) step(); else end(d, "run");
            return true;
        },
        drop() { end(now, "stay"); },
    };
}

// Configurações asked from a detached window while this one may hold a page
// being edited (DEZ-174). -> { leave, stack }: the pages that must leave
// first, each through its guard, and the stack then. Over any other page it
// is a level above it (Voltar goes back to the draft); there is never a
// second one, since both would share the one section.
export function configFromOutside(stack) {
    const at = stack.findIndex((e) => e.page === "config");
    if (at >= 0) return { leave: stack.slice(at + 1).map((e) => e.key), stack: stack.slice(0, at + 1) };
    return { leave: [], stack: stack.length ? push(stack, { page: "config" }) : openStack({ page: "config" }) };
}

// A dock panel's window told that the panel went back to the console: it
// closes, unless a page is open over the panel (a new aviso half written),
// which leaves through its guard first (DEZ-175).
export const panelClosing = (stack) => (stack.length > 1 ? "ask" : "close");

// The detached page's window: one per kind of page (opening it again
// navigates that one, whose unsaved guard still asks).
export const janelaName = (page) => `keryx-janela-${page}`;
