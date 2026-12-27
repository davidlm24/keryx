// node --test shared/syncDuplicates.test.mjs   (npm test)
import test from "node:test";
import assert from "node:assert/strict";
import { duplicateSongs, songKey, pairKey, keepPairs, mergePlan, mergeText } from "./syncDuplicates.mjs";
import { isChordToken } from "../src/lib/chords.js";

const song = (id, title, lyrics, updated = "2026-10-01T00:00:00.000Z") => ({ id, title, lyrics, updated_date: updated });

test("the same title and lyrics, whatever the case, accents, punctuation, chords and spacing", () => {
    assert.equal(songKey(song("a", "Grande é o Senhor", "Grande é o Senhor\ne mui digno")), songKey(song("b", "  GRANDE E O SENHOR! ", "[G]Grande é o [D]Senhor,\n\ne mui  digno.")));
    // A chord inside a word, a long part's name: the same song brought in
    // again with its cifra (FUNC-009).
    assert.equal(songKey(song("a", "Santo", "Santo é o Senhor\n\nDigno")), songKey(song("b", "Santo", "[Primeira Parte]\nSan[G]to é o Se[D/F#]nhor[C]\n[Refrão]\n[G]Digno")));
    assert.notEqual(songKey(song("a", "Santo", "Santo, santo")), songKey(song("b", "Santo", "Santo, santo, santo")));
    assert.notEqual(songKey(song("a", "Santo", "x")), songKey(song("b", "Santo Espírito", "x")));
});

test("groups of two or more, newest first; titles alone, empty titles and kept pairs left out", () => {
    const list = [
        song("a1", "Grande é o Senhor", "letra", "2026-09-01T00:00:00.000Z"),
        song("a2", "Grande e o senhor", "Letra.", "2026-10-12T00:00:00.000Z"),
        song("b1", "Aleluia", "uma"),
        song("b2", "Aleluia", "outra"),
        song("c1", "", "sem título"),
        song("c2", "", "sem título"),
        song("d1", "Santo", "s"),
        song("d2", "Santo", "s"),
    ];
    const groups = duplicateSongs(list);
    assert.deepEqual(groups.map((g) => g.songs.map((s) => s.id)), [["a2", "a1"], ["d1", "d2"]]);
    assert.equal(groups[0].title, "Grande e o senhor");
    assert.deepEqual(duplicateSongs(list, [pairKey("d2", "d1")]).map((g) => g.key), [groups[0].key], "Manter as duas");

    // Three copies: kept only when every pair is.
    const three = [song("x", "Hino", "h"), song("y", "Hino", "h"), song("z", "Hino", "h")];
    assert.equal(keepPairs(three).length, 3);
    assert.equal(duplicateSongs(three, [pairKey("x", "y")]).length, 1);
    assert.equal(duplicateSongs(three, keepPairs(three)).length, 0);
});

test("Juntar em uma: the newest stays; setlists, templates and history point at it", () => {
    const [group] = duplicateSongs([song("old", "Hino", "h", "2026-01-01T00:00:00.000Z"), song("new", "Hino", "h", "2026-10-01T00:00:00.000Z")]);
    const plan = mergePlan(group, {
        serviceItems: [
            { id: "i1", type: "SONG", contentId: "old" },
            { id: "i2", type: "SONG", contentId: "new" },
            { id: "i3", type: "BIBLE", contentId: "old" },
        ],
        templates: [
            { id: "t1", items: [{ type: "SONG", contentId: "old", title: "Hino" }, { type: "TEXT", title: "Avisos" }] },
            { id: "t2", items: [{ type: "SONG", contentId: "new" }] },
            { id: "t3", items: null },
        ],
        history: [{ id: "h1", song_id: "old" }, { id: "h2", song_id: "outra" }],
        messages: [{ id: "m1", songId: "old" }, { id: "m2", songId: null }],
    });
    assert.equal(plan.keep.id, "new");
    assert.deepEqual(plan.remove, ["old"]);
    assert.deepEqual(plan.items, [{ id: "i1", patch: { contentId: "new" } }]);
    assert.deepEqual(plan.templates, [{ id: "t1", patch: { items: [{ type: "SONG", contentId: "new", title: "Hino" }, { type: "TEXT", title: "Avisos" }] } }]);
    assert.deepEqual(plan.history, [{ id: "h1", patch: { song_id: "new" } }]);
    assert.deepEqual(plan.messages, [{ id: "m1", patch: { songId: "new" } }], "a pedido of the Equipe too");
    assert.equal(plan.patch, null, "nothing the other had that this one lacks");
    assert.deepEqual(plan.lost, []);
    assert.equal(mergeText(plan, "01/10"), "Fica a mais recente (01/10). As setlists e os modelos de culto passam a usar ela, e a outra cópia é excluída.");
});

