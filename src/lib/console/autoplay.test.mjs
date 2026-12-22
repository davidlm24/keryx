import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { applyOp, emptyState, restoreState } from "../../../shared/live-state.mjs";
import { newNotice } from "./notice.js";
import { noticeItem } from "./setlist.js";
import {
    endChoice, endActionOf, gapOf, gapLabel, pauseWord, hasSound, endsByItself, itemEnded, nextPlayable, shouldAdvance, newOnAir, END_ACTIONS, END_LABEL, END_ICON, countdownSay,
    watchStep, FRESH_MS, AWAY_MS, itemSong, itemEndsAlone, listsOn, songAsSent, onClock, waitStep, waitOver, coverOn, putOver, heldSay, noted, takenOff, AUTOPLAY_SAY,
} from "./autoplay.js";
import { songForTake } from "./mediaTakes.js";
import { undoEndOps } from "./restore.js";
import { sendOps } from "./sendChain.js";
import { stageFromMedia, stageFromPassage, stageFromPiece, stageFromSong, stageOp } from "./stage.js";
import { applyBatch } from "../../../shared/live-batch.mjs";
import { shift } from "../../../electron/liveClock.cjs";

const T0 = 1_000_000;
const run = (ops, state = emptyState(T0)) => ops.reduce((s, [op, args, now = T0]) => applyOp(s, op, args, now), state);
const onAir = (itemId, at = T0) => ["session.item", { itemId, index: 0 }, at];

test("what an item does at its end: its choice while the switch is on", () => {
    assert.deepEqual(END_ACTIONS, ["next", "loop", "stop"]);
    assert.equal(endChoice({}), "next", "empty = next (the owner's mark: every item goes on)");
    assert.equal(endChoice({ end_action: "", autoAdvance: true }), "next", "the old autoAdvance reads as next");
    assert.equal(endChoice({ end_action: "loop" }), "loop");
    assert.equal(endChoice({ end_action: "nope" }), "next");
    assert.equal(endActionOf({ end_action: "loop" }, { autoplay: true }), "loop");
    assert.equal(endActionOf({}, { autoplay: false }), "stop", "switch off: the Setlist waits");
    assert.equal(endActionOf({}, null), "stop");
    assert.equal(END_LABEL.next, "Ir para o próximo");
    assert.equal(END_ICON.loop, "refresh");
});

test("the pause: the culto's, else the church's, else 5 s", () => {
    assert.equal(gapOf({ autoplay_gap: 3 }, { autoplay_gap: 10 }), 3);
    assert.equal(gapOf({ autoplay_gap: 0 }, { autoplay_gap: 10 }), 0, "Sem pausa is a choice");
    assert.equal(gapOf({ autoplay_gap: null }, { autoplay_gap: 10 }), 10);
    assert.equal(gapOf({}, {}), 5);
    assert.equal(gapOf({ autoplay_gap: 7 }, { autoplay_gap: 4 }), 5, "only 0, 3, 5, 10");
    assert.equal(gapLabel(0), "Sem pausa");
    assert.equal(gapLabel(5), "5 s");
    assert.equal(pauseWord(5), "5s");
    assert.equal(pauseWord(0), "0s");
    assert.equal(pauseWord(null), "0s");
    assert.equal(countdownSay("Abertura", 5), "Próximo em 5 s: Abertura");
});

test("sound and duration: what the menu says and what the projector must hear", () => {
    assert.equal(hasSound({ type: "VIDEO" }), true);
    assert.equal(hasSound({ type: "AUDIO" }), true);
    assert.equal(hasSound({ type: "SONG" }, { audio_url: "keryx-media://pb.mp3" }), true);
    assert.equal(hasSound({ type: "SONG" }, {}), false);
    assert.equal(hasSound({ type: "TEXT" }), false);
    assert.equal(endsByItself({ type: "VIDEO" }), true);
    assert.equal(endsByItself({ type: "TEXT", duration: 0 }), false, "Sem duração");
    assert.equal(endsByItself({ type: "TEXT", duration: 60 }), true);
    assert.equal(endsByItself({ type: "SONG", duration: 0 }, { slides: [{ text: "a", start: 3 }] }), true, "letra automática");
    for (const slides of ["texto", {}, 5, [null]]) assert.equal(endsByItself({ type: "SONG", duration: 0 }, { slides }), false, "slides out of shape (DEZ-266)");
});

test("a video ends when its output says so; Parar and Esc are not an end", () => {
    const item = { id: "i1", type: "VIDEO", contentId: "m1" };
    const live = run([["media.show", { kind: "video", url: "keryx-media://a.mp4", id: "m1" }, T0], onAir("i1")]);
    assert.equal(itemEnded({ live, item, now: T0 + 1000 }), false);
    const ended = applyOp(live, "media.clear", { ended: true }, T0 + 9000);
    assert.equal(itemEnded({ live: ended, item, now: T0 + 9000 }), true);
    assert.equal(itemEnded({ live: applyOp(live, "media.clear", {}, T0 + 9000), item, now: T0 + 9000 }), false, "Parar");
    assert.equal(itemEnded({ live: applyOp(live, "clear", {}, T0 + 9000), item, now: T0 + 9000 }), false, "Esc");
    // An `ended` from before this item went on air is another one's.
    const before = run([["media.show", { kind: "video", url: "keryx-media://a.mp4", id: "m1" }, T0], ["media.clear", { ended: true }, T0 + 1], ["media.show", { kind: "video", url: "keryx-media://a.mp4", id: "m1" }, T0 + 2], onAir("i1", T0 + 2)]);
    assert.equal(itemEnded({ live: before, item, now: T0 + 3 }), false);
    // Another Setlist item on air: not this one's end.
    assert.equal(itemEnded({ live: ended, item: { ...item, id: "i2" }, now: T0 + 9000 }), false);
});

test("an audio file: its report, else played to its length (the item's or the reported one)", () => {
    const item = { id: "i1", type: "AUDIO", contentId: "a1" };
    const live = run([["audio.show", { url: "keryx-media://a.mp3", id: "a1" }, T0], onAir("i1")]);
    assert.equal(itemEnded({ live, item, now: T0 + 60_000 }), false, "no length known");
    const reported = (layer, url) => (layer === "audio" && url === "keryx-media://a.mp3" ? 30 : null);
    assert.equal(itemEnded({ live, item, now: T0 + 29_000, reported }), false);
    assert.equal(itemEnded({ live, item, now: T0 + 29_800, reported }), true, "a quarter of a second of slack");
    assert.equal(itemEnded({ live: applyOp(live, "audio.ended", { url: "keryx-media://a.mp3" }, T0 + 5), item, now: T0 + 5 }), true);
    const own = run([["audio.show", { url: "keryx-media://a.mp3", id: "a1", duration: 10 }, T0], onAir("i1")]);
    assert.equal(itemEnded({ live: own, item, now: T0 + 10_000 }), true);
    // Paused before the end: not ended.
    const paused = applyOp(own, "transport", { layer: "audio", action: "pause" }, T0 + 2000);
    assert.equal(itemEnded({ live: paused, item, now: T0 + 60_000 }), false);
});

test("a song: its playback's end; without media, its duration while on air", () => {
    const song = { id: "s1", audio_url: "keryx-media://pb.mp3" };
    const item = { id: "i1", type: "SONG", contentId: "s1", duration: 240 };
    const lyrics = ["content.show", { kind: "lyrics", title: "Canção", slides: [{ text: "um" }], ref: { songId: "s1", serviceItemId: "i1" } }, T0];
    const live = run([lyrics, ["audio.show", { url: song.audio_url, duration: 200 }, T0], onAir("i1")]);
    assert.equal(itemEnded({ live, item, song, now: T0 + 199_000 }), false);
    assert.equal(itemEnded({ live, item, song, now: T0 + 200_000 }), true, "the playback, not the item's 4:00");
    const gone = applyOp(live, "audio.clear", {}, T0 + 5);
    assert.equal(itemEnded({ live: gone, item, song, now: T0 + 300_000 }), false, "its music stopped by hand");
    const plain = run([lyrics, onAir("i1")]);
    assert.equal(itemEnded({ live: plain, item, song: {}, now: T0 + 239_000 }), false);
    assert.equal(itemEnded({ live: plain, item, song: {}, now: T0 + 240_000 }), true);
    assert.equal(itemEnded({ live: applyOp(plain, "clear", {}, T0 + 5), item, song: {}, now: T0 + 500_000 }), false, "after Esc it is only the last one sent");
    assert.equal(itemEnded({ live: plain, item: { ...item, duration: 0 }, song: {}, now: T0 + 10e6 }), false, "no duration, never");
});

