// What a key press on the console means. A live shortcut never overrides a
// focused control: Enter on a focused button, tab, row or menu item
// activates that control, and only sends the Prévia when nothing interactive
// has focus (or focus is on the Program/Preview area itself). Ctrl/Cmd+Enter
// sends from anywhere except text fields. Plain JS, no DOM imports, so
// node --test can check it with stand-in elements.
//
// target: the event target, read through `closest(selector)` and `tagName`
// (window or document when nothing has focus).
//
// A <select> is a control, not a text field (audit C-03: as text it took
// every live key, and typing a reference switched the Bíblia's edition). A
// mouse pick gives the focus back (selectPick.js); one reached with Tab
// keeps ↑/↓, PageUp/PageDown and Space (they walk or open it) and the
// letters the console does not use (its type-ahead). Enter, ←/→, B/L/C,
// Esc, / and the Bíblia's quick jump are the console's.

// liveAction and the focus rules it reads live in liveKeys.js (the outputs
// load that one alone); everything is exported from here as before.
import { isSelect, isAltGr, focusKind, letterKeys, LETTER } from "./liveKeys.js";
import { airShortcut } from "./airActions.js";
export { focusKind, liveAction, LETTER_KEYS, letterKeys, allowsLiveActionRepeat, HELD_STEP_MS } from "./liveKeys.js";

const FIXED_HINTS = { send: "Enter", end: "Esc", undo: "Ctrl+Z", env: "Ctrl+B", delete: "Delete", rename: "F2" };

// The key a menu or a tooltip names for an action under that choice, or
// null when no key does it (Tela preta with the letters off). bible: the
// Bíblia is on screen, where L and C start a reference while the letters are
// on (quickJumpKey), so there they are nobody's hint (UX-011).
export function keyHint(action, letters = "on", { bible = false } = {}) {
    const mode = letterKeys(letters);
    // Keys that do not depend on the letter choice. send/end/undo are
    // liveAction's (keys.test.mjs pins them); delete/rename are the lists'
    // own (gridNav.js, the Mídia and the Escola), named here so no menu types
    // them by hand — a menu shows them only where its list handles the key.
    if (action in FIXED_HINTS) return FIXED_HINTS[action];
    if (action === "search") return mode === "on" ? "/" : "Ctrl+F";
    if (mode === "off") return null;
    if (action === "help") return "?";
    const k = Object.keys(LETTER).find((x) => LETTER[x] === action);
    if (!k || (bible && mode === "on" && k !== "b")) return null;
    return mode === "shift" ? `Shift+${k.toUpperCase()}` : k.toUpperCase();
}

// Esc with something on air and nothing open (vistoria 2026-12-07, V5 = A;
// User.esc_key): the church's choice. "end" is the default and what it
// always did.
export const ESC_KEYS = [["end", "Encerra na hora"], ["ask", "Pergunta antes"], ["off", "Não encerra"]];
export const escKey = (v) => (v === "ask" || v === "off" ? v : "end");
export const ESC_KEYS_HINT = {
    end: "o aviso traz Desfazer por 8 s",
    ask: "a mesma pergunta do botão Encerrar",
    off: "Esc só fecha menus e janelas; encerrar é pelo botão",
};
// The double click on a row (V6 = A; User.double_click).
export const DOUBLE_CLICK = [["send", "Envia ao ar"], ["prepare", "Só prepara"]];
export const doubleClick = (v) => (v === "prepare" ? "prepare" : "send");
export const DOUBLE_CLICK_HINT = {
    send: "biblioteca, setlist, slides, versículos e mídia",
    prepare: "como um clique; enviar é Enter ou o botão Enviar ao ar",
};
const ESC_LABEL = {
    end: "Tirar tudo do ar na hora, música incluída (o aviso traz Desfazer) ou fechar o que está aberto",
    ask: "Fechar o que está aberto; com nada aberto, perguntar se encerra a projeção",
    off: "Fechar o que está aberto (não encerra a projeção: use o botão Encerrar)",
};

// What each choice means, for Configurações › Console (under the choice).
export const LETTER_KEYS_HINT = {
    on: "B, L, C, R, 1 a 9, / e ? agem sozinhas, como no Holyrics",
    shift: "Shift+B, Shift+L, Shift+C, Shift+R e Shift+1 a 9; ? mostra os atalhos; Ctrl+F busca",
    off: "nenhuma letra age sozinha; Ctrl+F busca",
};


