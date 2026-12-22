import test from "node:test";
import assert from "node:assert/strict";
import { applyOp, emptyState } from "../../../shared/live-state.mjs";
import { rowEnd, endLookup, layerEnds, beforeEnd, pastEnd, createEndWatch, endOps, endLengthOf, endTimeText, rowStart, startLookup, trimSummary, trimPatch, DEFAULT_END_FADE } from "./mediaEnd.js";
import { stageFromMaterial } from "./stage.js";

const T0 = 1_000_000;
const pb = (position, { paused = false, at = T0 } = {}) => ({ position, paused, at, rate: 1, volume: 1 });
const clip = { id: "m1", type: "video", file_url: "http://127.0.0.1:7700/media/a.mp4", end_at: 200, end_fade: 2 };

test("a row's end: only a video or an audio file with a time; the fade 3 s by default, at most 10", () => {
    assert.deepEqual(rowEnd(clip), { at: 200, fade: 2 });
    assert.deepEqual(rowEnd({ ...clip, end_fade: null }), { at: 200, fade: DEFAULT_END_FADE });
    assert.deepEqual(rowEnd({ ...clip, end_fade: 0 }), { at: 200, fade: 0 }, "Corte");
    assert.deepEqual(rowEnd({ ...clip, end_fade: 40 }), { at: 200, fade: 10 });
    assert.deepEqual(rowEnd({ ...clip, type: "audio" }), { at: 200, fade: 2 });
    assert.equal(rowEnd({ ...clip, end_at: null }), null);
    assert.equal(rowEnd({ ...clip, end_at: 0 }), null);
    assert.equal(rowEnd({ ...clip, type: "image" }), null);
    assert.equal(rowEnd({ ...clip, file_url: "https://youtu.be/aBcDeFgHiJk" }), null, "never a YouTube link");
});

test("the lookup finds the row by the item's id, else by its url", () => {
    const endOf = endLookup([clip, { id: "x", type: "video", file_url: "u2" }]);
    assert.deepEqual(endOf({ id: "m1", url: "other" }), { at: 200, fade: 2 });
    assert.deepEqual(endOf({ url: clip.file_url }), { at: 200, fade: 2 });
    assert.equal(endOf({ id: "x", url: "u2" }), null, "a row with no end");
    assert.equal(endOf({ id: "m1", kind: "youtube", url: "y" }), null);
});

test("every layer playing a file with an end; a song's own Fim on that url wins", () => {
    const endOf = endLookup([clip]);
    const item = { id: "m1", url: clip.file_url, kind: "video", shownAt: 5, playback: pb(0) };
    const live = { media: item, video: null, audio: { ...item, kind: "video", shownAt: 7 } };
    assert.deepEqual(layerEnds(live, endOf).map((e) => e.layer), ["media", "audio"]);
    assert.notEqual(layerEnds(live, endOf)[0].key, layerEnds({ media: { ...item, shownAt: 9 } }, endOf)[0].key, "a new item is a new end");
    assert.deepEqual(layerEnds({ ...live, content: { ends: { url: clip.file_url, at: 100 } } }, endOf), []);
    assert.deepEqual(layerEnds({ media: { ...item, playback: null } }, endOf), [], "a picture has no playback");
});

test("before and past the end, by the live clock; a paused file is never past it", () => {
    const e = { end: { at: 200, fade: 2 }, item: { playback: pb(199) } };
    assert.equal(beforeEnd(e, T0), true);
    assert.equal(pastEnd(e, T0), false);
    assert.equal(pastEnd(e, T0 + 1000), true);
    assert.equal(beforeEnd(e, T0 + 1000), false);
    const paused = { ...e, item: { playback: pb(250, { paused: true }) } };
    assert.equal(pastEnd(paused, T0), false);
    assert.equal(beforeEnd(paused, T0), false);
});

