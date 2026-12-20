// Fundos gerados: the GLSL each generator draws (WebGL 1, GLSL ES 1.0, so
// an old church PC's integrated GPU draws it). Loaded only when a screen
// draws a generated background (src/components/screen/GeneratorBackground.jsx
// imports it on demand), so the outputs' first load stays light: the names,
// parameters and presets are src/lib/generators.js, what the numbers are
// shared/generators.mjs.
//
// Each body reads `p` (the screen in pattern units, aspect-corrected), `uv`
// (0..1), `t` (time, already by the speed) and the hash/noise/fbm helpers,
// and leaves `v` (0..1), which the palette colours.
import { GENERATOR_IDS } from "../../shared/generators.mjs";

// The palette is a ramp of 1 to 5 colours (u_c0…u_c4; with three it is the
// three-stop palette of before, exactly), and the degradê a second ramp
// (u_d0…u_d4) the first turns into across the screen (u_blend: 0 off,
// 1 left → right, 2 top → bottom, 3 diagonal, 4 two patches drifting);
// u_bpos/u_bwid place the turn (G4: Posição, Largura; 0.5/0.8 = the
// smoothstep(0.1, 0.9) of before; Mover keeps its own).
//
// Sharp edges (owner 2026-12-16, "Vidro largo" in steps): one sample per
// pixel draws a hard switch — a pane, a row, a block, a wall chosen with
// floor() or a branch — as a staircase, and MSAA does nothing here (it only
// smooths triangle edges, and the screen is one triangle). Such an edge is
// filtered analytically instead: kxFw(x) is how much x changes across one
// screen pixel (fwidth, from OES_standard_derivatives; 0 without it, so the
// edge stays hard, as before) and kxCover(d, w) the share of the pixel on
// the positive side of an edge at signed distance d. A body evaluates both
// sides only in the pixel the edge crosses (a helper in HELPERS), so away
// from the edge every pixel is exactly what it was, and so is every look.
const HEAD = `
precision highp float;
uniform vec2 u_res;
uniform float u_time, u_speed, u_scale, u_intensity, u_spacing, u_persistence, u_contrast, u_audio, u_bpos, u_bwid;
uniform float u_vignette;
uniform int u_detail, u_ncol, u_ncol2, u_blend;
uniform vec3 u_c0, u_c1, u_c2, u_c3, u_c4, u_d0, u_d1, u_d2, u_d3, u_d4;
float hash(vec2 q) { return fract(sin(dot(q, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 q) {
    vec2 i = floor(q), f = fract(q);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 q) {
    float v = 0.0, a = 0.5, amp = 0.0;
    for (int i = 0; i < 8; i++) {
        if (i >= u_detail) break;
        v += a * noise(q); amp += a;
        q *= u_spacing; a *= u_persistence;
    }
    return amp > 0.0 ? v / amp : 0.0;
}
// Moving cell boundaries approximate the bright folds in refracted light.
float refractedLight(vec2 p, float t) {
    vec2 cell = floor(p);
    vec2 local = fract(p);
    vec2 nearest = vec2(9.0);
    for (int j = -1; j <= 1; j++) {
        for (int i = -1; i <= 1; i++) {
            vec2 tile = vec2(float(i), float(j));
            vec2 phase = 6.28318 * vec2(hash(cell + tile), hash(cell + tile + vec2(17.4, 9.2)));
            vec2 offset = tile + 0.5 + 0.34 * sin(phase + t * vec2(0.86, 0.71)) - local;
            float distance2 = dot(offset, offset);
            nearest = vec2(min(nearest.x, distance2), min(nearest.y, max(nearest.x, distance2)));
        }
    }
    return sqrt(nearest.y) - sqrt(nearest.x);
}
vec3 ramp(float x, int n, vec3 a, vec3 b, vec3 c, vec3 d, vec3 e) {
    x = clamp(x, 0.0, 1.0);
    if (n < 2) return a;
    if (n == 2) return mix(a, b, x);
    if (n == 3) return x < 0.5 ? mix(a, b, x * 2.0) : mix(b, c, (x - 0.5) * 2.0);
    if (n == 4) {
        float y4 = x * 3.0;
        return y4 < 1.0 ? mix(a, b, y4) : (y4 < 2.0 ? mix(b, c, y4 - 1.0) : mix(c, d, y4 - 2.0));
    }
    float y5 = x * 4.0;
    return y5 < 1.0 ? mix(a, b, y5) : (y5 < 2.0 ? mix(b, c, y5 - 1.0) : (y5 < 3.0 ? mix(c, d, y5 - 2.0) : mix(d, e, y5 - 3.0)));
}
vec3 palette(float x) { return ramp(x, u_ncol, u_c0, u_c1, u_c2, u_c3, u_c4); }
#ifdef KX_DERIVATIVES
float kxFw(float x) { return fwidth(x); }
#else
float kxFw(float x) { return 0.0; }
#endif
float kxCover(float d, float w) { return clamp(d / max(w, 1e-5) + 0.5, 0.0, 1.0); }
// Half a level of 8-bit dither, fixed per pixel: a slow dark gradient
// otherwise shows its 256 steps as bands on a projector.
vec3 kxDither(vec3 c) { return c + (hash(gl_FragCoord.xy) + hash(gl_FragCoord.yx + 41.3) - 1.0) / 255.0; }
// The colour of a value v here: the palette, the áudio-reativo (the sound's
// level, 0..1, smoothed on the screen, pushes the pattern out and brightens
// it) and the degradê pela tela.
vec3 kxShade(float v, vec2 uv, float t) {
    float s = (mix(0.5, v, min(1.0, u_intensity * (1.0 + u_audio * 0.7))) - 0.5) * (1.0 + u_contrast * 3.0) + 0.5 + u_audio * 0.18;
    vec3 col = palette(s);
    if (u_blend > 0 && u_ncol2 > 0) {
        float g = uv.x;
        if (u_blend == 2) g = 1.0 - uv.y;
        else if (u_blend == 3) g = (uv.x + 1.0 - uv.y) * 0.5;
        else if (u_blend == 4) g = smoothstep(0.25, 0.75, noise(vec2(uv.x * 1.6 + t * 0.12, uv.y * 1.6 - t * 0.09)));
        float k = u_blend == 4 ? smoothstep(0.1, 0.9, g) : smoothstep(u_bpos - u_bwid * 0.5, u_bpos + u_bwid * 0.5, g);
        col = mix(col, ramp(s, u_ncol2, u_d0, u_d1, u_d2, u_d3, u_d4), k);
    }
    return col;
}
`;
const MAIN = `
void main() {
    vec2 uv = gl_FragCoord.xy / u_res;
    vec2 p = vec2(uv.x * u_res.x / u_res.y, uv.y) * u_scale;
    float t = u_time * u_speed;
    // A body on an edge: the share of the pixel that is v's (kxOwn) and the
    // value across the edge (kxOther); the coda mixes their colours.
    float kxOwn = 1.0;
    float kxOther = 0.0;
`;
const CODA = `
    vec3 kxCol = kxShade(v, uv, t);
    if (kxOwn < 1.0) kxCol = mix(kxShade(kxOther, uv, t), kxCol, kxOwn);
    float edge = smoothstep(0.25, 0.75, length(uv - 0.5));
    kxCol *= 1.0 - edge * u_vignette * 0.65;
    gl_FragColor = vec4(clamp(kxDither(kxCol), 0.0, 1.0), 1.0);
}
`;

