// Marcar os tempos › marks carried from one recording to another (owner
// 2026-12-16, mockup "Marcas sem IA", A1 B · B1 B · C1 A): the marks made
// against a reference (the sung original, say) moved onto the playback by
// its harmony, with no AI — two chromagrams (how much of each of the 12
// notes sounds, every HOP seconds), compared frame by frame, and the
// cheapest path through that comparison (dynamic time warping). An intro of
// another length, a chorus cut or a slightly different tempo are steps of
// that path; every mark follows it. Each mark also says how sure it is
// (`low`): where the two recordings hardly match near it, or the path runs
// far from one-to-one (a part only one of them has), it is "confira".
//
// Pure and synchronous: the console runs it in a Web Worker
// (audioAlign.worker.js) on the mono samples the page decoded. Console
// only, never on the outputs' path.

export const ALIGN_RATE = 11025; // Hz: the samples are decoded at this rate
export const HOP = 0.1; // s between frames
export const MAX_FRAMES = 4000; // past this the hop grows (a song over ~6:40)
const SIZE = 2048; // samples per frame (0,19 s at ALIGN_RATE)
const F_MIN = 55; // Hz: below this the bins hold no note we trust
const F_MAX = 5000;
const SMOOTH = [0.25, 0.5, 1, 0.5, 0.25]; // frames, over time (CENS, lighter)
const STEP_PENALTY = 0.05; // a non-diagonal step costs this much more

// How sure a carried mark is (calibrated on the synthetic tests and kept
// loose: only "confira" or not, never a score on screen).
export const COST_LOW = 0.3; // mean distance near the mark above this: low
export const SLOPE_MIN = 0.6; // the path's tempo near the mark, playback/ref
export const SLOPE_MAX = 1.7;
export const CONF_WIN = 1.5; // s after the mark, for the distance
export const SLOPE_WIN = 3; // s after the mark, for the tempo
export const MISMATCH_SHARE = 0.6; // this share of low marks: they do not match
export const MISMATCH_COST = 0.35; // or the whole path costs this much
const MIN_GAP = 0.1; // s: carried marks stay in order, at least this apart

// The channels averaged to one.
export function mono(channels) {
    const list = (channels || []).filter((c) => c?.length);
    if (!list.length) return new Float32Array(0);
    if (list.length === 1) return Float32Array.from(list[0]);
    const len = Math.min(...list.map((c) => c.length));
    const out = new Float32Array(len);
    for (const c of list) for (let i = 0; i < len; i++) out[i] += c[i];
    for (let i = 0; i < len; i++) out[i] /= list.length;
    return out;
}

// In-place radix-2 FFT (re, im of a power-of-two length).
function fft(re, im) {
    const n = re.length;
    for (let i = 1, j = 0; i < n; i++) {
        let bit = n >> 1;
        for (; j & bit; bit >>= 1) j ^= bit;
        j ^= bit;
        if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
    }
    for (let len = 2; len <= n; len <<= 1) {
        const ang = (-2 * Math.PI) / len;
        const wr = Math.cos(ang), wi = Math.sin(ang);
        for (let i = 0; i < n; i += len) {
            let cr = 1, ci = 0;
            for (let k = 0; k < len / 2; k++) {
                const a = i + k, b = a + len / 2;
                const xr = re[b] * cr - im[b] * ci;
                const xi = re[b] * ci + im[b] * cr;
                re[b] = re[a] - xr; im[b] = im[a] - xi;
                re[a] += xr; im[a] += xi;
                const nr = cr * wr - ci * wi;
                ci = cr * wi + ci * wr;
                cr = nr;
            }
        }
    }
}

// The hop for two files: HOP, or more when the longer one would pass MAX_FRAMES.
export function hopFor(durA, durB) {
    const longest = Math.max(durA || 0, durB || 0);
    return Math.max(HOP, longest / MAX_FRAMES);
}