// The watcher (useMediaEnds) as the console runs it, tick by tick.
test("a Fim changed while the file plays must be crossed again; a row gone keeps its last one (DEZ-273)", () => {
    const item = { id: "m1", url: clip.file_url, kind: "video", shownAt: T0, playback: pb(0) };
    const at = (sec) => T0 + sec * 1000;
    const row = (end_at) => endLookup([{ ...clip, end_at }]);
    const onAir = { video: item };
    // At its Fim, once.
    let watch = createEndWatch();
    assert.equal(watch(onAir, row(300), at(120)), null);
    assert.equal(watch(onAir, row(300), at(300))?.layer, "video");
    assert.equal(watch(onAir, row(300), at(300.2)), null, "once per item");
    // Moved behind the playhead: it plays on; put ahead again, it ends there.
    watch = createEndWatch();
    watch(onAir, row(300), at(120));
    assert.equal(watch(onAir, row(90), at(121)), null, "2:01 of a file now cut at 1:30");
    assert.equal(watch(onAir, row(200), at(122)), null);
    assert.equal(watch(onAir, row(200), at(200))?.end.at, 200);
    // The row deleted from the Mídia: the cut part never plays.
    watch = createEndWatch();
    watch(onAir, row(300), at(120));
    assert.equal(watch(onAir, endLookup([]), at(299)), null);
    assert.equal(watch(onAir, endLookup([]), at(300))?.end.at, 300);
    // The Fim taken off on purpose: it plays to the file's end.
    watch = createEndWatch();
    watch(onAir, row(300), at(120));
    assert.equal(watch(onAir, row(null), at(121)), null);
    assert.equal(watch(onAir, row(null), at(301)), null);
    // The next file is another item.
    assert.equal(watch({ video: { ...item, shownAt: at(302), playback: pb(0, { at: at(302) }) } }, endLookup([]), at(700)), null);
});

test("a Fim crossed while the console was away: due on its first look, only then (DEZ-356)", () => {
    const at = (sec) => T0 + sec * 1000;
    const endOf = endLookup([clip]);
    const live = { video: { id: "m1", url: clip.file_url, kind: "video", shownAt: T0, playback: pb(0) } };
    let watch = createEndWatch();
    assert.equal(watch(null, endOf, at(203)), null, "the live state has not come yet");
    assert.equal(watch(live, endOf, at(204))?.layer, "video", "the console died at 3:18 and is back at 3:24");
    assert.equal(watch(live, endOf, at(204.2)), null);
    // Put past its end by hand before it: it plays on.
    watch = createEndWatch();
    assert.equal(watch({ video: { ...live.video, playback: pb(210) } }, endOf, at(1)), null);
    // Later looks only believe what they saw: a Fim marked behind the playhead.
    watch = createEndWatch();
    watch(live, endLookup([{ ...clip, end_at: null }]), at(100));
    assert.equal(watch(live, endLookup([{ ...clip, end_at: 90 }]), at(101)), null);
});

// A song marked before its Fim was also written on the file (or whose file
// is not in the Mídia) keeps it only on the song.
test("a song's Fim holds when its text leaves the screens and the playback goes on (DEZ-385)", () => {
    const url = "keryx-media://pb.mp3";
    const song = { id: "s1", title: "Canção", audio_url: url, end_at: 80, end_fade: 4 };
    const file = { id: "m2", type: "audio", file_url: url, takes: [{ id: "a", file_url: url }, { id: "b", file_url: "keryx-media://pb-A.mp3" }] };
    const at = (sec) => T0 + sec * 1000;
    const ops = [["audio.show", { url, title: "Canção" }], ["content.show", { title: "Canção", slides: [{ text: "um" }], ends: { url, at: 80, fade: 4 } }]];
    let live = ops.reduce((s, [op, args]) => applyOp(s, op, args, T0), emptyState(T0));
    const endOf = endLookup([file], [song]);
    const watch = createEndWatch();
    assert.equal(watch(live, endOf, at(59)), null, "its text on air: the song's own watcher");
    live = applyOp(live, "text.clear", {}, at(60));
    live = applyOp(live, "content.show", { kind: "bible", title: "João 3", slides: [{ text: "16" }] }, at(61));
    assert.equal(watch(live, endOf, at(62)), null);
    const due = watch(live, endOf, at(80.1));
    assert.deepEqual([due.layer, due.end.at, due.end.fade], ["audio", 80, 4]);
    const gone = endOps(due).reduce((s, [op, args]) => applyOp(s, op, args, at(80.1)), live);
    assert.deepEqual([gone.audio, gone.content.title], [null, "João 3"], "the verse stays");
    // Another version of the file, the player's bar, a song with no Mídia row.
    assert.equal(endLengthOf({ url: "keryx-media://pb-A.mp3", title: "Canção" }, endOf), 80);
    assert.equal(endLookup([], [song])({ url, title: "Canção" })?.at, 80);
    // The song's own Fim first, as while its text was on air: with the file's at
    // 70 s, Limpar at 60 would cut it short and at 75 let it play to the end.
    const both = endLookup([{ ...file, end_at: 70 }], [song, { ...song, id: "s4", title: "Sem fim", end_at: null }]);
    assert.equal(both({ url, title: "Canção" })?.at, 80);
    assert.equal(both({ url, title: "Sem fim" })?.at, 70, "a song with none ends where the file does");
    // A file sent from the Mídia plays as the file says.
    assert.equal(endOf({ id: "m2", url, title: "Canção" }), null);
    // Two songs on one file: each its own.
    const two = endLookup([file], [song, { ...song, id: "s2", title: "Outra", end_at: 150 }, { ...song, id: "s3", title: "Inteira", end_at: null }]);
    assert.deepEqual([two({ url, title: "Outra" })?.at, two({ url, title: "Inteira" })], [150, null]);
});

