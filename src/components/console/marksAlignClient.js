// Marcar os tempos › "Ajustar ao novo arquivo" / "De outra gravação da
// Mídia…" (owner 2026-12-16, mockup "Marcas sem IA"): the two files decoded
// to mono at 22 050 Hz on the page (the browser's decoder, as the wave of
// SyncTimeline.jsx — whose cache keeps only the peaks, so the samples are
// decoded here once more), then the harmony in a worker
// (audioAlign.worker.js), so the page keeps playing. Console only.
import { ALIGN_SR, mixDown } from "../../lib/console/audioAlign.js";
import { readSound } from "../../lib/console/soundFile.js";

// The last two files decoded (the reference and the playback of a page),
// until the page closes (forgetDecoded): a song's samples are 26 MB.
const DECODED = new Map();
export const forgetDecoded = () => DECODED.clear();
async function decodeMono(url, { signal } = {}) {
    if (DECODED.has(url)) return DECODED.get(url);
    const audio = await readSound(url, ALIGN_SR, { signal });
    const mono = mixDown(Array.from({ length: audio.numberOfChannels }, (_, i) => audio.getChannelData(i)));
    DECODED.set(url, mono);
    while (DECODED.size > 2) DECODED.delete(DECODED.keys().next().value);
    return mono;
}

const alignWorker = () => new Worker(new URL("../../lib/console/audioAlign.worker.js", import.meta.url), { type: "module" });

// One run: the reference's marks carried to the playback (`inner`: the times
// inside its slides, along the same map).
// -> { promise (audioAlign's mapMarks result), cancel }. A file that cannot
// be read rejects with { unreadable: <its url>, long: it is too long };
// `cancel` stops whatever it is at, the download too (DEZ-128), and rejects
// with { cancelled: true } unless the worker was already at it (then it
// answers nothing). `decode` and `makeWorker` are for the test.
export function runAlign({ refUrl, playUrl, starts, inner = null, onProgress, decode = decodeMono, makeWorker = alignWorker }) {
    let worker = null;
    const stop = new AbortController();
    const read = async (url) => {
        try {
            const mono = await decode(url, { signal: stop.signal });
            if (!stop.signal.aborted) return mono;
        } catch (err) {
            if (!stop.signal.aborted) throw Object.assign(new Error("unreadable"), { unreadable: url, long: err?.long === true });
        }
        throw Object.assign(new Error("cancelled"), { cancelled: true });
    };
    const promise = (async () => {
        onProgress?.(0);
        const ref = await read(refUrl);
        onProgress?.(0.08);
        const play = await read(playUrl);
        onProgress?.(0.15);
        return new Promise((resolve, reject) => {
            worker = makeWorker();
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
            worker.postMessage({ ref: a, play: b, starts, inner, sr: ALIGN_SR }, [a.buffer, b.buffer]);
        });
    })();
    const cancel = () => { stop.abort(); worker?.terminate(); };
    return { promise, cancel };
}