// Functions a body calls (declared before main): those that draw an edge
// twice, once on each side, to filter it.
export const HELPERS = {
    // One pane of glass, extended past its edges (f outside 0..1) so the
    // pixel on an edge mixes the two panes it covers.
    wideglass: `
        float wideglassPane(float pane, float f, vec2 uv, float t) {
            float lens = sin(clamp(f, 0.0, 1.0) * 3.14159);
            float offset = hash(vec2(pane, 4.0)) - 0.5;
            float refracted = uv.y + lens * 0.24 + offset * 0.38;
            float band = (refracted - 0.55 - 0.26 * sin(t * 0.32 + uv.x * 3.0)) * 4.8;
            float sweep = exp(-band * band);
            float frost = fbm(vec2(pane * 0.27 + f * 0.7, uv.y * 2.1) + vec2(t * 0.08, 2.5));
            float seam = exp(-min(abs(f), abs(1.0 - f)) * 42.0);
            return clamp(0.12 + lens * (0.13 + sweep * 0.52 + frost * 0.12) + seam * sweep * 0.25, 0.0, 1.0);
        }`,
    // A row's block coordinate at x, and one block's value.
    mosaic: `
        float mosaicB(float row, float x, float t) {
            float r1 = hash(vec2(row, 1.0));
            return (x + t * (0.08 + r1 * 0.2) * (r1 < 0.5 ? -1.0 : 1.0)) * 30.0;
        }
        float mosaicV(float row, float bx) {
            float r2 = hash(vec2(row, 7.0));
            return smoothstep(0.15, 0.85, noise(vec2(bx * 0.11 + r2 * 40.0, row * 0.07))) * (r2 < 0.12 ? 0.05 : 1.0);
        }`,
};

