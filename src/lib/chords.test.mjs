import test from "node:test";
import assert from "node:assert/strict";
import { isChordToken, isChordLine, hasInlineChords, stripLine, stripChords, transposeInline, transposeChords, transposeKey, readKey, parseChordLine, byWords } from "./chords.js";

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
    assert.equal(transposeChords("G/B", 2), "A/C#", "root AND bass move");
    assert.equal(transposeInline("[G]Deus é [D/F#]fiel", 1), "[Ab]Deus é [Eb/G]fiel");
    assert.equal(transposeInline("[Final]\n[G]fim", 2), "[Final]\n[A]fim", "[Final] is not a chord (the old regex corrupted it to [Ginal])");
    assert.equal(transposeChords("Deus é fiel", 2), "Deus é fiel", "a lyric line in a legacy block is untouched (old bug: Deus -> Eeus)");
    assert.equal(transposeChords("G  D  Em  C", 2), "A  E  F#m  D");
    assert.equal(transposeChords("G  D\nDeus é fiel", 2), "A  E\nDeus é fiel");
    // Only notes move: an extension after the slash stays, the bass after it goes.
    assert.equal(transposeChords("D7/9/F#", 2), "E7/9/G#");
    assert.equal(transposeChords("E7/9/G#", -2), "D7/9/F#");
    assert.equal(transposeInline("[G]San[C7+]to [D7/9]é", 2), "[A]San[D7+]to [E7/9]é");
    assert.equal(transposeChords("(G  D  Em) 2x", 2), "(A  E  F#m) 2x");
    for (const c of BRAZILIAN) assert.equal(transposeChords(transposeChords(c, 2, "D"), -2, "E"), c, `${c} and back`);
});

// Audit DEZ-313: the new key decides the spelling, not the old chord's own
// accidental (G down to F gave A#, and a Tom "Sol" stayed behind).
test("transpose: flats and sharps are the new key's", () => {
    const inG = "[G]a [C]b [Am]c [D/F#]d [B7]e";
    assert.equal(transposeInline(inG, -2, "G"), "[F]a [Bb]b [Gm]c [C/E]d [A7]e");
    assert.equal(transposeInline(inG, 1, "G"), "[Ab]a [Db]b [Bbm]c [Eb/G]d [C7]e");
    assert.equal(transposeInline(inG, -1, "G"), "[F#]a [B]b [G#m]c [C#/F]d [A#7]e");
    assert.equal(transposeChords("G  C  Am\nDeus é fiel", -2, "G"), "F  Bb  Gm\nDeus é fiel");
    // A chord from outside the key keeps what it is: a flat third, a raised fourth.
    assert.equal(transposeInline("[C]a [Eb]b [Bb]c [D/F#]d", 2, "C"), "[D]a [F]b [C]c [E/G#]d");
    assert.equal(transposeInline("[C]a [Eb]b [Bb]c [D/F#]d", -5, "C"), "[G]a [Bb]b [F]c [A/C#]d");
    assert.equal(transposeInline("[Bb]a [Eb]b", -1, "Bb"), "[A]a [D]b");
    // Written with the old A#, it comes out right.
    assert.equal(transposeInline("[F]a [A#]b", 5, "F"), "[Bb]a [Eb]b");
    // No Tom: the first chord says the key.
    assert.equal(transposeInline("E [Em]a [C]b [D]c", -2), "E [Dm]a [Bb]b [C]c");
});

test("transpose: a semitone up and down gives back what was written", () => {
    for (const [key, text] of [
        ["Bb", "[Bb]a [Eb7M]b [F/A]c [Gm]d [Cm7]e"], ["Eb", "[Eb]a [Ab7M]b [Bb/D]c"], ["F", "[F]a [Bb]b [C/E]c [Dm]d"],
        ["C", "[C]a [Bb]b [Fm]c [E/G#]d [D/F#]e"], ["E", "[E]a [B/D#]b [C#m]c [F#m]d [G#7]e"], ["F#m", "[F#m]a [D]b [C#7]c [E/G#]d"], ["Dm", "[Dm]a [Bb]b [A7/C#]c"],
    ]) {
        for (const n of [1, -1, 2, -2, 3, -3, 5]) assert.equal(transposeInline(transposeInline(text, n, key), -n, transposeKey(key, n)), text, `${key} ${n}`);
        let [t, k] = [text, key];
        for (let i = 0; i < 12; i += 1) [t, k] = [transposeInline(t, 1, k), transposeKey(k, 1)];
        assert.deepEqual([t, k].map((x) => x.replace(/Gb/g, "F#")), [text, key], `${key} all the way round`);
    }
});

