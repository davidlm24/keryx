import test from "node:test";
import assert from "node:assert/strict";
import { applyOp, emptyState } from "../../../shared/live-state.mjs";
import { withBatch } from "../../../shared/live-batch.mjs";
import { stageFromSong, stageOp } from "./stage.js";
import { sendOps } from "./sendChain.js";
import { undoVideoLeft } from "./restore.js";
import { playbackItems, songsForPlayback, playbackSummary, soundModeFor, songMedia, songSoundWhy, syncedToMarks, syncedSongsForMedia, videoLeaves, soundOf, undoSoundStays, videoLeftSay } from "./videoSound.js";

const T = 1_000_000;
const VIDEO = "http://127.0.0.1:7700/media/louvor.mp4";
const YT = "https://www.youtube.com/watch?v=dQw4w9WgXcQ";
const run = (state, ops, at) => ops.reduce((s, [op, args]) => applyOp(s, op, args, at), state);
const onAir = (extra = {}) => applyOp(emptyState(T), "media.show", { kind: "video", url: VIDEO, title: "Louvor", ...extra }, T);
const lyrics = { kind: "lyrics", op: "content.show", playback: null, video: null };
const text = { kind: "lyrics", title: "Canto", slides: [{ text: "um" }, { text: "dois" }] };

test("linked media retains every linked version including manual advance", () => {
    const marked = { id: "one", audio_url: VIDEO, slides: [{ text: "um", start: 4 }] };
    const second = { ...marked, id: "two" };
    const manual = { ...marked, id: "manual", follow_mode: "off" };
    assert.deepEqual(syncedSongsForMedia({ type: "video", file_url: VIDEO }, [marked, second, manual]).map((s) => s.id), ["one", "two", "manual"]);
    assert.deepEqual(syncedSongsForMedia({ type: "image", file_url: VIDEO }, [marked]), []);
});

test("the editor offers the switch for a video file, a hint for YouTube, nothing for a playback", () => {
    assert.equal(soundModeFor(VIDEO), "switch");
    assert.equal(soundModeFor(YT), "youtube");
    assert.equal(soundModeFor("http://127.0.0.1:7700/media/playback.mp3"), null);
    assert.equal(soundModeFor(""), null);
});

test("a song's video goes to the video channel, or as its playback with Só o som do vídeo", () => {
    assert.deepEqual(songMedia({ audio_url: VIDEO }), { video: VIDEO, playback: null });
    assert.deepEqual(songMedia({ audio_url: VIDEO, playback_mode: "" }), { video: VIDEO, playback: null });
    assert.deepEqual(songMedia({ audio_url: VIDEO, playback_mode: "sound" }), { video: null, playback: VIDEO, playbackKind: "video" });
    // A playback stays a playback; the mode means nothing for it.
    assert.deepEqual(songMedia({ audio_url: "x.mp3", playback_mode: "sound" }), { video: null, playback: "x.mp3" });
    assert.deepEqual(songMedia({ audio_url: "" }), { video: null, playback: null });
    assert.deepEqual(songMedia({}), { video: null, playback: null });
});

test("a song that follows its marks plays its video as sound only by itself (2026-11-12)", () => {
    const marked = { audio_url: VIDEO, slides: [{ text: "um", start: 4 }, { text: "dois" }] };
    assert.deepEqual(songMedia(marked), { video: null, playback: VIDEO, playbackKind: "video" });
    assert.equal(songSoundWhy(marked), "marks");
    // Marks by line count too (a song saved before its slides carried them).
    assert.equal(syncedToMarks({ audio_url: VIDEO, slides: [{ text: "um" }], line_starts: [null, 3], follow_mode: "marks" }), true);
    // "video": the clip on the screens anyway.
    assert.deepEqual(songMedia({ ...marked, playback_mode: "video" }), { video: VIDEO, playback: null });
    // The switch chosen wins and says so.
    assert.equal(songSoundWhy({ ...marked, playback_mode: "sound" }), "switch");
    // Avançar sozinha off, or by time: the marks are not followed.
    assert.deepEqual(songMedia({ ...marked, follow_mode: "off" }), { video: VIDEO, playback: null });
    assert.deepEqual(songMedia({ ...marked, follow_mode: "time" }), { video: VIDEO, playback: null });
    // "Pelas marcas" with nothing marked yet: the video still shows.
    assert.equal(songSoundWhy({ audio_url: VIDEO, follow_mode: "marks", slides: [{ text: "um" }] }), null);
    // YouTube never plays hidden, marks or not.
    assert.equal(songSoundWhy({ ...marked, audio_url: YT }), null);
    // A playback is a playback.
    assert.equal(songSoundWhy({ ...marked, audio_url: "x.mp3" }), null);
    // The editor's draft slides decide while editing.
    assert.equal(songSoundWhy({ audio_url: VIDEO, slides: [] }, [{ start: 2 }]), "marks");
});

