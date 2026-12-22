import test from "node:test";
import assert from "node:assert/strict";
import {
    takesOf, hasTakes, defaultTake, takeFor, filesOfMedia, mediaOfFile, withTake, takeLabel, takesCount, takesTip,
    semitonesBetween, contentInKey, songForTake, guessTake, addTake, setTake, setDefaultTake, removeTake, TAKE_KEYS, takesHere, settledTakes,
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

test("takesHere: whether each version's file is here, whatever else is in the list (DEZ-152)", () => {
    const none = new Set();
    assert.equal(takesHere(plain, {}, none), null);
    assert.equal(takesHere(row, undefined, none), null, "nothing known yet: the row's own");
    const info = { [G.file_url]: { exists: true, size: 5 }, [A.file_url]: { exists: false, size: 0 } };
    assert.deepEqual(takesHere(row, info, new Set([Ano.file_url])), [{ ...G, missing: false, size: 5 }, { ...A, missing: true, size: 0 }, { ...Ano, missing: true, syncing: true }]);
    for (const takes of [[null, G], ["x", G, {}, { id: "sem" }]]) assert.deepEqual(takesHere({ ...row, takes }, info, none), [{ ...G, missing: false, size: 5 }], JSON.stringify(takes));
    for (const takes of ["x", { a: 1 }, 5, [null]]) assert.equal(takesHere({ ...row, takes }, info, none), null);
});

test("a row whose file was changed by a KERYX that knows no versions: its default is that file (DEZ-421)", () => {
    const novo = "keryx-media://novo.mp3";
    // 0.2.37's Localizar… writes only the row's file; the list still names the old one, gone.
    const was = { ...row, file_url: novo, missing: false, size: 9, takes: [{ ...G, missing: true, size: 0 }, A, Ano] };
    assert.equal(withTake(was), was, "the row plays its own file");
    assert.deepEqual(defaultTake(was), { ...G, file_url: novo, missing: false, size: 9 }, "the key and the vocals stay");
    const song = songForTake({ id: "s", audio_url: novo }, was);
    assert.equal(song.audio_url, novo);
    assert.equal(song.mediaMissing, false);
    assert.equal(withTake(was, "a2").file_url, Ano.file_url, "the others are what they were");
    assert.deepEqual(filesOfMedia(was), [novo, A.file_url, Ano.file_url]);
    // Any edit keeps the file found, never the lost one.
    const patch = setTake(was, "a", { key: "Bb" });
    assert.equal(patch.file_url, undefined);
    assert.deepEqual(patch.takes, [{ ...G, file_url: novo }, { ...A, key: "Bb" }, Ano]);
    // Nor its name: picked again, the new one is known by its size (mediaRepeats.js, DEZ-154).
    assert.deepEqual(setTake({ ...was, takes: [{ ...G, title: "Santo G" }, { ...A, title: "Santo A" }] }, "a", {}).takes.map((t) => t.title), [undefined, "Santo A"]);
    // Nobody looked at the new file yet: nothing is said of it.
    assert.equal(defaultTake({ ...row, file_url: novo, takes: [{ ...G, missing: true }, A] }).missing, undefined);
    // Its length was never read: the version's stays.
    assert.equal(defaultTake({ ...row, file_url: novo, duration: 0 }).duration, 276);
    // A package's row whose default did not come never gives another version the row's file.
    assert.deepEqual(takesOf({ ...row, take_id: "x", file_url: novo }).map((t) => t.file_url), [G.file_url, A.file_url, Ano.file_url]);
});

test("settledTakes: only the versions with a file, the default among them (DEZ-152)", () => {
    assert.deepEqual(settledTakes(row), { takes: [G, A, Ano], take_id: "g" });
    assert.deepEqual(settledTakes({ ...row, takes: [null, "x", { ...G, missing: true, size: 3 }, A, { ...Ano, file_url: "" }] }), { takes: [G, A], take_id: "g" });
    // The default did not come: the first one left takes its place.
    assert.deepEqual(settledTakes({ ...row, file_url: "", takes: [{ ...G, file_url: "" }, A, Ano] }), { takes: [A, Ano], take_id: "a", file_url: A.file_url, duration: 276 });
    // One left: a plain row on that file.
    assert.deepEqual(settledTakes({ ...row, file_url: "", takes: [{ ...G, file_url: "" }, A] }), { takes: [], take_id: "", file_url: A.file_url, duration: 276 });
    assert.deepEqual(settledTakes({ ...row, takes: [G] }), { takes: [], take_id: "" });
    assert.deepEqual(settledTakes({ ...plain, takes: "x", take_id: "nada" }), { takes: [], take_id: "" });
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
    assert.equal(semitonesBetween("Sol", "A"), 2, "Dó Ré Mi are keys too (audit DEZ-313)");
    assert.equal(semitonesBetween("G", "Verso"), null);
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
    // A key written as Dó Ré Mi moves with the chords; what is not a key is left alone.
    assert.deepEqual(contentInKey({ stage: { song_key: "Sol", chords: "G  C" } }, "A").stage, { song_key: "Lá", chords: "A  D" });
    const odd = { stage: { song_key: "Verso", chords: "G" } };
    assert.equal(contentInKey(odd, "A"), odd);
    // Flats and sharps are the take's key's, and its own spelling wins.
    assert.deepEqual(contentInKey(content, "F").stage.chordedSlides, ["[F]Santo [C/E]pra sempre", null]);
    assert.equal(contentInKey(content, "F").stage.chords, "F  C  Dm  Bb");
    assert.deepEqual(["C#", "Db"].map((k) => contentInKey({ stage: { song_key: "C", chords: "C  F  Am" } }, k).stage), [{ song_key: "C#", chords: "C#  F#  A#m" }, { song_key: "Db", chords: "Db  Gb  Bbm" }]);
});

test("a song plays the take's file, and knows its key", () => {
    const song = { id: "s1", title: "Santo", audio_url: G.file_url, song_key: "G" };
    assert.deepEqual(songForTake(song, row, "a2"), { ...song, audio_url: Ano.file_url, playKey: "A", take: "a2" });
    assert.deepEqual(songForTake(song, row), { ...song, audio_url: G.file_url, playKey: "G" });
    const gone = songForTake(song, { ...row, takes: [G, A, { ...Ano, missing: true, syncing: false }] }, "a2");
    assert.equal(gone.mediaMissing, true);
    assert.equal(songForTake(song, null, "a2"), song);
});

test("a file's name suggests its key and its backing vocals", () => {
    assert.deepEqual(guessTake("Santo Pra Sempre - A - sem back.mp3"), { key: "A", vocal: "noback" });
    assert.deepEqual(guessTake("Santo Pra Sempre (Tom Bb) com back.wav"), { key: "Bb", vocal: "back" });
    assert.deepEqual(guessTake("Santo_G.mp3"), { key: "G", vocal: "" });
    assert.deepEqual(guessTake("Santo Pra Sempre · C · com back"), { key: "C", vocal: "back" }, "as Separar versão names a row");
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

// ---- What the screens ask (V1–V4) ----
import { canHaveTakes, takesSummary, takeChoice, itemTakes, joinRows, joinTakes, joinSongs, canJoin, splitTake } from "./mediaTakes.js";

test("only a video or an audio file of the computer holds versions", () => {
    assert.equal(canHaveTakes({ type: "audio", file_url: "keryx-media://a.mp3" }), true);
    assert.equal(canHaveTakes({ type: "video", file_url: "https://youtu.be/abc" }), false);
    assert.equal(canHaveTakes({ type: "image", file_url: "keryx-media://a.jpg" }), false);
    assert.equal(canHaveTakes({ type: "video", file_url: "keryx-media://a.mp4", category: "background" }), false);
});

test("the group's summary and a take's choice", () => {
    assert.equal(takesSummary({ file_url: "x" }), "um arquivo só");
    assert.equal(takesSummary(row), "3 versões · padrão G · com back");
    assert.equal(takeChoice(Ano, false), "A · sem back");
    assert.equal(takeChoice(G, true), "Padrão · G · com back");
    assert.equal(takeChoice({ file_url: "x" }, false), "sem tom");
});

test("the first version added names the row's own file too", () => {
    const one = { id: "m", type: "audio", file_url: "keryx-media://g.mp3", duration: 200 };
    const p = addTake(one, { file_url: "keryx-media://a.mp3", key: "A", vocal: "noback", duration: 201 }, { key: "G", vocal: "back" });
    assert.deepEqual(p.takes.map((t) => [t.key, t.vocal, t.file_url]), [["G", "back", "keryx-media://g.mp3"], ["A", "noback", "keryx-media://a.mp3"]]);
    assert.equal(p.take_id, p.takes[0].id);
    assert.equal(p.file_url, undefined, "the row's own file stays the default");
    // A row that already has takes keeps what it says.
    const again = addTake({ ...one, ...p }, { file_url: "keryx-media://b.mp3", key: "B" }, { key: "C" });
    assert.equal(again.takes[0].key, "G");
});

test("a Setlist item's versions: its media row's, or its song's playback's", () => {
    const media = [row, { id: "m1", type: "audio", file_url: "keryx-media://um.mp3" }];
    const songs = [{ id: "s1", audio_url: A.file_url }, { id: "s2", audio_url: "keryx-media://um.mp3" }];
    const plain = itemTakes({ type: "AUDIO", contentId: row.id }, { songs, media });
    assert.equal(plain.cur.id, "g");
    assert.equal(plain.own, false);
    const picked = itemTakes({ type: "SONG", contentId: "s1", take_id: "a" }, { songs, media });
    assert.equal(picked.row.id, row.id);
    assert.equal(picked.cur.id, "a");
    assert.equal(picked.own, true);
    assert.deepEqual(itemTakes({ type: "AUDIO", contentId: row.id }, { songs, media: [{ ...row, take_id: "a" }] }).takes.map((t) => t.id), ["a", "g", "a2"], "the default first");
    assert.equal(itemTakes({ type: "SONG", contentId: "s1", take_id: "gone" }, { songs, media }).own, false, "a take that left reads as the default");
    assert.equal(itemTakes({ type: "SONG", contentId: "s2" }, { songs, media }), null, "one file: nothing to choose");
    assert.equal(itemTakes({ type: "TIMER" }, { songs, media }), null);
});

const R1 = { id: "r1", type: "audio", title: "Santo Pra Sempre", file_url: "keryx-media://s-g.mp3", duration: 276, category: "Louvor" };
const R2 = { id: "r2", type: "audio", title: "Santo Pra Sempre - A", file_url: "keryx-media://s-a.mp3", duration: 275 };
const R3 = { id: "r3", type: "audio", title: "Santo Pra Sempre - B sem back", file_url: "keryx-media://s-b.mp3", duration: 274 };

test("Juntar: the dialog's rows, the main first, the key and vocals read from the names", () => {
    const list = joinRows([R1, R2, R3], "r2");
    assert.deepEqual(list.map((x) => [x.rowId, x.key, x.vocal]), [["r2", "A", ""], ["r1", "", ""], ["r3", "B", "noback"]]);
    assert.equal(canJoin([R1, R2]), true);
    assert.equal(canJoin([R1]), false);
    assert.equal(canJoin([R1, { ...R2, type: "video" }]), false);
    assert.equal(canJoin([R1, { ...R2, missing: true }]), false);
});

test("Juntar: the files become takes of the main row, whose own file stays the default", () => {
    const { patch, remove, moves } = joinTakes([R1, R2, R3], "r1", { [R1.file_url]: { key: "G", vocal: "back" }, [R2.file_url]: { key: "A", vocal: "back" }, [R3.file_url]: { key: "B", vocal: "noback" } });
    assert.deepEqual(patch.takes.map((t) => [t.key, t.vocal, t.file_url, t.duration]), [["G", "back", R1.file_url, 276], ["A", "back", R2.file_url, 275], ["B", "noback", R3.file_url, 274]]);
    assert.equal(patch.take_id, patch.takes[0].id);
    assert.equal(patch.file_url, undefined);
    assert.deepEqual(remove, ["r2", "r3"]);
    assert.equal(moves.r2[""], patch.takes[1].id, "an item on the other row goes on playing its file");
    assert.equal(moves.r3[""], patch.takes[2].id);
    assert.equal(joinTakes([R1], "r1"), null);
});

test("Juntar: a row that already has versions brings them all, and its items keep their take", () => {
    const { patch, moves } = joinTakes([R1, row], "r1");
    assert.equal(patch.takes.length, 4);
    assert.equal(patch.take_id, patch.takes[0].id);
    const byFile = Object.fromEntries(patch.takes.map((t) => [t.file_url, t.id]));
    assert.equal(moves[row.id].a, byFile[A.file_url]);
    assert.equal(moves[row.id][""], byFile[G.file_url], "its default");
    // Into a row with versions: its own ids stay, so its items do too.
    const into = joinTakes([row, R1], row.id);
    assert.deepEqual(into.patch.takes.slice(0, 3).map((t) => t.id), ["g", "a", "a2"]);
    assert.equal(into.patch.take_id, "g");
});

test("Juntar: with a lyric on the main row, a lyric on another is left with no playback", () => {
    const sMain = { id: "s1", audio_url: R1.file_url };
    const sOther = { id: "s2", audio_url: R2.file_url };
    assert.deepEqual(joinSongs([R1, R2], "r1", [sMain, sOther]), { keep: [sMain], lose: [sOther] });
    // The main row has none: the other's lyric becomes the row's.
    assert.deepEqual(joinSongs([R1, R2], "r1", [sOther]), { keep: [sOther], lose: [] });
    assert.deepEqual(joinSongs([R1, R2], "r1", []), { keep: [], lose: [] });
});

// The file's name is what tells it from a new one when it is picked again
// (mediaRepeats.js): a joined row's went with the row (DEZ-154).
test("each version keeps its file's name: added, joined, located, and as the default changes", () => {
    const one = { id: "m", title: "Santo G", type: "audio", file_url: "keryx-media://g.mp3", duration: 200 };
    const added = { ...one, ...addTake(one, { file_url: "keryx-media://a.mp3", key: "A", title: "Santo A" }) };
    assert.deepEqual(added.takes.map((t) => t.title), ["Santo G", "Santo A"]);
    const [, second] = added.takes;
    assert.deepEqual(setDefaultTake(added, second.id).takes.map((t) => t.title), ["Santo G", "Santo A"]);
    assert.equal(setTake(added, second.id, { file_url: "keryx-media://b.mp3", title: "Santo A novo" }).takes[1].title, "Santo A novo");
    assert.equal(setTake(added, second.id, { key: "Bb" }).takes[1].title, "Santo A");
    // Joined: each row's name; one that already had versions brings theirs, and its own for the default saved with none.
    const old = { id: "o", title: "Santo antigo", type: "audio", file_url: "keryx-media://d.mp3", take_id: "d", takes: [{ id: "c", key: "C", file_url: "keryx-media://c.mp3" }, { id: "d", key: "D", file_url: "keryx-media://d.mp3" }] };
    assert.deepEqual(joinTakes([one, R2, added, old], "m").patch.takes.map((t) => t.title), ["Santo G", R2.title, "Santo A", undefined, "Santo antigo"]);
});

test("Separar versão: the take becomes a row of its own and leaves the first", () => {
    const { patch, row: made } = splitTake(row, "a");
    assert.equal(patch.takes.length, 2);
    assert.equal(patch.take_id, "g");
    assert.deepEqual(made, { title: "Santo Pra Sempre · A · com back", type: "audio", file_url: A.file_url, duration: 276, category: "Outros" });
    assert.equal(splitTake({ ...row, takes: [] }, "a"), null);
    assert.equal(splitTake(row, "nope"), null);
});
