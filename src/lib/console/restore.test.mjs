import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { airedAt, applyOp, emptyState, followIndex, followPosition, layerHidden, restoreState, toolTime } from "../../../shared/live-state.mjs";
import { applyBatch, withBatch } from "../../../shared/live-batch.mjs";
import { historyStage, restoreArgs, undoEndOps, undoneSay } from "./restore.js";
import { withTransitions } from "./transitions.js";
import { stageFromHistory, stageOp } from "./stage.js";
import { withManualIntro } from "./content.js";
import { fundoOps } from "./backgroundSpec.js";
import { discussionTime } from "../activity.js";
import { startLookup } from "./mediaEnd.js";
import { noticeTime } from "./notice.js";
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

test("nothing was on air: nothing to undo", () => {
    assert.deepEqual(undoEndOps(null), []);
    assert.deepEqual(undoEndOps(emptyState(T)), []);
});

// FUNC-006: Esc takes Tela preta and the Logo off too, and with nothing under
// them there was no Desfazer: the screens lit up in the middle of a prayer.
test("Esc over Tela preta or the Logo alone: Desfazer covers the screens again, over the Fundo there was", () => {
    let papel = applyOp(emptyState(T), "background.default", { background: { kind: "color", value: "#101010" } }, T);
    papel = applyOp(papel, "background.set", { kind: "color", value: "#223344" }, T);
    for (const mode of ["black", "logo"]) {
        const alone = applyOp(emptyState(T), "screen.set", { mode }, T);
        assert.deepEqual(undoEndOps(alone), [["screen.set", { mode }]]);
        assert.equal(undone(alone).screen, mode);
        const over = applyOp(papel, "screen.set", { mode }, T);
        const back = undone(over);
        assert.deepEqual([back.screen, back.background.value], [mode, "#223344"]);
        assert.equal(undoneSay(alone), mode === "black" ? "Tela preta de volta." : "Logo de volta.");
        assert.equal(undoneSay(applyOp(song(emptyState(T)), "screen.set", { mode }, T)), "Projeção de volta.");
        // The song's Fim leaves them up: not started again (DEZ-001).
        assert.deepEqual(undoEndOps(alone, T + 9, alone), []);
    }
    const music = applyOp(emptyState(T), "audio.show", { url: "keryx-media://a.mp3" }, T);
    assert.equal(undoneSay(music), "Projeção e música de volta.");
    assert.equal(undoneSay(applyOp(song(emptyState(T)), "audio.show", { url: "keryx-media://a.mp3", bed: true }, T)), "Projeção de volta.");
    assert.equal(undoneSay(applyOp(song(music), "clear", { ended: true }, T), { audio: music.audio }), "Projeção de volta.");
});

// DEZ-388: the words hidden by Camadas' eye came back in front of everyone.
test("Desfazer: a layer the operator had hidden comes back hidden", () => {
    const hide = (s, layer) => applyOp(s, "layers.hide", { layer }, T + 5);
    const text = hide(song(emptyState(T)), "content");
    assert.deepEqual(undoEndOps(text).map(([op]) => op), ["content.show", "layers.hide"], "right after what it hides");
    const back = undone(text);
    assert.deepEqual([back.hiddenLayers, back.content.title], [["content"], "Canto"]);
    assert.deepEqual(undone(song(emptyState(T))).hiddenLayers, []);
    // The Fundo, over another one or the papel de parede itself.
    const papel = { kind: "color", value: "#101010" };
    let s = applyOp(emptyState(T), "background.default", { background: papel }, T);
    for (const value of ["#223344", "#101010"]) {
        const over = hide(hide(song(applyOp(s, "background.set", { kind: "color", value }, T)), "background"), "content");
        assert.equal(layerHidden(applyOp(over, "clear", {}, T + 9), "background"), false, "Esc shows the papel de parede");
        const again = undone(over);
        assert.deepEqual([[...again.hiddenLayers].sort(), again.background.value], [["background", "content"], value]);
    }
    // The next song sent still shows its words.
    assert.deepEqual(song(back).hiddenLayers, []);
});

