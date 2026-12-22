// What moves by itself on the church's screens, moved by the console: the
// letra automática (the slide at each mark), a song's Fim and the end a
// Mídia file was given. In the modo treino the console's own watchers
// (useConsole, useMediaEnds) run on the practice copy, and no other window
// watches, so the real lyrics froze and a file played past its end
// (DEZ-010); while training, one of these runs on the real document
// (useRealAir). Pure: `live()` the document, `now()` its clock, `send([[op,
// args]…])` the operations as ONE change (shared/live-batch.mjs, as the
// console's liveOps), `endOf(item)` a file's end (mediaEnd.js endLookup).
// The rules are the watchers', and so are the functions (createEndWatch,
// endKey): the slide only moves while the letra automática runs and the
// screens are unlocked, and only for the item it was read from (`of`,
// DEZ-412); an end works locked, once per item and per end, only when its
// media CROSSES the mark. `music(doc)`: the player pausing for an aviso with
// music of its own, and going on after it (noticeMusic.js).
import { followIndex } from "../../../shared/live-state.mjs";
import { endBefore, endDue, endArgs, endKey } from "./songEnd.js";
import { createEndWatch, endOps } from "./mediaEnd.js";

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

export function createAirWatch({ live, now, send, endOf, music = () => null }) {
    const files = createEndWatch({ opening: false });
    // The song on air and its Fim, as the console's own watcher (useConsole).
    let song = { key: null, armed: false, done: false };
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
        const file = files(doc, endOf, at);
        if (file) { run(endOps(file)); return; }
        const sound = music(doc);
        if (sound) { run(sound); return; }
        const key = endKey(doc);
        if (key !== song.key) song = { key, armed: false, done: false };
        if (endBefore(doc, at)) song.armed = true;
        else if (song.armed && !song.done && endDue(doc, at)) { song.done = true; run([["clear", endArgs(doc)]]); return; }
        const move = followMove(doc, at);
        const want = move ? `${doc.content.startedAt}:${move.intro ? -1 : move.index}` : null;
        // Asked once: a move main refuses is not sent again on every tick.
        if (want === asked) return;
        asked = want;
        if (move) run([["content.goTo", move]]);
    };
}
