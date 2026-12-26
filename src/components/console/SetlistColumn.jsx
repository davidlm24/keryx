import React, { useCallback, useEffect, useState } from "react";
import { Split } from "./kx";

// A value once it stops changing: the box of a list after a splitter or a fold.
export function useAtRest(value, ms = 250) {
    const [rest, setRest] = useState(value);
    useEffect(() => { const t = setTimeout(() => setRest(value), ms); return () => clearTimeout(t); }, [value, ms]);
    return rest;
}

// The Setlist's own area (owner 2026-12-26, request 6): its panel, and Pedidos
// e chat in the lower part of it (or beside, a Setlist low and wide) with a
// splitter between. A wrapper round the panel, never a module of the dock:
// the arrangement, its minimums and "alterada" know nothing of the pane.
// Always rendered, pane or not, so the Setlist is never mounted again.
// `fit`: how the area is shared (teamPane.js teamFit), null = no pane; the
// dock hands `fold` (Console.jsx renderModule) and the panel gets it. The
// panel keeps its place in the tree under "cover" too: only hidden. The same
// round the Texto in the Bíblia (BibleEnv.jsx) and the Setlist in a window of
// its own (PanelPage.jsx).
export default function SetlistColumn({ fold, panel, pane, fit = null, onSize }) {
    const { mode, size, min, max } = fit || {};
    const clamp = useCallback((v) => Math.min(Math.max(v, min), max), [min, max]);
    const beside = mode === "beside";
    return (
        <div className={`setlist-col ${mode ? `is-${mode}` : ""}`}>
            {React.cloneElement(panel, { fold })}
            {fit && mode !== "cover" && (
                <Split horizontal={!beside} size={size} sign={-1} clamp={clamp} onSize={(v) => onSize(beside, v)} onReset={() => onSize(beside, null)}
                    name={beside ? "Largura de Pedidos e chat" : "Altura de Pedidos e chat"} min={Math.round(min)} max={Math.round(max)} valueText={`${Math.round(size)} px`} />
            )}
            {fit && React.cloneElement(pane, { style: mode === "cover" ? undefined : { flexBasis: size } })}
        </div>
    );
}
