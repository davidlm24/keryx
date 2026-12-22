// What moves by itself on the church's screens, moved by the console: the
// letra automática (the slide at each mark), a song's Fim and the end a
// Mídia file was given. In the modo treino the console's own watchers
// (useConsole, useMediaEnds) run on the practice copy, and no other window
// watches, so the real lyrics froze and a file played past its end
// (DEZ-010); while training, one of these runs on the real document
// (useRealAir). Pure: `live()` the document, `now()` its clock, `send([[op,
// args]…])` the operations as ONE change (shared/live-batch.mjs, as the
// console's liveOps), `endOf(item)` a file's end (mediaEnd.js endLookup).
// The rules are the watchers': the slide only moves while the letra
// automática runs and the screens are unlocked, and only for the item it was
// read from (`of`, DEZ-412); an end works locked, once per item, only when
// its media CROSSES the mark.
import { followIndex } from "../../../shared/live-state.mjs";
import { endBefore, endDue, endArgs } from "./songEnd.js";
import { layerEnds, beforeEnd, pastEnd, endOps } from "./mediaEnd.js";

// Every end on this document, as { key, before, due, ops }.
function endsOf(doc, at, endOf) {
    const out = layerEnds(doc, endOf).map((e) => ({ key: e.key, before: beforeEnd(e, at), due: pastEnd(e, at), ops: () => endOps(e) }));
    if (doc.content?.ends) out.push({ key: `song:${doc.content.startedAt}`, before: endBefore(doc, at), due: endDue(doc, at), ops: () => [["clear", endArgs(doc)]] });
    return out;
}

// The letra automática's next move, as content.goTo's arguments, or null.
function followMove(doc, at) {
    const c = doc.content;
    if (!c?.follow || c.follow.paused || doc.locked) return null;
    const i = followIndex(doc, at);
    // -1: the introduction (only the background until the first mark).
    if (i === null || i === (c.intro ? -1 : c.index)) return null;
    const of = c.startedAt;
    return i < 0 ? { index: 0, auto: true, intro: true, of } : { index: i, auto: true, of };
}

export function createAirWatch({ live, now, send, endOf }) {
    const armed = new Set();
    const done = new Set();
    let asked = null;
    let busy = false;
    const run = async (ops) => {
        busy = true;
        try { await send(ops); } catch { /* the next tick looks again */ } finally { busy = false; }
    };
    return function tick() {
        const doc = live();
        if (busy || !doc) return;
        const at = now();
        const ends = endsOf(doc, at, endOf);
        // Forget what is no longer on air, so the sets stay small.
        const keys = new Set(ends.map((e) => e.key));
        for (const set of [armed, done]) for (const k of set) if (!keys.has(k)) set.delete(k);
        for (const e of ends) if (e.before) armed.add(e.key);
        const due = ends.find((e) => e.due && armed.has(e.key) && !done.has(e.key));
        if (due) { done.add(due.key); run(due.ops()); return; }
        const move = followMove(doc, at);
        const want = move ? `${doc.content.startedAt}:${move.intro ? -1 : move.index}` : null;
        // Asked once: a move main refuses is not sent again on every tick.
        if (want === asked) return;
        asked = want;
        if (move) run([["content.goTo", move]]);
    };
}
