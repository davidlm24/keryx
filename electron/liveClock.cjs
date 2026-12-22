// The live state's times are of this computer's clock (shared/live-state.mjs:
// a file's second is where it was plus the time since). So a clock put right
// during the service — a PC with a dead battery that found the Wi-Fi — made
// what was on air jump, start over or end, and a PC that slept counted the
// hours asleep as played (DEZ-316, DEZ-317). Here is what the holder of the
// state (live.cjs) does about each:
//   - the clock moved: every time that counts moves with it, in one change;
//     what says WHICH item is on air (startedAt, shownAt, alert.since) never does —
//     the screens key their entrances, ghosts and chimes by it —, its layer
//     says how much it moved (`moved`, airedAt);
//   - the PC sleeps: what plays waits, paused, where it was, as after a
//     restart (restoreState).
// Pure but for watchSleep's timer; tested with a computer of its own.

// How far the clock on the wall may part from the one that only counts.
const JUMP_MS = 500;
// Two reads of the counting clock this far apart: the PC was busy between them.
const BUSY_MS = 100;
const LOOK_MS = 1000;
// A look this late: the PC slept — or KERYX was busy, so nothing stops for it alone.
const LATE_MS = 5000;
// Looks on time after a sleep whose end nobody said.
const AWAKE_LOOKS = 30;

// The bell, when something had to wait.
const SLEPT_NOTE = {
    key: "pc-slept", kind: "warn", title: "O computador dormiu com som ou vídeo no ar",
    body: "Tudo parou onde estava: dê play no player para continuar.",
};

const plus = (o, ms, ...keys) => {
    const out = { ...o };
    for (const k of keys) if (Number.isFinite(o[k])) out[k] = o[k] + ms;
    return out;
};
const playbackPlus = (p, ms) => (p ? { ...plus(p, ms, "at"), ...(p.ramp ? { ramp: plus(p.ramp, ms, "at") } : {}) } : p);

// The state after the clock moved `ms` (back: negative). `was`: what it said
// just before. A time later than that is of a run before, written with the
// clock right (a PC that started years behind): it is right as it is.
function shift(state, ms, was = Infinity) {
    const next = { clockMoved: (state.clockMoved || 0) + ms };
    was += JUMP_MS; // the two clocks are never together to the millisecond
    const ours = (o, ...keys) => plus(o, ms, ...keys.filter((k) => !(o[k] > was)));
    const movedBy = (l) => ({ ...l, ...((l.startedAt ?? l.shownAt ?? l.since ?? 0) + (l.moved || 0) > was ? {} : { moved: (l.moved || 0) + ms }) });
    for (const k of ["media", "video", "audio"]) if (state[k]) next[k] = { ...movedBy(state[k]), playback: playbackPlus(state[k].playback, ms) };
    const revealedBy = (revealed) => Object.fromEntries(Object.entries(revealed).map(([i, r]) => [i, ours(r, "at")]));
    const c = state.content;
    if (c) {
        next.content = movedBy(c);
        if (c.follow?.clock) next.content.follow = { ...c.follow, clock: plus(c.follow.clock, ms, "at") };
        if (c.revealed) next.content.revealed = revealedBy(c.revealed);
    }
    // Voltar ao anterior puts an activity back with the time it was revealed (restore.js).
    if (state.history) next.history = state.history.map((h) => (h.data?.revealed ? { ...h, data: { ...h.data, revealed: revealedBy(h.data.revealed) } } : h));
    if (state.communication) next.communication = movedBy(state.communication);
    if (state.alert) next.alert = movedBy(state.alert);
    if (state.tool && !(state.tool.startedAt > was)) next.tool = plus(state.tool, ms, "startedAt", "endsAt");
    if (state.session) next.session = ours(state.session, "startedAt", "itemAt");
    if (state.ended) next.ended = plus(state.ended, ms, "at");
    if (state.stage) next.stage = plus(state.stage, ms, "at", "until", "flashUntil");
    if (state.leaving?.length) next.leaving = state.leaving.map((e) => ({ ...plus(e, ms, "at", "until"), item: { ...e.item, playback: playbackPlus(e.item?.playback, ms) } }));
    return { ...state, ...next };
}

