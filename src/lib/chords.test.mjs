import test from "node:test";
import assert from "node:assert/strict";
import { isChordToken, isChordLine, hasInlineChords, stripLine, stripChords, transposeChord, transposeInline, transposeLine, transposeChords, parseChordLine } from "./chords.js";

test("chord tokens: real chords in, markers and words out", () => {
    for (const ok of ["G", "Am", "Am7", "A7", "G/B", "D/F#", "C#m", "Bb", "F#m7", "C7(9)", "Am7(b5)", "Gsus4", "Dsus", "Dadd9", "E7M", "Cº", "C°", "Em"]) {
        assert.ok(isChordToken(ok), `${ok} is a chord`);
    }
    for (const bad of ["Verso", "Verso 1", "Refrão", "Coro", "Ponte", "Final", "Bridge", "Instrumental", "x2", "Deus", "Ele", "Glória", "Casa", "Dados", ""]) {
        assert.ok(!isChordToken(bad), `${bad} is not a chord`);
    }
    assert.ok(isChordLine("C   G/B   Am7   F"));
    assert.ok(isChordLine("[G] [D]"));
    assert.ok(!isChordLine("E o amor permanece"));
});

// The spellings a Brazilian cifra uses (audit DEZ-307): read as words, they
// went to the projector and stayed behind when the song was transposed.
const BRAZILIAN = ["C7+", "D7+", "Bb7+", "G5+", "C7/9", "G6/9", "A7/4", "A4/7", "E7/4", "F#m7/9", "D7/9/F#", "G7(9)(13)", "Cm7-5", "Bm7/5-", "D7sus4(9)", "C/9", "A7/13-", "C7(9/11+)", "Am7b5", "E7#9", "C#º7", "Fm(add9)", "C7M(9)", "D4", "Cmaj7"];
test("chord tokens: the Brazilian spellings", () => {
    for (const ok of BRAZILIAN) {
        assert.ok(isChordToken(ok), `${ok} is a chord`);
        assert.equal(stripChords(`[${ok}]Santo é o Se[${ok}]nhor`), "Santo é o Senhor", ok);
        assert.ok(isChordLine(`G  ${ok}  D`), `a row with ${ok}`);
    }
    for (const bad of ["C/7/x", "C+a", "D/Deus", "A/2x", "Bis", "Em Ti", "G-", "Ce", "Dó", "Adonai", "2x", "7+", "(9)", "C()"]) assert.ok(!isChordToken(bad), `${bad} is not a chord`);
    // A long run is read one way only: refused at once, never retried.
    for (const run of ["1", "7+9", "sus4", "7-5+", "7M"]) assert.ok(!isChordToken(`C${run.repeat(2000)}x`), run);
});

test("a chords row keeps its bars and how many times", () => {
    for (const ok of ["| G | D/F# |", "G  D  Em  C  2x", "G  D  (2x)", "(G  D  Em)", "G - D - Em"]) assert.ok(isChordLine(ok), ok);
    for (const bad of ["2x", "|", "- -", "", "Santo 2x"]) assert.ok(!isChordLine(bad), bad);
});

test("stripping: chords out, markers and literal brackets stay", () => {
    assert.equal(stripLine("[G]Deus é [D]fiel"), "Deus é fiel");
    assert.equal(stripLine("Canta [x2] agora"), "Canta [x2] agora", "a non-chord bracket is text");
    assert.equal(stripChords("[Verso]\n[G]Deus é [D]fiel\n[G] [D]\nSanto é Ele"), "[Verso]\nDeus é fiel\nSanto é Ele", "a chords-only line disappears; the marker stays");
    assert.equal(stripChords("sem acordes"), "sem acordes");
    assert.ok(hasInlineChords("la [G] la") && !hasInlineChords("[Refrão]\nla la"));
});

test("transpose: inline brackets only; slash chords; words untouched", () => {
    assert.equal(transposeChord("G/B", 2), "A/C#", "root AND bass move");
    assert.equal(transposeInline("[G]Deus é [D/F#]fiel", 1), "[G#]Deus é [D#/G]fiel");
    assert.equal(transposeInline("[Final]\n[G]fim", 2), "[Final]\n[A]fim", "[Final] is not a chord (the old regex corrupted it to [Ginal])");
    assert.equal(transposeLine("Deus é fiel", 2), "Deus é fiel", "a lyric line in a legacy block is untouched (old bug: Deus -> Eeus)");
    assert.equal(transposeLine("G  D  Em  C", 2), "A  E  F#m  D");
    assert.equal(transposeChords("G  D\nDeus é fiel", 2), "A  E\nDeus é fiel");
    // Only notes move: an extension after the slash stays, the bass after it goes.
    assert.equal(transposeChord("D7/9/F#", 2), "E7/9/G#");
    assert.equal(transposeChord("E7/9/G#", -2), "D7/9/F#");
    assert.equal(transposeInline("[G]San[C7+]to [D7/9]é", 2), "[A]San[D7+]to [E7/9]é");
    assert.equal(transposeLine("(G  D  Em) 2x", 2), "(A  E  F#m) 2x");
    for (const c of BRAZILIAN) assert.equal(transposeChord(transposeChord(c, 2), -2), c.replace("Bb", "A#"), `${c} and back`);
});

test("parseChordLine: segments with the chord riding the text after it", () => {
    assert.deepEqual(parseChordLine("[G]Deus é [D]fiel"), [{ chord: "G", text: "Deus é " }, { chord: "D", text: "fiel" }]);
    assert.deepEqual(parseChordLine("intro [G]"), [{ chord: null, text: "intro " }, { chord: "G", text: "" }]);
    assert.deepEqual(parseChordLine("sem acordes"), [{ chord: null, text: "sem acordes" }]);
    assert.deepEqual(parseChordLine("la [x2] [G]fim"), [{ chord: null, text: "la [x2] " }, { chord: "G", text: "fim" }]);
});

test("notes: // marks a musicians' note, alone or after the line; :// is a link", async () => {
    const { noteOf, stripNote, isNoteLine, hasNotes, stripChords, notesOnly, dropNotes } = await import("./chords.js");
    assert.equal(noteOf("// suave"), "suave");
    assert.equal(noteOf("Rompe [G]cadeias // 2x"), "2x");
    assert.equal(stripNote("Rompe [G]cadeias // 2x"), "Rompe [G]cadeias");
    assert.equal(isNoteLine("  // suave"), true);
    assert.equal(isNoteLine("a // b"), false);
    assert.equal(hasNotes("http://x.org\nhttps://y"), false);
    assert.equal(stripChords("// suave\n[G]Tua presença // 2x\n[Refrão]"), "Tua presença\n[Refrão]");
    assert.equal(notesOnly("// suave\n[G]Tua [D]presença // 2x\n[G] [D]"), "// suave\nTua presença // 2x");
    assert.equal(dropNotes("// suave\n[G]Tua presença // 2x"), "[G]Tua presença");
});
