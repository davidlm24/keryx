import { useEffect, useMemo, useRef } from "react";
import { keryx } from "@/api/keryxClient";
import { endLookup, layerEnds, beforeEnd, pastEnd, endOps, MEDIA_END_SAY } from "@/lib/console/mediaEnd";

// "Termina em" on air (owner 2026-12-05; the rules in mediaEnd.js): while a
// file with an end of its own plays in any layer, the console takes it off
// when it CROSSES that point (seen before it, then at or past it), once per
// item — whether the screens are locked or not (an end works locked), in
// the modo treino too (callOp goes to the copy there). Console only, never
// /Janela, as the song's Fim (useConsole).
export function useMediaEnds(c, rows) {
    const endOf = useMemo(() => endLookup(rows), [rows]);
    const ref = useRef({ endOf, c });
    ref.current = { endOf, c };
    useEffect(() => {
        const armed = new Set();
        const done = new Set();
        let busy = false;
        const tick = () => {
            if (busy) return;
            const { endOf: lookup, c: con } = ref.current;
            const live = keryx.live.current?.();
            const now = keryx.live.now();
            const ends = layerEnds(live, lookup);
            const keys = new Set(ends.map((e) => e.key));
            // Forget what is no longer on air, so the sets stay small.
            for (const k of armed) if (!keys.has(k)) armed.delete(k);
            for (const k of done) if (!keys.has(k)) done.delete(k);
            const due = ends.find((e) => {
                if (done.has(e.key)) return false;
                if (beforeEnd(e, now)) { armed.add(e.key); return false; }
                return armed.has(e.key) && pastEnd(e, now);
            });
            if (!due) return;
            done.add(due.key);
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
