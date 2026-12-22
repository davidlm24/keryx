// Hearing a file whole on the page: Marcar os tempos' wave (SyncTimeline.jsx)
// and the harmony of two recordings (marksAlignClient.js). The browser
// decodes it all at once, so the file and its samples sit in the console's
// memory together: an hour of stereo is 1.27 GB beside the video itself. A
// long one is measured first and never read (canReadWave, DEZ-204).
import { canReadWave } from "./waveform.js";

const browser = {
    fetch: (...a) => fetch(...a),
    // The length the file says, from an element never on the page; 0 = unknown.
    length: (url) => new Promise((resolve) => {
        const el = document.createElement("video");
        const end = (s) => {
            clearTimeout(timer);
            el.onloadedmetadata = null;
            el.onerror = null;
            el.removeAttribute("src");
            el.load();
            resolve(Number.isFinite(s) && s > 0 ? s : 0);
        };
        const timer = setTimeout(() => end(0), 8000);
        el.onloadedmetadata = () => end(el.duration);
        el.onerror = () => end(0);
        el.preload = "metadata";
        el.muted = true;
        el.src = url;
    }),
    decode: (buf, rate) => new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(1, 1, rate).decodeAudioData(buf),
};

// -> the decoded AudioBuffer at `rate`; a file too long (or too heavy) rejects
// with { long: true }, one that cannot be read as it always did, one nobody
// waits for any more (`signal`) as an AbortError.
export async function readSound(url, rate, { signal, deps = browser } = {}) {
    const head = await deps.fetch(url, { method: "HEAD", signal }).catch((err) => { if (signal?.aborted) throw err; return null; });
    const size = Number(head?.ok && head.headers.get("content-length")) || 0;
    if (!canReadWave({ size, duration: await deps.length(url) })) throw Object.assign(new Error("long"), { long: true });
    const res = await deps.fetch(url, { signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const audio = await deps.decode(await res.arrayBuffer(), rate);
    // A decode cannot be stopped: one that ends after the page closed is let go.
    signal?.throwIfAborted();
    return audio;
}
