// The PC stays awake while a screen on the network or a phone is connected
// (DEZ-032). The outputs of this computer keep its displays on
// (outputs-manager.cjs keepAwake); a church whose screens are TVs on the
// Wi-Fi, or OBS, may have none open here, and nobody touches the PC through a
// sermon: Windows put it to sleep, the server with it. Only the program is
// held: this PC's own monitor may still turn off. It is let go some minutes
// after the last one leaves, so a phone that reconnects never flaps it.
//
// blocker: Electron's powerSaveBlocker (injected; networkAwake.test.cjs).

const GRACE_MS = 5 * 60 * 1000;

function createNetworkAwake({ blocker, log = () => {}, graceMs = GRACE_MS }) {
    let id = null;
    let timer = null;
    const release = () => {
        clearTimeout(timer);
        timer = null;
        if (id === null) return;
        try { blocker.stop(id); } catch (err) { log(`[keryx-lan] ${err.message}`); }
        id = null;
    };
    return {
        // How many are connected now, said whenever one comes or goes.
        clients(n) {
            clearTimeout(timer);
            timer = null;
            if (n > 0) {
                if (id !== null) return;
                try { id = blocker.start("prevent-app-suspension"); } catch (err) { log(`[keryx-lan] não foi possível manter o computador ligado: ${err.message}`); }
            } else if (id !== null) {
                timer = setTimeout(release, graceMs);
                timer.unref?.();
            }
        },
        stop: release,
    };
}

module.exports = { createNetworkAwake, GRACE_MS };
