import test from "node:test";
import assert from "node:assert/strict";
import { applyOp, emptyState } from "../../../shared/live-state.mjs";
import { applyBatch } from "../../../shared/live-batch.mjs";
import { restoreArgs, undoEndOps } from "./restore.js";
import { withTransitions } from "./transitions.js";
import { movedUnder } from "./airActions.js";
import { playerLayer } from "./player.js";
import { coverOf } from "../network/remoteView.js";
import { videoOnAir } from "../layouts.js";
import { shift } from "../../../electron/liveClock.cjs";

const T = 1_000_000;
const run = (state, ops, at = T + 10) => ops.reduce((s, [op, args]) => applyOp(s, op, args, at), state);
const song = (s) => applyOp(s, "content.show", { kind: "lyrics", title: "Canto", slides: [{ text: "um" }, { text: "dois" }, { text: "três" }], style: { font_size: "large" } }, T);

test("Desfazer after Esc puts the song back on the same slide", () => {
    const before = applyOp(song(emptyState(T)), "content.goTo", { index: 2 }, T + 1);
    const after = run(applyOp(before, "clear", {}, T + 2), undoEndOps(before));
    assert.equal(after.content.title, "Canto");
    assert.equal(after.content.index, 2);
    assert.deepEqual(after.content.slides, before.content.slides);
    assert.equal(after.screen, "show");
});

test("a picture over the song comes back over it; the video channel and Tela preta too", () => {
    let before = song(emptyState(T));
    before = applyOp(before, "media.show", { kind: "image", url: "keryx-media://a.png", title: "Foto" }, T + 1);
    before = applyOp(before, "video.show", { kind: "video", url: "keryx-media://v.mp4", title: "Clipe", poster: "keryx-media://v.webp" }, T + 2);
    before = applyOp(before, "screen.set", { mode: "black" }, T + 3);
    const after = run(applyOp(before, "clear", {}, T + 4), undoEndOps(before));
    assert.equal(after.content.title, "Canto");
    assert.equal(after.media.title, "Foto");
    assert.equal(after.video.title, "Clipe");
    assert.equal(after.video.poster, "keryx-media://v.webp", "with its still, for the previews");
    assert.equal(after.screen, "black");
});

