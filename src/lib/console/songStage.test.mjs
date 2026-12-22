import test from "node:test";
import assert from "node:assert/strict";
import { songStage, noPlaybackLine, noPlaybackSay, withFileState, playbackCameBack } from "./songStage.js";
import { sendBlock } from "./sendBlock.js";
import { applyOp, emptyState } from "../../../shared/live-state.mjs";
import { songsForPlayback, videoLeaves } from "./videoSound.js";
import { songForTake } from "./mediaTakes.js";

const base = "http://127.0.0.1:7700/media/";
const PLAY = `${base}santo.mp3`;
const CLIP = `${base}santo.mp4`;
const slides = [{ text: "um", start: 4 }, { text: "dois", start: 9 }, { text: "três", start: 15 }];
const song = { id: "s1", title: "Santo", audio_url: PLAY, slides, lyrics: "um\n\ndois\n\ntrês", start_at: 2, end_at: 60, song_key: "G" };
const noUrl = (stage, url) => assert.equal(JSON.stringify(stage).includes(url), false, "no trace of the file: nothing to refuse, nothing to play");

test("a song whose playback is here carries it, as always", () => {
    const st = songStage({ ...song, mediaMissing: false, mediaSyncing: false });
    assert.equal(st.playback, PLAY);
    assert.equal(st.args.follow.url, PLAY);
    assert.equal(st.args.ends.url, PLAY);
    assert.equal(st.noPlayback, undefined);
    assert.equal(sendBlock(st), null);
});

test("the playback's file is gone: the lyrics still go on air, whole, without it", () => {
    const [decorated] = songsForPlayback([song], [{ id: "m1", type: "audio", file_url: PLAY, missing: true, syncing: false }]);
    const st = songStage(decorated, { serviceItemId: "i1" });
    assert.equal(sendBlock(st), null, "never refused (DEZ-131)");
    assert.deepEqual(st.slides.map((s) => s.text), ["um", "dois", "três"]);
    assert.equal(st.args.ref.serviceItemId, "i1");
    assert.equal(st.playback, null);
    assert.equal(st.video, null);
    noUrl(st, PLAY);
    assert.deepEqual(st.noPlayback, { why: "missing", word: "playback" });
});

test("the sync still bringing the file: the lyrics do not wait for it", () => {
    const [decorated] = songsForPlayback([song], [{ id: "m1", type: "audio", file_url: PLAY, missing: true, syncing: true }]);
    const st = songStage(decorated);
    assert.equal(sendBlock(st, { pending: new Set([PLAY]) }), null);
    noUrl(st, PLAY);
    assert.equal(st.noPlayback.why, "syncing");
});

test("a clip on the screens the same, and a version of the playback that is not here", () => {
    const clip = songStage({ ...song, audio_url: CLIP, playback_mode: "video", mediaMissing: true });
    assert.equal(clip.video, null);
    assert.equal(clip.noPlayback.word, "vídeo");
    noUrl(clip, CLIP);

    const row = { id: "m1", type: "audio", file_url: PLAY, take_id: "g", missing: false, takes: [{ id: "g", key: "G", file_url: PLAY }, { id: "a", key: "A", file_url: `${base}a.mp3`, missing: true, syncing: false }] };
    const other = songStage(songForTake({ ...song, mediaMissing: false }, row, "a"));
    assert.equal(sendBlock(other), null);
    noUrl(other, "a.mp3");
    assert.equal(other.args.stage.song_key, "A", "the key of the version picked stays");
});

test("sent over a video playing, it silences it as its own playback would", () => {
    const live = applyOp(emptyState(1000), "media.show", { kind: "video", url: `${base}aviso.mp4`, title: "Aviso" }, 1000);
    assert.equal(videoLeaves("content.show", songStage({ ...song, audio_url: "" }), live)?.sound, true, "a song with no media keeps the video's sound (M3)");
    assert.equal(videoLeaves("content.show", songStage({ ...song, mediaMissing: true }), live), null);
});

