import test from "node:test";
import assert from "node:assert/strict";
import { applyOp, emptyState } from "../../../shared/live-state.mjs";
import { applyBatch } from "../../../shared/live-batch.mjs";
import { createAirWatch } from "./airWatch.js";
import { endLookup } from "./mediaEnd.js";

const T0 = 1_000_000;
const URL = "http://m/hino.mp3";
const CLIP = "http://m/clipe.mp4";

// The real document, changed only by what the watch sends (and by `act`).
function air(rows = []) {
    let doc = emptyState(T0);
    let at = T0;
    let lookup = endLookup(rows);
    const sent = [];
    const changes = [];
    const tick = createAirWatch({
        live: () => doc,
        now: () => at,
        send: async (ops) => { changes.push(ops.map(([op]) => op)); sent.push(...ops); doc = applyBatch(applyOp, doc, ops.map(([op, args]) => ({ op, args })), at); },
        endOf: (item) => lookup(item),
    });
    return {
        sent,
        changes,
        get doc() { return doc; },
        act: (op, args) => { doc = applyOp(doc, op, args, at); },
        rows: (list) => { lookup = endLookup(list); },
        // Time that passed with nobody watching here (before the training).
        wait: (sec) => { at = T0 + sec * 1000; },
        // Ten times a second, as the console's interval, up to `sec`.
        play: async (sec) => { while (at < T0 + sec * 1000) { at += 100; tick(); await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); } },
    };
}

const song = (more = {}) => ({ kind: "lyrics", title: "Hino", slides: [{ text: "Um", start: 2 }, { text: "Dois", start: 5 }, { text: "Três", start: 8 }], follow: { source: "audio", url: URL }, ...more });

test("the church's lyrics go on with their playback while the console trains (DEZ-010)", async () => {
    const a = air();
    a.act("audio.show", { kind: "audio", url: URL, title: "Hino" });
    a.act("content.show", song());
    assert.equal(a.doc.content.intro, true, "the introduction first");
    await a.play(2.5);
    assert.equal(a.doc.content.intro, undefined);
    assert.equal(a.doc.content.index, 0);
    await a.play(5.5);
    assert.equal(a.doc.content.index, 1);
    await a.play(9);
    assert.equal(a.doc.content.index, 2);
    assert.equal(a.sent.length, 3, "one op a mark");
    assert.ok(a.sent.every(([op, args]) => op === "content.goTo" && args.auto === true));
    assert.ok(a.sent.every(([, args]) => args.of === a.doc.content.startedAt), "of this item, never one that went on air meanwhile (DEZ-412)");
    assert.equal(a.doc.audio.playback.paused, false);
});

test("a paused letra automática and locked screens keep their slide", async () => {
    const a = air();
    a.act("audio.show", { kind: "audio", url: URL, title: "Hino" });
    a.act("content.show", song());
    a.act("screens.lock", { locked: true });
    await a.play(6);
    assert.equal(a.sent.length, 0);
    a.act("screens.lock", { locked: false });
    await a.play(6.5);
    assert.equal(a.doc.content.index, 1);
});

test("a song's Fim takes it off the church's screens, once, when its media crosses the mark", async () => {
    const a = air();
    a.act("audio.show", { kind: "audio", url: URL, title: "Hino" });
    a.act("content.show", song({ ends: { url: URL, at: 10, fade: 3 } }));
    await a.play(9.5);
    assert.ok(a.doc.content);
    await a.play(11);
    assert.equal(a.doc.content, null);
    assert.equal(a.doc.audio, null);
    assert.equal(a.doc.ended?.url, URL, "an end, for the Autoplay");
    assert.deepEqual(a.sent.filter(([op]) => op === "clear"), [["clear", { ended: true, startedAt: T0, soundFade: 3000 }]]);
});

test("a song already past its Fim when the training starts plays on (as the console's own watcher)", async () => {
    const a = air();
    a.act("audio.show", { kind: "audio", url: URL, title: "Hino", position: 12 });
    a.act("content.show", song({ ends: { url: URL, at: 10, fade: 3 } }));
    await a.play(2);
    assert.equal(a.sent.filter(([op]) => op === "clear").length, 0);
});

test("a Mídia file with an end of its own leaves there, locked or not", async () => {
    const a = air([{ id: "m1", type: "video", file_url: CLIP, end_at: "4", end_fade: "1" }]);
    a.act("media.show", { kind: "video", url: CLIP, title: "Clipe", id: "m1" });
    a.act("screens.lock", { locked: true });
    await a.play(3.5);
    assert.ok(a.doc.media);
    await a.play(5);
    assert.equal(a.doc.media, null);
    assert.deepEqual(a.sent, [["media.clear", { fade: 1000, soundFade: 1000, ended: true, shownAt: T0 }]]);
});

test("a file whose row left the Mídia meanwhile keeps the end it had, and one moved behind it plays on", async () => {
    const rows = [{ id: "m1", type: "video", file_url: CLIP, end_at: "4", end_fade: "0" }];
    const a = air(rows);
    a.act("media.show", { kind: "video", url: CLIP, title: "Clipe", id: "m1" });
    await a.play(1);
    a.rows([]);
    await a.play(5);
    assert.equal(a.doc.media, null, "as the console's own watcher (createEndWatch)");
    // Its Fim moved behind the playhead before the training: let play on then, and now.
    const b = air([{ id: "m1", type: "video", file_url: CLIP, end_at: "4", end_fade: "0" }]);
    b.act("media.show", { kind: "video", url: CLIP, title: "Clipe", id: "m1" });
    b.wait(6);
    await b.play(8);
    assert.ok(b.doc.media);
    assert.deepEqual(b.sent, []);
    const c = air();
    c.act("audio.show", { kind: "audio", url: URL, title: "Hino" });
    c.act("content.show", song({ follow: undefined, ends: { url: URL, at: 5, fade: 0 } }));
    c.wait(6);
    await c.play(8);
    assert.ok(c.doc.content && c.doc.audio);
    assert.deepEqual(c.sent, []);
});

test("an audio file's end is one change, as the console's own watcher sends it", async () => {
    const a = air([{ id: "m1", type: "audio", file_url: URL, end_at: "4", end_fade: "1" }]);
    a.act("audio.show", { kind: "audio", url: URL, title: "Hino", id: "m1" });
    await a.play(5);
    assert.equal(a.doc.audio, null);
    assert.equal(a.doc.ended?.url, URL);
    assert.deepEqual(a.changes, [["audio.ended", "audio.clear"]]);
});

test("a send the main process refuses never stops the watch", async () => {
    let doc = applyOp(applyOp(emptyState(T0), "audio.show", { kind: "audio", url: URL }, T0), "content.show", song(), T0);
    let at = T0 + 2500;
    let tries = 0;
    const tick = createAirWatch({ live: () => doc, now: () => at, endOf: () => null, send: async ([[op, args]]) => { tries += 1; if (tries === 1) throw new Error("fora"); doc = applyOp(doc, op, args, at); } });
    tick();
    await new Promise((r) => setTimeout(r, 0));
    at = T0 + 5500;
    tick();
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(doc.content.index, 1);
});
