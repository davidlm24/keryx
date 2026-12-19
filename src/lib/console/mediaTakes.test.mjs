import test from "node:test";
import assert from "node:assert/strict";
import {
    takesOf, hasTakes, defaultTake, takeFor, filesOfMedia, mediaOfFile, withTake, takeLabel, takesCount, takesTip,
    semitonesBetween, contentInKey, songForTake, guessTake, addTake, setTake, setDefaultTake, removeTake, TAKE_KEYS,
} from "./mediaTakes.js";

const G = { id: "g", key: "G", vocal: "back", file_url: "keryx-media://g.mp3", duration: 276 };
const A = { id: "a", key: "A", vocal: "back", file_url: "keryx-media://a.mp3", duration: 276 };
const Ano = { id: "a2", key: "A", vocal: "noback", file_url: "keryx-media://a-sem.mp3", duration: 275 };
const row = { id: "m1", type: "audio", title: "Santo Pra Sempre", file_url: G.file_url, duration: 276, take_id: "g", takes: [G, A, Ano] };
const plain = { id: "m2", type: "audio", title: "Um arquivo só", file_url: "keryx-media://um.mp3", duration: 200 };

test("a row with no takes is as it always was", () => {
    assert.deepEqual(takesOf(plain), []);
    assert.equal(hasTakes(plain), false);
    assert.equal(defaultTake(plain), null);
    assert.equal(withTake(plain, "x"), plain);
    assert.deepEqual(filesOfMedia(plain), ["keryx-media://um.mp3"]);
    assert.equal(takesCount(plain), "");
    assert.deepEqual(songForTake({ id: "s", audio_url: "x" }, plain), { id: "s", audio_url: "x" });
});

test("the default plays unless a Setlist item picked another", () => {
    assert.equal(hasTakes(row), true);
    assert.equal(defaultTake(row).id, "g");
    assert.equal(takeFor(row).id, "g");
    assert.equal(takeFor(row, "a2").id, "a2");
    assert.equal(takeFor(row, "gone").id, "g", "a take that left the row falls back to the default");
    assert.equal(defaultTake({ ...row, take_id: "" }).id, "g", "no take_id: the one whose file is the row's");
    assert.equal(withTake(row), row, "the default is the row itself");
    const other = withTake(row, "a2");
    assert.equal(other.file_url, Ano.file_url);
    assert.equal(other.duration, 275);
    assert.equal(other.id, "m1", "still the same Media row (its cut, its lyric)");
    assert.equal(other.take, "a2");
});

test("a take whose file is not here is missing, whatever the default's", () => {
    const here = { ...row, missing: false, takes: [G, A, { ...Ano, missing: true }] };
    assert.equal(withTake(here, "a2").missing, true);
    assert.equal(withTake({ ...row, missing: true, takes: [G, { ...A, missing: false }, Ano] }, "a").missing, false);
});

test("every file of the row finds the row", () => {
    assert.deepEqual(filesOfMedia(row), [G.file_url, A.file_url, Ano.file_url]);
    assert.equal(mediaOfFile([plain, row], Ano.file_url), row);
    assert.equal(mediaOfFile([plain, row], plain.file_url), plain);
    assert.equal(mediaOfFile([plain, row], "keryx-media://outro.mp3"), null);
    assert.equal(mediaOfFile([plain, row], ""), null);
});

test("the words: a take's label, the row's count and its tooltip", () => {
    assert.equal(takeLabel(Ano), "A · sem back");
    assert.equal(takeLabel({ key: "G" }), "G");
    assert.equal(takeLabel({ vocal: "back" }), "com back");
    assert.equal(takeLabel({}), "");
    assert.equal(takesCount(row), "3 versões");
    assert.equal(takesTip(row), "G · com back (padrão) · A · com back · A · sem back");
    assert.equal(TAKE_KEYS.length, 12);
});

test("the distance between two keys, the short way round", () => {
    assert.equal(semitonesBetween("G", "A"), 2);
    assert.equal(semitonesBetween("A", "G"), -2);
    assert.equal(semitonesBetween("G", "G"), 0);
    assert.equal(semitonesBetween("C", "F#"), 6);
    assert.equal(semitonesBetween("C", "G"), -5);
    assert.equal(semitonesBetween("Em", "F#m"), 2, "a minor key by its root");
    assert.equal(semitonesBetween("Bb", "C"), 2);
    assert.equal(semitonesBetween("", "A"), null);
    assert.equal(semitonesBetween("G", "Sol"), null);
});