test("Desfazer brings the music back at the second it stopped (paused stays paused, mix, fade-in, follow)", () => {
    // The music on the audio channel and a muted video on the projector (Tocar
    // junto, or a video the operator turned down to 0).
    let before = applyOp(emptyState(T), "audio.show", { kind: "audio", url: "keryx-media://hino.mp3", title: "Hino", volume: 0.7 }, T);
    before = applyOp(before, "media.show", { kind: "video", url: "keryx-media://v.mp4", title: "Clipe", volume: 0 }, T + 1);
    before = applyOp(before, "video.show", { kind: "video", url: "keryx-media://w.mp4", title: "Telão", volume: 0.4, transition: { mode: "mix" } }, T + 2);
    const ended = applyOp(before, "clear", { fade: 300 }, T + 42_000);
    assert.equal(ended.audio, null, "Esc stops the music (Rodada G3)");
    assert.equal(ended.leaving.length, 1, "fading out with the screens");
    // As the console sends them: with the church's Transições (Suave, 0,2 s).
    const prefs = { media_transition: "fade", media_transition_ms: 500, pause_fade_ms: 200 };
    const ops = undoEndOps(before, ended.updatedAt).map(([op, args]) => [op, withTransitions(op, args, prefs)]);
    const back = run(ended, ops, T + 42_100);
    assert.equal(back.audio?.title, "Hino", "the music is back");
    assert.deepEqual(back.audio.playback, { paused: false, position: 42, at: T + 42_100, volume: 0.7, ramp: { at: T + 42_100, ms: 200, from: 0, to: 1 } }, "at the second Esc stopped it, rising over the pause fade");
    assert.deepEqual(back.leaving, [], "the copy still fading stops leaving: one player, one sound");
    assert.equal(back.media.playback.volume, 0, "nothing hushes anything (mix)");
    assert.equal(back.video.playback.volume, 0.4);
    // Paused music comes back paused, where it was; a list at its item.
    let list = applyOp(emptyState(T), "audio.playlist", { items: [{ url: "keryx-media://a.mp3" }, { url: "keryx-media://b.mp3" }], index: 1 }, T);
    list = applyOp(list, "transport", { layer: "audio", action: "pause" }, T + 30_000);
    const listOps = undoEndOps(list, T + 60_000);
    assert.deepEqual(listOps.map(([op]) => op), ["audio.playlist"], "music alone can be undone");
    const again = run(applyOp(list, "clear", {}, T + 60_000), listOps.map(([op, a]) => [op, withTransitions(op, a, prefs)]), T + 61_000);
    assert.deepEqual([again.audio.url, again.audio.playlistIndex, again.audio.playback.paused, again.audio.playback.position, again.audio.playback.ramp], ["keryx-media://b.mp3", 1, true, 30, undefined]);
    // A song following its playback: the automatic lyrics come back with it.
    const slides = [{ text: "um", start: 0 }, { text: "dois", start: 20 }];
    let synced = applyOp(emptyState(T), "content.show", { kind: "lyrics", title: "Canto", slides, follow: { source: "audio", url: "keryx-media://pb.mp3" } }, T);
    synced = applyOp(synced, "audio.show", { url: "keryx-media://pb.mp3" }, T);
    const [show] = undoEndOps(synced, T + 25_000);
    assert.deepEqual([show[0], show[1].follow.source, show[1].follow.url], ["content.show", "audio", "keryx-media://pb.mp3"]);
    assert.equal(run(applyOp(synced, "clear", {}, T + 25_000), undoEndOps(synced, T + 25_000), T + 25_100).content.follow.source, "audio");
});

test("an aviso or a tool over the song comes back over it", () => {
    const aviso = applyOp(song(emptyState(T)), "communication.show", { item: { type: "text", title: "Aviso", text: "Culto às 19h" } }, T + 1);
    assert.deepEqual(undoEndOps(aviso).map(([op]) => op), ["content.show", "communication.show"]);
    assert.equal(run(applyOp(aviso, "clear", {}, T + 2), undoEndOps(aviso)).communication.item.title, "Aviso");
    // (A tool and an aviso replace each other: never both on air.)
    const timer = applyOp(song(emptyState(T)), "tool.show", { mode: "timer", durationMs: 300000 }, T + 1);
    const back = run(applyOp(timer, "clear", {}, T + 2), undoEndOps(timer));
    assert.equal(back.tool.mode, "timer");
    assert.equal(back.content.title, "Canto");
});