test("a song on another version of its playback ends when THAT file does (DEZ-004)", () => {
    const G = "keryx-media://g.mp3", A = "keryx-media://a.mp3";
    const media = [{ id: "m1", type: "audio", file_url: G, take_id: "g", takes: [{ id: "g", key: "G", file_url: G }, { id: "a", key: "A", file_url: A }] }];
    const songs = [{ id: "s1", audio_url: G }];
    const item = { id: "i1", type: "SONG", contentId: "s1", take_id: "a" };
    const live = { session: { itemId: "i1", itemAt: 1000 }, content: { ref: { songId: "s1" } }, ended: { url: A, at: 5000 } };
    assert.equal(itemEnded({ live, item, now: 6000, song: itemSong(item, { songs, media, live }) }), true);
    // The choice changed while it plays: on air it keeps what it started with.
    const changed = { ...item, take_id: "" };
    assert.equal(itemEnded({ live, item: changed, now: 6000, song: itemSong(changed, { songs, media, live }) }), true);
    const other = { ...live, ended: { url: "keryx-media://outra.mp3", at: 5000 } };
    assert.equal(itemEnded({ live: other, item, now: 6000, song: itemSong(item, { songs, media, live: other }) }), false);
    assert.equal(itemSong({ ...item, take_id: "" }, { songs, media, live: null }), songs[0]);
    assert.equal(itemSong({ type: "VIDEO", contentId: "m1" }, { songs, media }), null);
});

test("a song on air without its playback (the file is not here) ends by its duration, never waits for the file", () => {
    const song = { id: "s1", audio_url: "keryx-media://pb.mp3", mediaMissing: true };
    const item = { id: "i1", type: "SONG", contentId: "s1", duration: 240 };
    const live = run([["content.show", { kind: "lyrics", title: "Canção", slides: [{ text: "um" }], ref: { songId: "s1", serviceItemId: "i1" } }, T0], onAir("i1")]);
    assert.equal(itemEnded({ live, item, song, now: T0 + 239_000 }), false);
    assert.equal(itemEnded({ live, item, song, now: T0 + 240_000 }), true, "DEZ-131: it used to wait for ever");
    assert.equal(endsByItself({ ...item, duration: 0 }, song), false, "no file and no duration: said in the row's menu");
    assert.equal(hasSound(item, song), false);
    assert.equal(hasSound(item, { ...song, mediaMissing: false }), true);
});

test("its playback arrives while the lyrics are on air: still its duration, as it was sent", () => {
    const song = { id: "s1", audio_url: "keryx-media://pb.mp3", mediaMissing: true, mediaSyncing: true };
    const item = { id: "i1", type: "SONG", contentId: "s1", duration: 240 };
    const live = run([["content.show", { kind: "lyrics", title: "Canção", slides: [{ text: "um" }], ref: { songId: "s1", serviceItemId: "i1" } }, T0], onAir("i1")]);
    const here = { ...song, mediaMissing: false, mediaSyncing: false };
    assert.equal(itemEnded({ live, item, song: here, now: T0 + 10e6 }), false, "the file, which is not playing, would hold the Setlist");
    assert.equal(itemEnded({ live, item, song: songAsSent(here, true), now: T0 + 240_000 }), true);
    // Sent with it: gone from the disk meanwhile, it is still what ends the item.
    assert.equal(itemEnded({ live, item, song: songAsSent(song, false), now: T0 + 240_000 }), false);
    assert.equal(songAsSent(song, true), song);
    assert.equal(songAsSent(null, false), null);
});

test("an item that picked another version ends with that file, or by its duration with that one missing", () => {
    const row = { id: "m1", type: "audio", file_url: "keryx-media://g.mp3", missing: false, take_id: "g", takes: [{ id: "g", key: "G", file_url: "keryx-media://g.mp3", missing: false }, { id: "a", key: "A", file_url: "keryx-media://a.mp3", missing: false }] };
    const song = { id: "s1", audio_url: "keryx-media://g.mp3", mediaMissing: false };
    const item = { id: "i1", type: "SONG", contentId: "s1", take_id: "a", duration: 240 };
    const lyrics = ["content.show", { kind: "lyrics", title: "Canção", slides: [{ text: "um" }], ref: { songId: "s1", serviceItemId: "i1" } }, T0];
    const live = applyOp(run([["audio.show", { url: "keryx-media://a.mp3", kind: "audio" }, T0], lyrics, onAir("i1")]), "audio.ended", { url: "keryx-media://a.mp3" }, T0 + 200_000);
    assert.equal(itemEnded({ live, item, song: songForTake(song, row, item.take_id), now: T0 + 200_100 }), true);
    const gone = { ...row, takes: [row.takes[0], { ...row.takes[1], missing: true }] };
    assert.equal(itemEnded({ live: run([lyrics, onAir("i1")]), item, song: songForTake(song, gone, item.take_id), now: T0 + 240_000 }), true);
});

