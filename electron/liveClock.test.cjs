const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { EventEmitter } = require("node:events");
const { pathToFileURL } = require("node:url");
const { createLive, loadLiveRules } = require("./live.cjs");
const { watchSleep, steadyWatch, SLEPT_NOTE } = require("./liveClock.cjs");

const MIN = 60_000;
const T0 = Date.UTC(2026, 11, 20, 22, 0, 0);
const src = (name) => import(pathToFileURL(path.join(__dirname, "..", "src", "lib", name)).href);
const FILE = "keryx-media://musica.mp3";

// The PC: its clock on the wall, and the one that only counts (on Windows it
// counts through the sleep too).
function computer() {
    const pc = { wall: T0, steady: 1000 };
    pc.pass = (ms) => { pc.wall += ms; pc.steady += ms; };
    return pc;
}

// A song of 200 s on its playback, 60 s in: marks, a Fim at 190 s, item "a"
// of the Setlist. `mode` "clock": the band, on the live clock.
async function onAir(pc, { mode = "media" } = {}) {
    const rules = await loadLiveRules();
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "keryx-clock-")), "live.json");
    const live = createLive({ file, rules, now: () => pc.wall, steady: () => pc.steady, log: () => {} });
    live.call("session.item", { itemId: "a", index: 0 });
    if (mode === "media") live.call("audio.show", { kind: "audio", url: FILE, title: "Hino", duration: 200 });
    live.call("content.show", {
        title: "Hino", slides: [{ text: "um", start: 10 }, { text: "dois", start: 50 }, { text: "três", start: 100 }],
        ...(mode === "media" ? { follow: { source: "audio", url: FILE }, ends: { url: FILE, at: 190, fade: 3 } } : { follow: { source: "clock" } }),
    });
    if (mode === "clock") live.call("content.follow", { action: "start" });
    pc.pass(MIN);
    live.settle();
    return { live, rules };
}

const near = (value, want, what) => assert.ok(Math.abs(value - want) < 0.6, `${what}: ${value} ≠ ${want}`);

// Where the song is for everybody: its second, its slide, its Fim, the
// Setlist, and what an output asks of an element playing at that second.
async function reads({ live, rules }, seconds) {
    const { endDue } = await src("console/songEnd.js");
    const { itemEnded, newOnAir } = await src("console/autoplay.js");
    const { serverNow: now, ...doc } = live.get();
    near(rules.livePosition(doc.audio.playback, now), seconds, "position");
    assert.equal(endDue(doc, now), false, "the Fim was not reached");
    assert.equal(itemEnded({ live: doc, item: { id: "a", contentType: "SONG", contentId: "s" }, song: { id: "s", audio_url: FILE }, now }), false, "the item did not end");
    assert.equal(newOnAir(doc, now), false, "nothing new went on air");
    const plan = rules.playbackPlan({ currentTime: seconds, paused: false, ended: false, duration: 200 }, doc.audio.playback, now);
    assert.equal(plan.seek, undefined, "the element stays where it is");
    return { doc, now };
}

test("the PC's clock put right with a song on air: it plays on at the same second (DEZ-316, DEZ-317)", async () => {
    for (const jump of [10 * MIN, 5 * MIN, -10_000, -2 * MIN, -10 * MIN, 21 * 24 * 60 * MIN]) {
        const pc = computer();
        const on = await onAir(pc);
        const before = on.live.get();
        const heard = [];
        on.live.onChange((s) => heard.push(s));
        pc.wall += jump;
        pc.pass(1000);
        on.live.settle();
        const { doc, now } = await reads(on, 61);
        assert.equal(on.rules.followIndex(doc, now), 1, "the same slide");
        assert.equal(heard.length, 1, "the windows hear it once, with the new time");
        assert.equal(heard[0].serverNow, pc.wall);
        // What says WHICH item it is never moves: no ghost, no entrance again.
        assert.deepEqual([doc.content.startedAt, doc.audio.shownAt], [before.content.startedAt, before.audio.shownAt]);
        assert.equal(doc.session.startedAt - before.session.startedAt, jump, "Culto há counts on");
        pc.pass(30_000);
        on.live.settle();
        await reads(on, 91);
        assert.equal(heard.length, 1, "nothing more to say");
    }
});

test("a change that comes before the clock is looked at counts from the clock put right", async () => {
    const pc = computer();
    const on = await onAir(pc);
    pc.wall -= 10 * MIN;
    on.live.call("transport", { layer: "audio", action: "pause" });
    near(on.live.get().audio.playback.position, 60, "paused at its second");
});

