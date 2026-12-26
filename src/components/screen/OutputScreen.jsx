import React from "react";
import ScreenRenderer from "./ScreenRenderer";
import LayoutRenderer from "./LayoutRenderer";
import "./output-prefs.css";
import { useOutputPref } from "@/hooks/useOutputPref";
import { useDesign } from "@/hooks/useLayout";
import { useUpcoming } from "@/hooks/useUpcoming";
import { useChurch } from "@/hooks/useChurch";
import { prefState, prefVars, prefClass, designProps } from "@/lib/outputPrefs";
import { noClip } from "@/lib/clipOver";

// The view of the Palco and the Pastor: the lyrics cut, and no clip over them.
export function instantLyricsState(view) {
    const state = noClip(view);
    if (state?.content?.kind !== "lyrics") return state;
    return { ...state, content: {
        ...state.content,
        style: { ...state.content.style, transition: "cut" },
        slides: state.content.slides?.map((slide) => slide.style
            ? { ...slide, style: { ...slide.style, transition: "cut" } } : slide),
    } };
}

// An output page's screen: the live state through the page's view, with this
// output's settings (Configurações › Telas e saídas; src/lib/outputPrefs.js).
// `page` is the output's path; `live` the whole live state. With no settings
// it renders exactly what ScreenRenderer alone would. A page that reads the
// settings itself (Vídeo) passes them as `prefs`. With a layout (Ajustes ›
// Layout, or ?layout= on a network screen) the layout draws the screen,
// its Projeção element being this very view (src/lib/layouts.js).
export default function OutputScreen({ page, live, prefs, now, logoUrl, audio, simulation = false }) {
    const own = useOutputPref(prefs ? null : page);
    const { pref, theme } = prefs || own;
    const layout = useDesign(pref);
    const { upcoming, hasService } = useUpcoming(layout ? live : null);
    const church = useChurch();
    const prepared = prefState(page, live, pref, theme);
    const instant = page === "/StageView" || page === "/PastorView";
    const state = instant ? instantLyricsState(prepared) : prepared;
    const vars = prefVars(pref);
    const screen = layout
        ? <LayoutRenderer teacher={instant} embed={simulation} motion={simulation} layout={layout} live={live} screenState={state} {...designProps(page, live, pref, state)} nowMs={now} logoUrl={logoUrl} upcoming={upcoming} hasService={hasService} church={church} audio={audio} />
        : <ScreenRenderer fill plain={instant} preview={simulation} motion={simulation} state={state} now={now} logoUrl={logoUrl} audio={audio} />;
    return vars ? <div className={prefClass(pref)} style={vars}>{screen}</div> : screen;
}
