// Several operations of the live state as ONE change (audit 2026-12-21): what
// a send does is a list — the music, the Fundo, the lyrics, the Setlist's item
// —, and sent one by one an Esc pressed meanwhile fell in the middle (the rest
// came back on air after "Projeção encerrada"), a refused lyric left the new
// song's music and background under the old words, and two sends mixed.
//
// The holder of the document (electron/live.cjs, the console's practice copy)
// takes `batch` { ops: [{ op, args, optional?, ago?, than?, as?, follow?, since? }] } through withBatch: every op
// by the same rules (applyOp: the lock, the padlock, the checks) and at the
// same moment, so the fades the outputs draw belong to one change; one
// refused = the state stays as it was, whole, unless the op is `optional`
// (a mark of the Setlist never holds a song back). Kept out of live-state.mjs:
// the outputs' bundle does not need it.

import { airedAt, mainLayer } from "./live-state.mjs";

export const BATCH = "batch";
const MAX_OPS = 20;

// When a layer went up, as its item says it. A clip of the video channel with
// the time of the text is the song's own, sent with it; any other covers it
// (coverOf, slidesUnder, videoOnAir), and the player shows the newest.
export const UP_AT = { content: "startedAt", media: "shownAt", video: "shownAt", audio: "shownAt" };

// What `op` has just put up, as if `ago` ms before the rest of the change: the
// items a Desfazer puts back together had gone up apart (restore.js). `than`:
// before what that layer still shows instead (a clip that never left). `as`:
// with it, at its very time, moved with the clock as it was (a song back under
// its own clip, sendChain.js: with another time the clip would cover it).
function sooner(state, { op, ago, than, as }, now) {
    const layer = String(op).split(".")[0];
    const item = state[layer];
    if (!UP_AT[layer] || item?.[UP_AT[layer]] !== now) return state;
    const mate = Object.keys(UP_AT).includes(as) ? state[as] : null;
    if (mate) return { ...state, [layer]: { ...item, [UP_AT[layer]]: mate[UP_AT[as]], ...(mate.moved ? { moved: mate.moved } : {}) } };
    if (!(ago > 0)) return state;
    return { ...state, [layer]: { ...item, [UP_AT[layer]]: (airedAt(state[than]) || now) - ago } };
}

// The song `op` has just put up with its letra automática as it was when it
// left (`follow`: content.follow, a Desfazer, restore.js): paused by the
// operator, or its clock running on, as the band did. content.show starts one
// afresh, which is right for a send. Only what the operator moves, checked,
// and only of the same source.
const num = Number.isFinite;
function followed(state, { op, follow: was }, now) {
    const c = state.content;
    if (op !== "content.show" || !was || c?.startedAt !== now || !c.follow || c.follow.source !== was.source) return state;
    const t = was.clock;
    const clock = num(t?.position) && num(t.at) ? { paused: Boolean(t.paused), position: t.position, at: t.at } : null;
    const paused = Boolean(was.paused) || (!c.follow.url && !clock);
    return { ...state, content: { ...c, follow: { ...c.follow, paused, offset: num(was.offset) ? was.offset : 0, clock, pausedIndex: num(was.pausedIndex) ? was.pausedIndex : null } } };
}

// The aviso `op` has just put up with its count as it was (`since`: when it had
// gone up, a Desfazer): communication.show starts every one from now.
function counting(state, { op, since }, now) {
    if (op !== "communication.show" || !num(since) || since <= 0 || since > now || state.communication?.startedAt !== now) return state;
    return { ...state, communication: { ...state.communication, startedAt: since } };
}

const refused = (message) => Object.assign(new Error(message), { name: "LiveError", status: 400 });

export function applyBatch(applyOp, state, ops, now = Date.now()) {
    if (!Array.isArray(ops) || ops.length > MAX_OPS) throw refused("Lista de operações inválida.");
    let next = state;
    let fade = null;
    for (const it of ops) {
        try { next = sooner(counting(followed(applyOp(next, it?.op, it?.args, now), it, now), it, now), it, now); } catch (err) { if (!it?.optional) throw err; }
        if (next !== state && next.fade?.at === now) fade = next.fade;
    }
    // A cut inside it does not cut what another op of the same change fades
    // (the video leaving the screens under a text that comes in at once): the
    // outputs drew it so when these were changes some ms apart (exitFade.js).
    if (fade && !next.fade) next = { ...next, fade };
    // "Voltar ao anterior" knows an entry by when it left: two of one change
    // still get a time each, the newest first.
    const old = state.history || [];
    const all = next.history || [];
    // The song under the video that becomes sound for a timer was not what the
    // church saw as the change came: it was remembered when the video covered it.
    const top = mainLayer({ ...state, screen: "show" });
    const same = (h, data) => Boolean(data) && airedAt(h.data) === airedAt(data);
    const history = all.filter((h) => old.includes(h) || h.layer === top || !same(h, state[h.layer]) || !old.some((o) => o.layer === h.layer && same(h, o.data)));
    const fresh = history.filter((h) => !old.includes(h));
    if (history.length === all.length && fresh.length < 2) return next;
    return { ...next, history: history.map((h) => (fresh.includes(h) ? { ...h, at: h.at - fresh.indexOf(h) } : h)) };
}

// What just went into the history says the Fundo it was over (`background`),
// for the lists that put it back (stageFromHistory): the one before the whole
// change, since a send puts its own on first and the song came back over the
// Bíblia's picture (audit DEZ-009). Over the papel de parede, nothing.
function overItsFundo(before, after) {
    const bg = before.background;
    if (!bg || after.history === before.history || JSON.stringify(bg) === JSON.stringify(before.defaultBackground ?? null)) return after;
    const old = before.history || [];
    return { ...after, history: after.history.map((h) => (old.includes(h) || h.data !== before[h.layer] ? h : { ...h, background: bg })) };
}

// applyOp as the holder uses it: the rules' own, and the batch.
export const withBatch = (applyOp) => (state, op, args, now) => overItsFundo(state, op === BATCH ? applyBatch(applyOp, state, args?.ops, now) : applyOp(state, op, args, now));
