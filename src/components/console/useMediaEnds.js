import { useEffect, useMemo, useRef } from "react";
import { keryx } from "@/api/keryxClient";
import { endLookup, createEndWatch, endOps, MEDIA_END_SAY } from "@/lib/console/mediaEnd";
import { awakeLook } from "@/lib/console/awake";

// "Termina em" on air (owner 2026-12-05; the rules in mediaEnd.js): while a
// file with an end of its own plays in any layer, the console takes it off
// when it CROSSES that point (seen before it, then at or past it), once per
// item — whether the screens are locked or not (an end works locked), in
// the modo treino too (callOp goes to the copy there). It starts looking once
// the Mídia is read: its first look also takes an end crossed while the page
// was opening. Console only, never /Janela, as the song's Fim (useConsole).
export function useMediaEnds(c, { media, songs, loaded }) {
    const endOf = useMemo(() => endLookup(media, songs), [media, songs]);
    const ref = useRef(null);
    ref.current = { endOf, c, ready: loaded.media };
    useEffect(() => {
        const watch = createEndWatch();
        const awake = awakeLook();
        let busy = false;
        const tick = () => {
            if (!awake()) return;
            const { endOf: lookup, c: con, ready } = ref.current;
            if (busy || !ready) return;
            const due = watch(keryx.live.current?.(), lookup, keryx.live.now());
            if (!due) return;
            busy = true;
            (async () => {
                try {
                    await con.liveOps(endOps(due));
                    con.say(MEDIA_END_SAY(due.item.title));
                } catch { /* callOp said why */ } finally { busy = false; }
            })();
        };
        const id = setInterval(tick, 150);
        return () => clearInterval(id);
    }, []);
    return endOf;
}
