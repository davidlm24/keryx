import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { fmtTime } from "@/lib/console/lyricSync";
import { fracOf, timeOf, ticks } from "@/lib/console/timelineView";
import { peaks, columns, leadSilence, BUCKETS } from "@/lib/console/waveform";
import { readSound } from "@/lib/console/soundFile";

// Marcar os tempos' timeline (owner 2026-11-12, mockup "Fim da música com
// fade", T1–T4; the old one was one 30 px strip where moving the time
// caught a mark):
//   - the overview: the whole song, its marks, the Fim, the playhead and the
//     frame of the window on screen; a click centres the window there;
//   - the ruler: the minutes and seconds of the window; a click or a drag
//     only moves the time (the playhead's grip);
//   - the lane: only the marks (a flag per slide with its number, the Fim in
//     red with its fade band, past it hatched; the Início in white, before
//     it hatched — owner 2026-11-28, C1 A), over the sound's wave.
// The cuts of a lyric video (owner 2026-12-16, quadro D; `cuts`, read by
// "Achar os cortes da letra"): a light triangle on the ruler and a dotted
// line down the lane each, under the marks. The slides with no words (owner
// 2026-12-26; `blanks`): a hollow flag (`is-blank`) and the stretch lightly hatched.
// A slide sung several times (same day; `rings`, one entry a slide): a small ring
// per repetition, with no flag and lower than them, on a thin line from its mark.
// The wheel slides the window, Ctrl + the wheel zooms (onWheel). The marks'
// drags are SyncView's (laneRef maps the pointer to a time).

// The decoded wave of a file, once per url for the page's life, shared by
// the timeline and the page ("Achar o som" reads its `lead`, where the
// sound starts): { state: "reading" | "failed" | "long" | "ready", wave };
// long = too much for the console's memory, never read (DEZ-204).
const WAVES = new Map(); // url -> the wave, null when it could not be read, or "long"
const READING = new Map(); // url -> the decode in flight: { done, users, ctrl }
function decode(url) {
    if (!READING.has(url)) {
        const job = { users: 0, ctrl: new AbortController() };
        READING.set(url, job);
        job.done = (async () => {
            try {
                const audio = await readSound(url, 44100, { signal: job.ctrl.signal });
                const channels = Array.from({ length: audio.numberOfChannels }, (_, i) => audio.getChannelData(i));
                WAVES.set(url, { peaks: peaks(channels, BUCKETS), duration: audio.duration, lead: leadSilence(channels, audio.sampleRate) });
            } catch (err) {
                if (job.ctrl.signal.aborted) return; // the page closed: read again next time
                // A file the browser cannot decode (a codec it lacks): no wave.
                WAVES.set(url, err?.long ? "long" : null);
            }
            READING.delete(url);
        })();
    }
    return READING.get(url);
}
function waveOf(url) {
    if (url && !WAVES.has(url)) return { state: "reading", wave: null };
    const wave = url ? WAVES.get(url) : null;
    return wave === "long" ? { state: "long", wave: null } : { state: wave ? "ready" : "failed", wave };
}
export function useWaveform(url) {
    const [got, setGot] = useState(() => waveOf(url));
    useEffect(() => {
        setGot(waveOf(url));
        if (!url || WAVES.has(url)) return undefined;
        let alive = true;
        const job = decode(url);
        job.users += 1;
        job.done.then(() => { if (alive) setGot(waveOf(url)); });
        return () => {
            alive = false;
            job.users -= 1;
            // Nobody looks at it any more: the read stops.
            if (!job.users && READING.get(url) === job) { READING.delete(url); job.ctrl.abort(); }
        };
    }, [url]);
    return got;
}

function WaveCanvas({ wave, from, span, t }) {
    const ref = useRef(null);
    const [size, setSize] = useState({ w: 0, h: 0 });
    useLayoutEffect(() => {
        const el = ref.current;
        if (!el) return undefined;
        const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
        ro.observe(el);
        setSize({ w: el.clientWidth, h: el.clientHeight });
        return () => ro.disconnect();
    }, []);
    useEffect(() => {
        const el = ref.current;
        if (!el || !wave || !size.w) return;
        const dpr = window.devicePixelRatio || 1;
        el.width = Math.round(size.w * dpr);
        el.height = Math.round(size.h * dpr);
        const g = el.getContext("2d");
        g.clearRect(0, 0, el.width, el.height);
        const cols = columns(wave.peaks, wave.duration, from, span, Math.floor(size.w / 2));
        const css = getComputedStyle(el);
        const played = css.getPropertyValue("--wave-played").trim() || "#8a8679";
        const rest = css.getPropertyValue("--wave").trim() || "#4a4943";
        const playedTo = fracOf(t, from, span) * size.w;
        const mid = el.height / 2;
        for (let x = 0; x < cols.length; x++) {
            const h = Math.max(1, cols[x] * (el.height - 4 * dpr));
            g.fillStyle = x * 2 < playedTo ? played : rest;
            g.fillRect(x * 2 * dpr, mid - h / 2, Math.max(1, dpr * 1.4), h);
        }
    }, [wave, from, span, t, size]);
    return <canvas ref={ref} className="sync-wave" aria-hidden="true" />;
}