test("the Palco gets the take's key and the chords transposed; slides and marks stay", () => {
    const content = { slides: [{ text: "Santo", start: 12 }], follow: { url: "x" }, stage: { song_key: "G", bpm: 72, chords: "G  D  Em  C", chordedSlides: ["[G]Santo [D/F#]pra sempre", null] } };
    const inA = contentInKey(content, "A");
    assert.equal(inA.stage.song_key, "A");
    assert.equal(inA.stage.chords, "A  E  F#m  D");
    assert.deepEqual(inA.stage.chordedSlides, ["[A]Santo [E/G#]pra sempre", null]);
    assert.equal(inA.stage.bpm, 72);
    assert.equal(inA.slides, content.slides, "the take keeps the recording's time");
    assert.equal(contentInKey(content, "G"), content, "the song's own key: nothing changes");
    assert.equal(contentInKey(content, ""), content);
    // A song with no key of its own: only the take's key is shown.
    const noKey = { stage: { song_key: "", chords: "G  D" } };
    assert.deepEqual(contentInKey(noKey, "A").stage, { song_key: "A", chords: "G  D" });
    // A key the song writes in words is left alone.
    const odd = { stage: { song_key: "Sol", chords: "G" } };
    assert.equal(contentInKey(odd, "A"), odd);
});

test("a song plays the take's file, and knows its key", () => {
    const song = { id: "s1", title: "Santo", audio_url: G.file_url, song_key: "G" };
    assert.deepEqual(songForTake(song, row, "a2"), { ...song, audio_url: Ano.file_url, playKey: "A" });
    assert.deepEqual(songForTake(song, row), { ...song, audio_url: G.file_url, playKey: "G" });
    const gone = songForTake(song, { ...row, takes: [G, A, { ...Ano, missing: true, syncing: false }] }, "a2");
    assert.equal(gone.mediaMissing, true);
    assert.equal(songForTake(song, null, "a2"), song);
});

test("a file's name suggests its key and its backing vocals", () => {
    assert.deepEqual(guessTake("Santo Pra Sempre - A - sem back.mp3"), { key: "A", vocal: "noback" });
    assert.deepEqual(guessTake("Santo Pra Sempre (Tom Bb) com back.wav"), { key: "Bb", vocal: "back" });
    assert.deepEqual(guessTake("Santo_G.mp3"), { key: "G", vocal: "" });
    assert.deepEqual(guessTake("Santo [F#m].mp3"), { key: "F#", vocal: "" });
    assert.deepEqual(guessTake("Santo tom de D.mp3"), { key: "D", vocal: "" });
    assert.deepEqual(guessTake("Santo playback sem vocal.mp3"), { key: "", vocal: "noback" });
    // Never a word of the title: "A Ele a Glória" is not in A, a playback is not "com back".
    assert.deepEqual(guessTake("A Ele a Glória.mp3"), { key: "", vocal: "" });
    assert.deepEqual(guessTake("Grande é o Senhor playback.mp3"), { key: "", vocal: "" });
    assert.deepEqual(guessTake(""), { key: "", vocal: "" });
});

test("adding a take to a row with one file makes that file the first, default take", () => {
    const patch = addTake(plain, { file_url: "keryx-media://dois.mp3", key: "A", vocal: "noback", duration: 201 });
    assert.equal(patch.takes.length, 2);
    assert.equal(patch.takes[0].file_url, plain.file_url);
    assert.equal(patch.take_id, patch.takes[0].id);
    assert.equal(patch.file_url, undefined, "the row's file stays the default's");
    assert.deepEqual({ ...patch.takes[1], id: "" }, { id: "", key: "A", vocal: "noback", file_url: "keryx-media://dois.mp3", duration: 201 });
    assert.equal(addTake(row, { file_url: A.file_url }), null, "a file already in the row is not added twice");
    assert.equal(addTake(row, { file_url: "" }), null);
    assert.equal(addTake(row, { file_url: "keryx-media://b.mp3", key: "B" }).takes.length, 4);
});

test("the default changes the row's file with it; the rest of the row stays", () => {
    const patch = setDefaultTake(row, "a2");
    assert.equal(patch.take_id, "a2");
    assert.equal(patch.file_url, Ano.file_url);
    assert.equal(patch.duration, 275);
    assert.equal(setDefaultTake(row, "g").file_url, undefined, "the same default: no file written");
    const keyed = setTake(row, "a", { key: "Bb", vocal: "noback" });
    assert.deepEqual(keyed.takes[1], { ...A, key: "Bb", vocal: "noback" });
    assert.equal(keyed.take_id, "g");
    // Localizar… on a take: its file changes, its id stays; on the default, the row's file follows.
    assert.equal(setTake(row, "g", { file_url: "keryx-media://g2.mp3" }).file_url, "keryx-media://g2.mp3");
});

test("taking a take out: the default hands its place on, and one file left is a plain row", () => {
    const noDef = removeTake(row, "g");
    assert.equal(noDef.takes.length, 2);
    assert.equal(noDef.take_id, "a");
    assert.equal(noDef.file_url, A.file_url);
    const other = removeTake(row, "a2");
    assert.equal(other.take_id, "g");
    assert.equal(other.file_url, undefined);
    const two = { ...row, takes: [G, A] };
    assert.deepEqual(removeTake(two, "a"), { takes: [], take_id: "" });
    assert.deepEqual(removeTake(two, "g"), { takes: [], take_id: "", file_url: A.file_url, duration: 276 });
});
