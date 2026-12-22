import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { editsInWindow, cutsHere, editorTitle, savedWord, linkedSong, cutFor, cutPatch, sharedCutChanges, editSummary, cutSummary, fileOver, fileQuestion, mediaChanges, timelineStamp } from "./mediaEdit.js";
import { pickDraft, draftPrefix } from "./draftRecovery.js";

const require = createRequire(import.meta.url);
const { createStore } = require("../../../electron/db/store.cjs");
const schema = require("../../../electron/db/schema.json");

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

// Editar vídeo over the real store: a file, the lyric linked and one more on it.
const lyrics = "Um\n\nDois\n\nTrês";
const slides = ["Um", "Dois", "Três"].map((text) => ({ text }));
const page = () => {
    const store = createStore({ file: ":memory:", schema, log: () => {} });
    const call = (entity, op, ...args) => store.call(entity, op, args);
    const row = call("Media", "create", { type: "video", title: "Clipe", category: "Louvor", file_url: "keryx-media://a.mp4", duration: 200 });
    const song = call("Song", "create", { title: "Hino", lyrics, slides, audio_url: row.file_url });
    const other = call("Song", "create", { title: "Hino (coro)", lyrics, slides, audio_url: row.file_url });
    const asked = [];
    const save = async ({ yes = true, fail = null, ...what } = {}) => {
        const rows = await mediaChanges({
            row, cut: {}, others: [other],
            read: { media: async (id) => call("Media", "get", id), song: async (id) => { if (fail) throw fail; return call("Song", "get", id); } },
            overwrite: async (file, clash) => { asked.push(clash); return yes; },
            ...what,
        });
        return rows && call("Media", "saveTimeline", rows);
    };
    const linked = () => ({ opened: song, fresh: call("Song", "get", song.id) });
    return { store, row, song, other, asked, save, linked, media: () => call("Media", "get", row.id), songNow: (id = song.id) => call("Song", "get", id), there: (patch) => call("Media", "update", row.id, patch), drop: (id) => call("Song", "delete", id) };
};
const marked = { cut: { start: 3, end: 180, endFade: 3, marksDirty: true }, marks: [4, 60, 120] };

test("the file renamed on another computer: the cut and the marks are saved over it, nobody asked (DEZ-278)", async () => {
    const it = page();
    it.there({ title: "Clipe final", category: "Testemunho" });
    assert.ok(await it.save({ ...marked, linked: it.linked() }));
    assert.deepEqual([it.media().title, it.media().category, Number(it.media().start_at), Number(it.media().end_at)], ["Clipe final", "Testemunho", 3, 180]);
    assert.deepEqual(it.songNow().slides.map((x) => x.start), [4, 60, 120]);
    assert.equal(Number(it.songNow(it.other.id).end_at), 180, "the other lyric follows the file's cut");
    assert.deepEqual(it.asked, []);
});

test("only the information changed here (a YouTube link's page): the name given elsewhere stays, the cut is not touched", async () => {
    const it = page();
    const was = it.there({ start_at: 3, end_at: 180, end_fade: 5 });
    it.there({ title: "Clipe final" });
    assert.ok(await it.save({ row: was, info: { description: "Do culto de domingo" }, cut: cutFor(was), others: [] }));
    assert.deepEqual([it.media().title, it.media().description, Number(it.media().start_at), Number(it.media().end_at), Number(it.media().end_fade)], ["Clipe final", "Do culto de domingo", 3, 180, 5]);
    assert.deepEqual(it.asked, []);
});

test("the same field changed on both sides asks; a no writes nothing", async () => {
    const it = page();
    it.there({ title: "Clipe final", end_at: 150 });
    assert.equal(await it.save({ ...marked, linked: it.linked(), yes: false }), null);
    assert.equal(Number(it.media().end_at), 150);
    assert.ok(await it.save({ ...marked, linked: it.linked() }));
    assert.deepEqual([it.media().title, Number(it.media().end_at)], ["Clipe final", 180]);
    assert.deepEqual(it.asked, ["fields", "fields"]);
    assert.equal(fileOver(it.row, { ...it.row, title: "B" }, { title: "C" }).clash, "fields");
    assert.equal(fileOver(it.row, { ...it.row, title: "C" }, { title: "C" }).clash, "", "the same name on both sides");
});

test("a cut made elsewhere stays when only the name or the marks changed here", async () => {
    const it = page();
    it.there({ start_at: 7, end_at: 150 });
    assert.ok(await it.save({ info: { title: "Clipe final" }, cut: { start: null, end: null, endFade: null, marksDirty: true }, marks: [8, 60, 120], linked: it.linked() }));
    assert.deepEqual([it.media().title, Number(it.media().start_at), Number(it.media().end_at)], ["Clipe final", 7, 150]);
    assert.deepEqual([Number(it.songNow().start_at), Number(it.songNow().end_at)], [7, 150], "the lyric follows the file's");
    assert.deepEqual(it.asked, []);
});

test("another file in the row's place: the marks and the cut ask, a name does not", async () => {
    const it = page();
    it.there({ file_url: "keryx-media://b.mp4" });
    assert.ok(await it.save({ info: { title: "Clipe final" } }));
    assert.deepEqual([it.media().title, it.media().file_url, it.asked.length], ["Clipe final", "keryx-media://b.mp4", 0]);
    assert.equal(await it.save({ ...marked, linked: it.linked(), yes: false }), null);
    assert.deepEqual(it.asked, ["file"]);
    assert.match(fileQuestion({ title: "Clipe" }, "file").text, /toca outro arquivo agora/);
    assert.equal(fileQuestion({ title: "Clipe" }, "fields").title, "O arquivo mudou em outro lugar");
});

test("a song taken off the file and deleted meanwhile is left out; any other error stops the save (DEZ-424)", async () => {
    const it = page();
    it.drop(it.other.id);
    assert.ok(await it.save({ ...marked, removed: [it.other.id], linked: it.linked() }));
    assert.equal(Number(it.media().start_at), 3);
    assert.deepEqual(it.songNow().slides.map((x) => x.start), [4, 60, 120]);
    await assert.rejects(it.save({ ...marked, removed: [it.other.id], fail: new Error("disco cheio") }), /disco cheio/);
    // Still there: it stops using the file.
    const two = page();
    assert.ok(await two.save({ removed: [two.other.id], others: [] }));
    assert.equal(two.songNow(two.other.id).audio_url, "");
});

test("a timeline draft is offered back after Trocar…: the stamp is the file the page opened on (DEZ-139)", () => {
    const { row } = page();
    const opened = timelineStamp(row.file_url, "rev1");
    const draft = [`${draftPrefix("timeline:media:1:2")}w1`, JSON.stringify({ stamp: opened, data: { media: "keryx-media://final.mp4" }, at: 1000 })];
    const offer = (stamp) => pickDraft([draft], { prefix: draftPrefix("timeline:media:1:2"), own: "", stamp, now: 2000 }).offer;
    assert.equal(offer(timelineStamp({ ...row, title: "Renomeado" }.file_url, "rev1"))?.data.media, "keryx-media://final.mp4");
    assert.equal(offer(timelineStamp("keryx-media://final.mp4", "rev1")), null, "the file is another one now");
    assert.equal(offer(timelineStamp(row.file_url, "rev2")), null, "the lyrics are other ones");
});
