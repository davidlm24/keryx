// Fundos gerados: the WebGL that draws one. Loaded with the shaders the first
// time a window shows a generated background (GeneratorBackground imports it on
// demand), so an output's first load carries none of it (scripts/bundle-budget.cjs).
import { VERTEX_SOURCE, GLOW_SOURCE, fragmentSource } from "./generatorShaders.js";

const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255);
const UNIFORMS = ["u_res", "u_time", "u_speed", "u_scale", "u_intensity", "u_spacing", "u_persistence", "u_contrast", "u_detail", "u_audio", "u_vignette",
    "u_ncol", "u_c0", "u_c1", "u_c2", "u_c3", "u_c4", "u_ncol2", "u_blend", "u_bpos", "u_bwid", "u_d0", "u_d1", "u_d2", "u_d3", "u_d4"];
const BLEND_N = { h: 1, v: 2, d: 3, move: 4 };
const GLOW_UNIFORMS = ["u_scene", "u_res", "u_glow"];
// Five colours for a ramp's five uniforms: the list, its last one repeated.
const five = (cs) => [0, 1, 2, 3, 4].map((i) => hex(cs[Math.min(i, cs.length - 1)]));

// A WebGL context with a program per generator: draw(gen, t, audio) paints
// the whole canvas. null when the context cannot be had (no WebGL, or lost).
export function makeRenderer(canvas) {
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
        gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERTEX_SOURCE));
        gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, id === "glow-pass" ? GLOW_SOURCE : fragmentSource(id, { derivatives })));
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
export function stillFrame(g, w, h) {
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