export default function SyncTimeline({ duration, t, from, span, laneRef, markers = [], end = null, endFade = 3, onEndDown, onEndMove, onEndUp, onEndKey = null, start = null, onStartDown, onStartMove, onStartUp, onStartKey = null, tip = null, media = "", overviewMarks = [], cuts = [], blanks = [], rings = [], onSeekStart, onSeekMove, onSeekEnd, onLaneClick, onCenter, onWheel }) {
    const { wave } = useWaveform(media || "");
    const pct = (x) => `${fracOf(x, from, span) * 100}%`;
    const whole = (x) => `${duration ? Math.min(100, Math.max(0, (x / duration) * 100)) : 0}%`;
    const boxRef = useRef(null);
    // The wheel needs a listener that may prevent the page's scroll.
    const wheelRef = useRef(onWheel);
    wheelRef.current = onWheel;
    useEffect(() => {
        const el = boxRef.current;
        if (!el) return undefined;
        const on = (e) => {
            const r = laneRef.current?.getBoundingClientRect();
            const frac = r ? Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) : 0.5;
            // The timeline's own wheel: never the console's zoom (Ctrl + wheel,
            // Console.jsx) nor the page's scroll.
            e.preventDefault();
            e.stopPropagation();
            wheelRef.current?.({ zoom: e.ctrlKey || e.metaKey, delta: Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY, at: timeOf(frac, from, span) });
        };
        el.addEventListener("wheel", on, { passive: false });
        return () => el.removeEventListener("wheel", on);
    }, [laneRef, from, span]);
    const pan = React.useRef(null);
    const overviewAt = (e) => {
        const r = e.currentTarget.getBoundingClientRect();
        return Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * (duration || 0);
    };
    const endTo = Number.isFinite(end) ? end + (endFade || 0) : null;
    return (
        <div className="sync-tl" ref={boxRef}>
            {duration > 0 && span < duration && (
                <div className="sync-ov" role="slider" tabIndex={0} aria-label="Trecho visível da linha do tempo"
                    aria-valuemin={0} aria-valuemax={duration - span} aria-valuenow={from} aria-valuetext={fmtTime(from) + " a " + fmtTime(from + span)}
                    title="Arraste a seleção ou clique na faixa para ver outro trecho"
                    onPointerDown={(e) => {
                        if (e.button !== 0 || !e.isPrimary) return;
                        e.preventDefault();
                        e.currentTarget.setPointerCapture(e.pointerId);
                        const at = overviewAt(e);
                        const offset = at >= from && at <= from + span ? at - from - span / 2 : 0;
                        pan.current = { id: e.pointerId, offset };
                        onCenter?.(at - offset);
                    }}
                    onPointerMove={(e) => {
                        if (pan.current?.id === e.pointerId) onCenter?.(overviewAt(e) - pan.current.offset);
                    }}
                    onLostPointerCapture={() => { pan.current = null; }}
                    onKeyDown={(e) => {
                        const next = { ArrowLeft: from - span / 4, ArrowRight: from + span / 4, Home: 0, End: duration - span }[e.key];
                        if (!Number.isFinite(next)) return;
                        e.preventDefault();
                        e.stopPropagation();
                        onCenter?.(next + span / 2);
                    }}>
                    {overviewMarks.map((v, k) => <i key={k} className="sync-ov-mk" style={{ left: whole(v) }} />)}
                    {Number.isFinite(end) && <i className="sync-ov-end" style={{ left: whole(end) }} />}
                    {Number.isFinite(start) && <i className="sync-ov-start" style={{ left: whole(start) }} />}
                    <i className="sync-ov-frame" style={{ left: whole(from), width: `${(span / duration) * 100}%` }} />
                    <i className="sync-ov-head" style={{ left: whole(t) }} />
                </div>
            )}
            <div className="sync-frame">
                <div className="sync-ruler" title="Clique ou arraste para ir a um ponto da música"
                    onPointerDown={(e) => { if (e.button !== 0) return; e.currentTarget.setPointerCapture?.(e.pointerId); onSeekStart?.(e.clientX); }}
                    onPointerMove={(e) => { if (e.buttons & 1) onSeekMove?.(e.clientX); }}
                    onPointerUp={() => onSeekEnd?.()} onPointerCancel={() => onSeekEnd?.()}>
                    {ticks(from, span).map((k) => (
                        <React.Fragment key={k.t}>
                            <i className={`sync-tick ${k.major ? "is-major" : ""}`} style={{ left: pct(k.t) }} />
                            {k.label && <span className="sync-tlab" style={{ left: pct(k.t) }}>{k.label}</span>}
                        </React.Fragment>
                    ))}
                    {cuts.filter((c) => c.t >= from && c.t <= from + span).map((c) => <i key={c.t} className="sync-cuttick" style={{ left: pct(c.t) }} />)}
                    <i className="sync-grip" style={{ left: pct(t) }} />
                </div>
                <div className="sync-lane" ref={laneRef} onPointerDown={(e) => { if (e.button === 0 && e.target === e.currentTarget) onLaneClick?.(e.clientX); }}>
                    <i className="sync-played" style={{ width: `${Math.max(0, Math.min(1, fracOf(t, from, span))) * 100}%` }} />
                    {wave && <WaveCanvas wave={wave} from={from} span={span} t={t} />}
                    {blanks.filter((b) => b.to > from && b.from < from + span).map((b) => <i key={b.from} className="sync-blank" style={{ left: pct(b.from), width: `${((b.to - b.from) / span) * 100}%` }} />)}
                    {Number.isFinite(end) && <i className="sync-fade" style={{ left: pct(end), width: `${((endFade || 0) / span) * 100}%` }} />}
                    {endTo !== null && duration > endTo && <i className="sync-after" style={{ left: pct(endTo) }} />}
                    {cuts.filter((c) => c.t >= from && c.t <= from + span).map((c) => <i key={c.t} className="sync-cutl" style={{ left: pct(c.t) }} />)}
                    {Number.isFinite(start) && <i className="sync-before" style={{ right: `${(1 - Math.max(0, Math.min(1, fracOf(start, from, span)))) * 100}%` }} />}
                    {markers.map((m) => (
                        <span key={m.key} className={`sync-mk ${m.cls || ""}`} style={{ left: pct(m.v) }} title={m.title}
                            onPointerDown={m.onPointerDown} onPointerMove={m.onPointerMove} onPointerUp={m.onPointerUp} onPointerCancel={m.onPointerUp}>{m.label !== "" && m.label != null && <span className="sync-mk-n">{m.label}</span>}</span>
                    ))}
                    {rings.map((r) => (
                        <React.Fragment key={r.key}>
                            <i className="sync-again-l" style={{ left: pct(r.from), width: `${((r.items.at(-1).v - r.from) / span) * 100}%` }} />
                            {r.items.map((m) => (
                                <span key={m.key} className={`sync-ring ${m.cls || ""}`} style={{ left: pct(m.v) }} title={m.title}
                                    onPointerDown={m.onPointerDown} onPointerMove={m.onPointerMove} onPointerUp={m.onPointerUp} onPointerCancel={m.onPointerUp}>{m.label}</span>
                            ))}
                        </React.Fragment>
                    ))}
                    {Number.isFinite(end) && (
                        <span className="sync-mk is-end" style={{ left: pct(end) }} title={`Fim da música · ${fmtTime(end)} · o som desce em ${String(endFade).replace(".", ",")} s · arraste, ou ← → (Shift 1 s, Alt 0,01 s)`}
                            role="slider" tabIndex={0} aria-label="Fim da música" aria-valuenow={end} aria-valuetext={fmtTime(end)} aria-valuemin={0} aria-valuemax={duration || undefined} onKeyDown={onEndKey || undefined}
                            onPointerDown={onEndDown} onPointerMove={onEndMove} onPointerUp={onEndUp} onPointerCancel={onEndUp}><span className="sync-mk-n">Fim · {fmtTime(end).replace(".", ",")}</span></span>
                    )}
                    {Number.isFinite(start) && (
                        <span className="sync-mk is-start" style={{ left: pct(start) }} title={`Início da música · ${fmtTime(start)} · no ar o som começa aqui · arraste, ou ← → (Shift 1 s, Alt 0,01 s)`}
                            role="slider" tabIndex={0} aria-label="Início da música" aria-valuenow={start} aria-valuetext={fmtTime(start)} aria-valuemin={0} aria-valuemax={duration || undefined} onKeyDown={onStartKey || undefined}
                            onPointerDown={onStartDown} onPointerMove={onStartMove} onPointerUp={onStartUp} onPointerCancel={onStartUp}><span className="sync-mk-n">Início · {fmtTime(start).replace(".", ",")}</span></span>
                    )}
                    {tip && <span className="sync-tip" style={{ left: tip.left }} role="status">{tip.text}</span>}
                </div>
                <b className="sync-head" style={{ left: pct(t) }} />
            </div>
        </div>
    );
}
