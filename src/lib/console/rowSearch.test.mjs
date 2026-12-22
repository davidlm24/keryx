import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { rowSearch, findSongs, findMedia } from "./rowSearch.js";
import { libraryPage } from "./remote.js";

// Rows that count how many times their lyrics are read (audit PERF-002: every
// letter typed took the chords out of every song again).
function counting(n) {
    const read = { times: 0 };
    const songs = Array.from({ length: n }, (_, i) => ({ id: `s${i}`, title: `Canção ${i}`, artist: "Ministério", get lyrics() { read.times += 1; return `[G]Glória [D/F#]a Deus\nverso ${i}`; } }));
    return { songs, read };
}

test("the lyrics of a song are read once, however many letters are typed (PERF-002)", () => {
    const { songs, read } = counting(20);
    for (const q of ["g", "gl", "glo", "glor", "verso 7"]) findSongs(songs, q);
    assert.equal(read.times, 20, "once a song, not once a letter");
    // A song saved is a new row: only it is read again.
    const next = songs.slice();
    next[3] = { id: "s3", title: "Outra", lyrics: "Aleluia" };
    assert.deepEqual(findSongs(next, "aleluia").map((s) => s.id), ["s3"]);
    assert.equal(read.times, 20);
});

test("no search, no work: the list is the one that came", () => {
    const { songs, read } = counting(5);
    assert.equal(findSongs(songs, ""), songs);
    assert.equal(findSongs(songs, "  "), songs);
    assert.equal(read.times, 0);
});

test("by title, artist or lyrics without the chords, with or without accents and capitals", () => {
    const songs = [
        { id: "a", title: "Glória", artist: "André Valadão", lyrics: "" },
        { id: "b", title: "Santo", artist: null, lyrics: "[G]San[D]to é o Senhor\n// suave" },
        { id: "c", title: "Maranata" },
    ];
    const ids = (q) => findSongs(songs, q).map((s) => s.id);
    assert.deepEqual(ids("gloria"), ["a"]);
    assert.deepEqual(ids("GLÓRIA"), ["a"]);
    assert.deepEqual(ids("valadao"), ["a"]);
    assert.deepEqual(ids("santo e o"), ["b"], "the chords inside the words are out");
    assert.deepEqual(ids("suave"), [], "a note for the musicians is not the lyrics");
    assert.deepEqual(ids("undefined"), []);
    assert.deepEqual(ids("null"), []);
    assert.deepEqual(ids("gloria andre"), [], "one field answers, never the end of one and the start of the next");
    assert.deepEqual(findMedia([{ id: "v", title: "Vídeo", description: "Pregação de domingo" }], "pregacao").map((m) => m.id), ["v"]);
});

test("two searches over the same rows keep their own text", () => {
    const row = { id: "x", title: "Aviso", description: "ensaio" };
    const byTitle = rowSearch((m) => [m.title]);
    assert.equal(findMedia([row], "ensaio").length, 1);
    assert.equal(byTitle([row], "ensaio").length, 0);
});

test("the phone's Biblioteca too: a page with no search reads no lyrics", () => {
    const { songs, read } = counting(30);
    assert.equal(libraryPage({ tab: "songs", songs }).total, 30);
    assert.equal(read.times, 0);
    libraryPage({ tab: "songs", songs, q: "gloria" });
    assert.equal(libraryPage({ tab: "songs", songs, q: "gloria a deus" }).total, 30);
    assert.equal(read.times, 30);
});

test("the Biblioteca searches through it and never waits for the list as it types", () => {
    const src = fs.readFileSync(new URL("../../components/console/Library.jsx", import.meta.url), "utf8");
    assert.match(src, /useDeferredValue\(q\)/);
    assert.doesNotMatch(src, /stripChords/);
});
