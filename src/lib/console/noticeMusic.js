// An aviso with music of its own (`background_audio`) and the player's music:
// two sounds at once, one of them with no control (DEZ-392). The owner's pick
// (December 2026, mark 24 = A): the player's pauses while such an aviso is on
// air and goes on from there when it leaves, both with Ao pausar o som's fade.
// Pure, tested; the console watches the live state (useNoticeMusic.js), so an
// aviso sent by the phone or the next one of a sequence count the same.
//   - Only the audio channel: a video on the screens has already become sound
//     for the aviso (videoLeaves), and a clip sent over it is what is seen.
//     That clip's picture back on them (Desfazer, Mostrar o vídeo) plays on.
//   - Only what was playing comes back, once: Tocar pressed meanwhile, or
//     another sound in its place, and it is the operator's again.
//   - The other way round, a sound started over the aviso (or Tocar on the one
//     that waits) silences the aviso's music while it, or its sequence, is on
//     (owner 2026-12-27; `hushed`, live-state.mjs): there is no notice then.
//   - "Tocar junto" (Transições) is the church asking for both.
//   - Locked, the player does not move: it waits for the screens.
import { heard } from "../../../shared/live-state.mjs";
import { soundPlan } from "../soundPlan.js";
import { playedOut } from "./player.js";

// Giving it back is not the operator starting a sound: in a sequence, the next
// aviso with music still has it.
const BESIDE = { transition: { mode: "mix" } };

// What it holds: { key, held }. `key`: the aviso already seen to; `held`: the
// music waiting ({ url, shownAt, position }), known again after a Desfazer
// (a new shownAt, the same second) and by a console opened again (`session`,
// the window's sessionStorage).
const KEY = "keryx.console.noticeMusic";
const NOTHING = { key: null, held: null };
export function noticeStore(session = null) {
    let now = NOTHING;
    try { now = JSON.parse(session?.getItem(KEY) || "null") || NOTHING; } catch { /* a mark nobody can read is no mark */ }
    return { get: () => now, set: (next) => { now = next; try { session?.setItem(KEY, JSON.stringify(next)); } catch { /* kept in memory */ } } };
}

// The music held as it is now, or null: it plays again, or another took its
// place. Off the air (Esc) it stays held, for its Desfazer. `asked`: its pause
// has not come back yet.
function stillHeld(audio, held) {
    if (!held || !audio) return held;
    const same = audio.url === held.url && audio.shownAt === held.shownAt;
    const { paused, position } = audio.playback;
    if (paused && (same || (audio.url === held.url && Math.abs(position - held.position) < 0.01))) return { url: audio.url, shownAt: audio.shownAt, position };
    return same && held.asked ? held : null;
}

// Where the music held is now: the audio channel, or the layer its picture went
// back to, still paused where the aviso left it.
const whereHeld = (live, held) => (live.audio ? "audio" : ["video", "media"].find((k) => {
    const { url, playback } = live[k] || {};
    return url === held.url && playback?.paused && Math.abs(playback.position - held.position) < 0.01;
}));

// -> (live, prefs) => the operations to run now ([[op, args]]), or null.
export function createNoticeMusic(store = noticeStore()) {
    const transport = (action, layer = "audio", more = {}) => [["transport", { layer, action, ...more }]];
    return function look(live, prefs) {
        if (!live) return null;
        const { audio, locked } = live;
        const was = store.get();
        const { notice } = soundPlan(live);
        const held = stillHeld(audio, was.held);
        const keep = (next) => { if (JSON.stringify(next) !== JSON.stringify(was)) store.set(next); };
        if (notice && notice.key !== was.key && !locked) {
            const pause = heard(audio) && !audio.playback.paused && !playedOut(live, "audio") && prefs?.media_transition !== "mix";
            keep({ key: notice.key, held: pause ? { url: audio.url, shownAt: audio.shownAt, position: 0, asked: true } : held });
            return pause ? transport("pause") : null;
        }
        const goesOn = !notice && held && !locked && whereHeld(live, held);
        keep({ key: notice ? was.key : null, held: goesOn ? null : held });
        return goesOn ? transport("play", goesOn, BESIDE) : null;
    };
}
