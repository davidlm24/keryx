// Desfazer of what replaces the operator's panels in one click (Ver › Padrão,
// a named arrangement over one made by hand, Restaurar, Restaurar painéis;
// DEZ-367): an arrangement never given a name exists only in the layout, so
// the toast keeps what the click took. Only what it replaced goes back, over
// the layout as it is then: a fold or a tab changed meanwhile stays.
const isMap = (v) => Boolean(v) && typeof v === "object" && !Array.isArray(v);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
// These go back entry by entry; the rest (a dock, a width) whole.
const BY_ENTRY = ["folded", "detached", "tabs", "tierDocks", "order", "stacks", "libGroup", "libFoldersOpen"];

// before, after: the layout the click found and left. -> null (it replaced
// nothing) or (now) => the layout with it back.
export function layoutUndo(before, after) {
    // The tier on screen is the window's, never the arrangement's.
    const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])].filter((k) => k !== "dockTier" && !same(before[k], after[k]));
    if (!keys.length) return null;
    const entries = (k) => [...new Set([...Object.keys(before[k]), ...Object.keys(after[k])])].filter((e) => !same(before[k][e], after[k][e]));
    return (now) => {
        const out = { ...now };
        for (const k of keys) {
            if (!BY_ENTRY.includes(k) || !isMap(before[k]) || !isMap(after[k])) { out[k] = before[k]; continue; }
            out[k] = { ...(now[k] || {}) };
            for (const e of entries(k)) if (e in before[k]) out[k][e] = before[k][e]; else delete out[k][e];
        }
        const was = before.dockTier;
        if (!was || !now.dockTier) return { ...out, dockTier: now.dockTier || was || null };
        if (now.dockTier === was) return out;
        // Another width since: the culto's goes to the tier it was made for.
        const there = before.tierDocks?.[now.dockTier] || {};
        const forgot = keys.includes("tierDocks");
        return {
            ...out,
            dock: forgot ? there.dock || null : now.dock,
            dockPreset: forgot ? there.dockPreset || null : now.dockPreset,
            ...(keys.includes("dock") || keys.includes("dockPreset") ? { tierDocks: { ...out.tierDocks, [was]: { dock: before.dock || null, dockPreset: before.dockPreset || null } } } : {}),
        };
    };
}
