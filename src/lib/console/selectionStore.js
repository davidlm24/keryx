// Which lists of this window have something marked (multiSelect.js), so the
// console's Esc clears a selection before it would end the air (keys.js
// ESC_ORDER "selection"). Each list registers a way to clear itself while it
// has a selection (or "Selecionar vários" is on) and unregisters when it has
// none; Esc clears the one marked last. One store per window: the console and
// each /Janela have their own module instance.
//
// It also hands Delete and Ctrl+A to the list marked last (UX-017): a click
// never leaves the focus on a row (CLAUDE.md), so with the rows marked those
// keys fell on the page, under a bar that names them. A page of THE window
// registers its keys alone (no clear: its Esc is its escRef's).

export function createSelectionStore() {
    const open = new Map(); // key -> { clear, keys, at }
    let seq = 0;
    return {
        // clear: a function = this list has a selection; null = it has none.
        // keys: { on(): the list is on screen, not behind something; down(e):
        // its own key handler -> true if it took the key }.
        set(key, clear, keys = null) {
            if (typeof clear === "function" || keys) {
                const prev = open.get(key);
                open.set(key, { clear: typeof clear === "function" ? clear : null, keys, at: prev ? prev.at : ++seq });
            } else open.delete(key);
        },
        any: () => [...open.values()].some((entry) => entry.clear),
        // A key with the focus nowhere. -> true if the list marked last took it.
        keyDown(e) {
            const top = [...open.values()].sort((a, b) => b.at - a.at).find((entry) => entry.keys?.on());
            return Boolean(top?.keys.down(e));
        },
        // Esc: the list marked last clears (and leaves the store). -> true if one did.
        clearTop() {
            let top = null;
            for (const [key, entry] of open) if (entry.clear && (!top || entry.at > top.entry.at)) top = { key, entry };
            if (!top) return false;
            open.delete(top.key);
            try { top.entry.clear(); } catch { /* the list is gone */ }
            return true;
        },
    };
}

export const selections = createSelectionStore();
