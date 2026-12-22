import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { cssFallback } from "@/lib/generatorLook";
import { getLevel, listenSystemLevel, follow } from "@/lib/audioLevel";

// A generated background (shared/generators.mjs) filling its box.
//
// The shaders (src/lib/generatorShaders.js) load the first time a window
// draws one, so an output's first load carries none of them; until they
// arrive the box shows the still gradient of the colours.
//
// Moving (an output, the Programa monitor): its own WebGL canvas, one
// full-screen triangle 30 times a second, paused while the window is
// hidden. With gen.audio the level of the PC's sound (src/lib/audioLevel.js)
// rides into the shader, smoothed.
//
// Sharp (owner 2026-12-16, "Vidro largo" in steps): the canvas is drawn in
// the screen's own pixels — the box times devicePixelRatio, up to 1920 wide
// (a 4K screen scales that up 2×, which an edge the shaders filter takes
// clean). It was at most 960 CSS pixels: a 1080p projector stretched every
// frame 2× and a console at 150 % scale 1.5×, so each hard edge became a
// staircase of 2-pixel steps. A PC whose GPU cannot keep 30 frames a second
// at that size steps down by itself (75 %, then 50 % of the width, never
// below the 960 of before) and stays there while the window lives: the
// sizes and the pacing are src/lib/generatorCanvas.js, loaded with the shaders.
// The edges themselves are filtered in the shaders (OES_standard_derivatives,
// src/lib/generatorShaders.js). MSAA (antialias: true) would do nothing:
// it only smooths triangle edges, and the picture is one triangle.
//
// Still (the Prévia, the galleries, the Multiview's quiet tiles): a plain
// 2D canvas with one frame copied from ONE shared offscreen WebGL renderer
// — a browser allows only a handful of WebGL contexts per page, and the
// console shows many previews at once. Without WebGL a still gradient of
// the colours stands in.
const FPS = 30;
const GeneratorGrain = React.lazy(() => import("./GeneratorGrain").catch(() => ({ default: () => null })));
// The WebGL with its shaders (src/lib/generatorRenderer.js) and the canvas's
// sizing (src/lib/generatorCanvas.js), once loaded (one import per window,
// shared by every canvas).
let shaders = null;
let loading = null;
const loadShaders = () => {
    loading ||= Promise.all([import("@/lib/generatorRenderer"), import("@/lib/generatorCanvas")])
        .then(([m, c]) => { shaders = { ...m, ...c }; return shaders; }, (e) => { loading = null; throw e; });
    return loading;
};

const pixelRatio = () => window.devicePixelRatio || 1;

export default function GeneratorBackground({ gen, animate = true }) {
    const ref = useRef(null);
    const genRef = useRef(gen);
    genRef.current = gen;
    const [lost, setLost] = useState(0);
    const [ready, setReady] = useState(Boolean(shaders));
    useEffect(() => {
        if (ready) return undefined;
        let live = true;
        loadShaders().then(() => live && setReady(true), (e) => console.warn("Fundo gerado: os shaders não carregaram", e));
        return () => { live = false; };
    }, [ready]);
    // Without WebGL for THIS generator (a new one tries again).
    const [noGlFor, setNoGlFor] = useState(null);
    const noGl = noGlFor === gen.id;
    const setNoGl = () => setNoGlFor(genRef.current.id);

    // Still: one frame from the shared renderer, redrawn when the box or
    // the generator changes.
    useEffect(() => {
        if (animate || !ready) return undefined;
        const canvas = ref.current;
        if (!canvas) return undefined;
        const paint = () => {
            const box = canvas.parentElement?.getBoundingClientRect();
            if (!box || !box.width || !box.height) return;
            const { w, h } = shaders.stillSize(box, pixelRatio());
            const frame = shaders.stillFrame(genRef.current, w, h);
            if (!frame) { setNoGl(true); return; }
            if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
            canvas.getContext("2d").drawImage(frame, 0, 0, w, h);
        };
        paint();
        const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(paint) : null;
        if (ro && canvas.parentElement) ro.observe(canvas.parentElement);
        return () => ro?.disconnect();
    }, [gen, animate, ready]);

    // Moving: its own renderer and frame loop. Before the paint, so the copy
    // fading out never shows an empty canvas first.
    useLayoutEffect(() => {
        if (!animate || !ready) return undefined;
        const canvas = ref.current;
        if (!canvas) return undefined;
        const r = shaders.makeRenderer(canvas);
        if (!r) { setNoGl(true); return undefined; }
        const resize = () => {
            const box = canvas.parentElement?.getBoundingClientRect();
            if (!box || !box.width || !box.height) return;
            const { w, h } = shaders.movingSize(box, pixelRatio());
            if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; pace.reset(); }
        };
        const pace = shaders.pacer(resize);
        let shownLevel = 0;
        const draw = (t) => {
            const g = genRef.current;
            if (!observer) resize();
            shownLevel = g.audio ? follow(shownLevel, getLevel()) : 0;
            if (!r.draw(g, t, shownLevel) && !r.lost()) setNoGl(true);
        };
        // One clock per window: the copy fading out goes on from this moment (DEZ-205).
        const { clock } = shaders;
        clock.take(performance.now());
        let raf = 0, last = 0;
        const frame = (ts) => {
            raf = requestAnimationFrame(frame);
            // 4 ms of slack: rAF's timestamps jitter, and a frame skipped for
            // 33.32 < 33.33 halved the rate (and read as a slow GPU).
            if (ts - last < 1000 / FPS - 4) return;
            if (last) pace.add(ts - last);
            last = ts;
            draw(clock.time(ts));
        };
        const start = () => { if (!raf && !document.hidden) { last = 0; pace.reset(); raf = requestAnimationFrame(frame); } };
        const stop = () => { if (raf) cancelAnimationFrame(raf); raf = 0; };
        const onVisible = () => (document.hidden ? stop() : start());
        const onLost = (e) => { e.preventDefault(); stop(); };
        const onRestored = () => setLost((n) => n + 1);
        canvas.addEventListener("webglcontextlost", onLost);
        canvas.addEventListener("webglcontextrestored", onRestored);
        document.addEventListener("visibilitychange", onVisible);
        if (gen.audio) listenSystemLevel();
        const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => {
            resize();
            draw(clock.time(performance.now()));
        }) : null;
        if (canvas.parentElement) observer?.observe(canvas.parentElement);
        resize();
        draw(clock.time(performance.now()));
        start();
        return () => {
            stop();
            clock.release(performance.now());
            observer?.disconnect();
            canvas.removeEventListener("webglcontextlost", onLost);
            canvas.removeEventListener("webglcontextrestored", onRestored);
            document.removeEventListener("visibilitychange", onVisible);
            r.dispose();
        };
    }, [gen.id, gen.audio, animate, lost, ready]);

    const grain = gen.grain > 0 ? <React.Suspense fallback={null}><GeneratorGrain amount={gen.grain} /></React.Suspense> : null;
    if (noGl || !ready) return <><div className="ks-layer" style={{ background: cssFallback(gen) }} />{grain}</>;
    // A fresh canvas per generator (and per audio on/off, which re-runs the
    // loop too): leaving one disposes its WebGL context (loseContext), and a
    // canvas never gives a lost context back — the next generator drawn on
    // the same canvas fell to the still gradient for good.
    return <><canvas ref={ref} className="ks-bg-gen" key={`${animate ? `live:${gen.id}:${gen.audio ? 1 : 0}` : "still"}:${lost}`} aria-hidden="true" />{grain}</>;
}
