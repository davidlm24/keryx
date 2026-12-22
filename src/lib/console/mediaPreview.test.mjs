import test from "node:test";
import assert from "node:assert/strict";
import { mediaPreviewReady, refreshedPreview, songSavedPreview, songSavedOnAir } from "./mediaPreview.js";
import { stageFromMedia, stageFromSong, stageAt } from "./stage.js";
import { songsForPlayback } from "./videoSound.js";
import { songForTake } from "./mediaTakes.js";

test("unavailable prepared media refreshes only after sync and PDF preparation finish", () => {
    const preview = { id: "media:m1", missing: true, args: { id: "m1" } };
    assert.equal(mediaPreviewReady(preview, null), false);
    assert.equal(mediaPreviewReady(preview, { missing: true }), false);
    assert.equal(mediaPreviewReady(preview, { missing: false, syncing: true }), false);
    assert.equal(mediaPreviewReady({ ...preview, blocked: "pages" }, { missing: false }, true), false);
    assert.equal(mediaPreviewReady(preview, { missing: false, syncing: false }), true);
    assert.equal(mediaPreviewReady({ id: "media:m1" }, { missing: false }), false, "a ready preview is not rebuilt on every row update");
});

// A playback in two keys, and the song on it.
const G = { id: "g", key: "G", vocal: "back", file_url: "keryx-media://santo-g.mp3", duration: 276 };
const A = { id: "a", key: "A", vocal: "noback", file_url: "keryx-media://santo-a.mp3", duration: 275 };
const file = { id: "m1", type: "audio", title: "Santo", file_url: G.file_url, duration: 276, take_id: "g", takes: [G, A], missing: false };
const lyric = {
    id: "s1", title: "Santo", lyrics: "Santo, santo\n\nDigno é o Senhor", audio_url: G.file_url, song_key: "G", follow_mode: "marks", start_at: 3, end_at: 200, end_fade: 3,
    slides: [{ text: "Santo, santo", start: 10 }, { text: "Digno é o Senhor", start: 40 }],
};
const data = (songs, media = [file]) => ({ songs: songsForPlayback(songs, media), media, themes: [] });

test("a file waiting for a version not here is not swapped for the default (DEZ-374)", () => {
    const plain = { ...file, takes: [G, { ...A, missing: true, syncing: true }] };
    const waiting = stageFromMedia(plain, { takeId: "a", ref: { serviceItemId: "i1" } });
    assert.equal(waiting.takeId, "a");
    assert.equal(waiting.missing, true);
    assert.equal(refreshedPreview(waiting, data([], [plain])), null, "its version is still on its way");
    const here = { ...file, takes: [G, { ...A, missing: false }] };
    const again = refreshedPreview({ ...waiting, args: { ...waiting.args, ref: { serviceItemId: "i1" } } }, data([], [here]));
    assert.equal(again.ready, true);
    assert.equal(again.stage.args.url, A.file_url);
    assert.equal(again.stage.takeId, "a");
    assert.equal(again.stage.args.ref.serviceItemId, "i1");
    assert.equal(refreshedPreview(waiting, data([], [{ ...file, takes: [G] }])), null, "the version was taken out: nothing else takes its place");
});

test("a waiting video for the video screens stays one, and a list or nothing is left alone", () => {
    const row = { id: "v1", type: "video", title: "Clipe", file_url: "keryx-media://c.mp4", missing: true };
    const waiting = stageFromMedia(row, { toVideo: true });
    const again = refreshedPreview(waiting, data([], [{ ...row, missing: false }]));
    assert.equal(again.stage.op, "video.show");
    assert.equal(refreshedPreview(null, data([])), null);
    assert.equal(refreshedPreview({ id: "tool:timer::5", kind: "tool", slides: [], args: { mode: "timer" } }, data([])), null);
});

