import { useEffect, useState } from "react";
import { keryx } from "@/api/keryxClient";
import { needsLength, needsPoster, needsStillCheck, renewDarkStill, stillKey } from "@/lib/mediaPoster";
import { capturePoster, saveLength, savePoster, stillIsDark } from "@/lib/mediaPosterCapture";
import { nextFile, startLater, strikesIn } from "@/lib/console/backfill";

const PAUSE_MS = 800;

// Rows this window already tried (by id and file: "Localizar…" gives a row a
// new file and a new chance), so a file that cannot be read is not retried
// over and over.
const tried = new Set();
// Nor is one that took the console down with it, twice (DEZ-359): it keeps the
// kind's glyph for a still.
const strikes = strikesIn("keryx.stills.strikes.v1");

// Videos whose still was already checked for being a black tile, kept on this
// computer so the check is made once per file (owner 2026-10-29: some videos
// were black until the pointer was over them; renewDarkStill). One that could
// not be read is looked at again when KERYX opens (`looked`: not before).
const CHECKED_KEY = "keryx.stillsChecked";
const checked = (() => { try { return new Set(JSON.parse(localStorage.getItem(CHECKED_KEY) || "[]")); } catch { return new Set(); } })();
const markChecked = (key) => { checked.add(key); try { localStorage.setItem(CHECKED_KEY, JSON.stringify([...checked].slice(-2000))); } catch { /* no storage: checked again next time */ } };
const looked = new Set();

// Gives every video of the library its still, every picture its small copy
// (Media.thumbnail_url; mediaPoster.js needsPoster) and every audio its length
// (needsLength: the grid was the only place that learned it), one at a time with a
// pause between them: those sent now (their row arrives through subscribe)
// and the ones from before there were stills. The console only,
// where files can be sent; never a screen on the network, nor while something
// is on air (`hold`, useAirHold).
export function usePosterBackfill(rows, hold = false) {
    const [tick, setTick] = useState(0);
    const [busy, setBusy] = useState(false);
    useEffect(() => {
        if (busy || hold || !keryx.isDesktop || keryx.isNetworkScreen) return undefined;
        const row = nextFile(rows.filter((m) => (needsPoster(m) || needsLength(m)) && !tried.has(`${m.id}|${m.file_url}`) && !strikes.gaveUp(stillKey(m))), { strikes: (m) => strikes.of(stillKey(m)) });
        // Nothing missing: look for a black still left from before.
        const old = row ? null : rows.find((m) => needsStillCheck(m, checked) && !looked.has(stillKey(m)));
        if (!row && !old) return undefined;
        return startLater(() => {
            setBusy(true);
            if (old) {
                looked.add(stillKey(old));
                renewDarkStill(old, { isDark: stillIsDark, capture: capturePoster, save: savePoster, done: () => markChecked(stillKey(old)) })
                    .catch((err) => console.warn("[keryx] miniatura:", old.title, err?.message || err))
                    .finally(() => { setBusy(false); setTick((n) => n + 1); });
                return;
            }
            tried.add(`${row.id}|${row.file_url}`);
            strikes.begin(stillKey(row));
            (needsLength(row) ? saveLength : savePoster)(row)
                .catch((err) => console.warn("[keryx] miniatura:", row.title, err?.message || err))
                .finally(() => { strikes.done(stillKey(row)); setBusy(false); setTick((n) => n + 1); });
        }, PAUSE_MS);
    }, [rows, busy, tick, hold]);
}
