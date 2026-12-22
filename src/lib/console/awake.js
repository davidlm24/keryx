// The console's watchers (the letra automática, a song's Fim, a file's end,
// the Setlist automática) look at the clock a few times a second. After the
// computer slept, the first look came with the hours asleep counted as
// played, before the main process could say that everything had waited
// (electron/liveClock.cjs): the song ended, the next item went on air by
// itself (DEZ-316). A look that comes this late rests a moment first.
// Date.now: it counts the sleep, and it shows a clock put right too.
export const LATE_MS = 5000;
export const REST_MS = 1000;

// -> () => whether to look now. It never rests twice in a row: timers slowed
// down (a hidden tab of the browser preview) are late every time.
export function awakeLook(now = Date.now) {
    let last = null;
    let rested = null;
    return () => {
        const at = now();
        const late = last !== null && at - last > LATE_MS;
        last = at;
        if (rested !== null) {
            if (!late && at >= rested && at - rested < REST_MS) return false;
            rested = null;
            return true;
        }
        if (late) rested = at;
        return !late;
    };
}
