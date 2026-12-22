import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { keryx } from "@/api/keryxClient";
import { playbackPlan, playbackGain, fadeGain } from "@shared/live-state.mjs";
import { createPool } from "@/lib/mediaPool";
import { applySink } from "@/lib/soundSink";
import { watchErrors, reloadFailed } from "@/lib/videoErrors";
import { getYouTubeId, youTubeApi, YT_UNREACHABLE } from "@/utils/youtube";
import { usePrefs } from "@/hooks/useUser";
import { clipRate, tapGate } from "@/lib/network/screenStage";

// YouTube draws the video's title and channel over the top of its player
// (at the start and on pause) and its logo at the bottom; no player option
// turns them off. Made this much taller than the screen, the video still
// fills the screen (fit to the width) and those bars sit on the black
// letterbox outside it (Configurações › Telas e saídas, on by default).
// At least 64 px, 7% of the height on a big screen (its bars grow with it).
const YT_CROP = "calc(-1 * max(64px, 7%))";
import { useDurationReport } from "@/hooks/useDurationReport";

const SYNC_MS = 2000;
// A YouTube player that never starts playing (audit 2026-11-28, FLOW-004):
// past this, the window that watches the start (watchStart: the sound
// engine, or the browser preview's Projeção) refuses it as unreachable.
// Only one window watches: every window has its own iframe and network,
// and a slow one must never take the video off the screens that play it.
// A stall after it started is never refused: slow Wi-Fi comes back.
const YT_START_MS = 15000;

// This window's <video> elements, by url (src/lib/mediaPool.js): a player
// that unmounts lets its element go and one that mounts in the same commit
// with the same file takes it, still playing. That is how "Tirar o vídeo"
// (media.toAudio) and "Mostrar o vídeo" move a video between the media
// layer and the hidden audio player (Projection.jsx) without a gap.
const videos = createPool({
    create(url) {
        const el = document.createElement("video");
        el.className = "w-full h-full object-contain bg-black";
        el.playsInline = true;
        el.preload = "auto";
        el.src = url;
        applySink(el);
        return el;
    },
    dispose(el) {
        el.pause();
        el.removeAttribute("src");
        el.load();
    },
});

// A still of the frame `el` shows now, contained on black as the element is:
// a canvas, or the item's poster when the frame cannot be drawn.
function videoStill(el, poster) {
    const cls = "w-full h-full object-contain bg-black";
    if (el.videoWidth > 0 && el.videoHeight > 0 && el.readyState >= 2) {
        try {
            const canvas = document.createElement("canvas");
            canvas.width = el.videoWidth;
            canvas.height = el.videoHeight;
            canvas.getContext("2d").drawImage(el, 0, 0, canvas.width, canvas.height);
            canvas.className = cls;
            return canvas;
        } catch { /* the poster, below */ }
    }
    if (!poster) {
        const black = document.createElement("div");
        black.className = cls;
        return black;
    }
    const img = document.createElement("img");
    img.className = cls;
    img.alt = "";
    img.src = poster;
    return img;
}

/**
 * Plays one live media item (a file or a YouTube link) in step with the live
 * state: position, pause and volume come from item.playback, so every screen
 * plays the same second and one that opens late joins where the others are.
 * Nobody controls it from here; the operator does (the op "transport").
 *
 * item: live.video, live.media or live.audio ({ kind, url, title, playback, shownAt, fullscreenAt })
 * meter: the live layer this element plays ("media" | "video" | "audio") when
 *   this window is an output: it reports the item's duration to the console's
 *   player (useDurationReport). Levels are never measured here — the console
 *   reads the system output itself, so playback cannot be disturbed.
 * fadeOut: { at, until } on the live clock — the item is on its way out
 *   (Transições: a new sound stopped it, Esc took it off): it plays on while
 *   its volume comes down to 0 by `until`. If another player of this window
 *   holds its file (the eye), it shows a still of the frame instead.
 * onRefused(code): a YouTube link the player will not play (YouTube's error
 *   number: 101/150 the owner does not let it play outside YouTube, 100
 *   gone or private). The player stays black, never YouTube's error page.
 *   With watchStart, a file that does not play too (videoErrors.js): every
 *   window plays the same file, one of them says so.
 *
 * On a screen of the church network (a tablet, a TV; owner 2026-11-01, S1
 * and M4 = A) every video plays muted — the sound comes out of the KERYX
 * computer, and a browser starts a muted video by itself —; one it still
 * refuses waits for the page's one tap ("Toque para começar", ScreenStart),
 * and a clip a little out of step catches up by its rate, never a seek
 * (clipRate, src/lib/network/screenStage.js). Nothing changes elsewhere.
 */