export const BODIES = {
    eclipse: `
        vec2 q = uv - vec2(0.5 + 0.13 * sin(t * 0.16), 0.5 + 0.09 * cos(t * 0.13));
        q.x *= u_res.x / u_res.y;
        float radius = length(q);
        float limb = radius - 0.58;
        vec2 ray = q / max(radius, 0.001);
        vec2 light = normalize(vec2(-0.9, 0.35 + 0.6 * sin(t * 0.12)));
        float lit = smoothstep(-0.85, 0.95, dot(ray, light));
        float corona = fbm(ray * u_scale * 1.15 + vec2(radius * 1.9, -t * 0.08));
        float vapour = fbm(p * 0.84 + ray * corona + vec2(t * 0.04, -t * 0.03));
        float rim = exp(-abs(limb + (corona - 0.5) * 0.008) * 68.0);
        float haze = exp(-max(limb, 0.0) * (4.0 + corona * 11.0)) * smoothstep(-0.07, 0.04, limb);
        float v = clamp(rim * (0.18 + 0.65 * lit) + haze * (0.1 + 0.42 * lit) * (0.45 + vapour), 0.0, 1.0);`,
    caustics: `
        vec2 p1 = p * 1.18 + vec2(0.5, 0.12) * t * 0.13;
        vec2 flow = vec2(fbm(p * 0.49 + t * 0.08), fbm(p * 0.49 + 7.3 - t * 0.06)) - 0.5;
        float nearFold = refractedLight(p1 + flow * 1.7, t * 0.37);
        float farFold = refractedLight(mat2(0.83, -0.55, 0.55, 0.83) * p * 1.81 - flow + vec2(4.0, t * 0.07), t * 0.24);
        float threads = exp(-nearFold * 57.0);
        float scatter = exp(-nearFold * 9.0) * 0.22 + exp(-farFold * 19.0) * 0.16;
        float depth = fbm(p * 0.45 - t * 0.025);
        float light = smoothstep(0.12, 0.82, uv.y + depth * 0.28);
        float v = clamp(0.07 + depth * 0.22 + (threads * 0.53 + scatter) * (0.48 + 0.52 * light), 0.0, 1.0);`,
    topography: `
        vec2 drift = vec2(fbm(p * 0.35 + t * 0.025), fbm(p * 0.35 + 9.0 - t * 0.02));
        vec2 q = p * 0.7 + drift * 1.2 + vec2(t * 0.045, -t * 0.033);
        float terrain = fbm(q);
        float levels = terrain * 14.0 + t * 0.075;
        float fine = exp(-abs(fract(levels + 0.5) - 0.5) * 40.0);
        float major = exp(-abs(fract(levels * 0.25 + 0.5) - 0.5) * 35.0);
        float relief = clamp((terrain - fbm(q + vec2(0.042, -0.026))) * 11.0 + 0.47, 0.0, 1.0);
        float sweep = exp(-pow((uv.x + uv.y * 0.46 - 0.76 - 0.39 * sin(t * 0.12)) * 3.7, 2.0));
        float v = clamp(terrain * 0.31 + relief * 0.13 + fine * (0.21 + 0.2 * sweep) + major * (0.1 + 0.29 * sweep), 0.0, 1.0);`,
    leaves: `
        vec2 canvas = (uv - 0.5) * vec2(u_res.x / u_res.y, 1.0) * (u_scale / 3.0);
        float shadows = 0.0;
        for (int branch = 0; branch < 3; branch++) {
            float layer = float(branch);
            vec2 anchor = branch == 0 ? vec2(-0.75, -0.65) : branch == 1 ? vec2(0.8, 0.55) : vec2(-1.0, 0.48);
            vec2 q = canvas - anchor;
            float angle = branch == 0 ? -0.56 : branch == 1 ? 2.45 : -1.65;
            angle += sin(t * 0.11 + layer * 1.7) * 0.045;
            mat2 rot = mat2(cos(angle), -sin(angle), sin(angle), cos(angle));
            q = rot * q;
            q.x += sin(q.y * 2.5 + t * 0.13 + layer) * 0.018;
            float stem = (1.0 - smoothstep(0.003, 0.018, abs(q.x))) * smoothstep(-0.08, 0.1, q.y) * (1.0 - smoothstep(0.9, 1.05, q.y));
            float branchShadow = stem * 0.55;
            for (int leaf = 0; leaf < 6; leaf++) {
                float index = float(leaf);
                float direction = mod(index, 2.0) * 2.0 - 1.0;
                float variation = hash(vec2(index + 3.0, layer + 7.0));
                float y = 0.13 + index * 0.145 + (variation - 0.5) * 0.035;
                vec2 l = q - vec2(direction * (0.09 + variation * 0.025), y);
                float tilt = direction * (0.48 + variation * 0.4 + 0.08 * sin(t * 0.12 + index));
                mat2 lr = mat2(cos(tilt), -sin(tilt), sin(tilt), cos(tilt));
                l = lr * l;
                float taper = max(0.35, 1.0 - abs(l.y) * 1.5);
                float d = length(l / vec2((0.045 + variation * 0.025) * taper, 0.13 + variation * 0.045));
                float leafShadow = 1.0 - smoothstep(0.62, 1.45 + layer * 0.22, d);
                branchShadow = max(branchShadow, leafShadow);
            }
            shadows += branchShadow * (0.23 + layer * 0.025);
        }
        float light = fbm(canvas * 2.0 + vec2(t * 0.016, 4.0));
        float sun = exp(-length((canvas - vec2(0.45, 0.35)) * vec2(1.0, 1.5)) * 1.8);
        float v = clamp(0.45 + light * 0.15 + sun * 0.12 - shadows, 0.0, 1.0);`,
    fluid: `
            vec2 q = vec2(fbm(p + t * 0.10), fbm(p + vec2(5.2, 1.3) + t * 0.08));
            vec2 r = vec2(fbm(p + 4.0 * q + vec2(1.7, 9.2) + t * 0.15), fbm(p + 4.0 * q + vec2(8.3, 2.8) + t * 0.126));
            float v = fbm(p + 4.0 * r);`,
    aurora: `
            float arc = 0.64 + 0.12 * sin(p.x * 0.7 - t * 0.21) + 0.08 * sin(p.x * 1.9 + t * 0.14);
            float front = uv.y - arc;
            float rear = uv.y - arc - 0.14 - 0.04 * sin(p.x * 1.6 + t * 0.14);
            float folds = fbm(vec2(p.x * 8.0 + t * 0.22, uv.y * 1.5));
            float curtain = smoothstep(-0.02, 0.02, front) * exp(-max(front, 0.0) * (5.0 + 13.0 * folds));
            float rim = exp(-abs(front) * 52.0) * 0.18;
            float backlight = smoothstep(-0.015, 0.04, rear) * exp(-max(rear, 0.0) * 10.0);
            float v = clamp(curtain * (0.34 + 0.48 * folds) + rim + backlight * 0.25, 0.0, 1.0);`,
    gradient: `
            float a = t * 0.25;
            vec2 d = vec2(cos(a), sin(a));
            float v = clamp(dot(uv - 0.5, d) * 0.8 + 0.5 + 0.12 * sin(t * 0.6 + uv.x * 4.0 + uv.y * 2.0), 0.0, 1.0);`,
    stars: `
            float v = 0.06 * noise(p * 0.6 + t * 0.02);
            for (int l = 0; l < 2; l++) {
                float fl = float(l);
                vec2 q = p * (4.0 - fl * 1.8) + vec2(t * 0.02, fl * 31.0);
                vec2 cell = floor(q), f = fract(q);
                float h = hash(cell + fl * 7.0);
                vec2 d = f - vec2(0.2 + 0.6 * hash(cell + 2.3), 0.2 + 0.6 * hash(cell + 5.9));
                float tw = 0.55 + 0.45 * sin(t * (2.0 + 4.0 * h) + h * 50.0);
                float r = (0.025 + 0.02 * fl) * (1.0 + u_audio * 0.4);
                v += step(0.55 - fl * 0.25, h) * exp(-dot(d, d) / (r * r)) * mix(tw, 1.0, 0.3 * fl) * (0.6 + 0.4 * fl);
            }
            v = clamp(v, 0.0, 1.0);`,
    mist: `
            float a = fbm(p * 0.6 + vec2(t * 0.12, t * 0.03));
            float b = fbm(p * 1.3 + vec2(-t * 0.09, t * 0.05) + a * 1.6);
            float v = smoothstep(0.3, 0.85, a * 0.5 + b * 0.5 + u_audio * 0.08) * (0.45 + 0.25 * (1.0 - uv.y));`,
    tunnel: `
            vec2 c = (uv - 0.5) * vec2(u_res.x / u_res.y, 1.0);
            c.y *= 1.9;
            float r = max(length(c), 0.001);
            vec2 dir = c / r;
            float z = log(r) * 1.4 - t * 1.2;
            float n = noise(dir * u_scale * 4.0 + vec2(z, z * 0.6));
            float m = noise(dir * u_scale * 9.0 + vec2(z * 1.7, -z));
            float streak = pow(n, 5.0) * 1.5 + pow(m, 8.0) * 1.0;
            float v = streak * smoothstep(0.05, 0.45, r) + 0.18 * (1.0 - smoothstep(0.0, 0.9, abs(c.y) * 1.2)) * smoothstep(0.0, 0.3, r);
            v = clamp(v, 0.0, 1.0);`,
    beams: `
            float x = p.x * 0.9 + sin(t * 0.3) * 0.2;
            float bars = noise(vec2(x * 2.0 + t * 0.25, t * 0.07));
            float fine = noise(vec2(x * 7.0 - t * 0.4, 3.0));
            float vert = 0.55 + 0.45 * smoothstep(0.0, 0.6, uv.y) * (1.0 - smoothstep(0.35, 1.0, uv.y));
            float v = clamp(smoothstep(0.2, 0.8, bars) * vert + pow(fine, 3.0) * 0.2, 0.0, 1.0);`,
    lines: `
            float x = p.x + 0.32 * p.y;
            float stripe = x * 4.0 + noise(vec2(x * 0.8, 7.0)) * 1.8 + t * 0.31;
            float index = floor(stripe);
            float d = abs(fract(stripe) - 0.5);
            float width = 0.06 + 0.19 * hash(vec2(index, 4.6));
            float core = 1.0 - smoothstep(width * 0.3, width + 0.06, d);
            float travelling = 0.17 + 0.83 * noise(vec2(index * 0.48, p.y * 0.68 - t * 0.36));
            float v = clamp(core * travelling + 0.11 * exp(-d * 4.5), 0.0, 1.0);`,
    columns: `
            float n = max(3.0, floor(u_scale * 2.4));
            float col = floor(uv.x * n);
            float f = fract(uv.x * n);
            float mid = 1.0 - abs((col + 0.5) / n - 0.5) * 1.7;
            float lift = 0.85 + 0.15 * sin(t * 0.8 + col * 1.7);
            float glow = exp(-uv.y * (2.4 - mid)) * (0.35 + 0.65 * mid) * lift;
            float seam = smoothstep(0.0, 0.06, f) * (1.0 - smoothstep(0.94, 1.0, f));
            float shade = 0.82 + 0.18 * sin(f * 3.14159);
            float v = clamp(glow * shade * (0.55 + 0.45 * seam), 0.0, 1.0);`,
    horizon: `
            float h = 1.0 - uv.y;
            float shimmer = fbm(vec2(p.x * 0.4 + t * 0.06, uv.y * 2.5 - t * 0.03));
            float v = clamp(pow(h, 1.6) + (shimmer - 0.5) * 0.12 + 0.03 * sin(t * 0.4), 0.0, 1.0);`,
    room: `
            vec2 c = (uv - 0.5) * vec2(u_res.x / u_res.y, 1.0);
            vec2 bw = vec2(0.42, 0.24);
            float kx = abs(c.x) / bw.x, ky = abs(c.y) / bw.y;
            float k = max(kx, ky);
            float light = fbm(c * 3.0 / max(k, 1.0) + vec2(t * 0.15, -t * 0.1));
            // The back wall, and the side walls, floor and ceiling around it.
            // Their edges (k = 1, and the creases kx = ky) are filtered to the
            // pixel: the nearer one mixes the two sides' colours.
            float line = exp(-abs(k - 1.0) * 60.0) * 0.12;
            float back = clamp(0.8 + 0.1 * (1.0 - length(c / bw) * 0.5) + (light - 0.5) * 0.15 + line, 0.0, 1.0);
            float depth = 1.0 / max(k, 1.0);
            float sides = 0.45 + 0.35 * depth;
            float plane = c.y < 0.0 ? 0.95 - 0.25 * (1.0 - depth) : 0.55 + 0.25 * depth;
            float rest = exp(-abs(kx - ky) * 18.0) * 0.25 + (light - 0.5) * 0.12 * depth + line;
            float wallSide = clamp(sides + rest, 0.0, 1.0);
            float wallPlane = clamp(plane + rest, 0.0, 1.0);
            float around = kx > ky ? wallSide : wallPlane;
            float v = k <= 1.0 ? back : around;
            float boxOwn = kxCover(abs(1.0 - k), kxFw(k));
            float creaseW = kxFw(kx - ky);
            float creaseOwn = k <= 1.0 ? 1.0 : kxCover(abs(kx - ky), creaseW);
            if (boxOwn < creaseOwn) {
                kxOwn = boxOwn;
                kxOther = k <= 1.0 ? around : back;
            } else if (creaseOwn < 1.0) {
                kxOwn = creaseOwn;
                kxOther = kx > ky ? wallPlane : wallSide;
            }`,
    refraction: `
            vec2 q = (uv - vec2(0.89, 0.54)) * vec2(u_res.x / u_res.y, 1.0) * u_scale / 3.0;
            float a = sin(t * 0.17) * 0.18;
            q = mat2(cos(a), -sin(a), sin(a), cos(a)) * q;
            float face = max(dot(q, vec2(-0.74, 0.67)), max(dot(q, vec2(-0.48, -0.87)), dot(q, vec2(0.97, 0.24)))) - 0.28;
            float inside = 1.0 - smoothstep(-0.022, 0.018, face);
            float split = smoothstep(-0.016, 0.016, dot(q, vec2(0.58, 0.81)));
            float band = (q.y + q.x * 0.42 - 0.24 * sin(t * 0.38)) * 6.0;
            float sweep = exp(-band * band);
            float glass = fbm(q * 3.5 + vec2(t * 0.07, 3.0));
            float bevel = exp(-abs(face) * 52.0) * (0.28 + 0.37 * split);
            float spill = exp(-max(face, 0.0) * 12.0) * (0.06 + 0.14 * sweep);
            float v = clamp(inside * (0.09 + 0.21 * split + 0.15 * glass + 0.23 * sweep) + bevel + spill, 0.0, 1.0);`,
    reflections: `
            vec2 q = uv - 0.5;
            q.x *= u_res.x / u_res.y;
            float along = q.x * 0.82 + q.y * 0.57;
            float across = q.y * 0.82 - q.x * 0.57;
            float ripple = (fbm(vec2(along * u_scale, 2.0 + t * 0.08)) - 0.5) * 0.14;
            float band = (along - 0.4 * sin(t * 0.22)) * 1.7;
            float sweep = exp(-band * band);
            float v = 0.02;
            for (int i = 0; i < 5; i++) {
                float index = float(i);
                float shift = (index - 2.0) * 0.12 + 0.04 * sin(along * 2.2 + t * 0.34 + index);
                float ribbon = abs(across - shift + ripple);
                float light = 0.34 + 0.38 * sin(along * 5.0 - t * 0.44 + index * 2.1);
                v += (0.72 * exp(-ribbon * (55.0 + 11.0 * index)) + 0.19 * exp(-ribbon * 14.0)) * max(0.0, light) * sweep;
            }
            v = clamp(v, 0.0, 1.0);`,
    fluted: `
            float n = floor(u_scale * 12.0);
            float k = uv.x * n;
            float id = floor(k);
            float f = fract(k);
            float off = noise(vec2(id * 0.12 + t * 0.2, t * 0.1)) - 0.5;
            float y1 = uv.y - 0.5 + off * 0.25;
            float y2 = uv.y - 0.5 - off * 0.45;
            float band = exp(-y1 * y1 * 9.0) + exp(-y2 * y2 * 40.0) * 0.35;
            float rib = 0.65 + 0.35 * sin(f * 3.14159);
            float v = clamp(band * rib + 0.04 * rib, 0.0, 1.0);`,
    wideglass: `
            float k = p.x * 1.22 + 0.20 * sin(p.x * 0.57) + 0.12 * p.y;
            float kw = kxFw(k);
            float pane = floor(k);
            float f = fract(k);
            float v = wideglassPane(pane, f, uv, t);
            kxOwn = kxCover(min(f, 1.0 - f), kw);
            float across = f < 0.5 ? -1.0 : 1.0;
            if (kxOwn < 1.0) kxOther = wideglassPane(pane + across, f - across, uv, t);`,
    watercolor: `
            vec2 q1 = vec2(fbm(p + vec2(0.0, t * 0.08)), fbm(p + vec2(5.2, 1.3) - t * 0.06));
            float w1 = fbm(p * 0.8 + 2.5 * q1);
            float w2 = fbm(p * 1.3 + 2.0 * q1.yx + vec2(7.0, 2.0));
            float w3 = fbm(p * 0.5 - 1.5 * q1 + vec2(1.0, 9.0) + t * 0.03);
            float l1 = smoothstep(0.34, 0.63, w1);
            float l2 = smoothstep(0.42, 0.68, w2);
            float l3 = smoothstep(0.40, 0.78, w3);
            float wetEdge = exp(-abs(w1 - 0.46) * 28.0) * smoothstep(0.22, 0.75, w2);
            float bleed = 0.52 * l1 + 0.19 * l2 + 0.15 * l3 + wetEdge * 0.17;
            float paper = fbm(p * 19.0 + vec2(4.0, 8.0));
            float v = clamp(0.14 + bleed * (0.78 + 0.16 * paper), 0.0, 1.0);`,
    mosaic: `
            float rows = floor(u_scale * 8.0);
            float ry = uv.y + (noise(vec2(uv.y * 7.0, 3.0)) - 0.5) * 0.09;
            float ya = ry * rows;
            float yw = kxFw(ya);
            float row = floor(ya);
            float fy = fract(ya);
            float x = uv.x * (u_res.x / u_res.y) / 1.78;
            float bw = kxFw(x * 30.0);
            float b = mosaicB(row, x, t);
            float bx = floor(b);
            float fb = fract(b);
            float v = mosaicV(row, bx);
            // The nearer edge, a block's side or the row's, is the one filtered.
            float xOwn = kxCover(min(fb, 1.0 - fb), bw);
            float yOwn = kxCover(min(fy, 1.0 - fy), yw);
            if (xOwn < yOwn) {
                kxOwn = xOwn;
                kxOther = mosaicV(row, bx + (fb < 0.5 ? -1.0 : 1.0));
            } else if (yOwn < 1.0) {
                float nr = row + (fy < 0.5 ? -1.0 : 1.0);
                kxOwn = yOwn;
                kxOther = mosaicV(nr, floor(mosaicB(nr, x, t)));
            }`,
    blocks: `
            vec2 q = mat2(0.91, -0.42, 0.42, 0.91) * (p - vec2(p.x * 0.07, 0.1 * t));
            float row = floor(q.y * 0.94);
            float column = floor(q.x + row * 0.5);
            vec2 tile = abs(fract(vec2(q.x + row * 0.5, q.y * 0.94)) - 0.5);
            float distanceToEdge = max(tile.x, tile.y);
            float separated = 1.0 - smoothstep(0.44, 0.47, distanceToEdge);
            float bevel = smoothstep(0.38, 0.44, distanceToEdge) * separated;
            float offset = hash(vec2(column, row));
            float light = 0.5 + 0.5 * sin(q.x * 1.6 + q.y * 0.75 + t * 0.32 + offset * 2.2);
            float v = clamp(0.08 + separated * (0.17 + 0.48 * offset * light) + bevel * (0.09 + 0.15 * light), 0.0, 1.0);`,
    silk: `
            vec2 w = vec2(fbm(p * 0.4 + vec2(t * 0.06, 0.0)), fbm(p * 0.4 + vec2(2.0, t * 0.05)));
            float ph = p.x * 0.9 + p.y * 1.6 + w.x * 5.0;
            float fold = sin(ph) * 0.5 + 0.5;
            float fold2 = sin(ph * 2.3 + w.y * 4.0 + 1.0) * 0.5 + 0.5;
            float v = (pow(fold, 3.0) * 0.7 + pow(fold2, 6.0) * 0.3) * 0.85 + 0.08;`,
    dunes: `
            float v = 0.92;
            for (int i = 0; i < 6; i++) {
                float fi = float(i);
                float y = 0.86 - fi * 0.15 + sin(p.x * (0.8 + fi * 0.25) + t * (0.2 + fi * 0.07) + fi * 1.7) * 0.07 + (noise(vec2(p.x * 0.6 + fi * 5.0, t * 0.05)) - 0.5) * 0.1;
                float m = 1.0 - smoothstep(y - 0.004, y + 0.004, uv.y);
                float shade = 0.75 - fi * 0.12 + 0.12 * smoothstep(y - 0.12, y, uv.y);
                v = mix(v, shade, m);
            }`,
    lightrain: `
            float v = 0.0;
            for (int i = 0; i < 3; i++) {
                float fi = float(i);
                float cx = uv.x * (10.0 + fi * 9.0) * u_scale / 3.0 * (u_res.x / u_res.y) / 1.78;
                float id = floor(cx);
                float f = fract(cx) - 0.5;
                float r = hash(vec2(id, fi * 7.0 + 1.0));
                float y = fract(uv.y * (0.5 + fi * 0.2) + t * (0.25 + r * 0.5) * (1.0 - fi * 0.2) + r * 10.0);
                // The drop's head is where y wraps: filtered across one pixel
                // (a pixel is (0.5 + 0.2 i) / height of y).
                float yw = (0.5 + fi * 0.2) / u_res.y;
                float drop = pow(1.0 - y, 6.0) * kxCover(y, yw) + 1.0 - kxCover(1.0 - y, yw);
                v += drop * exp(-f * f * (60.0 + fi * 40.0)) * step(0.35, r) * (0.9 - fi * 0.25);
            }
            v = clamp(v + 0.04 * (1.0 - uv.y), 0.0, 1.0);`,
    prism: `
            vec2 c1 = uv - vec2(0.15 + 0.1 * sin(t * 0.2), 0.85);
            float a1 = exp(-length(c1 * vec2(0.8, 1.6)) * 2.2);
            vec2 c2 = uv - vec2(0.9, 0.2 + 0.1 * cos(t * 0.17));
            float a2 = exp(-length(c2 * vec2(1.5, 0.9)) * 2.6);
            float sweep = pow(sin((uv.x * 1.2 + uv.y * 0.7) * 3.0 + t * 0.3 + fbm(p * 0.4 + t * 0.05) * 3.0) * 0.5 + 0.5, 3.0);
            float v = clamp(a1 * 0.8 + a2 * 0.6 + sweep * 0.25 * (a1 + a2 + 0.2), 0.0, 1.0);`,
    ink: `
            vec2 q2 = vec2(p.x, p.y - t * 0.35);
            vec2 w = vec2(fbm(q2 * 0.9 + vec2(0.0, t * 0.05)), fbm(q2 * 0.9 + vec2(5.0, 2.0)));
            float plume = fbm(vec2(p.x * 1.2 + (w.x - 0.5) * 2.2, q2.y * 0.6 + w.y));
            float cxn = uv.x - 0.5 - (w.x - 0.5) * 0.25;
            float col = exp(-cxn * cxn * 6.0);
            float fade = 1.0 - smoothstep(0.15, 1.05, uv.y);
            float v = clamp(smoothstep(0.35, 0.75, plume) * (0.35 + 0.65 * col) * fade + 0.03, 0.0, 1.0);`,
    stainedglass: `
            vec2 g = p * 1.3;
            vec2 ic = floor(g);
            vec2 fc = fract(g);
            float d1 = 9.0;
            float d2 = 9.0;
            float idv = 0.0;
            for (int j = -1; j <= 1; j++) {
                for (int i = -1; i <= 1; i++) {
                    vec2 o = vec2(float(i), float(j));
                    vec2 h2 = vec2(hash(ic + o), hash(ic + o + 17.0));
                    vec2 pt = o + 0.5 + 0.34 * sin(6.283 * h2) - fc;
                    float d = dot(pt, pt);
                    if (d < d1) { d2 = d1; d1 = d; idv = h2.x; } else if (d < d2) { d2 = d; }
                }
            }
            float lead = smoothstep(0.02, 0.09, sqrt(d2) - sqrt(d1));
            float band = (uv.x - uv.y * 0.34 - 0.32 - 0.45 * sin(t * 0.28)) * 2.7;
            float light = exp(-band * band);
            float glass = 0.30 + 0.43 * sin(idv * 30.0) * 0.5 + light * 0.29;
            float v = lead * clamp(glass, 0.0, 1.0) * (0.78 + 0.22 * noise(g * 8.0));`,
    lightgrid: `
            vec2 c = (uv - vec2(0.5, 0.52)) * vec2(u_res.x / u_res.y, 1.0);
            float glow = exp(-abs(c.y) * 9.0) * 0.8;
            float v = glow + 0.1 * fbm(vec2(c.x * 2.0, c.y * 6.0 - t * 0.05)) * (1.0 - c.y);
            if (c.y < 0.0) {
                float z = 0.35 / max(-c.y, 0.004);
                float kk = u_scale * 0.6;
                float depthPixel = z * z * kk / (0.35 * u_res.y);
                float xPixel = max(z * kk / u_res.y, abs(c.x) * depthPixel);
                float xDist = abs(fract(c.x * z * kk + 0.5) - 0.5);
                float zDist = abs(fract(z * kk + t * 1.2 + 0.5) - 0.5);
                float lx = (1.0 - smoothstep(0.018, 0.018 + xPixel, xDist)) * (1.0 - smoothstep(0.15, 0.5, xPixel));
                float lz = (1.0 - smoothstep(0.018, 0.018 + depthPixel, zDist)) * (1.0 - smoothstep(0.15, 0.5, depthPixel));
                v = max(lx, lz) * exp(-z * 0.12) * 0.85 + glow;
            }
            v = clamp(v, 0.0, 1.0);`,
};

