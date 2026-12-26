import React, { memo, useEffect, useState } from "react";
import { fontStack } from "@/lib/fonts";
import { getTextEffect } from "@/lib/deviceStyles";
import { sizeCqw } from "@/lib/textSize";

// Marcar os tempos › Karaokê (owner 2026-12-26, request 4): the page's draft drawn
// by the screens' own component (components/screen/Karaoke.jsx, on demand), in the
// factory's look with the song's size, over the video or the page's black. The page
// says the time it plays (`t`; null: passed by hand, the whole stanza lights) and
// draws this again only when another line lights (`lit`, slideLines.js litNow);
// the live state is never looked at. `fallback`: what stands there until the
// drawing is here, and if it cannot come.
let Drawing = null;
export const bringKaraoke = () => import("@/components/screen/Karaoke").then((m) => { Drawing = m.default; }).catch(() => {});
const calmComputer = () => { try { return window.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch { return false; } };

const lookOf = (style) => ({
    text: { fontFamily: fontStack(style.font_family), color: style.text_color, ...getTextEffect(style.text_effect, style.text_color) },
    extra: {}, vars: {}, band: false, nudge: 0, size: sizeCqw(style.font_size), pos: "middle", align: "center",
});

function KaraokePreview({ content, index, intro = false, t = null, goes = false, rate = 1, fallback = null }) {
    const [, came] = useState(0);
    useEffect(() => {
        if (Drawing) return undefined;
        let here = true;
        bringKaraoke().then(() => { if (here) came((n) => n + 1); });
        return () => { here = false; };
    }, []);
    if (!Drawing) return fallback;
    return (
        <div className="ks sync-kara">
            <Drawing content={{ ...content, index, intro, startedAt: "page" }} look={lookOf(content.style)} titled={false} calm={calmComputer()} clock={{ t, goes, rate }} />
        </div>
    );
}

export default memo(KaraokePreview, (a, b) => a.content === b.content && a.lit === b.lit && a.index === b.index && a.intro === b.intro && a.goes === b.goes && a.rate === b.rate && (Drawing !== null || a.fallback === b.fallback));
