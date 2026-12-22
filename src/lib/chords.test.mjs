import test from "node:test";
import assert from "node:assert/strict";
import { isChordToken, isChordLine, hasInlineChords, stripLine, stripChords, transposeChord, transposeInline, transposeLine, transposeChords, chordLinesToInline, parseChordLine, keyChords, byWords } from "./chords.js";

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
});

test("chords-over-lyrics becomes inline at each chord's column", () => {
    const raw = "G        D\nDeus é   fiel\n\nEm\nSanto";
    assert.equal(chordLinesToInline(raw), "[G]Deus é   [D]fiel\n\n[Em]Santo");
    assert.equal(chordLinesToInline("C\n"), "", "a chord line with nothing under it is dropped");
    const past = chordLinesToInline("C      G\ncurto");
    assert.equal(past, "[C]curto[G]", "a chord past the line's end is appended");
});

test("parseChordLine: segments with the chord riding the text after it", () => {
    assert.deepEqual(parseChordLine("[G]Deus é [D]fiel"), [{ chord: "G", text: "Deus é " }, { chord: "D", text: "fiel" }]);
    assert.deepEqual(parseChordLine("intro [G]"), [{ chord: null, text: "intro " }, { chord: "G", text: "" }]);
    assert.deepEqual(parseChordLine("sem acordes"), [{ chord: null, text: "sem acordes" }]);
    assert.deepEqual(parseChordLine("la [x2] [G]fim"), [{ chord: null, text: "la [x2] " }, { chord: "G", text: "fim" }]);
});

test("keyChords: the chords of the song's key, for the editor's chips", () => {
    assert.deepEqual(keyChords("D"), ["D", "Em", "F#m", "G", "A", "Bm"]);
    assert.deepEqual(keyChords("Am"), ["Am", "C", "Dm", "Em", "F", "G"]);
    assert.deepEqual(keyChords("F"), ["F", "Gm", "Am", "Bb", "C", "Dm"], "flat keys spell flats");
    assert.deepEqual(keyChords("Bb"), ["Bb", "Cm", "Dm", "Eb", "F", "Gm"]);
    assert.deepEqual(keyChords("Dm"), ["Dm", "F", "Gm", "Am", "Bb", "C"]);
    assert.deepEqual(keyChords("F#m"), ["F#m", "A", "Bm", "C#m", "D", "E"]);
    assert.deepEqual(keyChords("Cmaj7"), ["C", "Dm", "Em", "F", "G", "Am"], "maj is not minor");
    assert.deepEqual(keyChords(""), []);
    assert.deepEqual(keyChords("Verso"), []);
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

// DEZ-452: it split with a lookbehind, which Safari has only since 16.4: the
// Palco went black on an older iPad with a song with chords on air.
test("a line's segments cut into words, the chord on the first, every space kept", () => {
    assert.deepEqual(byWords(parseChordLine("[G]Deus é [D]fiel")), [{ chord: "G", text: "Deus " }, { chord: "", text: "é " }, { chord: "D", text: "fiel" }]);
    assert.deepEqual(byWords([{ chord: "C", text: "" }]), [{ chord: "C", text: "" }], "a chord with nothing under it");
    assert.deepEqual(byWords([{ chord: "", text: "  Santo\t Santo " }]), [{ chord: "", text: "  " }, { chord: "", text: "Santo\t " }, { chord: "", text: "Santo " }]);
    assert.deepEqual(byWords([{ chord: "Am", text: "   " }]), [{ chord: "Am", text: "   " }]);
});
