import { useCallback, useEffect, useRef, useState } from "react";

// The GERAR's cultos to choose from, as this computer last read them
// (electron/gerarAgenda.cjs): { list, tz, from, at } — `at` = when, in this
// computer's time —, null = none (not connected, or never read), undefined =
// still asking. Pushed by the main process at every reading and out of the
// status (useGerar), for it is long; src/lib/console/cultoList.js makes the
// list of it. `refresh` = Buscar agora.
// window.keryxDesktop returns a fresh object on every access: read it once.
export function useGerarAgenda() {
    const bridge = useRef(undefined);
    if (bridge.current === undefined) bridge.current = (typeof window !== "undefined" && window.keryxDesktop?.gerar) || null;
    const [agenda, setAgenda] = useState(bridge.current ? undefined : null);

    useEffect(() => {
        const g = bridge.current;
        if (!g) return undefined;
        let live = true;
        let pushed = false;
        const off = g.onAgenda ? g.onAgenda((a) => { pushed = true; if (live) setAgenda(a || null); }) : null;
        const first = (a) => { if (live && !pushed) setAgenda(a || null); };
        g.call("agenda").then((res) => first(res?.data)).catch(() => first(null));
        return () => { live = false; if (off) off(); };
    }, []);

    const refresh = useCallback(async () => (bridge.current ? bridge.current.call("check").catch(() => null) : null), []);

    return { agenda, refresh, available: Boolean(bridge.current) };
}