test("a prepared file follows its row: the download, the Início, the default version, the name (DEZ-376)", () => {
    const link = { id: "y1", type: "video", title: "Vídeo", file_url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", duration: 100 };
    const prepared = stageFromMedia(link);
    assert.equal(refreshedPreview(prepared, data([], [link])), null, "the same row");
    assert.equal(refreshedPreview(prepared, data([], [{ ...link, duration: 99, thumbnail_url: "keryx-media://p.webp" }])), null, "the still and the length are the backfills'");
    const saved = refreshedPreview(prepared, data([], [{ ...link, file_url: "keryx-media://baixado.mp4" }]));
    assert.equal(saved.stage.args.url, "keryx-media://baixado.mp4");
    assert.equal(saved.ready, false, "it could already go: nothing to say");
    const cut = refreshedPreview(stageFromMedia(file), data([], [{ ...file, start_at: 12 }]));
    assert.equal(cut.stage.args.position, 12);
    assert.equal(refreshedPreview(stageFromMedia({ ...file, start_at: 12 }), data([], [file])).stage.args.position, undefined, "the Início taken off");
    const swapped = { ...file, take_id: "a", file_url: A.file_url };
    assert.equal(refreshedPreview(stageFromMedia(file), data([], [swapped])).stage.args.url, A.file_url, "the new default");
    assert.equal(refreshedPreview(stageFromMedia(file, { takeId: "g" }), data([], [swapped])), null, "a version the item picked stays");
    assert.equal(refreshedPreview(stageFromMedia(file), data([], [{ ...file, title: "Santo (ao vivo)" }])).stage.title, "Santo (ao vivo)");
});

test("a song prepared while its playback was coming is ready when it arrives (DEZ-377)", () => {
    const coming = { ...file, missing: true, syncing: true, takes: [{ ...G, missing: true, syncing: true }, A] };
    const [song] = data([lyric], [coming]).songs;
    const waiting = stageAt(stageFromSong(song, { serviceItemId: "i1" }), 1);
    assert.equal(waiting.missing, true);
    assert.equal(refreshedPreview(waiting, data([lyric], [coming])), null);
    const again = refreshedPreview(waiting, data([lyric]));
    assert.equal(again.ready, true);
    assert.equal(again.stage.missing, undefined);
    assert.equal(again.stage.index, 1);
    assert.equal(again.stage.args.ref.serviceItemId, "i1");
    // Localizar…: the song's file is another one now.
    const found = { ...file, takes: [], take_id: "", file_url: "keryx-media://achado.mp3" };
    assert.equal(refreshedPreview(waiting, data([{ ...lyric, audio_url: found.file_url }], [found])).stage.playback, found.file_url);
});

test("a lyric corrected elsewhere reaches the Prévia; a send counted does not touch it (DEZ-276)", () => {
    const before = data([lyric]);
    const prepared = stageAt(stageFromSong(songForTake(before.songs[0], file, "a"), { serviceItemId: "i1" }), 1);
    assert.equal(prepared.takeId, "a");
    assert.equal(refreshedPreview(prepared, before), null);
    assert.equal(refreshedPreview(prepared, data([{ ...lyric, play_count: 9, last_played_at: "2026-12-20T10:00:00Z", updated_date: "2026-12-20T10:00:00Z" }])), null);
    const fixed = { ...lyric, lyrics: "Glória\n\nSanto, santo\n\nDigno é o Senhor", slides: [{ text: "Glória", start: 5 }, ...lyric.slides] };
    const again = refreshedPreview(prepared, data([fixed]));
    assert.equal(again.lyric, true, "the words changed: the console says so");
    assert.equal(again.stage.slides[again.stage.index].text, "Digno é o Senhor", "the same words, one slide later");
    assert.equal(again.stage.playback, A.file_url, "the version the item picked");
    assert.equal(again.stage.args.ref.serviceItemId, "i1");
    assert.equal(refreshedPreview(prepared, data([{ ...lyric, end_at: 180 }])).lyric, false, "only its cut: refreshed, nothing to say");
    assert.equal(refreshedPreview({ ...prepared, airSlide: true }, data([fixed])), null, "a slide of the air is the air's");
    assert.equal(refreshedPreview({ ...prepared, stopped: 1 }, data([fixed])), null, "an item Esc took off keeps what it had");
    assert.equal(refreshedPreview(prepared, data([])), null, "a song deleted elsewhere stays in hand");
});

test("a song saved keeps the version it plays, in the Prévia and on air (DEZ-004)", () => {
    const [song] = data([lyric]).songs;
    const inA = stageAt(stageFromSong(songForTake(song, file, "a"), { serviceItemId: "i1" }), 1);
    // The editor's row is the store's: the song names the default's file.
    const raw = { ...lyric, title: "Santo!" };
    const prepared = songSavedPreview(inA, raw, { media: [file], themes: [] });
    assert.equal(prepared.playback, A.file_url);
    assert.equal(prepared.args.follow.url, A.file_url);
    assert.equal(prepared.args.stage.song_key, "A");
    assert.equal(prepared.index, 1);
    assert.equal(prepared.title, "Santo!");
    const live = { content: { kind: "lyrics", ref: { songId: "s1" }, follow: { source: "audio", url: A.file_url }, ends: { url: A.file_url, at: 200, fade: 3 } }, audio: { url: A.file_url } };
    const onAir = songSavedOnAir(live, raw, { media: [file], themes: [] });
    assert.equal(onAir.args.follow.url, A.file_url);
    assert.equal(onAir.args.ends.url, A.file_url);
    assert.equal(onAir.args.starts.url, A.file_url);
    assert.equal(onAir.args.stage.song_key, "A");
    // With no marks the player alone says which one plays.
    const byHand = { content: { kind: "lyrics", ref: { songId: "s1" } }, audio: { url: A.file_url } };
    assert.equal(songSavedOnAir(byHand, raw, { media: [file], themes: [] }).args.ends.url, A.file_url);
});

test("a song saved follows the file it plays when the default or the playback changed (DEZ-004)", () => {
    // The default is now A; the song still names G's file.
    const row = { ...file, take_id: "a", file_url: A.file_url };
    const live = { content: { kind: "lyrics", ref: { songId: "s1" }, follow: { url: G.file_url } }, audio: { url: G.file_url } };
    assert.equal(songSavedOnAir(live, lyric, { media: [row], themes: [] }).args.follow.url, G.file_url, "the one playing now");
    const prepared = stageFromSong(data([lyric]).songs[0]);
    assert.equal(songSavedPreview(prepared, lyric, { media: [row], themes: [] }).playback, A.file_url, "nothing picked: the default");
    // Another playback chosen in the editor.
    const other = { id: "m2", type: "audio", title: "Outro", file_url: "keryx-media://outro.mp3" };
    const changed = { ...lyric, audio_url: other.file_url };
    assert.equal(songSavedOnAir(live, changed, { media: [file, other], themes: [] }).args.follow.url, other.file_url);
    assert.equal(songSavedPreview({ ...prepared, takeId: "a" }, changed, { media: [file, other], themes: [] }).playback, other.file_url);
});
