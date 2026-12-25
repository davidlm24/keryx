import test from "node:test";
import assert from "node:assert/strict";
import { airedAt, applyOp, emptyState, slidesUnder } from "./live-state.mjs";
import { applyBatch, withBatch } from "./live-batch.mjs";

const T = 1_000_000;
const start = (ops) => ops.reduce((s, [op, args], i) => applyOp(s, op, args, T + i), emptyState(T));
const song = (title, more = {}) => [
    { op: "audio.show", args: { kind: "audio", url: `keryx-media://${title}.mp3`, title, transition: { mode: "fade", ms: 1000 } } },
    { op: "background.set", args: { kind: "color", value: "#112233" } },
    { op: "content.show", args: { kind: "lyrics", title, slides: ["um", "dois"], fade: 500, ...more } },
    { op: "session.item", args: { itemId: `item-${title}` }, optional: true },
];

test("a send is one change at one moment: the fades belong to it", () => {
    const before = start([["session.start", {}], ["audio.show", { kind: "audio", url: "keryx-media://antes.mp3" }], ["content.show", { title: "Antes", slides: ["a"] }]]);
    const s = applyBatch(applyOp, before, song("A"), T + 100);
    assert.equal(s.updatedAt, T + 100);
    assert.deepEqual([s.content.title, s.audio.title, s.background.value, s.session.itemId], ["A", "A", "#112233", "item-A"]);
    assert.equal(s.fade.at, s.updatedAt, "the screens fade it in");
    assert.equal(s.leaving[0].at, s.updatedAt, "and the music before leaves with it");
    assert.equal(s.history[0].title, "Antes");
});

test("one refused leaves everything as it was; an optional one is only skipped (DEZ-409)", () => {
    const before = start([["content.show", { title: "Antes", slides: ["a"] }]]);
    const huge = song("A", { slides: ["x".repeat(20_001)] });
    assert.throws(() => applyBatch(applyOp, before, huge, T + 100), /./);
    assert.equal(before.audio, null);
    const items = song("A");
    items[3] = { op: "session.item", args: { itemId: {} }, optional: true };
    assert.equal(applyBatch(applyOp, before, items, T + 100).content.title, "A");
    assert.throws(() => applyBatch(applyOp, before, "nada", T), /inválida/);
    assert.throws(() => applyBatch(applyOp, before, Array(21).fill({ op: "clear" }), T), /inválida/);
    assert.throws(() => applyBatch(applyOp, before, [{ op: "batch", args: { ops: [] } }], T), /desconhecida/, "never one inside another");
});

test("a cut in it does not cut what another op of the same change fades", () => {
    const before = start([["media.show", { kind: "video", url: "keryx-media://v.mp4", title: "Vídeo" }]]);
    const s = applyBatch(applyOp, before, [{ op: "media.toAudio", args: { fade: 600 } }, { op: "content.show", args: { title: "Hino", slides: ["a"] } }], T + 100);
    assert.deepEqual(s.fade, { ms: 600, at: T + 100 });
    assert.equal(applyBatch(applyOp, before, [{ op: "content.show", args: { title: "Hino", slides: ["a"] } }], T + 100).fade, null);
});

test("two entries of one change keep a time each in Voltar ao anterior", () => {
    const before = start([["content.show", { title: "Hino", slides: ["a"] }]]);
    const s = applyBatch(applyOp, before, [{ op: "media.show", args: { kind: "image", url: "keryx-media://f.jpg", title: "Foto" } }, { op: "tool.show", args: { mode: "clock" } }], T + 100);
    assert.deepEqual(s.history.map((h) => [h.title, h.at]).slice(0, 2), [["Foto", T + 100], ["Hino", T + 99]]);
});

test("the song under a video that becomes sound is not what was on air: the video is the newest", () => {
    const VIDEO = { kind: "video", url: "keryx-media://v.mp4", title: "Vídeo" };
    const ops = [{ op: "media.toAudio" }, { op: "tool.show", args: { mode: "clock" } }];
    const before = start([["content.show", { title: "Hino", slides: ["a", "b"] }], ["media.show", VIDEO, T + 10]]);
    const s = applyBatch(applyOp, applyOp(before, "content.goTo", { index: 1, auto: true }, T + 20), ops, T + 100);
    assert.deepEqual(s.history.map((h) => [h.title, h.at]), [["Vídeo", T + 100], ["Hino", T + 1]], "once, as the video covered it");
    assert.equal(s.history[0].at, s.audio.shownAt, "the Voltar knows its sound by it");
    // Nothing remembered it (put back under the video): it stays in the list, after it.
    const apart = applyBatch(applyOp, { ...before, history: [] }, ops, T + 100);
    assert.deepEqual(apart.history.map((h) => h.title).sort(), ["Hino", "Vídeo"]);
});

