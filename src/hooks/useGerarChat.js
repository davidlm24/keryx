import { useCallback, useEffect, useSyncExternalStore } from "react";
import { chatView } from "@/lib/console/gerarCulto";
import { chatOf } from "@/lib/console/pedidos";
import { useGerar } from "./useGerar";

// The Chat and the culto it talks to (src/lib/console/gerarCulto.js), for the
// tab and for the console's toasts and dots. `now`: the caller's clock (the
// tab ticks; the console, which has none, reads it as it draws and through
// `viewNow` when a message comes). `choose(id)`: Trocar, kept by the main
// process, so every window of this computer follows.
const hear = (fn) => {
    window.addEventListener("online", fn);
    window.addEventListener("offline", fn);
    return () => { window.removeEventListener("online", fn); window.removeEventListener("offline", fn); };
};
const isOnline = () => navigator.onLine !== false;

export function useGerarChat(messages, now = Date.now()) {
    const { status, call, available } = useGerar();
    const online = useSyncExternalStore(hear, isOnline);
    const st = available ? status : undefined;
    const viewAt = (at) => chatView({ status: st, rows: chatOf(messages || []), now: at, online });
    const choose = useCallback((id) => call("culto", { id }), [call]);
    return { view: viewAt(now), viewNow: () => viewAt(Date.now()), choose, call, online };
}

// While the Chat on screen waits for the internet the GERAR is asked again
// often (its own backoff goes up to five minutes), and at once as the network
// comes back.
const RETRY_MS = 20000;
export function useBackSoon({ view, online, call }) {
    const waits = view.offline;
    useEffect(() => {
        if (!waits || !online) return undefined;
        const ask = () => { call("check"); };
        ask();
        const t = setInterval(ask, RETRY_MS);
        return () => clearInterval(t);
    }, [waits, online, call]);
}
