// The Biblioteca from the keyboard (audit UX-015, owner 2026-12-22, mark 14 =
// A): its search's Enter prepares the first row and ↓ enters the list, where
// ↑/↓ walk the rows instead of the Prévia's slides. Only the keys: Library.jsx
// moves the focus. Pure, tested (listWalk.test.mjs).

// at: the row in focus, -1 the search; count: the rows on screen; looking:
// the list was entered from the search and no Enter was given yet — Esc goes
// back there, for the console's would end the projection.
// -> the row to focus, -1 the search, or null (not this list's key).
export function walkList(e, at, count, { looking = false } = {}) {
    if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || e.isComposing || !count) return null;
    if (e.key === "Escape") return looking && at >= 0 ? -1 : null;
    if (e.key === "ArrowDown") return Math.min(at + 1, count - 1);
    return e.key === "ArrowUp" && at >= 0 ? at - 1 : null;
}

// Enter on a row prepares it and leaves the focus there; Enter again on that
// same row (`last`), while it is still what the Prévia holds, sends, as with
// nothing focused. Never the first one, nor a held key.
export const enterAgain = (e, { id, last, inPrev }) => Boolean(e?.type === "keydown" && e.key === "Enter" && !e.repeat && last === id && inPrev);
