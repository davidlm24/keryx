import { useEffect, useRef } from "react";
import { keryx } from "@/api/keryxClient";
import { useOutputPref } from "@/hooks/useOutputPref";
import { usePrefs } from "@/hooks/useUser";
import { screenKeyOp } from "@/lib/screenKeys";
import { liveAction, allowsLiveActionRepeat } from "@/lib/console/liveKeys";

// The console's screen keys on an output window of this computer (every
// output page calls it): the operator who clicked the projector, the Palco
// or any other output keeps ← / →, B, L, C and Esc there (screenKeys.js).
// Never on a screen on the network (a TV, a tablet): those only show.
export function useScreenKeys(live) {
    const prefs = usePrefs();
    // What the Projeção receives says what covers the slides (screenKeys.js).
    const { pref } = useOutputPref(keryx.isNetworkScreen ? null : "/Projection");
    const state = useRef({});
    const heldStepAt = useRef(-Infinity);
    state.current = { live, prefs, pref };
    useEffect(() => {
        if (!keryx.isDesktop || keryx.isNetworkScreen) return undefined;
        const onKey = (e) => {
            if (e.defaultPrevented) return;
            const action = liveAction(e, state.current.prefs?.letter_keys);
            const keyAt = performance.now();
            if (!allowsLiveActionRepeat(e, action, heldStepAt.current, keyAt)) return;
            if (action === "next" || action === "prev") heldStepAt.current = keyAt;
            const call = screenKeyOp(e, state.current.live, state.current.prefs, state.current.pref);
            if (!call) return;
            e.preventDefault();
            keryx.live.call(...call).catch((err) => console.error("[keryx] screen key:", err));
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, []);
}