export const VERTEX_SOURCE = "attribute vec2 a_pos; void main() { gl_Position = vec4(a_pos, 0.0, 1.0); }";
// `derivatives`: the context has OES_standard_derivatives (nearly every
// WebGL 1 one does); without it the edges stay hard, as they always were.
const DERIVATIVES = "#extension GL_OES_standard_derivatives : enable\n#define KX_DERIVATIVES 1\n";
export const fragmentSource = (id, { derivatives = false } = {}) => {
    const body = BODIES[id] ? id : GENERATOR_IDS[0];
    return (derivatives ? DERIVATIVES : "") + HEAD + (HELPERS[body] || "") + MAIN + BODIES[body] + CODA;
};

// Blur highlights across the image.
export const GLOW_SOURCE = `
precision highp float;
uniform sampler2D u_scene;
uniform vec2 u_res;
uniform float u_glow;
vec3 highlight(vec2 uv) {
    vec3 color = texture2D(u_scene, uv).rgb;
    float amount = smoothstep(0.28, 0.86, max(color.r, max(color.g, color.b)));
    return color * amount;
}
void main() {
    vec2 uv = gl_FragCoord.xy / u_res;
    vec2 stepSize = vec2(u_res.y / u_res.x, 1.0) * 0.024;
    vec3 halo = highlight(uv) * 0.12;
    for (int i = 0; i < 8; i++) {
        float angle = float(i) * 0.785398;
        vec2 offset = vec2(cos(angle), sin(angle)) * stepSize;
        halo += highlight(uv + offset * 0.5) * 0.07;
        halo += highlight(uv + offset) * 0.04;
    }
    vec3 scene = texture2D(u_scene, uv).rgb;
    vec3 color = 1.0 - (1.0 - scene) * (1.0 - halo * u_glow * 0.75);
    gl_FragColor = vec4(clamp(color, 0.0, 1.0), 1.0);
}
`;
