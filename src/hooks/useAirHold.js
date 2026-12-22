import { useEffect, useState } from "react";
import { airBusy } from "@/lib/console/backfill";

// The gap between two items is not a free moment: Esc and the next song.
const QUIET_MS = 5000;

// True while the Mídia's work behind the operator has to wait: something is on
// the church's screens or sounds, or it only just stopped (airBusy).
export function useAirHold(live) {
    const busy = airBusy(live);
    const [quiet, setQuiet] = useState(false);
    useEffect(() => {
        if (busy) { setQuiet(false); return undefined; }
        const id = setTimeout(() => setQuiet(true), QUIET_MS);
        return () => clearTimeout(id);
    }, [busy]);
    return busy || !quiet;
}