test("a song whose times are not a list has no marks and breaks nothing (DEZ-266)", () => {
    const song = { audio_url: "http://127.0.0.1:7700/media/a.mp4", follow_mode: "marks", slides: [{ text: "a" }] };
    for (const bad of [{ 0: 1.5 }, "1,2", 5, true]) {
        assert.equal(syncedToMarks({ ...song, line_starts: bad }), false, JSON.stringify(bad));
        assert.equal(syncedToMarks({ ...song, slides: bad, line_starts: null }), false);
        assert.match(playbackSummary({ ...song, slides: bad, line_starts: bad }), /^Vídeo e letra · 0\/0 marcados$/);
    }
    assert.match(playbackSummary({ ...song, slides: [null, { text: "a", start: 2 }] }), /· 1\/2 marcados$/);
    assert.equal(syncedToMarks({ ...song, line_starts: [null, 2] }), true);
});

test("the playback of a video plays on the audio channel, off the screens", () => {
    const m = songMedia({ audio_url: VIDEO, playback_mode: "sound" });
    const s = applyOp(emptyState(T), "audio.show", { kind: m.playbackKind, url: m.playback, title: "Canto" }, T);
    assert.equal(s.audio.kind, "video");
    assert.equal(s.media, null);
});

// Mark 31 of the December audit (owner's pick A): the item shows, and the
// video's sound goes on — for lyrics, a verse, a picture, a timer and an aviso,
// over a video of the Mídia as over a clip of the video channel.
const onChannel = (extra = {}) => applyOp(emptyState(T), "video.show", { kind: "video", url: VIDEO, title: "Louvor", id: "v1", ...extra }, T);
const SILENT = [["content.show", lyrics], ["content.show", { kind: "bible" }], ["tool.show", { args: { mode: "timer" } }], ["communication.show", { args: { item: {} } }], ["media.show", { args: { kind: "image" } }], ["media.playlist", { args: { items: [{ kind: "image" }, { kind: "video" }], index: 0 } }]];

test("an item with no sound over a video being heard keeps the video's sound", () => {
    for (const [op, stage] of SILENT) {
        assert.deepEqual(videoLeaves(op, stage, onAir()), { layer: "media", sound: true }, op);
        assert.deepEqual(videoLeaves(op, stage, onChannel()), { layer: "video", sound: true }, op);
    }
});

test("an item with sound of its own silences the video as always", () => {
    const own = [["content.show", { ...lyrics, playback: "x.mp3" }], ["content.show", { ...lyrics, noPlayback: { why: "missing" } }], ["media.show", { args: { kind: "video" } }], ["media.show", { args: { kind: "youtube" } }], ["media.playlist", { args: { items: [{ kind: "video" }] } }]];
    for (const [op, stage] of own) {
        assert.equal(videoLeaves(op, stage, onAir()), null, op);
        // The clip never stays over it, heard or not ("Tocar junto", a muted one).
        assert.deepEqual(videoLeaves(op, stage, onChannel()), { layer: "video", sound: false }, op);
    }
    // The song that brings its own clip, a sound, another clip: the channel is theirs.
    for (const [op, stage] of [["content.show", { ...lyrics, video: VIDEO }], ["audio.show", {}], ["video.show", {}], ["content.goTo", {}]]) {
        assert.equal(videoLeaves(op, stage, onAir()), null, op);
        assert.equal(videoLeaves(op, stage, onChannel()), null, op);
    }
});

test("nothing to keep: no video, a picture, a silent, paused or YouTube video", () => {
    const paused = (s, layer) => applyOp(s, "transport", { layer, action: "pause" }, T + 1);
    for (const s of [emptyState(T), null, applyOp(emptyState(T), "media.show", { kind: "image", url: "a.jpg" }, T), onAir({ volume: 0 }), paused(onAir(), "media"), applyOp(emptyState(T), "media.show", { kind: "youtube", url: YT }, T)]) {
        assert.equal(videoLeaves("content.show", lyrics, s), null);
    }
    // Already silent under a timer: nothing is heard to go on.
    const under = { ...onAir(), tool: { mode: "clock", startedAt: T } };
    assert.equal(videoLeaves("communication.show", {}, under), null);
    // On the video channel it covers the item all the same: it leaves the screens.
    for (const s of [onChannel({ volume: 0 }), paused(onChannel(), "video"), onChannel({ kind: "youtube", url: YT })]) {
        assert.deepEqual(videoLeaves("content.show", lyrics, s), { layer: "video", sound: false });
    }
});

