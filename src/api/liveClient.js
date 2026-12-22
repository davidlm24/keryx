// keryx.live: the live state (shared/live-state.mjs) as a page sees it. One
// subscription per page, shared by every component (src/hooks/useLiveState.js).
//
// The bridge is whatever holds the document, all with one shape —
// { get, call(op, args), onChange(listener) }, replies { data } | { error }:
//   desktop          window.keryxDesktop.live (IPC to electron/live.cjs)
//   network screen   HTTP + SSE to electron/lan.cjs (read-only)
//   web build        backends/localLive.js (this browser only)
//
// Snapshots only move forward: one with an older rev than the one shown is
// ignored, so a late event can't undo a newer reply. Only inside one run of
// KERYX (`run`, electron/live.cjs): a screen on the network keeps its page
// through a restart, and what the new run says is always taken.
//
// O modo treino (owner 2026-11-30, mockup "Ensaiar, checklist, monitores…",
// quadro 1 = C): train(applyOp) gives THIS window a copy of the document to
// practise on. While it lasts, call() runs the op on the copy with the same
// rules (shared/live-state.mjs, passed in so this module stays small for the
// outputs) and never reaches main; current() and the subscribers see the
// copy; the real document still arrives underneath (real()). Every other
// window — the outputs, the sound engine, the phones — reads main's, so
// nothing practised reaches a screen. untrain() drops the copy: nothing of
// it stays anywhere. callReal() is main's document whatever this window
// practises: what moves by itself on the real screens goes on (useRealAir).
//
// hold(message) (DEZ-171): a detached window of the console (/Janela) reads
// main's document, so while the console trains its ops are refused here, as
// the phones' are; hold(null) lets go.
//
// `clock`: what now() counts on between two documents. On the KERYX computer
// one that only counts (performance.now, client.js): its own clock put right
// during the service moves nothing here before main's document says so
// (electron/liveClock.cjs). A screen on the network keeps Date.now, which its
// heartbeat compares (network.js): a phone's performance.now stops asleep.

import { ClientError } from "./errors.js";

const same = (v) => v;

// The first read is retried (ARCH-005): an output reloading after a crash, or
// opening while main is still busy starting, missed it once and stayed blank
// until the next change on air — which, with a song on screen, may never come.
const FIRST_READ_RETRY_MS = [250, 500, 1000, 2000, 4000, 8000];

export function createLiveClient(bridge, { toStore = same, fromStore = same, retryDelays = FIRST_READ_RETRY_MS, schedule = (fn, ms) => setTimeout(fn, ms), clock = () => Date.now() } = {}) {
    let current = null;
    let offset = Date.now() - clock(); // until a document says the time
    let started = false;
    const subscribers = new Set();
    // The practice copy: { apply, raw (as main stores it), doc (as pages read it) }.
    let training = null;
    let held = null;

    function tell(doc) {
        for (const callback of [...subscribers]) {
            try {
                callback(doc);
            } catch (err) {
                console.error("[keryx] erro num ouvinte da projeção:", err);
            }
        }
    }

    function adopt(raw) {
        if (!raw || typeof raw.rev !== "number") return current;
        const newer = current && raw.run === current.run ? raw.rev - current.rev : 1;
        if (newer < 0) return current;
        const { serverNow, ...doc } = raw;
        // Even from the document it already has: a TV's own clock may have
        // been put right since (network.js reads it again when it moved).
        if (typeof serverNow === "number") offset = serverNow - clock();
        if (!newer) return current;
        current = fromStore(doc);
        // In training the real document is kept, never shown.
        if (!training) tell(current);
        return current;
    }

    async function unwrap(promise) {
        let res;
        try {
            res = await promise;
        } catch (err) {
            throw new ClientError(`Falha ao falar com a projeção: ${err.message}`, 500, err);
        }
        if (res.error) throw new ClientError(res.error.message, res.error.status);
        return res.data;
    }

    async function load() {
        start();
        return adopt(await unwrap(bridge.get()));
    }

    const callReal = async (op, args = {}) => adopt(await unwrap(bridge.call(op, toStore(args)))) ?? current;

    function start() {
        if (started) return;
        started = true;
        bridge.onChange(adopt);
        firstRead(0);
    }

    // Until a document arrives (a read or a change), with a growing pause.
    function firstRead(attempt) {
        load().catch((err) => {
            if (current) return;
            if (attempt >= retryDelays.length) {
                console.error("[keryx] não foi possível ler a projeção:", err);
                return;
            }
            schedule(() => { if (!current) firstRead(attempt + 1); }, retryDelays[attempt]);
        });
    }

    return {
        // The document, or null until the first read arrives (in training, the copy).
        current() {
            start();
            return training ? training.doc : current;
        },
        // What main holds, training or not (the phones' answers read it).
        real() {
            start();
            return current;
        },
        training: () => Boolean(training),
        // The practice copy as main would store it (keryx-media:// urls), for
        // the training windows ("Simular numa janela", trainingLive.js); null
        // outside training.
        trainingRaw: () => (training ? training.raw : null),
        // Start practising from what is on air now, the screens unlocked
        // (nothing reaches them anyway). false while nothing was read yet.
        train(apply) {
            if (training) return true;
            if (!current || typeof apply !== "function") return false;
            const raw = { ...toStore(current), locked: false };
            training = { apply, raw, doc: fromStore(raw) };
            tell(training.doc);
            return true;
        },
        untrain() {
            if (!training) return;
            training = null;
            tell(current);
        },
        subscribe(callback) {
            start();
            subscribers.add(callback);
            return () => subscribers.delete(callback);
        },
        load,
        hold: (message) => { held = message; },
        callReal,
        // Changes what is on screen; resolves with the new document (also
        // delivered to subscribers). Throws ClientError with a pt-BR message.
        async call(op, args = {}) {
            start();
            if (held) throw new ClientError(held, 409);
            if (training) {
                let next;
                try {
                    next = training.apply(training.raw, op, toStore(args), clock() + offset);
                } catch (err) {
                    throw new ClientError(err?.message || "Falha na projeção.", err?.status || 400, err);
                }
                if (next !== training.raw) {
                    training = { ...training, raw: next, doc: fromStore(next) };
                    tell(training.doc);
                }
                return training.doc;
            }
            return callReal(op, args);
        },
        // "Now" on the clock the document's times use (timers, video position).
        now: () => clock() + offset,
    };
}