// Every shortcut, as the operator reads it: the ? list and Configurações ›
// Console draw this table, and keys.test.mjs checks it against liveAction
// both ways, for each choice of the letter keys (a key the console handles
// is listed; a listed key does what it says). probe: a key press that
// triggers it (null: not a key — a double click, typing a reference, the
// zoom, which the main process handles: electron/consoleZoom.cjs).
export function shortcutsFor(letters = "on", { esc = "end", dbl = "send" } = {}) {
    const mode = letterKeys(letters);
    const shift = mode === "shift";
    const letter = (k, label, action) => (mode === "off" ? [] : [{ keys: shift ? `Shift+${k}` : k, label, action, probe: { key: shift ? k : k.toLowerCase(), shiftKey: shift } }]);
    return [
        ...SHORTCUTS_HEAD.filter((s) => s.keys !== "Duplo clique" || doubleClick(dbl) === "send"),
        ...letter("B", airShortcut("black"), "black"),
        ...letter("L", airShortcut("logo") + (shift ? "" : IN_BIBLE), "logo"),
        ...letter("C", airShortcut("clear") + (shift ? "" : IN_BIBLE), "clear"),
        // slideKey's: on the song on air, never in the Bíblia.
        ...letter("1 a 9", "Com letra no ar: ir ao slide com esse número (na Bíblia o número começa uma referência)", "slide").map((s) => ({ ...s, probe: { key: shift ? "!" : "1", code: "Digit1", shiftKey: shift } })),
        ...letter("R", "Com letra no ar: ir ao próximo refrão (na Bíblia a letra começa uma referência)", "chorus"),
        ...SHORTCUTS_MID.map((s) => (s.keys === "Esc" ? { ...s, label: ESC_LABEL[escKey(esc)] } : s)),
        mode === "on"
            ? { keys: "/  Ctrl+F", label: "Buscar em tudo (em Configurações: buscar nas configurações)", action: "search", probe: { key: "/" }, also: [["search", { key: "f", ctrlKey: true }]] }
            : { keys: "Ctrl+F", label: "Buscar em tudo", action: "search", probe: { key: "f", ctrlKey: true } },
        ...SHORTCUTS_LISTS,
        ...(mode === "off" ? [] : [{ keys: "?", label: "Esta lista", action: "help", probe: { key: "?", shiftKey: true } }]),
        { keys: "Ctrl+=  Ctrl+−", label: "Zoom do console: aumentar / diminuir, também Ctrl+roda do mouse (Ctrl+0 volta a 100 %; as saídas não mudam)", action: null, probe: null },
        // Pressed in the output's own window (electron/outputs-manager.cjs), not in the console.
        { keys: "Ctrl+W", label: "Numa saída (projetor, palco…): fechar essa saída", action: null, probe: null },
    ];
}
// Where L and C are the reference's (quickJumpKey), the button does it.
const IN_BIBLE = " (na Bíblia a letra começa uma referência: use o botão)";
const SHORTCUTS_HEAD = [
    { keys: "Ctrl+Enter", label: "Enviar a Prévia ao ar (de qualquer lugar)", action: "send", probe: { key: "Enter", ctrlKey: true } },
    { keys: "Enter", label: "Enviar ao ar (depois de clicar numa música ou versículo)", action: "send", probe: { key: "Enter" } },
    { keys: "Duplo clique", label: "Enviar o item ao ar na hora (biblioteca, setlist, slides, versículos)", action: null, probe: null },
    { keys: "← →", label: "Slide ou versículo anterior / próximo no ar", action: "prev", probe: { key: "ArrowLeft" }, also: [["next", { key: "ArrowRight" }]] },
    { keys: "PageUp PageDown", label: "Passador de slides: anterior / próximo no ar (como ← →)", action: "prev", probe: { key: "PageUp" }, also: [["next", { key: "PageDown" }]] },
    { keys: "↑ ↓", label: "Mover a seleção (destacada) sem mudar o que está no ar", action: "selUp", probe: { key: "ArrowUp" }, also: [["selDown", { key: "ArrowDown" }]] },
    { keys: "Espaço", label: "Tocar / pausar", action: "play", probe: { key: " " } },
];
const SHORTCUTS_MID = [
    { keys: "Esc", label: "Tirar tudo do ar na hora, música incluída (o aviso traz Desfazer) ou fechar o que está aberto", action: "end", probe: { key: "Escape" } },
    { keys: "Ctrl+Z", label: "Desfazer o Esc ou o Encerrar (enquanto o aviso mostra Desfazer)", action: "undo", probe: { key: "z", ctrlKey: true } },
    { keys: "Letra", label: "Na Bíblia: digitar a referência (ex.: jo 3 16)", action: null, probe: null },
    { keys: FIXED_HINTS.env, label: "Ir para a Bíblia ou voltar ao Console", action: "env", probe: { key: "b", ctrlKey: true } },
];
// Not liveAction's: the lists' (gridNav.js, multiSelect.js, dropOrder.js),
// the pages' own, the menu bar's (menuNav.js) and the search's.
const SHORTCUTS_LISTS = [
    { keys: "Enter  ↓", label: "Na busca da Biblioteca: pôr a primeira na prévia / entrar na lista", action: null, probe: null },
    { keys: FIXED_HINTS.rename, label: "Renomear a linha em foco, ou editar o slide", action: null, probe: null },
    { keys: FIXED_HINTS.delete, label: "Excluir ou tirar o que está marcado (pergunta)", action: null, probe: null },
    { keys: "Ctrl+A", label: "Marcar a lista toda (Ctrl ou Shift + clique: vários)", action: null, probe: null },
    { keys: "Alt+↑  Alt+↓", label: "Mover a linha em foco na setlist", action: null, probe: null },
    { keys: "Ctrl+S", label: "Salvar a página aberta", action: null, probe: null },
    { keys: "Alt+letra", label: "Abrir um menu da barra (a letra sublinhada)", action: null, probe: null },
    { keys: "Shift+Enter", label: "Na busca: adicionar à setlist (Ctrl+Enter envia)", action: null, probe: null },
];
export const SHORTCUTS = shortcutsFor("on");

