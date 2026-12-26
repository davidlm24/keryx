// A song put back on air (mark 25 of the December audit, owner's pick A):
// "Volta com o playback, no ponto do slide. Se ele já estiver tocando, não
// recomeça. Sem tempos marcados, começa do Início da música."
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { withItsSound } from "./songBack.js";
import { sendOps } from "./sendChain.js";
import { historyStage } from "./restore.js";
import { lastFromEnd } from "./lastOnAir.js";
import { stageAt, stageFromSong, stageOp } from "./stage.js";
import { songForTake } from "./mediaTakes.js";
import { refreshedPreview, songSavedPreview } from "./mediaPreview.js";
import { coveredStep, stepArgs } from "./airActions.js";
import { videoOnAir } from "../layouts.js";
import { airedAt, applyOp, emptyState, followPosition } from "../../../shared/live-state.mjs";
import { withBatch } from "../../../shared/live-batch.mjs";

const T = 1_000_000;
const url = (f) => `keryx-media://${f}`;
const A = { id: "a", title: "A", lyrics: "Um\n\nDois\n\nTrês", audio_url: url("a.mp3"), slides: [{ text: "Um", start: 5 }, { text: "Dois", start: 20 }, { text: "Três", start: 40 }], start_at: "2" };
const B = { id: "b", title: "B", lyrics: "Um", audio_url: url("b.mp3") };
const plain = { id: "p", title: "P", lyrics: "Um\n\nDois", audio_url: url("p.mp3"), start_at: "7" };
const clip = { ...A, id: "c", title: "C", audio_url: url("c.mp4"), playback_mode: "video" };
const lib = { songs: [A, B, plain, clip], media: [], themes: [] };
const passage = { kind: "bible", id: "passage:1", title: "João 3:16", slides: [{ text: "Porque Deus" }], index: 0, op: "content.show", args: { kind: "bible", title: "João 3:16", slides: [{ text: "Porque Deus" }] } };

const holder = withBatch(applyOp);
// As useConsole's send does it, with the church's "Corte" between sounds.
const send = (live, stage, at, rows = lib) => {
    const st = withItsSound(stage, rows);
    const [op, args] = stageOp(st);
    const cut = (o, a) => (/^(audio|video|media)\.show$/.test(o) && !a.transition ? { ...a, transition: { mode: "cut" } } : a);
    return holder(live, "batch", { ops: sendOps(st, { op, args, live, now: at }).map((it) => ({ ...it, args: cut(it.op, it.args) })) }, at);
};
const newest = (live) => historyStage(live.history[0], []);
const heardAt = (item, at) => item.playback.position + (at - item.playback.at) / 1000;

test("a song back from the history plays its own playback, not over another song's", () => {
    const one = applyOp(send(emptyState(T), stageFromSong(A), T), "content.goTo", { index: 1 }, T + 25_000);
    const other = send(one, stageFromSong(B), T + 30_000);
    assert.equal(other.audio.url, B.audio_url);
    const back = send(other, newest(other), T + 60_000);
    assert.deepEqual([back.content.title, back.content.index, back.audio.url, back.audio.title], ["A", 1, A.audio_url, "A"]);
    assert.equal(back.audio.playback.position, 20, "at the slide's mark");
    assert.equal(followPosition(back, T + 61_000), 21, "and the letra automática follows it");
});

test("after Esc, the slide marked 'parou aqui' brings the playback at that slide; another slide, at its own", () => {
    const on = send(emptyState(T), stageFromSong(A), T);
    const sung = applyOp(on, "content.goTo", { index: 0, auto: true }, T + 3000);
    const last = lastFromEnd(sung, applyOp(sung, "clear", {}, T + 9000));
    for (const [i, at] of [[0, 5], [2, 40]]) {
        const back = send(emptyState(T), stageAt(last, i), T + 20_000);
        assert.deepEqual([back.audio.url, back.audio.playback.position, back.content.index], [A.audio_url, at, i]);
    }
    // It left still in its introduction: from the Início, the introduction again.
    assert.equal(on.content.intro, true);
    const intro = send(emptyState(T), stageAt(lastFromEnd(on, applyOp(on, "clear", {}, T + 2000)), 0), T + 20_000);
    assert.deepEqual([intro.content.intro, intro.audio.playback.position], [true, 2]);
});

test("already playing, it does not start again: paused stays paused", () => {
    const on = applyOp(send(emptyState(T), stageFromSong(A), T), "content.goTo", { index: 0, auto: true }, T + 3000);
    const verse = send(on, passage, T + 10_000);
    assert.equal(verse.audio.url, A.audio_url, "a passage leaves the playback alone");
    const back = send(verse, newest(verse), T + 15_000);
    assert.equal(back.content.title, "A");
    assert.equal(back.audio, verse.audio, "the very same: nothing touched it");
    const paused = applyOp(verse, "transport", { layer: "audio", action: "pause" }, T + 12_000);
    assert.equal(send(paused, newest(paused), T + 15_000).audio.playback.paused, true);
    // Played to its end, it starts at the slide.
    const over = applyOp(verse, "audio.ended", { url: A.audio_url }, T + 90_000);
    const again = send(over, newest(over), T + 95_000);
    assert.deepEqual([again.audio.playback.at, again.audio.playback.position], [T + 95_000, 5]);
});

