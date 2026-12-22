// node --test src/lib/songParts.test.mjs   (npm test)
import test from "node:test";
import assert from "node:assert/strict";
import { partRow, readBlocks, withoutPartRows } from "./songParts.js";

test("a row that is a part's name: any [Name] that is not a chord, with its repeat note or its chords", () => {
    const name = (row, opts) => partRow(row, opts)?.name ?? null;
    for (const [row, want] of [["[Refrão]", "Refrão"], ["  [Primeira Parte] ", "Primeira Parte"], ["[Refrão] (2x)", "Refrão"], ["[Refrão](2 Vezes)", "Refrão"], ["[Coro][2x]", "Coro"], ["[Refrão]:", "Refrão"], ["[Final] G  D", "Final"], ["[Intro] G  D/F#  Em  C", "Intro"], ["[Solo] (G  D  Em) 2x", "Solo"], ["[Refrão] [G] [D]", "Refrão"], ["[Todos]", "Todos"]]) assert.equal(name(row), want, row);
    for (const row of ["[G]", "[C7(9)]", "[G] [D]", "[G]Deus é [D]fiel", "Santo [2x]", "[Refrão] Santo é o Senhor", "Refrão:", "", "[]"]) assert.equal(name(row), null, row);
    assert.equal(partRow("[Intro] G  D").bars, true);
    assert.equal(partRow("[Intro] 2x").bars, false);
});

test("the names with no brackets, only where they are asked for (a file brought in)", () => {
    const name = (row) => partRow(row, { bare: true })?.name ?? null;
    for (const [row, want] of [["Refrão:", "Refrão"], ["REFRÃO", "REFRÃO"], ["Verso 2", "Verso 2"], ["Estrofe 1:", "Estrofe 1"], ["Primeira parte", "Primeira parte"], ["2ª Estrofe:", "2ª Estrofe"], ["Parte 2:", "Parte 2"], ["Refrão 2x", "Refrão"], ["Refrão (2x):", "Refrão"], ["Pré-refrão", "Pré-refrão"], ["Pós-Refrão:", "Pós-Refrão"], ["Intro: G  D  Em  C", "Intro"], ["Introdução -", "Introdução"], ["Ponte)", "Ponte"], ["Instrumental", "Instrumental"], ["Tag", "Tag"]]) assert.equal(name(row), want, row);
    for (const row of ["Final feliz", "Ponte A", "Coro santo", "Parte de mim", "Solene", "Versos", "Primeira vez", "Refrão: Santo", "Santo"]) assert.equal(name(row), null, row);
});

test("blocks: a blank line ends one, and so does a name in the middle of a stanza", () => {
    const of = (text) => readBlocks(text).map((b) => [b.notes, b.name, b.rows]);
    assert.deepEqual(of("a\nb\n[Refrão]\nc\n\nd"), [[[], "", ["a", "b"]], [[], "Refrão", ["c"]], [[], "", ["d"]]]);
    // The notes above a name are the name's; under a name with nothing else, that one's.
    assert.deepEqual(of("// n\n[Refrão]\na\n// m\n[Verso]\nb\n// fim"), [[["// n"], "Refrão", ["a"]], [["// m"], "Verso", ["b", "// fim"]]]);
    assert.deepEqual(of("[Instrumental]\n// só teclado\n[Refrão]\na"), [[[], "Instrumental", ["// só teclado"]], [[], "Refrão", ["a"]]]);
    // How many times is not a part inside a stanza.
    assert.deepEqual(of("a\n[2x]\nb"), [[[], "", ["a", "[2x]", "b"]]]);
});

test("a saved song with names left in its slides reads without them, each mark on its line", () => {
    const song = {
        slides: [
            { text: "Santo\nSanto", is_chorus: true, start: 5 },
            { text: "[Segunda Parte]\nOutra linha\nmais uma", is_chorus: true, start: 9 },
            { text: "[Final] G  D", label: "Refrão", is_chorus: true },
            { text: "a\n[Refrão]\nb", chorded: "[G]a\n[Refrão]\nb" },
        ],
        line_starts: [5, null, 9, null, null, null, 20, 21, null],
    };
    const got = withoutPartRows(song);
    assert.deepEqual(got.slides, [
        { text: "Santo\nSanto", is_chorus: true, start: 5 },
        { text: "Outra linha\nmais uma", start: 9, label: "Segunda Parte" },
        { text: "", label: "Final" },
        { text: "a\nb", chorded: "[G]a\nb" },
    ]);
    assert.deepEqual(got.line_starts, [5, null, 9, null, null, 20, 21], "the name's mark goes to the line after it");
    const plain = { slides: [{ text: "Canta [2x]\n[2x]" }], line_starts: [1, 2] };
    assert.equal(withoutPartRows(plain), plain, "nothing to take out: the same song");
});
