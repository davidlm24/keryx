// An aviso with music of its own over the player's (mark 24 of the December
// audit, owner's pick A): "A música do player pausa e volta depois. Quando o
// aviso sai, a lista continua de onde parou, com a entrada suave de sempre."
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createNoticeMusic, noticeStore } from "./noticeMusic.js";
import { createAirWatch } from "./airWatch.js";
import { markNotices } from "./noticeFiles.js";
import { undoEndOps, undoVideoLeft } from "./restore.js";
import { sequenceNow } from "./noticeList.js";
import { sendOps } from "./sendChain.js";
import { stageFromMedia, stageFromPiece, stageOp } from "./stage.js";
import { withTransitions } from "./transitions.js";
import { soundPlan } from "../soundPlan.js";
import { applyOp, emptyState, livePosition } from "../../../shared/live-state.mjs";
import { applyBatch } from "../../../shared/live-batch.mjs";

const T = 1_000_000;
const http = (f) => `http://127.0.0.1:7700/media/${f}`;
const list = { items: ["a", "b"].map((id) => ({ kind: "audio", id, url: http(`${id}.mp3`), title: id })), transition: { mode: "cut" } };
const loud = (more = {}) => ({ id: "n", type: "countdown", title: "Contagem", duration: 60, background_audio: http("contagem.mp3"), ...more });
const quiet = { id: "q", type: "announcement", title: "Almoço", duration: 5 };
const prefs = { media_transition: "cut", pause_fade_ms: 200 };

// The console over an air: every change is looked at, as its effect does.
function air(music = createNoticeMusic(), p = prefs) {
    let doc = emptyState(T);
    let at = T;
    const sent = [];
    const look = () => {
        const ops = music(doc, p);
        if (!ops) return;
        sent.push(...ops.map(([op, a]) => `${op} ${a.layer} ${a.action}`));
        doc = applyBatch(applyOp, doc, ops.map(([op, args]) => ({ op, args: withTransitions(op, args, p) })), at);
        look();
    };
    return {
        sent,
        get doc() { return doc; },
        get at() { return at; },
        act(sec, op, args = {}) { at = T + sec * 1000; doc = Array.isArray(op) ? applyBatch(applyOp, doc, op, at) : applyOp(doc, op, args, at); look(); return doc; },
        plays: () => { const { audio, notice } = soundPlan(doc, at); return [audio?.playback.paused === false ? audio.url : null, notice?.src || null].filter(Boolean); },
    };
}

test("the player's list pauses under the aviso and goes on from there, fading", () => {
    const a = air();
    a.act(0, "audio.playlist", list);
    a.act(30, "communication.show", { item: loud() });
    assert.deepEqual(a.plays(), [http("contagem.mp3")], "one sound");
    assert.deepEqual([a.doc.audio.playback.position, a.doc.audio.playback.ramp.to], [30, 0]);
    a.act(90, "communication.clear");
    assert.deepEqual(a.plays(), [http("a.mp3")]);
    const { playback, playlist } = a.doc.audio;
    assert.equal(Math.round(livePosition(playback, T + 91_000)), 31);
    assert.deepEqual([playback.ramp.to, playback.ramp.ms, playlist.length], [1, 200, 2]);
    assert.deepEqual(a.sent, ["transport audio pause", "transport audio play"]);
});

test("an aviso whose music is not here does not stop the player's: nothing would play in its place", () => {
    const a = air();
    a.act(0, "audio.playlist", list);
    const [row] = markNotices([loud()], new Map([[http("contagem.mp3"), "missing"]]));
    const [op, args] = stageOp(stageFromPiece(row));
    a.act(30, op, args);
    assert.equal(a.doc.communication.item.id, "n", "it is on the screens");
    assert.deepEqual([a.plays(), a.sent], [[http("a.mp3")], []]);
});

