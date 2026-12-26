// The harmony of two recordings, off the page (audioAlign.js): Marcar os
// tempos posts the two decoded signals and the reference's marks, and gets
// the progress and then the marks on the playback. Console only.
import { alignAudio } from "./audioAlign.js";

self.onmessage = (e) => {
    const { ref, play, starts, inner, sr } = e.data || {};
    let shown = -1;
    try {
        const result = alignAudio(ref, play, starts, {
            sr,
            inner,
            onProgress: (p) => {
                const k = Math.floor(p * 100);
                if (k !== shown) { shown = k; self.postMessage({ progress: p }); }
            },
        });
        self.postMessage({ result });
    } catch (err) {
        self.postMessage({ error: String(err?.message || err) });
    }
};