// The page promises "sai do ar em Fim + fade", up to 10 s; the exit fade of
// the screens stops at 3.
test("the sound falls over the whole fade marked, in every layer and list (DEZ-433)", () => {
    const end = { at: 200, fade: 8 };
    const now = T0 + 200_000;
    const v = { kind: "video", url: "keryx-media://v.mp4" };
    const a = { kind: "audio", url: "keryx-media://a.mp3" };
    const other = (k) => ({ kind: k, url: "keryx-media://outro" });
    const ended = (layer, show, fade = end.fade) => {
        const live = applyOp(emptyState(T0), show[0], show[1], T0);
        return endOps({ layer, end: { ...end, fade }, item: live[layer] }).reduce((s, [op, args]) => applyOp(s, op, args, now), live);
    };
    const falls = (s) => (s.leaving || []).map((e) => [e.layer, e.item.url, e.until - e.at]);
    for (const [layer, op, item] of [["audio", "audio.show", a], ["video", "video.show", v], ["media", "media.show", v]]) {
        const s = ended(layer, [op, item]);
        assert.equal(s[layer], null);
        assert.equal(s.ended.layer, layer);
        assert.deepEqual(falls(s), [[layer, item.url, 8000]], op);
        assert.deepEqual(falls(ended(layer, [op, item], 0)), [], `${op}: Corte`);
    }
    // A list goes on: the one that ends falls under the next.
    for (const [layer, op, item] of [["audio", "audio.playlist", a], ["media", "media.playlist", v]]) {
        const s = ended(layer, [op, { items: [item, other(item.kind)] }]);
        assert.equal(s[layer].playlistIndex, 1);
        assert.deepEqual(falls(s), [[layer, item.url, 8000]], op);
        assert.deepEqual(falls(ended(layer, [op, { items: [item, item] }])), [], "the same file starting again has one player");
    }
    // The last of an audio list stops there, falling over its fade too.
    const last = ended("audio", ["audio.playlist", { items: [other("audio"), a], index: 1 }]);
    assert.deepEqual([last.audio.playback.paused, last.audio.playback.position, last.ended.layer], [true, 200, "audio"]);
    assert.deepEqual(last.audio.playback.ramp, { at: now, ms: 8000, from: 1, to: 0 });
    assert.equal(ended("audio", ["audio.playlist", { items: [a] }], 0).audio.playback.ramp, undefined);
});

test("the ops: a single file leaves with its fade and ended, a list goes on", () => {
    const end = { at: 200, fade: 2 };
    // shownAt: the item it is about, so a late one ends nothing (FUNC-005).
    assert.deepEqual(endOps({ layer: "media", end, item: { shownAt: 5 } }), [["media.clear", { fade: 2000, soundFade: 2000, ended: true, shownAt: 5 }]]);
    assert.deepEqual(endOps({ layer: "media", end, item: { playlist: [1, 2], playlistIndex: 1, shownAt: 5 } }), [["media.advance", { fromIndex: 1, shownAt: 5, fade: 2000, soundFade: 2000 }]]);
    assert.deepEqual(endOps({ layer: "video", end, item: { shownAt: 5 } }), [["video.clear", { fade: 2000, soundFade: 2000, ended: true, shownAt: 5 }]]);
    assert.deepEqual(endOps({ layer: "audio", end, item: { url: "u", shownAt: 5 } }), [["audio.ended", { url: "u", shownAt: 5 }], ["audio.clear", { soundFade: 2000, shownAt: 5 }]]);
    assert.deepEqual(endOps({ layer: "audio", end, item: { playlist: [1], playlistIndex: 0, shownAt: 5 } }), [["audio.advance", { fromIndex: 0, shownAt: 5, soundFade: 2000 }]]);
    assert.equal(endOps({ layer: "video", end: { at: 200, fade: 8 }, item: {} })[0][1].fade, 3000, "the screens' own fade is at most 3 s");
    assert.deepEqual(endOps({ layer: "video", end: { at: 1, fade: 0 }, item: { shownAt: 5 } }), [["video.clear", { fade: 0, soundFade: 0, ended: true, shownAt: 5 }]], "Corte");
});

