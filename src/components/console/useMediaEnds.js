import { useEffect, useMemo, useRef } from "react";
import { keryx } from "@/api/keryxClient";
import { endLookup, createEndWatch, endOps, MEDIA_END_SAY } from "@/lib/console/mediaEnd";

// "Termina em" on air (owner 2026-12-05; the rules in mediaEnd.js): while a
// file with an end of its own plays in any layer, the console takes it off
// when it CROSSES that point (seen before it, then at or past it), once per
// item — whether the screens are locked or not (an end works locked), in
// the modo treino too (callOp goes to the copy there). Console only, never
// /Janela, as the song's Fim (useConsole).
export function useMediaEnds(c, { media, songs }) {
    const endOf = useMemo(() => endLookup(media, songs), [media, songs]);
    const ref = useRef({ endOf, c });
    ref.current = { endOf, c };
    useEffect(() => {
        const watch = createEndWatch();
        let busy = false;
        const tick = () => {
            if (busy) return;
            const { endOf: lookup, c: con } = ref.current;
            const due = watch(keryx.live.current?.(), lookup, keryx.live.now());
            if (!due) return;
            busy = true;
            (async () => {
                try {
                    for (const [op, args] of endOps(due)) await con.callOp(op, args);
                    con.say(MEDIA_END_SAY(due.item.title));
                } catch { /* callOp said why */ } finally { busy = false; }
            })();
        };
        const id = setInterval(tick, 150);
        return () => clearInterval(id);
    }, []);
    return endOf;
}
