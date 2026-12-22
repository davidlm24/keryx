// Whether the sound engine stopped (electron/soundEngine.cjs), for the top
// bar's alert (alerts.js), and the restart it offers. Never in the browser
// preview, which has no engine.
import { useCallback, useEffect, useRef, useState } from "react";

export function useSoundStopped(say) {
    const bridge = useRef(window.keryxDesktop?.sound || null);
    const [stopped, setStopped] = useState(false);
    useEffect(() => {
        if (!bridge.current?.onStopped) return undefined;
        let told = false;
        const off = bridge.current.onStopped((on) => { told = true; setStopped(Boolean(on)); });
        bridge.current.stopped().then((r) => { if (!told) setStopped(Boolean(r?.data)); }).catch(() => {});
        return off;
    }, []);
    const restart = useCallback(() => {
        say("Reiniciando o som…");
        bridge.current?.restart().then((r) => { if (r?.error) say(r.error.message); }).catch(() => say("Não foi possível reiniciar o som."));
    }, [say]);
    return [stopped, restart];
}