test("a history entry still restores as before (Voltar ao anterior)", () => {
    const s = applyOp(song(emptyState(T)), "content.clear", {}, T + 1);
    const [op, args] = restoreArgs(s.history[0]);
    assert.equal(op, "content.show");
    assert.equal(args.title, "Canto");
    assert.throws(() => restoreArgs({ layer: "nada", data: {} }));
});

test("a video material's notes come back with it, playing as sound only too (DEZ-340)", () => {
    const on = applyOp(emptyState(T), "media.show", { kind: "video", url: "keryx-media://filme.mp4", title: "Filme", notes: "Parar aos 2 min" }, T);
    assert.equal(run(applyOp(on, "clear", {}, T + 2), undoEndOps(on)).media.notes, "Parar aos 2 min");
    const sound = applyOp(on, "media.toAudio", {}, T + 1);
    const back = run(applyOp(sound, "clear", {}, T + 2), undoEndOps(sound));
    assert.equal(applyOp(back, "audio.toMedia", {}, T + 9).media.notes, "Parar aos 2 min", "the eye, Esc, Desfazer, the eye again");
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
    // A video of the projector's media layer too.
    const m = { ...applyOp(emptyState(T), "media.show", { kind: "video", url: starts.url }, T), content: { kind: "lyrics", starts, slides: [{ text: "um" }], index: 0 } };
    assert.equal(undoEndOps(m).find(([op]) => op === "media.show")[1].position, 4);
    // Another video: its own second, never the song's Início.
    const other = applyOp(emptyState(T), "video.show", { kind: "video", url: "keryx-media://outro.mp4" }, T);
    assert.equal(undoEndOps({ ...other, content: { kind: "lyrics", starts, slides: [], index: 0 } }).find(([op]) => op === "video.show")[1].position, 0);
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

// What Esc took off, and the Desfazer that puts it back as the console sends
// it: one change (liveOps), with what rides beside each op.
const undone = (before, { esc = T + 420_000, at = esc + 5000, prefs = null, startOf } = {}) => {
    const ended = applyOp(before, "clear", {}, esc);
    const ops = undoEndOps(before, ended.updatedAt, null, startOf).map(([op, args, more]) => ({ op, args: withTransitions(op, args, prefs), ...more }));
    return applyBatch(applyOp, ended, ops, at);
};

test("Desfazer: a timer has the time it had left, a cronômetro what it had counted (DEZ-008)", () => {
    // 10 min, Esc at 7:00, Desfazer 5 s later: 2:55 left, not 10:00.
    const timer = applyOp(emptyState(T), "tool.show", { mode: "timer", durationMs: 600_000, text: "O culto já começa" }, T);
    let back = undone(timer);
    assert.equal(toolTime(back.tool, T + 425_000), 175_000);
    assert.deepEqual({ ...back.tool }, { ...timer.tool });
    // One the operator gave time to keeps it; one that ran out stays at zero.
    assert.equal(toolTime(undone(applyOp(timer, "tool.adjust", { deltaMs: 60_000 }, T + 5)).tool, T + 425_000), 235_000);
    assert.equal(toolTime(undone(timer, { esc: T + 700_000 }).tool, T + 705_000), 0);
    const watch = applyOp(emptyState(T), "tool.show", { mode: "stopwatch" }, T);
    back = undone(watch);
    assert.equal(toolTime(back.tool, T + 425_000), 425_000);
    // Voltar ao anterior is a fresh start: the whole time again.
    const [, args] = restoreArgs({ layer: "tool", data: timer.tool });
    assert.deepEqual([args.durationMs, args.endsAt, args.startedAt], [600_000, undefined, undefined]);
});

test("Desfazer: an aviso that counts goes on counting, any other begins its turn again (DEZ-008)", () => {
    // "O culto começa em", 10 min, Esc at 7:00, Desfazer 5 s later: 2:55 left.
    const left = (s, at) => noticeTime(s.communication.item, at - s.communication.startedAt);
    const show = (args) => applyOp(emptyState(T), "communication.show", args, T);
    const count = { type: "countdown", text: "O culto começa em", duration: 600 };
    let back = undone(show({ item: count }));
    assert.equal(left(back, T + 425_000), 175_000);
    assert.equal(left(undone(show({ item: { type: "timer", text: "Cronômetro", duration: 0 } })), T + 425_000), 425_000);
    // In "Tocar todos" too, at its place in the list.
    back = undone(show({ playlist: [{ type: "announcement", text: "Bem-vindos", duration: 20 }, count], index: 1 }));
    assert.deepEqual([back.communication.playlistIndex, left(back, T + 425_000)], [1, 175_000]);
    // An anúncio is read again from its start, never passed on at once.
    assert.equal(undone(show({ item: { type: "announcement", text: "Bem-vindos", duration: 20 } })).communication.startedAt, T + 425_000);
    // Voltar ao anterior is a fresh start.
    const [op, args] = restoreArgs({ layer: "communication", data: show({ item: count }).communication });
    assert.equal(left(applyOp(emptyState(T), op, args, T + 425_000), T + 425_000), 600_000);
});

test("Desfazer: the letra automática comes back as it was, paused or with its clock running (DEZ-008)", () => {
    const slides = [{ text: "um", start: 10 }, { text: "dois", start: 20 }, { text: "três", start: 600 }];
    const url = "keryx-media://pb.mp3";
    // Following its playback, paused on slide 1 on purpose: it does not run again.
    let s = applyOp(emptyState(T), "audio.show", { url }, T);
    s = applyOp(s, "content.show", { kind: "lyrics", title: "Canto", slides, follow: { source: "audio", url } }, T);
    s = applyOp(s, "content.goTo", { index: 0, auto: true }, T + 12_000);
    const paused = applyOp(s, "content.follow", { action: "pause" }, T + 13_000);
    let back = undone(paused);
    assert.deepEqual(back.content.follow, paused.content.follow);
    assert.equal(followIndex(back, T + 426_000), null, "the slide stays");
    // Running, it goes on running.
    assert.equal(undone(s).content.follow.paused, false);
    // The live clock and Por tempo: the band played on, so did the clock.
    for (const follow of [{ source: "clock" }, { source: "time", each: 10 }]) {
        let on = applyOp(emptyState(T), "content.show", { kind: "lyrics", title: "Canto", slides, follow }, T);
        const waiting = undone(on);
        assert.deepEqual([waiting.content.follow.paused, waiting.content.follow.clock], [true, null], "not started: it still waits for Iniciar");
        on = applyOp(on, "content.follow", { action: "start" }, T + 1000);
        on = applyOp(on, "content.goTo", { index: 1, auto: true }, T + 30_000);
        back = undone(on, { esc: T + 40_000 });
        assert.deepEqual(back.content.follow, on.content.follow, follow.source);
        assert.equal(followPosition(back, T + 45_000), 44, "where the band is now");
        assert.equal(followIndex(back, T + 45_000), 1);
        const held = applyOp(on, "content.follow", { action: "pause" }, T + 35_000);
        assert.deepEqual(undone(held, { esc: T + 40_000 }).content.follow, held.content.follow);
    }
});

// DEZ-008 with DEZ-316: what counts was on air when the computer's clock was put
// right (liveClock.cjs), and comes back with the time it had, not the jump's.
test("Desfazer after the clock was put right: an aviso, a timer and the band's clock go on where they were", () => {
    for (const jump of [600_000, -600_000]) {
        const put = (op, args, then = []) => shift(then.reduce((s, [o, a]) => applyOp(s, o, a, T), applyOp(emptyState(T), op, args, T)), jump);
        const again = (before) => undone(before, { esc: T + jump + 120_000 });
        const now = T + jump + 125_000;
        const aviso = again(put("communication.show", { item: { type: "countdown", text: "O culto começa em", duration: 600 } })).communication;
        assert.equal(noticeTime(aviso.item, now - airedAt(aviso)), 475_000, `the aviso, ${jump}`);
        assert.equal(toolTime(again(put("tool.show", { mode: "timer", durationMs: 600_000 })).tool, now), 475_000, `the timer, ${jump}`);
        const slides = [{ text: "um", start: 0 }, { text: "dois", start: 100 }];
        const song = again(put("content.show", { title: "Canto", slides, follow: { source: "clock" } }, [["content.follow", { action: "start" }]]));
        assert.equal(followPosition(song, now), 125, `the letra automática, ${jump}`);
    }
});

// The same with the clock put right between Esc and Desfazer: what Desfazer
// keeps is the state before Esc, which nobody shifts.
test("Desfazer when the clock was put right after Esc: what counts comes back with the time it had", () => {
    const slides = [{ text: "um", start: 0 }, { text: "dois", start: 100 }];
    const put = (...ops) => ops.reduce((s, [op, args]) => applyOp(s, op, args, T), emptyState(T));
    const again = (before, jump) => {
        const ended = applyOp(before, "clear", {}, T + 60_000);
        const now = jump ? shift(ended, jump) : ended;
        const ops = undoEndOps(before, ended.updatedAt, null, null, now).map(([op, args, more]) => ({ op, args, ...more }));
        return applyBatch(applyOp, now, ops, T + 64_000 + jump);
    };
    const discussion = [{ text: "Conversem", activity: { kind: "discussion", minutes: 10 } }];
    for (const jump of [0, 600_000, -600_000]) {
        // 64 s after each began, 4 of them off the air.
        const at = T + 64_000 + jump;
        assert.equal(toolTime(again(put(["tool.show", { mode: "timer", durationMs: 600_000 }]), jump).tool, at), 536_000, `the timer, ${jump}`);
        assert.equal(toolTime(again(put(["tool.show", { mode: "stopwatch" }]), jump).tool, at), 64_000, `the cronômetro, ${jump}`);
        const aviso = again(put(["communication.show", { item: { type: "countdown", text: "O culto começa em", duration: 600 } }]), jump).communication;
        assert.equal(noticeTime(aviso.item, at - airedAt(aviso)), 536_000, `the aviso, ${jump}`);
        const song = again(put(["content.show", { title: "Canto", slides, follow: { source: "clock" } }], ["content.follow", { action: "start" }]), jump);
        assert.equal(followPosition(song, at), 64, `the letra automática, ${jump}`);
        const lesson = again(put(["content.show", { kind: "text", title: "Aula", slides: discussion }], ["content.reveal", {}]), jump).content;
        assert.equal(discussionTime(discussion[0].activity, lesson.revealed[0], at).left, 536_000, `the discussion, ${jump}`);
        // A file goes on from its own second, which no clock moves.
        assert.equal(again(put(["media.show", { kind: "video", url: "keryx-media://v.mp4" }]), jump).media.playback.position, 60, `the video, ${jump}`);
    }
    // The console hands it the state on air now.
    const src = readFileSync(new URL("../../components/console/useConsole.js", import.meta.url), "utf8");
    assert.match(src, /undoEndOps\(before, endedAt, kept, startLookup\(\.\.\.startRows\.current\), keryx\.live\.current\(\) \|\| liveRef\.current\)/);
});

test("Desfazer and Voltar ao anterior: what the activities had revealed stays revealed, a discussion goes on (DEZ-332)", () => {
    const slides = [
        { text: "Quem escreveu?", activity: { kind: "choice", options: ["Paulo", "Pedro"], correct: 0 } },
        { text: "Conversem", activity: { kind: "discussion", minutes: 10 } },
    ];
    let s = applyOp(emptyState(T), "content.show", { kind: "text", title: "Aula 1", slides }, T);
    assert.deepEqual(s.content.revealed, {}, "a send starts with nothing revealed");
    s = applyOp(s, "content.reveal", {}, T + 10_000);
    s = applyOp(s, "content.goTo", { index: 1 }, T + 15_000);
    s = applyOp(s, "content.reveal", {}, T + 20_000);
    const revealed = { 0: { step: 1, at: T + 10_000 }, 1: { step: 1, at: T + 20_000 } };
    assert.deepEqual(s.content.revealed, revealed);
    const back = undone(s);
    assert.deepEqual(back.content.revealed, revealed);
    // 10 min, begun at 0:20: at 7:05 there are 3:15 left, and the bell rings then.
    assert.deepEqual([discussionTime(slides[1].activity, back.content.revealed[1], T + 425_000).left, back.content.index], [195_000, 1]);
    const verse = applyOp(s, "content.show", { kind: "bible", title: "João 3", slides: ["16"] }, T + 30_000);
    const [op, args] = stageOp(stageFromHistory(verse.history[0], restoreArgs));
    assert.deepEqual(applyOp(verse, op, args, T + 60_000).content.revealed, revealed, "Voltar ao anterior too");
});

// "Música enviada à mão começa com" (User.manual_intro): a song that was past
// its beginning does not begin again when it is put back.
test("Desfazer and Voltar: the song's beginning is where it was, shown or passed (DEZ-431)", () => {
    const slides = [{ text: "um" }, { text: "dois" }];
    const song = { kind: "lyrics", title: "Canto", ref: { songId: "s1" }, slides };
    const voltar = (s, manual) => {
        const verse = applyOp(s, "content.show", { kind: "bible", title: "João 3", slides: ["16"] }, T + 30_000);
        const [op, args] = stageOp(stageFromHistory(verse.history[0], restoreArgs));
        return applyOp(verse, op, withManualIntro(op, args, manual), T + 60_000);
    };
    for (const manual of ["title", "blank"]) {
        const sent = applyOp(emptyState(T), "content.show", withManualIntro("content.show", song, manual), T);
        const first = applyOp(sent, "content.next", {}, T + 5000);
        assert.deepEqual([sent.content.intro, first.content.intro, first.content.index], [true, undefined, 0], manual);
        for (const [name, back] of [["Desfazer", undone(first)], ["Voltar", voltar(first, manual)]]) assert.deepEqual([back.content.intro, back.content.index], [undefined, 0], `${manual}, slide 1: ${name}`);
        // Past it, the church's choice is not stamped on it at all.
        const [op, args] = restoreArgs({ layer: "content", data: { ...first.content, introMode: undefined } });
        assert.equal(withManualIntro(op, args, manual), args);
        for (const [name, back] of [["Desfazer", undone(sent)], ["Voltar", voltar(sent, manual)]]) assert.deepEqual([back.content.intro, back.content.introMode], [true, sent.content.introMode], `${manual}, still in it: ${name}`);
        // Sent again from the list, it begins again.
        assert.equal(applyOp(first, "content.show", withManualIntro("content.show", song, manual), T + 9000).content.intro, true);
    }
    // One with marks and no media: Iniciar after the Desfazer still gives the introduction.
    const marked = { ...song, slides: [{ text: "um", start: 8 }, { text: "dois", start: 20 }], follow: { source: "clock" } };
    for (const introMode of [undefined, "title"]) {
        const waiting = applyOp(applyOp(emptyState(T), "content.show", { ...marked, introMode }, T), "content.goTo", { index: 0 }, T + 1000);
        const back = undone(waiting);
        assert.deepEqual([back.content.intro, back.content.introMode], [undefined, introMode]);
        assert.equal(applyOp(back, "content.follow", { action: "start" }, T + 500_000).content.intro, true);
    }
    // One following its playback, past its first mark: slide 1 at once, not the background until the follower looks.
    const url = "keryx-media://pb.mp3";
    let on = applyOp(applyOp(emptyState(T), "audio.show", { url }, T), "content.show", { ...marked, follow: { source: "audio", url } }, T);
    assert.equal(on.content.intro, true);
    assert.equal(undone(on, { esc: T + 3000 }).content.intro, true);
    on = applyOp(on, "content.goTo", { index: 0, auto: true }, T + 8000);
    assert.equal(undone(on, { esc: T + 12_000 }).content.intro, undefined);
});

// FUNC-008: a 20 min testimony hit by an accidental Esc began again from 0:00.
test("Desfazer: a video goes on from the second Esc stopped it, on the projector and on the video channel", () => {
    const prefs = { pause_fade_ms: 200, enter_transition: "fade", enter_transition_ms: 500 };
    const clip = { kind: "video", url: "keryx-media://v.mp4", title: "Testemunho", id: "m1", volume: 0.6 };
    for (const [op, layer] of [["media.show", "media"], ["video.show", "video"]]) {
        const on = applyOp(emptyState(T), op, clip, T);
        // Esc at 7:00, Desfazer 5 s later: at 7:00, its volume rising again.
        const back = undone(on, { prefs })[layer];
        assert.deepEqual(back.playback, { paused: false, position: 420, at: T + 425_000, volume: 0.6, ramp: { at: T + 425_000, ms: 200, from: 0, to: 1 } }, op);
        const paused = applyOp(on, "transport", { layer, action: "pause" }, T + 30_000);
        const held = undone(paused, { prefs })[layer].playback;
        assert.deepEqual([held.paused, held.position, held.ramp], [true, 30, undefined], `${op} paused`);
        // At or past its own length there is nothing left to go on with.
        assert.equal(undone(applyOp(emptyState(T), op, { ...clip, duration: 400 }, T))[layer].playback.position, 0, `${op} over`);
        // YouTube the same; a picture has no second.
        assert.equal(undone(applyOp(emptyState(T), op, { kind: "youtube", url: "https://youtu.be/x" }, T))[layer].playback.position, 420);
        const [args] = undoEndOps(applyOp(emptyState(T), op, { kind: "image", url: "keryx-media://a.png" }, T), T + 9000).map(([, a]) => a);
        assert.deepEqual([args.position, args.paused, args.fadeIn], [undefined, undefined, undefined], "a picture");
    }
    // A song with a clip of its own: the picture and the words come back together.
    const slides = [{ text: "um", start: 0 }, { text: "dois", start: 300 }, { text: "três", start: 500 }];
    let song = applyOp(emptyState(T), "video.show", clip, T);
    song = applyOp(song, "content.show", { kind: "lyrics", title: "Canto", slides, follow: { source: "video", url: clip.url } }, T);
    song = applyOp(song, "content.goTo", { index: 1, auto: true }, T + 300_000);
    const back = undone(song);
    assert.equal(followPosition(back, T + 426_000), 421);
    assert.equal(followIndex(back, T + 426_000), back.content.index);
});

test("Desfazer: \"Tocar todos\" goes on at its item, at the second it was", () => {
    const list = ["a", "b", "c"].map((n) => ({ kind: "video", url: `keryx-media://${n}.mp4` }));
    const on = applyOp(applyOp(emptyState(T), "media.playlist", { items: list }, T), "media.advance", { fromIndex: 0 }, T + 60_000);
    const back = undone(on, { esc: T + 100_000 }).media;
    assert.deepEqual([back.url, back.playlistIndex, back.playlist.length, back.playback.position], ["keryx-media://b.mp4", 1, 3, 40]);
    const pictures = applyOp(emptyState(T), "media.playlist", { items: list.map((m) => ({ ...m, kind: "image" })), index: 2 }, T);
    const [[, args]] = undoEndOps(pictures, T + 9000);
    assert.deepEqual([args.index, args.position], [2, undefined], "a picture starts its time again");
});

// KERYX opens with a list paused on a picture; after an Esc and its Desfazer the
// clip that comes next played by itself (FUNC-003's rule, from this door).
test("Desfazer: a list paused on a picture comes back paused, so the clip after it makes no sound by itself", () => {
    const items = [{ kind: "image", url: "keryx-media://p.jpg" }, { kind: "video", url: "keryx-media://v.mp4" }];
    const on = applyOp(emptyState(T), "media.playlist", { items }, T);
    const next = (s) => applyOp(s, "media.advance", { fromIndex: 0, shownAt: s.media.shownAt }, T + 900_000).media;
    for (const paused of [true, false]) {
        const before = paused ? restoreState(JSON.parse(JSON.stringify(on)), T + 1000) : on;
        const back = undone(before);
        assert.deepEqual([back.media.playlistIndex, back.media.playback.paused], [0, paused]);
        assert.deepEqual([next(back).url, next(back).playback.paused], ["keryx-media://v.mp4", paused]);
    }
});

// DEZ-014: the Início of a Mídia file rode only on the send that put it on air.
test("a cut video never comes back from before its Início: Voltar ao anterior, and a Desfazer that starts it over", () => {
    const startOf = startLookup([{ id: "m1", type: "video", file_url: "keryx-media://v.mp4", start_at: "12" }, { id: "m2", type: "video", file_url: "keryx-media://w.mp4" }]);
    const show = (more = {}) => ({ kind: "video", url: "keryx-media://v.mp4", title: "Testemunho", id: "m1", position: 12, fadeIn: 150, ...more });
    const on = applyOp(emptyState(T), "media.show", show(), T);
    const verse = applyOp(on, "content.show", { kind: "bible", title: "João 3", slides: ["16"] }, T + 60_000);
    const [op, args] = stageOp(stageFromHistory(verse.history[0], restoreArgs, startOf));
    assert.deepEqual([op, args.position, args.fadeIn], ["media.show", 12, 150]);
    assert.equal(applyOp(verse, op, args, T + 90_000).media.playback.position, 12);
    // One with no cut has no position, nor has a list ("Tocar todos" begins each at 0).
    const other = applyOp(emptyState(T), "media.show", { kind: "video", url: "keryx-media://w.mp4", id: "m2" }, T);
    assert.equal(restoreArgs({ layer: "media", data: other.media }, startOf)[1].position, undefined);
    const list = applyOp(emptyState(T), "media.playlist", { items: [show()] }, T);
    assert.equal(restoreArgs({ layer: "media", data: list.media }, startOf)[1].position, undefined);
    // Desfazer goes on where it was; past the file's length, from the Início.
    for (const [show_, layer] of [["media.show", "media"], ["video.show", "video"]]) {
        assert.equal(undone(applyOp(emptyState(T), show_, show(), T), { startOf })[layer].playback.position, 432);
        assert.equal(undone(applyOp(emptyState(T), show_, show({ duration: 400 }), T), { startOf })[layer].playback.position, 12);
        // A song's Início wins for the song's own file.
        const song = applyOp(applyOp(emptyState(T), show_, show({ duration: 400 }), T), "content.show", { title: "Canto", slides: ["um"], under: true, starts: { url: "keryx-media://v.mp4", at: 20 } }, T);
        assert.equal(undone(song, { startOf })[layer].playback.position, 20);
    }
    // A song's clip playing on under a verse, which took the song's own Início
    // off the screens with it (DEZ-015): the console gives the songs too.
    const songs = [{ title: "Canto", audio_url: "keryx-media://v.mp4", start_at: "20" }];
    const clip = applyOp(applyOp(emptyState(T), "video.show", { ...show({ duration: 400 }), id: undefined, title: "Canto" }, T), "content.show", { kind: "bible", title: "João 3", slides: ["16"], under: true }, T);
    assert.equal(undone(clip, { startOf: startLookup([{ id: "m1", type: "video", file_url: "keryx-media://v.mp4", start_at: "12" }], songs) }).video.playback.position, 20);
    assert.match(readFileSync(new URL("../../components/console/useConsole.js", import.meta.url), "utf8"), /startRows\.current = \[useMediaRows\(\), useSongRows\(\)\];[^]*startLookup\(\.\.\.startRows\.current\)/);
});

test("every list of what was on air goes back through historyStage, with the Mídia's rows (DEZ-014)", () => {
    const rows = [{ id: "m1", type: "video", file_url: "keryx-media://v.mp4", start_at: "12" }];
    const on = applyOp(emptyState(T), "media.show", { kind: "video", url: "keryx-media://v.mp4", title: "Testemunho", id: "m1", position: 12 }, T);
    const [entry] = applyOp(on, "media.clear", {}, T + 1).history;
    assert.deepEqual([historyStage(entry, rows).args.position, historyStage(entry, []).args.position, historyStage(entry).args.position], [12, undefined, undefined]);
    for (const file of ["Popovers.jsx", "TabsPanel.jsx", "BibleEnv.jsx"]) {
        const text = readFileSync(new URL(`../../components/console/${file}`, import.meta.url), "utf8");
        assert.match(text, /historyStage\((h|back), (data\.)?media\)/, file);
        assert.doesNotMatch(text, /stageFromHistory/, file);
    }
});

// DEZ-009: the Bíblia's Voltar brought the song back over the Bíblia's picture.
test("Voltar: the song comes back over the Fundo it was over; a timer too; never past the padlock", () => {
    const live = withBatch(applyOp);
    const image = (name) => ({ kind: "image", value: `keryx-media://${name}.jpg`, title: name });
    const send = (s, op, args, at) => live(s, "batch", { ops: fundoOps(op, args, s).map(([o, a]) => ({ op: o, args: a })) }, at);
    const start = live(live(emptyState(T), "background.default", { background: image("parede") }, T), "background.set", image("parede"), T);
    const verse = (s) => send(s, "content.show", { kind: "bible", title: "João 3", slides: ["16"], fundo: image("biblia") }, T + 60_000);
    const voltar = (s) => send(s, ...stageOp(historyStage(s.history[0], [])), T + 90_000);
    for (const [op, args] of [["content.show", { kind: "lyrics", title: "Canto", slides: ["um", "dois"], index: 1 }], ["tool.show", { mode: "timer", durationMs: 60_000, style: { text_color: "#ffffff" } }]]) {
        const over = verse(send(start, op, { ...args, fundo: image("canto") }, T + 1000));
        assert.equal(over.background.title, "biblia");
        assert.equal(voltar(over).background.value, "keryx-media://canto.jpg", op);
        const held = live(over, "layers.lock", { layer: "background", locked: true }, T + 61_000);
        assert.equal(voltar(held).background.title, "biblia", `${op}: the padlock holds the Fundo`);
        // After an Esc too: the papel de parede came in meanwhile.
        const gone = live(send(start, op, { ...args, fundo: image("canto") }, T + 1000), "clear", {}, T + 2000);
        assert.equal(gone.background.title, "parede");
        assert.equal(voltar(gone).background.title, "canto");
    }
    // One with no Fundo of its own keeps the one on the screens, as a send does.
    assert.equal("fundo" in historyStage(verse(send(start, "content.show", { title: "Oração", slides: ["a"] }, T + 1000)).history[0], []).args, false);
    // A picture or an aviso covers the whole screen: no Fundo to bring.
    const aviso = verse(live(live(start, "background.set", image("canto"), T + 500), "communication.show", { item: { text: "Culto às 19h" } }, T + 1000));
    assert.equal("fundo" in historyStage(aviso.history[0], []).args, false);
});

// DEZ-256: rules that held with no test of their own.
test("Desfazer: the padlock keeps the Fundo there is, and a list comes back at its item, not the first", () => {
    let s = applyOp(emptyState(T), "background.default", { background: { kind: "color", value: "#101010" } }, T);
    s = applyOp(s, "background.set", { kind: "color", value: "#223344" }, T);
    const ops = (before) => undoEndOps(before, T + 9000).map(([op]) => op);
    assert.deepEqual(ops(song(s)), ["background.set", "content.show"]);
    const locked = applyOp(song(s), "layers.lock", { layer: "background", locked: true }, T);
    assert.deepEqual(ops(locked), ["content.show"], "held: nothing about the Fundo");
    const files = ["a", "b", "c", "d", "e", "f"];
    const pictures = applyOp(emptyState(T), "media.playlist", { items: files.map((n) => ({ kind: "image", url: `keryx-media://${n}.jpg` })), index: 3 }, T);
    const media = undone(pictures).media;
    assert.deepEqual([media.playlistIndex, media.url, media.playlist.length], [3, "keryx-media://d.jpg", 6]);
    const avisos = applyOp(emptyState(T), "communication.show", { playlist: files.map((n) => ({ id: n, type: "text", text: `Aviso ${n}` })), index: 2 }, T);
    const comm = undone(avisos).communication;
    assert.deepEqual([comm.playlistIndex, comm.item.id, comm.playlist.length], [2, "c", 6]);
});
