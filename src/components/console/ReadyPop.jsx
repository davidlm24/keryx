import React, { useEffect, useRef } from "react";
import Icon from "./Icon";
import { Btn } from "./kx";
import { useFocusFirst } from "./Menu";
import { useAnchor } from "./Popovers";

// "Pronto para o culto" (owner 2026-11-30, quadro 2 = C; readiness.js): under
// the service clock (◷), the console's popover (open "pronto": Esc and a
// click outside close it). Each row checks itself — the screens, the culto,
// the files the Setlist needs, a Bíblia — and a pendência has the button
// that fixes it; Planejar o culto and Verificar tudo at the foot.
// byItself: it opened on its own (readiness.js opensByItself), over what the
// operator is doing: it takes neither the focus nor the keys, and has no
// scrim — a press anywhere else closes it and still does what it does there
// (DEZ-212).
export default function ReadyPop({ open, ready, byItself = false, onAction, onPlanner, onVerify, onClose }) {
    const active = open === "pronto";
    const anchor = useAnchor(".topbar .tb-svc", 340, active);
    const box = useFocusFirst(active && !byItself);
    const close = useRef(onClose);
    close.current = onClose;
    useEffect(() => {
        if (!active || !byItself) return undefined;
        const out = (e) => { if (!e.target.closest?.(".ready-pop, .tb-svc")) close.current?.(); };
        document.addEventListener("pointerdown", out, true);
        return () => document.removeEventListener("pointerdown", out, true);
    }, [active, byItself]);
    if (!active) return null;
    return (
        <div ref={box} role="dialog" aria-label="Pronto para o culto" className="pop kx-pop ready-pop" style={{ left: anchor?.left ?? 6, top: "var(--pop-top)", width: anchor?.width ?? 340 }}>
            <div className="ready-h">
                <span className="ready-t">Pronto para o culto</span>
                {ready.problems > 0 && <span className="ready-n">{ready.problems === 1 ? "1 pendência" : `${ready.problems} pendências`}</span>}
            </div>
            <div className="ready-rows" role="list">
                {ready.rows.map((r) => (
                    <div key={r.id} role="listitem" className={`ready-row ${r.ok ? "is-ok" : "is-warn"}`}>
                        <span className="ready-g" aria-hidden="true"><Icon name={r.ok ? "check" : "warn"} size={14} /></span>
                        <span className="ready-b"><b>{r.title}</b><span>{r.text}</span></span>
                        {r.action && <Btn small onClick={() => onAction(r.action)}>{r.action.label}</Btn>}
                    </div>
                ))}
            </div>
            <div className="ready-f">
                {!ready.rows.some((row) => row.action?.kind === "planner") && <Btn small onClick={onPlanner}>Planejar o culto</Btn>}
                <Btn small onClick={onVerify}>Verificar tudo</Btn>
            </div>
        </div>
    );
}