// The song's Fim leaves on air what is not the song's (audit DEZ-001): its
// Desfazer puts back the song alone, under what covers it.
test("Desfazer of a song's Fim: the song comes back under the aviso, the timer or Tela preta", () => {
    const url = "keryx-media://pb.mp3";
    const synced = (s) => applyOp(applyOp(s, "audio.show", { url }, T), "content.show", { kind: "lyrics", title: "Canto", slides: [{ text: "um", start: 0 }], ends: { url, at: 60, fade: 3 }, follow: { source: "audio", url } }, T);
    const covers = [["communication.show", { item: { text: "Culto às 19h" } }], ["tool.show", { mode: "timer", durationMs: 300000 }], ["media.show", { kind: "image", url: "keryx-media://a.png" }], ["screen.set", { mode: "black" }], ["screen.set", { mode: "logo" }]];
    for (const [op, args] of covers) {
        let before = applyOp(emptyState(T), "background.default", { background: { kind: "color", value: "#112233" } }, T);
        before = applyOp(synced(applyOp(before, "background.set", { kind: "color", value: "#445566" }, T)), op, args, T + 1);
        const ended = applyOp(before, "clear", { ended: true, fade: 300, soundFade: 3000 }, T + 60_000);
        const ops = undoEndOps(before, ended.updatedAt, ended);
        const back = run(ended, ops, T + 62_000);
        assert.deepEqual([back.content.title, back.audio.url, back.audio.playback.position], ["Canto", url, 60], op);
        // What covered it was never touched: the timer keeps its count.
        assert.deepEqual([back.communication, back.tool, back.media, back.screen], [before.communication, before.tool, before.media, before.screen], op);
        assert.equal(back.background.value, "#445566", "over the Fundo it had");
    }
    // Another music on air through the Fim is not started again.
    const other = applyOp(applyOp(emptyState(T), "video.show", { kind: "video", url: "keryx-media://v.mp4" }, T), "content.show", { title: "Canto", slides: [{ text: "um" }], ends: { url: "keryx-media://v.mp4", at: 60, fade: 3 } }, T);
    const mixed = applyOp(other, "audio.show", { url, transition: { mode: "mix" } }, T + 1);
    const gone = applyOp(mixed, "clear", { ended: true, soundFade: 3000 }, T + 60_000);
    assert.equal(gone.audio, mixed.audio);
    assert.deepEqual(undoEndOps(mixed, gone.updatedAt, gone).map(([op]) => op), ["content.show", "video.show"]);
    // A song with a clip of its own: the clip comes back under Tela preta and
    // the Logo too, though a clip sent takes them off (DEZ-096).
    for (const mode of ["black", "logo"]) {
        const before = applyOp(other, "screen.set", { mode }, T + 1);
        const ended = applyOp(before, "clear", { ended: true, soundFade: 3000 }, T + 60_000);
        const back = run(ended, undoEndOps(before, ended.updatedAt, ended), T + 62_000);
        assert.deepEqual([back.content.title, back.video.url, back.screen], ["Canto", "keryx-media://v.mp4", mode]);
    }
});

test("nothing was on air: nothing to undo (not even Tela preta)", () => {
    assert.deepEqual(undoEndOps(null), []);
    assert.deepEqual(undoEndOps(applyOp(emptyState(T), "screen.set", { mode: "black" }, T)), []);
});

test("a history entry still restores as before (Voltar ao anterior)", () => {
    const s = applyOp(song(emptyState(T)), "content.clear", {}, T + 1);
    const [op, args] = restoreArgs(s.history[0]);
    assert.equal(op, "content.show");
    assert.equal(args.title, "Canto");
    assert.throws(() => restoreArgs({ layer: "nada", data: {} }));
});

test("Desfazer after Esc also puts back the Fundo the item was over (Esc put the Fundo padrão)", () => {
    let before = applyOp(emptyState(T), "background.default", { background: { kind: "color", value: "#101010" } }, T);
    before = applyOp(before, "background.set", { kind: "generator", value: "aurora", title: "Aurora" }, T);
    before = applyOp(before, "content.show", { kind: "lyrics", title: "Canto", slides: [{ text: "a" }] }, T + 1);
    const ended = applyOp(before, "clear", {}, T + 2);
    assert.equal(ended.background.value, "#101010");
    const ops = undoEndOps(before);
    assert.equal(ops[0][0], "background.set");
    const back = ops.reduce((s, [op, args]) => applyOp(s, op, args, T + 3), ended);
    assert.equal(back.background.value, "aurora");
    assert.equal(back.content.title, "Canto");
});

