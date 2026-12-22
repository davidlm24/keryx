import test from "node:test";
import assert from "node:assert/strict";
import { mediaPreviewReady, readySay, refreshedPreview, songSavedPreview, songSavedOnAir, withCutOf, prevAfterNoticeSave, noticeOnAir } from "./mediaPreview.js";
import { stageFromMedia, stageFromSong, stageFromPiece, stageFromPieceList, stageAt } from "./stage.js";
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
    assert.equal(waiting.noPlayback.why, "syncing", "it can go already, with its lyrics alone");
    assert.equal(refreshedPreview(waiting, data([lyric], [coming])), null);
    const again = refreshedPreview(waiting, data([lyric]));
    assert.equal(again.ready, true);
    assert.equal(again.stage.noPlayback, undefined);
    assert.equal(again.stage.playback, G.file_url);
    assert.equal(readySay(waiting, again.stage), "O playback de “Santo” chegou e está pronto na Prévia.");
    assert.equal(readySay({ id: "media:m1", missing: true }, { title: "Clipe" }), "Clipe chegou e está pronto na Prévia.");
    assert.equal(again.stage.index, 1);
    assert.equal(again.stage.args.ref.serviceItemId, "i1");
    // Localizar…: the song's file is another one now.
    const found = { ...file, takes: [], take_id: "", file_url: "keryx-media://achado.mp3" };
    assert.equal(refreshedPreview(waiting, data([{ ...lyric, audio_url: found.file_url }], [found])).stage.playback, found.file_url);
    // KERYX opening: the row says nothing of its file yet. It waits for the answer.
    const unseen = { ...file, missing: undefined, takes: [{ ...G }, A] };
    assert.equal(refreshedPreview(waiting, data([lyric], [unseen])), null);
    // Its playback taken off the song: nothing arrived, nothing to say.
    const off = refreshedPreview(waiting, data([{ ...lyric, audio_url: "" }]));
    assert.deepEqual([off.ready, off.stage.noPlayback], [false, undefined]);
});

