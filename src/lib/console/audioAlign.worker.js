// The alignment of Marcar os tempos (audioAlign.js) off the page's thread:
// { ref, play, marks, rate } in (the mono samples the page decoded), its
// progress and then { type: "done", res } out. The page cancels by ending
// the worker.
import { alignMarks } from "./audioAlign.js";

self.onmessage = (e) => {
    const { ref, play, marks, rate } = e.data || {};
    let last = -1;
    try {
        const res = alignMarks({
            ref, play, marks, rate,
            onProgress: (x, step) => {
                const pct = Math.floor(x * 100);
                if (pct !== last) { last = pct; self.postMessage({ type: "progress", x, step }); }
            },
        });
        self.postMessage({ type: "done", res });
    } catch (err) {
        self.postMessage({ type: "error", message: String(err?.message || err) });
    }
};