test("the time a tool, an aviso and the palco's message have left stays the same", async () => {
    const pc = computer();
    const { live, rules } = await onAir(pc);
    live.call("stage.set", { text: "Repete", minutes: 3 });
    live.call("alert.show", { message: "Carro" });
    live.call("tool.show", { mode: "timer", durationMs: 5 * MIN });
    pc.pass(MIN);
    pc.wall -= 10 * MIN;
    live.settle();
    let doc = live.get();
    near(rules.toolTime(doc.tool, doc.serverNow) / 1000, 240, "the timer");
    near((doc.stage.until - doc.serverNow) / 1000, 120, "the palco's countdown");
    assert.equal(doc.tool.endsAt - doc.tool.startedAt, 5 * MIN, "still a 5 min timer");
    near((doc.serverNow - rules.airedAt(doc.alert)) / 1000, 60, "how long the Aviso rápido is up (the Ferramentas panel)");
    live.call("communication.show", { item: { type: "countdown", duration: 300, text: "Já" } });
    const at = live.get().communication.startedAt;
    pc.pass(MIN);
    pc.wall += 3 * MIN;
    live.settle();
    doc = live.get();
    assert.equal(doc.communication.startedAt, at, "the same aviso: its chime does not ring again");
    near((doc.serverNow - rules.airedAt(doc.communication)) / 1000, 60, "its count goes on");
});

// The PC with a dead battery: it starts years behind, KERYX opens with it and
// the Wi-Fi puts the clock right a minute later.
test("KERYX opened with the clock behind: what the last service left keeps its time", async () => {
    const pc = computer();
    const { live, rules } = await onAir(pc);
    live.call("tool.show", { mode: "timer", durationMs: 5 * MIN });
    const saved = live.get();
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "keryx-clock-")), "live.json");
    fs.writeFileSync(file, JSON.stringify(saved));
    const right = pc.wall + 7 * 24 * 60 * MIN;
    pc.wall = Date.UTC(2015, 0, 1);
    const next = createLive({ file, rules, now: () => pc.wall, steady: () => pc.steady, log: () => {} });
    const opened = next.get();
    next.call("audio.show", { kind: "audio", url: FILE, title: "Prelúdio" });
    pc.pass(MIN);
    pc.wall = right;
    next.settle();
    const doc = next.get();
    assert.deepEqual([doc.session, doc.tool], [opened.session, opened.tool], "last week's service and its timer are last week's");
    assert.equal(rules.airedAt(doc.content), saved.content.startedAt);
    near((doc.serverNow - rules.airedAt(doc.audio)) / 1000, 60, "what this run put on air counts on");
    near(rules.livePosition(doc.audio.playback, doc.serverNow), 60, "and plays on");
    next.call("session.end");
    next.call("tool.show", { mode: "timer", durationMs: 5 * MIN });
    pc.wall -= MIN;
    next.settle();
    near(rules.toolTime(next.get().tool, next.get().serverNow) / 1000, 300, "a new timer goes with the clock");
});

// Each time by itself: this run's go with the clock, though the session or the
// passage they are in is of the run before.
test("KERYX opened with the clock behind: each time is of the run that wrote it", async () => {
    const pc = computer();
    const { live, rules } = await onAir(pc);
    const activity = (prompt) => ({ text: prompt, activity: { kind: "discussion", prompt, seconds: 300 } });
    live.call("content.show", { title: "Lição", slides: [activity("Um"), activity("Dois")] });
    live.call("content.reveal", {});
    const saved = live.get();
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "keryx-clock-")), "live.json");
    fs.writeFileSync(file, JSON.stringify(saved));
    pc.wall = Date.UTC(2015, 0, 1);
    const next = createLive({ file, rules, now: () => pc.wall, steady: () => pc.steady, log: () => {} });
    next.call("screen.set", { mode: "show" });
    next.call("session.item", { itemId: "b", index: 1 });
    next.call("content.goTo", { index: 1 });
    next.call("content.reveal", {});
    pc.pass(MIN);
    pc.wall = T0 + 7 * 24 * 60 * MIN;
    next.settle();
    const doc = next.get();
    assert.equal(doc.session.startedAt, saved.session.startedAt, "last week's session is last week's");
    near((doc.serverNow - doc.session.itemAt) / 1000, 60, "its item was sent a minute ago");
    assert.equal(doc.content.revealed[0].at, saved.content.revealed[0].at, "last week's timer");
    near((doc.serverNow - doc.content.revealed[1].at) / 1000, 60, "today's timer counts on");
});

