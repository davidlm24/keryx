import { ALIGN_RATE, mono } from "@/lib/console/audioAlign";

// Runs Marcar os tempos' alignment (owner 2026-12-16, mockup "Marcas sem IA"):
// both files decoded here (the browser decodes, resampled to ALIGN_RATE, one
// channel), the comparison in a Web Worker so the page keeps playing.
// runAlign({ ref, play, marks, onProgress }) -> { promise, cancel }; the
// promise gives audioAlign's { marks, low, cost, mismatch } or rejects with
// { canceled } or { failed: "ref" | "play" } (a file the browser cannot read).

// The last few decoded files (a 4-minute song is ~10 MB at this rate).
const DECODED = new Map();
const KEEP = 4;
function decode(url) {
    if (DECODED.has(url)) {
        const p = DECODED.get(url);
        DECODED.delete(url);
        DECODED.set(url, p);
        return p;
    }
    const p = (async () => {
        const buf = await (await fetch(url)).arrayBuffer();
        const Ctx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
        const audio = await new Ctx(1, 1, ALIGN_RATE).decodeAudioData(buf);
        return mono(Array.from({ length: audio.numberOfChannels }, (_, i) => audio.getChannelData(i)));
    })();
    p.catch(() => DECODED.delete(url));
    DECODED.set(url, p);
    while (DECODED.size > KEEP) DECODED.delete(DECODED.keys().next().value);
    return p;
}

// The steps' words, for the band ("Lendo “ao vivo.mp4”…").
export const ALIGN_STEPS = {
    ref: (name) => `Lendo “${name}”…`,
    play: (name) => `Lendo “${name}”…`,
    path: () => "Comparando a harmonia dos dois arquivos…",
};

export function runAlign({ ref, play, marks, onProgress }) {
    let worker = null;
    let canceled = false;
    let reject = () => {};
    const promise = new Promise((resolve, rej) => {
        reject = rej;
        (async () => {
            // Reading the files is the first 30 %.
            onProgress?.(0, "ref");
            let a, b;
            try { a = await decode(ref); } catch { throw { failed: "ref" }; }
            if (canceled) return;
            onProgress?.(0.15, "play");
            try { b = await decode(play); } catch { throw { failed: "play" }; }
            if (canceled) return;
            onProgress?.(0.3, "path");
            worker = new Worker(new URL("../../lib/console/audioAlign.worker.js", import.meta.url), { type: "module" });
            worker.onmessage = (e) => {
                const m = e.data || {};
                if (m.type === "progress") onProgress?.(0.3 + 0.7 * m.x, "path");
                else if (m.type === "done") { worker.terminate(); worker = null; resolve(m.res); }
                else if (m.type === "error") { worker.terminate(); worker = null; rej({ failed: "path", message: m.message }); }
            };
            worker.onerror = (e) => { worker?.terminate(); worker = null; rej({ failed: "path", message: e.message }); };
            // Copies: the decoded samples stay cached for the next run.
            worker.postMessage({ ref: a.slice(), play: b.slice(), marks, rate: ALIGN_RATE });
        })().catch((err) => { if (!canceled) rej(err); });
    });
    const cancel = () => {
        if (canceled) return;
        canceled = true;
        worker?.terminate();
        worker = null;
        reject({ canceled: true });
    };
    return { promise, cancel };
}
