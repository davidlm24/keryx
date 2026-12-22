// Holds the live state (what every output shows right now) for the whole app:
// operator windows change it over IPC (keryx:live:call), every window and
// every network screen gets the new document after each change. The rules
// are shared/live-state.mjs, the same module the pages and node:test use.
//
// Saved to live.json in the data folder (debounced) so a restart comes back
// with the same content loaded, the screen black; after a crash a few minutes
// ago (`afterCrash`, electron/runMarker.cjs) the screen as it was.

const { randomUUID } = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const OUTPUT_NAMES = require("../shared/outputNames.json");
const { shift, hold, steadyWatch } = require("./liveClock.cjs");

const MAX_BYTES = 8 * 1024 * 1024;
const SAVE_DELAY_MS = 300;
// A save the disk refused (Windows holding the file, no space) tries again.
const RETRY_MS = [1000, 5000, 30000];

// ESM from CommonJS: loaded once at startup, before the first window opens.
// With the console's `batch` (shared/live-batch.mjs): a send is one change.
const shared = (name) => import(pathToFileURL(path.join(__dirname, "..", "shared", name)).href);
async function loadLiveRules() {
    const [rules, { withBatch }] = await Promise.all([shared("live-state.mjs"), shared("live-batch.mjs")]);
    return { ...rules, applyOp: withBatch(rules.applyOp) };
}

// What the screens get: the document without what was on air before (Voltar
// ao anterior), which only the console and its pages read — eight passages
// make it nine times the size, on every change (PERF-004).
const DRAWS_ONLY = new Set([...Object.keys(OUTPUT_NAMES), "/Som", "/Render"]);
function airOnly(snapshot) {
    const air = { ...snapshot };
    delete air.history;
    return air;
}
// The snapshot for the app window at this address: a page not known to only
// draw gets it whole.
function snapshotFor(url, snapshot) {
    try {
        return DRAWS_ONLY.has(new URL(url).pathname.replace(/\/+$/, "")) ? airOnly(snapshot) : snapshot;
    } catch {
        return snapshot;
    }
}

// steady: a clock that only counts (performance.now), which tells when this
// computer's own is put right (liveClock.cjs); none: nobody watches it.
function createLive({ file, rules, log = console.warn, now = Date.now, steady = null, saveDelayMs = SAVE_DELAY_MS, retryMs = RETRY_MS, afterCrash = false }) {
    const listeners = new Set();
    let timer = null;
    let dirty = false;
    let failures = 0;

    let state;
    // fresh: nothing usable was saved (a new install, a lost file); main
    // seeds it with the church's look (liveSeed.cjs).
    let fresh = false;
    try {
        state = rules.restoreState(JSON.parse(fs.readFileSync(file, "utf8")), now(), { afterCrash });
    } catch (err) {
        if (err.code !== "ENOENT") log(`[keryx-live] ${file} ilegível, começando vazio: ${err.message}`);
        state = rules.emptyState(now());
        fresh = true;
    }
    // A screen on the network keeps its page through a restart and ignores a
    // document that is not newer than its own (src/api/liveClient.js). So a
    // run starts past every rev an earlier one can have sent — the changes a
    // crash left unsaved and a lost live.json included — and says which run
    // it is, for a PC whose clock went back. Never saved.
    state = { ...state, rev: Math.max(state.rev + 1, now()) };
    const run = randomUUID();
    const clock = steady ? steadyWatch({ now, steady }) : null;

    function save() {
        timer = null;
        if (!dirty) return;
        try {
            const tmp = `${file}.tmp`;
            fs.writeFileSync(tmp, JSON.stringify(state));
            fs.renameSync(tmp, file);
            dirty = false;
            failures = 0;
        } catch (err) {
            if (!failures) log(`[keryx-live] não foi possível salvar ${file}, a tentar de novo: ${err.message}`);
            timer = setTimeout(save, retryMs[Math.min(failures, retryMs.length - 1)]);
            timer.unref?.();
            failures += 1;
        }
    }

    const snapshot = () => ({ ...state, run, serverNow: now() });

    // The document's size, each part measured once: an op keeps the parts it
    // does not touch by reference.
    const sizes = new WeakMap();
    const sizeOf = (part) => {
        if (part === null || typeof part !== "object") return String(part).length;
        if (!sizes.has(part)) sizes.set(part, JSON.stringify(part).length);
        return sizes.get(part);
    };

    // The computer's clock was put right: what is on air goes on where it was.
    // Every window hears the new time at once, with it (or alone, `slept`:
    // the PC just woke and its windows may have counted otherwise).
    function settle({ slept = false } = {}) {
        const ms = slept ? 0 : clock?.jump();
        if (slept) clock?.again();
        if (ms) commit({ ...shift(state, ms), rev: state.rev + 1, updatedAt: now() });
        else if (slept) tell(snapshot());
    }

    function call(op, args) {
        settle();
        const next = rules.applyOp(state, op, args, now());
        if (next === state) return snapshot();
        if (Object.values(next).reduce((sum, part) => sum + sizeOf(part), 0) > MAX_BYTES) {
            throw new rules.LiveError("Conteúdo grande demais para projetar.", 413);
        }
        return commit(next);
    }

    function commit(next) {
        state = next;
        dirty = true;
        // After a refused save, a change does not wait for its turn.
        if (failures) clearTimeout(timer);
        if (!timer || failures) timer = setTimeout(save, saveDelayMs);
        return tell(snapshot());
    }

    function tell(snap) {
        for (const listener of listeners) {
            try {
                listener(snap);
            } catch (err) {
                log(`[keryx-live] erro num ouvinte: ${err.message}`);
            }
        }
        return snap;
    }

    return {
        fresh,
        get() {
            settle();
            return snapshot();
        },
        call,
        settle,
        // The PC goes to sleep (or went, at `at`): what plays waits, paused.
        // Never an op: no window may ask for it, and it works with the
        // screens locked. -> whether anything had to.
        hold(at = now()) {
            const next = hold(state, at, now(), rules);
            if (next === state) return false;
            commit({ ...next, rev: state.rev + 1, updatedAt: now() });
            return true;
        },
        onChange(listener) {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
        // On quit: write what is pending now.
        flush() {
            if (timer) clearTimeout(timer);
            save();
            clearTimeout(timer);
            timer = null;
        },
    };
}

module.exports = { createLive, loadLiveRules, airOnly, snapshotFor };