// The console's own send, as the holder of the live state runs it.
const holder = withBatch(applyOp);
const TEXT = { kind: "text", id: "text:x", title: "João 3:16", slides: [{ text: "Porque Deus" }], index: 0, op: "content.show", args: { kind: "text", title: "João 3:16", slides: [{ text: "Porque Deus" }] } };
const stageOf = (kind, op, args) => ({ kind, id: `${kind}:1`, title: "", slides: [], index: 0, op, args });
const TIMER = stageOf("tool", "tool.show", { mode: "timer", durationMs: 60000 });
const NOTICE = stageOf("piece", "communication.show", { item: { type: "announcement", text: "Oi" } });
const PHOTO = stageOf("media", "media.show", { kind: "image", url: "a.jpg", title: "Foto" });
const send = (live, stage, at, dress = (_op, a) => a) => {
    const [op, args] = stageOp(stage);
    return holder(live, "batch", { ops: sendOps(stage, { op, args, live, now: at }).map((it) => ({ ...it, args: dress(it.op, it.args) })) }, at);
};

test("what is sent over a clip takes the screens, its sound goes on at the same second (DEZ-099)", () => {
    for (const [stage, layer] of [[TEXT, "content"], [TIMER, "tool"], [NOTICE, "communication"], [PHOTO, "media"]]) {
        const s = send(onChannel({ volume: 0.6, duration: 140 }), stage, T + 72_000);
        assert.equal(s.video, null, `${layer}: the clip still covers it`);
        assert.ok(s[layer]);
        assert.deepEqual([s.audio.kind, s.audio.url, s.audio.title, s.audio.id, s.audio.duration], ["video", VIDEO, "Louvor", "v1", 140]);
        assert.deepEqual([s.audio.playback.position, s.audio.playback.volume, s.audio.playback.paused], [72, 0.6, false]);
        assert.deepEqual(s.leaving, [], "the same sound: none of it fades out");
        // The same over a video of the Mídia.
        const m = send(onAir(), stage, T + 72_000);
        assert.equal(m.media?.kind ?? null, layer === "media" ? "image" : null, layer);
        assert.deepEqual([m.audio.url, m.audio.playback.position], [VIDEO, 72], layer);
    }
});

test("a YouTube clip stops: it does not play hidden; nor does a muted or a paused one go on", () => {
    const paused = applyOp(onChannel(), "transport", { layer: "video", action: "pause" }, T + 1);
    for (const live of [onChannel({ kind: "youtube", url: YT }), onChannel({ volume: 0 }), paused]) {
        const s = send(live, TEXT, T + 9000);
        assert.deepEqual([s.video, s.audio], [null, null]);
        assert.equal(s.content.title, "João 3:16");
    }
});

test("an item with its own sound is never left under the clip, whatever the Transições say", () => {
    const song = stageFromSong({ id: "s", title: "Hino", lyrics: "Um", audio_url: "keryx-media://s.mp3" });
    const film = stageOf("media", "media.show", { kind: "video", url: "keryx-media://b.mp4", title: "B" });
    for (const mode of ["cut", "fade", "mix"]) for (const volume of [1, 0]) {
        const dress = (op, a) => (["audio.show", "media.show", "video.show"].includes(op) && !a.transition ? { ...a, transition: { mode, ...(mode === "fade" ? { ms: 500 } : {}) } } : a);
        const a = send(onChannel({ volume }), song, T + 9000, dress);
        assert.deepEqual([a.video, a.audio.url, a.content.title], [null, "keryx-media://s.mp3", "Hino"], `${mode} ${volume}`);
        const b = send(onChannel({ volume }), film, T + 9000, dress);
        assert.deepEqual([b.video, b.media.url, b.audio], [null, "keryx-media://b.mp4", null], `${mode} ${volume}`);
        // Suave: the sound that gives way still fades as Entre áudios e vídeos says.
        if (mode === "fade" && volume) assert.deepEqual([a.leaving[0].until - a.leaving[0].at, b.leaving[0].until - b.leaving[0].at], [500, 500]);
    }
    // The song that comes with its own clip has the channel.
    const clip = stageFromSong({ id: "c", title: "Clipe", lyrics: "Um", audio_url: "keryx-media://c.mp4" });
    assert.equal(send(onChannel(), clip, T + 9000).video.url, "keryx-media://c.mp4");
});

