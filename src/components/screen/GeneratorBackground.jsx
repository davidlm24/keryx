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
const GeneratorGrain = React.lazy(() => import("./GeneratorGrain"));
const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255);
const UNIFORMS = ["u_res", "u_time", "u_speed", "u_scale", "u_intensity", "u_spacing", "u_persistence", "u_contrast", "u_detail", "u_audio", "u_vignette",
    "u_ncol", "u_c0", "u_c1", "u_c2", "u_c3", "u_c4", "u_ncol2", "u_blend", "u_bpos", "u_bwid", "u_d0", "u_d1", "u_d2", "u_d3", "u_d4"];
const BLEND_N = { h: 1, v: 2, d: 3, move: 4 };
const GLOW_UNIFORMS = ["u_scene", "u_res", "u_glow"];
// Five colours for a ramp's five uniforms: the list, its last one repeated.
const five = (cs) => [0, 1, 2, 3, 4].map((i) => hex(cs[Math.min(i, cs.length - 1)]));

// The shaders and the canvas's sizing (src/lib/generatorCanvas.js), once
// loaded (one import per window, shared by every canvas).
let shaders = null;
let loading = null;
const loadShaders = () => {
    loading ||= Promise.all([import("@/lib/generatorShaders"), import("@/lib/generatorCanvas")])
        .then(([m, c]) => { shaders = { ...m, ...c }; return shaders; }, (e) => { loading = null; throw e; });
    return loading;
};

// A WebGL context with a program per generator: draw(gen, t, audio) paints
// the whole canvas. null when the context cannot be had (no WebGL, or lost).
function makeRenderer(canvas) {
    const gl = canvas.getContext("webgl", { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: "low-power" });
    if (!gl || gl.isContextLost()) return null;
    const derivatives = Boolean(gl.getExtension("OES_standard_derivatives"));
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const programs = new Map();
    const programFor = (id) => {
        if (programs.has(id)) return programs.get(id);
        const compile = (type, src) => { const sh = gl.createShader(type); gl.shaderSource(sh, src); gl.compileShader(sh); return sh; };
        const prog = gl.createProgram();
        gl.attachShader(prog, compile(gl.VERTEX_SHADER, shaders.VERTEX_SOURCE));
        gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, id === "glow-pass" ? shaders.GLOW_SOURCE : shaders.fragmentSource(id, { derivatives })));
        gl.linkProgram(prog);
        let made = null;
        if (gl.getProgramParameter(prog, gl.LINK_STATUS)) {
            const names = id === "glow-pass" ? GLOW_UNIFORMS : UNIFORMS;
            made = { prog, u: Object.fromEntries(names.map((n) => [n, gl.getUniformLocation(prog, n)])), pos: gl.getAttribLocation(prog, "a_pos") };
        } else if (!gl.isContextLost()) {
            // A shader that does not compile here is a bug, not this PC's fault: say which.
            console.warn("Fundo gerado: o shader não compilou", id, gl.getProgramInfoLog(prog), ...(gl.getAttachedShaders(prog) || []).map((sh) => gl.getShaderInfoLog(sh)));
        }
        programs.set(id, made);
        return made;
    };
    let target = null;
    const glowTarget = () => {
        if (target?.width === canvas.width && target?.height === canvas.height) return target;
        if (!target) target = { texture: gl.createTexture(), buffer: gl.createFramebuffer() };
        gl.bindTexture(gl.TEXTURE_2D, target.texture);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, canvas.width, canvas.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.bindFramebuffer(gl.FRAMEBUFFER, target.buffer);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, target.texture, 0);
        target.width = canvas.width;
        target.height = canvas.height;
        target.complete = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
        return target;
    };
    const bindProgram = (p) => {
        gl.useProgram(p.prog);
        gl.enableVertexAttribArray(p.pos);
        gl.vertexAttribPointer(p.pos, 2, gl.FLOAT, false, 0, 0);
    };
    return {
        gl,
        lost: () => gl.isContextLost(),
        draw(g, t, audio = 0) {
            const p = programFor(g.id);
            if (!p) return false;
            const post = g.glow > 0 ? programFor("glow-pass") : null;
            const scene = post ? glowTarget() : null;
            const useGlow = Boolean(scene?.complete);
            gl.bindFramebuffer(gl.FRAMEBUFFER, useGlow ? scene.buffer : null);
            bindProgram(p);
            gl.viewport(0, 0, canvas.width, canvas.height);
            const u = p.u;
            gl.uniform2f(u.u_res, canvas.width, canvas.height);
            gl.uniform1f(u.u_time, t);
            gl.uniform1f(u.u_audio, audio);
            gl.uniform1f(u.u_vignette, g.vignette || 0);
            gl.uniform1f(u.u_speed, g.speed); gl.uniform1f(u.u_scale, g.scale); gl.uniform1f(u.u_intensity, g.intensity);
            gl.uniform1f(u.u_spacing, g.spacing); gl.uniform1f(u.u_persistence, g.persistence); gl.uniform1f(u.u_contrast, g.contrast);
            gl.uniform1i(u.u_detail, g.detail);
            gl.uniform1i(u.u_ncol, g.colors.length);
            five(g.colors).forEach((c, i) => gl.uniform3f(u[`u_c${i}`], ...c));
            // Degradê pela tela: the second ramp and its direction (0 = none).
            const c2 = g.colors2 || [];
            gl.uniform1i(u.u_ncol2, c2.length);
            gl.uniform1i(u.u_blend, c2.length ? BLEND_N[g.blend] || 1 : 0);
            gl.uniform1f(u.u_bpos, g.blendPos ?? 0.5);
            gl.uniform1f(u.u_bwid, g.blendWidth ?? 0.8);
            if (c2.length) five(c2).forEach((c, i) => gl.uniform3f(u[`u_d${i}`], ...c));
            gl.drawArrays(gl.TRIANGLES, 0, 3);
            if (useGlow) {
                gl.bindFramebuffer(gl.FRAMEBUFFER, null);
                bindProgram(post);
                gl.bindTexture(gl.TEXTURE_2D, scene.texture);
                gl.uniform1i(post.u.u_scene, 0);
                gl.uniform2f(post.u.u_res, canvas.width, canvas.height);
                gl.uniform1f(post.u.u_glow, g.glow);
                gl.drawArrays(gl.TRIANGLES, 0, 3);
            }
            return true;
        },
        dispose() { gl.getExtension("WEBGL_lose_context")?.loseContext(); },
    };
}

// The one renderer every still preview shares: a frame is drawn there and
// copied into the preview's own 2D canvas at once.
let still = null;
function stillFrame(g, w, h) {
    if (still && still.lost()) still = null;
    if (!still) {
        const c = document.createElement("canvas");
        c.width = w; c.height = h;
        still = makeRenderer(c);
        if (still) still.canvas = c;
    }
    if (!still) return null;
    if (still.canvas.width !== w || still.canvas.height !== h) { still.canvas.width = w; still.canvas.height = h; }
    return still.draw(g, 0, 0) ? still.canvas : null;
}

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
            const frame = stillFrame(genRef.current, w, h);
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
        const r = makeRenderer(canvas);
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
            draw(clock.at(ts));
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
            draw(clock.at(performance.now()));
        }) : null;
        if (canvas.parentElement) observer?.observe(canvas.parentElement);
        resize();
        draw(clock.at(performance.now()));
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
