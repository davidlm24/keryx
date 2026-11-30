// O mapa de monitores (Configurações › Telas e saídas › Telas; owner
// 2026-11-30, mockup "Ensaiar, checklist, monitores…", quadro 3 = B): each
// monitor as Windows has it, with the outputs on it — open full screen there,
// or chosen for it while closed —, and the ones with no monitor of their own
// (Automático, a window, a monitor that is off) apart. The audit's case: the
// stage TV lit today and dark next Sunday, and nobody could say why.

// `displays` and `outputs` as electron/outputs.cjs lists them (useDisplays).
export function monitorMap(displays = [], outputs = []) {
    const mons = displays.map((d, i) => ({ id: d.id, n: i + 1, primary: Boolean(d.primary), outs: [] }));
    const loose = [];
    for (const o of outputs) {
        if (o.removed) continue;
        const t = o.assignment?.target;
        const chosen = t && typeof t === "object" ? t.id : null;
        const on = o.open && o.placement?.mode === "fullscreen" ? o.placement.displayId : chosen;
        const mon = mons.find((m) => m.id === on) || null;
        const entry = {
            key: o.key,
            label: o.label,
            open: Boolean(o.open),
            launch: o.assignment?.openAtLaunch === true,
            // Why it has no monitor of its own.
            how: mon ? "" : chosen !== null ? "gone" : t === "window" ? "window" : "auto",
        };
        if (mon) mon.outs.push(entry); else loose.push(entry);
    }
    return { mons, loose };
}

// The words of the last change, for its Desfazer (one at a time, this page's).
export function changeWords(change) {
    if (!change) return "";
    const at = new Date(change.at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
    if (change.kind === "launch") return `${change.label} ${change.to ? "passou a abrir" : "deixou de abrir"} ao iniciar às ${at}`;
    return `${change.label} passou para ${change.toName} às ${at}`;
}

// What Desfazer asks of the main process: the fields as they were.
export const undoPatch = (change) => (change.kind === "launch" ? { openAtLaunch: change.from } : { target: change.from });

export const LOOSE_WORD = { auto: "Automático", window: "Sempre numa janela", gone: "monitor desligado" };
