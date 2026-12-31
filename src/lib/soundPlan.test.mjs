import { test } from "node:test";
import assert from "node:assert/strict";
import { soundPlan, mediaSoundOf, stillFading, heard, heardSince, BELL_MS } from "./soundPlan.js";
import { screenExitMs, videoExitMs, ghostStart, ghostTrack } from "./exitFade.js";
import { applyOp, emptyState, restoreState } from "../../shared/live-state.mjs";
import { applyBatch } from "../../shared/live-batch.mjs";
import { restoreArgs, undoEndOps } from "./console/restore.js";
import { stageFromTool, stageOp } from "./console/stage.js";

const T0 = 1_000_000;
const run = (ops, state = emptyState(T0)) => ops.reduce((s, [op, args, now = T0]) => applyOp(s, op, args, now), state);
const video = { kind: "video", url: "keryx-media://v.mp4", title: "Abertura" };

test("nothing on air plays nothing", () => {
    assert.deepEqual(soundPlan(emptyState(T0), T0), { media: null, video: null, audio: null, track: null, notice: null, chime: null, bell: null });
    assert.equal(soundPlan(null, T0).media, null);
});

test("the media layer sounds while it is a video on screen", () => {
    const s = run([["media.show", video]]);
    assert.equal(soundPlan(s, T0).media.url, video.url);
    assert.equal(mediaSoundOf(s).url, video.url);
    // A picture has no sound.
    assert.equal(soundPlan(run([["media.show", { kind: "image", url: "keryx-media://a.png" }]]), T0).media, null);
    // An aviso or a tool over it still silences it: they are the main layer.
    assert.equal(soundPlan(applyOp(s, "tool.show", { mode: "clock" }, T0 + 1), T0 + 1).media, null);
});

test("Tela preta and the Logo only cover the screens: the sound goes on under them (DEZ-101)", () => {
    const media = run([["media.show", video]]);
    const notice = run([["communication.show", { item: { type: "announcement", text: "Bem-vindos", background_audio: "/media/x.mp3", sound_alert: true } }]]);
    const song = run([["content.show", { title: "Hino", slides: ["um"], audio: "keryx-media://hino.mp3" }]]);
    for (const mode of ["black", "logo"]) {
        for (const before of [media, notice, song]) {
            const under = applyOp(before, "screen.set", { mode, fade: 300 }, T0 + 5);
            assert.deepEqual(soundPlan(under, T0 + 5), soundPlan(before, T0 + 5), `${mode}: nothing stops, nothing starts again`);
            assert.equal(screenExitMs(heard(before), heard(under)), 0, `${mode}: no sound fades out`);
        }
        assert.equal(mediaSoundOf(applyOp(media, "screen.set", { mode }, T0)).url, video.url);
    }
    // Esc under the cover takes the sound out on its fade, a clip's too.
    const black = applyOp(media, "screen.set", { mode: "black" }, T0 + 5);
    assert.equal(screenExitMs(heard(black), heard(applyOp(black, "clear", { fade: 300 }, T0 + 9))), 300);
    const clip = run([["video.show", video], ["screen.set", { mode: "black" }]]);
    assert.equal(videoExitMs(heard(clip), heard(applyOp(clip, "clear", { fade: 300 }, T0 + 9))), 300);
});

test("KERYX opens on Tela preta: an aviso left on air from before does not sound under it", () => {
    const left = run([["communication.show", { item: { type: "announcement", text: "Oi", background_audio: "/media/x.mp3", sound_alert: true } }]]);
    const back = restoreState(JSON.parse(JSON.stringify(left)), T0 + 60_000);
    const quiet = soundPlan(back, T0 + 60_000, T0 + 60_000);
    assert.equal(quiet.notice, null);
    assert.equal(quiet.chime, null);
    assert.ok(soundPlan(applyOp(back, "screen.set", { mode: "show" }, T0 + 61_000), T0 + 61_000, T0 + 60_000).notice, "it does once the screens show it");
});

