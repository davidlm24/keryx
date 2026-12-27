// node --test src/lib/console/repeatKept.test.mjs   (npm test)
// Repete, one count for every door (owner 2026-12-26, request 5): what Marcar
// os tempos shows as "5x" with its times is what the saved lyrics and the Palco
// say, after the page, the song editor and "Editar este slide…"; a count is
// never another stanza's, and one that stops counting says so in the lyrics.
import test from "node:test";
import assert from "node:assert/strict";
import { slidesFromLyrics, insertParts } from "../songImport.js";
import { startsFromLines, lineCount } from "./lyricSync.js";
import { syncInputFor, marksPatch } from "./songMarks.js";
import { songContent } from "./content.js";
import { draftOf, lineTimes, repeatStarts, insertSlide, slideStarts, undoneDraft, withStarts } from "./slideDraft.js";
import { timesSung } from "./slideCount.js";
import { againRead, placeSlide, placeWhy, setTimes, repeatsWords, countBack } from "./slideRepeat.js";
import { withText, lyricsOf, countSlides, editText, splitText, joinText, addText, copyText, dropText } from "./slideText.js";
import { editSlide, editSlideOver, slideToEdit, slidesToSave, timedSlides } from "./slideEdit.js";
import { songToEdit, pickLines, undoPick, carryMarks } from "./songDraft.js";

const _ = null;
const LYRICS = "[Estrofe]\nQuero ver tua glória\n\n[Refrão]\nTu és tudo para mim\n//5x\n\n[Final]\nÚltima estrofe";
const songOf = (lyrics = LYRICS, starts = [10, 131, 171], more = {}) => {
    const slides = slidesFromLyrics(lyrics, { lines: more.lines_per_slide || 0, chorded: true });
    const at = startsFromLines(slides, starts);
    return { id: "s", title: "Hino", lyrics, slides: slides.map((s, i) => (at[i] === _ ? s : { ...s, start: at[i] })), line_starts: starts, audio_url: "/m/a.mp3",
        repeat_starts: [{ of: 131, again: [139, 147, 155, 163] }], ...more };
};
const open = (song) => { const p = syncInputFor(song); return withText(draftOf({ lines: p.lines, groups: p.groups, starts: p.starts, repeats: p.repeats }), p.lyrics); };
const save = (song, draft, extra = { lyrics: lyricsOf(draft) }) => ({ ...song, ...marksPatch(song, lineTimes(draft), { ...extra, repeat_starts: repeatStarts(draft) }) });
const counts = (draft) => draft.map(timesSung);
// The times each slide counts on the page, and on the Palco.
const page = (draft) => againRead(draft).map((v) => v || _);
const palco = (song) => songContent(song).slides.map((s) => s.again || _);
const TIMES = [139, 147, 155, 163];
// What the page shows is what is saved: read again, and on the Palco.
const kept = (song, draft, extra) => {
    const back = save(song, draft, extra);
    assert.deepEqual(counts(open(back)), counts(draft), back.lyrics);
    assert.deepEqual(palco(back), page(draft), back.lyrics);
    return back;
};

test("an empty row over //5x in the page's field: the count stays under its stanza (finding 1)", () => {
    const draft = open(songOf());
    assert.deepEqual([counts(draft), page(draft)], [[0, 5, 0], [_, TIMES, _]]);
    for (const text of ["Tu és tudo para mim\nTudo para mim\n\n//5x", "Tu és tudo para mim\n  \n\n//5x\n", "Tu és\n\n// suave\n//5x"]) {
        assert.equal(countSlides(text), 1, text);
        const now = editText(draft, 1, text).draft || draft;
        assert.deepEqual([counts(now), page(now)[1]], [[0, 5, 0], TIMES], text);
        const back = kept(songOf(), now);
        assert.match(back.lyrics, /\/\/5x\n\n\[Final\]/);
    }
    assert.deepEqual(editText(draft, 1, "Tu és tudo para mim\n\n//5x"), {}, "the same words: nothing to undo");
    // The last line's words deleted, its empty row left over the count.
    const two = open(songOf(LYRICS.replace("mim\n", "mim\nEu te adoro\n"), [10, 131, _, 171]));
    kept(songOf(), editText(two, 1, "Tu és tudo para mim\n\n//5x").draft);
    // Between two stanzas typed, it is the first one's, with its times.
    const cut = editText(draft, 1, "Tu és tudo para mim\n\n//5x\n\nEu te adoro").draft;
    assert.deepEqual([counts(cut), page(cut)[1]], [[0, 5, 0, 0], TIMES]);
    assert.match(kept(songOf(), cut).lyrics, /mim\n\/\/5x\n\nEu te adoro\n\n\[Final\]/);
    // A note with no count under an empty row is the slide's too.
    assert.match(kept(songOf(), editText(draft, 0, "Quero ver tua glória\n\n// suave").draft).lyrics, /glória\n\/\/ suave\n\n\[Refrão\]/);
});