test("a chord inside a word is set aside too; a part's name is not glued to the words around it", () => {
    assert.equal(songKey(song("a", "Hino", "Primeira linha\nSegunda")), songKey(song("b", "Hino", "Pri[G]mei[D/F#]ra li[Am7][G]nha\n[C]Segunda")));
    assert.equal(songKey(song("a", "Hino", "uma\nduas")), songKey(song("b", "Hino", "[Estrofe 1]\numa\n[Refrão]\nduas")));
    assert.notEqual(songKey(song("a", "Hino", "umaduas")), songKey(song("b", "Hino", "uma\n[Refrão]\nduas")));
});

const complete = {
    ...song("full", "Hino", "[G]Uma linha\n[D]outra linha", "2026-12-10T00:00:00.000Z"),
    slides: [{ text: "Uma linha", chorded: "[G]Uma linha", start: 4.5 }, { text: "outra linha", chorded: "[D]outra linha", start: 9 }],
    line_starts: [4.5, 9],
    lines_per_slide: 1,
    audio_url: "keryx-media://playback.mp3",
    follow_mode: "marks",
    karaoke: "1",
    repeat_starts: [{ of: 9, again: [14, null] }],
    start_at: 1.2,
    end_at: 180,
    end_fade: 2,
    duration: 200,
    song_key: "G",
    bpm: 72,
    musician_notes: "Entrar no violão",
    is_favorite: true,
    play_count: 3,
    last_played_at: "2026-12-06T22:00:00.000Z",
};
const plain = { ...song("plain", "Hino", "Uma linha outra linha", "2026-12-20T00:00:00.000Z"), slides: [{ text: "Uma linha outra linha" }], artist: "Coral", play_count: 2, last_played_at: "2026-12-20T00:00:00.000Z", is_favorite: false };

test("the copy that stays takes what only the other had: chords, marks, playback, notes", () => {
    const [group] = duplicateSongs([complete, plain]);
    const plan = mergePlan(group);
    assert.equal(plan.keep.id, "plain", "the rule of always: the most recent stays");
    const after = { ...plain, ...plan.patch };
    for (const f of ["lyrics", "slides", "line_starts", "lines_per_slide", "audio_url", "follow_mode", "karaoke", "repeat_starts", "start_at", "end_at", "end_fade", "duration", "song_key", "bpm", "musician_notes"]) assert.deepEqual(after[f], complete[f], f);
    assert.equal(after.artist, "Coral");
    assert.equal(after.is_favorite, true);
    assert.equal(after.play_count, 5);
    assert.equal(after.last_played_at, plain.last_played_at);
    assert.deepEqual(plan.lost, []);
    assert.equal(mergeText(plan, "20/12"), "Fica a mais recente (20/12), com a cifra, os tempos marcados, o playback, as notas para os músicos e o tom da outra. As setlists e os modelos de culto passam a usar ela, e a outra cópia é excluída.");
});

test("marks never go with another file nor with lyrics split another way; what is left behind is said", () => {
    const other = { ...plain, audio_url: "keryx-media://outro.mp3", lyrics: "Uma linha\n\noutra linha", line_starts: [2, 6], slides: [{ text: "Uma linha", start: 2 }, { text: "outra linha", start: 6 }], follow_mode: "marks", musician_notes: "Entrar no piano" };
    const plan = mergePlan(duplicateSongs([complete, other])[0]);
    const after = { ...other, ...plan.patch };
    // The complete one also has the chords: its lyrics, marks and file, whole.
    assert.deepEqual([after.lyrics, after.line_starts, after.audio_url], [complete.lyrics, complete.line_starts, complete.audio_url]);
    assert.equal(after.musician_notes, "Entrar no piano", "what the kept one has stays");
    assert.deepEqual(plan.lost, ["marks", "audio", "notes"]);
    assert.match(mergeText(plan, "20/12"), / Não ficam: outros tempos marcados, outro playback e outras notas para os músicos\.$/);

    // As complete as each other: the most recent keeps its own.
    const plan2 = mergePlan(duplicateSongs([{ ...complete, lyrics: "Uma linha\noutra linha", slides: [], song_key: "", bpm: null }, other])[0]);
    const after2 = { ...other, ...plan2.patch };
    assert.deepEqual([after2.lyrics, after2.line_starts, after2.audio_url], [other.lyrics, other.line_starts, other.audio_url]);
});

