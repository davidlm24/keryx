import test from "node:test";
import assert from "node:assert/strict";
import { applyOp, emptyState } from "../../../shared/live-state.mjs";
import { endDue, endLayer, endArgs, endLength, endBefore, endKey, endMissed } from "./songEnd.js";
import { songEnd, songContent, withManualIntro, END_FADE } from "./content.js";

const T0 = 1_000_000;
const S = 1000;
const run = (ops, state = emptyState(T0)) => ops.reduce((s, [op, args, now = T0]) => applyOp(s, op, args, now), state);
const URL = "keryx-media://pb.mp3";
const lyrics = (extra = {}) => ["content.show", { title: "Canção", slides: [{ text: "um" }], ends: { url: URL, at: 30, fade: 4 }, ...extra }];

test("the end is due when the song's media reaches its mark, playing", () => {
    const s = run([["audio.show", { url: URL, kind: "video" }], lyrics()]);
    assert.equal(endLayer(s), "audio");
    assert.equal(endDue(s, T0 + 29 * S), false);
    assert.equal(endDue(s, T0 + 30 * S), true);
    assert.deepEqual(endArgs(s), { ended: true, startedAt: T0, soundFade: 4000 });
    // Paused past the mark: not yet.
    const paused = applyOp(s, "transport", { layer: "audio", action: "pause" }, T0 + 31 * S);
    assert.equal(endDue(paused, T0 + 40 * S), false);
    // Another file playing, or none: never.
    assert.equal(endDue(run([["audio.show", { url: "keryx-media://outro.mp3" }], lyrics()]), T0 + 60 * S), false);
    assert.equal(endDue(run([lyrics()]), T0 + 60 * S), false);
    // No Fim: never.
    assert.equal(endDue(run([["audio.show", { url: URL }], lyrics({ ends: null })]), T0 + 60 * S), false);
    // A clip on the video channel ends the same way.
    assert.equal(endDue(run([["video.show", { kind: "video", url: URL }], lyrics()]), T0 + 31 * S), true);
});

test("songEnd: only a computer file with a mark; the fade 3 s by default, 0–10", () => {
    assert.deepEqual(songEnd({ audio_url: URL, end_at: 200 }), { url: URL, at: 200, fade: END_FADE });
    assert.deepEqual(songEnd({ audio_url: URL, end_at: 200, end_fade: 0 }), { url: URL, at: 200, fade: 0 });
    assert.equal(songEnd({ audio_url: URL, end_at: 200, end_fade: 30 }).fade, 10);
    assert.equal(songEnd({ audio_url: URL }), null);
    assert.equal(songEnd({ audio_url: URL, end_at: null }), null);
    assert.equal(songEnd({ end_at: 200 }), null);
    assert.equal(songEnd({ audio_url: "https://youtu.be/dQw4w9WgXcQ", end_at: 200 }), null);
});

test("songContent: the end, the follow's length and the beginning", () => {
    const song = { id: "s1", title: "Canção", lyrics: "um\n\ndois", audio_url: URL, end_at: 100, end_fade: 2, slides: [{ text: "um", start: 5 }, { text: "dois", start: 50 }] };
    const c = songContent(song);
    assert.deepEqual(c.ends, { url: URL, at: 100, fade: 2 });
    assert.equal(c.follow.length, 102, "as long as its end and its fade");
    assert.equal(c.introMode, "blank", "a synced song: only the background by default");
    assert.equal(songContent({ ...song, intro_mode: "title" }).introMode, "title");
    // No marks: no follow, so the church's beginning (stamped at send).
    const hand = songContent({ ...song, slides: [{ text: "um" }, { text: "dois" }], end_at: null });
    assert.equal(hand.introMode, undefined);
    assert.equal(hand.ends, undefined);
    const op = ["content.show", { ...hand, kind: "lyrics" }];
    assert.equal(withManualIntro(op[0], op[1], "title").introMode, "title");
    assert.equal(withManualIntro(op[0], op[1], ""), op[1], "the church's default: the first slide");
    assert.equal(withManualIntro("media.show", op[1], "title"), op[1]);
    assert.equal(withManualIntro(op[0], { ...op[1], ref: {} }, "title").introMode, undefined, "only a song");
    assert.equal(withManualIntro(op[0], c, "title"), c, "a synced song keeps its own");
});

