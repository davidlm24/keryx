// What a key press on an output window (Projeção, Letras, Vídeo,
// Comunicação, Palco, Pastor) does to the live state. The operator who
// clicked one of those windows keeps the console's screen keys there, and a
// key means what it means on the console (keys.js liveAction): ← / → and
// PageUp / PageDown move the slide on air, B and L toggle Tela preta and the
// logo, C clears the text (Limpar), Esc takes everything down. Space
// (Tocar/Pausar), ↑/↓ (the selection) and Enter (the Prévia) are the
// console's own: an output has neither a player nor a Prévia, so they do
// nothing here. A click on an output never moves anything (owner 2026-10-16).
// The church's Transições ride along (withTransitions), as from the console.
// Travar telas holds in applyOp; the slide keys are not even sent while
// locked, nor under an aviso, a timer or a video the Projeção receives (nobody
// would see the slide move), as the console's moveSlide refuses them
// (coveredStep, airActions.js). An output says nothing: the church reads what
// is on it. Pure: node --test checks it.

import { liveAction } from "./console/liveKeys.js";
import { withTransitions } from "./console/transitions.js";
import { prefState } from "./outputPrefs.js";
import { slidesUnder } from "../../shared/live-state.mjs";

// e: a keydown event (key, modifiers, target); live: the live state; prefs:
// the church's (User) prefs; projPref: the Projeção's settings. -> [op, args]
// to send, or null.
export function screenKeyOp(e, live, prefs, projPref) {
    const action = liveAction(e, prefs?.letter_keys);
    const op = (name, args = {}) => [name, withTransitions(name, args, prefs)];
    switch (action) {
        case "next": case "prev": {
            const seen = slidesUnder(live) && prefState("/Projection", live, projPref);
            if (!live?.content || live.locked || (seen && (!seen.content || slidesUnder(seen)))) return null;
            return op(`content.${action}`, { of: live.content.startedAt, ...(seen && { seen: true }) });
        }
        case "black": case "logo":
            return op("screen.set", { mode: live?.screen === action ? "show" : action });
        case "clear":
            return op("text.clear");
        case "end":
            // The church's choice (User.esc_key): an output window cannot ask.
            return prefs?.esc_key && prefs.esc_key !== "end" ? null : op("clear");
        default:
            return null;
    }
}