test("in a sequence it is back for the aviso with no music, and pauses at the next one with it", () => {
    const a = air();
    a.act(0, "audio.show", { ...list.items[0], transition: { mode: "cut" } });
    a.act(10, "communication.show", { playlist: [loud(), loud({ id: "m" }), quiet], index: 0 });
    a.act(20, "communication.advance", { fromIndex: 0 });
    assert.deepEqual(a.plays(), [http("contagem.mp3")]);
    a.act(30, "communication.advance", { fromIndex: 1 });
    assert.deepEqual(a.plays(), [http("a.mp3")]);
    a.act(35, "communication.advance", { fromIndex: 2 });
    assert.deepEqual(a.plays(), [http("contagem.mp3")]);
    assert.deepEqual(a.sent.map((s) => s.split(" ")[2]), ["pause", "play", "pause"]);
});

test("only what was playing comes back, and the operator's hand on the player wins", () => {
    const paused = air();
    paused.act(0, "audio.playlist", list);
    paused.act(5, "transport", { layer: "audio", action: "pause" });
    paused.act(10, "communication.show", { item: loud() });
    paused.act(20, "communication.clear");
    assert.deepEqual([paused.sent, paused.doc.audio.playback.paused], [[], true]);
    // Tocar in the player during the aviso, then Pausar: his from there.
    const hand = air();
    hand.act(0, "audio.playlist", list);
    hand.act(10, "communication.show", { item: loud() });
    hand.act(12, "transport", { layer: "audio", action: "play" });
    assert.deepEqual(hand.sent, ["transport audio pause"], "not paused again");
    hand.act(15, "transport", { layer: "audio", action: "pause" });
    hand.act(20, "communication.clear");
    assert.equal(hand.doc.audio.playback.paused, true);
    // The bar dragged while it waits: from the new second.
    const seek = air();
    seek.act(0, "audio.playlist", list);
    seek.act(10, "communication.show", { item: loud() });
    seek.act(12, "transport", { layer: "audio", action: "seek", time: 50 });
    seek.act(20, "communication.clear");
    assert.deepEqual([seek.doc.audio.playback.paused, seek.doc.audio.playback.position], [false, 50]);
    // Played to its end already: nothing to pause, nothing starts over.
    const over = air();
    over.act(0, "audio.show", { ...list.items[0], transition: { mode: "cut" } });
    over.act(40, "audio.ended", { url: http("a.mp3") });
    over.act(50, "communication.show", { item: loud() });
    over.act(60, "communication.clear");
    assert.deepEqual(over.sent, []);
});

test("Esc takes the music with it; Desfazer brings both back, and it still goes on after the aviso", () => {
    const a = air();
    a.act(0, "audio.playlist", list);
    a.act(30, "communication.show", { item: loud() });
    const before = a.doc;
    a.act(40, "clear");
    assert.equal(a.doc.audio, null);
    a.act(44, undoEndOps(before, T + 40_000).map(([op, args, more]) => ({ op, args: withTransitions(op, args, prefs), ...more })));
    assert.deepEqual([a.doc.audio.playback.paused, a.doc.communication.item.id], [true, "n"]);
    a.act(60, "communication.clear");
    assert.deepEqual([a.plays(), a.doc.audio.playback.position], [[http("a.mp3")], 30]);
    // A fundo musical, which Esc leaves playing: it comes back with Esc.
    const bed = air();
    bed.act(0, "audio.show", { ...list.items[0], bed: true, transition: { mode: "cut" } });
    bed.act(10, "communication.show", { item: loud() });
    bed.act(20, "clear");
    assert.equal(bed.doc.audio.playback.paused, false);
});

test("another sound sent meanwhile takes its place: nothing of the old one comes back", () => {
    const a = air();
    a.act(0, "audio.playlist", list);
    a.act(30, "communication.show", { item: loud() });
    a.act(40, "audio.show", { kind: "audio", url: http("c.mp3"), title: "c", transition: { mode: "cut" } });
    a.act(50, "communication.clear");
    assert.deepEqual([a.sent, a.doc.audio.url], [["transport audio pause"], http("c.mp3")]);
});

// The owner's answer of 2026-12-27: "Silence the aviso's music. Only the sound
// you just started plays; the aviso stays on screen without music."
const send = (a, sec, op, args, p = prefs) => a.act(sec, op, withTransitions(op, args, p));
const song = { kind: "audio", url: http("c.mp3"), title: "c" };
const clip = { kind: "video", url: http("clipe.mp4"), title: "Clipe" };

