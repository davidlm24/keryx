import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createAsks, createWanted, onePerStage, sendOps } from "./sendChain.js";
import { stageFromSong, stageOp } from "./stage.js";
import { setVideoFiles } from "../videoFiles.js";
import { applyOp, emptyState } from "../../../shared/live-state.mjs";
import { applyBatch } from "../../../shared/live-batch.mjs";

const T = 1_000_000;
const song = (id, more = {}) => ({ id, title: `Hino ${id}`, lyrics: "Um\n\nDois", audio_url: `keryx-media://${id}.mp3`, ...more });
const chain = (stage, live, sound = null) => {
    const [op, args] = stageOp(stage);
    return sendOps(stage, { op, args: { ...args, fundo: { kind: "color", value: "#112233" } }, live, sound });
};
const run = (live, ops, at) => applyBatch(applyOp, live, ops, at);

test("a send is a whole list: the session, the sound, the Fundo, the lyrics, the Setlist's item (DEZ-408, 409, 410)", () => {
    const stage = stageFromSong(song("a"), { serviceItemId: "i1", serviceItemIndex: 2, serviceId: "c1" });
    const ops = chain(stage, emptyState(T));
    assert.deepEqual(ops.map((x) => x.op), ["session.start", "audio.show", "background.set", "content.show", "session.item"]);
    assert.equal(ops[4].optional, true, "a mark of the Setlist never holds the song back");
    assert.equal(ops.filter((x) => x.optional).length, 1);
    const s = run(emptyState(T), ops, T + 1);
    assert.deepEqual([s.content.title, s.audio.url, s.session.itemId, s.session.serviceId], ["Hino a", "keryx-media://a.mp3", "i1", "c1"]);
    // An item of another culto, the session still running: a session of that one,
    // from now (Pastor and Palco read its Setlist and its clock: DEZ-268, DEZ-227).
    const other = run(s, chain(stageFromSong(song("b"), { serviceItemId: "i9", serviceItemIndex: 0, serviceId: "c2" }), s), T + 2);
    assert.notEqual(other.session.id, s.session.id);
    assert.deepEqual([other.session.startedAt, other.session.serviceId, other.session.itemId, other.session.itemIndex, other.session.itemAt], [T + 2, "c2", "i9", 0, T + 2]);
    // One that began with no culto known goes on, and is of the item's now.
    const none = run(emptyState(T), chain(stageFromSong(song("b")), emptyState(T)), T + 1);
    assert.equal(none.session.serviceId, null);
    const known = run(none, chain(stageFromSong(song("b"), { serviceItemId: "i9", serviceItemIndex: 0, serviceId: "c2" }), none), T + 2);
    assert.deepEqual([known.session.id, known.session.serviceId, known.session.itemId], [none.session.id, "c2", "i9"]);
    // Running already, no Setlist item: neither is touched.
    assert.deepEqual(chain(stageFromSong(song("b")), s).map((x) => x.op), ["audio.show", "background.set", "content.show"]);
    // The Fundo's padlock is read from what is on air now.
    assert.deepEqual(chain(stageFromSong(song("b")), { ...s, lockedLayers: ["background"] }).map((x) => x.op), ["audio.show", "content.show"]);
});

test("another culto, or a service hours later, is a session of its own, in the same change (DEZ-227)", () => {
    const HOUR = 3_600_000;
    const stage = (id, serviceId) => stageFromSong(song(id), { serviceItemId: `i-${id}`, serviceItemIndex: 0, serviceId });
    const send = (live, s, at, serviceId = null) => run(live, sendOps(s, { op: "content.show", args: stageOp(s)[1], live, serviceId, now: at }), at);
    const sunday = send(emptyState(T), stage("a", "c1"), T, "c1");
    assert.equal(sunday.session.serviceId, "c1");
    const more = send(sunday, stage("b", "c1"), T + HOUR, "c1");
    assert.deepEqual([more.session.id, more.session.startedAt], [sunday.session.id, T], "the same service goes on");
    const evening = send(more, stage("c", "c2"), T + 2 * HOUR, "c2");
    assert.notEqual(evening.session.id, sunday.session.id);
    assert.deepEqual([evening.session.serviceId, evening.session.startedAt, evening.session.itemId], ["c2", T + 2 * HOUR, "i-c"]);
    // A song of the Biblioteca: the culto the console shows.
    assert.equal(send(more, stageFromSong(song("d")), T + 2 * HOUR, "c2").session.serviceId, "c2");
    // Last week's, the shared Setlist's id the same for ever.
    const week = send(more, stage("e", "c1"), T + 7 * 24 * HOUR, "c1");
    assert.equal(week.session.startedAt, T + 7 * 24 * HOUR);
});

test("a text over a playing video, and a song with its clip", () => {
    const live = run(emptyState(T), [{ op: "session.start", args: {} }, { op: "media.show", args: { kind: "video", url: "keryx-media://v.mp4", title: "Vídeo" } }], T);
    const text = { kind: "text", id: "text:x", title: "x", slides: [{ text: "x" }], index: 0, op: "content.show", args: { kind: "text", title: "x", slides: [{ text: "x" }] } };
    assert.deepEqual(sendOps(text, { op: "content.show", args: stageOp(text)[1], live, sound: "keryx-media://v.mp4" }).map((x) => x.op), ["media.toAudio", "content.show"]);
    const clip = stageFromSong(song("c", { audio_url: "keryx-media://c.mp4", start_at: 4 }));
    const [show] = chain(clip, live);
    assert.equal(show.op, "video.show");
    assert.equal(show.args.position, 4);
    // Its still goes with it (the previews show it instead of decoding the file).
    assert.equal(show.args.poster, undefined, "none known yet");
    setVideoFiles([{ type: "video", file_url: "keryx-media://c.mp4", thumbnail_url: "keryx-media://c.webp" }]);
    const ops = chain(clip, live);
    assert.equal(ops[0].args.poster, "keryx-media://c.webp");
    assert.equal(run(live, ops, T + 1).video.poster, "keryx-media://c.webp");
    setVideoFiles([]);
});

