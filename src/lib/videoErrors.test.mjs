import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { watchErrors, reloadFailed, AGAIN_MS } from "./videoErrors.js";
import { applyOp, emptyState } from "../../shared/live-state.mjs";

// A <video> as far as an error goes: load() starts over, fail() is the player giving up.
function fakeVideo() {
    const el = new EventTarget();
    el.error = null;
    el.loads = 0;
    el.load = () => { el.loads += 1; el.error = null; };
    el.fail = (code = 4, message = "DEMUXER_ERROR_COULD_NOT_OPEN: FFmpegDemuxer: open context failed") => { el.error = { code, message }; el.dispatchEvent(new Event("error")); };
    return el;
}
const watched = (el, at) => { const said = []; const stop = watchErrors(el, (code) => said.push(code), () => at.now); return { said, stop }; };

test("a file that will not play is tried once more, then reported (FUNC-003)", () => {
    const el = fakeVideo(), at = { now: 5 };
    const { said, stop } = watched(el, at);
    el.fail();
    assert.deepEqual([el.loads, said], [1, []], "the disk waking up, a sound device pulled out: loading again is enough");
    at.now += 40;
    el.fail();
    assert.deepEqual([el.loads, said], [1, [4]], "again at once: it is the file");
    stop();
    el.fail();
    assert.deepEqual(said, [4], "not this player's any more");
});

test("an error far from the last one gets its own second try", () => {
    const el = fakeVideo(), at = { now: 5 };
    const { said } = watched(el, at);
    el.fail(2);
    at.now += AGAIN_MS + 1;
    el.fail(3);
    assert.deepEqual([el.loads, said], [2, []]);
});

test("the sound's way out failing never takes the picture off the screens", () => {
    const el = fakeVideo(), at = { now: 5 };
    const { said } = watched(el, at);
    el.fail(3, "AUDIO_RENDERER_ERROR: audio render error");
    el.fail(3, "AUDIO_RENDERER_ERROR: audio render error");
    assert.deepEqual([el.loads, said], [1, []]);
});

test("an element that comes from the pool already failed is loaded again, so the same item sent again says so again", () => {
    const el = fakeVideo(), at = { now: 5 };
    el.error = { code: 4, message: "" };
    const { said } = watched(el, at);
    assert.equal(el.loads, 1);
    el.fail(4, undefined);
    el.fail(4, undefined);
    assert.deepEqual(said, [4]);
});

test("the same file asked for again after it failed (twice in a list, sent again) is tried again and reported again", () => {
    const el = fakeVideo(), at = { now: 5 };
    const { said } = watched(el, at);
    el.fail();
    el.fail();
    reloadFailed(el);
    assert.equal(el.loads, 2);
    el.fail();
    assert.deepEqual(said, [4, 4], "an element that failed raises no error by itself: the second one stayed black");
    reloadFailed(Object.assign(fakeVideo(), { load: () => assert.fail("one that plays is left alone") }));
    reloadFailed(null);
});

// A list of audios stops at its last track, broken or not, and the player loads
// a failed file again at every change of its playback: refusing the last one was
// such a change, so it was loaded, refused and said again without end.
test("the last audio of a list that will not open is refused once, and again only when Tocar asks for it", () => {
    const el = fakeVideo(), at = { now: 5 };
    const items = ["a", "b"].map((n) => ({ kind: "audio", url: `keryx-media://${n}.mp3`, title: n }));
    let live = applyOp(emptyState(1), "audio.playlist", { items, index: 1 }, 1);
    // LiveVideo's effect: any change of the playback comes through here.
    const change = (op, args) => { const was = live; live = applyOp(was, op, args, at.now += 30); if (live !== was) reloadFailed(el); };
    watchErrors(el, (refused) => { // projection.refuse
        const { url, shownAt, playlistIndex: fromIndex } = live.audio;
        change("audio.advance", { fromIndex, refused, url, shownAt });
    }, () => at.now);
    // It fails each time it is loaded; -> how many changes that made on air.
    const settle = () => { const { rev } = live; for (let i = 0; i < 50 && !el.error; i += 1) el.fail(); return live.rev - rev; };
    assert.equal(settle(), 1);
    assert.deepEqual([live.audio.playlistIndex, live.audio.playback.paused, live.refused.url], [1, true, items[1].url]);
    change("transport", { layer: "audio", action: "volume", volume: 40 });
    assert.equal(settle(), 0, "the volume moved: nothing new to say");
    const said = live.refused.at;
    change("transport", { layer: "audio", action: "play" });
    assert.equal(settle(), 1);
    assert.ok(live.refused.at > said && live.audio.playback.paused, "Tocar: tried again, and said again");
});

// Every window plays the file and every one fails with it: only the window
// that watches (watchStart: the sound engine, the preview's Projeção) reports.
test("only the watching window reports, and all three sounds of the engine are watched", () => {
    const read = (p) => fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "..", p), "utf8");
    assert.match(read("components/projection/LiveVideo.jsx"), /reloadFailed\(videoRef\.current\);\s+syncRef\.current\(\);[\s\S]{0,200}item\?\.shownAt/, "a new send of the same file");
    assert.match(read("components/projection/LiveVideo.jsx"), /watchErrors\(el, \(code\) => \{ if \(callbacks\.current\.watchStart\)/);
    const engine = read("pages/SoundEngine.jsx");
    for (const layer of ["audio", "video"]) assert.match(engine, new RegExp(`<LiveVideo item=\\{(plan\\.)?${layer}\\}[^>]*? watchStart`), layer);
    assert.match(engine, /<LiveMediaView media=\{plan\.media\} watchStart/);
    assert.match(read("pages/Projection.jsx"), /<LiveVideo item=\{audio\}[^>]*? watchStart/);
});