// DEZ-332 with DEZ-316: the time an activity was revealed comes back with it.
test("Voltar ao anterior after the clock was put right: a discussion has the time it had left", async () => {
    const { discussionTime } = await src("activity.js");
    const { historyStage } = await src("console/restore.js");
    for (const jump of [10 * MIN, -10 * MIN]) {
        const pc = computer();
        const { live, rules } = await onAir(pc);
        const activity = { kind: "discussion", prompt: "Por quê?", minutes: 8 };
        live.call("content.show", { kind: "text", title: "Lição", slides: [{ text: "Por quê?", activity }] });
        live.call("content.reveal", {});
        pc.pass(MIN);
        live.call("content.show", { kind: "bible", title: "João 3", slides: ["16"] });
        const { at } = live.get().history[0];
        pc.wall += jump;
        pc.pass(MIN);
        live.settle();
        const [entry] = live.get().history;
        assert.equal(entry.at, at, "which entry it is");
        const { op, args } = historyStage(entry, []);
        live.call(op, args);
        const doc = live.get();
        near(discussionTime(activity, rules.revealOf(doc.content), doc.serverNow).left / 1000, 360, "left");
    }
});

test("the two clocks a little apart, or read far apart, move nothing", async () => {
    const pc = computer();
    const { live } = await onAir(pc);
    const { rev } = live.get();
    pc.wall += 400;
    live.settle();
    assert.equal(live.get().rev, rev, "under half a second");
    // Read while the PC was busy: the wall clock only looks late.
    let reads_ = 0;
    const busy = steadyWatch({ now: () => T0 + 3000, steady: () => (reads_++ ? 3000 : 0) });
    assert.equal(busy.jump(), 0);
});

// No two clocks run alike: half a second apart after some hours is no clock
// put right, and the song that has just started must not jump by it.
test("a clock that runs a little fast never moves the music", async () => {
    const pc = computer();
    const { live, rules } = await onAir(pc);
    live.call("audio.clear");
    const run = (seconds) => { for (let i = 0; i < seconds; i++) { pc.pass(1000); if (i % 20 === 0) pc.wall += 1; live.settle(); } };
    run(9500);
    live.call("audio.show", { kind: "audio", url: FILE, title: "Hino", duration: 3600 });
    const { rev, audio } = live.get();
    run(3000);
    const { serverNow: now, ...doc } = live.get();
    assert.equal(doc.rev, rev, "nothing to put right");
    assert.deepEqual(doc.audio, audio);
    assert.ok(Math.abs(rules.livePosition(doc.audio.playback, now) - 3000) < 0.2);
});

test("sent a moment before the clock is put right, with the two a little apart: of this run all the same", async () => {
    const pc = computer();
    const { live, rules } = await onAir(pc);
    pc.wall += 400;
    live.call("alert.show", { message: "Carro" });
    live.call("tool.show", { mode: "timer", durationMs: 5 * MIN });
    pc.wall += 10 * MIN;
    live.settle();
    const doc = live.get();
    near((doc.serverNow - rules.airedAt(doc.alert)) / 1000, 0, "the Aviso rápido has just gone up");
    near(rules.toolTime(doc.tool, doc.serverNow) / 1000, 300, "the timer");
});

// The PC goes to sleep and wakes: with the event, and with only its timers
// noticing (a suspend that never arrived).
async function asleep({ told, hours = 2, mode, corrected = 0 }) {
    const pc = computer();
    const on = await onAir(pc, { mode });
    const power = new EventEmitter();
    const notes = [];
    let look = null;
    const stop = watchSleep({ live: on.live, powerMonitor: power, now: () => pc.wall, steady: () => pc.steady, onHeld: () => notes.push(1), every: (fn) => { look = fn; return () => {}; } });
    look();
    if (told) power.emit("suspend");
    pc.pass(hours * 60 * MIN);
    pc.wall += corrected;
    if (!told) look();
    power.emit("resume");
    return { ...on, pc, notes, look, power, stop };
}

test("the PC slept with a song on air: it waits, paused, where it was (DEZ-316)", async () => {
    for (const told of [true, false]) {
        const s = await asleep({ told });
        const { doc, now } = await (async () => {
            const { serverNow, ...d } = s.live.get();
            return { doc: d, now: serverNow };
        })();
        near(s.rules.livePosition(doc.audio.playback, now), 60, "position");
        assert.equal(doc.audio.playback.paused, true, "as after a restart: the operator plays it on");
        assert.equal(s.rules.followIndex(doc, now), 1, "the same slide");
        const { endDue } = await src("console/songEnd.js");
        assert.equal(endDue(doc, now), false);
        assert.deepEqual(s.notes, [1], "the bell says it once");
        assert.equal(now, s.pc.wall);
        // Played on, it is an ordinary song again.
        s.live.call("transport", { layer: "audio", action: "play" });
        s.pc.pass(5000);
        s.look();
        await reads(s, 65);
        s.stop();
    }
});

test("the clock put right as the PC wakes: the culto and the timer count on", async () => {
    for (const told of [true, false]) {
        const s = await asleep({ told, corrected: -30 * MIN });
        const { serverNow: now, session, audio } = s.live.get();
        near((now - session.startedAt) / 1000, 121 * 60, "Culto há");
        near(s.rules.livePosition(audio.playback, now), 60, "position");
    }
});

