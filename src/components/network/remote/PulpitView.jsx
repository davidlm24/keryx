import React, { useEffect } from "react";
import Icon from "@/components/console/Icon";
import { useLiveNow } from "@/hooks/useLiveState";
import { stageCue } from "../../../../shared/live-state.mjs";
import { pulpitView } from "@/lib/network/remoteView";
import { Cmd, Toast } from "./parts";
import { useKeepAwake } from "./usePhone";

// O Púlpito (owner 2026-11-30, mockup "Ensaiar, checklist, monitores,
// Púlpito e Bíblia", quadro 4 = C): the preacher's phone, paired by QR from
// the Controle's card, no code of its own. It shows the slide on air big, the
// next under it and the stage message on top, and passes the slides of the
// item on air (next / prev) — nothing else: lan.cjs answers 403 to any other
// action (the contract's pulpit: true). What it shows comes from the live
// state over its event stream; state only says its role and its name. A
// clicker paired with the phone (→ / PageDown, ← / PageUp) passes them too.
export default function PulpitView({ live, state, stale, cmd, onUpdate }) {
    const now = useLiveNow(1000, Boolean(live) && !stale);
    const v = pulpitView(live, { stale, unknown: cmd.unknown });
    const cue = stageCue(live?.stage, now);
    const awake = useKeepAwake();
    const c = { busy: cmd.busy, run: cmd.run, flags: { stale, locked: Boolean(live?.locked) } };
    const clock = new Date(now).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
    const name = state?.device?.name || "";

    // A presenter's clicker (a Bluetooth keyboard to the phone).
    useEffect(() => {
        if (!v.arrows) return undefined;
        const onKey = (e) => {
            if (e.repeat || e.altKey || e.ctrlKey || e.metaKey) return;
            const action = e.key === "ArrowRight" || e.key === "PageDown" ? "next" : e.key === "ArrowLeft" || e.key === "PageUp" ? "prev" : null;
            if (!action) return;
            e.preventDefault();
            cmd.run(action, action);
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [v.arrows, cmd]);

    return (
        <div className="net rm rm-pul">
            <header className="rm-pul-top">
                <span className="rm-pul-who"><b>Púlpito</b>{name && <span> · {name}</span>}</span>
                <span className="rm-pul-clock">{clock}</span>
            </header>
            {v.banner && <div className={`rm-ban is-${v.banner.tone}`} role="status"><span>{v.banner.text}</span>{v.banner.refresh && <button type="button" className="rm-ban-b" onClick={onUpdate}>Atualizar</button>}</div>}
            {/* Said once, from a region that is always there; the clock beside it is only seen. */}
            <span className="rm-sr" role="status">{cue ? `Palco: ${cue.text}` : ""}</span>
            {cue && (
                <div className={`rm-pul-cue ${cue.over ? "is-over" : ""} ${cue.flash ? "is-flash" : ""}`}>
                    <Icon name="bell" size={18} />
                    <span className="rm-pul-cue-t" aria-hidden="true">Palco: {cue.text}</span>
                    {cue.clock && <span className="rm-pul-cue-c" role="timer" aria-live="off">{cue.clock}</span>}
                </div>
            )}
            <main className={`rm-pul-now is-${v.tone}`} aria-live="polite">
                <span className="rm-pul-meta">
                    <span className="rm-pul-title">{v.title}</span>
                    {v.pos && <span className="rm-pul-pos">{v.pos}</span>}
                </span>
                {v.covered && <span className="rm-pul-covered">{v.covered}</span>}
                <p className={`rm-pul-text ${v.text ? "" : "is-empty"}`}>{v.text || v.empty}</p>
            </main>
            {v.next && <p className="rm-pul-next">{v.next}</p>}
            <div className="rm-pul-btns">
                {/* A refusal sits right above the arrows, never over them (desktop:dev 2026-12-01). */}
                <Toast toast={cmd.toast} onClose={cmd.closeToast} canUndo={false} docked />
                <Cmd c={c} action="prev" disabled={!v.arrows} className="rm-pul-b" label="Slide anterior"><Icon name="chevron-left" size={26} />Anterior</Cmd>
                <Cmd c={c} action="next" disabled={!v.arrows} className="rm-pul-b is-go" label="Próximo slide">Próximo<Icon name="chevron-right" size={26} /></Cmd>
            </div>
            <div className="rm-pul-foot">
                <button type="button" className={`rm-b is-sm ${awake.on ? "is-on" : ""}`} aria-pressed={awake.on} onClick={awake.on ? awake.stop : awake.start}>
                    <Icon name="tablet" size={16} />{awake.on ? "Tela ligada" : "Manter a tela ligada"}
                </button>
            </div>
        </div>
    );
}
