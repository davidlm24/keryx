import React, { useEffect, useRef, useState } from "react";
import LiveVideo from "@/components/projection/LiveVideo";
import LiveMediaView from "@/components/projection/LiveMediaView";
import { keryx } from "@/api/keryxClient";
import { projection } from "@/lib/projection";
import { useLiveState, useLiveNow } from "@/hooks/useLiveState";
import { useExitGhost } from "@/hooks/useExitGhost";
import { usePrefs } from "@/hooks/useUser";
import { leavingAudio, screenExitMs, videoExitMs } from "@/lib/exitFade";
import { soundPlan, mediaSoundOf, stillFading, heard, heardSince } from "@/lib/soundPlan";
import { ringBell } from "@/lib/bell";
import { applySink, setSoundSink, soundSink } from "@/lib/soundSink";
import { createSinkFollow, LOOK_MS } from "@/lib/console/soundFollow";
import { DEVICE_SETTLE_MS } from "@/lib/console/meterRetry";

/**
 * The sound engine (owner 2026-11-08: after the service of 07/11 a video's
 * sound came out once per open output). A hidden window of the KERYX
 * computer (electron/soundEngine.cjs) that plays every sound KERYX makes and
 * shows nothing; every output window is muted (outputs-manager.cjs). What it
 * plays is src/lib/soundPlan.js, in step with the live state like any output
 * (LiveVideo: the shared position, pause ramps and volume), and it reports
 * ends as the outputs do (a list moves on, a single file leaves; the live
 * state ignores a repeated report). What leaves fades out on the same curve
 * the screens draw (useExitGhost, exitFade.js). Never a network screen,
 * never in the Saídas list.
 */
export default function SoundEngine() {
    const live = useLiveState();
    useSoundOut();
    const since = useRef(null);
    since.current = heardSince(since.current ?? keryx.live.now(), live);
    const plan = soundPlan(live, keryx.live.now(), since.current);
    const [, setTick] = useState(0);

    // The media layer and the video channel, and what they leave fading out
    // (heard: the Tela preta takes no sound off, so nothing fades for it).
    const ghost = useExitGhost(heard(live), live?.rev, screenExitMs);
    const leavingMedia = ghost ? mediaSoundOf(ghost.from) : null;
    const vghost = useExitGhost(heard(live), live?.rev, videoExitMs);
    const leavingVideo = vghost?.from?.video || null;

    // The audio channel, and what a new sound stopped on it with a fade.
    const audio = plan.audio;
    const fading = leavingAudio(live, keryx.live.now());
    // What still fades out: never a file that plays again (stillFading); its
    // player here lets the element go in this commit and the new one takes it.
    const given = useRef([]);
    const still = stillFading([
        ...fading.map((e) => ({ ...e, key: `a${e.at}:${e.item.url}` })),
        ...(leavingVideo ? [{ layer: "video", key: `v${vghost.key}`, item: leavingVideo, at: vghost.at, until: vghost.until }] : []),
        ...(leavingMedia ? [{ layer: "media", key: `m${ghost.key}`, item: leavingMedia, at: ghost.at, until: ghost.until }] : []),
    ], plan, given.current);
    given.current = still.gone;
    const leaving = (layer) => still.fading.filter((e) => e.layer === layer);
    const lastUntil = Math.max(0, ...fading.map((e) => e.until));
    useEffect(() => {
        if (!lastUntil) return undefined;
        const id = setTimeout(() => setTick((t) => t + 1), Math.max(0, lastUntil - keryx.live.now()) + 50);
        return () => clearTimeout(id);
    }, [lastUntil]);

    return (
        <div className="fixed inset-0 bg-black" aria-hidden="true">
            {/* The audio channel first: on the eye (media.toAudio) its player
                takes the media layer's element in this commit before the
                fading media below looks for it (LiveVideo, mediaPool.js). */}
            {audio && (
                <LiveVideo item={audio} meter="audio" watchStart
                    onEnded={() => { projection.audioEnded(audio).catch(() => {}); }}
                    onRefused={(code) => projection.refuse("audio", audio, code)} />
            )}
            {leaving("audio").map((e) => <LiveVideo key={e.key} item={e.item} fadeOut={{ at: e.at, until: e.until }} />)}
            {plan.video && (
                <LiveVideo item={plan.video} meter="video" className="w-full h-full" watchStart
                    onEnded={() => { projection.videoEnded(plan.video).catch(() => {}); }}
                    onRefused={(code) => projection.refuse("video", plan.video, code)} />
            )}
            {leaving("video").map((e) => <LiveVideo key={e.key} item={e.item} fadeOut={{ at: e.at, until: e.until }} className="w-full h-full" />)}
            {plan.media && <LiveMediaView media={plan.media} watchStart />}
            {leaving("media").map((e) => <LiveMediaView key={e.key} media={e.item} fadeOut={{ at: e.at, until: e.until }} />)}
            {plan.track && <audio key={plan.track.key} ref={applySink} src={plan.track.src} autoPlay />}
            {plan.notice && <audio key={plan.notice.key} ref={applySink} src={plan.notice.src} autoPlay loop />}
            {plan.chime && <Chime key={plan.chime} />}
            <ActivityBell live={live} />
        </div>
    );
}

// Saída de som (electron/soundOut.cjs, owner 2026-11-08): every element
// of this window goes to the device chosen on this computer, and follows a
// new choice at once, and the device itself when it comes on after the sound
// or comes back (soundFollow.js); Testar som rings the bell here, on it.
function useSoundOut() {
    const prefs = usePrefs();
    const volume = useRef(prefs.chime_volume);
    volume.current = prefs.chime_volume;
    useEffect(() => {
        const sound = window.keryxDesktop?.sound;
        if (!sound) return undefined;
        let alive = true;
        sound.get().then((r) => { if (alive && r?.data) setSoundSink(r.data.id); }).catch(() => {});
        const offChange = sound.onChange((choice) => setSoundSink(choice?.id || ""));
        const offTest = sound.onTest(() => ringBell({ on: true, volume: volume.current }));
        const media = navigator.mediaDevices;
        const follow = createSinkFollow({ sink: soundSink, elements: () => document.querySelectorAll("video, audio"), devices: () => media.enumerateDevices() });
        let settle = null;
        const changed = () => {
            follow.gone();
            clearTimeout(settle);
            settle = setTimeout(follow.look, DEVICE_SETTLE_MS);
        };
        changed();
        media?.addEventListener?.("devicechange", changed);
        const look = setInterval(follow.tick, LOOK_MS);
        return () => { alive = false; offChange(); offTest(); clearTimeout(settle); clearInterval(look); media?.removeEventListener?.("devicechange", changed); };
    }, []);
}

// The Escola's discussion time (an activity's, or its timer's): the clock
// ticks only while one is on air.
function ActivityBell({ live }) {
    const discussing = Boolean(live?.content?.revealed || live?.tool?.bell);
    const now = useLiveNow(1000, discussing);
    const bell = discussing ? soundPlan(live, now).bell : null;
    return bell ? <Chime key={bell} /> : null;
}

// The church's chime (on or off, its volume: Configurações).
function Chime() {
    const prefs = usePrefs();
    useEffect(() => { ringBell({ on: prefs.chime_on, volume: prefs.chime_volume }); }, []); // eslint-disable-line react-hooks/exhaustive-deps
    return null;
}
