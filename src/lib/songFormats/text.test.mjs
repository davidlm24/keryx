// node --test src/lib/songFormats/text.test.mjs   (npm test)
import test from "node:test";
import assert from "node:assert/strict";
import { parseSongText } from "./text.js";
import { songsFromFile, songFromText, parseChords, songSlidesFor, sungLines, readSongFile, importPlan, importRowSize } from "../songImport.js";

const file = (text, name = "Hino de exemplo.txt", opts) => songsFromFile(name, text, opts)[0];
const read = (song) => song.slides.map((s) => [s.text, s.label || "", Boolean(s.is_chorus)]);
// Nothing the congregation reads is a part's name, a bracket or a chord.
const clean = (song) => { for (const s of song.slides) assert.ok(!/[[\]{}]|refr[ãa]o|estrofe|verso|parte|intro/i.test(s.text), JSON.stringify(s.text)); };

// Audit DEZ-087: the stanza above the first name was thrown away, and with
// one name in the file the name went to the projector.
test("the stanza above the first name stays, whatever names come after", () => {
    const cases = [
        ["linha a\nlinha b\n\nRefrão:\ncanto a\n\nPonte:\ncanto b", [["linha a\nlinha b", "", false], ["canto a", "Refrão", true], ["canto b", "Ponte", false]]],
        ["linha a\nlinha b\n\nRefrão:\ncanto a\n\nRefrão:\ncanto a", [["linha a\nlinha b", "", false], ["canto a", "Refrão", true], ["canto a", "Refrão", true]]],
        ["linha a\n\nlinha b\n\n[Refrão]\ncanto a\ncanto b", [["linha a", "", false], ["linha b", "", false], ["canto a\ncanto b", "Refrão", true]]],
        ["linha a\nRefrão:\ncanto a\ncanto b", [["linha a", "", false], ["canto a\ncanto b", "Refrão", true]]],
        ["Refrão:\ncanto a\ncanto b", [["canto a\ncanto b", "Refrão", true]]],
        ["[Refrão]\n\ncanto a\ncanto b", [["canto a\ncanto b", "Refrão", true]]],
        ["Estrofe 1:\nlinha a\n\nRefrão:\ncanto a\n\nEstrofe 2:\nlinha b", [["linha a", "Estrofe 1", false], ["canto a", "Refrão", true], ["linha b", "Estrofe 2", false]]],
        ["[Primeira Parte]\nlinha a\n\n[Refrão]\ncanto a\n\n[Segunda Parte]\nlinha b\n\n[Refrão]\ncanto a", [["linha a", "Primeira Parte", false], ["canto a", "Refrão", true], ["linha b", "Segunda Parte", false], ["canto a", "Refrão", true]]],
        ["REFRÃO 2X\ncanto a\n\nParte 2\nlinha b", [["canto a", "Refrão", true], ["linha b", "Parte 2", false]]],
    ];
    for (const [text, want] of cases) {
        const song = file(text);
        assert.deepEqual(read(song), want, text);
        clean(song);
        assert.deepEqual(sungLines(song.lyrics).map((l) => l.text), want.flatMap(([t]) => t.split("\n")), `the lyrics too: ${text}`);
        assert.deepEqual(songSlidesFor({ ...song, slides: [] }).slides.map((s) => s.text), want.map(([t]) => t), `split again from the lyrics: ${text}`);
        assert.deepEqual(parseChords(text).map((s) => [s.section, s.text]), want.map(([t, l]) => [l, t]), `Só a letra: ${text}`);
    }
});

test("a cifra's heading never becomes a slide; what may be sung stays", () => {
    const cifra = "Hino de exemplo\n\nArtista: Fulano\nTom: G\nCapotraste na 2ª casa\n\n[Intro] G  D/F#  Em  C\n\n[Primeira Parte]\nG        D\nlinha a é a primeira";
    const song = file(cifra);
    assert.deepEqual(read(song), [["linha a é a primeira", "Primeira Parte", false]]);
    assert.deepEqual([song.title, song.artist, song.song_key], ["Hino de exemplo", "Fulano", "G"]);
    // Right above the first line, with no blank line between them.
    assert.deepEqual(read(file("Tom: Em\nEm    G\nlinha a")), [["linha a", "", false]]);
    assert.deepEqual(["Sol", "Ré menor", "F#m (com capo)", "a definir"].map((tom) => file(`Tom: ${tom}\n\n[Refrão]\nlinha a`).song_key), ["Sol", "Ré menor", "F#m", undefined]);
    // The title and who sings it, as the file is named.
    assert.equal(file("Bondade\nFulano de Tal\n\nVerso 1:\nlinha a", "Bondade - Fulano de Tal.txt").slides.length, 1);
    // A first stanza that opens with the title is a stanza.
    assert.equal(file("Hino de exemplo\né o que eu canto\n\nRefrão:\ncanto a").slides[0].text, "Hino de exemplo\né o que eu canto");
    // In doubt it stays: an extra slide is seen, a missing stanza is not.
    assert.equal(file("Outro nome\nFulano\n\nVerso 1:\nlinha a").slides.length, 2);
    // With no name and no chord it is a lyric like any other, as always.
    assert.equal(file("Tom: G\nlinha a\n\nlinha b").slides[0].text, "Tom: G\nlinha a");
    assert.equal(file("Hino de exemplo\n\nlinha a").slides.length, 2);
});

