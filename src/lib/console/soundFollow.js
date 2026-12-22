// The sound engine keeps every sound on the Saída de som (soundSink.js,
// owner 2026-11-08). setSinkId ran once, as an element was made: with the
// mixer's USB still off it was refused, and an hour of music under the sermon
// stayed on the notebook's speaker after the mixer came on, with the
// Configurações saying "chosen" (DEZ-325). Now the elements are looked at
// again when the devices change, every few seconds and after the PC sleeps.
// Pure: what it looks at comes in, so node --test checks it.
import { wokeUp } from "./meterRetry.js";

export const LOOK_MS = 5000;

// Puts `el` on the device. `again`: also one that says it is there already —
// the device went and came back, and Chromium does nothing for the id it has,
// so it passes by Windows' default. Refused: it plays on where it is.
async function put(el, sink, again) {
    if (typeof el?.setSinkId !== "function" || (el.sinkId === sink && !again)) return;
    try {
        if (el.sinkId === sink) await el.setSinkId("");
        await el.setSinkId(sink);
    } catch { /* not there now: the next look */ }
}

// sink() the device chosen ("" = Windows' default, which Windows moves by
// itself), elements() this window's, devices() the computer's now. now(): a
// clock that only counts (through a sleep too, on Windows); the computer's
// put right by minutes would read as one.
export function createSinkFollow({ sink, elements, devices, now = () => performance.now() }) {
    let away = null; // the device chosen, while it was not on the list
    let last = now();
    const apply = (id, again = false) => Promise.all([...elements()].map((el) => put(el, id, again)));
    const there = async (id) => {
        try { return (await devices()).some((d) => d.kind === "audiooutput" && d.deviceId === id); } catch { return null; }
    };
    return {
        // The devices are changing: one that leaves for a moment is noticed.
        async gone() {
            const id = sink();
            if (id && await there(id) === false) away = id;
        },
        // They changed (settled), or the engine opened.
        async look() {
            const id = sink();
            if (!id) return;
            const is = await there(id);
            const back = is === true && away === id;
            if (is !== null) away = is ? null : id;
            await apply(id, back);
        },
        // Every LOOK_MS: whoever is not there yet, and all of them after a sleep.
        async tick() {
            const at = now();
            const woke = wokeUp(last, at);
            last = at;
            if (sink()) await apply(sink(), woke);
        },
    };
}
