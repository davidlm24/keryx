import test from "node:test";
import assert from "node:assert/strict";
import { songStage, noPlaybackSay } from "./songStage.js";
import { sendBlock } from "./sendBlock.js";
import { applyOp, emptyState } from "../../../shared/live-state.mjs";
import { songsForPlayback, soundStays } from "./videoSound.js";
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
    assert.equal(soundStays("content.show", songStage({ ...song, audio_url: "" }), live), true, "a song with no media keeps the video's sound (M3)");
    assert.equal(soundStays("content.show", songStage({ ...song, mediaMissing: true }), live), false);
});

test("what the console says, before and after the send", () => {
    const gone = songStage({ ...song, mediaMissing: true });
    assert.equal(noPlaybackSay(gone), "“Santo” vai ao ar sem o playback: o arquivo não está neste computador.");
    assert.equal(noPlaybackSay(gone, { sent: true }), "“Santo” foi ao ar sem o playback: o arquivo não está neste computador.");
    const coming = songStage({ ...song, audio_url: CLIP, playback_mode: "video", mediaMissing: true, mediaSyncing: true });
    assert.equal(noPlaybackSay(coming), "“Santo” vai ao ar sem o vídeo: o arquivo ainda está baixando da sincronização.");
    assert.equal(noPlaybackSay(songStage(song)), "");
});