// The review of DEZ-087: a stanza that only sings the title went as a heading.
test("the title sung again is a stanza, never a heading", () => {
    const words = (text, name) => file(text, name).slides.map((s) => s.text);
    assert.deepEqual(words("Santo\nSanto\nSanto\n\nRefrão:\ncanto a", "Santo.txt"), ["Santo\nSanto\nSanto", "canto a"]);
    assert.deepEqual(words("Aleluia\n\nAleluia\n\nRefrão:\ncanto a", "Aleluia.txt"), ["Aleluia", "canto a"], "the first is the title");
    assert.deepEqual(words("Aleluia - Fulano\n\nAleluia\n\nRefrão:\ncanto a", "Aleluia - Fulano.txt"), ["Aleluia", "canto a"]);
    assert.deepEqual(words("Título: Aleluia\nTom: G\n\nAleluia\n\nRefrão:\ncanto a", "x.txt"), ["Aleluia", "canto a"]);
    assert.deepEqual(words("{title: Aleluia}\nAleluia\n\n{soc}\ncanto a\n{eoc}", "x.cho"), ["Aleluia", "canto a"]);
    assert.deepEqual(parseChords("Santo\nSanto\n\n[Refrão]\ncanto a", { title: "Santo" }).map((s) => s.text), ["Santo\nSanto", "canto a"], "Só a letra");
});

test("the rows of a heading go from under a title KERYX does not know; who wrote it is not the title", () => {
    const song = file("Outro nome\nFulano\n\nTom: G\nCapotraste: 2ª casa\n\n[Intro] G  D\n\n[Primeira Parte]\nG\nlinha a", "cifra 1.txt");
    assert.deepEqual(read(song), [["Outro nome\nFulano", "", false], ["linha a", "Primeira Parte", false]]);
    assert.equal(song.song_key, "G");
    // A new Tom after a stanza sung is not the song's.
    assert.equal("song_key" in file("G\nlinha a\n\nTom: A\nA\nlinha b"), false);
    const credits = file("Letra e música: Beltrano\nMúsica: Beltrano\n\nG\nlinha a", "Hino.txt");
    assert.deepEqual([credits.title, read(credits)], ["Hino", [["linha a", "", false]]]);
});

test("a cifra with no words gives no lyrics: the editor keeps the ones it has", () => {
    for (const raw of ["[Intro] G  D/F#  Em  C", "Tom: G\n[Intro] G  D", "G  D  Em", "[Refrão]\nG  D"]) {
        assert.deepEqual(parseChords(raw, { title: "Santo" }), [], raw);
        assert.equal(sungLines(parseSongText(raw, { title: "Santo" }).lyrics).some((l) => l.text), false, raw);
    }
});

// Audit DEZ-302 and FUNC-009: names, chords and parts of a cifra kept.
test("a cifra in a .txt: the chords and the parts come in, the projector sees the words", () => {
    const cifra = "[Intro] G  D/F#  Em  C\n\n[Primeira Parte]\nG         D\nSanto é o Senhor\nEm      C7+\nDeus de toda a terra\n\n[Refrão] (2x)\nG  D  Em  C\nSanto\n\n[Solo] G  D\n\n[Segunda Parte]\nG\nOutra linha\n\n[Final] G  D";
    const song = file(cifra, "Hino.txt");
    assert.deepEqual(read(song), [["Santo é o Senhor\nDeus de toda a terra", "Primeira Parte", false], ["Santo", "Refrão", true], ["", "Solo", false], ["Outra linha", "Segunda Parte", false]]);
    clean(song);
    assert.equal(song.slides[0].chorded, "[G]Santo é o [D]Senhor\n[Em]Deus de [C7+]toda a terra");
    assert.equal(song.slides[1].chorded, "[G]San[D]to[Em][C]");
    assert.equal(song.lyrics, "[Primeira Parte]\n[G]Santo é o [D]Senhor\n[Em]Deus de [C7+]toda a terra\n\n[Refrão]\n[G]San[D]to[Em][C]\n\n[Solo]\n\n[Segunda Parte]\n[G]Outra linha");
    const air = songSlidesFor(song);
    assert.deepEqual(air.slides.map((s) => s.text), song.slides.map((s) => s.text));
    assert.equal(air.chordedSlides[1], "[G]San[D]to[Em][C]", "the Palco has the cifra");
    assert.equal(importRowSize(song), "4 slides · com cifra");
    assert.deepEqual(parseChords(cifra).map((s) => [s.section, s.text]), [["Primeira Parte", "Santo é o Senhor\nDeus de toda a terra"], ["Refrão", "Santo"], ["Solo", ""], ["Segunda Parte", "Outra linha"]]);
});