test("withBatch leaves every other op to the rules", () => {
    const run = withBatch(applyOp);
    const s = run(emptyState(T), "content.show", { title: "Hino", slides: ["a"] }, T + 1);
    assert.equal(s.content.title, "Hino");
    assert.equal(run(s, "batch", { ops: [{ op: "content.next" }] }, T + 2), s, "nothing moved: the same document");
    assert.throws(() => run({ ...s, locked: true }, "batch", { ops: song("A") }, T + 2), (e) => e.status === 423);
});

test("`ago`: an item put back with the others counts as put up that much before them (EXT-006)", () => {
    const ops = (ago) => [{ op: "content.show", args: { title: "Hino", slides: ["a"], fade: 500 }, ago }, { op: "video.show", args: { kind: "youtube", url: "https://youtu.be/x" } }];
    const s = applyBatch(applyOp, start([]), ops(1), T + 100);
    assert.deepEqual([s.content.startedAt, s.video.shownAt, s.updatedAt, s.fade], [T + 99, T + 100, T + 100, { ms: 500, at: T + 100 }], "still one change");
    for (const none of [undefined, 0, -5, "x", null]) assert.equal(applyBatch(applyOp, start([]), ops(none), T + 100).content.startedAt, T + 100);
    // An op that puts nothing up is not touched by it.
    const on = start([["content.show", { title: "Hino", slides: ["a", "b"] }]]);
    assert.equal(applyBatch(applyOp, on, [{ op: "content.next", ago: 5 }], T + 100).content.startedAt, on.content.startedAt);
    assert.equal(applyBatch(applyOp, on, [{ op: "background.set", args: { kind: "color", value: "#112233" }, ago: 5 }], T + 100).background.value, "#112233");
    // `than`: before a clip that is still there; gone meanwhile, as if without it.
    const clip = start([["video.show", { kind: "youtube", url: "https://youtu.be/x" }]]);
    const under = [{ op: "content.show", args: { title: "Hino", slides: ["a"], under: true }, ago: 1, than: "video" }];
    assert.equal(applyBatch(applyOp, clip, under, T + 100).content.startedAt, clip.video.shownAt - 1);
    assert.equal(applyBatch(applyOp, start([]), under, T + 100).content.startedAt, T + 99);
});

test("`as`: an item put back with one that never left has its very time (a song under its own clip)", () => {
    const show = (more) => [{ op: "content.show", args: { title: "Hino", slides: ["a", "b"] }, ...more }];
    const clip = start([["video.show", { kind: "video", url: "keryx-media://c.mp4" }]]);
    const s = applyBatch(applyOp, clip, show({ as: "video" }), T + 100);
    assert.deepEqual([s.content.startedAt, s.content.moved, s.video === clip.video, slidesUnder(s)], [clip.video.shownAt, undefined, true, false]);
    // The clock was put right since it went up: the two read the same still.
    const moved = applyBatch(applyOp, { ...clip, video: { ...clip.video, moved: 7000 } }, show({ as: "video" }), T + 100);
    assert.deepEqual([airedAt(moved.content), slidesUnder(moved)], [clip.video.shownAt + 7000, false]);
    // Gone meanwhile, or no layer at all: as any item put up now.
    for (const [on, as] of [[start([]), "video"], [clip, "x"], [clip, "constructor"], [clip, null]]) assert.equal(applyBatch(applyOp, on, show({ as }), T + 100).content.startedAt, T + 100);
    // Only what this change puts up.
    const on = start([["content.show", { title: "Hino", slides: ["a", "b"] }], ["video.show", { kind: "youtube", url: "https://youtu.be/x" }, T + 10]]);
    assert.equal(applyBatch(applyOp, on, [{ op: "content.goTo", args: { index: 1 }, as: "video" }], T + 100).content.startedAt, on.content.startedAt);
});

