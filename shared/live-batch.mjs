// Several operations of the live state as ONE change (audit 2026-12-21): what
// a send does is a list — the music, the Fundo, the lyrics, the Setlist's item
// —, and sent one by one an Esc pressed meanwhile fell in the middle (the rest
// came back on air after "Projeção encerrada"), a refused lyric left the new
// song's music and background under the old words, and two sends mixed.
//
// The holder of the document (electron/live.cjs, the console's practice copy)
// takes `batch` { ops: [{ op, args, optional?, ago?, than? }] } through withBatch: every op
// by the same rules (applyOp: the lock, the padlock, the checks) and at the
// same moment, so the fades the outputs draw belong to one change; one
// refused = the state stays as it was, whole, unless the op is `optional`
// (a mark of the Setlist never holds a song back). Kept out of live-state.mjs:
// the outputs' bundle does not need it.

import { airedAt } from "./live-state.mjs";

export const BATCH = "batch";
const MAX_OPS = 20;

// When a layer went up, as its item says it. A clip of the video channel with
// the time of the text is the song's own, sent with it; any other covers it
// (coverOf, movedUnder, videoOnAir), and the player shows the newest.
export const UP_AT = { content: "startedAt", media: "shownAt", video: "shownAt", audio: "shownAt" };

// What `op` has just put up, as if `ago` ms before the rest of the change: the
// items a Desfazer puts back together had gone up apart (restore.js). `than`:
// before what that layer still shows instead (a clip that never left).
function sooner(state, { op, ago, than }, now) {
    const layer = String(op).split(".")[0];
    const item = state[layer];
    if (!(ago > 0) || !UP_AT[layer] || item?.[UP_AT[layer]] !== now) return state;
    return { ...state, [layer]: { ...item, [UP_AT[layer]]: (airedAt(state[than]) || now) - ago } };
}

const refused = (message) => Object.assign(new Error(message), { name: "LiveError", status: 400 });

export function applyBatch(applyOp, state, ops, now = Date.now()) {
    if (!Array.isArray(ops) || ops.length > MAX_OPS) throw refused("Lista de operações inválida.");
    let next = state;
    let fade = null;
    for (const it of ops) {
        try { next = sooner(applyOp(next, it?.op, it?.args, now), it, now); } catch (err) { if (!it?.optional) throw err; }
        if (next !== state && next.fade?.at === now) fade = next.fade;
    }
    // A cut inside it does not cut what another op of the same change fades
    // (the video leaving the screens under a text that comes in at once): the
    // outputs drew it so when these were changes some ms apart (exitFade.js).
    if (fade && !next.fade) next = { ...next, fade };
    // "Voltar ao anterior" knows an entry by when it left: two of one change
    // still get a time each, the newest first.
    const history = next.history || [];
    const fresh = history.filter((h) => !(state.history || []).includes(h));
    return fresh.length < 2 ? next : { ...next, history: history.map((h) => (fresh.includes(h) ? { ...h, at: h.at - fresh.indexOf(h) } : h)) };
}

// applyOp as the holder uses it: the rules' own, and the batch.
export const withBatch = (applyOp) => (state, op, args, now) => (op === BATCH ? applyBatch(applyOp, state, args?.ops, now) : applyOp(state, op, args, now));
