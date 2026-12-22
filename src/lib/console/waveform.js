// The sound's wave under Marcar os tempos' marks (owner 2026-11-12, T4):
// the file's samples squeezed into `buckets` peaks once (0–1, the loudest
// 1), then one height per pixel column of the window on screen. Pure;
// SyncTimeline decodes the file and draws. Console only.
export const BUCKETS = 4000;

// The loudest sample of each bucket across the channels, normalised.
export function peaks(channels, buckets = BUCKETS) {
    const len = channels[0]?.length || 0;
    const out = new Float32Array(buckets);
    if (!len) return out;
    const per = len / buckets;
    let top = 0;
    for (let b = 0; b < buckets; b++) {
        const start = Math.floor(b * per);
        const end = Math.max(start + 1, Math.floor((b + 1) * per));
        // At most ~64 samples a bucket: enough for the shape, fast on a long file.
        const step = Math.max(1, Math.floor((end - start) / 64));
        let m = 0;
        for (const ch of channels) for (let i = start; i < end && i < len; i += step) { const v = Math.abs(ch[i]); if (v > m) m = v; }
        out[b] = m;
        if (m > top) top = m;
    }
    if (top > 0) for (let b = 0; b < buckets; b++) out[b] /= top;
    return out;
}

// Whether a file may be heard whole on the page (soundFile.js): the browser
// decodes all of it at once, 32 bits a sample, two channels at 44.1 kHz, and
// holds the file too. `duration` s and `size` bytes, 0 or none = unknown.
export const MAX_SOUND_S = 20 * 60;
const MAX_BYTES = 800e6;
export function canReadWave({ duration, size } = {}) {
    const s = Number(duration) > 0 ? Number(duration) : 0;
    const bytes = Number(size) > 0 ? Number(size) : 0;
    if (!s) return bytes <= MAX_BYTES / 2;
    return s <= MAX_SOUND_S && bytes + s * 44100 * 4 * 2 <= MAX_BYTES;
}

// One height (0–1) per column of a window `span` seconds wide from `from`,
// over a song `duration` seconds long; beyond the file, 0.
export function columns(p, duration, from, span, width) {
    const out = new Float32Array(Math.max(0, Math.floor(width)));
    if (!p?.length || !(duration > 0) || !(span > 0)) return out;
    const n = p.length;
    for (let x = 0; x < out.length; x++) {
        const t0 = from + (x / out.length) * span;
        const t1 = from + ((x + 1) / out.length) * span;
        if (t1 <= 0 || t0 >= duration) continue;
        const a = Math.max(0, Math.floor((t0 / duration) * n));
        const b = Math.min(n, Math.max(a + 1, Math.ceil((t1 / duration) * n)));
        let m = 0;
        for (let i = a; i < b; i++) if (p[i] > m) m = p[i];
        out[x] = m;
    }
    return out;
}

// "Achar o som" (owner 2026-11-28, mockup "Cortar o começo da música", C2 A):
// where the sound of a file starts, in seconds, from its decoded samples —
// the first of `run` 10 ms windows in a row whose loudest sample is above
// the threshold (a click is one window and does not count), the threshold a
// fraction of the file's peak (a quiet track still has its own), never under
// the noise floor `min`; only the first `within` seconds are searched. null
// when nothing there sounds (a mute file, or silence that long).
export const LEAD_PRE = 0.15; // the Início lands this much before the first sound
export const LEAD_MIN = 0.3; // under this the song already starts with sound
export function leadSilence(channels, sampleRate, { within = 120, windowMs = 10, run = 5, ratio = 0.005, min = 0.001 } = {}) {
    const len = channels?.[0]?.length || 0;
    if (!len || !(sampleRate > 0)) return null;
    let peak = 0;
    for (const ch of channels) for (let i = 0; i < len; i++) { const v = Math.abs(ch[i]); if (v > peak) peak = v; }
    const threshold = Math.max(min, peak * ratio);
    if (peak <= min) return null;
    const size = Math.max(1, Math.round((sampleRate * windowMs) / 1000));
    const stop = Math.min(len, Math.round(within * sampleRate));
    let first = -1;
    let count = 0;
    for (let w = 0; w * size < stop; w++) {
        const a = w * size;
        const b = Math.min(stop, a + size);
        let loud = false;
        for (const ch of channels) { for (let i = a; i < b; i++) if (Math.abs(ch[i]) > threshold) { loud = true; break; } if (loud) break; }
        if (!loud) { count = 0; continue; }
        if (count === 0) first = w;
        if (++count >= run) return Math.round(((first * size) / sampleRate) * 100) / 100;
    }
    return null;
}

// The Início "Achar o som" proposes for a sound starting at `lead` (s):
// { at } a little before it, or { why } when it cannot help.
export function leadStart(lead) {
    if (lead === null || lead === undefined) return { why: "Não há som nos primeiros 2 minutos" };
    if (lead < LEAD_MIN) return { why: "A música já começa com som" };
    return { at: Math.round((lead - LEAD_PRE) * 100) / 100 };
}
