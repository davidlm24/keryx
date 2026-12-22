// Which pages of this window hold changes not saved yet: the update popup
// never counts down over them, and what closes or restarts KERYX asks first
// (electron/closeGuard.cjs letGo reads window.keryxUnsaved). A page inside
// the console's window (WinPages.jsx) guards its own ways out, never the
// whole program going; a detached page's window has its beforeunload too.

export function createUnsaved() {
    const held = new Set();
    const listeners = new Set();
    const tell = (before) => { if (before !== held.size > 0) for (const fn of listeners) fn(); };
    return {
        any: () => held.size > 0,
        // A page has changes. -> call it when it has none, or is gone.
        hold() {
            const mine = {};
            const before = held.size > 0;
            held.add(mine);
            tell(before);
            return () => { const was = held.size > 0; held.delete(mine); tell(was); };
        },
        subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    };
}

// One per window.
export const unsaved = createUnsaved();
if (typeof window !== "undefined") window.keryxUnsaved = unsaved.any;