test("no times marked: from the song's Início; none of it, from the top", () => {
    const on = applyOp(send(emptyState(T), stageFromSong(plain), T), "content.goTo", { index: 1 }, T + 25_000);
    const gone = applyOp(on, "clear", {}, T + 30_000);
    const back = send(gone, lastFromEnd(on, gone), T + 40_000);
    assert.deepEqual([back.content.index, back.audio.url, back.audio.playback.position], [1, plain.audio_url, 7]);
    const bare = { ...plain, start_at: null };
    const top = send(gone, lastFromEnd(on, gone), T + 40_000, { songs: [bare] });
    assert.equal(top.audio.playback.position, 0);
    // Marked, but passed by hand (Avanço: Não): the slide's second all the same.
    const hand = { ...A, follow_mode: "off" };
    const led = applyOp(send(emptyState(T), stageFromSong(hand), T, { songs: [hand] }), "content.goTo", { index: 2 }, T + 25_000);
    const out = applyOp(led, "clear", {}, T + 30_000);
    assert.deepEqual([led.content.follow, send(out, lastFromEnd(led, out), T + 40_000, { songs: [hand] }).audio.playback.position], [null, 40]);
    // Por tempo is the band's clock, never a second of the file.
    const band = { ...plain, follow_mode: "time", slide_seconds: 8 };
    const byTime = applyOp(send(emptyState(T), stageFromSong(band), T, { songs: [band] }), "content.goTo", { index: 1 }, T + 25_000);
    const off = applyOp(byTime, "clear", {}, T + 30_000);
    assert.equal(send(off, lastFromEnd(byTime, off), T + 40_000, { songs: [band] }).audio.playback.position, 7);
});

test("a song with its clip comes back with the picture, at the second its sound is", () => {
    const on = send(emptyState(T), stageFromSong(clip), T);
    const verse = send(on, passage, T + 10_000);
    assert.deepEqual([verse.video, verse.audio.url], [null, clip.audio_url]);
    const back = send(verse, newest(verse), T + 15_000);
    assert.deepEqual([back.video.url, heardAt(back.video, T + 15_000), back.audio], [clip.audio_url, 17, null]);
    assert.equal(back.video.shownAt, back.content.startedAt, "the song's own clip, not one over it");
    // Limpar left the clip on the screens: the lyrics go back under it, it plays on.
    const cleared = applyOp(on, "text.clear", {}, T + 10_000);
    const under = send(cleared, lastFromEnd(on, cleared), T + 15_000);
    assert.deepEqual([heardAt(under.video, T + 15_000), under.leaving], [17, []]);
});

test("its clip never left (Limpar): the lyrics back are its own again, and the arrows walk them (marks 25 and 32)", () => {
    const by = { ...clip, slides: undefined, start_at: null }; // passed by hand: nothing in the content names the file
    for (const song of [clip, by]) {
        const rows = { ...lib, songs: [song] };
        const on = applyOp(send(emptyState(T), stageFromSong(song), T, rows), "content.goTo", { index: 0 }, T + 1000);
        const cleared = applyOp(on, "text.clear", {}, T + 10_000);
        for (const stage of [lastFromEnd(on, cleared), newest(cleared)]) {
            const back = send(cleared, stage, T + 15_000, rows);
            assert.equal(back.video, cleared.video, "the clip is not touched: no still of it over the one playing");
            assert.equal(coveredStep(back), "");
            assert.equal(applyOp(back, "content.next", stepArgs(back, back.content.startedAt), T + 16_000).content.index, 1);
            assert.equal(videoOnAir(back), null, "the Palco keeps the lyrics");
        }
    }
    // Paused there, it stays so. The computer's clock put right in between: the same item still.
    const on = send(emptyState(T), stageFromSong(clip), T);
    const cleared = applyOp(applyOp(on, "text.clear", {}, T + 10_000), "transport", { layer: "video", action: "pause" }, T + 11_000);
    const moved = { ...cleared, video: { ...cleared.video, moved: 5000 } };
    const back = send(moved, lastFromEnd(on, cleared), T + 20_000);
    assert.deepEqual([back.video.playback.paused, coveredStep(back), airedAt(back.content)], [true, "", airedAt(back.video)]);
});