test("the toast says what became of the video", () => {
    const say = (op, stage, live) => videoLeftSay(videoLeaves(op, stage, live), stage, live);
    assert.equal(say("content.show", TEXT, onChannel()), "O vídeo saiu das telas · o som continua.");
    assert.equal(say("tool.show", TIMER, onAir()), "O vídeo saiu das telas · o som continua.");
    assert.equal(say("content.show", TEXT, onChannel({ kind: "youtube", url: YT })), "O vídeo do YouTube parou: ele não toca escondido.");
    assert.equal(say("content.show", TEXT, onChannel({ volume: 0 })), "O vídeo saiu das telas.");
    // One sound giving way to another is said by nobody, as always.
    assert.equal(say("content.show", { ...TEXT, playback: "x.mp3" }, onChannel()), "");
    assert.equal(say("content.show", TEXT, emptyState(T)), "");
});

test("Desfazer brings the picture back where the video is now, over what was under it", () => {
    const song = stageFromSong({ id: "c", title: "Clipe", lyrics: "Um\n\nDois", audio_url: VIDEO, end_at: "100" });
    const sung = applyOp(send(emptyState(T), song, T), "session.item", { itemId: "i1", index: 0, serviceId: "c1" }, T);
    assert.equal(sung.video.url, VIDEO);
    // From the Setlist: its place goes back too.
    const verse = { ...TEXT, args: { ...TEXT.args, ref: { serviceItemId: "i2", serviceItemIndex: 1, serviceId: "c1" } } };
    const gone = send(sung, verse, T + 5000);
    assert.equal(gone.session.itemId, "i2");
    assert.deepEqual(undoVideoLeft(gone, { before: sung, after: gone, now: T + 6000 }).at(-1), ["session.item", { itemId: "i1", index: 0, serviceId: "c1" }, { optional: true }]);
    for (const stage of [TEXT, TIMER, NOTICE, PHOTO]) {
        const after = send(sung, stage, T + 10_000);
        assert.equal(after.video, null);
        const undo = (live, now) => holder(live, "batch", { ops: undoVideoLeft(live, { before: sung, after, now }).map(([op, args, more]) => ({ op, args: { ...args, fadeIn: undefined }, ...more })) }, now);
        const back = undo(after, T + 13_000);
        assert.deepEqual([back.video.url, back.video.playback.position, back.video.playback.paused, back.audio], [VIDEO, 13, false, null], stage.kind);
        assert.deepEqual([back.content?.title, back.content?.ends?.at, back.tool, back.communication, back.media], ["Clipe", 100, null, null, null], stage.kind);
        assert.equal(back.content.startedAt, back.video.shownAt, "still the song's own clip");
        // The sound paused or moved meanwhile in the player: where it is now.
        const moved = applyOp(applyOp(after, "transport", { layer: "audio", action: "seek", time: 50 }, T + 11_000), "transport", { layer: "audio", action: "pause" }, T + 12_000);
        const at = undo(moved, T + 20_000);
        assert.deepEqual([at.video.playback.position, at.video.playback.paused], [51, true], stage.kind);
    }
});

test("Desfazer with nothing under the clip takes off what was sent; a YouTube link goes on from where it stopped", () => {
    const live = onChannel({ kind: "youtube", url: YT, title: "Pedido", volume: 0.5 });
    for (const stage of [TEXT, TIMER, NOTICE, PHOTO]) {
        const after = send(live, stage, T + 30_000);
        const ops = undoVideoLeft(after, { before: live, after, now: T + 34_000 });
        const back = holder(after, "batch", { ops: ops.map(([op, args, more]) => ({ op, args: { ...args, fadeIn: undefined }, ...more })) }, T + 34_000);
        assert.deepEqual([back.video.url, back.video.playback.position, back.video.playback.volume], [YT, 30, 0.5], stage.kind);
        assert.deepEqual([back.content, back.tool, back.communication, back.media], [null, null, null, null], stage.kind);
    }
});