test("a song put back keeps its Fim and its beginning (owner 2026-11-12)", () => {
    const ends = { url: "keryx-media://pb.mp3", at: 30, fade: 3 };
    const on = applyOp(emptyState(T), "content.show", { kind: "lyrics", title: "Canto", slides: [{ text: "um" }], ends, introMode: "title" }, T);
    const entry = { layer: "content", data: on.content };
    const [op, args] = restoreArgs(entry);
    assert.equal(op, "content.show");
    assert.deepEqual(args.ends, ends);
    assert.equal(args.introMode, "title");
    // Desfazer after Esc: the Fim is back on air.
    const after = run(applyOp(on, "clear", {}, T + 2), undoEndOps(on));
    assert.deepEqual(after.content.ends, ends);
});

test("a song put back keeps its Início; its own video starts there again (2026-11-28)", () => {
    const starts = { url: "keryx-media://clip.mp4", at: 4 };
    let on = applyOp(emptyState(T), "video.show", { kind: "video", url: starts.url, position: 4, fadeIn: 150 }, T);
    on = applyOp(on, "content.show", { kind: "lyrics", title: "Canto", slides: [{ text: "um" }], starts }, T);
    const [, args] = restoreArgs({ layer: "content", data: on.content });
    assert.deepEqual(args.starts, starts);
    const video = undoEndOps(on).find(([op]) => op === "video.show");
    assert.equal(video[1].position, 4, "the video channel comes back at the Início");
    assert.equal(video[1].fadeIn, 150);
    // A video of the projector's media layer too.
    const m = { ...applyOp(emptyState(T), "media.show", { kind: "video", url: starts.url }, T), content: { kind: "lyrics", starts, slides: [{ text: "um" }], index: 0 } };
    assert.equal(undoEndOps(m).find(([op]) => op === "media.show")[1].position, 4);
    // Another video: from its start.
    const other = applyOp(emptyState(T), "video.show", { kind: "video", url: "keryx-media://outro.mp4" }, T);
    assert.equal(undoEndOps({ ...other, content: { kind: "lyrics", starts, slides: [], index: 0 } }).find(([op]) => op === "video.show")[1].position, undefined);
});

// O fundo musical (owner 2026-12-01): Esc leaves it playing, so its Desfazer
// puts back what left (the verse) and never restarts the fundo.
test("undoEndOps: a fundo musical is never put back (it never stopped)", () => {
    let s = applyOp(emptyState(1), "audio.show", { kind: "audio", url: "http://m/fundo.mp3", title: "Fundo", bed: true }, 1000);
    s = applyOp(s, "content.show", { kind: "bible", title: "João 3", slides: [{ text: "16" }] }, 2000);
    const ops = undoEndOps(s, 3000);
    assert.deepEqual(ops.map(([op]) => op), ["content.show"]);
    // A plain sound comes back as before.
    const plain = applyOp(emptyState(1), "audio.show", { kind: "audio", url: "http://m/a.mp3", title: "A" }, 1000);
    assert.deepEqual(undoEndOps(plain, 2000).map(([op]) => op), ["audio.show"]);
});

// EXT-006: a Desfazer is one change, so a verse and the clip over it came back
// with one time, and a clip of the same moment as the text is the song's own:
// the phone and the console stopped saying that it covers the words, and the
// Palco went back to them.
test("Desfazer keeps which layer went up first: a clip sent apart still covers the text, a song's own does not", () => {
    const verse = ["content.show", { kind: "bible", title: "João 3", slides: ["um", "dois"] }];
    const clip = ["video.show", { kind: "youtube", url: "https://youtu.be/x" }];
    const music = ["audio.show", { url: "keryx-media://a.mp3" }];
    const undo = (before) => {
        const ended = applyOp(before, "clear", {}, T + 9000);
        return applyBatch(applyOp, ended, undoEndOps(before, ended.updatedAt).map(([op, args, more]) => ({ op, args, ...more })), T + 10_000);
    };
    const says = (s) => [coverOf(s), movedUnder(s, applyOp(s, "content.next", {}, T + 11_000)), videoOnAir(s)?.url || null, playerLayer(s)];
    const sent = (...sends) => sends.reduce((s, ops, i) => applyBatch(applyOp, s, ops.map(([op, args]) => ({ op, args })), T + i * 1000), emptyState(T));
    const under = "O slide mudou por baixo: o vídeo está por cima.";
    for (const [name, before, expected] of [
        ["the clip over the verse", sent([verse], [clip]), ["Vídeo", under, "https://youtu.be/x", "video"]],
        ["the verse under a clip already there", sent([clip], [verse]), ["Vídeo", under, null, "video"]],
        ["the song with its clip", sent([clip, verse]), ["", "", null, "video"]],
        ["the music put on last", sent([clip, verse], [music]), ["", "", null, "audio"]],
    ]) {
        assert.deepEqual(says(before), expected, name);
        const back = undo(before);
        assert.deepEqual(says(back), expected, `${name}, after Desfazer`);
        assert.deepEqual(says(undo(back)), expected, `${name}, after another`);
        assert.equal(back.updatedAt, T + 10_000);
        assert.ok(back.content.startedAt > T + 9900 && back.video.shownAt > T + 9900, "they went up now, a moment apart at most");
    }
});