// Esc closes the topmost thing open over the console, one per press, and
// only with nothing open ends the projection (live safety: closing a menu
// must never take the screens down). Topmost first: a context menu, a
// popover or dialog (the menu, Saídas, the palette, Verificar…), then the
// WINDOW — Configurações, the views and the editors are pages of one
// floating window since Rodada C (src/lib/console/nav.js): Esc there goes
// to the top page's registered request, whose unsaved guard may ask, and
// pops one level ("← Voltar") or, at the first, closes — then the Camadas
// drawer. A text field's first Esc only leaves the field (liveAction's
// "blur"), before any of these.
// layers: { menu, confirm, library, popover, dialog, window, countdown,
// drawer, selection, edit } (truthy = open) -> the layer to close, or "end".
// "dialog": one a panel or a page drew itself (layerStore.js: Exportar vídeo
// com a letra, Editar este slide…), over its page, under what the console
// asks.
// "edit" (Ver › Editar layout) is the outermost: Esc leaves the edit mode
// before it would end the projection. The background library opens from a
// popover or any window page, always on top: it closes right after a
// right-click menu (and the "Excluir?" question, which is over everything).
// "countdown" (the Setlist automática's "Próximo em 5 s", Rodada N2) is
// cancelled before anything on the console itself, so Esc never ends the
// air while the next item is about to go.
// "selection" (items marked in a console list, multiSelect.js, owner
// 2026-10-21 M7): cleared before the air ends, so with something marked the
// first Esc never takes anything off the screens. A page of THE window clears
// its own selection through its escRef ("window", above).
export const ESC_ORDER = ["menu", "confirm", "library", "popover", "dialog", "window", "countdown", "drawer", "selection", "edit"];
export function escapeTarget(layers = {}) {
    return ESC_ORDER.find((k) => Boolean(layers[k])) || "end";
}