test("the menu's Sem duração goes by the item's own version, in the console and in a detached Setlist alike", () => {
    const G = "keryx-media://g.mp3", A = "keryx-media://a.mp3";
    const rows = (gGone, aGone) => [{ id: "m1", type: "audio", file_url: G, missing: gGone, take_id: "g", takes: [{ id: "g", key: "G", file_url: G, missing: gGone }, { id: "a", key: "A", file_url: A, missing: aGone }] }];
    const songs = (gone) => [{ id: "s1", audio_url: G, mediaMissing: gone }];
    const item = { id: "i1", type: "SONG", contentId: "s1", take_id: "a", duration: 0 };
    assert.equal(itemEndsAlone(item, { songs: songs(false), media: rows(false, true) }), false, "its version is not here: it goes with the lyrics alone and never ends");
    assert.equal(itemEndsAlone(item, { songs: songs(true), media: rows(true, false) }), true, "its version is here, the default is not");
    assert.equal(itemEndsAlone({ ...item, take_id: "" }, { songs: songs(false), media: rows(false, true) }), true);
    assert.equal(itemEndsAlone({ type: "VIDEO", contentId: "v" }, {}), true);
    assert.equal(itemEndsAlone({ type: "TEXT", duration: 0 }, {}), false);
    for (const host of ["../../pages/Console.jsx", "../../components/console/PanelPage.jsx"]) {
        const text = readFileSync(new URL(host, import.meta.url), "utf8");
        assert.match(text, /itemEndsAlone\(/, host);
        assert.doesNotMatch(text, /endsByItself/, `${host} judges it on its own`);
    }
});

test("text, Bíblia and a timer: their duration; a picture list past its last picture", () => {
    const text = { id: "t1", type: "TEXT", duration: 60 };
    const live = run([["content.show", { kind: "text", title: "Oração", slides: [{ text: "Oremos" }], ref: { serviceItemId: "t1" } }, T0], onAir("t1")]);
    assert.equal(itemEnded({ live, item: text, now: T0 + 59_999 }), false);
    assert.equal(itemEnded({ live, item: text, now: T0 + 60_000 }), true);
    const timer = { id: "k1", type: "TIMER", duration: 300 };
    const t = run([["tool.show", { mode: "timer", durationMs: 300_000 }, T0], onAir("k1")]);
    assert.equal(itemEnded({ live: t, item: timer, now: T0 + 300_000 }), true);
    const pic = { id: "p1", type: "IMAGE", contentId: "b", duration: 0 };
    const list = run([["media.playlist", { items: [{ kind: "image", url: "keryx-media://a.jpg", id: "a" }, { kind: "image", url: "keryx-media://b.jpg", id: "b" }], index: 1 }, T0], onAir("p1")]);
    assert.equal(itemEnded({ live: applyOp(list, "media.advance", { fromIndex: 1 }, T0 + 5), item: pic, now: T0 + 5 }), true);
});

test("the next one skips sections and disabled items; none after the last", () => {
    const items = [{ id: "a" }, { id: "s", type: "SECTION" }, { id: "b", enabled: false }, { id: "c" }];
    assert.equal(nextPlayable(items, "a").id, "c");
    assert.equal(nextPlayable(items, "c"), null);
    assert.equal(nextPlayable(items, "x"), null);
    assert.equal(nextPlayable(items, "b").id, "c", "from a disabled item sent by hand");
});

test("when it may move on: never locked, never with the projector closed on a sound", () => {
    assert.deepEqual(shouldAdvance({}), { ok: true, why: null });
    assert.deepEqual(shouldAdvance({ locked: true, projectorOpen: false, hasSound: true }), { ok: false, why: "locked" });
    assert.deepEqual(shouldAdvance({ projectorOpen: false, hasSound: true }), { ok: false, why: "projector" });
    assert.deepEqual(shouldAdvance({ projectorOpen: false, hasSound: false }), { ok: true, why: null }, "a text needs no ears");
});

test("a countdown gives way to something new on air, never to what leaves", () => {
    const live = run([["media.show", { kind: "video", url: "keryx-media://a.mp4", id: "m1" }, T0], onAir("i1")]);
    const cleared = applyOp(live, "media.clear", { ended: true }, T0 + 4000);
    assert.equal(newOnAir(cleared, T0 + 4000), false, "the ended video leaving");
    assert.equal(newOnAir(applyOp(cleared, "content.show", { kind: "text", title: "x", slides: [{ text: "x" }] }, T0 + 5000), T0 + 4000), true, "a send by hand");
    assert.equal(newOnAir(applyOp(cleared, "session.item", { itemId: "i2" }, T0 + 5000), T0 + 4000), true);
    assert.equal(newOnAir(null, 0), false);
});

test("a song's Fim is an end: the Autoplay goes on (2026-11-12)", () => {
    const song = { id: "s1", audio_url: "keryx-media://pb.mp3" };
    const item = { id: "i1", type: "SONG", contentId: "s1" };
    const lyrics = ["content.show", { kind: "lyrics", title: "Canção", slides: [{ text: "um" }], ends: { url: song.audio_url, at: 180, fade: 3 }, ref: { songId: "s1" } }, T0];
    const live = run([["audio.show", { url: song.audio_url, kind: "video" }, T0], lyrics, onAir("i1")]);
    assert.equal(itemEnded({ live, item, song, now: T0 + 170_000 }), false);
    const ended = applyOp(live, "clear", { ended: true, soundFade: 3000 }, T0 + 180_000);
    assert.equal(itemEnded({ live: ended, item, song, now: T0 + 181_000 }), true);
    // Esc at the same moment is not.
    assert.equal(itemEnded({ live: applyOp(live, "clear", { fade: 300 }, T0 + 180_000), item, song, now: T0 + 181_000 }), false);
});

test("after a normal start the item found on air waits for the operator (DEZ-002)", () => {
    const DAY = 86_400_000;
    const bible = { id: "i1", type: "BIBLE", contentId: "p1", duration: 60 };
    const passage = run([["content.show", { kind: "bible", title: "João 3", slides: [{ text: "v. 16" }], ref: { passageId: "p1", serviceItemId: "i1" } }, T0], onAir("i1")]);
    const saved = (live, at, o) => restoreState(JSON.parse(JSON.stringify(live)), at, o);
    const back = saved(passage, T0 + DAY);
    assert.equal(back.screen, "black");
    assert.equal(back.session.itemId, "i1", "the place in the Setlist is kept");
    assert.equal(itemEnded({ live: back, item: bible, now: T0 + DAY }), false, "a day later");
    const soon = saved(passage, T0 + 30_000);
    assert.equal(itemEnded({ live: soon, item: bible, now: T0 + 61_000 }), false, "nor when its minute runs out after opening");
    // A timer and a song with no media end by their duration too.
    const timer = saved(run([["tool.show", { mode: "timer", durationMs: 60_000 }, T0], onAir("k1")]), T0 + DAY);
    assert.equal(itemEnded({ live: timer, item: { id: "k1", type: "TIMER", duration: 60 }, now: T0 + DAY }), false);
    const plain = saved(run([["content.show", { kind: "lyrics", title: "Canção", slides: [{ text: "um" }], ref: { songId: "s1", serviceItemId: "i2" } }, T0], onAir("i2")]), T0 + DAY);
    assert.equal(itemEnded({ live: plain, item: { id: "i2", type: "SONG", contentId: "s1", duration: 240 }, song: {}, now: T0 + DAY }), false);
    // Sent again by the operator, it counts again.
    const again = applyOp(back, "session.item", { itemId: "i1", index: 0 }, T0 + DAY + 1000);
    assert.equal(itemEnded({ live: again, item: bible, now: T0 + DAY + 61_000 }), true);
    // After a crash the screens come back lit and the Setlist goes on.
    assert.equal(itemEnded({ live: saved(passage, T0 + 40_000, { afterCrash: true }), item: bible, now: T0 + 60_000 }), true);
    // A playback put to play again by the operator still ends by itself.
    const song = { id: "s1", audio_url: "keryx-media://pb.mp3" };
    const item = { id: "i3", type: "SONG", contentId: "s1", duration: 240 };
    let sung = saved(run([["audio.show", { url: song.audio_url, duration: 200 }, T0], ["content.show", { kind: "lyrics", title: "Canção", slides: [{ text: "um" }], ref: { songId: "s1", serviceItemId: "i3" } }, T0], onAir("i3")]), T0 + DAY);
    assert.equal(itemEnded({ live: sung, item, song, now: T0 + DAY + 500_000 }), false, "paused");
    sung = applyOp(sung, "transport", { layer: "audio", action: "play" }, T0 + DAY);
    assert.equal(itemEnded({ live: sung, item, song, now: T0 + DAY + 201_000 }), true);
});

// The console's watcher over a stretch of time: a step every 250 ms from
// `from` to `to`. `at(now)` gives { live, item } then; what it did, in order.
const TICK = 250;
function watched(at, from, to, { watch = null, fresh = false, song = null, reported = null } = {}) {
    const did = [];
    for (let now = from; now <= to; now += TICK) {
        const here = at(now);
        const r = watchStep(watch, { ...here, now, song: typeof song === "function" ? song(here.live, here.item) : song, reported, fresh: fresh && now - from < FRESH_MS });
        watch = r.watch;
        if (r.act) did.push(["act", now - T0]);
        if (r.late) did.push(["late", now - T0]);
    }
    return { did, watch };
}
const MIN = 60_000;
const bible = { id: "i1", type: "BIBLE", contentId: "p1", duration: 60 };
const passageOn = (at = T0, itemId = "i1") => run([["content.show", { kind: "bible", title: "João 3", slides: [{ text: "v. 16" }], ref: { passageId: "p1", ...(itemId ? { serviceItemId: itemId } : {}) } }, at], ...(itemId ? [onAir(itemId, at)] : [])]);
const verse = (at) => ["content.show", { kind: "bible", title: "Salmos 23", slides: [{ text: "v. 1" }], ref: { book: 19 } }, at];
const clip = { id: "v1", type: "VIDEO", contentId: "m1" };
const clipOn = run([["media.show", { kind: "video", url: "keryx-media://a.mp4", id: "m1" }, T0], onAir("v1")]);

test("an end counts only when it happens while the console watches (DEZ-270)", () => {
    const live = passageOn();
    const steady = (item) => () => ({ live, item });
    assert.deepEqual(watched(steady(bible), T0, T0 + 3 * MIN).did, [["act", MIN]], "crossed while watching: once");
    // Autoplay turned on 20 minutes into a passage of 60 s: it says so, once, and waits.
    assert.deepEqual(watched(steady(bible), T0 + 20 * MIN, T0 + 22 * MIN).did, [["late", 20 * MIN]]);
    // On in time, it goes on as always.
    assert.deepEqual(watched(steady(bible), T0 + 30_000, T0 + 2 * MIN).did, [["act", MIN]]);
    // The length shortened under what has already gone by (a planner on another computer)…
    const long = { ...bible, duration: 1800 };
    const at = (now) => ({ live, item: now < T0 + 20 * MIN ? long : now < T0 + 21 * MIN ? { ...bible, duration: 600 } : { ...bible, duration: 1320 } });
    assert.deepEqual(watched(at, T0, T0 + 24 * MIN).did, [["late", 20 * MIN], ["act", 22 * MIN]], "… and lengthened again: it ends there");
    // No duration, then one typed: the same.
    assert.deepEqual(watched((now) => ({ live, item: { ...bible, duration: now < T0 + 5 * MIN ? 0 : 60 } }), T0, T0 + 6 * MIN).did, [["late", 5 * MIN]]);
});

test("an old end is never new again: the console reloaded, Autoplay turned on later (DEZ-354)", () => {
    const ended = applyOp(clipOn, "media.clear", { ended: true }, T0 + MIN);
    const over = applyOp(ended, ...verse(T0 + MIN + 2000));
    const still = (live, item = clip) => () => ({ live, item });
    // The page reloaded 20 minutes later, a verse on air; and after an Esc, nothing.
    for (const live of [over, applyOp(over, "clear", {}, T0 + 2 * MIN)]) {
        assert.deepEqual(watched(still(live), T0 + 21 * MIN, T0 + 22 * MIN, { fresh: true }).did, []);
        assert.deepEqual(watched(still(live), T0 + 21 * MIN, T0 + 22 * MIN).did, []);
    }
    // An audio played out, still in its layer.
    const song = { id: "a1", type: "AUDIO", contentId: "m2" };
    const audio = run([["audio.show", { url: "keryx-media://b.mp3", id: "m2", duration: 30 }, T0], onAir("a1")]);
    assert.deepEqual(watched(still(audio, song), T0, T0 + MIN).did, [["act", 30_000 - TICK]]);
    assert.deepEqual(watched(still(audio, song), T0 + 20 * MIN, T0 + 21 * MIN).did, [["late", 20 * MIN]]);
    const out = applyOp(audio, "audio.ended", { url: "keryx-media://b.mp3" }, T0 + 30_000);
    assert.deepEqual(watched(still(out, song), T0 + 20 * MIN, T0 + 21 * MIN).did, [["late", 20 * MIN]]);
    // An end of a moment ago, while the page was reloading, still moves on…
    assert.deepEqual(watched(still(ended), T0 + MIN + 2000, T0 + 2 * MIN, { fresh: true }).did, [["act", MIN + 2000]]);
    // … not with something newer on air, nor when the switch is what was turned on.
    assert.deepEqual(watched(still(over), T0 + MIN + 3000, T0 + 2 * MIN, { fresh: true }).did, []);
    assert.deepEqual(watched(still(ended), T0 + MIN + 2000, T0 + 2 * MIN).did, []);
    // Sent right over the end, before the console looked: it stays, also once it leaves the screens.
    const put = applyOp(ended, ...verse(T0 + MIN + 50));
    const gone = applyOp(put, "clear", {}, T0 + 2 * MIN);
    assert.deepEqual(watched((now) => ({ live: now <= T0 + MIN ? clipOn : now < T0 + 2 * MIN ? put : gone, item: clip }), T0, T0 + 3 * MIN).did, []);
});

test("what is sent while watching is watched from there: a new item, the same one again, the training left", () => {
    const text = { id: "t1", type: "TEXT", duration: 90 };
    const first = passageOn();
    const second = run([["content.show", { kind: "text", title: "Oração", slides: [{ text: "Oremos" }], ref: { serviceItemId: "t1" } }, T0 + 30_100], onAir("t1", T0 + 30_100)], first);
    assert.deepEqual(watched((now) => (now < T0 + 30_100 ? { live: first, item: bible } : { live: second, item: text }), T0, T0 + 4 * MIN).did, [["act", 120_250]]);
    // A loop: the item sent again at its end is a new watch.
    const again = passageOn(T0 + MIN);
    assert.deepEqual(watched((now) => ({ live: now <= T0 + MIN ? first : again, item: bible }), T0, T0 + 3 * MIN).did, [["act", MIN], ["act", 2 * MIN]]);
    // The training sent another item; back on the real air, the passage's end went by meanwhile.
    assert.deepEqual(watched((now) => (now > T0 + 30_000 && now < T0 + 90_000 ? { live: second, item: { ...text, duration: 600 } } : { live: first, item: bible }), T0, T0 + 3 * MIN).did, [["late", 90_000]]);
});

test("back from the training, or from a PC that slept, an end nobody saw moves nothing (DEZ-354)", () => {
    // In the training the operator tried a verse; the real video ended meanwhile, the session is the same.
    const copy = applyOp(clipOn, ...verse(T0 + 20_000));
    const over = applyOp(clipOn, "media.clear", { ended: true }, T0 + MIN);
    const inTraining = (now) => now >= T0 + 10_000 && now < T0 + 10 * MIN;
    let watch = null;
    const did = [];
    for (let now = T0; now <= T0 + 12 * MIN; now += TICK) {
        const live = !inTraining(now) ? (now < T0 + MIN ? clipOn : over) : now < T0 + 20_000 ? clipOn : copy;
        const r = watchStep(watch, { live, item: clip, now, training: inTraining(now) });
        watch = r.watch;
        if (r.act || r.late) did.push(now - T0);
    }
    assert.deepEqual(did, []);
    // Slept a night with a passage on air: it waits, and says so once.
    const live = passageOn();
    const before = watched(() => ({ live, item: bible }), T0, T0 + 30_000);
    assert.deepEqual(watched(() => ({ live, item: bible }), T0 + 480 * MIN, T0 + 481 * MIN, before).did, [["late", 480 * MIN]]);
    // A video: its file ends for good once the PC is back, and that is no news either.
    const seen = watched(() => ({ live: clipOn, item: clip }), T0, T0 + 30_000, { reported: () => 60 });
    const back = T0 + 480 * MIN;
    const out = applyOp(clipOn, "media.clear", { ended: true }, back + 1000);
    assert.deepEqual(watched((now) => ({ live: now < back + 1000 ? clipOn : out, item: clip }), back, back + MIN, { ...seen, reported: () => 60 }).did, [["late", 480 * MIN]]);
    // Not at its end yet, it goes on; and a console busy for a moment missed nothing.
    const long = { ...bible, duration: 600 };
    const half = watched(() => ({ live, item: long }), T0, T0 + MIN);
    assert.deepEqual(watched(() => ({ live, item: long }), T0 + 5 * MIN, T0 + 12 * MIN, half).did, [["act", 10 * MIN]]);
    assert.deepEqual(watched(() => ({ live, item: bible }), T0 + 30_000 + AWAY_MS, T0 + 4 * MIN, before).did, [["act", 30_000 + AWAY_MS]]);
});

test("a timer or an aviso over \"Tocar todos\" ends by its own time", () => {
    const pics = ["media.playlist", { items: [{ kind: "image", url: "keryx-media://a.jpg", id: "a" }, { kind: "image", url: "keryx-media://b.jpg", id: "b" }] }, T0];
    const timer = run([pics, ["tool.show", { mode: "timer", durationMs: 60_000 }, T0], onAir("k1")]);
    assert.ok(timer.media, "the pictures go on under it");
    assert.deepEqual(watched(() => ({ live: timer, item: { id: "k1", type: "TIMER", duration: 60 } }), T0, T0 + 2 * MIN).did, [["act", MIN]]);
    const told = run([pics, ["communication.show", { item: { id: "c1", title: "Retiro" } }, T0], onAir("n1")]);
    assert.deepEqual(watched(() => ({ live: told, item: { id: "n1", type: "ANNOUNCEMENT", contentId: "c1", duration: 60 } }), T0, T0 + 2 * MIN).did, [["act", MIN]]);
    // The picture itself, in its turn of the list: the list's end counts.
    const inTurn = run([["media.show", { kind: "image", url: "keryx-media://a.jpg", id: "a" }, T0], onAir("p1"), pics]);
    assert.deepEqual(watched(() => ({ live: inTurn, item: { id: "p1", type: "IMAGE", contentId: "a", duration: 60 } }), T0, T0 + 2 * MIN).did, []);
});

// Esc by mistake over a timer or an aviso that counts, and Desfazer once its
// time is over: it comes back with the time it had, and what goes up again
// under it or beside it in the same change was not sent now.
test("put back by Desfazer past its end, with something under it: the Setlist goes on", () => {
    const esc = T0 + 56_000;
    const again = T0 + 62_000;
    const song = ["content.show", { kind: "lyrics", title: "Canção", slides: [{ text: "um" }], ref: { songId: "s1" } }, T0 - MIN];
    const picture = ["media.show", { kind: "image", url: "keryx-media://f.jpg", id: "m9" }, T0 - MIN];
    const music = ["audio.show", { url: "keryx-media://a.mp3" }, T0 - MIN];
    const tracks = ["audio.playlist", { items: [{ url: "keryx-media://1.mp3", kind: "audio" }, { url: "keryx-media://2.mp3", kind: "audio" }] }, T0 - MIN];
    const timer = [["tool.show", { mode: "timer", durationMs: MIN }, T0], { id: "k1", type: "TIMER", duration: 60 }];
    const row = { ...newNotice("timer"), id: "c1", duration: 60 };
    const aviso = [["communication.show", { item: row }, T0], { id: "k1", ...noticeItem(row) }];
    for (const [show, item] of [timer, aviso]) {
        for (const [name, under] of Object.entries({ nothing: [], song: [song], picture: [picture], music: [music], list: [tracks], all: [song, music, picture] })) {
            const on = run([...under, show, onAir("k1")]);
            const off = applyOp(on, "clear", {}, esc);
            const back = applyBatch(applyOp, off, undoEndOps(on, off.updatedAt).map(([op, args, more]) => ({ op, args, ...more })), again);
            const air = (now) => ({ live: now < esc ? on : now < again ? off : back, item });
            // A look a moment after the change, and one a moment before it.
            for (const start of [T0, T0 + 1, T0 - 1, T0 + 100]) {
                const { did } = watched(air, start, T0 + 5 * MIN);
                assert.deepEqual(did.map(([w]) => w), ["act"], `${item.type} over ${name}`);
                assert.ok(did[0][1] - 62_000 < TICK, `${item.type} over ${name}: as soon as it is back`);
            }
        }
    }
    // A passage whose time runs out under a clock put over it ends there, once,
    // and the Setlist waits for a send (putOver, mark 20): taking the clock off
    // moves nothing, with a music put on meanwhile or not.
    const on = passageOn();
    const covered = applyOp(on, "tool.show", { mode: "clock" }, T0 + 50_000);
    const played = applyOp(covered, "audio.show", { url: "keryx-media://a.mp3" }, T0 + 61_000);
    const bare = applyOp(played, "tool.clear", {}, T0 + 70_000);
    const air = (music) => (now) => ({ live: now < T0 + 50_000 ? on : now < T0 + 61_000 ? covered : now < T0 + 70_000 ? (music ? played : covered) : music ? bare : on, item: bible });
    for (const music of [true, false]) {
        assert.deepEqual(watched(air(music), T0, T0 + 5 * MIN).did, [["act", MIN]]);
        assert.equal(putOver(air(music)(T0 + MIN).live, bible, { sent: T0, base: {} }), "tool");
    }
});

// The hook itself needs React: what it owes watchStep is read in its source.
test("the watcher waits for the songs, and tells the training's air from the real one", () => {
    // With the songs still being read, one with a playback of 5:00 looked like one that ends at its item's 4:00.
    const item = { id: "i2", type: "SONG", contentId: "s1", duration: 240 };
    const live = run([["audio.show", { url: "keryx-media://pb.mp3", duration: 300 }, T0], ["content.show", { kind: "lyrics", title: "Canção", slides: [{ text: "um" }], ref: { songId: "s1", serviceItemId: "i2" } }, T0], onAir("i2")]);
    assert.equal(itemEnded({ live, item, song: null, now: T0 + 245_000 }), true);
    assert.equal(itemEnded({ live, item, song: { id: "s1", audio_url: "keryx-media://pb.mp3" }, now: T0 + 245_000 }), false);
    const src = (f) => readFileSync(new URL(f, import.meta.url), "utf8");
    const hook = src("../../components/console/useSetlistAutoplay.js");
    assert.match(hook, /const watching = on && ready && /);
    assert.match(hook, /watchStep\([^\n]*training: Boolean\(keryx\.live\.training/);
    assert.match(src("../../pages/Console.jsx"), /useSetlistAutoplay\(\{[^}]*ready: data\.loaded\.songs && data\.loaded\.media/);
});

test("sent again from the Biblioteca or the search, a song counts from there (DEZ-012)", () => {
    const item = { id: "i1", type: "SONG", contentId: "s1", duration: 300 };
    const lyrics = (at, ref) => ["content.show", { kind: "lyrics", title: "Canção", slides: [{ text: "um" }], ref: { songId: "s1", ...ref } }, at];
    const sent = run([lyrics(T0, { serviceItemId: "i1" }), onAir("i1")]);
    const read = applyOp(sent, ...verse(T0 + 2 * MIN));
    const back = applyOp(read, ...lyrics(T0 + 10 * MIN));
    assert.equal(itemEnded({ live: back, item, song: {}, now: T0 + 10 * MIN + 300 }), false);
    assert.equal(itemEnded({ live: back, item, song: {}, now: T0 + 15 * MIN - 1 }), false);
    assert.equal(itemEnded({ live: back, item, song: {}, now: T0 + 15 * MIN }), true);
    const at = (now) => ({ live: now < T0 + 2 * MIN ? sent : now < T0 + 10 * MIN ? read : back, item });
    assert.deepEqual(watched(at, T0, T0 + 16 * MIN, { song: {} }).did, [["act", 15 * MIN]]);
    // Its end already answered (Cancelar), then sent again: it is watched again.
    const later = applyOp(sent, ...lyrics(T0 + 10 * MIN));
    assert.deepEqual(watched((now) => ({ live: now < T0 + 10 * MIN ? sent : later, item }), T0, T0 + 16 * MIN, { song: {} }).did, [["act", 5 * MIN], ["act", 15 * MIN]]);
    // Covered a moment by a picture, it is not a new send when it is back.
    const covered = applyOp(back, "media.show", { kind: "image", url: "keryx-media://f.jpg", id: "m9" }, T0 + 11 * MIN);
    const bare = applyOp(covered, "media.clear", {}, T0 + 12 * MIN);
    assert.deepEqual(watched((now) => ({ live: now < T0 + 11 * MIN ? back : now < T0 + 12 * MIN ? covered : bare, item }), T0 + 10 * MIN, T0 + 20 * MIN, { song: {} }).did, [["act", 15 * MIN]]);
    // Moving the slides or saving the song on air does not start it over.
    const moved = applyOp(sent, "content.update", { slides: [{ text: "um" }, { text: "dois" }], index: 1 }, T0 + 4 * MIN);
    assert.equal(itemEnded({ live: moved, item, song: {}, now: T0 + 5 * MIN }), true);
    // A picture, an aviso and a timer the same way.
    const pic = { id: "p1", type: "IMAGE", contentId: "m9", duration: 60 };
    const shown = run([["media.show", { kind: "image", url: "keryx-media://f.jpg", id: "m9" }, T0], onAir("p1"), ["media.show", { kind: "image", url: "keryx-media://f.jpg", id: "m9" }, T0 + 5 * MIN]]);
    assert.equal(itemEnded({ live: shown, item: pic, now: T0 + 5 * MIN + 300 }), false);
    assert.equal(itemEnded({ live: shown, item: pic, now: T0 + 6 * MIN }), true);
    const aviso = { id: "n1", type: "ANNOUNCEMENT", contentId: "c1", duration: 60 };
    const told = run([["communication.show", { item: { id: "c1", title: "Retiro" } }, T0], onAir("n1"), ["communication.show", { item: { id: "c1", title: "Retiro" } }, T0 + 5 * MIN]]);
    assert.equal(itemEnded({ live: told, item: aviso, now: T0 + 5 * MIN + 300 }), false);
    const timer = { id: "k1", type: "TIMER", duration: 60 };
    const counting = run([["tool.show", { mode: "timer", durationMs: 60_000 }, T0], onAir("k1"), ["tool.show", { mode: "timer", durationMs: 60_000 }, T0 + 5 * MIN]]);
    assert.equal(itemEnded({ live: counting, item: timer, now: T0 + 5 * MIN + 300 }), false);
    // The same video shown again: the end of the first time is not the second's.
    const twice = applyOp(applyOp(clipOn, "media.clear", { ended: true }, T0 + MIN), "media.show", { kind: "video", url: "keryx-media://a.mp4", id: "m1" }, T0 + 5 * MIN);
    assert.equal(itemEnded({ live: twice, item: clip, now: T0 + 5 * MIN + 300 }), false);
    // "Tocar todos" showing the same aviso in its turn is not the Setlist's item.
    const loop = run([["communication.show", { item: { id: "c1", title: "Retiro" } }, T0], onAir("n1"), ["communication.show", { playlist: [{ id: "c1", title: "Retiro" }, { id: "c2", title: "Culto" }] }, T0 + 5 * MIN]]);
    assert.equal(itemEnded({ live: loop, item: aviso, now: T0 + 5 * MIN + 300 }), false);
    assert.equal(itemEnded({ live: loop, item: aviso, now: T0 + 7 * MIN }), false);
});

test("the item's own version of the playback ends it, not the default's file (DEZ-005)", () => {
    const G = "keryx-media://g.mp4", A = "keryx-media://a.mp4";
    const media = [{ id: "m1", type: "video", title: "Playback", file_url: G, take_id: "t1", takes: [{ id: "t1", key: "G", file_url: G, duration: 200 }, { id: "t2", key: "A", file_url: A, duration: 100 }] }];
    const songs = [{ id: "s1", title: "Canção", audio_url: G }, { id: "s2", title: "Outra" }];
    const item = { id: "i1", type: "SONG", contentId: "s1", take_id: "t2", duration: 240 };
    const songOf = (it, live = null) => itemSong(it, { songs, media, live });
    assert.equal(songOf(item).audio_url, A);
    assert.equal(songOf({ ...item, take_id: "" }).audio_url, G, "none picked: the default");
    assert.equal(songOf({ ...item, take_id: "gone" }).audio_url, G);
    assert.equal(songOf({ ...item, contentId: "s2" }).title, "Outra");
    assert.equal(songOf({ type: "VIDEO", contentId: "s1" }), null);
    assert.equal(songOf({ ...item, contentId: "nope" }), null);
    const lyrics = ["content.show", { kind: "lyrics", title: "Canção", slides: [{ text: "um" }], ends: { url: A, at: 80, fade: 3 }, ref: { songId: "s1", serviceItemId: "i1" } }, T0];
    const live = run([["audio.show", { url: A, kind: "video", duration: 100 }, T0], lyrics, onAir("i1")]);
    // The song read again at every step, as the hook does (itemSong with what is on air).
    const did = (at, it = item) => watched((now) => ({ live: at(now), item: it }), T0, T0 + 3 * MIN, { song: (live, i) => songOf(i, live) }).did;
    assert.deepEqual(did(() => live), [["act", 100_000 - TICK]], "played to its length");
    const fim = applyOp(live, "clear", { ended: true, soundFade: 3000 }, T0 + 80_000);
    assert.deepEqual(did((now) => (now < T0 + 80_000 ? live : fim)), [["act", 80_000]], "at the song's Fim");
    const out = applyOp(live, "audio.ended", { url: A }, T0 + 90_000);
    assert.deepEqual(did((now) => (now < T0 + 90_000 ? live : out)), [["act", 90_000]], "as the sound engine reports it");
    // Another version picked while this one plays: the one playing ends it (DEZ-004).
    assert.deepEqual(did((now) => (now < T0 + 90_000 ? live : out), { ...item, take_id: "" }), [["act", 90_000]]);
});

test("a song sent without its playback ends as it was sent, whatever its file does meanwhile (DEZ-131)", () => {
    const G = "keryx-media://g.mp3", A = "keryx-media://a.mp3";
    const file = (missing) => [{ id: "m1", type: "audio", file_url: G, missing: false, take_id: "g", takes: [{ id: "g", key: "G", file_url: G, missing: false }, { id: "a", key: "A", file_url: A, missing }] }];
    const songs = [{ id: "s1", audio_url: G, mediaMissing: false }];
    const item = { id: "i1", type: "SONG", contentId: "s1", take_id: "a", duration: 240 };
    const lyrics = ["content.show", { kind: "lyrics", title: "Canção", slides: [{ text: "um" }], ref: { songId: "s1", serviceItemId: "i1" } }, T0];
    // Its version is here (or gone) from the first minute on.
    const watch = (live, before, after) => {
        let watcher = null;
        const did = [];
        for (let now = T0; now <= T0 + 6 * MIN; now += TICK) {
            const media = file(now < T0 + MIN ? before : after);
            const r = watchStep(watcher, { live, item, now, song: itemSong(item, { songs, media, live }) });
            watcher = r.watch;
            if (r.act || r.late) did.push([r.act ? "act" : "late", now - T0]);
        }
        return did;
    };
    const alone = run([lyrics, onAir("i1")]);
    assert.deepEqual(watch(alone, true, true), [["act", 4 * MIN]], "its duration");
    assert.deepEqual(watch(alone, true, false), [["act", 4 * MIN]], "the file arrived meanwhile: it is not what plays");
    // Sent with it, 5 minutes long: its file gone from the disk meanwhile still ends it.
    const whole = run([["audio.show", { url: A, kind: "audio", duration: 300 }, T0], lyrics, onAir("i1")]);
    assert.deepEqual(watch(whole, false, true), [["act", 5 * MIN - TICK]]);
    // The same song, in the version that is here, ended just before: that end is not this item's.
    const after = { ...alone, ended: { url: G, at: T0 - 5000 } };
    assert.deepEqual(watch(after, true, true), [["act", 4 * MIN]]);
});

test("the next track of a list playing under it does not cancel the countdown (DEZ-013)", () => {
    const list = { items: [{ url: "keryx-media://1.mp3", kind: "audio" }, { url: "keryx-media://2.mp3", kind: "audio" }, { url: "keryx-media://3.mp3", kind: "audio" }] };
    const pic = { id: "p1", type: "IMAGE", contentId: "m9", duration: 60 };
    const live = run([["audio.playlist", list, T0], ["media.show", { kind: "image", url: "keryx-media://f.jpg", id: "m9" }, T0], onAir("p1")]);
    const since = T0 + MIN;
    const next = applyOp(live, "audio.advance", { fromIndex: 0 }, since + 2000);
    assert.equal(newOnAir(next, since, listsOn(live)), false);
    // Put on by hand: another list, one track alone, a list where there was none.
    assert.equal(newOnAir(applyOp(live, "audio.playlist", { items: list.items.slice(1) }, since + 2000), since, listsOn(live)), true);
    assert.equal(newOnAir(applyOp(live, "audio.show", { url: "keryx-media://1.mp3" }, since + 2000), since, listsOn(live)), true);
    assert.equal(newOnAir(applyOp(emptyState(T0), "audio.playlist", list, since + 2000), since, listsOn(emptyState(T0))), true);
    // "Tocar todos" of pictures (under a song's sound) and of avisos, the same.
    const pics = run([["media.playlist", { items: [{ kind: "image", url: "keryx-media://a.jpg", id: "a" }, { kind: "image", url: "keryx-media://b.jpg", id: "b" }] }, T0]]);
    assert.equal(newOnAir(applyOp(pics, "media.advance", { fromIndex: 0 }, since + 1), since, listsOn(pics)), false);
    const avisos = run([["communication.show", { playlist: [{ id: "c1", title: "Um" }, { id: "c2", title: "Dois" }] }, T0]]);
    assert.equal(newOnAir(applyOp(avisos, "communication.advance", { fromIndex: 0 }, since + 1), since, listsOn(avisos)), false);
    assert.equal(newOnAir(applyOp(avisos, "communication.show", { item: { id: "c1", title: "Um" } }, since + 1), since, listsOn(avisos)), true);
    // A track that turns between the end and the look at it takes nothing away either.
    const turned = applyOp(live, "audio.advance", { fromIndex: 0 }, T0 + MIN + 100);
    assert.deepEqual(watched((now) => ({ live: now < T0 + MIN + 100 ? live : turned, item: pic }), T0 + 200, T0 + 2 * MIN).did.map(([w]) => w), ["act"]);
});

test("a video or picture of the Escola bíblica ends as the Mídia's does (DEZ-337)", () => {
    const item = { id: "i1", type: "MATERIAL", contentId: "mat1", duration: 300 };
    const at = (live) => () => ({ live, item });
    const video = run([["media.show", { kind: "video", url: "keryx-media://licao.mp4", id: "mat1", duration: 600 }, T0], onAir("i1")]);
    const ended = applyOp(video, "media.clear", { ended: true }, T0 + 8 * MIN);
    assert.deepEqual(watched((now) => ({ live: now < T0 + 8 * MIN ? video : ended, item }), T0, T0 + 12 * MIN).did, [["act", 8 * MIN]], "its end, never the item's 5:00");
    assert.deepEqual(watched(at(video), T0, T0 + 12 * MIN).did, [["act", 10 * MIN - TICK]], "played to its length");
    const loading = run([["media.show", { kind: "video", url: "keryx-media://licao.mp4", id: "mat1" }, T0], onAir("i1")]);
    assert.deepEqual(watched(at(loading), T0, T0 + 12 * MIN).did, [], "no length known yet");
    const esc = applyOp(video, "clear", {}, T0 + MIN);
    assert.deepEqual(watched((now) => ({ live: now < T0 + MIN ? video : esc, item }), T0, T0 + 12 * MIN).did, [], "Esc");
    const picture = run([["media.show", { kind: "image", url: "keryx-media://mapa.jpg", id: "mat1" }, T0], onAir("i1")]);
    assert.deepEqual(watched(at(picture), T0, T0 + 12 * MIN).did, [["act", 5 * MIN]]);
    // One made of slides: its duration, as always.
    const slides = run([["content.show", { kind: "text", title: "Lição", slides: [{ text: "um" }], ref: { materialId: "mat1", serviceItemId: "i1" } }, T0], onAir("i1")]);
    assert.deepEqual(watched(at(slides), T0, T0 + 12 * MIN).did, [["act", 5 * MIN]]);
});

test("a cronômetro with no limit stays on air until the operator moves on (DEZ-428)", () => {
    const row = { ...newNotice("timer"), id: "c1" };
    const item = { id: "i1", ...noticeItem(row) };
    const live = run([["communication.show", { item: row }, T0], onAir("i1")]);
    assert.equal(endsByItself(item), false, "Sem duração, in its menu");
    assert.deepEqual(watched(() => ({ live, item }), T0, T0 + 10 * MIN).did, []);
    const limited = { ...item, ...noticeItem({ ...row, duration: 90 }) };
    assert.deepEqual(watched(() => ({ live, item: limited }), T0, T0 + 10 * MIN).did, [["act", 90_000]]);
});

// DEZ-256: rules that held with no test of their own.
test("a list on its first file is not over when that file is", () => {
    const files = (kind, ext) => ["a", "b", "c"].map((n) => ({ kind, url: `keryx-media://${n}.${ext}`, id: n, duration: 30 }));
    for (const [type, op, items] of [["VIDEO", "media.playlist", files("video", "mp4")], ["AUDIO", "audio.playlist", files("audio", "mp3")]]) {
        const item = { id: "i1", type, contentId: "a" };
        const live = run([[op, { items, index: 0 }, T0], onAir("i1")]);
        assert.equal(itemEnded({ live, item, now: T0 + 40_000 }), false, `${type}: two more to play`);
        const last = run([[op, { items, index: 2 }, T0], onAir("i1")]);
        assert.equal(itemEnded({ live: last, item: { ...item, contentId: "c" }, now: T0 + 40_000 }), true, `${type}: the last one`);
    }
});

test("anything sent by hand takes the place of the countdown, whatever its layer", () => {
    const since = T0 + 10_000;
    const later = since + 1000;
    const ended = run([["media.show", { kind: "video", url: "keryx-media://a.mp4", id: "m1" }], onAir("i1"), ["media.clear", { ended: true }, since]]);
    assert.equal(newOnAir(ended, since), false);
    for (const [op, args, layer] of [
        ["content.show", { title: "Hino", slides: ["um"] }, "content"],
        ["media.show", { kind: "image", url: "keryx-media://a.png" }, "media"],
        ["video.show", { kind: "youtube", url: "https://youtu.be/x" }, "video"],
        ["audio.show", { url: "keryx-media://a.mp3" }, "audio"],
        ["tool.show", { mode: "clock" }, "tool"],
        ["communication.show", { item: { text: "Um carro está com o farol aceso" } }, "communication"],
    ]) {
        const live = applyOp(ended, op, args, later);
        assert.deepEqual(["content", "media", "video", "audio", "tool", "communication"].filter((k) => live[k]), [layer]);
        assert.ok(live.session.itemAt < since, "the Setlist's mark says nothing of it");
        assert.equal(newOnAir(live, since), true, layer);
        assert.equal(newOnAir(live, later), false, `${layer}: already there`);
    }
});

test("the computer's clock put right: an item still lasts what it lasts (DEZ-317)", () => {
    for (const jump of [10 * MIN, 45_000, -10 * MIN, -10_000]) {
        // A passage of 60 s; the clock jumps 30 s in, and the live state's times go with it (liveClock.cjs).
        const before = passageOn();
        const after = shift(before, jump);
        assert.equal(after.content.startedAt, before.content.startedAt, "the same item on the screens");
        const first = watched(() => ({ live: before, item: bible }), T0, T0 + 30_000);
        const rest = watched(() => ({ live: after, item: bible }), T0 + jump + 30_000 + TICK, T0 + jump + 2 * MIN, { watch: first.watch });
        assert.deepEqual([...first.did, ...rest.did], [["act", jump + MIN]], `${jump} ms`);
        // Its time was up and answered (Cancelar): it is not asked again.
        const over = watched(() => ({ live: before, item: bible }), T0, T0 + MIN);
        assert.deepEqual(watched(() => ({ live: after, item: bible }), T0 + jump + MIN + TICK, T0 + jump + 3 * MIN, { watch: over.watch }).did, []);
        // An item on air for a while already.
        assert.equal(itemEnded({ live: after, item: { ...bible, duration: 16 * 60 }, now: T0 + jump + 16 * MIN - 1000 }), false);
        assert.equal(itemEnded({ live: after, item: { ...bible, duration: 16 * 60 }, now: T0 + jump + 16 * MIN }), true);
    }
});

test("the computer's clock put right during the pause: the wait goes on, and a new send still ends it (DEZ-317)", () => {
    const items = [bible, clip];
    const lists = {};
    for (const jump of [10 * MIN, -10 * MIN]) {
        const live = passageOn();
        const pending = { kind: "count", nextId: "v1", fromId: "i1", since: T0 + MIN, until: T0 + MIN + 5000, lists, clockMoved: live.clockMoved || 0 };
        const after = shift(live, jump);
        assert.deepEqual(waitStep(pending, { live: after, on: true, items }), { keep: true, from: null });
        const moved = onClock(pending, after);
        assert.deepEqual([moved.since, moved.until, moved.clockMoved], [pending.since + jump, pending.until + jump, jump], "the row counts the same seconds");
        assert.equal(onClock(moved, after), moved, "only once");
        const sent = applyOp(after, ...verse(T0 + jump + MIN + 2000));
        assert.equal(waitStep(pending, { live: sent, on: true, items }).keep, false);
    }
    assert.equal(onClock(null, passageOn()), null);
});

test("the pause ran out while the PC slept: nothing goes on air by itself (DEZ-316)", () => {
    const live = passageOn();
    const pending = { kind: "count", nextId: "v1", fromId: "i1", since: T0 + MIN, until: T0 + MIN + 5000, clockMoved: 0 };
    assert.equal(waitOver(pending, live, T0 + MIN + 5020), false, "a timer a little late");
    assert.equal(waitOver(pending, live, T0 + 3 * 60 * MIN), true, "the lid opened on Sunday");
    assert.equal(waitOver(pending, shift(live, 10 * MIN), T0 + 11 * MIN + 5020), false, "a clock put right is not a sleep");
    const hook = readFileSync(new URL("../../components/console/useSetlistAutoplay.js", import.meta.url), "utf8");
    assert.match(hook, /waitOver\(pending, keryx\.live\.current\(\)/);
});

// "Ele espera você" (mark 20 of the December audit, owner's pick A): with the
// Tela preta or the Logo the countdown starts again when it is taken off; with
// a verse or an aviso put over the item, the Setlist waits for a send.
const PB = "keryx-media://pb.mp3";
const HYMN = { id: "s1", audio_url: PB };
const VERSE = ["content.show", { kind: "bible", title: "João 3:16", slides: [{ text: "Porque Deus" }] }];
const lyricsOf = (more = {}) => ["content.show", { kind: "lyrics", title: "Hino", slides: [{ text: "um" }], ref: { songId: "s1" }, ...more }];
// The watch from the item's send to its end, as the hook holds it.
function atItsEnd(item, song, sendIt, meanwhile, theEnd) {
    let live = run(sendIt);
    let step = watchStep(null, { live, item, song, now: T0 + 250 });
    for (const [op, args, now] of meanwhile) { live = applyOp(live, op, args, now); step = watchStep(step.watch, { live, item, song, now }); assert.equal(step.act, false); }
    live = applyOp(live, ...theEnd);
    step = watchStep(step.watch, { live, item, song, now: theEnd[2] });
    return { live, step, over: putOver(live, item, step.watch) };
}

test("an item that ends under the Tela preta or the Logo waits for the cover to come off", () => {
    const item = { id: "i1", type: "SONG", contentId: "s1" };
    for (const [mode, word] of [["black", "Tela preta"], ["logo", "Logo"]]) {
        const { live, step, over } = atItsEnd(item, HYMN, [["audio.show", { url: PB, kind: "audio" }], lyricsOf(), onAir("i1")], [["screen.set", { mode }, T0 + 60_000]], ["audio.ended", { url: PB }, T0 + 180_000]);
        assert.deepEqual([step.act, over, coverOn(live)], [true, null, word]);
        assert.deepEqual(shouldAdvance({ covered: Boolean(coverOn(live)) }), { ok: false, why: "covered" });
        assert.equal(coverOn(applyOp(live, "screen.set", { mode: "show" }, T0 + 200_000)), "", "taken off: it counts again");
        assert.equal(heldSay({ cover: word }), `${word}: o próximo espera`);
    }
    // A song's Fim leaves the cover up, and so waits too.
    const fim = atItsEnd(item, HYMN, [["audio.show", { url: PB, kind: "audio" }], lyricsOf({ ends: { url: PB, at: 180, fade: 3 } }), onAir("i1")], [["screen.set", { mode: "black" }, T0 + 60_000]], ["clear", { ended: true, soundFade: 3000 }, T0 + 180_000]);
    assert.deepEqual([fim.step.act, fim.over, coverOn(fim.live)], [true, null, "Tela preta"]);
    // Locked says so first; a covered loop waits the same.
    assert.equal(shouldAdvance({ locked: true, covered: true }).why, "locked");
});

test("with a verse, an aviso, a timer or a picture put over it, the Setlist waits for a send", () => {
    const song = { id: "i1", type: "SONG", contentId: "s1" };
    const sung = [["audio.show", { url: PB, kind: "audio" }], lyricsOf(), onAir("i1")];
    const end = ["audio.ended", { url: PB }, T0 + 180_000];
    for (const [op, args, layer] of [[...VERSE, "content"], ["communication.show", { item: { id: "n", title: "Almoço" } }, "communication"], ["communication.show", { playlist: [{ id: "n" }, { id: "m" }] }, "communication"], ["tool.show", { mode: "timer", durationMs: 600_000 }, "tool"], ["media.show", { kind: "image", url: "keryx-media://f.jpg" }, "media"]]) {
        const { step, over } = atItsEnd(song, HYMN, sung, [[op, args, T0 + 90_000]], end);
        assert.deepEqual([step.act, over], [true, layer]);
    }
    assert.deepEqual(shouldAdvance({ over: true, covered: true }), { ok: false, why: "over" }, "the cover coming off does not send it either");
    assert.match(AUTOPLAY_SAY.over, /espera/);
    // Music alone, with a verse read over it.
    const music = { id: "i1", type: "AUDIO", contentId: "m1" };
    const plays = [["audio.show", { url: PB, kind: "audio", id: "m1" }], onAir("i1")];
    assert.equal(atItsEnd(music, null, plays, [[...VERSE, T0 + 90_000]], end).over, "content");
    // A video whose sound went on under the verse (mark 31).
    const clip = { id: "i1", type: "VIDEO", contentId: "m2" };
    const url = "keryx-media://v.mp4";
    const under = atItsEnd(clip, null, [["media.show", { kind: "video", url, id: "m2" }], onAir("i1")], [["media.toAudio", {}, T0 + 90_000], [...VERSE, T0 + 90_000]], ["audio.ended", { url }, T0 + 180_000]);
    assert.deepEqual([under.step.act, under.over], [true, "content"]);
});

test("a song's clip that goes on as sound for what is put over it is not the song sent again", () => {
    const url = "keryx-media://clipe.mp4";
    const item = { id: "i1", type: "SONG", contentId: "s1" };
    const row = { id: "s1", title: "Hino", lyrics: "um\n\ndois", audio_url: url, playback_mode: "video" };
    const send = (live, stage, now) => { const [op, args] = stageOp(stage); return applyBatch(applyOp, live, sendOps(stage, { op, args, live, now }), now); };
    const sung = send(emptyState(T0), stageFromSong(row, { serviceItemId: "i1", serviceItemIndex: 0 }), T0);
    assert.equal(sung.video.url, url);
    const verse = stageFromPassage({ id: "p1", reference: "João 3:16", text: "Porque Deus" });
    const picture = stageFromMedia({ id: "m9", type: "image", title: "Foto", file_url: "keryx-media://f.jpg" });
    for (const [stage, layer] of [[verse, "content"], [stageFromPiece({ id: "n", title: "Almoço" }), "communication"], [picture, "media"]]) {
        const over = send(sung, stage, T0 + 60_000);
        assert.deepEqual([over.video, over.audio.url, over.audio.shownAt], [null, url, T0 + 60_000]);
        let step = watchStep(null, { live: sung, item, song: row, now: T0 + 250 });
        step = watchStep(step.watch, { live: over, item, song: row, now: T0 + 60_250 });
        const live = applyOp(over, "audio.ended", { url }, T0 + 180_000);
        step = watchStep(step.watch, { live, item, song: row, now: T0 + 180_250 });
        assert.deepEqual([step.act, putOver(live, item, step.watch)], [true, layer], "the Setlist never takes it off");
        // Taken off: the end is not said a second time.
        const bare = layer === "content" ? null : applyOp(live, `${layer}.clear`, {}, T0 + 200_000);
        if (bare) assert.deepEqual([bare.content.title, watchStep(step.watch, { live: bare, item, song: row, now: T0 + 200_250 }).late], ["Hino", false]);
    }
    // Its own clip back on the screens (Mostrar o vídeo), seen at its length
    // before the output takes it off: nothing is over it.
    const shown = applyOp(send(sung, stageFromPiece({ id: "n", title: "Almoço" }), T0 + 60_000), "audio.toMedia", {}, T0 + 90_000);
    let step = watchStep(null, { live: sung, item, song: row, now: T0 + 250, reported: () => 180 });
    step = watchStep(step.watch, { live: shown, item, song: row, now: T0 + 180_250, reported: () => 180 });
    assert.deepEqual([step.act, putOver(shown, item, step.watch)], [true, null]);
});

test("a length that runs out under an aviso or a timer is an end there: taking it off sends nothing", () => {
    const notice = ["communication.show", { item: { id: "n", title: "Almoço" } }];
    const clock = ["tool.show", { mode: "clock" }];
    const song = { id: "i1", type: "SONG", contentId: "s1", duration: 240 };
    const passage = { id: "i1", type: "BIBLE", contentId: "p1", duration: 240 };
    const read = ["content.show", { kind: "bible", title: "João 3:16", slides: [{ text: "Porque Deus" }], ref: { passageId: "p1" } }];
    for (const [item, shown] of [[song, lyricsOf()], [passage, read]]) {
        for (const [cover, off, layer] of [[notice, ["communication.clear", {}], "communication"], [clock, ["tool.clear", {}], "tool"]]) {
            const on = run([shown, onAir("i1")]);
            const under = applyOp(on, ...cover, T0 + 60_000);
            const seen = [];
            let watch = null;
            for (let now = T0; now <= T0 + 400_000; now += 1000) {
                const live = now < T0 + 60_000 ? on : now < T0 + 300_000 ? under : applyOp(under, ...off, T0 + 300_000);
                const step = watchStep(watch, { live, item, song: item === song ? {} : null, now });
                watch = step.watch;
                if (step.act) seen.push([(now - T0) / 1000, putOver(live, item, watch)]);
            }
            assert.deepEqual(seen, [[240, layer]]);
        }
        // Gone (Esc, another item): no end.
        const gone = applyOp(run([shown, onAir("i1")]), "clear", {}, T0 + 60_000);
        assert.equal(watchStep(watchStep(null, { live: run([shown, onAir("i1")]), item, song: {}, now: T0 }).watch, { live: gone, item, song: {}, now: T0 + 300_000 }).act, false);
    }
});

test("nothing over it: a video, a Fim, a file and a duration that end go on as always", () => {
    const url = "keryx-media://v.mp4";
    const clip = { id: "i1", type: "VIDEO", contentId: "m2" };
    // Over an older song, which is seen again when the video ends.
    const video = atItsEnd(clip, null, [[...lyricsOf(), T0 - 60_000], ["media.show", { kind: "video", url, id: "m2" }], onAir("i1")], [], ["media.clear", { ended: true, url }, T0 + 60_000]);
    assert.deepEqual([video.step.act, video.over, coverOn(video.live)], [true, null, ""]);
    const song = { id: "i1", type: "SONG", contentId: "s1" };
    const sung = [["audio.show", { url: PB, kind: "audio" }], lyricsOf({ ends: { url: PB, at: 180, fade: 3 } }), onAir("i1")];
    assert.equal(atItsEnd(song, HYMN, sung, [], ["clear", { ended: true }, T0 + 180_000]).over, null);
    assert.equal(atItsEnd(song, HYMN, sung, [], ["audio.ended", { url: PB }, T0 + 180_000]).over, null);
    // The song shown again (Mostrar o vídeo, its clip) is its own.
    const own = { ...HYMN, audio_url: url };
    assert.equal(atItsEnd(song, own, [["audio.show", { url, kind: "video" }], lyricsOf(), onAir("i1")], [["audio.toMedia", {}, T0 + 60_000]], ["media.clear", { ended: true, url }, T0 + 180_000]).over, null);
    // Music over the avisos that were going round before it: they are not over it.
    const music = { id: "i1", type: "AUDIO", contentId: "m1" };
    const loop = [["communication.show", { playlist: [{ id: "n" }, { id: "m" }] }, T0 - 60_000], ["audio.show", { url: PB, kind: "audio", id: "m1" }], onAir("i1")];
    const end = ["audio.ended", { url: PB }, T0 + 180_000];
    assert.equal(atItsEnd(music, null, loop, [["communication.advance", { fromIndex: 0 }, T0 + 30_000]], end).over, null);
    // ... and put on after it, they are.
    assert.equal(atItsEnd(music, null, [["audio.show", { url: PB, kind: "audio", id: "m1" }], onAir("i1")], [["communication.show", { playlist: [{ id: "n" }, { id: "m" }] }, T0 + 20_000], ["communication.advance", { fromIndex: 0 }, T0 + 30_000]], end).over, "communication");
});

test("an Esc or a Limpar pressed on an output's window ends the wait under a cover", () => {
    const covered = (ops) => run([...ops, onAir("i1"), ["screen.set", { mode: "black" }, T0 + 60_000]]);
    const url = "keryx-media://v.mp4";
    const video = ["media.show", { kind: "video", url, id: "m2" }];
    const music = ["audio.show", { url: PB, kind: "audio", id: "m1" }];
    const at = (live, op, args = {}) => applyOp(live, op, args, T0 + 200_000);
    const sung = covered([music, lyricsOf()]);
    const held = noted(sung);
    assert.equal(takenOff(held, sung), false);
    assert.equal(takenOff(held, at(sung, "screen.set", { mode: "show" })), false, "the cover alone: it counts again");
    for (const op of ["clear", "text.clear"]) assert.equal(takenOff(held, at(sung, op)), true, op);
    // The end that reaches the console after the wait began is no order.
    const seen = covered([lyricsOf(), video]);
    assert.equal(takenOff(noted(seen), at(seen, "media.clear", { ended: true, url })), false);
    const fim = covered([music, lyricsOf({ ends: { url: PB, at: 180, fade: 3 } })]);
    assert.equal(takenOff(noted(fim), at(fim, "clear", { ended: true })), false);
    // A music alone: Parar under the cover leaves the wait, Esc ends it.
    const alone = covered([music]);
    assert.equal(takenOff(noted(alone), at(alone, "audio.clear")), false);
    assert.equal(takenOff(noted(alone), at(alone, "clear")), true);
    const hook = readFileSync(new URL("../../components/console/useSetlistAutoplay.js", import.meta.url), "utf8");
    assert.match(hook, /takenOff\(pending, c\.cur\)/);
});

test("the wait under a cover gives way to a send, and the hook asks all of it", () => {
    const { live } = atItsEnd({ id: "i1", type: "SONG", contentId: "s1" }, HYMN, [["audio.show", { url: PB, kind: "audio" }], lyricsOf(), onAir("i1")], [["screen.set", { mode: "black" }, T0 + 60_000]], ["audio.ended", { url: PB }, T0 + 180_000]);
    const pending = { kind: "held", nextId: "i2", fromId: "i1", cover: "Tela preta", since: T0 + 180_000, lists: {} };
    const items = [{ id: "i1", type: "SONG" }, { id: "i2", type: "SONG" }];
    assert.equal(waitStep(pending, { live, on: true, items }).keep, true);
    assert.equal(waitStep(pending, { live: applyOp(live, "screen.set", { mode: "show" }, T0 + 190_000), on: true, items }).keep, true, "the hook counts again then");
    assert.equal(waitStep(pending, { live: applyOp(live, ...VERSE, T0 + 190_000), on: true, items }).keep, false);
    const hook = readFileSync(new URL("../../components/console/useSetlistAutoplay.js", import.meta.url), "utf8");
    assert.match(hook, /covered: Boolean\(coverOn\(live\)\)/);
    assert.match(hook, /over: Boolean\(putOver\(live, item, watch\.current\)\)/);
    assert.match(hook, /mayGo/, "never after an Esc or a Limpar");
    // The row says it whole at every width: in a narrow Setlist (a notebook's) on its second line, not cut in the chip.
    const css = readFileSync(new URL("../../components/console/console.css", import.meta.url), "utf8");
    assert.match(readFileSync(new URL("../../components/console/Rundown.jsx", import.meta.url), "utf8"), /className="rund-held">\{held\}/);
    assert.match(css, /@container rund \(width < 300px\) \{[^\n]*\.rund-cd\.is-held[^\n]*display: none[^\n]*\.rund-held \{ display: inline; \}/);
});