const AV = new Set(["video", "youtube", "audio"]);
// It plays, or it is a list on a picture whose next clip would sound by itself
// (a paused list goes on paused: listItem in shared/live-state.mjs).
const sounds = (l) => AV.has(l.kind) || Boolean(l.playlist?.some((it) => AV.has(it.kind)));

// The state with everything that plays paused at the second it was at `at`
// (the live clock), the band's clock too; the same object when nothing plays.
function hold(state, at, now, { livePosition, audioOver }) {
    const next = {};
    for (const k of ["media", "video", "audio"]) {
        const l = state[k];
        if (!l?.playback || l.playback.paused || !sounds(l) || (k === "audio" && audioOver(state))) continue;
        const playback = { ...l.playback, paused: true, position: livePosition(l.playback, at), at: now };
        delete playback.ramp; // a pause or a play that was still fading
        next[k] = { ...l, playback };
    }
    const f = state.content?.follow;
    if (f && !f.paused && f.clock && !f.clock.paused) {
        next.content = { ...state.content, follow: { ...f, paused: true, pausedIndex: state.content.index, clock: { paused: true, position: livePosition(f.clock, at), at: now } } };
    }
    return Object.keys(next).length ? { ...state, ...next } : state;
}

// How much the wall clock moved by itself since the last answer that was not
// 0, told by a clock that only counts (on Windows, through a sleep too). No two
// clocks run alike, so what they part by little by little is followed, a
// millisecond a look: added up over a service it would look like a clock put
// right, and the music would jump by it.
function steadyWatch({ now, steady }) {
    const apart = () => {
        const before = steady();
        const wall = now();
        return steady() - before > BUSY_MS ? null : wall - before;
    };
    let base = apart();
    return {
        jump() {
            const is = apart();
            if (is === null || base === null) { base ??= is; return 0; }
            const ms = is - base;
            if (Math.abs(ms) <= JUMP_MS) { base += Math.sign(ms); return 0; }
            base = is;
            return ms;
        },
    };
}

// Looks at the clock every second and hears the PC go to sleep. Windows says
// so before (powerMonitor "suspend"); when it did not, a look that came late
// just before "resume" says when it slept. A late look alone holds nothing:
// KERYX may only have been busy, with the music playing on.
// onHeld: it woke with something waiting. -> stop
function watchSleep({
    live, powerMonitor, now, steady, onHeld = () => {},
    every = (fn) => { const id = setInterval(fn, LOOK_MS); id.unref?.(); return () => clearInterval(id); },
}) {
    let last = { wall: now(), steady: steady() };
    let gap = null;
    let asleep = null;
    const seen = () => {
        const at = { wall: now(), steady: steady() };
        const late = at.steady - last.steady > LATE_MS;
        // When it slept, on the clock as it is now (it may have been put right since).
        if (late) gap = { from: at.wall - (at.steady - last.steady), at: at.steady };
        last = at;
        return !late;
    };
    const woke = () => {
        const { held } = asleep;
        asleep = null;
        gap = null;
        live.settle({ slept: true });
        if (held) onHeld();
    };
    const look = () => {
        const onTime = seen();
        if (!asleep) { live.settle(); return; }
        asleep.looks = onTime ? asleep.looks + 1 : 0;
        if (asleep.looks >= AWAKE_LOOKS) woke();
    };
    const suspend = () => {
        seen();
        gap = null;
        if (!asleep) live.settle();
        asleep = { looks: 0, held: live.hold() || Boolean(asleep?.held) };
    };
    const resume = () => {
        seen();
        live.settle();
        asleep ||= { held: Boolean(gap && last.steady - gap.at < LATE_MS && live.hold(gap.from)) };
        woke();
    };
    powerMonitor.on("suspend", suspend);
    powerMonitor.on("resume", resume);
    const stop = every(look);
    return () => {
        stop();
        powerMonitor.removeListener("suspend", suspend);
        powerMonitor.removeListener("resume", resume);
    };
}

module.exports = { shift, hold, steadyWatch, watchSleep, SLEPT_NOTE };
