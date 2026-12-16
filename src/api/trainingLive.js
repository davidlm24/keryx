// A training window (owner 2026-12-16: "uma janela só"): an output page —
// /Projection, /StageView… — opened with `?treino=1` from the console's
// "Simular numa janela". It is the same page, the same frame and 16:9 as
// an output in a window, but its live state is the console's practice copy
// (keryx.live.train in liveClient.js), never main's: this bridge stands in
// for the live IPC. The console sends the copy over the janela relay
// ("simulation.state", src/lib/janelaRelay.js); what the page itself would
// change (screen keys, a video's end, an aviso's advance) goes back as
// "simulation.op", which the console runs on its copy. Nothing here reaches
// main's document, so the real outputs never see the training.
//
// Kept apart from janelaRelay.js (which loads the dock's modules), and
// loaded on demand (backends/desktop.js): the outputs' JS has a budget
// (scripts/bundle-budget.cjs). isTrainingWindow is trainingWindow.js.

const CHANNEL = "keryx-janela";

export { isTrainingWindow } from "./trainingWindow.js";

// The relay's transport: main's IPC on the desktop, a BroadcastChannel in
// the browser preview (the same as janelaRelay.js).
function transport() {
    const d = typeof window !== "undefined" ? window.keryxDesktop?.janela : null;
    if (d) return { send: (msg) => d.send(msg), listen: (cb) => d.onMessage(cb) };
    if (typeof BroadcastChannel === "undefined") return null;
    let ch;
    try { ch = new BroadcastChannel(CHANNEL); } catch { return null; }
    return {
        send: (msg) => { try { ch.postMessage(msg); } catch { /* nothing to tell */ } },
        listen: (cb) => { const on = (e) => cb(e.data); ch.addEventListener("message", on); return () => ch.removeEventListener("message", on); },
    };
}

// The live bridge of a training window: { get, call, onChange }, the shape
// createLiveClient takes.
export function createTrainingBridge(t = transport()) {
    const listeners = new Set();
    let last = null;
    const waiting = [];
    const take = (msg) => {
        if (!msg || msg.from !== "console" || msg.type !== "simulation.state" || !msg.live || typeof msg.live !== "object") return;
        last = { ...msg.live, serverNow: typeof msg.now === "number" ? msg.now : Date.now() };
        for (const resolve of waiting.splice(0)) resolve({ data: last });
        for (const l of [...listeners]) l(last);
    };
    if (t) t.listen(take);
    const ready = () => t?.send({ type: "simulation.ready", from: "janela" });
    return {
        get() {
            if (last) return Promise.resolve({ data: last });
            ready();
            return new Promise((resolve) => waiting.push(resolve));
        },
        // Ops go to the console's practice copy; the answer is the next state.
        call(op, args) {
            t?.send({ type: "simulation.op", from: "janela", op, args: args || {} });
            return Promise.resolve({ data: null });
        },
        onChange(listener) {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
    };
}