test("the version that played comes back, by the Setlist's pick or by the file", () => {
    const row = { id: "m", type: "audio", file_url: url("g.mp3"), take_id: "g", takes: [{ id: "g", key: "G", file_url: url("g.mp3") }, { id: "a", key: "A", file_url: url("x.mp3") }] };
    const song = { ...plain, audio_url: url("g.mp3"), start_at: null, song_key: "G" };
    const rows = { songs: [song], media: [row], themes: [] };
    // No mark, no Início, no Fim: nothing in the content names the file.
    const picked = send(emptyState(T), stageFromSong(songForTake(song, row, "a")), T, rows);
    assert.equal(picked.audio.url, url("x.mp3"));
    const gone = applyOp(picked, "clear", {}, T + 9000);
    assert.equal(send(gone, lastFromEnd(picked, gone), T + 20_000, rows).audio.url, url("x.mp3"));
    // The default one names nothing, as before.
    const usual = send(emptyState(T), stageFromSong(song), T, rows);
    assert.equal("takeId" in usual.content.ref, false);
    // One kept by an older KERYX: the file its letra automática followed.
    const old = send(emptyState(T), stageFromSong(songForTake({ ...song, slides: A.slides }, row, "a")), T, rows);
    delete old.content.ref.takeId;
    const left = applyOp(old, "clear", {}, T + 9000);
    assert.equal(send(left, lastFromEnd(old, left), T + 20_000, { ...rows, songs: [{ ...song, slides: A.slides }] }).audio.url, url("x.mp3"));
});

test("the file replaced since: its letra automática, Início and Fim follow the new one", () => {
    const was = { ...A, end_at: "60" };
    const on = send(emptyState(T), stageFromSong(was), T);
    const gone = applyOp(on, "clear", {}, T + 9000);
    const now = { ...was, audio_url: url("new.mp3"), end_at: "70" };
    const back = send(gone, stageAt(lastFromEnd(on, gone), 1), T + 20_000, { songs: [now] });
    assert.deepEqual([back.audio.url, back.content.follow.url, back.content.starts.url, back.content.ends.url, back.content.ends.at], [now.audio_url, now.audio_url, now.audio_url, now.audio_url, 70]);
});

test("a file that is not here: the lyrics alone, and it is said; a song deleted, its text", () => {
    const on = send(emptyState(T), stageFromSong(A), T);
    const gone = applyOp(on, "clear", {}, T + 9000);
    const lost = withItsSound(lastFromEnd(on, gone), { songs: [{ ...A, mediaMissing: true }] });
    assert.deepEqual([lost.playback, lost.noPlayback], [null, { why: "missing", word: "playback" }]);
    assert.equal(lost.args.follow.url, undefined, "its marks on the live clock, as a send of it");
    const deleted = lastFromEnd(on, gone);
    assert.equal(withItsSound(deleted, { songs: [B] }), deleted);
});

test("only what comes back, and only a song: any other stage is the same object", () => {
    const on = send(emptyState(T), passage, T);
    const verse = lastFromEnd(on, applyOp(on, "clear", {}, T + 9000));
    for (const s of [stageFromSong(A), verse, passage, null]) assert.equal(withItsSound(s, lib), s);
    // Nothing read yet (KERYX opening), or a song with no media.
    const sung = send(emptyState(T), stageFromSong({ ...A, audio_url: "" }), T);
    const kept = lastFromEnd(sung, applyOp(sung, "clear", {}, T + 9000));
    assert.equal(withItsSound(kept, {}), kept);
    assert.equal(withItsSound(kept, { songs: [{ ...A, audio_url: "" }] }), kept);
});

test("in the Prévia it stays what came back: the lists do not turn it into a new send of the song", () => {
    const on = send(emptyState(T), stageFromSong(A), T);
    const { stopped: _s, key: _k, ...kept } = lastFromEnd(on, applyOp(on, "clear", {}, T + 9000));
    const prev = withItsSound(stageAt(kept, 2), lib);
    assert.equal(refreshedPreview(prev, lib), null);
    // Its lyric saved in the editor meanwhile: the new words, still at that slide's second.
    const saved = songSavedPreview(prev, { ...A, slides: A.slides.map((s) => ({ ...s, text: `${s.text}!` })) });
    assert.deepEqual([saved.slides[2].text, saved.index, saved.back], ["Três!", 2, true]);
    assert.equal(send(emptyState(T), saved, T + 20_000).audio.playback.position, 40);
});

test("a last slide with no words and no time: the sound comes back at the last words", () => {
    const quiet = { ...A, slides: [...A.slides.map((s) => ({ ...s })), { text: "", label: "Instrumental" }] };
    const on = send(emptyState(T), stageFromSong(quiet), T);
    const kept = lastFromEnd(on, applyOp(on, "clear", {}, T + 9000));
    const last = A.slides.findLast((s) => s.start > 0).start;
    const back = send(emptyState(T), withItsSound(stageAt(kept, quiet.slides.length - 1), { songs: [quiet] }), T + 20_000);
    assert.equal(back.audio.playback.position, last);
});

test("every way into the Prévia or the screens passes here (useConsole.js)", () => {
    const hook = readFileSync(new URL("../../components/console/useConsole.js", import.meta.url), "utf8");
    assert.equal(hook.split("withItsSound(stage, library.current)").length - 1, 2, "setPrev and send");
    const page = readFileSync(new URL("../../pages/Console.jsx", import.meta.url), "utf8");
    assert.match(page, /library\.current = data;/);
});
