import { useEffect, useRef } from "react";
import { keryx } from "@/api/keryxClient";
import { usePrefs } from "@/hooks/useUser";
import { createNoticeMusic, noticeStore } from "@/lib/console/noticeMusic";

// The player's music and an aviso with its own (noticeMusic.js), on every
// change of the live state. Console only (useConsole), never /Janela. In the
// modo treino the copy has a memory of its own, begun from the church's, which
// goes on with the real air (useRealAir).
let session = null;
try { session = window.sessionStorage; } catch { /* kept in memory */ }
const church = noticeStore(session);
export const churchNoticeMusic = createNoticeMusic(church);

export function useNoticeMusic(live, liveOps) {
    const prefs = usePrefs();
    const practice = useRef(null);
    useEffect(() => {
        // The document as it is now: the training begins and ends between two renders.
        const training = keryx.live.training?.();
        if (!training) practice.current = null;
        else if (!practice.current) { const own = noticeStore(); own.set(church.get()); practice.current = createNoticeMusic(own); }
        const ops = (practice.current || churchNoticeMusic)(keryx.live.current(), prefs);
        if (ops) liveOps(ops).catch(() => { /* liveOps said why */ });
    }, [live, liveOps, prefs]);
}