test("Desfazer over what was sent leaves alone what changed since", () => {
    const live = onChannel();
    const after = send(live, TEXT, T + 5000);
    const undo = (cur) => undoVideoLeft(cur, { before: live, after, now: T + 9000 }).map(([op]) => op);
    // Another text meanwhile: it stays, the clip comes back.
    assert.deepEqual(undo(applyOp(after, "content.show", { ...text, title: "Outro" }, T + 6000)), ["audio.clear", "video.show"]);
    // Its sound was stopped, or another one plays: the video does not start again.
    assert.deepEqual(undo(applyOp(after, "audio.clear", {}, T + 6000)), ["content.clear"]);
    assert.deepEqual(undo(applyOp(after, "audio.show", { url: "a.mp3" }, T + 6000)), ["content.clear"]);
    assert.deepEqual(undo(null), []);
});

test("Desfazer gives the Fundo back too, unless the padlock holds it", () => {
    const blue = { kind: "color", value: "#0000ff" };
    const live = applyOp(onChannel(), "background.set", blue, T);
    const stage = { ...TEXT, args: { ...TEXT.args, fundo: { kind: "color", value: "#112233" } } };
    const after = send(live, stage, T + 5000);
    assert.equal(after.background.value, "#112233");
    const back = (cur) => holder(cur, "batch", { ops: undoVideoLeft(cur, { before: live, after, now: T + 9000 }).map(([op, args, more]) => ({ op, args: { ...args, fadeIn: undefined }, ...more })) }, T + 9000);
    assert.equal(back(after).background.value, "#0000ff");
    assert.equal(back({ ...after, lockedLayers: ["background"] }).background.value, "#112233");
});

test("soundOf: a clip as the player plays it on, nothing the channel does not say", () => {
    const { op, args } = soundOf(onChannel({ duration: 9, poster: "p.webp" }).video, T + 4000);
    assert.equal(op, "audio.show");
    assert.deepEqual(args, { kind: "video", url: VIDEO, id: "v1", title: "Louvor", duration: 9, poster: "p.webp", notes: undefined, volume: 1, position: 4, transition: { mode: "cut" } });
});

test("the gesture: the video becomes sound at the same second, the text goes on air", () => {
    const sent = run(onAir(), [["media.toAudio", {}], ["content.show", text]], T + 5000);
    assert.equal(sent.media, null);
    assert.equal(sent.audio.kind, "video");
    assert.equal(sent.audio.url, VIDEO);
    assert.equal(sent.content.title, "Canto");
});

test("Desfazer puts the video back on the screens and takes the text off", () => {
    const sent = run(onAir(), [["media.toAudio", {}], ["content.show", text]], T + 5000);
    const ops = undoSoundStays(sent, { url: VIDEO, startedAt: sent.content.startedAt });
    assert.deepEqual(ops, [["audio.toMedia", {}], ["content.clear", {}]]);
    const back = run(sent, ops, T + 8000);
    assert.equal(back.media.url, VIDEO);
    assert.equal(back.audio, null);
    assert.equal(back.content, null);
});

test("Desfazer leaves alone what changed since: another sound, another text", () => {
    const sent = run(onAir(), [["media.toAudio", {}], ["content.show", text]], T + 5000);
    const was = { url: VIDEO, startedAt: sent.content.startedAt };
    const other = applyOp(sent, "content.show", { ...text, title: "Outro" }, T + 6000);
    assert.deepEqual(undoSoundStays(other, was), [["audio.toMedia", {}]]);
    const stopped = applyOp(sent, "audio.clear", {}, T + 6000);
    assert.deepEqual(undoSoundStays(stopped, was), [["content.clear", {}]]);
    assert.deepEqual(undoSoundStays(null, was), []);
});

test("legacy setlist entries follow the linked song without losing the planned slot", () => {
    const file = { id: "v", type: "video", file_url: VIDEO, start_at: "3", end_at: "85", end_fade: "2" };
    const song = { id: "s", title: "Luz", audio_url: VIDEO, slides: [{ start: 5 }, {}], playback_mode: "sound" };
    const item = { id: "row", type: "VIDEO", contentId: "v", notes: "Solo", order: 4, end_action: "loop" };
    const songs = songsForPlayback([song], [file]);
    assert.deepEqual(playbackItems([item], [file], songs), [{ ...item, type: "SONG", contentId: "s", title: "Luz" }]);
    assert.equal(songs[0].start_at, 3);
    assert.equal(songs[0].end_fade, 2);
    assert.equal(playbackSummary(songs[0]), "Só o som · 1/2 marcados");
    // Where the lyrics leave is no slide to mark (Depois da letra, owner 2026-12-26).
    const left = (start) => ({ ...songs[0], slides: [{ text: "a", start: 1 }, { text: "", label: "Instrumental", ...(start ? { start } : {}) }] });
    assert.deepEqual([playbackSummary(left()), playbackSummary(left(9))], ["Só o som · Sincronizada", "Só o som · Sincronizada"]);
    assert.equal(playbackSummary({ ...songs[0], slides: [{ text: "", label: "Solo" }, { text: "a", start: 1 }] }), "Só o som · 1/2 marcados");
    assert.equal(songMedia(songs[0]).video, null);
    assert.equal(song.start_at, undefined);
    assert.equal(playbackItems([item], [file], [...songs, { ...song, id: "alt" }])[0], item);
    assert.equal(songsForPlayback([song], [{ ...file, missing: true }])[0].mediaMissing, true);
});

