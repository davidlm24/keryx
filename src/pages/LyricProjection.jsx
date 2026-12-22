import React from "react";
import OutputScreen from "@/components/screen/OutputScreen";
import TabletVideoReceiver from "@/components/projection/TabletVideoReceiver";
import { useLiveState, useLiveNow } from "@/hooks/useLiveState";
import { useOutputPref } from "@/hooks/useOutputPref";
import { useScreenKeys } from "@/hooks/useScreenKeys";
import { useChurchLogo } from "@/hooks/useChurchLogo";

// The lyrics screen (tablets, TVs, the "Letras" output): the same renderer as
// the projector and the console's monitors, showing only the song's layers
// (src/lib/network/views.js): its slides, background, logo, overlays and
// alerts; with nothing on air, the live idle look. A clip on the video
// channel covers it while it plays. This output's settings apply (OutputScreen).
export default function LyricProjection() {
    const live = useLiveState();
    const now = useLiveNow(1000);
    const logo = useChurchLogo();
    const prefs = useOutputPref("/LyricProjection");
    useScreenKeys(live);
    return (
        <>
            <TabletVideoReceiver page="/LyricProjection" live={live} pref={prefs.pref} muted />
            <OutputScreen page="/LyricProjection" live={live} prefs={prefs} now={now} logoUrl={logo} audio={false} />
        </>
    );
}
