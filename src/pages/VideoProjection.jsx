import React from "react";
import { useLiveState, useLiveNow } from "@/hooks/useLiveState";
import { useScreenKeys } from "@/hooks/useScreenKeys";
import { useChurchLogo } from "@/hooks/useChurchLogo";
import OutputScreen from "@/components/screen/OutputScreen";
import TabletVideoReceiver from "@/components/projection/TabletVideoReceiver";
import { useOutputPref } from "@/hooks/useOutputPref";
import { prefState, videoTitleOn } from "@/lib/outputPrefs";
import { clipOver } from "@/lib/clipOver";

// The video screen (a TV or tablet for clips and YouTube): the live state's
// video channel, in step with every other screen. A screen that opens late
// or reloads joins the video where it is. Waiting, it shows the live idle
// look like every other screen (never a page of its own). Set to show other
// content (Ajustes › O que esta tela recebe), it draws that instead (a video
// on the main projector's media layer included). The clip, its fades and the
// Aviso rápido over it are TabletVideoReceiver's, as on the projector; its
// name only when this screen asks (V = A, off by default). Silent: the sound
// engine plays the clip's sound (SoundEngine.jsx, owner 2026-11-08).
export default function VideoProjection() {
    const live = useLiveState();
    const now = useLiveNow(1000);
    const logo = useChurchLogo();
    useScreenKeys(live);
    const prefs = useOutputPref("/VideoProjection");
    // Under a clip nothing else is drawn (a video Fundo would play unseen).
    const { box } = clipOver(prefState("/VideoProjection", live, prefs.pref));
    return (
        <>
            <TabletVideoReceiver page="/VideoProjection" live={live} pref={prefs.pref} titled={videoTitleOn(prefs.pref)} muted />
            {!box && <OutputScreen page="/VideoProjection" live={live} prefs={prefs} now={now} logoUrl={logo} audio={false} />}
        </>
    );
}
