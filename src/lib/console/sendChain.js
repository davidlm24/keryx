// What a send does to the live state, and in which order what was asked for
// goes (audit 2026-12-21). Pure, tested; useConsole.js and Console.jsx run it.
import { fundoOps } from "./backgroundSpec.js";
import { airKey } from "./lastOnAir.js";
import { sessionFor } from "./liveSession.js";
import { soundBack } from "./songBack.js";
import { startArgs } from "./songEnd.js";
import { soundOf, videoLeaves } from "./videoSound.js";
import { stillOf } from "../videoFiles.js";

// Where the Setlist is once this item is on air (`ref`: its content's), of
// which culto too (DEZ-268), or null: not one of the Setlist's. `optional`:
// the mark never holds an item back.
export const setlistMark = (ref) => (ref?.serviceItemId ? { op: "session.item", args: { itemId: ref.serviceItemId, index: ref.serviceItemIndex ?? null, serviceId: ref.serviceId || null }, optional: true } : null);

// The operations of one send, for ONE `batch` (shared/live-batch.mjs): the
// session (none running, another culto's, or a service hours ago: sessionFor,
// DEZ-227), the sound, the item's own background on the Fundo (unless the
// padlock holds it: fundoOps), the item, and where the Setlist is.
// `op`/`args`: the stage's own, stamped. A video on the screens leaves them
// for it, its sound going on when the item has none (videoLeaves);
// a song brought back goes on where its sound is, or at its slide (soundBack),
// and under its own clip that never left it takes the clip's time (`as`): a
// clip with another time is something over the slides (slidesUnder);
// `serviceId`: the culto the console shows, `now`: the live clock.
export function sendOps(stage, { op, args, live, serviceId = null, now = 0 }) {
    const ref = stage.args?.ref || {};
    const starts = stage.args?.starts;
    const list = [];
    const start = sessionFor(live, { refServiceId: ref.serviceId, activeServiceId: serviceId }, now);
    if (start) list.push({ op: "session.start", args: start });
    const left = videoLeaves(op, stage, live);
    if (left?.sound) list.push(left.layer === "media" ? { op: "media.toAudio", args: {} } : soundOf(live.video, now));
    const own = stage.back ? soundBack(stage, live, now) : { args: startArgs(starts, stage.video || stage.playback) };
    if (own?.from) list.push({ op: `${own.from}.clear`, args: { fade: 0 } });
    // Its still (Media.thumbnail_url) rides along, for the previews.
    if (stage.video && own) list.push({ op: "video.show", args: { kind: "video", url: stage.video, title: stage.title, poster: stillOf(stage.video) || undefined, ...own.args } });
    // A song's playback: the audio channel, with the player (Rodada D4); a
    // video there when the song plays only its sound.
    if (stage.playback && own) list.push({ op: "audio.show", args: { kind: stage.playbackKind || "audio", url: stage.playback, title: stage.title, ...own.args } });
    const under = stage.video && !own ? { as: "video" } : {};
    for (const [o, a] of fundoOps(op, args, live)) list.push({ op: o, args: a, ...(o === op ? under : {}) });
    // After the item's own sound, which has already taken off (with its fade)
    // the clip it hushes: this is the one it does not.
    if (left && !left.sound) list.push({ op: "video.clear", args: {} });
    const mark = setlistMark(ref);
    if (mark) list.push(mark);
    return list;
}

// A send that waits for something first — a Setlist item being read, a
// chapter from the internet, which lyric to use — takes a ticket when it is
// asked for (`ask`), and at the end asks whether it still may go: not after
// an Esc or a Limpar (the song's own Fim is no such order), nor over a send
// asked for after it. Tela preta and the Logo only cover the screens
// (airActions.js): asked for meanwhile, they stay on over the new item
// (`cover`), which would otherwise take them off.
export function createAsks() {
    let seq = 0;
    let gone = 0;
    let ended = 0;
    let covered = 0;
    let screen = null;
    return {
        ask: () => ({ seq: ++seq, ended, covered }),
        // Every operation this console asks for passes here first.
        heard(op, args = {}) {
            if ((op === "clear" || op === "text.clear") && !args?.ended) ended += 1;
            else if (op === "screen.set") { covered += 1; screen = args?.mode === "show" ? null : args?.mode || null; }
        },
        // The modo treino began or ended: a send still waiting is of the air
        // it was asked for on, and never goes to the other one (as the
        // Autoplay's countdown, training.js dropsCountdown).
        drop() { ended += 1; },
        may: (ticket) => !ticket || (ticket.ended === ended && ticket.seq > gone),
        cover: (ticket) => (ticket && ticket.covered !== covered ? screen : null),
        went(ticket) { if (ticket) gone = Math.max(gone, ticket.seq); },
    };
}

// A passage asked for in the search is read first: seconds, when its edition
// comes from the internet. When it arrives it only does what is still wanted
// — no newer passage asked, and what it would take the place of is as it was:
// the Prévia ("prev"), or what is on air ("air", an Esc pressed on any window
// included). `at`: { prev, live } now.
export function createWanted() {
    let last = 0;
    return (at) => {
        const mine = ++last;
        const air = airKey(at.live);
        return { stands: (now, to) => mine === last && (to === "air" ? airKey(now.live) === air : now.prev === at.prev) };
    };
}

// The same stage at the same slide asked for again while its send is still
// running is that send (Enter pressed twice): one start of the playback, one
// row in the Histórico; both hear how it went. Two Setlist items of one name
// (a text, the same song in another version) are two sends.
export function onePerStage() {
    const running = new Map();
    return (stage, send) => {
        const key = JSON.stringify([stage?.op, stage?.id, stage?.index ?? 0, stage?.takeId, stage?.args?.ref?.serviceItemId]);
        if (running.has(key)) return running.get(key);
        const going = send();
        running.set(key, going);
        const over = () => { if (running.get(key) === going) running.delete(key); };
        going.then(over, over);
        return going;
    };
}