// ---- Versões de um playback (owner 2026-12-19, mediaTakes.js) ----
const TAKES = { id: "m9", type: "audio", title: "Santo", file_url: "keryx-media://g.mp3", take_id: "g", takes: [
    { id: "g", key: "G", vocal: "back", file_url: "keryx-media://g.mp3", duration: 276 },
    { id: "a", key: "A", vocal: "noback", file_url: "keryx-media://a.mp3", duration: 275 },
] };

test("a song on any version of a playback is that row's lyric", () => {
    const onDefault = { id: "s1", audio_url: "keryx-media://g.mp3" };
    const onOther = { id: "s2", audio_url: "keryx-media://a.mp3" };
    const elsewhere = { id: "s3", audio_url: "keryx-media://outro.mp3" };
    assert.deepEqual(syncedSongsForMedia(TAKES, [onDefault, onOther, elsewhere]).map((s) => s.id), ["s1", "s2"]);
});

// Every row of the Biblioteca, the Mídia and the phone's page walked the whole
// library at each render: 300 files x 1,000 songs a slide change.
test("the songs of a file are found without walking the library again for each row (PERF-001)", () => {
    let read = 0;
    const songs = Array.from({ length: 500 }, (_, i) => ({ id: `s${i}`, get audio_url() { read += 1; return i % 2 ? `keryx-media://v${i % 100}.mp4` : ""; } }));
    const files = Array.from({ length: 100 }, (_, i) => ({ id: `m${i}`, type: "video", file_url: `keryx-media://v${i}.mp4` }));
    for (let render = 0; render < 3; render += 1) for (const m of files) syncedSongsForMedia(m, songs);
    assert.ok(read <= 3 * songs.length, `${read} reads for ${songs.length} songs`);
    assert.deepEqual(syncedSongsForMedia(files[1], songs).map((s) => s.id), ["s1", "s101", "s201", "s301", "s401"]);
    assert.deepEqual(syncedSongsForMedia(files[2], songs), []);
    // The answer is the caller's: nothing done to it reaches the next one.
    syncedSongsForMedia(files[1], songs).length = 0;
    assert.equal(syncedSongsForMedia(files[1], songs).length, 5);
    // Another list (a song saved, one deleted) is read for itself.
    assert.deepEqual(syncedSongsForMedia(files[1], songs.slice(1, 2)).map((s) => s.id), ["s1"]);
    // Songs on two versions of a row: once each, in the library's order.
    const two = [{ id: "b", audio_url: "keryx-media://a.mp3" }, { id: "a", audio_url: "keryx-media://g.mp3" }, { id: "c", audio_url: "keryx-media://a.mp3" }];
    assert.deepEqual(syncedSongsForMedia(TAKES, two).map((s) => s.id), ["b", "a", "c"]);
});

test("everywhere but a Setlist item that picked another, the song plays the default version, in its key", () => {
    const [byDefault, byOther, alone] = songsForPlayback([
        { id: "s1", song_key: "G", audio_url: "keryx-media://g.mp3" },
        { id: "s2", song_key: "G", audio_url: "keryx-media://a.mp3" },
        { id: "s3", audio_url: "keryx-media://um.mp3" },
    ], [TAKES, { id: "m1", type: "audio", file_url: "keryx-media://um.mp3" }]);
    assert.equal(byDefault.audio_url, "keryx-media://g.mp3");
    assert.equal(byDefault.playKey, "G");
    assert.equal(byOther.audio_url, "keryx-media://g.mp3", "a song left on another version reads as the default's file");
    assert.equal(byOther.playKey, "G");
    assert.equal(alone.playKey, undefined, "a row with one file adds nothing");
    assert.equal(alone.audio_url, "keryx-media://um.mp3");
});
