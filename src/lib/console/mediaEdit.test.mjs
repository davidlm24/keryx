import test from "node:test";
import assert from "node:assert/strict";
import { editsInWindow, cutsHere, editorTitle, savedWord, linkedSong, cutFor, cutPatch, sharedCutChanges, editSummary, cutSummary } from "./mediaEdit.js";

const clip = { id: "m1", type: "video", title: "Abertura", file_url: "http://x/media/abertura.mp4", duration: 238 };
const songs = [
    { id: "a", title: "Óleo de alegria", audio_url: "" },
    { id: "b", title: "Hino de exemplo", audio_url: clip.file_url },
    { id: "c", title: "Aleluia", audio_url: clip.file_url },
];

test("Editar opens the window for a video or an audio; a picture or a PDF still goes to the Mídia", () => {
    assert.equal(editsInWindow(clip), true);
    assert.equal(editsInWindow({ type: "audio", file_url: "a.mp3" }), true);
    assert.equal(editsInWindow({ type: "video", file_url: "https://youtu.be/aBcDeFgHiJk" }), true, "a link: only its information");
    assert.equal(editsInWindow({ type: "image", file_url: "a.png" }), false);
    assert.equal(editsInWindow({ type: "pdf", file_url: "a.pdf" }), false);
    assert.equal(editsInWindow({ type: "video", category: "background", file_url: "b.mp4" }), false);
    assert.equal(editsInWindow(null), false);
    assert.equal(cutsHere(clip), true);
    assert.equal(cutsHere({ type: "video", file_url: "https://youtu.be/aBcDeFgHiJk" }), false, "a link is not cut nor synced");
});

test("the window's title and its saved word follow the kind", () => {
    assert.equal(editorTitle(clip), "Editar vídeo");
    assert.equal(editorTitle({ type: "audio" }), "Editar áudio");
    assert.equal(savedWord(clip), "Vídeo salvo.");
    assert.equal(savedWord({ type: "audio" }), "Áudio salvo.");
});

test("the lyric it opens with: the one asked for, else the first that uses the file", () => {
    assert.equal(linkedSong(clip, songs)?.id, "c", "by title: Aleluia before Hino");
    assert.equal(linkedSong(clip, songs, "a")?.id, "a", "the one asked for, even before it uses the file");
    assert.equal(linkedSong(clip, songs, "zz")?.id, "c", "an id that is gone falls back");
    assert.equal(linkedSong({ ...clip, file_url: "http://x/other.mp4" }, songs), null);
});

test("a video has one cut, the file's; a file with none takes the lyric's", () => {
    assert.deepEqual(cutFor({ ...clip, start_at: "3", end_at: "222", end_fade: "2" }, { start_at: 9, end_at: 100 }), { start: 3, end: 222, endFade: 2, adopted: false });
    assert.deepEqual(cutFor(clip, { start_at: "4.5", end_at: "200", end_fade: 0 }), { start: 4.5, end: 200, endFade: 0, adopted: true });
    assert.deepEqual(cutFor(clip, { start_at: null, end_at: "" }), { start: null, end: null, endFade: null, adopted: false });
    assert.deepEqual(cutFor(clip, null), { start: null, end: null, endFade: null, adopted: false });
    assert.equal(cutFor({ ...clip, end_at: 100 }, { start_at: 5 }).start, null, "a file with a Fim keeps its own, whole");
});

test("Salvar writes only what differs from the row", () => {
    assert.deepEqual(cutPatch(clip, { start: 3, end: 222, endFade: 3 }), { start_at: 3, end_at: 222 }, "the default fade is not written");
    assert.deepEqual(cutPatch(clip, { start: 3, end: 222, endFade: 1.5 }), { start_at: 3, end_at: 222, end_fade: 1.5 });
    assert.deepEqual(cutPatch({ ...clip, start_at: "3", end_at: "222" }, { start: 3, end: 222, endFade: 3 }), {});
    assert.deepEqual(cutPatch({ ...clip, start_at: "3", end_at: "222" }, { start: null, end: null, endFade: 3 }), { start_at: null, end_at: null });
    assert.deepEqual(cutPatch(clip, { start: 0, end: null }), {}, "0 is the file's start");
    // The lyric linked follows the same points.
    assert.deepEqual(cutPatch({ id: "b", start_at: 9, end_at: 100, end_fade: 2 }, { start: 3, end: 222, endFade: 2 }), { start_at: 3, end_at: 222 });
});

test("the Mídia's line under Editar says the cut and the lyric", () => {
    assert.equal(editSummary({ ...clip, start_at: 3, end_at: 222 }, songs), "Começa em 0:03 · termina em 3:42 · fade 3 s · letra: Aleluia e mais 1");
    assert.equal(editSummary(clip, [songs[0]]), "Toca inteiro · sem letra");
    assert.equal(editSummary(clip, [songs[1]]), "Toca inteiro · letra: Hino de exemplo");
});

test("the Corte group's line while closed", () => {
    const fmt = (v) => `${Math.floor(v / 60)}:${String(Math.floor(v % 60)).padStart(2, "0")}`;
    assert.equal(cutSummary({ start: 3, end: 222, endFade: 3 }, fmt), "começa em 0:03 · termina em 3:42 · fade 3 s");
    assert.equal(cutSummary({ start: null, end: 222, endFade: 0 }, fmt), "termina em 3:42 · corte");
    assert.equal(cutSummary({}, fmt), "toca inteiro");
});

test("clearing a file cut clears the legacy values in every linked version without editing marks", () => {
    const versions = [{ id: "s", updated_date: "saved", start_at: "4", end_at: "50", playback_mode: "sound", line_starts: [5] }, { id: "b" }];
    assert.deepEqual(sharedCutChanges(versions, { start: null, end: null }), [
        { entity: "Song", id: "s", stamp: "saved", patch: { start_at: null, end_at: null } },
    ]);
});
