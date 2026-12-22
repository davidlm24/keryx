// What the player's buttons do now, for every door that has them (the bar,
// Space, the menu, the palette, the phone): playerOp (player.js) with where
// the item is, how long it is, its Início and its Fim. Apart from player.js,
// which rides in the outputs' chunks. Pure, so node --test can check it.
import { livePosition } from "../../../shared/live-state.mjs";
import { playerOp, playedOut, followsItem } from "./player.js";
import { startFrom, fromOp, endLength } from "./songEnd.js";
import { startLookup, endLookup, endLengthOf } from "./mediaEnd.js";

// The item on `layer` has nothing left to play (audit DEZ-391: a fundo
// musical that ended read as playing, and Tocar and −10 gave silence): its
// end was reported, or it is past `length`, the file's own (never its Fim: a
// song put back past its Fim plays on).
export const playerOver = (live, layer, now, length = null) => playedOut(live, layer)
    || (length > 0 && Boolean(live?.[layer]?.playback) && livePosition(live[layer].playback, now) >= length);

// The buttons that stop at the Fim.
const MOVES = new Set(["back", "forward", "seek"]);

// The op of a button, or null (playerOp). pos: where a drag asks to go (the
// other buttons count from now); reported: the length an output measured;
// rows and songs: the Mídia's and the Biblioteca's, for the Início and the Fim
// of a file or of a song. Both are read here, for every door: the search and
// the phone stopped at the file's length and played the part after the Fim
// (audit DEZ-015).
export function playerAct({ live, layer, action, now, pos = null, volume = null, reported = null, rows = [], songs = [] }) {
    const item = layer ? live?.[layer] : null;
    if (!item) return null;
    // The volume's drag seeks nowhere: it reads no list.
    const from = action === "volume" ? 0 : startFrom(live, item) || startLookup(rows, songs)(item);
    const length = reported || item.duration || null;
    // Over: Tocar plays it again from its start.
    if (action === "toggle" && playerOver(live, layer, now, length)) return ["transport", { layer, action: "play", time: from }];
    const here = livePosition(item.playback, now);
    // Where the bar ends: the Fim, never past the file's own end. One put back
    // past its Fim (Desfazer of that end) plays on, and the buttons with it.
    const fim = MOVES.has(action) ? endLength(live, item) || endLengthOf(item, endLookup(rows, songs)) : null;
    // No length told yet: the song's own (with a Fim that is the Fim again).
    const whole = length || (!fim && followsItem(live.content?.follow, item) && live.content.follow.length) || null;
    const duration = fim && here <= fim ? Math.min(fim, whole || fim) : whole;
    const at = pos ?? here;
    // −10 counts from the end, not from a clock that ran on past it.
    return fromOp(playerOp(live, layer, action, { pos: duration ? Math.min(at, duration) : at, duration, volume }), from);
}
