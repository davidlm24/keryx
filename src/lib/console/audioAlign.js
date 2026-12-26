// Marcas de outra gravação (owner 2026-12-16, plan "Marcas da letra: do
// original para o playback", phase 1; mockup "Marcas sem IA", A1 = B,
// B1 = B, C1 = A): the marks made against one recording (the reference: the
// sung version, a live take) carried over to another one of the same song
// (the playback), by the harmony — no AI, no voice. Both files are heard as
// a chromagram (the 12 notes over time, which a missing voice or another
// timbre barely changes), the two chromagrams are aligned with dynamic time
// warping whose ends are free (an intro longer in one of them) and that may
// skip (a chorus cut from one of them), and every mark follows the path to
// the other file, with a confidence of its own.
// Pure and synchronous: audioAlign.worker.js runs it off the page, the
// console only (never an output's path: scripts/bundle-budget.cjs).
// Times are the FILES' times (seconds from the start of each file); the
// Início and the Fim of a file never move the map.

export const ALIGN_SR = 22050; // the files are decoded to mono at this rate
export const HOP_S = 0.1; // one frame every 0.1 s
export const WIN = 4096; // FFT window (0.19 s at 22 050 Hz)
// Most cells the DTW may hold (ref frames × playback frames); past it the
// frames are pooled (0.2 s, 0.3 s…). Two 6-minute files at 0.1 s are 13 M.
export const MAX_CELLS = 24e6;

// The cost of a cell is d - BIAS (d = 1 - cosine of the two frames, 0 the
// same notes, ~1 unrelated): a cell whose frames match lowers the path's
// cost, so the free ends stop where the two files stop resembling each
// other. A straight step (one file holds while the other moves: another
// tempo, a part only one of them has) pays SKIP on top.
export const BIAS = 0.5;
export const SKIP = 0.3;
// A straight run at least this long is a part only one file has (a gap).
export const GAP_FRAMES = 6;
// Around a mark, this many frames of the path give its place (a straight
// line fitted to them: 3 s each side measured best on the synthetic songs),
// and this many its cost (the confidence is local).
export const NEAR_FRAMES = 30;
export const COST_FRAMES = 10;
// A mark is "confira" when the path near it costs more than this (the two
// files resemble each other little there), when it falls in a part only the
// reference has, or when the path near it runs faster than 2× or slower
// than 0.5×.
export const LOW_D = 0.45;
// The two files do not match (C1 = A: every mark orange, the warning) when
// half the marks or more are "confira", when the path is mostly unlike, or
// when it covers less than this share of the shorter file.
export const LOW_SHARE = 0.5;
export const MISMATCH_D = 0.5;
export const MIN_COVER = 0.4;
// Under this share the path is noise: the marks are not moved at all.
export const HOLD_COVER = 0.1;

const isMark = (v) => Number.isFinite(v);

// Several channels (Float32Arrays) to one, averaged.
export function mixDown(channels) {
    const list = (channels || []).filter(Boolean);
    if (list.length <= 1) return list[0] || new Float32Array(0);
    const len = Math.min(...list.map((c) => c.length));
    const out = new Float32Array(len);
    for (const ch of list) for (let i = 0; i < len; i++) out[i] += ch[i];
    for (let i = 0; i < len; i++) out[i] /= list.length;
    return out;
}