// The chromagram of mono samples: n frames of 12 values (C … B), each frame
// a unit vector (CENS-like: the share of each note, quantised, smoothed over
// time, normalised; a silent frame is the same small amount of every note).
// -> { data: Float32Array(n * 12), n, hop }
export function chromagram(samples, rate = ALIGN_RATE, { hop = HOP, onProgress } = {}) {
    const len = samples?.length || 0;
    const step = hop * rate;
    const n = len >= SIZE ? Math.floor((len - SIZE) / step) + 1 : len > 0 ? 1 : 0;
    const raw = new Float32Array(n * 12);
    const energy = new Float32Array(n);
    // Each bin's note, once.
    const half = SIZE / 2;
    const cls = new Int8Array(half).fill(-1);
    for (let k = 1; k < half; k++) {
        const f = (k * rate) / SIZE;
        if (f < F_MIN || f > Math.min(F_MAX, rate / 2)) continue;
        const pitch = Math.round(69 + 12 * Math.log2(f / 440));
        cls[k] = ((pitch % 12) + 12) % 12;
    }
    const win = new Float32Array(SIZE);
    for (let i = 0; i < SIZE; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (SIZE - 1));
    const re = new Float32Array(SIZE), im = new Float32Array(SIZE);
    let top = 0;
    for (let f = 0; f < n; f++) {
        const start = Math.round(f * step);
        for (let i = 0; i < SIZE; i++) { const s = start + i; re[i] = s < len ? samples[s] * win[i] : 0; im[i] = 0; }
        fft(re, im);
        let e = 0;
        for (let k = 1; k < half; k++) {
            const c = cls[k];
            if (c < 0) continue;
            const p = re[k] * re[k] + im[k] * im[k];
            raw[f * 12 + c] += p;
            e += p;
        }
        energy[f] = e;
        if (e > top) top = e;
        if (onProgress && f % 200 === 0) onProgress(f / n);
    }
    // Share of each note, quantised (0–4); silence = every note a little.
    const quiet = top * 1e-4;
    const q = new Float32Array(n * 12);
    for (let f = 0; f < n; f++) {
        const e = energy[f];
        for (let c = 0; c < 12; c++) {
            const v = e > quiet && e > 0 ? raw[f * 12 + c] / e : -1;
            q[f * 12 + c] = v < 0 ? 1 : v > 0.4 ? 4 : v > 0.2 ? 3 : v > 0.1 ? 2 : v > 0.05 ? 1 : 0;
        }
    }
    // Smoothed over time, then unit length.
    const data = new Float32Array(n * 12);
    const r = (SMOOTH.length - 1) / 2;
    for (let f = 0; f < n; f++) {
        let norm = 0;
        for (let c = 0; c < 12; c++) {
            let s = 0;
            for (let k = -r; k <= r; k++) { const g = f + k; if (g >= 0 && g < n) s += SMOOTH[k + r] * q[g * 12 + c]; }
            data[f * 12 + c] = s;
            norm += s * s;
        }
        norm = Math.sqrt(norm);
        for (let c = 0; c < 12; c++) data[f * 12 + c] = norm > 0 ? data[f * 12 + c] / norm : 1 / Math.sqrt(12);
    }
    return { data, n, hop };
}

// The cheapest path from the start of both to the end of both, through the
// distances (1 − the cosine of the two frames): diagonal, or one of them
// holding while the other goes on (a longer intro, a cut part, another
// tempo). -> { i: Int32Array, j: Int32Array, cost: Float32Array } in order.
export function warp(A, B, { onProgress } = {}) {
    const nA = A.n, nB = B.n;
    if (!nA || !nB) return { i: new Int32Array(0), j: new Int32Array(0), cost: new Float32Array(0) };
    const a = A.data, b = B.data;
    const dist = (i, j) => {
        let s = 0;
        const x = i * 12, y = j * 12;
        for (let c = 0; c < 12; c++) s += a[x + c] * b[y + c];
        return 1 - s;
    };
    const dir = new Uint8Array(nA * nB); // 0 diagonal, 1 from (i-1, j), 2 from (i, j-1)
    let prev = new Float64Array(nB), cur = new Float64Array(nB);
    for (let i = 0; i < nA; i++) {
        for (let j = 0; j < nB; j++) {
            const c = dist(i, j);
            if (i === 0 && j === 0) { cur[0] = c; continue; }
            let best = Infinity, d = 0;
            if (i > 0 && j > 0) { best = prev[j - 1] + 2 * c; d = 0; }
            if (i > 0) { const v = prev[j] + c + STEP_PENALTY; if (v < best) { best = v; d = 1; } }
            if (j > 0) { const v = cur[j - 1] + c + STEP_PENALTY; if (v < best) { best = v; d = 2; } }
            cur[j] = best;
            dir[i * nB + j] = d;
        }
        const t = prev; prev = cur; cur = t;
        if (onProgress && i % 100 === 0) onProgress(i / nA);
    }
    const pi = [], pj = [], pc = [];
    let i = nA - 1, j = nB - 1;
    for (;;) {
        pi.push(i); pj.push(j); pc.push(dist(i, j));
        if (i === 0 && j === 0) break;
        const d = i === 0 ? 2 : j === 0 ? 1 : dir[i * nB + j];
        if (d === 0) { i--; j--; } else if (d === 1) i--; else j--;
    }
    return { i: Int32Array.from(pi.reverse()), j: Int32Array.from(pj.reverse()), cost: Float32Array.from(pc.reverse()) };
}