test("a song prepared whole whose playback leaves the disk is prepared again without it, on the same slide", () => {
    const prepared = stageAt(stageFromSong(songForTake(data([lyric]).songs[0], file, "a"), { serviceItemId: "i1" }), 1);
    const noA = { ...file, takes: [G, { ...A, missing: true }] };
    const again = refreshedPreview(prepared, data([lyric], [noA]));
    assert.equal(again.stage.noPlayback.why, "missing");
    assert.equal(again.stage.playback, null, "never the default version in its place (DEZ-374)");
    assert.deepEqual([again.stage.takeId, again.stage.index, again.ready, again.lyric], ["a", 1, false, false]);
    // And the version picked comes back when it is here.
    const back = refreshedPreview(again.stage, data([lyric], [{ ...file, takes: [G, { ...A, missing: false }] }]));
    assert.deepEqual([back.ready, back.stage.playback], [true, A.file_url]);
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

test("a Fim moved or taken off while the song is on air follows at once, before the lists are read again (owner 2026-11-12)", () => {
    // Editar vídeo saved the cut on the file and on the song; the list still has the old file.
    const old = { ...file, start_at: 3, end_at: 200, end_fade: 3 };
    const live = { content: { kind: "lyrics", ref: { songId: "s1" }, follow: { url: G.file_url }, ends: { url: G.file_url, at: 200, fade: 3 } }, audio: { url: G.file_url } };
    const moved = withCutOf([old], { ...file, start_at: 3, end_at: 150, end_fade: 5, missing: undefined, takes: [] });
    assert.deepEqual(songSavedOnAir(live, { ...lyric, end_at: 150, end_fade: 5 }, { media: moved, themes: [] }).args.ends, { url: G.file_url, at: 150, fade: 5 });
    assert.equal(moved[0].takes.length, 2, "only the cut: the versions and what is on disk stay as the list had them");
    const off = withCutOf([old], { ...file, start_at: 3, end_at: null, end_fade: null });
    assert.equal(songSavedOnAir(live, { ...lyric, end_at: null, end_fade: null }, { media: off, themes: [] }).args.ends, undefined);
    assert.deepEqual(withCutOf([old], null), [old], "a file that could not be read: as the list says");
});

test("a list still catching up never puts the older lyric back over a song saved here", () => {
    const at = (updated_date, more = {}) => ({ ...lyric, updated_date, ...more });
    const saved = songSavedPreview(stageFromSong(data([at("2026-12-20T10:00:00.000Z")]).songs[0]), at("2026-12-20T11:00:00.000Z", { lyrics: "Santo, santo\n\nDigno é o Cordeiro", slides: [lyric.slides[0], { text: "Digno é o Cordeiro", start: 40 }] }), { media: [file], themes: [] });
    assert.equal(refreshedPreview(saved, data([at("2026-12-20T10:00:00.000Z")])), null);
    assert.equal(refreshedPreview(saved, data([at("2026-12-20T12:00:00.000Z")])).lyric, true, "saved after it, elsewhere: it comes");
    // A Prévia kept from before the stamp follows as it did.
    assert.equal(refreshedPreview({ ...saved, stamp: undefined }, data([at("2026-12-20T10:00:00.000Z")])).lyric, true);
});

test("a file in the Prévia that got several lyrics never opens the question by itself", () => {
    const clip = { id: "v2", type: "video", title: "Clipe", file_url: "keryx-media://clipe.mp4", missing: false };
    const two = [{ ...lyric, audio_url: clip.file_url }, { ...lyric, id: "s2", audio_url: clip.file_url }];
    assert.equal(refreshedPreview(stageFromMedia(clip), data(two, [clip])), null);
});

test("a song on air without its lost playback stays by hand when its lyric is saved", () => {
    const gone = { ...file, missing: true, takes: [{ ...G, missing: true }, A] };
    const live = { content: { kind: "lyrics", ref: { songId: "s1" } } };
    const s = songSavedOnAir(live, lyric, { media: [gone], themes: [] });
    for (const k of ["ends", "starts"]) assert.equal(s.args[k], undefined, k);
    assert.equal(s.args.follow?.url, undefined, "its marks on the live clock, as it was sent");
    // The file arrived since: it is not playing there, and the letra automática already running goes on.
    const byClock = { content: { kind: "lyrics", ref: { songId: "s1" }, follow: { source: "clock", clock: { paused: false, position: 12, at: 1000 } } } };
    const after = songSavedOnAir(byClock, lyric, { media: [{ ...file, missing: false }], themes: [] });
    assert.equal(after.args.follow.url, undefined);
    assert.equal(after.args.ends, undefined);
    // One that plays, saved, still follows it.
    assert.equal(songSavedOnAir({ content: { ...byClock.content, follow: { source: "audio", url: G.file_url } }, audio: { url: G.file_url } }, lyric, { media: [file], themes: [] }).args.follow.url, G.file_url);
});

const aviso = (id, text, at = "2026-12-20T10:00:00.000Z") => ({ id, type: "announcement", title: text, text, duration: 30, updated_date: at });
const LATER = "2026-12-20T11:00:00.000Z";

test("an aviso saved again is the one in the Prévia, still the Setlist's item (DEZ-373)", () => {
    const old = stageFromPiece(aviso("p1", "Culto de jovens, sábado às 19h"));
    const prepared = { ...old, args: { ...old.args, ref: { serviceItemId: "i4", serviceItemIndex: 3, serviceId: "c1" } } };
    const now = prevAfterNoticeSave(prepared, aviso("p1", "Culto de jovens, sábado às 20h", LATER));
    assert.equal(now.args.item.text, "Culto de jovens, sábado às 20h");
    assert.equal(now.title, "Culto de jovens, sábado às 20h");
    assert.equal(now.id, "piece:p1");
    assert.deepEqual(now.args.ref, prepared.args.ref);
    // Tocar todos keeps its order and its place.
    const all = { ...stageFromPieceList([aviso("p1", "19h"), aviso("p2", "Oferta")]), index: 0 };
    const list = prevAfterNoticeSave(all, aviso("p1", "20h", LATER));
    assert.deepEqual(list.args.playlist.map((p) => p.text), ["20h", "Oferta"]);
    assert.equal(list.id, all.id);
    // A new aviso put in the Prévia before it had a row.
    const rascunho = stageFromPiece({ ...aviso("rascunho", "19h") });
    assert.equal(prevAfterNoticeSave(rascunho, aviso("p9", "20h"), { draft: true }).id, "piece:p9");
    assert.equal(prevAfterNoticeSave(rascunho, aviso("p9", "20h")), rascunho, "another aviso's draft");
    // Deleted elsewhere and saved as a new one (DEZ-442): the old one leaves the Prévia.
    assert.equal(prevAfterNoticeSave(prepared, aviso("p9", "20h"), { was: "p1" }).id, "piece:p9");
    assert.equal(prevAfterNoticeSave(prepared, aviso("p9", "20h")), prepared);
    // Anything else is the same object: nothing to put.
    for (const other of [null, stageFromPiece(aviso("p3", "x")), stageFromSong(data([lyric]).songs[0])]) assert.equal(prevAfterNoticeSave(other, aviso("p1", "20h")), other);
});

test("an aviso corrected on another computer reaches the Prévia too, and an older copy never does", () => {
    const prepared = stageFromPiece(aviso("p1", "19h"));
    const lib = (...pieces) => ({ songs: [], media: [], themes: [], pieces });
    assert.equal(refreshedPreview(prepared, lib(aviso("p1", "20h", LATER))).stage.args.item.text, "20h");
    assert.equal(refreshedPreview(prepared, lib(aviso("p1", "19h"))), null);
    const saved = stageFromPiece(aviso("p1", "20h", LATER));
    assert.equal(refreshedPreview(saved, lib(aviso("p1", "19h"))), null, "just saved here: the list is still catching up");
    assert.equal(refreshedPreview(stageFromPieceList([aviso("p1", "19h"), aviso("p2", "x")]), lib(aviso("p1", "20h", LATER), aviso("p2", "x"))).stage.args.playlist[0].text, "20h");
    assert.equal(refreshedPreview(prepared, lib()), null, "deleted elsewhere: it stays in hand");
});

test("whether the aviso saved is on the screens now", () => {
    assert.equal(noticeOnAir({ communication: { item: { id: "p1" } } }, "p1"), true);
    assert.equal(noticeOnAir({ communication: { item: { id: "p1" }, playlist: [{ id: "p1" }, { id: "p2" }] } }, "p2"), true);
    assert.equal(noticeOnAir({ communication: { item: { id: "p1" } } }, "p2"), false);
    assert.equal(noticeOnAir({ content: {} }, "p1"), false);
    assert.equal(noticeOnAir(null, "p1"), false);
});