test("Novo slide with an empty row over its count, and what comes after a song that ends in one", () => {
    const draft = open(songOf());
    const now = addText(draft, 1, "Santo\n\n//3x").draft;
    assert.deepEqual(counts(now), [0, 5, 3, 0]);
    kept(songOf(), now);
    // Lyrics that end in "a, empty row, //5x": the count is the last slide's.
    const lyrics = "[Estrofe]\nQuero ver tua glória\n\nTu és tudo para mim\n\n//5x";
    const song = songOf(lyrics, [10, 131]);
    const last = open(song);
    assert.deepEqual([counts(last), palco(song)], [[0, 5], [_, TIMES]]);
    for (const [next, want] of [[addText(last, 1, "Santo"), [0, 5, 0]], [copyText(last, 1), [0, 5, 5]], [dropText(last, 0), [5]]]) {
        assert.deepEqual(counts(next.draft), want);
        kept(song, next.draft);
    }
    // Depois da letra put after it, with no slide changed.
    const after = insertSlide(last, 2, { label: "Instrumental" });
    const back = kept(song, after, { parts: [{ before: 2, label: "Instrumental" }] });
    assert.equal(back.lyrics, "[Estrofe]\nQuero ver tua glória\n\nTu és tudo para mim\n//5x\n\n[Instrumental]");
    assert.equal(insertParts("a\n\n// fim", [{ before: 0, label: "Solo" }]), "[Solo]\n\na\n\n// fim", "nothing after the last stanza: the notes stay as they are");
});

// What the page shows, saved and opened again: the words, the times, the counts.
const shown = (draft) => draft.map((s) => [s.text, s.at]);
const whole = (song, draft) => {
    const back = kept(song, draft);
    assert.deepEqual(shown(open(back)), shown(draft), back.lyrics);
    assert.deepEqual(back.slides.map((s) => s.text), draft.map((s) => s.text));
    return back.lyrics;
};

