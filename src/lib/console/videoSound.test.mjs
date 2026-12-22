import test from "node:test";
import assert from "node:assert/strict";
import { normalizePref } from "../outputPrefs.js";
import { applyOp, emptyState } from "../../../shared/live-state.mjs";
import { playbackItems, songsForPlayback, playbackSummary, soundModeFor, songMedia, songSoundWhy, soundModeValue, syncedToMarks, syncedSongsForMedia, soundStays, undoSoundStays, underClipSay } from "./videoSound.js";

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

test("the switch writes \"\" while it says what the song does by itself", () => {
    const marked = { audio_url: VIDEO, slides: [{ text: "um", start: 4 }] };
    const clip = { audio_url: VIDEO, slides: [{ text: "um" }] };
    assert.equal(soundModeValue(marked, true), "");
    assert.equal(soundModeValue(marked, false), "video");
    assert.equal(soundModeValue(clip, true), "sound");
    assert.equal(soundModeValue(clip, false), "");
    assert.equal(soundModeValue({ ...marked, playback_mode: "video" }, true), "");
});

test("the playback of a video plays on the audio channel, off the screens", () => {
    const m = songMedia({ audio_url: VIDEO, playback_mode: "sound" });
    const s = applyOp(emptyState(T), "audio.show", { kind: m.playbackKind, url: m.playback, title: "Canto" }, T);
    assert.equal(s.audio.kind, "video");
    assert.equal(s.media, null);
});

test("a text over a video playing with sound keeps the video's sound", () => {
    assert.equal(soundStays("content.show", lyrics, onAir()), true);
    assert.equal(soundStays("content.show", { kind: "bible" }, onAir()), true);
});

test("an item with sound of its own silences the video as always", () => {
    assert.equal(soundStays("content.show", { ...lyrics, playback: "x.mp3" }, onAir()), false);
    assert.equal(soundStays("content.show", { ...lyrics, video: VIDEO }, onAir()), false);
    assert.equal(soundStays("media.show", { op: "media.show" }, onAir()), false);
    assert.equal(soundStays("tool.show", { op: "tool.show" }, onAir()), false);
});

test("nothing to keep: no video, a picture, a silent, paused or YouTube video", () => {
    assert.equal(soundStays("content.show", lyrics, emptyState(T)), false);
    assert.equal(soundStays("content.show", lyrics, null), false);
    assert.equal(soundStays("content.show", lyrics, applyOp(emptyState(T), "media.show", { kind: "image", url: "a.jpg" }, T)), false);
    assert.equal(soundStays("content.show", lyrics, onAir({ volume: 0 })), false);
    assert.equal(soundStays("content.show", lyrics, applyOp(onAir(), "transport", { layer: "media", action: "pause" }, T + 1)), false);
    assert.equal(soundStays("content.show", lyrics, applyOp(emptyState(T), "media.show", { kind: "youtube", url: YT }, T)), false);
});

test("the video channel is not soundStays': a text sent after a clip goes on air under it", () => {
    const s = applyOp(emptyState(T), "video.show", { kind: "video", url: VIDEO }, T);
    assert.equal(soundStays("content.show", lyrics, s), false);
    assert.equal(applyOp(s, "content.show", text, T + 1).video.url, VIDEO);
});

test("what goes on air under a clip is said: the church still sees the clip (DEZ-099)", () => {
    const clip = applyOp(emptyState(T), "video.show", { kind: "youtube", url: YT, title: "Pedido" }, T);
    const say = (op, args, stage = {}, live = clip, pref = null) => underClipSay(op, stage, applyOp(live, op, args, T + 1), pref);
    const words = "O vídeo “Pedido” continua por cima nas telas. Pare o vídeo para mostrar o que você enviou.";
    assert.equal(say("content.show", text), words);
    assert.equal(say("tool.show", { mode: "clock" }), words);
    assert.equal(say("communication.show", { item: { type: "announcement", text: "Oi" } }), words);
    assert.equal(say("media.show", { kind: "image", url: "a.jpg" }), words);
    // The song that brought the clip, a slide of what is on air, a sound: nothing to say.
    assert.equal(say("content.show", text, { video: YT }), "");
    assert.equal(say("audio.show", { url: "a.mp3" }), "");
    assert.equal(underClipSay("content.goTo", {}, applyOp(clip, "content.show", text, T + 1), null), "");
    // No clip, one the item's own sound took off, or one this projector does not show.
    assert.equal(say("content.show", text, {}, emptyState(T)), "");
    assert.equal(say("media.show", { kind: "video", url: VIDEO, transition: { mode: "cut" } }), "");
    assert.equal(say("content.show", text, {}, clip, normalizePref({ screen_path: "/Projection", content_rule: { kinds: ["bible", "lyrics", "text"] } })), "");
    // One with no name.
    assert.match(say("content.show", text, {}, applyOp(emptyState(T), "video.show", { kind: "video", url: VIDEO }, T)), /^O vídeo continua por cima/);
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