test("an aviso the engine found on air uncovered sounds on under a cover, and its chime rings once", () => {
    // The engine opened (or was made again) after it went up.
    const on = run([["communication.show", { item: { type: "announcement", text: "Oi", background_audio: "/media/x.mp3", sound_alert: true } }]]);
    let since = T0 + 60_000;
    const plan = (st) => { since = heardSince(since, st); return soundPlan(st, T0 + 61_000, since); };
    const first = plan(on);
    assert.ok(first.notice);
    const black = applyOp(on, "screen.set", { mode: "black" }, T0 + 61_000);
    assert.deepEqual(plan(black), first, "nothing stops");
    assert.deepEqual(plan(applyOp(black, "screen.set", { mode: "show" }, T0 + 62_000)), first);
    // The live state not read yet, or covered since it opened: still waiting.
    assert.equal(heardSince(5, null), 5);
    assert.equal(heardSince(5, black), 5);
});

test("the video and audio channels always sound, under Tela preta too", () => {
    const s = run([["video.show", video], ["audio.show", { kind: "audio", url: "keryx-media://a.mp3" }], ["screen.set", { mode: "black" }]]);
    const p = soundPlan(s, T0);
    assert.equal(p.video.url, video.url);
    assert.equal(p.audio.url, "keryx-media://a.mp3");
});

test("a song's own playback plays with its text", () => {
    const s = run([["content.show", { title: "Hino", slides: ["um"], audio: "keryx-media://hino.mp3" }]]);
    assert.deepEqual(soundPlan(s, T0).track, { src: "keryx-media://hino.mp3", key: s.content.startedAt });
});

test("an aviso's background audio and chime", () => {
    const s = run([["communication.show", { item: { type: "announcement", text: "Bem-vindos", background_audio: "/media/x.mp3", sound_alert: true } }]]);
    const p = soundPlan(s, T0);
    assert.deepEqual(p.notice, { src: "/media/x.mp3", key: s.communication.startedAt });
    assert.equal(p.chime, s.communication.startedAt);
    const quiet = run([["communication.show", { item: { type: "announcement", text: "Oi" } }]]);
    assert.equal(soundPlan(quiet, T0).notice, null);
    assert.equal(soundPlan(quiet, T0).chime, null);
});

test("an activity's discussion time rings once as it runs out", () => {
    const slide = { text: "Converse", activity: { kind: "discussion", minutes: 1 } };
    let s = run([["content.show", { kind: "text", slides: [slide] }]]);
    assert.equal(soundPlan(s, T0).bell, null); // not started
    s = applyOp(s, "content.reveal", {}, T0);
    const end = T0 + 60_000;
    assert.equal(soundPlan(s, end - 1).bell, null);
    assert.equal(soundPlan(s, end).bell, end);
    assert.equal(soundPlan(s, end + BELL_MS + 1).bell, null);
    // The groups talk under Tela preta or the Logo: the bell calls them back
    // all the same, once (DEZ-350).
    for (const mode of ["black", "logo"]) {
        const covered = applyOp(s, "screen.set", { mode }, T0 + 5000);
        assert.equal(soundPlan(covered, end - 1).bell, null);
        assert.equal(soundPlan(covered, end).bell, end, mode);
        assert.equal(soundPlan(applyOp(covered, "screen.set", { mode: "show" }, end + 1000), end + 1000).bell, end, "the same ring, not a second one");
    }
    // Another item over the question is what the class is on now: no bell.
    assert.equal(soundPlan(applyOp(s, "media.show", video, T0 + 5000), end).bell, null);
});

