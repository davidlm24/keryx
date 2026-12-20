// Marcar os tempos › "Ajustar ao novo arquivo" / "De outra gravação da
// Mídia…" (owner 2026-12-16, mockup "Marcas sem IA"): the two files decoded
// to mono at 22 050 Hz on the page (the browser's decoder, as the wave of
// SyncTimeline.jsx — whose cache keeps only the peaks, so the samples are
// decoded here once more), then the harmony in a worker
// (audioAlign.worker.js), so the page keeps playing. Console only.
import { ALIGN_SR, mixDown } from "@/lib/console/audioAlign";

// The last two files decoded (the reference and the playback of a page).
const DECODED = new Map();
export async function decodeMono(url) {
    if (DECODED.has(url)) return DECODED.get(url);
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const buf = await res.arrayBuffer();
    const Ctx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    const audio = await new Ctx(1, 1, ALIGN_SR).decodeAudioData(buf);
    const mono = mixDown(Array.from({ length: audio.numberOfChannels }, (_, i) => audio.getChannelData(i)));
    DECODED.set(url, mono);
    while (DECODED.size > 2) DECODED.delete(DECODED.keys().next().value);
    return mono;
}

// One run: the reference's marks carried to the playback.
// -> { promise (audioAlign's mapMarks result), cancel }. A file that cannot
// be read rejects with { unreadable: <its url> }.
export function runAlign({ refUrl, playUrl, starts, onProgress }) {
    let worker = null;
    let cancelled = false;
    const promise = (async () => {
        const read = async (url) => { try { return await decodeMono(url); } catch { throw Object.assign(new Error("unreadable"), { unreadable: url }); } };
        onProgress?.(0);
        const ref = await read(refUrl);
        if (cancelled) throw Object.assign(new Error("cancelled"), { cancelled: true });
        onProgress?.(0.08);
        const play = await read(playUrl);
        if (cancelled) throw Object.assign(new Error("cancelled"), { cancelled: true });
        onProgress?.(0.15);
        return new Promise((resolve, reject) => {
            worker = new Worker(new URL("../../lib/console/audioAlign.worker.js", import.meta.url), { type: "module" });
            worker.onmessage = (e) => {
                const m = e.data || {};
                if (m.progress !== undefined) onProgress?.(0.15 + 0.85 * m.progress);
                else if (m.result) { worker.terminate(); resolve(m.result); }
                else if (m.error) { worker.terminate(); reject(new Error(m.error)); }
            };
            worker.onerror = (e) => { worker.terminate(); reject(new Error(e.message || "worker")); };
            // Copies, so the decoded cache keeps its own.
            const a = ref.slice();
            const b = play.slice();
            worker.postMessage({ ref: a, play: b, starts, sr: ALIGN_SR }, [a.buffer, b.buffer]);
        });
    })();
    const cancel = () => { cancelled = true; worker?.terminate(); };
    return { promise, cancel };
}