test("the Tom, written with letters or as Dó Ré Mi, moves with the chords; what is not a key stays", () => {
    const moved = (n, ...keys) => keys.map((k) => transposeKey(k, n));
    assert.deepEqual(moved(2, "Sol", "Ré", "Dó", "do", "Fá#m", "Si b", "Sibm", "Lá menor", "Sol maior", "Mi"), ["Lá", "Mi", "Ré", "Ré", "Sol#m", "Dó", "Dóm", "Si menor", "Lá maior", "Fá#"]);
    assert.deepEqual(moved(-2, "G", "Am", " D ", "g", "Cm7", "G/B"), ["F", "Gm", "C", "F", "Bbm7", "F/A"]);
    assert.deepEqual(moved(2, "Verso", "Casa", "Domingo", "Si bemol", "x", "", null), ["Verso", "Casa", "Domingo", "Si bemol", "x", "", ""]);
    assert.equal(transposeKey("G", 1, "#"), "G#", "a version whose own Tom is G#");
    assert.equal(transposeKey("F", 1, "#"), "F#");
    assert.equal(readKey("Verso"), null);
    assert.deepEqual(["C", "Dó", "c", "Am", "Lám", "Cmaj7", "C7M"].map((k) => { const { root, minor } = readKey(k); return [root, minor]; }), [[0, false], [0, false], [0, false], [3, true], [3, true], [0, false], [0, false]]);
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

// Owner 2026-12-22, mark 23 = A (DEZ-312): printed lyrics write "cante duas
// vezes" as //Santo é o Senhor//.
test("a row opened and closed with // is sung, without the marks; // suave and linha // 2x stay notes", async () => {
    const { sungRow, noteOf, stripNote, isNoteLine, hasNote, hasNotes, stripChords, notesOnly, dropNotes } = await import("./chords.js");
    for (const [row, words] of [
        ["//Santo é o Senhor//", "Santo é o Senhor"], ["  // Aleluia //  ", "Aleluia"], ["//: Santo é o Senhor ://", "Santo é o Senhor"], ["//:Santo://", "Santo"],
        ["//Glória, glória// //Aleluia//", "Glória, glória Aleluia"], ["//Glória// e //amém//", "Glória e amém"],
        ["//[G]Santo é o [D]Senhor//", "[G]Santo é o [D]Senhor"], ["[G]//Santo é o [D]Senhor//", "[G]Santo é o [D]Senhor"], ["//Santo é o [D]Senhor//[G]", "Santo é o [D]Senhor [G]"],
    ]) {
        assert.equal(stripNote(row), words, row);
        assert.deepEqual([hasNote(row), noteOf(row), isNoteLine(row)], [false, "", false], row);
    }
    // How many times, after the closing mark, is the musicians'.
    for (const [row, words, note] of [["//Santo é o Senhor// 2x", "Santo é o Senhor", "2x"], ["//Santo// (2x)", "Santo", "(2x)"], ["//:Santo:// bis", "Santo", "bis"]]) {
        assert.deepEqual([stripNote(row), noteOf(row), isNoteLine(row)], [words, note, false], row);
        assert.equal(sungRow(row), `${words} // ${note}`);
    }
    // The closing mark may stand apart from the words when only a count is after it.
    for (const [row, words, note] of [["// Santo é o Senhor // 2x", "Santo é o Senhor", "2x"], ["// Aleluia // (2 vezes)", "Aleluia", "(2 vezes)"], ["//Aleluia // Bis", "Aleluia", "Bis"], ["//: Santo ://2x", "Santo", "2x"]]) {
        assert.deepEqual([stripNote(row), noteOf(row)], [words, note], row);
    }
    // Three times, and a comma after the mark, which is the words'.
    for (const [row, words] of [["///Santo///", "Santo"], ["//Santo, santo//,", "Santo, santo,"], ["//Glória//, //amém//!", "Glória, amém!"], ["//: Santo ://.", "Santo."]]) assert.deepEqual([stripNote(row), noteOf(row)], [words, ""], row);
    // Notes as before: no closing mark, a count alone, a link, nothing in it.
    for (const row of ["// suave", "//suave", "// suave // forte", "// 2x //", "// (2x)", "// bis //", "//2 vezes//", "//", "////", "// ver https://x.org/a"]) assert.deepEqual([isNoteLine(row), sungRow(row)], [true, row], row);
    for (const row of ["linha // 2x", "a // b //", "https://x.org/a//", "linha"]) assert.equal(sungRow(row), row);
    // Only chords: how the band plays it, never the congregation's.
    for (const row of ["// G D/F# Em C //", "//: | G | D | :// 2x", "//[G] [D]//"]) assert.deepEqual([sungRow(row), stripChords(row)], [row, ""], row);
    assert.equal(stripNote("Rompe cadeias // 2x"), "Rompe cadeias");
    // The finding's own lyrics.
    const text = "Santo, santo\n//Santo é o Senhor//\nCantarei // de todo o coração\n// Aleluia //\n// suave";
    assert.equal(stripChords(text), "Santo, santo\nSanto é o Senhor\nCantarei\nAleluia");
    assert.equal(notesOnly("[G]//Santo// 2x\n// suave"), "Santo // 2x\n// suave");
    assert.equal(dropNotes("[G]//Santo// 2x\n// suave"), "[G]Santo");
    assert.equal(hasNotes("//Santo é o Senhor//"), false);
});

// DEZ-452: it split with a lookbehind, which Safari has only since 16.4: the
// Palco went black on an older iPad with a song with chords on air.
test("a line's segments cut into words, the chord on the first, every space kept", () => {
    assert.deepEqual(byWords(parseChordLine("[G]Deus é [D]fiel")), [{ chord: "G", text: "Deus " }, { chord: "", text: "é " }, { chord: "D", text: "fiel" }]);
    assert.deepEqual(byWords([{ chord: "C", text: "" }]), [{ chord: "C", text: "" }], "a chord with nothing under it");
    assert.deepEqual(byWords([{ chord: "", text: "  Santo\t Santo " }]), [{ chord: "", text: "  " }, { chord: "", text: "Santo\t " }, { chord: "", text: "Santo " }]);
    assert.deepEqual(byWords([{ chord: "Am", text: "   " }]), [{ chord: "Am", text: "   " }]);
});
