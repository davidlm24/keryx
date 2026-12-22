// When a phone (phoneDevices.cjs) or a screen (screenDevices.cjs) was last
// seen, on a computer whose clock may be wrong: with a dead battery it starts
// years behind until Windows corrects it, and a date written that morning
// would read "not seen for 180 days" an hour later (DEZ-320).
//
//   - floor: a moment the clock cannot be before (when this KERYX was built,
//     ms). Below it the clock is known to be wrong.
//   - alive: the ids seen in this run, never stale whatever their date says.
//
// Pure Node, tested with the two lists (phoneDevices, screenDevices).

const ms = (iso) => Date.parse(iso || "") || 0;

function createSeenClock({ now = () => Date.now(), floor = 0 } = {}) {
    const alive = new Set();
    return {
        alive,
        // The date to write for `id`, seen now: never before the one it has
        // (`was`); with the clock below the floor, a new one takes the latest
        // date the list knows (`dates`).
        seen(id, was = "", dates = []) {
            alive.add(id);
            const t = now();
            return new Date(Math.max(t, floor, ms(was), ...(t < floor && !was ? dates.map(ms) : []))).toISOString();
        },
    };
}

module.exports = { createSeenClock };
