import { useEffect, useRef } from "react";
import { scrollsToAir } from "@/lib/network/remoteTabs";

// Keeps what is on air in the middle of a section's list: `air` names it (the
// item, the slide), `selector` finds its row. `active`: the section is the one
// shown; `busy`: a row is dragged or picked (scrollsToAir has the rule).
export function useScrollToAir(box, selector, air, active = true, busy = false) {
    const was = useRef(null);
    useEffect(() => {
        const now = { active, air, busy };
        if (scrollsToAir(was.current, now)) box.current?.querySelector(selector)?.scrollIntoView({ block: "center" });
        was.current = now;
    }, [box, selector, air, active, busy]);
}
