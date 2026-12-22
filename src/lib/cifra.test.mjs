// node --test src/lib/cifra.test.mjs   (npm test)
import test from "node:test";
import assert from "node:assert/strict";
import { chordLinesToInline, keyChords } from "./cifra.js";
import { stripChords } from "./chords.js";

test("chords-over-lyrics becomes inline at each chord's column", () => {
    const raw = "G        D\nDeus é   fiel\n\nEm\nSanto";
    assert.equal(chordLinesToInline(raw), "[G]Deus é   [D]fiel\n\n[Em]Santo");
    assert.equal(chordLinesToInline("C\n"), "", "a chord line with nothing under it is dropped");
    const past = chordLinesToInline("C      G\ncurto");
    assert.equal(past, "[C]curto[G]", "a chord past the line's end is appended");
});

// Audit DEZ-301: a chord past the end of the line landed inside the one put
// in before it ("[G]San[D]to[[Em]C]").
test("chords past the end of the line follow each other, never one inside the other", () => {
    assert.equal(chordLinesToInline("G  D  Em  C\nSanto"), "[G]San[D]to[Em][C]");
    assert.equal(chordLinesToInline("G D Em C\nEu"), "[G]Eu[D][Em][C]");
    assert.equal(chordLinesToInline("G         D        Em\nAleluia"), "[G]Aleluia[D][Em]");
});

test("the first row's chords keep their column under blank lines (the editor pastes it whole)", () => {
    assert.equal(chordLinesToInline("\n\n      G\nSanto é o Senhor"), "Santo [G]é o Senhor");
});

test("any columns: the sung text never changes and the chords keep their order", () => {
    let seed = 7;
    const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
    const names = ["G", "D/F#", "Em", "C7(9)", "Am7", "Bb", "F#m7/9", "C7+"];
    const lyrics = ["Eu", "Santo", "Te louvarei, Senhor", "Aleluia, aleluia", "Quão grande és Tu"];
    for (let i = 0; i < 2000; i += 1) {
        const chords = Array.from({ length: 1 + rnd(6) }, () => names[rnd(names.length)]);
        const row = chords.map((c) => " ".repeat(1 + rnd(7)) + c).join("");
        const lyric = lyrics[rnd(lyrics.length)];
        const inline = chordLinesToInline(`${row}\n${lyric}`);
        assert.equal(stripChords(inline), lyric, `${row}|${lyric}`);
        assert.deepEqual([...inline.matchAll(/\[([^\][]+)\]/g)].map((m) => m[1]), chords, `${row}|${lyric}`);
    }
});

test("a part's name or a note under the chords is never written into", () => {
    assert.equal(chordLinesToInline("G  D\n[Refrão]\nSanto"), "[Refrão]\nSanto");
    assert.equal(chordLinesToInline("G  D\nRefrão:\nSanto"), "Refrão:\nSanto");
    assert.equal(chordLinesToInline("G  D\n// suave\nSanto"), "// suave\n[G]San[D]to");
    assert.equal(chordLinesToInline("G       D\nSanto // suave"), "[G]Santo[D] // suave", "nor into the note after the words");
});

test("the chord keeps its parentheses; the row's own and its bars go", () => {
    assert.equal(chordLinesToInline("C7(9)\nSanto"), "[C7(9)]Santo");
    assert.equal(chordLinesToInline("(C7(9)   Am7(b5))\nSanto Santo"), "[C7(9)]Santo San[Am7(b5)]to");
    assert.equal(chordLinesToInline("| G    | D   |  2x\nSanto, Santo"), "Sa[G]nto, Sa[D]nto");
    assert.equal(chordLinesToInline("[G]   [D]\nSanto é"), "[G]Santo [D]é");
});

test("keyChords: the chords of the song's key, for the editor's chips", () => {
    assert.deepEqual(keyChords("D"), ["D", "Em", "F#m", "G", "A", "Bm"]);
    assert.deepEqual(keyChords("Am"), ["Am", "C", "Dm", "Em", "F", "G"]);
    assert.deepEqual(keyChords("F"), ["F", "Gm", "Am", "Bb", "C", "Dm"], "flat keys spell flats");
    assert.deepEqual(keyChords("Bb"), ["Bb", "Cm", "Dm", "Eb", "F", "Gm"]);
    assert.deepEqual(keyChords("Dm"), ["Dm", "F", "Gm", "Am", "Bb", "C"]);
    assert.deepEqual(keyChords("F#m"), ["F#m", "A", "Bm", "C#m", "D", "E"]);
    assert.deepEqual(keyChords("Dó"), ["C", "Dm", "Em", "F", "G", "Am"], "Dó is not D (audit DEZ-313)");
    assert.deepEqual(keyChords("Sol menor"), ["Gm", "Bb", "Cm", "Dm", "Eb", "F"]);
    assert.deepEqual(keyChords("Casa"), []);
    assert.deepEqual(keyChords("Cmaj7"), ["C", "Dm", "Em", "F", "G", "Am"], "maj is not minor");
    assert.deepEqual(keyChords(""), []);
    assert.deepEqual(keyChords("Verso"), []);
});

// DEZ-312: a repeated row under its chords.
test("chords over a row opened and closed with // go into its words, never into the marks", () => {
    assert.equal(chordLinesToInline("G        D\n//Santo é o Senhor//"), "//[G]Santo é[D] o Senhor//");
    assert.equal(chordLinesToInline("G                    D\n//: Santo é o Senhor ://"), "//: [G]Santo é o Senhor[D] ://");
    assert.equal(chordLinesToInline(" G                     D\n//Santo é o Senhor// 2x"), "//[G]Santo é o Senhor[D]// 2x");
    for (const row of ["//[G]Santo é[D] o Senhor//", "//: [G]Santo é o Senhor[D] ://", "//[G]Santo é o Senhor[D]// 2x"]) assert.equal(stripChords(row), "Santo é o Senhor");
    assert.equal(chordLinesToInline("G\n///Santo///"), "///[G]Santo///");
    assert.equal(chordLinesToInline("G           D\n// Aleluia // 2x"), "// [G]Aleluia[D] // 2x");
});
