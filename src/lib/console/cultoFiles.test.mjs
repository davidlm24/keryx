import test from "node:test";
import assert from "node:assert/strict";
import { isLocalMedia, fileState, blockWord, setlistFiles, goneItems, goneSay, goneNote, itemWarn, markLost, lostBetween, askedWhile, comingFiles } from "./cultoFiles.js";
import { neighbours } from "./setlist.js";
import { nextPlayable } from "./autoplay.js";

const base = "http://127.0.0.1:7700/media/";

test("a file of this computer, in the store's form and in the pages'", () => {
    for (const url of ["keryx-media://hino.mp3", `${base}hino.mp3`, "http://localhost:5173/media/hino.mp3"]) assert.equal(isLocalMedia(url), true, url);
    for (const url of ["", null, `${base}bundled/fundo.jpg`, "keryx-media://bundled/x.jpg", "https://www.youtube.com/watch?v=dQw4w9WgXcQ", "https://site.org/media/a.mp3", base]) assert.equal(isLocalMedia(url), false, String(url));
});

test("what each file is", () => {
    const yt = { id: "y", type: "video", file_url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ" };
    assert.equal(fileState({ id: "a", file_url: `${base}a.mp4`, missing: false }), "here");
    assert.equal(fileState({ id: "a", file_url: `${base}a.mp4`, missing: true }), "missing");
    assert.equal(fileState({ id: "a", file_url: `${base}a.mp4`, missing: true, syncing: true }), "syncing");
    assert.equal(fileState(yt), "online");
    assert.equal(fileState({ ...yt, youtube_state: "blocked" }), "refused");
    assert.equal(fileState({ id: "p", type: "powerpoint", file_url: `${base}a.pptx`, missing: false }), "blocked");
    assert.equal(fileState({ id: "p", type: "pdf", file_url: `${base}a.pdf`, missing: false }), "blocked");
    assert.equal(fileState({ id: "p", type: "pdf", file_url: `${base}a.pdf`, missing: false, pages: [{ url: `${base}p1.webp` }] }), "here");
    assert.equal(fileState({ file_url: `${base}a.mp3` }), "unknown", "no row and not looked at: neither here nor gone");
    assert.equal(blockWord({ ...yt, youtube_state: "blocked" }), "o dono não deixa tocar fora do YouTube");
    assert.equal(blockWord({ type: "powerpoint" }), "PowerPoint: salve como PDF");
    assert.equal(blockWord({ type: "video", file_url: `${base}a.mp4` }), "");
});

test("the Setlist's files are the ones its items play: the version picked, not the default (DEZ-151)", () => {
    const row = { id: "m1", type: "audio", title: "Santo", file_url: `${base}g.mp3`, take_id: "g", missing: false, takes: [
        { id: "g", key: "G", file_url: `${base}g.mp3`, missing: false }, { id: "a", key: "A", file_url: `${base}a.mp3`, missing: true, syncing: true }] };
    const songs = [{ id: "s1", title: "Santo", audio_url: `${base}g.mp3` }];
    const list = setlistFiles([
        { type: "SONG", contentId: "s1", title: "Santo", take_id: "a" },
        { type: "SONG", contentId: "s1", title: "Santo" },
        { type: "AUDIO", contentId: "m1", title: "Santo", take_id: "a" },
        { type: "audio", contentId: "m1", title: "Santo", enabled: false },
        { type: "SECTION", title: "Louvor" },
        { type: "VIDEO", contentId: "sumiu", title: "Vinheta" },
    ], { media: [row], songs });
    assert.deepEqual(list.map((f) => [f.what, f.row?.file_url || null, f.state]), [
        ["Playback", `${base}a.mp3`, "syncing"], ["Playback", `${base}g.mp3`, "here"], ["Arquivo", `${base}a.mp3`, "syncing"], ["Arquivo", null, "gone"],
    ]);
    // The other way round: the default is gone, the version picked is here.
    const other = { ...row, missing: true, takes: [{ ...row.takes[0], missing: true }, { ...row.takes[1], missing: false, syncing: false }] };
    assert.equal(setlistFiles([{ type: "SONG", contentId: "s1", take_id: "a" }], { media: [other], songs })[0].state, "here");
});

test("a playback with no row in the Mídia: not looked at yet, here, gone", () => {
    const state = (mediaMissing) => setlistFiles([{ type: "SONG", contentId: "s" }], { songs: [{ id: "s", audio_url: `${base}hino.mp3`, mediaMissing }] })[0].state;
    assert.deepEqual([state(undefined), state(false), state(true)], ["unknown", "here", "missing"]);
    assert.equal(setlistFiles([{ type: "SONG", contentId: "s" }], { songs: [{ id: "s", audio_url: "https://youtu.be/dQw4w9WgXcQ" }] })[0].state, "online");
    assert.deepEqual(setlistFiles([{ type: "SONG", contentId: "s" }, { type: "SONG", contentId: "x" }], { songs: [{ id: "s" }] }), [], "no media, no file");
});

test("a Setlist item whose content was deleted, judged only by a list that was really read (DEZ-372)", () => {
    const items = [
        { type: "SONG", contentId: "s1", title: "Hino" }, { type: "SONG", contentId: "sumiu", title: "Jardim" },
        { type: "ANNOUNCEMENT", contentId: "p9", title: "Retiro" }, { type: "MATERIAL", contentId: "x9", title: "Lição" },
        { type: "VIDEO", contentId: "m9", title: "Vinheta" }, { type: "BIBLE", contentId: "b9", title: "João 3" },
        { type: "TIMER", title: "Timer" }, { type: "ANNOUNCEMENT", title: "Sem linha" },
    ];
    const lists = { songs: [{ id: "s1" }], pieces: [], materials: [], media: [] };
    const read = { songs: true, pieces: true, materials: true, media: true };
    assert.deepEqual(goneItems(items, { ...lists, read }).map((it) => it.title), ["Jardim", "Retiro", "Lição", "Vinheta"], "a passage is not judged here: no list of them is read");
    assert.deepEqual(goneItems(items, { ...lists, read: { ...read, pieces: false, materials: false } }).map((it) => it.title), ["Jardim", "Vinheta"]);
    assert.deepEqual(goneItems(items, lists), [], "nothing read yet: no false alarm while KERYX opens");
    assert.equal(goneSay(items[1]), "“Jardim” não existe mais no KERYX: troque ou tire o item da setlist.");
    // The Setlist's row says it in its second line too (mark 33).
    assert.equal(itemWarn(markLost(items, { ...lists, read })[1], null), "Não existe mais no KERYX");
    assert.equal(itemWarn(items[0], null), "");
    assert.equal(itemWarn(items[4], { type: "video", file_url: "https://youtu.be/dQw4w9WgXcQ", youtube_state: "blocked" }), "não toca pelo YouTube · Baixar para a Mídia");
    assert.equal(goneNote([]), "");
    assert.equal(goneNote([items[1]]), " “Jardim” não existe mais no KERYX: troque ou tire o item.");
    assert.equal(goneNote([items[1], items[2]]), " “Jardim” e “Retiro” não existem mais no KERYX: troque ou tire os itens.");
});

test("the Setlist walks past an item whose song or file is gone, and says so (DEZ-406)", () => {
    const items = [{ id: "a", type: "SONG", title: "Hino", contentId: "s1" }, { id: "x", type: "VIDEO", title: "Vinheta", contentId: "m9" }, { id: "b", type: "TEXT", title: "Aviso" }, { id: "z", type: "SONG", title: "Jardim", contentId: "s9" }];
    const lists = { songs: [{ id: "s1" }], media: [], pieces: [], materials: [] };
    const read = { songs: true, media: true, pieces: true, materials: true };
    const marked = markLost(items, { ...lists, read });
    assert.deepEqual(marked.map((it) => Boolean(it.lost)), [false, true, false, true]);
    assert.equal(marked[0], items[0]);
    assert.equal(neighbours(marked, "a").next.id, "b");
    assert.equal(neighbours(marked, "b").next, null);
    assert.equal(neighbours(marked, "b").prev.id, "a");
    assert.equal(nextPlayable(marked, "a").id, "b");
    assert.equal(nextPlayable(marked, "b"), null);
    assert.deepEqual(lostBetween(marked, "a", "b").map((it) => it.id), ["x"]);
    assert.deepEqual(lostBetween(marked, "b", null).map((it) => it.id), ["z"], "to the end of the list");
    assert.deepEqual(lostBetween(marked, "x", "b"), []);
    const all = items.filter((it) => it.id !== "x" && it.id !== "z");
    assert.equal(markLost(all, { ...lists, read }), all, "none gone: the same list");
    assert.equal(markLost(items, { ...lists, read: { ...read, songs: false, media: false } }), items, "not read yet: nothing is gone by that");
});

test("a file that left the sync's waiting list is still coming until the disk is asked again", () => {
    const waiting = new Set(["v.mp4", "x.mp4"]);
    const info = askedWhile({ "v.mp4": { exists: false }, "a.mp3": { exists: false }, "b.mp3": { exists: true, size: 9 } }, waiting);
    assert.deepEqual([...comingFiles(info, waiting)].sort(), ["v.mp4", "x.mp4"]);
    // It arrived: the old answer does not make it gone; the new one says it is here.
    assert.deepEqual([...comingFiles(info, new Set())], ["v.mp4"]);
    assert.deepEqual([...comingFiles(askedWhile({ "v.mp4": { exists: true } }, new Set()), new Set())], []);
    // Nothing waiting: nothing changes, and a file really gone stays gone.
    const plain = { "a.mp3": { exists: false } };
    assert.equal(askedWhile(plain, new Set()), plain);
    assert.equal(comingFiles(plain, waiting), waiting);
    assert.equal(comingFiles(undefined, waiting), waiting);
});
