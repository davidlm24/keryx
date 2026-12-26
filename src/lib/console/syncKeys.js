// Marcar os tempos' own keys (SyncView.jsx), which it takes before the
// console's and before the element that has the focus (a window listener in
// the capture phase): so what a focused control answers itself is told apart
// here. Pure (syncKeys.test.mjs).
import { ARROW_CONTROLS, TEXT } from "./liveKeys.js";

// Its fields, and a popover over the page: every key is theirs.
const OWN = `${TEXT}, select, .kx-pop`;
const PRESSED = "button, summary, a[href], [role='button'], [role='radio'], [role='tab'], [role='checkbox'], [role='switch']";
// The band of the text is a group, not one of ARROW_CONTROLS, and moves with them.
const ARROWED = `${ARROW_CONTROLS}, .sync-crop`;

// -> "space" | "exact" (Alt + Espaço: no snap to a cut) | "undo" | "back" |
//    "forward" | "up" | "down" | "slower" | "faster" | null (not the page's).
// `marking`: Espaço writes something now (Gravar, Depois da letra after the
// last slide, the 1º slide of LRCLIB's marks, the playback started for it), so
// it is the page's wherever the focus is — whoever pressed Gravar or Buscar
// marcas with Enter still has it on that button.
export function syncKey(e, { marking = false, recording = false } = {}) {
    const at = (sel) => Boolean(e.target?.closest?.(sel));
    if (at(OWN)) return null;
    if (e.ctrlKey || e.metaKey) return !e.shiftKey && !e.altKey && String(e.key).toLowerCase() === "z" ? "undo" : null;
    if (e.altKey) return e.key === " " && recording ? "exact" : null;
    if (e.key === " ") return !marking && at(PRESSED) ? null : "space";
    if (String(e.key).startsWith("Arrow") && at(ARROWED)) return null;
    if (e.shiftKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) return null;
    return { Backspace: "undo", ArrowLeft: "back", ArrowRight: "forward", ArrowUp: "up", ArrowDown: "down", "[": "slower", "]": "faster" }[e.key] || null;
}

// A slide emptied in its open row waits for an answer (words, Excluir or
// Cancelar): meanwhile a press saves nothing and changes no slide, so every
// control of the page is held but the ones that only play and listen
// (`data-listen`); of the window's bar only the ones that say so (`data-hold`).
export function heldByEmpty(target) {
    const at = (sel) => Boolean(target?.closest?.(sel));
    if (at("[data-hold]")) return true;
    if (at("[data-listen]")) return false;
    return at(".sync-list, .sync-lbar") || (at(".sync") && at(PRESSED));
}

// ↑ ↓: the slide the gold goes to, of `count`; it stops at the ends (-1: no slides).
export const stepRow = (row, way, count) => (!count ? -1 : row < 0 ? 0 : Math.max(0, Math.min(count - 1, row + (way === "up" ? -1 : 1))));
