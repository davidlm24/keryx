// Windows refuses to rename or remove a file another program has open for a
// moment (the antivirus, the backup of the PC, the search index): EPERM,
// EBUSY or EACCES. The same call works a few milliseconds later, so what the
// main process writes tries again before giving up.

const BUSY = new Set(["EPERM", "EBUSY", "EACCES"]);
const isBusy = (err) => Boolean(err && BUSY.has(err.code));

const cell = new Int32Array(new SharedArrayBuffer(4));
// Holds this thread for `ms`: only for the few short waits below.
const pause = (ms) => { Atomics.wait(cell, 0, 0, ms); };

// fn() -> its value, called again after each of `waits` (ms) while the file is
// held; any other error, or the last one, is thrown.
function retrying(fn, waits = [], { wait = pause } = {}) {
    for (let i = 0; ; i += 1) {
        try {
            return fn();
        } catch (err) {
            if (!isBusy(err) || i >= waits.length) throw err;
            wait(waits[i]);
        }
    }
}

module.exports = { retrying, isBusy, pause };
