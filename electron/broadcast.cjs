// The same message to every window. One that cannot be told (its page is
// going away, its renderer died between the check and the send) throws, and
// the loop stopped there: the windows after it, the projector among them,
// never heard. Each one on its own, and the failure said once a minute (the
// audio level comes 20 times a second).

const SAY_EVERY_MS = 60_000;
const saidAt = new Map(); // channel -> when a failure was last logged

// payload: the message, or (win) => the message for that window (the outputs'
// live state goes without its history, live.cjs snapshotFor): asked inside the
// guard, a window going away may not even say its address.
// except: the webContents that sent it, which does not hear itself.
function sendToAll(windows, channel, payload, { except = null, log = console.warn } = {}) {
    for (const win of windows) {
        try {
            if (win.isDestroyed() || win.webContents === except) continue;
            win.webContents.send(channel, typeof payload === "function" ? payload(win) : payload);
        } catch (err) {
            if (Date.now() - (saidAt.get(channel) || 0) < SAY_EVERY_MS) continue;
            saidAt.set(channel, Date.now());
            log(`[keryx-janelas] ${channel} não chegou a uma janela: ${err && err.message}`);
        }
    }
}

module.exports = { sendToAll };
