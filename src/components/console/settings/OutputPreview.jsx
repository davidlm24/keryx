import React, { useMemo, useRef } from "react";
import ScreenRenderer from "@/components/screen/ScreenRenderer";
import LayoutRenderer from "@/components/screen/LayoutRenderer";
import StreamBand from "@/components/network/StreamBand";
import { onAirDoc } from "@/lib/console/caption";
import { clipOver } from "@/lib/clipOver";
import { PREF_OUTPUTS, prefState, prefVars, prefClass, streamOptions, ruleOf, noticeOnly, pageDesign, designProps } from "@/lib/outputPrefs";
import { sampleLive, sampleNotice, SAMPLE_ITEMS } from "./sample";
import { useLiveNow } from "@/hooks/useLiveState";
import { layoutCountsTime } from "@/lib/layouts";
import { themeOnScreen } from "@/lib/console/backgroundPrefs";
import { useBackgroundPrefs } from "../useConsoleData";

// What this screen shows right now (or a sample when nothing is on air),
// exactly as the page draws it: its rule (O que esta tela recebe), theme,
// design, scale and margins. A still — previews never play (ScreenRenderer
// preview; a design's Projeção element too: LayoutRenderer without motion). Used by the Editor's Ajustes, Telas e saídas' thumbnails and the
// network screens' rows (owner 2026-10-13). Moved here from OutputPrefCard in
// Rodada H2.
export default function OutputPreview({ path, pref, design: own, themes = [], live, church }) {
    // The Palco and the Pastor with no design of their own draw their factory one (one drawing, owner 2026-11-12).
    const design = own || (!pref.content ? pageDesign(path, pref) : null);
    const renderer = PREF_OUTPUTS.includes(path);
    const isStream = path === "/StreamView";
    const isStage = path === "/StageView";
    const isPastor = path === "/PastorView";
    const liveOn = onAirDoc(live);
    // The Palco, the Pastor and a design count on this preview's own clock
    // (their clocks, the sample service's 42 min); a renderer view on the
    // renderer's, which ticks only while it shows a timer or an aviso.
    // A design ticks only when it shows time (layoutCountsTime): a still
    // frame otherwise, as every preview but the Programa (owner 2026-11-09).
    const now = useLiveNow(1000, !isStream && ((Boolean(design) && layoutCountsTime(design)) || ((isStage || isPastor) && !pref.content)));
    const madeAt = useRef(now);
    const sample = useMemo(() => sampleLive(madeAt.current), []);
    const notice = useMemo(() => sampleNotice(madeAt.current), []);
    const base = liveOn || sample;
    // A screen that receives only avisos gets an example one when none is on air.
    const prevLive = noticeOnly(ruleOf(pref, path)) && !base.communication ? notice : base;
    const streamSample = { key: "x", text: "Grande é o Senhor\ne mui digno de louvor", ref: "Salmos 48:1 · NVI" };
    const bgPrefs = useBackgroundPrefs();
    const rendererState = renderer ? prefState(path, prevLive, pref, themeOnScreen(themes.find((t) => t.id === pref.themeId) || null, bgPrefs)) : null;
    if (isStream) return <div className="cfg-prev cfg-prev-stream"><div className="cfg-prev-fill" style={{ containerType: "size" }}><StreamBand caption={streamSample} opts={streamOptions(pref)} scale={pref.scale} unit="cq" /></div></div>;
    // A clip covers the screen's own drawing whole, as its page does (TabletVideoReceiver).
    if (design && !(renderer && clipOver(rendererState).box)) return <div className="cfg-prev"><div className={`${prefClass(pref)} cfg-prev-fill`} style={prefVars(pref) || undefined}><LayoutRenderer teacher={isStage || isPastor} layout={design} live={{ ...prevLive, session: prevLive.session || { startedAt: now - 42 * 60000 } }} screenState={renderer ? rendererState : undefined} {...designProps(path, liveOn, pref, rendererState)} nowMs={now} logoUrl={church.logo} upcoming={SAMPLE_ITEMS} hasService church={church} embed /></div></div>;
    return <div className="cfg-prev"><div className={`${prefClass(pref)} cfg-prev-fill`} style={prefVars(pref) || undefined}><ScreenRenderer fill plain={isStage || isPastor} state={rendererState} preview audio={false} /></div></div>;
}