// With anything open over the console only Tela preta and Logo reach the
// screens (audit 2026-11-26, UX-003). The same `layers` as escapeTarget's:
// the quick jump, Esc and the live keys read ONE object, so an open question
// can no longer be left out of one of the three (DEZ-399: the `ask` was, and
// ←/→, C and Espaço changed the screens under it). window: THE window,
// unless its page is one that projects (the Escola, a detached panel).
const OVER = ["menu", "confirm", "library", "popover", "dialog"];
export const overConsole = (layers = {}) => OVER.some((k) => Boolean(layers[k]));
export const liveKeyPasses = (action, layers = {}) => action === "black" || action === "logo" || !(layers.window || overConsole(layers));

// An Esc that only left a text field (audit 2026-11-26, UX-004): the next
// Esc within ESC_GRACE_MS never ends the projection. Two quick Escs from the
// Biblioteca's search (one to leave it, one "to be sure") took the song off
// the screens. leftFieldAt: when Esc last left a field (performance.now()),
// null when it never did.
export const ESC_GRACE_MS = 1000;
export const escEndsAir = (leftFieldAt, now) => !(Number.isFinite(leftFieldAt) && now >= leftFieldAt && now - leftFieldAt < ESC_GRACE_MS);

// In the Bible environment, typing a reference opens the quick jump (as in
// Holyrics): a letter or digit, nothing focused, no modifier. "B" stays Tela
// preta (no book of the Portuguese canon starts with B); L and C start books
// (Lucas, Levítico, Crônicas, Colossenses…), so there they type — unless
// the letter keys are "com Shift": then Shift+B/L/C are the screen keys. A
// focused select does not keep them (its type-ahead switched the edition, C-03).
// -> the character to start with, or null.
export function quickJumpKey(e, letters = "on") {
    // A Tab-focused tab, button or verse cell has no letter input of its own:
    // a reference still starts the quick jump there, never L/C on the screens
    // (audit 2026-11-28, A11Y-001). A select keeps the C-03 rule: the jump wins.
    if (focusKind(e.target) === "text") return null;
    if ((e.ctrlKey || e.metaKey || e.altKey) && !isAltGr(e)) return null;
    if (typeof e.key !== "string" || e.key.length !== 1) return null;
    if (e.key === "b" || e.key === "B") return null;
    if (letterKeys(letters) === "shift" && e.shiftKey && LETTER[e.key.toLowerCase()]) return null;
    return /[\p{L}\d]/u.test(e.key) ? e.key : null;
}

// The same with something open over the Bíblia (over: overConsole, or the
// quick jump itself): the letter is still a reference's there, so it does
// nothing — L over Recentes put the Logo on the screens.
// -> { jump: the character } | { held: true } | null (not a reference's key)
export function bibleKey(e, letters = "on", over = false) {
    const jump = quickJumpKey(e, letters);
    return !jump ? null : over ? { held: true } : { jump };
}

// 1 to 9 and R jump on the song on air (audit UX-018, owner 2026-12-22, mark
// 16 = A; where they go: slideJump.js). Under the church's "Teclas de uma
// letra" like B, L and C: alone, with Shift (there the digit is a sign, "!",
// so the key itself says it) or never. The console's and its detached
// windows' alone, never an output's (liveKeys.js), and never in the Bíblia,
// where they start a reference: the page asks only outside it. A select
// keeps them (its type-ahead). -> 1–9 | "chorus" | null
export function slideKey(e, letters = "on") {
    const mode = letterKeys(letters);
    if (mode === "off" || typeof e.key !== "string" || focusKind(e.target) === "text" || isSelect(e.target)) return null;
    if (e.ctrlKey || e.metaKey || e.altKey || (mode === "shift" && !e.shiftKey)) return null;
    if (e.key === "r" || e.key === "R") return "chorus";
    const digit = /^[1-9]$/.exec(e.key)?.[0] || (mode === "shift" && /^Digit([1-9])$/.exec(e.code || "")?.[1]);
    return digit ? Number(digit) : null;
}

// Ctrl+B goes to the Bíblia and back (CONSOLE | BÍBLIA; UX-013, owner
// 2026-12-22, mark 15 = A), whatever the letter keys, as Ctrl+F searches: the
// console's alone, so apart from liveAction. Never from a text field.
export const envKey = (e) => (e.key === "b" || e.key === "B") && Boolean(e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && focusKind(e.target) !== "text";
