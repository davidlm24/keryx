import React from "react";
import { keryx } from "@/api/keryxClient";
import { projection } from "@/lib/projection";
import { useExitGhost } from "@/hooks/useExitGhost";
import { changeFade, videoExitMs } from "@/lib/exitFade";
import { clipOver, clipAlert, covered } from "@/lib/clipOver";
import { prefState } from "@/lib/outputPrefs";
import LiveVideo from "@/components/projection/LiveVideo";
import { AlertLayer } from "@/components/screen/AlertBar";
import "@/components/screen/screen.css";
import "@/components/network/net.css";

/**
 * The clip on the live state's video channel (a song's clip, YouTube) over a
 * page's own screen: full screen while there is one, nothing otherwise. It is
 * read from the page's view (prefState): only where the screen receives it,
 * under the Tela preta and the Logo as everything else (clipOver; it plays
 * on, unseen, and both come and go on the change's fade), with the Aviso
 * rápido in this screen's look on top. A clip that a new sound stopped, or
 * that Esc took off, fades out (Transições, exitFade.js).
 * `titled`: its name over it (the Vídeo screen, when asked). `muted` where
 * the sound engine plays it (SoundEngine.jsx); where this page plays the
 * sound (the browser preview) a clip it does not receive is still heard.
 */
export default function TabletVideoReceiver({ page, live, pref, muted = false, titled = false }) {
    const state = prefState(page, live, pref);
    const ghost = useExitGhost(state, live?.rev, videoExitMs);
    const video = state?.video || (!muted && live?.video) || null;
    const seen = clipOver(state);
    const leaving = (!covered(state) && ghost?.from?.video) || null;
    if (!video && !leaving) return null;
    const alert = clipAlert(state, state?.video || leaving);
    const veil = (on) => ({ opacity: on, transition: `opacity ${changeFade(live)}ms linear` });
    const name = (clip) => titled && clip.title && <div className="net-vtitle">{clip.title}</div>;

    return (
        <>
            {video && (
                <div className="fixed inset-0 bg-black z-50 ks-stage" style={veil(seen.box)}>
                    <div className="absolute inset-0" style={veil(seen.clip)}>
                        {name(video)}
                        <LiveVideo item={video} muted={muted} watchStart={!muted} meter="video" className="w-full h-full" onEnded={() => { if (keryx.isDesktop) projection.clearVideo({ ended: true }).catch(() => {}); }} onRefused={(code) => { if (keryx.isDesktop && !keryx.isNetworkScreen) projection.clearVideo({ refused: code, url: video.url }).catch(() => {}); }} />
                    </div>
                </div>
            )}
            {leaving && (
                <div key={ghost.key} className="fixed inset-0 bg-black z-50 ks-fade-out ks-stage" style={{ animationDuration: `${ghost.ms}ms` }} aria-hidden="true">
                    {name(leaving)}
                    <LiveVideo item={leaving} muted={muted} fadeOut={{ at: ghost.at, until: ghost.until }} className="w-full h-full" />
                </div>
            )}
            {alert && <div className="fixed inset-0 z-50 pointer-events-none ks-stage"><AlertLayer alert={alert} /></div>}
        </>
    );
}