test("[Bis] or [2x] alone after an empty row is never a row of the slide above: not on the projector, no time moved (second review, finding 1)", () => {
    for (const mark of ["[Bis]", "[2x]", "[2x] G  D", "[Bis]\n// suave", "[Repetir 2x]", "[Final] G  D"]) {
        // At the end of a song with no count, another slide changed.
        const end = songOf(`Quero ver tua glória\n\nTu és tudo para mim\nEu te adoro\n\n${mark}`, [5, 15, _]);
        assert.equal(whole(end, setTimes(open(end), 0, 3).draft), `Quero ver tua glória\n//3x\n\nTu és tudo para mim\nEu te adoro\n\n${mark}`);
        whole(end, editText(open(end), 0, "Quero ver a tua glória").draft);
        // The slide above it: counted, cut, copied, one after it.
        assert.match(whole(end, setTimes(open(end), 1, 3).draft), /Eu te adoro\n\/\/3x\n\n\[/);
        for (const { draft } of [splitText(open(end), 1, 1), copyText(open(end), 1), addText(open(end), 1, "Santo")]) assert.equal(whole(end, draft).split(mark.split("\n")[0]).length, 2);
        // Typed in the middle, and the slides around it joined.
        const mid = songOf("Quero ver\n\nTu és tudo para mim\n\nSanto santo\n\nDigno é o Senhor", [5, 15, 30, 45]);
        const draft = editText(open(mid), 1, `Tu és tudo para mim\n\n${mark}`).draft;
        assert.deepEqual(shown(draft), shown(open(mid)));
        assert.equal(whole(mid, draft), `Quero ver\n\nTu és tudo para mim\n\n${mark}\n\nSanto santo\n\nDigno é o Senhor`);
        const again = open(save(mid, draft));
        for (const d of [draft, again]) assert.deepEqual(shown(open(save(mid, joinText(d, 1).draft))), [["Quero ver", 5], ["Tu és tudo para mim\nSanto santo", 15], ["Digno é o Senhor", 45]]);
        // After a part with no lyrics.
        const solo = songOf(`Santo\n\n[Instrumental]\n\n${mark}`, [5, 15]);
        assert.equal(whole(solo, editText(open(solo), 0, "Santo santo").draft), `Santo santo\n\n[Instrumental]\n\n${mark}`);
    }
    // A count under it is the stanza's, as the Palco reads it at the end of the song.
    const under = songOf("Quero ver tua glória\n\nTu és tudo para mim\n\n[Bis]\n//5x", [10, 131]);
    assert.deepEqual([counts(open(under)), palco(under)], [[0, 5], [_, TIMES]]);
    assert.match(whole(under, addText(open(under), 1, "Santo").draft), /mim\n\/\/5x\n\n\[Bis\]\n\nSanto$/);
    // Joined, [2x] over the second stanza is a note that counts nothing; the third
    // slide, which went on with that name, has it as its own.
    const over = songOf("um\n\n[2x]\ndois\n\ntrês", [5, 15, 30]);
    assert.equal(whole(over, joinText(open(over), 0).draft), "um\n// estrofe 2x\ndois\n\n[2x]\ntrês");
});

test("a slide with its count and something apart under it: cut or joined, it stops counting too", () => {
    for (const mark of ["[Bis]", "[Final] G  D"]) {
        const song = songOf(`um\n\ndois\ntrês\n//5x\n\n${mark}`, [5, 131, _]);
        assert.deepEqual(counts(open(song)), [0, 5]);
        const cut = splitText(open(song), 1, 1);
        assert.deepEqual([whole(song, cut.draft), cut.turned], [`um\n\ndois\n\ntrês\n// estrofe 5x\n\n${mark}`, 5]);
        const one = joinText(open(song), 0);
        assert.deepEqual([whole(song, one.draft), one.turned], [`um\ndois\ntrês\n// estrofe 5x\n\n${mark}`, 5]);
    }
});

test("a count on a row of chords is the band's: the page and the Palco read the same (finding 3)", () => {
    for (const stanza of ["Santo, santo\n[G]  [D]  [Em] // 3x", "[G]Santo, [D]santo\n[G]  [D] //2x"]) {
        const song = songOf(`Quero ver tua glória\n\n[Refrão]\n${stanza}\n\nÚltima estrofe`);
        assert.deepEqual([counts(open(song)), palco(song)], [[0, 0, 0], [_, _, _]]);
        kept(song, open(song));
    }
    // Under them, on a row of its own, it is the slide's.
    const own = songOf("Quero ver tua glória\n\nSanto\n[G]  [D]\n// 5x\n\nÚltima estrofe");
    assert.deepEqual([counts(open(own)), palco(own)[1]], [[0, 5, 0], TIMES]);
});

// "Editar este slide…" saves over the song.
const box = (song, i, text) => { const { patch, turned } = editSlide(song, i, text); return { song: { ...song, ...patch }, turned }; };
const same = (song) => { assert.deepEqual(palco(song), page(open(song)), song.lyrics); return counts(open(song)); };

test("Editar este slide…: the count stays the slide's, or says it stopped counting, as on the page (finding 2)", () => {
    const inline = songOf(LYRICS.replace("mim\n//5x", "mim // 5x"));
    const under = songOf();
    assert.equal(slideToEdit(inline, 1).text, "Tu és tudo para mim // 5x");
    assert.equal(slideToEdit(under, 1).text, "Tu és tudo para mim", "a count on a row of its own is outside the box");
    // A line under "… // 5x": it goes back under the last one, with its times.
    const line = box(inline, 1, "Tu és tudo para mim // 5x\nTudo para mim");
    assert.equal(line.song.lyrics, LYRICS.replace("mim\n//5x", "mim\nTudo para mim\n//5x"));
    assert.deepEqual([same(line.song), palco(line.song)[1], line.turned], [[0, 5, 0], TIMES, 0]);
    // Cut in the box: the note of a cut stanza, and it is said.
    for (const [song, text] of [[under, "Tu és tudo\n\npara mim"], [inline, "Tu és tudo\n\npara mim // 5x"]]) {
        const cut = box(song, 1, text);
        assert.match(cut.song.lyrics, /Tu és tudo\n\npara mim( |\n)\/\/ estrofe 5x\n\n\[Final\]/);
        assert.deepEqual([same(cut.song), cut.turned], [[0, 0, 0, 0], 5]);
    }
    // The first half still says it: its times stay with it.
    const first = box(inline, 1, "Tu és tudo para mim // 5x\n\nEu te adoro");
    assert.deepEqual([same(first.song), palco(first.song)[1], first.turned], [[0, 5, 0, 0], TIMES, 0]);
    // An empty row typed over a count.
    const typed = box(under, 0, "Quero ver tua glória\n\n//3x");
    assert.match(typed.song.lyrics, /glória\n\/\/3x\n\n\[Refrão\]/);
    assert.deepEqual(same(typed.song), [3, 5, 0]);
    // Taken out by the operator: gone, with nothing to say.
    const out = box(inline, 1, "Tu és tudo para mim");
    assert.deepEqual([out.song.lyrics.includes("5x"), out.turned], [false, 0]);
    // Nothing else of the song is written another way.
    assert.equal(box(under, 1, "Tu és tudo pra mim").song.lyrics, LYRICS.replace("para mim", "pra mim"));
    assert.equal(box(songOf(LYRICS.replace("//5x", "//5x\n\n// sobe o tom\n")), 1, "Tu és").song.lyrics, LYRICS.replace("Tu és tudo para mim\n//5x", "Tu és\n//5x\n\n// sobe o tom\n"));
    assert.equal(editSlideOver(inline, 1, "Tu és tudo para mim // 5x", "Tu és tudo\n\npara mim // 5x").turned, 5);
});

test("Editar este slide… in a song cut by 2 linhas: the stanza cut takes its count with it (finding 2)", () => {
    const lyrics = "[Refrão]\num\ndois\ntrês\nquatro\n//5x\n\n[Final]\nfim";
    const song = songOf(lyrics, [131, _, 151, _, 171], { lines_per_slide: 2 });
    assert.equal(box(song, 0, "um\ndois outro").song.lyrics, lyrics.replace("dois", "dois outro"), "still one stanza: its count stays");
    for (const [i, text, want] of [
        [0, "um\n\ndois", "um\n\ndois\n\ntrês\nquatro\n// estrofe 5x"],
        [1, "três\n\nquatro", "um\ndois\ntrês\n\nquatro\n// estrofe 5x"],
        [0, "um\nnovo\ndois", "um\nnovo\ndois\n\ntrês\nquatro\n// estrofe 5x"],
    ]) {
        const cut = box(song, i, text);
        assert.equal(cut.song.lyrics, `[Refrão]\n${want}\n\n[Final]\nfim`);
        assert.equal(cut.turned, 5);
        assert.ok(same(cut.song).every((n) => !n));
    }
    // Cut by a name or by [Bis] alone, not only by an empty row between its words.
    for (const [i, text, want] of [
        [0, "um\ndois\n\n[Bis]", "um\ndois\n\n[Bis]\n[Refrão]\ntrês\nquatro\n// estrofe 5x"],
        [1, "[Ponte]\ntrês\nquatro", "um\ndois\n[Ponte]\ntrês\nquatro\n// estrofe 5x"],
        // The rows below have the old name back as their own.
        [0, "[Ponte]\num\ndois", "[Ponte]\num\ndois\n[Refrão]\ntrês\nquatro\n// estrofe 5x"],
    ]) {
        const cut = box(song, i, text);
        assert.equal(cut.song.lyrics, `[Refrão]\n${want}\n\n[Final]\nfim`);
        assert.deepEqual([same(cut.song).filter(Boolean), cut.turned], [[], 5]);
    }
    // Named where it had no name, or with the same one: still one stanza.
    assert.equal(box(songOf(lyrics.slice(9), song.line_starts, { lines_per_slide: 2 }), 0, "[Ponte]\num\ndois").song.lyrics, `[Ponte]\n${lyrics.slice(9)}`);
    const again = box(song, 0, "[Refrão]\num\ndois");
    assert.deepEqual([again.song.lyrics, again.turned], [`[Refrão]\n${lyrics}`, 0]);
    // One slide with its count, grown past the 2 linhas.
    const two = songOf(lyrics.replace("\ntrês\nquatro", ""), [131, _, 171], { lines_per_slide: 2 });
    assert.deepEqual([same(two), palco(two)[0]], [[5, 0], TIMES]);
    const grown = box(two, 0, "um\ndois\ntrês");
    assert.equal(grown.song.lyrics, "[Refrão]\num\ndois\ntrês\n// estrofe 5x\n\n[Final]\nfim");
    assert.deepEqual([same(grown.song), grown.turned], [[0, 0, 0], 5]);
});

test("Editar este slide… with the count apart at the end of a song cut by 2 linhas: only the box's rows change (second review, finding 2)", () => {
    // One word corrected, with an equal "// 3x" in an earlier stanza.
    const twice = songOf("Santo santo\n// 3x\n\nQuero ver\nTua glória\nEu te adoro\nPra sempre\n//5x\n\n// 3x", [1, 10, _, 131, _], { lines_per_slide: 2 });
    const word = box(twice, 2, "Eu te adoro\nPara sempre");
    assert.equal(word.song.lyrics, twice.lyrics.replace("Pra sempre", "Para sempre"));
    assert.deepEqual([same(twice), same(word.song), word.song.slides.length, word.turned], [[3, 0, 3], [3, 0, 3], 3, 0]);
    // One count, an empty row over it: it stays, with its times.
    const apart = songOf("Primeira\n\num\ndois\ntrês\nquatro\n\n//5x", [1, 10, _, 131, _], { lines_per_slide: 2 });
    for (const text of ["três\nquatro mesmo", "[G]três\nquatro", "três", "três\nquatro\n// suave"]) {
        const one = box(apart, 2, text);
        assert.equal(one.song.lyrics, apart.lyrics.replace("três\nquatro", text));
        assert.deepEqual([same(one.song), palco(one.song)[2], one.turned], [[0, 0, 5], TIMES, 0], text);
        assert.deepEqual(shown(open(one.song)).slice(0, 2), shown(open(apart)).slice(0, 2));
    }
    // Cut there, every count under it is the note of a cut stanza, and it is said.
    const cut = box(twice, 2, "Eu te adoro\n\nPra sempre");
    assert.equal(cut.song.lyrics, "Santo santo\n// 3x\n\nQuero ver\nTua glória\nEu te adoro\n\nPra sempre\n// estrofe 5x\n// estrofe 3x");
    assert.deepEqual([same(cut.song), cut.turned], [[3, 0, 0, 0], 3]);
    const long = box(apart, 2, "três\nquatro\ncinco");
    assert.equal(long.song.lyrics, "Primeira\n\num\ndois\ntrês\nquatro\ncinco\n// estrofe 5x");
    assert.deepEqual([same(long.song), long.turned], [[0, 0, 0, 0], 5]);
    // A part with no lyrics, or [2x] alone, typed after the words: the count stays with them.
    for (const [text, after] of [["[Instrumental]", [0, 0, 5, 0]], ["[2x]", [0, 0, 5]]]) {
        const more = box(apart, 2, `três\nquatro\n\n${text}`);
        assert.equal(more.song.lyrics, `Primeira\n\num\ndois\n\ntrês\nquatro\n//5x\n\n${text}`);
        assert.deepEqual([same(more.song), palco(more.song)[2], more.turned], [after, TIMES, 0]);
        const mid = box(songOf(), 1, `Tu és tudo para mim\n\n${text}`);
        assert.equal(mid.song.lyrics, LYRICS.replace("//5x", `//5x\n\n${text}`));
        assert.deepEqual([same(mid.song).slice(0, 2), palco(mid.song)[1], mid.turned], [[0, 5], TIMES, 0]);
    }
});

test("the song editor's 2 / 4 linhas: a stanza cut has the note of a cut one, and says so (finding 4)", () => {
    const lyrics = "[Estrofe]\nQuero ver tua glória\n\n[Refrão]\num\ndois\ntrês\nquatro\n//5x\n\nsó\n//3x\n\n[Final]\nfim";
    const song = songOf(lyrics, [10, 131, _, 151, _, 171, 190]);
    const before = { lyrics, split: 0, resplit: false, reflow: null };
    const two = pickLines(before, 2);
    assert.equal(two.lyrics, lyrics.replace("dois\n", "dois\n\n").replace("//5x", "// estrofe 5x"), "the 3x of a stanza not cut stays");
    assert.deepEqual(two.turned, [5]);
    // Saved, the page and the Palco say the same.
    const marks = carryMarks(songToEdit(song).marks, two.lyrics, 2);
    const base = slidesFromLyrics(two.lyrics, { lines: 2, chorded: true });
    const back = { ...song, lyrics: two.lyrics, lines_per_slide: 2, slides: slidesToSave(timedSlides(base, startsFromLines(base, marks.starts))), line_starts: marks.starts };
    assert.deepEqual(same(back), [0, 0, 0, 3, 0]);
    // Estrofe, Desfazer and another pick give the 5x back.
    assert.equal(pickLines(two, 0).lyrics, lyrics);
    assert.deepEqual(undoPick(before, two, two.lyrics), before);
    const four = pickLines(two, 4);
    assert.deepEqual([four.lyrics, four.turned], [lyrics, []]);
    // At the end of the lyrics under an empty row it is the last stanza's.
    assert.deepEqual([pickLines({ ...before, lyrics: "a\nb\nc\n\n//2x" }, 2).lyrics, pickLines({ ...before, lyrics: "a\nb\nc\n\n// bis\n\nd\n" }, 2).turned], ["a\nb\n\nc\n// estrofe 2x", []]);
});

test("a slide's time asked for and not given says what stopped it, in the words of a repetition's (finding 6)", () => {
    const lyrics = "a\n\nTu és\n//5x\n\nc um\nc dois\n\n[Instrumental]";
    const draft = open(songOf(lyrics, [5, 15, 40, _, 50], { repeat_starts: [{ of: 15, again: [20, 25, 30, 35] }] }));
    const asked = (d, i, t) => [placeSlide(d, i, t)[i], placeWhy(d, i, t)];
    assert.deepEqual(asked(draft, 1, 17.04), [17, ""], "to the tenth it is the time asked for");
    for (const t of [22, 25, 45]) assert.deepEqual(asked(draft, 1, t), [19.9, "A 5ª vez do slide 2 fica antes da entrada do slide 3 (0:40)."]);
    assert.deepEqual(asked(draft, 1, 3), [5.1, "O slide 2 fica depois da entrada do slide 1 (0:05)."]);
    assert.deepEqual(asked(draft, 2, 33), [35.1, "O slide 3 fica depois da 5ª vez do slide 2 (0:35)."]);
    assert.deepEqual(asked(draft, 2, 60), [49.9, "O slide 3 fica antes de onde a letra sai (0:50)."]);
    assert.deepEqual(asked(draft, 0, 0), [0, ""]);
    assert.deepEqual(asked(draft, 4, 200), [200, ""], "nothing after it");
    // The last one marked is the one that stops it.
    const two = { ...draft[1], again: [5, 10, _, _] };
    assert.equal(placeWhy([draft[0], two, ...draft.slice(2)], 1, 33), "A 3ª vez do slide 2 fica antes da entrada do slide 3 (0:40).");
    // With no repetition marked the slides around it still stop it.
    const none = draft.map((s) => ({ ...s, again: s.again.map(() => _) }));
    assert.deepEqual([asked(none, 1, 22), asked(none, 1, 45)], [[22, ""], [39.9, "O slide 2 fica antes da entrada do slide 3 (0:40)."]]);
    // One with no time, and no room for it: it stays without one.
    const tight = withStarts(draft, [5, 15, _, _, 35.1]);
    assert.deepEqual([asked(tight, 2, 30), asked(tight, 2, 40)], [[_, "O slide 3 fica depois da 5ª vez do slide 2 (0:35)."], [_, "O slide 3 fica antes de onde a letra sai (0:35)."]]);
    assert.equal(placeWhy(draft, 1, _), "", "its mark taken off");
    assert.deepEqual(slideStarts(draft), [5, 15, 40, _, 50]);
});

test("Uma vez só, and Desfazer, say how many times it is now (finding 7)", () => {
    assert.equal(repeatsWords(1, 1, true), "Slide 2: uma vez só.");
    const draft = open(songOf());
    const three = setTimes(draft, 1, 3).draft;
    const undo = (before, now) => countBack(now, undoneDraft(before, now, { text: { at: 1, was: 1, now: 1 } }));
    assert.equal(undo(draft, three), "Slide 2 repete 5x.");
    assert.equal(undo(setTimes(draft, 1, 1).draft, three), "Slide 2: uma vez só.");
    assert.equal(countBack(draft, withStarts(draft, [10, 132, 171])), "", "a time undone says nothing");
    const cut = editText(draft, 1, "Tu és\n\ntudo para mim\n//5x").draft;
    assert.equal(countBack(cut, draft), "", "nor the words of a slide");
});

// The whole review of 0.2.41, against 0.2.40: a row or a note typed next to a
// count, in a song cut by lines, sent the count to the row under it.
test("Editar este slide… with a count at the end of its row: the row under it never takes the count", () => {
    const box = (lyrics, lines, i, text) => {
        const song = songOf(lyrics, [], { lines_per_slide: lines, repeat_starts: [] });
        const plan = editSlide(song, i, text);
        const back = { ...song, ...plan.patch };
        return { lyrics: plan.patch.lyrics, screens: songContent(back).slides.map((s) => s.text), counts: counts(open(back)) };
    };
    assert.deepEqual(box("A um //3x\nB dois", 1, 0, "A um //3x\n// calmo"),
        { lyrics: "A um\n// calmo\n//3x\n\nB dois", screens: ["A um", "B dois"], counts: [3, 0] });
    assert.deepEqual(box("A um //3x\nB dois", 1, 0, "A um //3x\nLinha nova"),
        { lyrics: "A um\nLinha nova\n// estrofe 3x\n\nB dois", screens: ["A um", "Linha nova", "B dois"], counts: [0, 0, 0] });
    assert.deepEqual(box("[Coro]\nA um //3x\n[Refrão]\nB dois", 0, 0, "A um //3x\nLinha nova"),
        { lyrics: "[Coro]\nA um\nLinha nova\n//3x\n\n[Refrão]\nB dois", screens: ["A um\nLinha nova", "B dois"], counts: [3, 0] });
    // The note over the slide goes with it: the empty row comes over the note.
    assert.deepEqual(box("A um\nA dois\n// nota\nB um //3x", 2, 1, "B um //3x\nNova"),
        { lyrics: "A um\nA dois\n\n// nota\nB um\nNova\n//3x", screens: ["A um\nA dois", "B um\nNova"], counts: [0, 3] });
    // A name given back under a row is still a name: [Bis] there would be sung.
    assert.deepEqual(box("[Bis]\nUm\n// suave\n\nDois", 0, 0, "Um\n\n[Instrumental]").screens, ["Um", "", "Dois"]);
});
