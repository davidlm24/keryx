import { useEffect, useMemo, useRef } from "react";
import { rememberPlace, withPlace } from "@/lib/console/setlistPlace";

// The Setlist on screen with the item on air in its place even after it left
// the list (setlistPlace.js), for what comes next: the footer's Item anterior
// / Próximo item, the phone's Próximo, the search and Autoplay. Never the
// list that is drawn. The memory stays on this computer, so a reload, a
// crash or a Setlist opened in a window of its own still has it.
const KEY = "keryx.console.setlistPlace";
const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch { return null; } };

export function useSetlistPlace(serviceId, items, session) {
    const airItemId = session?.itemId || null;
    const itemAt = session?.itemAt;
    const mem = useRef(undefined);
    if (mem.current === undefined) mem.current = read();
    const saved = useRef(mem.current);
    const kept = useMemo(() => {
        mem.current = rememberPlace(mem.current, { serviceId, items, airItemId });
        return withPlace(items, mem.current, { serviceId, airItemId, itemAt });
    }, [serviceId, items, airItemId, itemAt]);
    useEffect(() => {
        if (saved.current === mem.current) return;
        saved.current = mem.current;
        try { localStorage.setItem(KEY, JSON.stringify(mem.current)); } catch { /* storage full or off: only this window remembers */ }
    }, [kept]);
    return kept;
}
