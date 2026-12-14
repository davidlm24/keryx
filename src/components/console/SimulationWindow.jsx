import React, { useEffect, useState } from "react";
import OutputScreen, { instantLyricsState } from "@/components/screen/OutputScreen";
import LayoutRenderer from "@/components/screen/LayoutRenderer";
import StreamBand from "@/components/network/StreamBand";
import { useOutputLooks, useOutputPref } from "@/hooks/useOutputPref";
import { useScreenDesign } from "@/hooks/useLayout";
import { useUpcoming } from "@/hooks/useUpcoming";
import { useChurch, useWindowTitle } from "@/hooks/useChurch";
import { useLiveNow } from "@/hooks/useLiveState";
import { relayListen, relaySend } from "@/lib/janelaRelay";
import { alertOf, streamOptions } from "@/lib/outputPrefs";
import { streamCaption } from "@/lib/streamCaption";
import outputs from "@shared/outputNames.json";

// Only the console owns the rehearsal clock and its copy of the live document.
// Never subscribe to the physical program or run a second player's commands.
function SimulatedOutput({ path, live }) {
    const { pref, theme } = useOutputPref(path);
    const church = useChurch();
    const now = useLiveNow();
    const { layout } = useScreenDesign(path, pref);
    const custom = (path === "/StageView" || path === "/PastorView") && !pref.content;
    const { upcoming, hasService } = useUpcoming(custom ? live : null);
    if (path === "/StreamView") return <StreamBand caption={streamCaption(live)} opts={streamOptions(pref)} scale={pref.scale} />;
    if (custom) return <LayoutRenderer embed motion layout={layout} live={live} screenState={instantLyricsState(live)} stage={live.stage}
        alert={path === "/StageView" && live.content ? alertOf(live, pref, path) : null} nowMs={now} logoUrl={church.logo}
        upcoming={upcoming} hasService={hasService} church={church} scale={pref.scale} />;
    return <OutputScreen simulation page={path} live={live} prefs={{ pref, theme }} now={now} logoUrl={church.logo} audio={false} />;
}

export default function SimulationWindow() {
    const [live, setLive] = useState(null);
    const [path, setPath] = useState("/Projection");
    const look = useOutputLooks();
    useWindowTitle("Simulação · Treino");
    useEffect(() => {
        const off = relayListen("janela", (m) => { if (m.type === "simulation.state") setLive(m.live); });
        relaySend("janela", "simulation.ready");
        return off;
    }, []);
    return (
        <main className="kx console sim-window">
            <header>
                <strong>Simulação</strong>
                <select aria-label="Saída simulada" value={path} onChange={(e) => setPath(e.target.value)}>
                    {Object.keys(outputs).map((key) => <option key={key} value={key}>{look(key).name || outputs[key]}</option>)}
                </select>
                <span className="kx-meta">Treino local</span>
            </header>
            <div className="sim-space">
                <div className="sim-screen">
                    {live ? <SimulatedOutput key={path} path={path} live={live} /> : <span role="status">Conectando ao treino…</span>}
                </div>
            </div>
        </main>
    );
}