test("`follow`: a song put back has its letra automática as it was, never what a page makes up (DEZ-008)", () => {
    const slides = [{ text: "um", start: 0 }, { text: "dois", start: 20 }];
    const show = (follow) => ({ op: "content.show", args: { title: "Hino", slides, follow } });
    const put = (follow, was) => applyBatch(applyOp, start([]), [{ ...show(follow), follow: was }], T + 100).content.follow;
    const url = "keryx-media://pb.mp3";
    assert.deepEqual(put({ source: "audio", url }, { source: "audio", url, paused: true, offset: 0, clock: null, pausedIndex: 1 }), { source: "audio", url, paused: true, offset: 0, clock: null, pausedIndex: 1 });
    const clock = { paused: false, position: 3, at: T };
    assert.deepEqual(put({ source: "clock" }, { source: "clock", paused: false, offset: 2, clock, pausedIndex: null }), { source: "clock", paused: false, offset: 2, clock, pausedIndex: null });
    // A send says nothing: afresh. Another source, or one the song no longer has: left alone.
    assert.equal(put({ source: "clock" }, undefined).clock, null);
    assert.equal(put({ source: "clock" }, { source: "time", paused: false, clock }).clock, null);
    assert.equal(put(null, { source: "clock", paused: false, clock }), null);
    // Out of shape: a clock that does not run waits for Iniciar.
    assert.deepEqual(put({ source: "clock" }, { source: "clock", paused: false, offset: "x", clock: { position: NaN, at: T }, pausedIndex: {} }), { source: "clock", paused: true, offset: 0, clock: null, pausedIndex: null });
    const on = start([["content.show", { title: "Hino", slides, follow: { source: "clock" } }]]);
    assert.equal(applyBatch(applyOp, on, [{ op: "content.next", follow: { source: "clock", paused: false, clock } }], T + 100).content.follow.clock, null, "only what this change puts up");
});

test("`since`: an aviso put back counts from when it had gone up, never from what a page makes up (DEZ-008)", () => {
    const item = { type: "countdown", text: "O culto começa em", duration: 600 };
    const at = (more, op = "communication.show", args = { item }) => applyBatch(applyOp, start([["communication.show", { item }]]), [{ op, args, ...more }], T + 100).communication.startedAt;
    assert.equal(at({ since: T - 5000 }), T - 5000);
    for (const since of [undefined, null, "5", NaN, 0, -1, T + 101]) assert.equal(at({ since }), T + 100, String(since));
    assert.equal(at({ since: T - 5000 }, "tool.clear", {}), T, "only what this change puts up");
});

test("a history entry says the Fundo it was over, not the one that took its place (DEZ-009)", () => {
    const run = withBatch(applyOp);
    const bg = (value) => ({ kind: "color", value });
    const send = (s, title, value, at) => run(s, "batch", { ops: [...(value ? [{ op: "background.set", args: bg(value) }] : []), { op: "content.show", args: { title, slides: ["a"] } }] }, at);
    const papel = run(run(emptyState(T), "background.default", { background: bg("#101010") }, T), "background.set", bg("#101010"), T);
    const song = send(papel, "Hino", "#223344", T + 1);
    // As a send goes: the passage's Fundo first, then the passage.
    let s = send(song, "João 3", "#445566", T + 2);
    assert.deepEqual([s.history[0].title, s.history[0].background.value, s.background.value], ["Hino", "#223344", "#445566"]);
    assert.equal(s.history[0].data, song.content, "still the item itself");
    // One op alone: Esc, Limpar, a picture over it.
    for (const [op, args] of [["clear", {}], ["text.clear", {}], ["content.clear", {}], ["media.show", { kind: "image", url: "keryx-media://a.png" }]]) assert.equal(run(song, op, args, T + 2).history[0].background.value, "#223344", op);
    // Over the papel de parede, or nothing: nothing to put back.
    s = send(send(papel, "Oração", null, T + 1), "João 3", "#445566", T + 2);
    assert.deepEqual([s.history[0].title, "background" in s.history[0]], ["Oração", false]);
    assert.equal("background" in run(send(emptyState(T), "Oração", null, T + 1), "clear", {}, T + 2).history[0], false);
    // An entry from before keeps its own.
    s = run(run(song, "batch", { ops: [{ op: "content.show", args: { title: "João 3", slides: ["a"] } }] }, T + 2), "background.set", bg("#998877"), T + 3);
    assert.equal(run(s, "clear", {}, T + 4).history.find((h) => h.title === "Hino").background.value, "#223344");
});