test("a sound started over an aviso with music silences the aviso's, which stays on the screens", () => {
    for (const [op, args] of [["audio.show", song], ["audio.show", { ...song, bed: true }], ["audio.playlist", { items: [song] }], ["video.show", clip]]) {
        const a = air();
        send(a, 0, "communication.show", { item: loud() });
        send(a, 10, op, args);
        assert.equal(soundPlan(a.doc, a.at).notice, null, op);
        assert.equal((a.doc.audio || a.doc.video).playback.paused, false);
        assert.deepEqual([a.doc.communication.item.id, a.doc.communication.startedAt, a.sent], ["n", T, []], "it is still on, its count untouched");
        // The sound stopped: the aviso does not start singing again by itself.
        send(a, 20, a.doc.audio ? "audio.clear" : "video.clear", {});
        assert.deepEqual(a.plays(), []);
        // The same aviso sent again is a new one.
        send(a, 30, "communication.show", { item: loud() });
        assert.deepEqual(a.plays(), [http("contagem.mp3")]);
    }
    // Nothing that sounds: the aviso's music plays on.
    const mute = air();
    send(mute, 0, "communication.show", { item: loud() });
    send(mute, 10, "video.show", { ...clip, muted: true });
    assert.deepEqual(mute.plays(), [http("contagem.mp3")]);
});

test("Tocar, or Próximo, on the music that waits is a sound started too; the bar and the volume are not", () => {
    for (const [op, args] of [["transport", { layer: "audio", action: "play" }], ["playlist.goTo", { layer: "audio", index: 1 }]]) {
        const a = air();
        send(a, 0, "audio.playlist", { items: list.items });
        send(a, 10, "communication.show", { item: loud() });
        send(a, 12, "transport", { layer: "audio", action: "seek", time: 40 });
        send(a, 13, "transport", { layer: "audio", action: "volume", volume: 0.5 });
        assert.deepEqual(a.plays(), [http("contagem.mp3")]);
        send(a, 15, op, args);
        assert.deepEqual(a.plays(), [a.doc.audio.url], op);
        send(a, 20, "transport", { layer: "audio", action: "pause" });
        send(a, 30, "communication.clear", {});
        assert.deepEqual([a.plays(), a.sent], [[], ["transport audio pause"]], "his from there");
    }
    // The Mídia under the aviso is not heard: nothing gives way to it.
    const under = air();
    send(under, 0, "media.show", clip);
    send(under, 5, "transport", { layer: "media", action: "pause" });
    under.act(10, [{ op: "communication.show", args: { item: loud() } }]);
    if (under.doc.media) {
        send(under, 15, "transport", { layer: "media", action: "play" });
        assert.deepEqual(under.plays(), [http("contagem.mp3")]);
    }
});

test("in a sequence the sound started stays for all of it, Anterior too, and Tocar junto keeps both", () => {
    const many = { playlist: [loud(), quiet, loud({ id: "m" })], index: 0 };
    for (const from of [0, 1]) {
        const a = air();
        send(a, 0, "communication.show", { ...many, index: from });
        send(a, 5, "audio.show", song);
        for (let i = 0; i < 3; i++) {
            send(a, 10 + i, "communication.advance", { fromIndex: (from + i) % 3 });
            assert.deepEqual(a.plays(), [song.url], `from ${from}, step ${i}`);
        }
        assert.deepEqual(a.sent, []);
    }
    const long = air();
    send(long, 0, "communication.show", { playlist: Array.from({ length: 25 }, (_, i) => loud({ id: `n${i}` })), index: 3 });
    send(long, 5, "audio.show", song);
    long.act(10, sequenceNow(long.doc).step(-1).map(([op, args]) => ({ op, args })));
    assert.deepEqual([long.doc.communication.playlistIndex, long.plays()], [2, [song.url]]);
    const mix = { ...prefs, media_transition: "mix" };
    const both = air(createNoticeMusic(), mix);
    send(both, 0, "communication.show", { item: loud() }, mix);
    send(both, 10, "audio.show", song, mix);
    assert.deepEqual(both.plays(), [song.url, http("contagem.mp3")]);
});

