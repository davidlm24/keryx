import test from "node:test";
import assert from "node:assert/strict";
import { rowEnd, endLookup, layerEnds, beforeEnd, pastEnd, endOps, endLengthOf, parseEndTime, endTimeText, endPatch, airPosition, DEFAULT_END_FADE } from "./mediaEnd.js";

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

test("the ops: a single file leaves with its fade and ended, a list goes on", () => {
    const end = { at: 200, fade: 2 };
    assert.deepEqual(endOps({ layer: "media", end, item: {} }), [["media.clear", { fade: 2000, ended: true }]]);
    assert.deepEqual(endOps({ layer: "media", end, item: { playlist: [1, 2], playlistIndex: 1 } }), [["media.advance", { fromIndex: 1, fade: 2000 }]]);
    assert.deepEqual(endOps({ layer: "video", end, item: {} }), [["video.clear", { fade: 2000, ended: true }]]);
    assert.deepEqual(endOps({ layer: "audio", end, item: { url: "u" } }), [["audio.ended", { url: "u" }], ["audio.clear", { fade: 2000 }]]);
    assert.deepEqual(endOps({ layer: "audio", end, item: { playlist: [1], playlistIndex: 0 } }), [["audio.advance", { fromIndex: 0 }]]);
    assert.deepEqual(endOps({ layer: "video", end: { at: 1, fade: 0 }, item: {} }), [["video.clear", { fade: 0, ended: true }]], "Corte");
});

test("the player's bar ends at the file's end", () => {
    const endOf = endLookup([clip]);
    assert.equal(endLengthOf({ id: "m1" }, endOf), 200);
    assert.equal(endLengthOf({ id: "zz" }, endOf), null);
});

test("Aqui: where the row plays on air now, by id or url; null off air", () => {
    const live = { media: null, video: { id: "m1", url: "u", playback: pb(10) }, audio: null };
    assert.equal(airPosition(live, { id: "m1" }, T0 + 2500), 12.5);
    assert.equal(airPosition(live, { id: "zz", file_url: "u" }, T0), 10);
    assert.equal(airPosition(live, { id: "zz", file_url: "other" }, T0), null);
});

test("typing the time: 3:42, 3:42,5, 222.5; empty clears; nonsense refused", () => {
    assert.equal(parseEndTime("3:42"), 222);
    assert.equal(parseEndTime("3:42,5"), 222.5);
    assert.equal(parseEndTime("222.5"), 222.5);
    assert.equal(parseEndTime(" "), null);
    assert.ok(Number.isNaN(parseEndTime("3:75")));
    assert.ok(Number.isNaN(parseEndTime("abc")));
    assert.equal(endTimeText(222.5), "3:42,5");
    assert.equal(endTimeText(222), "3:42");
    assert.equal(endTimeText(59.96), "1:00");
    assert.deepEqual(endPatch(clip, ""), { patch: { end_at: null } });
    assert.deepEqual(endPatch(clip, "3:00", 240), { patch: { end_at: 180 } });
    assert.match(endPatch(clip, "5:00", 240).why, /4:00/);
    assert.match(endPatch(clip, "x").why, /3:42/);
    assert.match(endPatch(clip, "0").why, /depois do começo/);
});