test("the times of the repetitions (//5x) marked in the copy that goes: they stay, or the question says so", () => {
    const merged = (...songs) => { const plan = mergePlan(duplicateSongs(songs)[0]); return [{ ...plan.keep, ...plan.patch }.repeat_starts ?? null, plan.lost, mergeText(plan, "20/12")]; };
    const newer = { ...complete, id: "new", updated_date: "2026-12-20T00:00:00.000Z", repeat_starts: null };
    const rest = " As setlists e os modelos de culto passam a usar ela, e a outra cópia é excluída.";
    assert.deepEqual(merged(complete, newer), [complete.repeat_starts, [], `Fica a mais recente (20/12), com os tempos das repetições da outra.${rest}`]);
    assert.deepEqual(merged(complete, { ...newer, repeat_starts: [] })[0], complete.repeat_starts);
    // Another file: they are not its times.
    assert.deepEqual(merged(complete, { ...newer, audio_url: "keryx-media://outro.mp3" }), [null, ["repeats", "audio"], `Fica a mais recente (20/12).${rest} Não ficam: os tempos das repetições e outro playback.`]);
    // Each with its own.
    const own = [{ of: 9, again: [15, null] }];
    assert.deepEqual(merged(complete, { ...newer, repeat_starts: own }), [own, ["repeats"], `Fica a mais recente (20/12).${rest} Não ficam: outros tempos das repetições.`]);
    // Other marks: they go with them, said once.
    const moved = { ...newer, slides: complete.slides.map((s) => ({ ...s, start: s.start + 1 })), line_starts: [5.5, 10] };
    assert.deepEqual(merged(complete, moved).slice(0, 2), [null, ["marks"]]);
    // One of a slide that is not there any more is nobody's time.
    assert.deepEqual(merged({ ...complete, repeat_starts: [{ of: 30, again: [35] }] }, newer).slice(0, 2), [null, []]);
});

test("chords in one and a playback with no marks in the other: both stay", () => {
    const chords = song("c", "Hino", "[G]Uma linha\n[D]outra linha", "2026-01-01T00:00:00.000Z");
    const sound = { ...song("s", "Hino", "Uma linha\noutra linha", "2026-02-01T00:00:00.000Z"), audio_url: "keryx-media://playback.mp3", end_at: 100 };
    const plan = mergePlan(duplicateSongs([chords, sound])[0]);
    const after = { ...sound, ...plan.patch };
    assert.equal(after.lyrics, chords.lyrics);
    assert.equal(after.audio_url, sound.audio_url);
    assert.equal(after.end_at, 100);
    assert.deepEqual(plan.lost, []);
});

test("marks whose copy has no playback never take away the one the others have", () => {
    const marked = { ...complete, audio_url: "", start_at: null, end_at: null, end_fade: null };
    const sound = { ...plain, audio_url: "keryx-media://playback.mp3", start_at: 2, end_at: 170, duration: 190, follow_mode: "" };
    const plan = mergePlan(duplicateSongs([marked, sound])[0]);
    const after = { ...sound, ...plan.patch };
    assert.deepEqual([after.lyrics, after.line_starts, after.follow_mode], [complete.lyrics, complete.line_starts, "marks"]);
    assert.deepEqual([after.audio_url, after.start_at, after.end_at, after.duration], [sound.audio_url, 2, 170, 190], "as when the playback of a song is swapped: the marks stay");
    assert.deepEqual(plan.lost, []);
});

test("times the slides no longer have (taken off by an older KERYX) are not marks", () => {
    const stale = { ...song("o", "Hino", "Uma linha\noutra linha", "2026-01-01T00:00:00.000Z"), slides: [{ text: "Uma linha" }, { text: "outra linha" }], line_starts: [4.5, 9], lines_per_slide: 1 };
    const newer = song("n", "Hino", "Uma linha\noutra linha", "2026-02-01T00:00:00.000Z");
    const plan = mergePlan(duplicateSongs([stale, newer])[0]);
    assert.equal(plan.patch, null);
    assert.deepEqual(plan.lost, []);
});

test("the length the kept copy had stays when the other's lyrics come without one", () => {
    const chords = song("c", "Hino", "[G]Uma linha\n[D]outra linha", "2026-01-01T00:00:00.000Z");
    const timed = { ...song("t", "Hino", "Uma linha\noutra linha", "2026-02-01T00:00:00.000Z"), duration: 240 };
    const plan = mergePlan(duplicateSongs([chords, timed])[0]);
    assert.deepEqual(plan.patch, { lyrics: chords.lyrics });
});

test("a chord is what src/lib/chords.js says it is", () => {
    for (const token of ["G", "Am7", "G/B", "C#m", "Bb", "C7(9)", "Gsus4", "E7M", "Cº", "C7+", "G5+", "D7/9", "F#m7/9", "Cm7-5", "D7/9/F#", "G7(9)(13)", "Verso", "Final", "Bridge", "x2", "Deus", "Refrão", "Coro"]) {
        const older = song("o", "Hino", `[${token}] letra`, "2026-01-01T00:00:00.000Z");
        const plan = mergePlan({ songs: [older, song("n", "Hino", "letra", "2026-02-01T00:00:00.000Z")] });
        assert.equal(Boolean(plan.patch), isChordToken(token), token);
    }
});

test("three copies: everything they add, told as of the others", () => {
    const third = { ...song("t", "Hino", "Uma linha\noutra linha", "2026-01-01T00:00:00.000Z"), ccli_number: "123", chords: "G D" };
    const plan = mergePlan(duplicateSongs([complete, plain, third])[0]);
    assert.equal(plan.patch.ccli_number, "123");
    assert.equal(plan.patch.chords, "G D");
    assert.match(mergeText(plan, "20/12"), / das outras\. As setlists e os modelos de culto passam a usar ela, e as outras 2 cópias são excluídas\.$/);
});
