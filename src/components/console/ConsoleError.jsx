import React, { useEffect, useRef, useState } from "react";
import { keryx } from "@/api/keryxClient";
import { useLiveState } from "@/hooks/useLiveState";
import { getPrefs } from "@/hooks/useUser";
import { airTip } from "@/lib/console/airActions";
import { blackArgs, errorKey, leaveAir } from "@/lib/console/errorExit";
import { keyHint } from "@/lib/console/keys";
import { Btn } from "./kx";

// The console's own error page (ErrorBoundary.jsx, "/Console"; owner
// 2026-12-22, audit of December, mark 2 = A): what PanelGuard could not hold
// took the whole console, keys and phones included, and the screens keep the
// last item. Encerrar and Tela preta act on the screens from here
// (errorExit.js), Esc and B the same.
export default function ConsoleError() {
    const live = useLiveState();
    const [leaving, setLeaving] = useState(false);
    const prefs = getPrefs();
    const reload = () => window.location.reload();
    const act = useRef(null);
    act.current = {
        end: () => { if (!leaving) { setLeaving(true); leaveAir({ call: keryx.live.call, reload }, getPrefs()); } },
        black: () => keryx.live.call("screen.set", blackArgs(live, getPrefs())).catch((error) => console.error("[keryx] a tela preta não respondeu:", error)),
    };
    // A training ends with the console that ran it: from here on it is the real air.
    useEffect(() => { keryx.live.untrain?.(); }, []);
    useEffect(() => {
        const onKey = (e) => {
            const what = errorKey(e, getPrefs());
            if (what) { e.preventDefault(); act.current[what](); }
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, []);
    return (
        <div className="kx console con-error">
            <div className="winbar" aria-hidden="true">KERYX</div>
            <main className="kx-panel" role="alert">
                <h1 className="con-error-t">O console parou por um erro</h1>
                <p>As telas continuam mostrando o último item. Os dados salvos não foram afetados.</p>
                <div className="con-error-acts">
                    <Btn kind="air" disabled={leaving} onClick={() => act.current.end()} title={`Tira o que está no ar e abre o console de novo${errorKey({ key: "Escape" }, prefs) ? " · Esc" : ""}`}>Encerrar a projeção</Btn>
                    <Btn kind="outline" on={live?.screen === "black"} onClick={() => act.current.black()} title={airTip("black", keyHint("black", prefs.letter_keys))}>Tela preta</Btn>
                    <Btn kind="brand" onClick={reload}>Recarregar</Btn>
                </div>
            </main>
        </div>
    );
}