// In place radix-2 FFT of (re, im), size a power of two.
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
        const wr = Math.cos(ang);
        const wi = Math.sin(ang);
        const half = len >> 1;
        for (let i = 0; i < n; i += len) {
            let cr = 1;
            let ci = 0;
            for (let k = 0; k < half; k++) {
                const a = i + k;
                const b = a + half;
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

// Which pitch class (0 = C … 11 = B) each FFT bin feeds, -1 outside
// 60 Hz–2.1 kHz (the low rumble and the cymbals say nothing of the harmony).
function binClasses(sr, win) {
    const out = new Int8Array(win / 2).fill(-1);
    for (let k = 1; k < win / 2; k++) {
        const f = (k * sr) / win;
        if (f < 60 || f > 2100) continue;
        const midi = 69 + 12 * Math.log2(f / 440);
        out[k] = ((Math.round(midi) % 12) + 12) % 12;
    }
    return out;
}

// The chromagram of a mono signal: `n` frames of 12 values (the energy of
// each note, log-compressed), one every `hop` seconds. -> { data, n, hop }
export function chroma(samples, sr = ALIGN_SR, { hop = HOP_S, win = WIN, onProgress = null } = {}) {
    const step = Math.max(1, Math.round(hop * sr));
    const len = samples?.length || 0;
    const n = len > 0 ? Math.floor(len / step) + 1 : 0;
    const data = new Float32Array(n * 12);
    const classes = binClasses(sr, win);
    const hann = new Float32Array(win);
    for (let i = 0; i < win; i++) hann[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (win - 1));
    const re = new Float32Array(win);
    const im = new Float32Array(win);
    for (let f = 0; f < n; f++) {
        const a = f * step;
        for (let i = 0; i < win; i++) { const s = a + i < len ? samples[a + i] : 0; re[i] = s * hann[i]; im[i] = 0; }
        fft(re, im);
        const o = f * 12;
        for (let k = 1; k < win / 2; k++) {
            const c = classes[k];
            if (c < 0) continue;
            data[o + c] += Math.sqrt(re[k] * re[k] + im[k] * im[k]);
        }
        for (let c = 0; c < 12; c++) data[o + c] = Math.log1p(data[o + c]);
        if (onProgress && (f & 63) === 0) onProgress(f / n);
    }
    return { data, n, hop: step / sr };
}

// The frames the DTW compares: a light smoothing over `smooth` frames (the
// beat's attacks and a sung note's vibrato fade, the chords stay), then each
// frame centred (its mean taken out) and made unit length. A frame with no
// energy (silence) stays all zero: it resembles nothing and nothing it.
export function features({ data, n }, { smooth = 5, pool = 1 } = {}) {
    const m = Math.max(0, Math.floor(n / pool));
    const pooled = new Float32Array(m * 12);
    for (let f = 0; f < m; f++) for (let p = 0; p < pool; p++) for (let c = 0; c < 12; c++) pooled[f * 12 + c] += data[(f * pool + p) * 12 + c] / pool;
    const out = new Float32Array(m * 12);
    const h = Math.floor(smooth / 2);
    let peak = 0;
    for (let f = 0; f < m; f++) {
        let sum = 0;
        for (let c = 0; c < 12; c++) {
            let v = 0;
            let w = 0;
            for (let d = -h; d <= h; d++) {
                const g = f + d;
                if (g < 0 || g >= m) continue;
                const k = 1 - Math.abs(d) / (h + 1);
                v += pooled[g * 12 + c] * k;
                w += k;
            }
            out[f * 12 + c] = v / w;
            sum += v / w;
        }
        if (sum > peak) peak = sum;
    }
    // Quieter than 2 % of the loudest frame: silence.
    const floor = peak * 0.02;
    for (let f = 0; f < m; f++) {
        const o = f * 12;
        let sum = 0;
        for (let c = 0; c < 12; c++) sum += out[o + c];
        if (sum <= floor) { out.fill(0, o, o + 12); continue; }
        const mean = sum / 12;
        let norm = 0;
        for (let c = 0; c < 12; c++) { out[o + c] -= mean; norm += out[o + c] * out[o + c]; }
        norm = Math.sqrt(norm);
        if (norm < 1e-9) { out.fill(0, o, o + 12); continue; }
        for (let c = 0; c < 12; c++) out[o + c] /= norm;
    }
    return { data: out, n: m };
}

// d of two frames: 1 - their cosine (0 the same notes, 1 unrelated or
// silence, up to 2 opposite).
function dist(X, i, Y, j) {
    const a = i * 12;
    const b = j * 12;
    let dot = 0;
    for (let c = 0; c < 12; c++) dot += X[a + c] * Y[b + c];
    return 1 - dot;
}

// The DTW path of the reference's frames X (nx) against the playback's Y
// (ny): steps diagonal (weight 2), up and left (weight 1, plus SKIP); it may
// start anywhere on the first row or column and end anywhere on the last.
// -> { path: Int32Array of [i, j] pairs in order, d: Float32Array per point }
export function alignPath(X, nx, Y, ny, { onProgress = null } = {}) {
    if (!nx || !ny) return { path: new Int32Array(0), d: new Float32Array(0) };
    const back = new Uint8Array(nx * ny); // 1 diag, 2 up (i-1), 3 left (j-1), 0 start
    let prev = new Float64Array(ny);
    let cur = new Float64Array(ny);
    let best = Infinity;
    let end = [0, 0];
    for (let i = 0; i < nx; i++) {
        for (let j = 0; j < ny; j++) {
            const c = dist(X, i, Y, j) - BIAS;
            let v = Infinity;
            let from = 0;
            if (i === 0 || j === 0) v = 2 * c; // a free start on the first row or column
            if (i > 0 && j > 0) { const x = prev[j - 1] + 2 * c; if (x < v) { v = x; from = 1; } }
            if (i > 0) { const x = prev[j] + c + SKIP; if (x < v) { v = x; from = 2; } }
            if (j > 0) { const x = cur[j - 1] + c + SKIP; if (x < v) { v = x; from = 3; } }
            cur[j] = v;
            back[i * ny + j] = from;
        }
        // A free end on the last row or column.
        if (cur[ny - 1] < best) { best = cur[ny - 1]; end = [i, ny - 1]; }
        if (i === nx - 1) for (let j = 0; j < ny; j++) if (cur[j] < best) { best = cur[j]; end = [i, j]; }
        const t = prev; prev = cur; cur = t;
        if (onProgress && (i & 31) === 0) onProgress(i / nx);
    }
    const pts = [];
    let [i, j] = end;
    for (;;) {
        pts.push(i, j);
        const from = back[i * ny + j];
        if (from === 1) { i--; j--; } else if (from === 2) i--; else if (from === 3) j--; else break;
    }
    const path = new Int32Array(pts.length);
    for (let k = 0; k < pts.length; k += 2) { path[k] = pts[pts.length - 2 - k]; path[k + 1] = pts[pts.length - 1 - k]; }
    const d = new Float32Array(path.length / 2);
    for (let k = 0; k < d.length; k++) d[k] = dist(X, path[2 * k], Y, path[2 * k + 1]);
    return { path, d };
}

// The path cut into segments where it runs straight for GAP_FRAMES or more
// (a part only one file has). -> [{ a, b }] (indexes of path points, b
// inclusive), and for each run its kind: "ref" (only the reference has it:
// i moves, j holds) or "play".
export function segmentsOf(path, gap = GAP_FRAMES) {
    const count = path.length / 2;
    const segs = [];
    const gaps = [];
    if (!count) return { segs, gaps };
    let start = 0;
    let k = 1;
    while (k < count) {
        const di = path[2 * k] - path[2 * k - 2];
        const dj = path[2 * k + 1] - path[2 * k - 1];
        if (di && dj) { k++; continue; }
        // A straight run from k-1: how far it goes the same way.
        let e = k;
        while (e + 1 < count && (path[2 * e + 2] - path[2 * e]) === (di ? 1 : 0) && (path[2 * e + 3] - path[2 * e + 1]) === (dj ? 1 : 0)) e++;
        if (e - k + 1 >= gap) {
            if (k - 1 >= start) segs.push({ a: start, b: k - 1 });
            gaps.push({ a: k - 1, b: e, kind: di ? "ref" : "play" });
            start = e;
        }
        k = e + 1;
    }
    segs.push({ a: start, b: count - 1 });
    return { segs, gaps };
}

// The playback's frame (fractional) for the reference's frame `fi`, read
// from the path near it: a straight line fitted to the points of its
// segment within NEAR_FRAMES. -> { at, slope, d, where } where is
// "path" | "gap" (a part the playback does not have) | "before" | "after"
// (outside the part the two share).
export function mapFrame(fi, path, d, segs, gaps) {
    const count = path.length / 2;
    if (!count) return { at: fi, slope: 1, d: 1, where: "before" };
    const i0 = path[0];
    const iN = path[2 * (count - 1)];
    const near = (a, b) => {
        let sd = 0;
        let nd = 0;
        for (let k = a; k <= b; k++) if (Math.abs(path[2 * k] - fi) <= COST_FRAMES) { sd += d[k]; nd++; }
        return nd ? sd / nd : 1;
    };
    if (fi < i0) return { at: path[1] - (i0 - fi), slope: 1, d: 1, where: "before" };
    if (fi > iN) return { at: path[2 * count - 1] + (fi - iN), slope: 1, d: 1, where: "after" };
    // Inside a part only the reference has: the playback's frame where it was cut.
    for (const g of gaps) {
        if (g.kind !== "ref") continue;
        const ia = path[2 * g.a];
        const ib = path[2 * g.b];
        if (fi > ia + 1 && fi < ib - 1) return { at: path[2 * g.a + 1], slope: 0, d: near(g.a, g.b), where: "gap" };
    }
    // The segment holding fi; at a seam, the later one (after a part the
    // playback added, a mark goes where the shared music comes back).
    let seg = null;
    for (const s of segs) if (fi >= path[2 * s.a] - 0.5 && fi <= path[2 * s.b] + 0.5) seg = s;
    if (!seg) seg = segs[segs.length - 1];
    let n = 0;
    let si = 0;
    let sj = 0;
    let sii = 0;
    let sij = 0;
    for (let k = seg.a; k <= seg.b; k++) {
        const x = path[2 * k] - fi;
        if (Math.abs(x) > NEAR_FRAMES) continue;
        const y = path[2 * k + 1];
        n++; si += x; sj += y; sii += x * x; sij += x * y;
    }
    if (n < 2) {
        // Too few points: the nearest one.
        let kb = seg.a;
        for (let k = seg.a; k <= seg.b; k++) if (Math.abs(path[2 * k] - fi) < Math.abs(path[2 * kb] - fi)) kb = k;
        return { at: path[2 * kb + 1] + (fi - path[2 * kb]), slope: 1, d: near(seg.a, seg.b), where: "path" };
    }
    const den = n * sii - si * si;
    const slope = den > 1e-9 ? (n * sij - si * sj) / den : 1;
    const at = (sj - slope * si) / n;
    return { at, slope, d: near(seg.a, seg.b), where: "path" };
}

// Every mark of the reference (seconds, null where none) carried to the
// playback. -> { starts, low: [bool], conf: [0–1 | null], match, held, cover }
// `low` = "confira" (orange); `match` false = the two files do not match
// (C1 = A: the page shows every mark orange with the warning); `held` = the
// marks were left where they were, not carried (DEZ-123: the page says which).
// `inner`: times inside the slides (their lines, their repetitions), carried by
// the same map -> `inner`, one per entry, and `innerLow`, the ones to check; they never count for the result nor
// move a mark (owner 2026-12-26).
export function mapMarks(starts, { path, d, hop, nx, ny }, inner = null) {
    const { segs, gaps } = segmentsOf(path);
    const count = path.length / 2;
    let sum = 0;
    for (let k = 0; k < count; k++) sum += d[k];
    const meanD = count ? sum / count : 1;
    // How much of the shorter file the shared path covers.
    let matchedFrames = 0;
    for (const s of segs) matchedFrames += Math.min(path[2 * s.b] - path[2 * s.a], path[2 * s.b + 1] - path[2 * s.a + 1]);
    const cover = Math.min(nx, ny) > 0 ? matchedFrames / Math.min(nx, ny) : 0;
    // Almost nothing shared: no map worth following, the marks stay where
    // they were (all to check) rather than flying past the file's end.
    const none = count === 0 || cover < HOLD_COVER;
    const playEnd = Math.max(0, (ny - 1) * hop);
    const out = [];
    const low = [];
    const conf = [];
    const inFile = (raw) => Math.min(playEnd, Math.max(0, Math.round(raw * 100) / 100));
    const carry = (v) => {
        if (!isMark(v)) return { t: null, bad: false, sure: null };
        if (none) return { t: v, bad: true, sure: 0 };
        const m = mapFrame(v / hop, path, d, segs, gaps);
        const raw = m.at * hop;
        const bad = m.where !== "path" || m.d > LOW_D || m.slope < 0.5 || m.slope > 2 || raw < 0 || raw > playEnd;
        return { t: inFile(raw), bad, sure: Math.max(0, Math.min(1, Math.round((1 - m.d / (2 * LOW_D)) * 100) / 100)) };
    };
    for (const v of starts || []) {
        const { t, bad, sure } = carry(v);
        out.push(t);
        low.push(bad);
        conf.push(sure);
    }
    const within = (inner || []).map(carry);
    // Marks must keep their order: one that would land before the one
    // before it (two marks near a cut) sits a tenth after it, and is checked.
    let last = -Infinity;
    for (let k = 0; k < out.length; k++) {
        if (!isMark(out[k])) continue;
        if (out[k] <= last) { out[k] = Math.round((last + 0.1) * 100) / 100; low[k] = true; }
        last = out[k];
    }
    const marked = out.filter(isMark).length;
    const lows = low.filter(Boolean).length;
    const match = !none && meanD <= MISMATCH_D && cover >= MIN_COVER && (!marked || lows / marked < LOW_SHARE);
    const span = count ? { ref: [path[0] * hop, path[2 * (count - 1)] * hop], play: [path[1] * hop, path[2 * count - 1] * hop] } : null;
    return { starts: out, low, conf, match, held: none, cover: Math.round(cover * 100) / 100, meanD: Math.round(meanD * 1000) / 1000, span,
        ...(inner ? { inner: within.map((x) => x.t), innerLow: within.map((x) => x.bad) } : {}) };
}

// The whole thing, for the worker and scripts/align-check.mjs: two mono
// signals at `sr` and the reference's marks. `onProgress(share, step)`:
// step "ref" | "play" | "align".
export function alignAudio(ref, play, starts, { sr = ALIGN_SR, onProgress = null, inner = null } = {}) {
    const say = (step, a, b) => (x) => onProgress?.(a + (b - a) * x, step);
    const cr = chroma(ref, sr, { onProgress: say("ref", 0, 0.15) });
    const cp = chroma(play, sr, { onProgress: say("play", 0.15, 0.3) });
    // Too many cells: pool the frames (0.2 s, 0.3 s…).
    const pool = Math.max(1, Math.ceil(Math.sqrt((cr.n * cp.n) / MAX_CELLS)));
    const X = features(cr, { pool });
    const Y = features(cp, { pool });
    const hop = cr.hop * pool;
    const { path, d } = alignPath(X.data, X.n, Y.data, Y.n, { onProgress: say("align", 0.3, 1) });
    return mapMarks(starts, { path, d, hop, nx: X.n, ny: Y.n }, inner);
}
