// What the player's buttons do now, for every door that has them (the bar,
// Space, the menu, the palette, the phone): playerOp (player.js) with where
// the item is, how long it is and its Início. Apart from player.js, which
// rides in the outputs' chunks. Pure, so node --test can check it.
import { livePosition } from "../../../shared/live-state.mjs";
import { playerOp, playedOut } from "./player.js";
import { startFrom, fromOp } from "./songEnd.js";
import { startLookup } from "./mediaEnd.js";

// The item on `layer` has nothing left to play (audit DEZ-391: a fundo
// musical that ended read as playing, and Tocar and −10 gave silence): its
// end was reported, or it is past `length`, the file's own (never its Fim: a
// song put back past its Fim plays on).
export const playerOver = (live, layer, now, length = null) => playedOut(live, layer)
    || (length > 0 && Boolean(live?.[layer]?.playback) && livePosition(live[layer].playback, now) >= length);

// The op of a button, or null (playerOp). pos: where a drag asks to go (the
// other buttons count from now); reported: the length an output measured;
// end: where the bar ends (a Fim), else the file's length; rows: the Mídia's,
// for a file's own Início.
export function playerAct({ live, layer, action, now, pos = null, volume = null, reported = null, end = null, rows = [] }) {
    const item = layer ? live?.[layer] : null;
    if (!item) return null;
    const from = startFrom(live, item) || startLookup(rows)(item);
    const length = reported || item.duration || null;
    // Over: Tocar plays it again from its start.
    if (action === "toggle" && playerOver(live, layer, now, length)) return ["transport", { layer, action: "play", time: from }];
    const duration = end || length;
    const at = pos ?? livePosition(item.playback, now);
    // −10 counts from the end, not from a clock that ran on past it.
    return fromOp(playerOp(live, layer, action, { pos: duration ? Math.min(at, duration) : at, duration, volume }), from);
}