const NET = keryx.isNetworkScreen;
export default function LiveVideo({ item, loop = false, muted: mutedProp = false, className = "", onEnded, onDuration, onRefused, meter = null, fadeOut = null, watchStart = false }) {
    const muted = mutedProp || NET;
    const isYouTube = item?.kind === "youtube";
    const hideYtTitle = usePrefs().youtube_hide_title;
    const videoRef = useRef(null);
    const hostRef = useRef(null);
    const ytBoxRef = useRef(null);
    const ytRef = useRef(null);
    const [blocked, setBlocked] = useState(false); // the browser refused to play with sound
    const [needTap, setNeedTap] = useState(false); // fullscreen asked for, the browser wants a tap
    // A YouTube player is shown once it plays: until then (and after an
    // error) it is black, so YouTube's own error page never reaches a screen.
    const [ytPlaying, setYtPlaying] = useState(false);
    const callbacks = useRef({ onEnded, onDuration, onRefused, loop, muted, poster: item?.poster, watchStart });
    callbacks.current = { onEnded, onDuration, onRefused, loop, muted, poster: item?.poster, watchStart };
    const playback = item?.playback;
    const playbackRef = useRef(playback);
    playbackRef.current = playback;
    // How much of the volume is left on the way out (1: not leaving).
    const fadeRef = useRef(fadeOut);
    fadeRef.current = fadeOut;
    const left = () => {
        const f = fadeRef.current;
        if (!f) return 1;
        const span = f.until - f.at;
        // The level comes down along fadeGain's curve, not a straight line.
        return span > 0 ? fadeGain((f.until - keryx.live.now()) / span) : 0;
    };
    const metered = Boolean(meter) && Boolean(window.keryxDesktop);
    useDurationReport(videoRef, { layer: meter, url: item?.url || "", enabled: metered && !isYouTube });

    // YouTube plays in an iframe: ask the player for its duration instead.
    useEffect(() => {
        const bridge = window.keryxDesktop;
        if (!metered || !isYouTube || !bridge?.meters) return undefined;
        const meters = bridge.meters;
        const url = item?.url || "";
        const id = setInterval(() => {
            const d = ytRef.current?.getDuration?.();
            if (Number.isFinite(d) && d > 0) meters.report({ layer: meter, url, duration: d });
        }, 1000);
        return () => clearInterval(id);
    }, [metered, isYouTube, meter, item?.url]);

    // One place that compares the element with the shared playback and fixes it.
    const syncRef = useRef(() => {});
    syncRef.current = () => {
        if (!playback) return;
        const now = keryx.live.now();
        if (isYouTube) {
            const p = ytRef.current;
            if (!p || typeof p.getPlayerState !== "function") return;
            const state = p.getPlayerState();
            const YT = window.YT.PlayerState;
            const plan = playbackPlan({
                currentTime: p.getCurrentTime(),
                paused: state !== YT.PLAYING && state !== YT.BUFFERING,
                ended: state === YT.ENDED,
                duration: p.getDuration(),
            }, playback, now, { loop });
            if (plan.seek !== undefined) p.seekTo(plan.seek, true);
            if (plan.pause) p.pauseVideo();
            if (plan.play) p.playVideo();
            if (muted) p.mute();
            else { p.unMute(); p.setVolume(Math.round(plan.volume * left() * 100)); }
            return;
        }
        const el = videoRef.current;
        if (!el || el.readyState < 1) return;
        const plan = playbackPlan(el, playback, now, { loop });
        if (plan.seek !== undefined) el.currentTime = plan.seek;
        el.volume = plan.volume * left();
        if (plan.pause) el.pause();
        if (NET) {
            const rate = plan.seek === undefined ? clipRate(el, playback, now, { loop }) : 1;
            if (el.playbackRate !== rate) el.playbackRate = rate;
        }
        if (plan.play) {
            el.play().then(() => setBlocked(false)).catch((err) => {
                if (!err || err.name !== "NotAllowedError") return;
                if (NET && !tapGate.started) waitTap();
                else setBlocked(true);
            });
        }
    };

    // A network screen's refusal waits for the page's one tap (tapGate).
    const dropTap = useRef(null);
    const waitTap = () => {
        if (dropTap.current) return;
        dropTap.current = tapGate.refused(() => {
            dropTap.current = null;
            videoRef.current?.play().catch(() => {});
            syncRef.current();
        });
    };
    useEffect(() => () => dropTap.current?.(), []);

    // A file plays in an element from the pool, put into this player's box.
    // A layout effect, so the element changes hands inside the commit.
    const fileUrl = isYouTube ? "" : item?.url || "";
    useLayoutEffect(() => {
        const host = hostRef.current;
        if (!fileUrl || !host) return undefined;
        // On its way out while another player of this window holds the file
        // (the eye, media.toAudio: the projector's hidden audio player took
        // the element in this commit, mounted before the screen): the ghost
        // fades out a still of its frame and never claims a second element,
        // which would load the file again and echo the sound. Where nobody
        // else holds it (a TV, the Programa monitor) it takes the element.
        const holder = fadeRef.current ? videos.held(fileUrl) : null;
        if (holder) {
            const still = videoStill(holder, callbacks.current.poster);
            host.appendChild(still);
            return () => still.remove();
        }
        const el = videos.claim(fileUrl);
        el.muted = callbacks.current.muted;
        el.loop = callbacks.current.loop;
        const onMeta = () => {
            callbacks.current.onDuration?.(el.duration);
            syncRef.current();
        };
        const onEnd = () => callbacks.current.onEnded?.();
        el.addEventListener("loadedmetadata", onMeta);
        el.addEventListener("ended", onEnd);
        const unwatch = watchErrors(el, (code) => { if (callbacks.current.watchStart) callbacks.current.onRefused?.(code); });
        host.appendChild(el);
        videoRef.current = el;
        // Taken from another player: already loaded, no loadedmetadata to wait for.
        if (el.readyState >= 1) onMeta();
        return () => {
            el.removeEventListener("loadedmetadata", onMeta);
            el.removeEventListener("ended", onEnd);
            unwatch();
            if (el.playbackRate !== 1) el.playbackRate = 1;
            if (videoRef.current === el) videoRef.current = null;
            videos.release(el);
        };
    }, [fileUrl]);

    useLayoutEffect(() => {
        const el = videoRef.current;
        if (!el) return;
        el.muted = muted;
        el.loop = loop;
    }, [muted, loop, fileUrl]);

    // Follow every change of the shared playback, and correct drift now and then.
    useEffect(() => {
        reloadFailed(videoRef.current);
        syncRef.current();
        const id = setInterval(() => syncRef.current(), SYNC_MS);
        return () => clearInterval(id);
    }, [item?.url, item?.shownAt, playback?.paused, playback?.position, playback?.at, playback?.volume, playback?.ramp?.at, muted]);

    // On the way out (fadeOut) and while the volume ramps (pausing or playing
    // again with a fade, a Desfazer fading in: playback.ramp), the volume
    // moves in small steps, without a gap; at the end one sync, so a pause
    // that waited for its fade (playbackPlan) happens.
    const fadeAt = fadeOut?.at;
    const fadeUntil = fadeOut?.until;
    const rampAt = playback?.ramp?.at;
    const rampMs = playback?.ramp?.ms;
    useEffect(() => {
        const now = keryx.live.now();
        const ends = [fadeUntil, rampAt === undefined ? undefined : rampAt + rampMs].filter((t) => t !== undefined && t > now);
        if (!ends.length) return undefined;
        const end = Math.max(...ends);
        // Muted (the Programa monitor, the Multiview): no volume to step, but
        // the pause still waits for the ramp, so sync once when it ends —
        // without this it waited for the 2 s drift check.
        if (callbacks.current.muted) {
            const id = setTimeout(() => syncRef.current(), end - now + 5);
            return () => clearTimeout(id);
        }
        const spans = [fadeUntil === undefined ? 0 : fadeUntil - fadeAt, rampMs || 0].filter((ms) => ms > 0);
        const every = Math.max(10, Math.min(40, Math.min(...spans) / 10));
        const step = () => {
            const at = keryx.live.now();
            const v = (playbackRef.current?.volume ?? 1) * playbackGain(playbackRef.current, at) * left();
            const p = ytRef.current;
            if (isYouTube) { if (typeof p?.setVolume === "function") p.setVolume(Math.round(v * 100)); }
            else if (videoRef.current) videoRef.current.volume = Math.max(0, Math.min(1, v));
            return at < end;
        };
        if (!step()) { syncRef.current(); return undefined; }
        const id = setInterval(() => {
            if (step()) return;
            clearInterval(id);
            syncRef.current();
        }, every);
        return () => clearInterval(id);
    }, [fadeAt, fadeUntil, rampAt, rampMs, isYouTube]);

    // YouTube: one player per link.
    useEffect(() => {
        if (!isYouTube || !item?.url) return undefined;
        let cancelled = false;
        let refused = false;
        let startTimer = null;
        const refuse = (code) => {
            if (cancelled || refused) return;
            refused = true;
            clearTimeout(startTimer);
            setYtPlaying(false);
            callbacks.current.onRefused?.(code);
        };
        // The API replaces its element with an iframe: give it one React does not own.
        const host = document.createElement("div");
        host.style.width = "100%";
        host.style.height = "100%";
        ytBoxRef.current?.appendChild(host);
        setYtPlaying(false);
        // Sent paused on purpose (KERYX opens again): it waits, not refused.
        youTubeApi(() => callbacks.current.watchStart && !playbackRef.current?.paused, () => cancelled).then((YT) => {
            if (cancelled) return;
            if (callbacks.current.watchStart) startTimer = setTimeout(() => refuse(YT_UNREACHABLE), YT_START_MS);
            ytRef.current = new YT.Player(host, {
                width: "100%",
                height: "100%",
                videoId: getYouTubeId(item.url),
                playerVars: { autoplay: 0, controls: 0, modestbranding: 1, rel: 0, playsinline: 1 },
                events: {
                    onReady: (e) => {
                        callbacks.current.onDuration?.(e.target.getDuration());
                        syncRef.current();
                        // Sent paused on purpose: it will not play, and that is no failure.
                        if (playbackRef.current?.paused) clearTimeout(startTimer);
                    },
                    onStateChange: (e) => {
                        // Playing, or paused on purpose: it started, nothing to watch.
                        if (e.data === YT.PlayerState.PLAYING || e.data === YT.PlayerState.PAUSED) clearTimeout(startTimer);
                        if (e.data === YT.PlayerState.PLAYING || e.data === YT.PlayerState.BUFFERING || e.data === YT.PlayerState.PAUSED) setYtPlaying(true);
                        if (e.data === YT.PlayerState.ENDED) {
                            if (callbacks.current.loop) syncRef.current();
                            else callbacks.current.onEnded?.();
                        }
                    },
                    onError: (e) => { refuse(Number(e.data) || 0); },
                },
            });
        }).catch(() => {
            // Offline, or YouTube's script never came, in the window that
            // watches the start: the item leaves as a refused link does, and
            // the console says why (FUNC-002).
            if (callbacks.current.watchStart) refuse(YT_UNREACHABLE);
        });
        return () => {
            cancelled = true;
            clearTimeout(startTimer);
            try { ytRef.current?.destroy(); } catch { /* already gone */ }
            ytRef.current = null;
            host.remove();
        };
    }, [isYouTube, item?.url]);

    // The operator asked every screen to go fullscreen.
    const firstFullscreen = useRef(item?.fullscreenAt);
    useEffect(() => {
        if (!item?.fullscreenAt || item.fullscreenAt === firstFullscreen.current) return;
        const el = document.documentElement;
        if (document.fullscreenElement || !el.requestFullscreen) return;
        el.requestFullscreen().catch(() => setNeedTap(true));
    }, [item?.fullscreenAt]);

    if (!item?.url) return null;

    const tap = () => {
        if (needTap) document.documentElement.requestFullscreen?.().catch(() => {});
        setNeedTap(false);
        setBlocked(false);
        if (videoRef.current) videoRef.current.play().catch(() => {});
        syncRef.current();
    };

    return (
        <div className={`relative ${className}`}>
            {isYouTube ? (
                <div className="w-full h-full" style={{ position: "relative", overflow: "hidden", background: "#000", visibility: ytPlaying ? "visible" : "hidden" }}>
                    <div ref={ytBoxRef} style={hideYtTitle ? { position: "absolute", left: 0, right: 0, top: YT_CROP, bottom: YT_CROP } : { width: "100%", height: "100%" }} />
                </div>
            ) : (
                <div ref={hostRef} className="w-full h-full" />
            )}
            {(blocked || needTap) && (
                <button
                    onClick={tap}
                    className="absolute inset-0 flex flex-col items-center justify-center bg-black/70 z-20 gap-4"
                >
                    <span className="text-7xl">{needTap ? "⛶" : "▶"}</span>
                    <span className="text-white text-2xl font-bold">
                        {needTap ? "Toque para tela cheia" : "Toque para ativar o vídeo"}
                    </span>
                </button>
            )}
        </div>
    );
}