test("endLength: the player's bar ends at the Fim of the song playing (owner 2026-11-12)", () => {
    const live = run([lyrics(), ["audio.show", { url: URL, title: "pb" }]]);
    assert.equal(endLength(live, live.audio), 30);
    assert.equal(endLength(live, { url: "keryx-media://outro.mp3" }), null, "another file: its own length");
    assert.equal(endLength(run([lyrics({ ends: undefined })]), live.audio), null, "no Fim");
    assert.equal(endLength(null, live.audio), null);
});

test("songContent carries the Fim the console forwards on save and on Desfazer (owner 2026-11-12)", () => {
    const song = { title: "Hino", audio_url: URL, lyrics: "um\n\ndois", slides: [{ text: "um", start: 5 }, { text: "dois", start: 12 }], end_at: "42.5", end_fade: 2 };
    const c = songContent(song, {}, []);
    assert.deepEqual(c.ends, { url: URL, at: 42.5, fade: 2 }, "a text end_at from the store reads as its number");
});

test("endBefore: the watcher arms only while the song is before its Fim (owner 2026-11-12)", () => {
    const live = run([lyrics(), ["audio.show", { url: URL, title: "pb" }]]);
    assert.equal(endBefore(live, T0 + 10 * S), true, "10 s in, the Fim at 30");
    assert.equal(endBefore(live, T0 + 31 * S), false, "past it");
    // Put back past the Fim (Desfazer of that end): never before it, so the watcher never arms.
    const late = run([lyrics(), ["audio.show", { url: URL, title: "pb", position: 31 }]]);
    assert.equal(endBefore(late, T0), false);
    assert.equal(endDue(late, T0), true, "due, but the watcher needs the crossing");
    assert.equal(endBefore(run([lyrics()]), T0), false, "nothing playing");
});

test("endKey: a new song, or its Fim moved while it plays, is watched anew (DEZ-273)", () => {
    const live = run([lyrics(), ["audio.show", { url: URL }]]);
    const key = endKey(live);
    assert.ok(key);
    assert.equal(endKey(applyOp(live, "content.goTo", { index: 0 }, T0 + S)), key, "the same song, the same Fim");
    assert.equal(endKey(applyOp(live, "content.update", { title: "Outra" }, T0 + S)), key);
    // Moved behind the playhead by a save (content.update keeps startedAt):
    // the watcher starts again and must see the song before the new mark.
    const moved = applyOp(live, "content.update", { ends: { url: URL, at: 12, fade: 4 } }, T0 + 20 * S);
    assert.notEqual(endKey(moved), key);
    assert.equal(endBefore(moved, T0 + 20 * S), false, "so it plays on");
    assert.equal(endKey(applyOp(live, "content.update", { ends: null }, T0 + S)), null);
    assert.equal(endKey(null), null);
});

// The console watches a copy up to 150 ms old: the operator may have sent the
// next song, which has a Fim of its own, before the clear arrives.
test("the Fim of a song that has already given way takes nothing off the next one", () => {
    const first = run([["audio.show", { url: URL }], lyrics()]);
    const clear = endArgs(first);
    const other = "keryx-media://outra.mp3";
    const next = run([["audio.show", { url: other }, T0 + 30 * S], ["content.show", { title: "Outra", slides: [{ text: "um" }], ends: { url: other, at: 200, fade: 4 } }, T0 + 30 * S]], first);
    assert.equal(applyOp(next, "clear", clear, T0 + 30 * S + 50), next);
    // The same song sent again starts again: its old Fim is not this one's.
    const again = run([["audio.show", { url: URL }, T0 + 30 * S], ["content.show", lyrics()[1], T0 + 30 * S]], first);
    assert.equal(applyOp(again, "clear", clear, T0 + 30 * S + 50), again);
    assert.deepEqual([applyOp(first, "clear", clear, T0 + 30 * S).content, applyOp(first, "clear", clear, T0 + 30 * S).audio], [null, null], "its own");
    // Moving the slide or saving the song keeps it the same song.
    assert.equal(applyOp(applyOp(first, "content.update", { title: "Canção (nova)" }, T0 + S), "clear", clear, T0 + 30 * S).content, null);
});

test("endMissed: a Fim crossed while the console was away is due when it opens (DEZ-356)", () => {
    const live = run([["audio.show", { url: URL }], lyrics()]);
    assert.equal(endMissed(live, T0 + 29 * S), false, "not there yet: the watcher arms");
    assert.equal(endMissed(live, T0 + 33 * S), true, "started before the mark, past it now");
    const tr = (args, at) => applyOp(live, "transport", { layer: "audio", ...args }, T0 + at * S);
    assert.equal(endMissed(tr({ action: "volume", volume: 0.4 }, 32), T0 + 33 * S), true);
    // Put past the mark by hand (a seek, the Desfazer of that end): it plays on.
    assert.equal(endMissed(tr({ action: "seek", time: 31 }, 5), T0 + 33 * S), false);
    assert.equal(endMissed(tr({ action: "pause" }, 20), T0 + 33 * S), false, "paused");
    assert.equal(endMissed(run([lyrics()]), T0 + 33 * S), false, "nothing playing");
    assert.equal(endMissed(null, T0), false);
});