test("the Escola's Timer de discussão rings as it ends, and no other timer does (DEZ-350, owner 2026-12-27)", () => {
    const [op, args] = stageOp(stageFromTool("timer", { minutes: 2, bell: true }));
    const s = applyOp(emptyState(T0), op, args, T0);
    const end = T0 + 120_000;
    assert.equal(soundPlan(s, end - 1).bell, null);
    assert.equal(soundPlan(s, end).bell, end);
    assert.equal(soundPlan(s, end + BELL_MS).bell, null, "a window opened later stays quiet");
    assert.equal(soundPlan(applyOp(s, "screen.set", { mode: "black" }, T0 + 5000), end).bell, end, "under Tela preta too");
    // More time given: it rings at the new end.
    const more = applyOp(s, "tool.adjust", { deltaMs: 60_000 }, T0 + 5000);
    assert.equal(soundPlan(more, end).bell, null);
    assert.equal(soundPlan(more, end + 60_000).bell, end + 60_000);
    // Put back by Voltar ao anterior or a Desfazer it still rings.
    assert.equal(restoreArgs({ layer: "tool", data: s.tool })[1].bell, true);
    // Off the air, or another item in its place: no bell.
    assert.equal(soundPlan(applyOp(s, "tool.clear", {}, T0 + 5000), end).bell, null);
    const [, plain] = stageOp(stageFromTool("timer", { minutes: 2 }));
    assert.equal("bell" in plain, false);
    const other = applyOp(emptyState(T0), "tool.show", plain, T0);
    assert.equal(soundPlan(other, end).bell, null);
    assert.equal("bell" in other.tool, false);
});

// EXT-001: a song's Fim fades its clip out for up to 10 s, and a Desfazer
// inside that fade played the file again under the copy still going down.
test("the same file playing again takes the place of the copy still fading out, and that one never comes back", () => {
    const { url } = video;
    const song = (show) => run([[show, video], ["content.show", { title: "Canto", slides: ["um"], ends: { url, at: 60, fade: 10 } }]]);
    for (const [show, layer, ms, item] of [["video.show", "video", videoExitMs, (v) => v.video], ["media.show", "media", screenExitMs, mediaSoundOf]]) {
        // (The media layer is the main one: over the lyrics.)
        const on = layer === "media" ? applyOp(song("audio.show"), show, video, T0) : song(show);
        // As the engine does with each change: the ghost, then what still sounds.
        let track = ghostStart(heard(on), on.rev);
        let gone = [];
        const hear = (live, at) => {
            track = ghostTrack(track, heard(live), live.rev, ms, at);
            const left = track.ghost && track.ghost.until > at ? item(track.ghost.from) : null;
            const plan = soundPlan(live, at);
            const still = stillFading(left ? [{ key: track.ghost.key, item: left, until: track.ghost.until }] : [], plan, gone);
            gone = still.gone;
            return [plan[layer]?.url || null, still.fading.map((e) => e.item.url)];
        };
        const fim = applyOp(on, "clear", { ended: true, soundFade: 10_000 }, T0 + 60_000);
        assert.deepEqual(hear(fim, T0 + 60_000), [null, [url]], `${layer}: it goes on its own fade`);
        const back = applyBatch(applyOp, fim, undoEndOps(on, fim.updatedAt, fim).map(([op, args]) => ({ op, args })), T0 + 62_000);
        assert.deepEqual(hear(back, T0 + 62_000), [url, []], `${layer}: one player, one sound`);
        // An Esc that cuts, still inside that fade: silence.
        assert.deepEqual(hear(applyOp(back, "clear", {}, T0 + 64_000), T0 + 64_000), [null, []], `${layer}: the old copy stays given up`);
    }
});

test("another file playing leaves what fades out alone; the same one on any channel does not", () => {
    const fading = [{ key: "a", item: video }, { key: "b", item: { url: "keryx-media://outro.mp3" } }];
    const plan = (over) => ({ media: null, video: null, audio: null, ...over });
    assert.deepEqual(stillFading(fading, plan()), { fading, gone: [] });
    assert.deepEqual(stillFading(fading, plan({ audio: { url: "keryx-media://novo.mp3" } })), { fading, gone: [] });
    for (const layer of ["media", "video", "audio"]) assert.deepEqual(stillFading(fading, plan({ [layer]: video })), { fading: [fading[1]], gone: ["a"] }, layer);
    assert.deepEqual(stillFading([fading[1]], plan(), ["a"]).gone, [], "one that is over is forgotten");
});