test("what the console says, before and after the send", () => {
    const gone = songStage({ ...song, mediaMissing: true });
    assert.equal(noPlaybackSay(gone), "“Santo” vai ao ar sem o playback: o arquivo não está neste computador.");
    assert.equal(noPlaybackSay(gone, { sent: true }), "“Santo” foi ao ar sem o playback: o arquivo não está neste computador.");
    const coming = songStage({ ...song, audio_url: CLIP, playback_mode: "video", mediaMissing: true, mediaSyncing: true });
    assert.equal(noPlaybackSay(coming), "“Santo” vai ao ar sem o vídeo: o arquivo ainda está baixando da sincronização.");
    assert.equal(noPlaybackSay(songStage(song)), "");
    // The lasting line over the Prévia (mark 33).
    assert.equal(noPlaybackLine(gone), "Vai ao ar sem o playback");
    assert.equal(noPlaybackLine(coming), "Vai ao ar sem o vídeo");
    assert.equal(noPlaybackLine(songStage(song)), "");
    // Walking the prepared song's slides (↑/↓, a click) says it once, not at each one.
    assert.equal(noPlaybackSay({ ...gone, index: 1 }, { was: gone }), "");
    assert.notEqual(noPlaybackSay(gone, { was: { ...gone, id: "song:outra" } }), "", "another song says its own");
    assert.notEqual(noPlaybackSay(gone, { was: songStage(song) }), "", "it had its playback a moment ago");
});

test("a song edited while its playback is not here does not get it back by the edit", () => {
    const media = [{ id: "m1", type: "audio", file_url: PLAY, missing: true, syncing: false }];
    const songs = songsForPlayback([song], media);
    const saved = { ...song, title: "Santo, Santo" }; // the store's row: nothing about the file
    noUrl(songStage(withFileState(saved, songs, media)), PLAY);
    // By a song with no Media row too, and by the version the song names.
    noUrl(songStage(withFileState(saved, [{ id: "x", audio_url: PLAY, mediaMissing: true, mediaSyncing: true }], [])), PLAY);
    const versions = [{ id: "m2", type: "audio", file_url: `${base}g.mp3`, take_id: "g", missing: false, takes: [{ id: "g", key: "G", file_url: `${base}g.mp3`, missing: false }, { id: "a", key: "A", file_url: PLAY, missing: true }] }];
    noUrl(songStage(withFileState(saved, [], versions)), PLAY);
    // Another file chosen in the editor, or one that is here, plays.
    assert.equal(songStage(withFileState({ ...saved, audio_url: CLIP, playback_mode: "sound" }, songs, media)).playback, CLIP);
    assert.equal(songStage(withFileState(saved, songs, [{ ...media[0], missing: false }])).playback, PLAY);
    assert.deepEqual(withFileState({ id: "s2", title: "Sem" }, songs, media), { id: "s2", title: "Sem" });
});

test("the prepared song has its playback back only with a file seen here", () => {
    const row = (over) => [{ id: "m1", type: "audio", file_url: PLAY, ...over }];
    const was = songStage({ ...song, mediaMissing: true });
    const back = (media, over = {}) => { const songs = songsForPlayback([{ ...song, ...over }], media); return playbackCameBack(was, songStage(songs[0]), songs, media); };
    assert.equal(back(row({ missing: false })), true, "it arrived");
    assert.equal(back(row({ missing: true, syncing: true })), false);
    assert.equal(back(row({})), false, "KERYX opening: nobody looked at the file yet");
    assert.equal(back(row({ missing: false }), { audio_url: "" }), false, "taken off the song: nothing arrived");
    assert.equal(playbackCameBack(songStage(song), songStage(song), [], row({ missing: false })), false, "nothing was missing");
    assert.equal(playbackCameBack(was, null, [], []), false);
});