test("the band's live clock waits too; nothing playing = nothing said", async () => {
    const s = await asleep({ told: true, mode: "clock" });
    const { serverNow: now, content } = s.live.get();
    assert.equal(content.follow.clock.paused, true);
    near(s.rules.livePosition(content.follow.clock, now), 60, "the clock");
    assert.equal(content.follow.paused, true, "Retomar is in the player");
    assert.deepEqual(s.notes, [1]);
    s.power.emit("suspend");
    s.pc.pass(60 * MIN);
    s.power.emit("resume");
    assert.deepEqual(s.notes, [1], "asleep again with all of it paused: nothing new to say");
});

test("a KERYX busy for a while is not a PC asleep: the music never stops for it", async () => {
    const pc = computer();
    const on = await onAir(pc);
    const power = new EventEmitter();
    let look = null;
    watchSleep({ live: on.live, powerMonitor: power, now: () => pc.wall, steady: () => pc.steady, onHeld: () => assert.fail("held"), every: (fn) => { look = fn; return () => {}; } });
    pc.pass(20_000);
    look();
    await reads(on, 80);
    assert.equal(on.live.get().audio.playback.paused, false);
    // Long after, the PC says it woke (the display came back): that gap is not its sleep.
    pc.pass(1000);
    look();
    for (let i = 0; i < 20; i++) { pc.pass(1000); look(); }
    power.emit("resume");
    assert.equal(on.live.get().audio.playback.paused, false);
});

test("a wake that is never said does not leave the clock unwatched", async () => {
    const pc = computer();
    const on = await onAir(pc);
    const power = new EventEmitter();
    const notes = [];
    let look = null;
    watchSleep({ live: on.live, powerMonitor: power, now: () => pc.wall, steady: () => pc.steady, onHeld: () => notes.push(1), every: (fn) => { look = fn; return () => {}; } });
    power.emit("suspend");
    for (let i = 0; i < 40; i++) { pc.pass(1000); look(); }
    assert.deepEqual(notes, [1]);
    on.live.call("transport", { layer: "audio", action: "play" });
    pc.wall += 10 * MIN;
    pc.pass(1000);
    look();
    await reads(on, 61);
});

// A list goes round by itself: awake, the picture's time was over at once and
// the clip after it played to an empty church.
test("asleep on a picture of a list: the clip after it does not play by itself; pictures alone go on", async () => {
    const pc = computer();
    const { live } = await onAir(pc);
    live.call("transport", { layer: "audio", action: "pause" });
    const photo = { kind: "image", url: "keryx-media://foto.jpg" };
    live.call("media.playlist", { items: [photo, { ...photo, url: "keryx-media://foto2.jpg" }] });
    assert.equal(live.hold(), false);
    live.call("media.playlist", { items: [photo, { kind: "video", url: "keryx-media://v.mp4" }] });
    assert.equal(live.hold(), true);
    pc.pass(60 * MIN);
    live.call("media.advance", { fromIndex: 0, shownAt: live.get().media.shownAt });
    const { media } = live.get();
    assert.deepEqual([media.url, media.playback.paused, media.playback.position], ["keryx-media://v.mp4", true, 0]);
});

test("asleep: what holds is the sound and the video, never a picture, a paused file or music already over; locked too", async () => {
    const pc = computer();
    const { live, rules } = await onAir(pc);
    live.call("transport", { layer: "audio", action: "pause" });
    const paused = live.get();
    assert.equal(live.hold(), false, "nothing plays");
    assert.equal(live.get().rev, paused.rev);
    live.call("media.show", { kind: "image", url: "keryx-media://foto.jpg" });
    assert.equal(live.hold(), false);
    live.call("video.show", { kind: "video", url: "keryx-media://v.mp4" });
    live.call("transport", { layer: "video", action: "volume", volume: 0.4 });
    live.call("screens.lock", { locked: true });
    pc.pass(9000);
    assert.equal(live.hold(), true, "with the screens locked");
    const { video } = live.get();
    assert.deepEqual([video.playback.paused, video.playback.position, video.playback.volume], [true, 9, 0.4]);
    live.call("clear");
    live.call("screens.lock", { locked: false });
    live.call("audio.show", { kind: "audio", url: FILE });
    live.call("audio.ended", { url: FILE });
    assert.equal(rules.isOnAir(live.get()), false);
    assert.equal(live.hold(), false, "it had played out");
});

test("the words on the bell", () => {
    assert.equal(SLEPT_NOTE.kind, "warn");
    assert.match(SLEPT_NOTE.body, /dê play no player/);
});