// For each reference frame, the first playback frame the path pairs it with
// (where something that starts there starts in the playback), and the
// distance along the path per reference frame (their mean).
export function framesOf(path, nA) {
    const first = new Float64Array(nA).fill(-1);
    const sum = new Float64Array(nA), count = new Float64Array(nA);
    for (let k = 0; k < path.i.length; k++) {
        const i = path.i[k];
        if (first[i] < 0) first[i] = path.j[k];
        sum[i] += path.cost[k];
        count[i]++;
    }
    for (let i = 0; i < nA; i++) if (first[i] < 0) first[i] = i > 0 ? first[i - 1] : 0;
    const cost = new Float64Array(nA);
    for (let i = 0; i < nA; i++) cost[i] = count[i] ? sum[i] / count[i] : 1;
    return { first, cost };
}

// A reference time (s) -> the playback time (s), between frames linearly.
export function mapTime(first, t, hop) {
    const n = first.length;
    if (!n) return t;
    const x = Math.max(0, Math.min(n - 1, t / hop));
    const i0 = Math.floor(x), i1 = Math.min(n - 1, i0 + 1);
    return (first[i0] + (first[i1] - first[i0]) * (x - i0)) * hop;
}

// How sure the carried mark at reference time t is: the mean distance and
// the path's tempo (playback seconds per reference second) over what comes
// AFTER it — a mark starts a slide, so the slide's own music is what must
// match; what came before (a longer intro, a part cut) does not make it
// doubtful.
export function confidenceAt(frames, t, hop) {
    const { first, cost } = frames;
    const n = first.length;
    const at = Math.max(0, Math.min(n - 1, Math.round(t / hop)));
    const w = Math.max(1, Math.round(CONF_WIN / hop));
    let s = 0, k = 0;
    for (let i = at; i <= Math.min(n - 1, at + w); i++) { s += cost[i]; k++; }
    const near = k ? s / k : 1;
    const sw = Math.max(1, Math.round(SLOPE_WIN / hop));
    const lo = at, hi = Math.min(n - 1, at + sw);
    const slope = hi > lo ? (first[hi] - first[lo]) / (hi - lo) : 1;
    return { near, slope, low: near > COST_LOW || slope < SLOPE_MIN || slope > SLOPE_MAX };
}

// The marks (s, or null for a slide with none, as Marcar os tempos keeps
// them) carried along the path. -> { marks, low, cost, mismatch }: `low`
// one boolean per mark (false where there is no mark), `cost` the mean
// distance along the whole path, `mismatch` when the two do not match.
export function carryMarks(marks, path, nA, hop, { playDuration = null } = {}) {
    const frames = framesOf(path, nA);
    const list = marks || [];
    const out = list.map(() => null), low = list.map(() => false);
    const at = []; // the indexes with a mark, in order
    list.forEach((m, k) => {
        if (!Number.isFinite(m)) return;
        let v = mapTime(frames.first, m, hop);
        if (Number.isFinite(playDuration) && playDuration > 0) v = Math.min(v, playDuration);
        out[k] = v;
        low[k] = confidenceAt(frames, m, hop).low;
        at.push(k);
    });
    // In order and apart. Marks the path put together are a part the
    // playback does not have: they all land where the playback goes on, which
    // is where the NEXT mark belongs — so they move back, before it (never
    // the one after them forward), and they are "confira".
    for (let x = at.length - 2; x >= 0; x--) {
        const k = at[x], next = out[at[x + 1]];
        if (out[k] > next - MIN_GAP) { out[k] = next - MIN_GAP; low[k] = true; }
    }
    for (let x = 0; x < at.length; x++) {
        const k = at[x], prev = x > 0 ? out[at[x - 1]] : -Infinity;
        if (out[k] < 0 || out[k] < prev + MIN_GAP) { out[k] = Math.max(0, prev + MIN_GAP); low[k] = true; }
    }
    for (const k of at) out[k] = Math.round(out[k] * 100) / 100;
    const count = at.length;
    let lows = 0;
    for (const k of at) if (low[k]) lows++;
    let total = 0;
    for (let k = 0; k < path.cost.length; k++) total += path.cost[k];
    const cost = path.cost.length ? total / path.cost.length : 1;
    const mismatch = cost > MISMATCH_COST || (count > 0 && lows / count >= MISMATCH_SHARE);
    return { marks: out, low, cost, mismatch };
}

// Everything at once: the reference and the playback (mono, ALIGN_RATE),
// the marks in the reference's time. onProgress(0–1, step) where step is
// "ref" | "play" | "path".
export function alignMarks({ ref, play, marks, rate = ALIGN_RATE, onProgress }) {
    const hop = hopFor(ref.length / rate, play.length / rate);
    const tell = (from, span, step) => (x) => onProgress?.(from + span * x, step);
    const A = chromagram(ref, rate, { hop, onProgress: tell(0, 0.2, "ref") });
    const B = chromagram(play, rate, { hop, onProgress: tell(0.2, 0.2, "play") });
    const path = warp(A, B, { onProgress: tell(0.4, 0.58, "path") });
    const res = carryMarks(marks, path, A.n, hop, { playDuration: play.length / rate });
    onProgress?.(1, "done");
    return { ...res, hop };
}