test("Desfazer keeps it too with the computer's clock put back in between (DEZ-316)", () => {
    const H = 3_600_000;
    const verse = (s, at) => applyOp(s, "content.show", { kind: "bible", title: "João 3", slides: ["um"], ends: { url: "keryx-media://p.mp3", at: 60, fade: 3 } }, at);
    const clip = (s, at) => applyOp(s, "video.show", { kind: "youtube", url: "https://youtu.be/x" }, at);
    for (const [first, last, palco] of [[verse, clip, "https://youtu.be/x"], [clip, verse, null]]) {
        const before = last(shift(first(emptyState(T), T), -H), T - H + 5000);
        const at = T - H + 60_000;
        assert.equal(videoOnAir(before)?.url || null, palco);
        for (const [end, args] of [["Esc", {}], ["the song's Fim", { ended: true, startedAt: before.content.startedAt }]]) {
            const ended = applyOp(before, "clear", args, at);
            const ops = undoEndOps(before, at, args.ended ? ended : null).map(([op, a, more]) => ({ op, args: a, ...more }));
            assert.equal(videoOnAir(applyBatch(applyOp, ended, ops, at + 2000))?.url || null, palco, `${end}, ${palco}`);
        }
    }
});

// The other end that has a Desfazer: a song's Fim takes only the song, and the
// clip sent over it ("Tocar junto") stays with the time it had.
test("Desfazer of a song's Fim: under the clip that stayed on air, the song came first again", () => {
    const url = "keryx-media://p.mp3";
    const song = [["audio.show", { url }], ["content.show", { kind: "lyrics", title: "Hino", slides: ["um", "dois"], ends: { url, at: 60, fade: 3 } }]];
    const clip = [["video.show", { kind: "youtube", url: "https://youtu.be/x" }]];
    const send = (s, ops, at) => applyBatch(applyOp, s, ops.map(([op, args, more]) => ({ op, args, ...more })), at);
    for (const [first, last, palco] of [[song, clip, "https://youtu.be/x"], [clip, song, null]]) {
        let s = send(send(emptyState(T), first, T), last, T + 1000);
        for (const at of [T + 60_000, T + 120_000]) {
            const fim = applyOp(s, "clear", { ended: true, startedAt: s.content.startedAt, soundFade: 3000 }, at);
            assert.equal(fim.content, null);
            assert.equal(fim.video.shownAt, s.video.shownAt, "the clip is not the song's");
            const back = send(fim, undoEndOps(s, fim.updatedAt, fim), at + 2000);
            assert.equal(videoOnAir(back)?.url || null, palco);
            assert.equal(coverOf(back), "Vídeo");
            assert.deepEqual([back.audio.shownAt, back.updatedAt, back.video.shownAt], [at + 2000, at + 2000, s.video.shownAt], "the music starts now");
            s = back;
        }
    }
});