test("the names with no brackets of a cifra; an unnamed stanza after the intro is not the intro", () => {
    const song = file("Intro: G D Em C\n\nG\nlinha a\n\nRefrão:\nC   G\ncanto a", "Hino.txt");
    assert.deepEqual(read(song), [["linha a", "", false], ["canto a", "Refrão", true]]);
    assert.equal(song.slides[1].chorded, "[C]cant[G]o a");
});

test("lyrics with no chord and no name come in as they are", () => {
    const text = "Primeira linha\nSegunda linha\n\nTerceira linha\n\n\n\nQuarta linha // suave";
    const song = file(text, "Hino.txt");
    assert.equal(song.lyrics, "Primeira linha\nSegunda linha\n\nTerceira linha\n\nQuarta linha // suave");
    assert.deepEqual(song.slides.map((s) => s.text), ["Primeira linha\nSegunda linha", "Terceira linha", "Quarta linha"]);
    assert.ok(song.slides.every((s) => !s.label && !s.is_chorus));
    assert.equal("song_key" in song, false);
});

// Audit DEZ-088: with no {soc}/{sov} the whole song was one slide.
test("ChordPro: a blank line parts the stanzas, inside a section too", () => {
    const plain = "{title: Hino}\n[G]linha a\nlinha b\n\nlinha c\nlinha d\n\n\nlinha e\nlinha f";
    assert.deepEqual(read(file(plain, "hino.cho")), [["linha a\nlinha b", "", false], ["linha c\nlinha d", "", false], ["linha e\nlinha f", "", false]]);
    for (const lines of [1, 2, 3]) for (const s of file(plain, "hino.cho", { lines }).slides) assert.ok(s.text.split("\n").every((row) => row.trim()), JSON.stringify(s.text));
    assert.deepEqual(file(plain, "hino.cho", { lines: 2 }).slides.map((s) => s.text), ["linha a\nlinha b", "linha c\nlinha d", "linha e\nlinha f"]);
    assert.deepEqual(read(file("{title: Hino}\n{soc}\ncanto a\n\ncanto b\n{eoc}\nlinha a", "hino.cho")), [["canto a", "Refrão", true], ["canto b", "Refrão", true], ["linha a", "Estrofe", false]]);
});

test("ChordPro: the chords, the parts, the key and the copyright come in", () => {
    const raw = "{title: Hino}\n{artist: Fulano}\n{key: G}\n{copyright: 2020 Fulano}\n{sov 1}\n[G]linha [D]a\n{eov}\n{soc}\n[C]canto [*suave]a\n{eoc}\n{c: Ponte}\nlinha b\n{start_of_chorus: Refrão final}\ncanto b\n{end_of_chorus}\n{sov: Verso 2}\n[G]  [D]\nlinha c\n{eov}";
    const song = file(raw, "x.pro");
    assert.deepEqual([song.title, song.artist, song.song_key, song.copyright], ["Hino", "Fulano", "G", "2020 Fulano"]);
    assert.deepEqual(read(song), [["linha a", "Estrofe 1", false], ["canto a", "Refrão", true], ["linha b", "Ponte", false], ["canto b", "Refrão final", true], ["linha c", "Estrofe 2", false]]);
    assert.equal(song.slides[0].chorded, "[G]linha [D]a");
    assert.equal(readSongFile("x.pro", raw).format, "ChordPro");
    clean(song);
});

test("ChordPro with the chords over the lines: they go into them, never to the projector", () => {
    const song = file("{title: Hino}\n{c: Refrão}\nG     D\nSanto é o Senhor", "hino.pro");
    assert.deepEqual(read(song), [["Santo é o Senhor", "Refrão", true]]);
    assert.equal(song.slides[0].chorded, "[G]Santo [D]é o Senhor");
});

test("Procurar letra na internet: the slides and the sung lines are the same rows", () => {
    for (const text of ["a\nb\n\nRefrão:\nc\nd", "[Verse 1]\na\nb\n\n[Instrumental]\n\n[Chorus]\nc", "a\nb\nc\n\nd"]) {
        for (const lines of [0, 1, 2]) {
            const song = songFromText(text, { title: "Hino", artist: "Fulano", lines });
            assert.deepEqual(song.slides.flatMap((s) => s.text.split("\n")), sungLines(song.lyrics).map((l) => l.text));
        }
    }
});

test("a file brought in before with no chords and no names is still the same song", () => {
    const raw = "[Primeira Parte]\nG     D\nSanto é o Senhor\n\nRefrão:\n C   G\nAleluia, aleluia";
    const old = { id: "1", title: "Hino", lyrics: "Santo é o Senhor\n\nAleluia, aleluia" };
    const { items } = importPlan([{ name: "Hino.txt", ...readSongFile("Hino.txt", raw) }], [old]);
    assert.deepEqual(items.map((it) => it.status), ["repeated"]);
});
