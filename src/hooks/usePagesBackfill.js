import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { keryx } from "@/api/keryxClient";
import { needsPages, pagesWait, pdfFailure } from "@/lib/presentation";
import { madeHere, restoreMadeHere, subscribeMadeHere } from "@/lib/mediaImport";
import { savePages } from "@/lib/pdfPagesCapture";
import { useSyncStatusSelect } from "@/hooks/useSyncStatus";
import { syncsHere } from "@/lib/console/syncView";
import { stillKey } from "@/lib/mediaPoster";
import { nextFile, startLater, strikesIn } from "@/lib/console/backfill";

const PAUSE_MS = 300;
// A PDF that took the console down with it (strikesIn, DEZ-359).
const strikes = strikesIn("keryx.pages.strikes.v1");
const DEADLY = "o arquivo derrubou o console ao ser preparado; tente um PDF menor";

// How far each PDF's pages are (by Media id): { done, total } while they are
// made, { error } when the file could not be read. The Mídia's rows read it
// ("Preparando páginas 7/12"). The console makes the pages; a detached page
// (/Janela) gets this map from it (`pages.progress`, janelaRelay.js:
// setRelayedProgress) and the phone in its `state` (remote.js).
const progress = new Map();
const listeners = new Set();
const setProgress = (id, value) => {
    if (value) progress.set(id, value); else progress.delete(id);
    for (const fn of listeners) fn();
};
const subscribe = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
export const pagesProgressOf = (id) => (id ? progress.get(id) || null : null);
export const usePagesProgress = (id) => useSyncExternalStore(subscribe, () => pagesProgressOf(id));
// Every PDF's progress now, as a plain map (what the console relays).
export const pagesProgressAll = () => Object.fromEntries(progress);
export const subscribePagesProgress = subscribe;
// A detached page: the console's map replaces this window's.
export function setRelayedProgress(map) {
    progress.clear();
    for (const [id, value] of Object.entries(map || {})) progress.set(id, value);
    for (const fn of listeners) fn();
}
// A detached page sends Tentar de novo to the console, which makes the pages.
let retryVia = null;
export function relayPagesRetry(fn) { retryVia = fn; }

// Rows this window already tried (by id and file: "Localizar…" gives a row a
// new file and a new chance), so a file that cannot be read is not retried
// over and over.
const tried = new Set();
// When this window first missed the pages of a PDF that is here (pagesGone).
const missedAt = new Map();
const missedSince = (m, now) => {
    if (!m.pagesMissing) return null;
    if (!missedAt.has(m.id)) missedAt.set(m.id, now);
    return missedAt.get(m.id);
};
const workListeners = new Set();
const wakeWork = () => { for (const fn of workListeners) fn(); };
const subscribeWork = (fn) => { workListeners.add(fn); return () => workListeners.delete(fn); };

// A failed PDF is deliberately not retried in a loop. The explicit retry
// returns only that row to the queue, preserving a useful failure state.
export function retryPages(id) {
    if (!id) return;
    if (retryVia) { retryVia(id); return; }
    for (const key of tried) if (key.startsWith(`${id}|`)) tried.delete(key);
    strikes.forget(id);
    setProgress(id, null);
    wakeWork();
}

// The PDFs somebody waits for, by who (the Prévia, the Setlist, each send that
// was refused: the next one refused never takes its turn away): made even with
// something on air, where the others wait.
const wanted = new Map();
export function wantPages(who, ids) {
    const next = ids.filter(Boolean);
    if (String(wanted.get(who) || "") === String(next)) return;
    wanted.set(who, next);
    wakeWork();
}
export function useWantedPages(prev, items) {
    useEffect(() => wantPages("prev", prev?.blocked ? [prev.args?.id] : []), [prev]);
    useEffect(() => wantPages("setlist", items.map((it) => it.contentId)), [items]);
}
const neededNow = (m) => madeHere.has(m.id) || [...wanted.values()].some((ids) => ids.includes(m.id));

// Gives every PDF of the Mídia its pages as pictures (Media.pages), one PDF
// at a time: those sent now (their row arrives through subscribe) and the
// ones from before there were presentations. A PDF sent on another computer
// waits a few minutes for that computer's pages (pagesWait) — only on a
// computer that syncs: any other makes them at once. The console only, where
// files can be sent; never a screen on the network. `hold`: something is on
// air (useAirHold), and only the ones needed now are made.
export function usePagesBackfill(rows, hold = false) {
    const [tick, setTick] = useState(0);
    const [busy, setBusy] = useState(false);
    const syncs = useSyncStatusSelect((st) => (st ? syncsHere(st) : null));
    const held = useRef(hold);
    held.current = hold;
    useEffect(() => {
        restoreMadeHere();
        const bump = () => setTick((n) => n + 1);
        const stopMadeHere = subscribeMadeHere(bump);
        const stopWork = subscribeWork(bump);
        return () => { stopMadeHere(); stopWork(); };
    }, []);
    useEffect(() => {
        if (busy || !keryx.isDesktop || keryx.isNetworkScreen) return undefined;
        const due = rows.filter((m) => {
            const key = `${m.id}|${m.file_url}`;
            if (!needsPages(m) || tried.has(key)) return false;
            if (!strikes.gaveUp(stillKey(m))) return true;
            tried.add(key);
            setProgress(m.id, { error: { cause: DEADLY, retryable: true } });
            return false;
        });
        const now = Date.now();
        const waitOf = (m) => pagesWait(m, { mine: madeHere.has(m.id), syncs, since: missedSince(m, now), now });
        const row = nextFile(due.filter((m) => waitOf(m) === 0), { hold, urgent: neededNow, strikes: (m) => strikes.of(stillKey(m)) });
        if (!row) {
            // A PDF from another computer: its pages are probably on the way.
            const wait = Math.min(...due.map(waitOf).filter((ms) => ms > 0));
            if (!Number.isFinite(wait)) return undefined;
            const later = setTimeout(() => setTick((n) => n + 1), wait + 500);
            return () => clearTimeout(later);
        }
        return startLater(() => {
            const key = `${row.id}|${row.file_url}`;
            tried.add(key);
            strikes.begin(stillKey(row));
            setBusy(true);
            setProgress(row.id, { done: 0, total: 0 });
            savePages(row, { onProgress: (p) => setProgress(row.id, p), rest: () => held.current && !neededNow(row) })
                .then((saved) => { if (!saved) tried.delete(key); setProgress(row.id, null); })
                .catch((err) => {
                    console.warn("[keryx] páginas do PDF:", row.title, err?.message || err);
                    setProgress(row.id, { error: pdfFailure(err) });
                })
                .finally(() => { strikes.done(stillKey(row)); setBusy(false); setTick((n) => n + 1); });
        }, PAUSE_MS);
    }, [rows, busy, tick, syncs, hold]);
}