test("endGain: full before the Fim, down over the fade, silent after (owner 2026-11-12)", async () => {
    const { endGain } = await import("./songEnd.js");
    assert.equal(endGain(10, 30, 4), 1);
    assert.equal(endGain(30, 30, 4), 1);
    assert.equal(endGain(32, 30, 4), 0.125, "half the fade: the cube, an eighth of the level");
    assert.equal(endGain(33, 30, 4), 0.015625);
    assert.equal(endGain(34, 30, 4), 0);
    assert.equal(endGain(40, 30, 4), 0);
    assert.equal(endGain(30, 30, 0), 0, "no fade: silent at the Fim");
    assert.equal(endGain(29.99, 30, 0), 1);
});

test("the Início: songStart clamps it, songContent carries it, startFrom/startArgs/fromOp keep the player after it (2026-11-28)", async () => {
    const { songStart } = await import("./content.js");
    const { startFrom, startArgs, fromOp, START_FADE_MS } = await import("./songEnd.js");
    const song = { id: "s1", title: "Canção", lyrics: "um\n\ndois", audio_url: URL, start_at: 4.5, slides: [{ text: "um", start: 8 }, { text: "dois", start: 50 }] };
    assert.deepEqual(songStart(song), { url: URL, at: 4.5 });
    assert.deepEqual(songStart({ ...song, start_at: "4.5" }), { url: URL, at: 4.5 }, "stored as text");
    assert.equal(songStart({ ...song, start_at: 20 }).at, 8, "never past the first marked slide");
    assert.equal(songStart({ ...song, start_at: 20, follow_mode: "off" }).at, 20, "not by the marks: only the Fim holds it");
    assert.equal(songStart({ ...song, start_at: 200, end_at: 100, follow_mode: "off" }).at, 99.9, "a tenth before the Fim");
    for (const v of [null, "", 0, -1, "x"]) assert.equal(songStart({ ...song, start_at: v }), null);
    assert.equal(songStart({ ...song, audio_url: "" }), null);
    assert.equal(songStart({ ...song, audio_url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ" }), null, "never a YouTube link");
    // songContent: the starts, the slides before the first mark from the Início, the intro.
    const c = songContent({ ...song, slides: [{ text: "um" }, { text: "dois", start: 50 }] });
    assert.deepEqual(c.starts, { url: URL, at: 4.5 });
    assert.equal(c.slides[0].start, 4.5, "an unmarked first slide comes in at the Início");
    assert.equal(c.introMode, "slide", "under half a second from the first slide: no introduction");
    assert.equal(songContent(song).introMode, "blank");
    assert.equal(songContent({ ...song, start_at: null }).starts, undefined);
    // On air: the bar counts from it; the ops never go before it.
    const live = { content: { starts: { url: URL, at: 4.5 } } };
    assert.equal(startFrom(live, { url: URL }), 4.5);
    assert.equal(startFrom(live, { url: "keryx-media://other.mp3" }), 0);
    assert.equal(startFrom({ content: null }, { url: URL }), 0);
    assert.deepEqual(startArgs({ url: URL, at: 4.5 }, URL), { position: 4.5, fadeIn: START_FADE_MS });
    assert.deepEqual(startArgs({ url: URL, at: 4.5 }, "keryx-media://v.mp4"), {});
    assert.deepEqual(startArgs(null, URL), {});
    assert.deepEqual(fromOp(["transport", { layer: "audio", action: "seek", time: 0 }], 4.5), ["transport", { layer: "audio", action: "seek", time: 4.5 }], "⏮ goes to the Início");
    assert.equal(fromOp(["transport", { layer: "audio", action: "seek", time: 30 }], 4.5)[1].time, 30);
    const pause = ["transport", { layer: "audio", action: "pause" }];
    assert.equal(fromOp(pause, 4.5), pause);
    assert.equal(fromOp(null, 4.5), null);
    const seek0 = ["transport", { layer: "audio", action: "seek", time: 0 }];
    assert.equal(fromOp(seek0, 0), seek0, "no Início: as it was");
});
