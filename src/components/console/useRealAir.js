import { useEffect, useRef, useState } from "react";
import { keryx } from "@/api/keryxClient";
import { usePrefs } from "@/hooks/useUser";
import { createAirWatch } from "@/lib/console/airWatch";
import { awakeLook } from "@/lib/console/awake";
import { withTransitions } from "@/lib/console/transitions";
import { churchNoticeMusic } from "./useNoticeMusic";
import { BATCH } from "@shared/live-batch.mjs";

// What the church's screens show now, whatever this console practises: the
// live state itself outside the modo treino; in it, main's document (never
// the copy), read on a timer because no subscriber hears it there. While
// training it also keeps the real air moving (airWatch.js, DEZ-010): the
// letra automática, a song's Fim, a file's end and the player pausing for an
// aviso's music go on for the church, with its Transições, and say nothing here. `endOf`: useMediaEnds' lookup.
export function useRealAir(c, endOf) {
    const prefs = usePrefs();
    const ref = useRef(null);
    ref.current = { endOf, prefs };
    const [doc, setDoc] = useState(null);
    const { training } = c;
    useEffect(() => {
        if (!training) return undefined;
        const watch = createAirWatch({
            live: () => keryx.live.real(),
            now: () => keryx.live.now(),
            send: (ops) => keryx.live.callReal(BATCH, { ops: ops.map(([op, args]) => ({ op, args: withTransitions(op, args, ref.current.prefs) })) }),
            endOf: (item) => ref.current.endOf(item),
            music: (now) => churchNoticeMusic(now, ref.current.prefs),
        });
        const awake = awakeLook();
        const tick = () => { if (!awake()) return; watch(); setDoc(keryx.live.real()); };
        tick();
        const id = setInterval(tick, 150);
        return () => { clearInterval(id); setDoc(null); };
    }, [training]);
    return training ? doc || keryx.live.real() : c.live;
}