test("a send that waited for something does not go after an Esc, nor over a newer one", () => {
    const asks = createAsks();
    const slow = asks.ask();
    assert.equal(asks.may(slow), true);
    asks.heard("clear");
    assert.equal(asks.may(slow), false, "Esc while its item was being read");
    const again = asks.ask();
    asks.heard("text.clear");
    assert.equal(asks.may(again), false, "Limpar too");
    const first = asks.ask();
    const second = asks.ask();
    asks.went(second);
    assert.equal(asks.may(first), false, "the last one asked for wins");
    assert.equal(asks.may(asks.ask()), true);
    // The song before reached its Fim: the next item still goes.
    const next = asks.ask();
    asks.heard("clear", { ended: true });
    asks.heard("alert.clear");
    asks.heard("content.next");
    assert.equal(asks.may(next), true);
    assert.equal(asks.may(null), true);
});

test("a send that waited never crosses into or out of the modo treino", () => {
    const asks = createAsks();
    const practised = asks.ask();
    asks.drop(); // Sair do treino, its chapter still being read
    assert.equal(asks.may(practised), false, "it would go to the church's screens");
    assert.equal(asks.may(asks.ask()), true, "what is asked for from here on goes");
    // Both ways, where the air changes (the hook is not mounted here).
    const hook = readFileSync(new URL("../../components/console/useConsole.js", import.meta.url), "utf8");
    assert.match(hook, /keryx\.live\.train\?\.\(withBatch\(applyOp\)\)[^\n]*\n\s*asks\.drop\(\);/);
    assert.match(hook, /keryx\.live\.untrain\?\.\(\);\n\s*asks\.drop\(\);/);
});

test("Tela preta or the Logo asked for meanwhile stays over what arrives", () => {
    const asks = createAsks();
    const slow = asks.ask();
    assert.equal(asks.cover(slow), null);
    asks.heard("screen.set", { mode: "black" });
    assert.equal(asks.may(slow), true, "it only covers: the item goes under it");
    assert.equal(asks.cover(slow), "black");
    assert.equal(asks.cover(asks.ask()), null, "asked for after it: the send shows, as always");
    asks.heard("screen.set", { mode: "show" });
    assert.equal(asks.cover(slow), null);
});

test("a chapter that took seconds only does what is still wanted (DEZ-021)", () => {
    const air = (startedAt) => ({ content: { startedAt } });
    const wanted = createWanted();
    const song = { id: "song:a" };
    // Asked for the Prévia, nothing happened meanwhile.
    const one = wanted({ prev: null, live: air(1) });
    assert.equal(one.stands({ prev: null, live: air(2) }, "prev"), true, "what went on air meanwhile does not matter to the Prévia");
    // The next song prepared while it was read.
    assert.equal(one.stands({ prev: song, live: air(1) }, "prev"), false);
    // Two asked, the first one arrives last.
    const two = wanted({ prev: song, live: air(1) });
    assert.equal(two.stands({ prev: song, live: air(1) }, "prev"), true);
    assert.equal(one.stands({ prev: null, live: air(1) }, "prev"), false);
    // Asked for the screens: something else went there, or an Esc, whoever pressed it.
    const sent = wanted({ prev: song, live: air(1) });
    assert.equal(sent.stands({ prev: null, live: air(1) }, "air"), true);
    assert.equal(sent.stands({ prev: song, live: air(9) }, "air"), false);
    assert.equal(sent.stands({ prev: song, live: { content: null } }, "air"), false);
});

test("Enter twice before the first send ends is one send (DEZ-413)", async () => {
    const once = onePerStage();
    let runs = 0;
    let done;
    const go = () => { runs += 1; return new Promise((r) => { done = r; }); };
    const stage = { id: "song:a", index: 0 };
    const a = once(stage, go);
    const b = once({ id: "song:a", index: 0 }, go);
    assert.equal(runs, 1);
    done(true);
    assert.deepEqual(await Promise.all([a, b]), [true, true], "both hear how it went");
    once(stage, go);
    assert.equal(runs, 2, "after it, the same one goes again");
    once({ id: "song:a", index: 1 }, go);
    once({ id: "song:b", index: 0 }, go);
    assert.equal(runs, 4, "another slide or another item is another send");
    const text = (itemId) => ({ op: "content.show", id: "text:Oração", index: 0, args: { ref: { serviceItemId: itemId } } });
    once(text("i1"), go);
    once(text("i2"), go);
    once({ id: "song:b", index: 0, takeId: "a" }, go);
    assert.equal(runs, 7, "two items of the Setlist with one name, and the same song in another version");
    const fails = onePerStage();
    await assert.rejects(fails(stage, async () => { throw new Error("não"); }));
    assert.equal(await fails(stage, async () => "foi"), "foi", "a send that failed never blocks the next");
});