test("the player's bar ends at the file's end", () => {
    const endOf = endLookup([clip]);
    assert.equal(endLengthOf({ id: "m1" }, endOf), 200);
    assert.equal(endLengthOf({ id: "zz" }, endOf), null);
});

test("a row's start: a video or audio file, over 0 and a tenth before its end", () => {
    assert.equal(rowStart({ ...clip, start_at: 3 }), 3);
    assert.equal(rowStart({ ...clip, start_at: "3.5" }), 3.5, "the store keeps it as text");
    assert.equal(rowStart({ ...clip, start_at: null }), null);
    assert.equal(rowStart({ ...clip, start_at: 0 }), null);
    assert.equal(rowStart({ ...clip, start_at: 199.95 }), null, "never at or past the end");
    assert.equal(rowStart({ ...clip, start_at: 3, type: "image" }), null);
    assert.equal(rowStart({ ...clip, start_at: 3, file_url: "https://youtu.be/aBcDeFgHiJk" }), null);
    const startOf = startLookup([{ ...clip, start_at: 3 }]);
    assert.equal(startOf({ id: "m1" }), 3);
    assert.equal(startOf({ url: clip.file_url }), 0, "a song's playback is the same file: it starts where the song says");
    assert.equal(startOf({ id: "zz", url: "zz" }), 0);
    // An Escola material goes on air under its own id, from its file's Início (DEZ-338).
    const lesson = stageFromMaterial({ id: "bm1", type: "video", title: "A arca", video_url: clip.file_url }, [{ ...clip, start_at: 3 }]).args;
    assert.equal(lesson.position, 3);
    assert.equal(startOf({ ...lesson }), 3, "the bar, ⏮ and −10 count from it too");
    assert.equal(startLookup([{ ...clip, start_at: 3 }, { id: "m2", type: "video", file_url: clip.file_url }])({ id: "m2", url: clip.file_url }), 0, "a row with none of its own keeps none");
});

test("a song's playback starts where the song says, its lyrics on the screens or not (DEZ-015)", () => {
    const rows = [{ ...clip, start_at: 3, takes: [{ id: "a", key: "G", vocal: "", file_url: clip.file_url }, { id: "b", key: "A", vocal: "", file_url: "u-la" }], take_id: "a" }];
    const songs = [{ title: "Hino", audio_url: clip.file_url, start_at: "20" }, { title: "Outro", audio_url: clip.file_url }];
    const startOf = startLookup(rows, songs);
    assert.equal(startOf({ url: clip.file_url, title: "Hino" }), 20);
    assert.equal(startOf({ url: "u-la", title: "Hino" }), 20, "another version of the file");
    assert.equal(startOf({ url: clip.file_url, title: "Outro" }), 0, "a song with none: never the file's");
    assert.equal(startOf({ id: "m1", url: clip.file_url, title: "Hino" }), 3, "the file itself, from the Mídia");
    assert.equal(startOf({ id: "bm1", url: clip.file_url, title: "Hino" }), 3, "an Escola material on that file, a song's title or not: the file's (DEZ-338)");
    // A row whose slides are not a list never takes the player down.
    assert.equal(startLookup(rows, [{ title: "Hino", audio_url: "u", start_at: "20", follow_mode: "marks", slides: {} }])({ url: "u", title: "Hino" }), 20);
});

test("the Mídia's line and the patch Aplicar gives back", () => {
    assert.equal(trimSummary({ ...clip, end_at: null }), "Toca o arquivo inteiro");
    assert.equal(trimSummary({ ...clip, start_at: 3 }), "Começa em 0:03 · termina em 3:20 · fade 2 s");
    assert.equal(trimSummary({ ...clip, end_fade: 0 }), "Termina em 3:20 · corte");
    assert.equal(trimSummary({ ...clip, end_at: null, start_at: 12.5 }), "Começa em 0:12,5");
    assert.equal(endTimeText(222.5), "3:42,5");
    assert.deepEqual(trimPatch({ start_at: 3, end_at: 8, end_fade: 2, audio_url: "x", intro_mode: "title" }), { start_at: 3, end_at: 8, end_fade: 2 });
    assert.deepEqual(trimPatch({ start_at: null }), { start_at: null });
    assert.deepEqual(trimPatch(undefined), {});
});