test("Esc and its Desfazer: the aviso silenced comes back silent, the song sounding", () => {
    const a = air();
    send(a, 0, "communication.show", { item: loud() });
    send(a, 10, "audio.show", song);
    const before = a.doc;
    a.act(20, "clear");
    a.act(22, undoEndOps(before, T + 20_000).map(([op, args, more]) => ({ op, args: withTransitions(op, args, prefs), ...more })));
    assert.deepEqual([a.doc.communication.item.id, a.plays(), a.sent], ["n", [song.url], []]);
});

test("a clip that became sound for the aviso plays on when its picture comes back", () => {
    const url = http("clipe.mp4");
    for (const toVideo of [true, false]) {
        for (const back of ["Desfazer", "Mostrar o vídeo"]) {
            const send = (a, stage, sec) => { const [op, args] = stageOp(stage); return a.act(sec, sendOps(stage, { op, args, live: a.doc, now: T + sec * 1000 })); };
            const a = air();
            const before = send(a, stageFromMedia({ id: "m", type: "video", title: "Clipe", file_url: url }, { toVideo }), 0);
            const after = send(a, stageFromPiece(loud()), 10);
            assert.deepEqual([a.plays(), a.doc.audio.url], [[http("contagem.mp3")], url]);
            if (back === "Desfazer") a.act(20, undoVideoLeft(a.doc, { before, after, now: T + 20_000 }).map(([op, args, more]) => ({ op, args, ...more })));
            else a.act(20, "audio.toMedia");
            const seen = a.doc.video || a.doc.media;
            assert.deepEqual([seen.url, seen.playback.paused, seen.playback.position, a.doc.communication], [url, false, 10, null], back);
        }
    }
    // Paused by hand before the aviso: it stays so.
    const hand = air();
    hand.act(0, "audio.show", { kind: "video", url });
    hand.act(5, "transport", { layer: "audio", action: "pause" });
    hand.act(10, "communication.show", { item: loud() });
    hand.act(20, "audio.toMedia");
    assert.equal(hand.doc.media.playback.paused, true);
});

test("locked, the player cannot be moved: it goes on when the screens are unlocked", () => {
    const a = air();
    a.act(0, "audio.playlist", list);
    a.act(30, "communication.show", { item: loud() });
    a.act(35, "screens.lock", { locked: true });
    a.act(40, "communication.clear");
    assert.equal(a.doc.audio.playback.paused, true);
    a.act(50, "screens.lock", { locked: false });
    assert.equal(a.doc.audio.playback.paused, false);
});

test("Tocar junto is the church's word for two sounds; an aviso with no music touches nothing", () => {
    const mix = air(createNoticeMusic(), { ...prefs, media_transition: "mix" });
    mix.act(0, "audio.playlist", list);
    mix.act(30, "communication.show", { item: loud() });
    assert.deepEqual([mix.sent, mix.plays().length], [[], 2]);
    const a = air();
    a.act(0, "audio.playlist", list);
    a.act(30, "communication.show", { item: quiet });
    assert.deepEqual(a.sent, []);
});

test("the console opened again, and the modo treino, go on with what was held", async () => {
    const kept = new Map();
    const session = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) };
    const a = air(createNoticeMusic(noticeStore(session)));
    a.act(0, "audio.playlist", list);
    const on = a.act(30, "communication.show", { item: loud() });
    const off = applyOp(on, "communication.clear", {}, T + 60_000);
    assert.deepEqual(createNoticeMusic(noticeStore(session))(off, prefs)?.[0][1].action, "play");
    // While the console trains, the real air is airWatch's.
    let doc = off;
    const music = createNoticeMusic({ get: () => ({ key: on.communication.startedAt, held: { url: on.audio.url, shownAt: on.audio.shownAt, position: 30 } }), set() {} });
    createAirWatch({ live: () => doc, now: () => T + 60_000, endOf: () => null, music: (d) => music(d, prefs), send: async (ops) => { doc = applyBatch(applyOp, doc, ops.map(([op, args]) => ({ op, args })), T + 60_000); } })();
    await Promise.resolve();
    assert.equal(doc.audio.playback.paused, false);
    const src = (f) => readFileSync(new URL(`../../components/console/${f}`, import.meta.url), "utf8");
    assert.match(src("useConsole.js"), /useNoticeMusic\(/);
    assert.match(src("useRealAir.js"), /music:/);
});
