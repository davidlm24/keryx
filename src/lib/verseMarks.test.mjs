import test from "node:test";
import assert from "node:assert/strict";
import { verseSegments, verseNumbers, withoutVerseMarks } from "./verseMarks.js";

test("verse marks follow the sequence; other numbers stay text", () => {
    assert.deepEqual(verseSegments("16 Porque Deus amou o mundo 17 Porque Deus enviou"), [
        { n: 16, text: "Porque Deus amou o mundo" },
        { n: 17, text: "Porque Deus enviou" },
    ]);
    assert.deepEqual(verseNumbers("5 Adão viveu ao todo 930 anos e morreu."), [5], "930 is not a verse");
    assert.deepEqual(verseNumbers("3 Texto do versículo 3 para o teste"), [3], "a repeated number is text");
    assert.deepEqual(verseNumbers("1 a 2 b 3 c"), [1, 2, 3]);
    assert.deepEqual(verseSegments("Sem número aqui"), [{ n: null, text: "Sem número aqui" }]);
    assert.deepEqual(verseNumbers("Salmo 23 O Senhor"), [], "a mark must open the text");
    assert.deepEqual(verseSegments("1 Eram 40 2 Depois"), [{ n: 1, text: "Eram 40" }, { n: 2, text: "Depois" }], "a verse that ends in a number");
});

// A Bíblia slide says its verses in its label ("v. 20–22", a cut one
// "v. 16–17 (2/3)"): with it a gap in the edition's numbering or a piece that
// starts mid-verse still shows its marks (audit 2026-12-20, DEZ-185/186).
test("with the slide's label, a gap in the numbering keeps the marks after it", () => {
    assert.deepEqual(verseNumbers("20 Por causa da fé 22 Reunidos na Galileia", "v. 20–22"), [20, 22], "an edition with no verse 21");
    assert.equal(withoutVerseMarks("20 Por causa da fé 22 Reunidos", "v. 20–22"), "Por causa da fé Reunidos", "números ocultos hides it too");
    assert.deepEqual(verseNumbers("20 Por causa da fé 22 Reunidos na Galileia"), [20], "no label: in sequence only, as before");
    assert.deepEqual(verseNumbers("10 Vieram 12 homens 11 Então 12 Disse", "v. 10–12"), [10, 11, 12], "the sequence comes first: 12 homens is text");
    assert.deepEqual(verseNumbers("5 Adão viveu ao todo 930 anos e morreu.", "v. 5"), [5]);
    assert.equal(withoutVerseMarks("5 Vieram 6 mil homens", "v. 5"), "Vieram 6 mil homens", "a number past the slide's verses is text");
    assert.deepEqual(verseSegments("16 17 homens vieram 17 Depois", "v. 16–17"), [{ n: 16, text: "17 homens vieram" }, { n: 17, text: "Depois" }], "a verse that opens with a number");
    assert.deepEqual(verseSegments("", "v. 5"), [{ n: null, text: "" }]);
    assert.deepEqual(verseNumbers("2 outra 3 mais", "v. 1–3"), [2, 3], "a second edition without the first verse");
});

test("a later piece of a cut slide marks the verse that starts inside it", () => {
    assert.deepEqual(verseSegments("para que todo o que nele crê 17 Porque Deus enviou", "v. 16–17 (2/3)"), [
        { n: null, text: "para que todo o que nele crê" },
        { n: 17, text: "Porque Deus enviou" },
    ]);
    assert.deepEqual(verseNumbers("e ficaram ali 16 homens", "v. 16 (2/2)"), [], "the verse it goes on from is no mark");
    assert.deepEqual(verseNumbers("Sem número aqui", "v. 16 (2/2)"), []);
});

// The outputs' pages open on TVs whose browser may be from before 2021: no
// Array.prototype.at there, and a throw here is a screen with no verse at all.
test("runs on a browser without Array.prototype.at", () => {
    const at = Object.getOwnPropertyDescriptor(Array.prototype, "at");
    delete Array.prototype.at;
    let nums, plain;
    try { nums = verseNumbers("16 Porque 17 Deus", "v. 16–17"); plain = withoutVerseMarks("16 Porque 17 Deus"); } finally { Object.defineProperty(Array.prototype, "at", at); }
    assert.deepEqual(nums, [16, 17]);
    assert.equal(plain, "Porque Deus");
});

test("a verse that ends in a number does not hide the next one's mark (DEZ-457)", () => {
    assert.deepEqual(verseSegments("16 Eram 16 17 Texto"), [{ n: 16, text: "Eram 16" }, { n: 17, text: "Texto" }]);
});

test("the slide's own marks say which numbers are verses (DEZ-190)", () => {
    // A number of the text that happens to be the next verse's.
    const s = "5 Vieram 6 mil homens. 6 E 3 mil carros.";
    const marks = [[5, 0], [6, 23]];
    assert.deepEqual(verseSegments(s, marks), [{ n: 5, text: "Vieram 6 mil homens." }, { n: 6, text: "E 3 mil carros." }]);
    assert.equal(withoutVerseMarks(s, marks), "Vieram 6 mil homens. E 3 mil carros.");
    assert.equal(withoutVerseMarks("5 Vieram 6 mil homens.", [[5, 0]]), "Vieram 6 mil homens.");
    // Verses out of sequence (Ctrl + click, a verse the edition leaves out).
    assert.deepEqual(verseNumbers("3 a 5 b 9 c", [[3, 0], [5, 4], [9, 8]]), [3, 5, 9]);
    // The rest of verse 2, then 3: no number opens the text, it is verse 2's.
    assert.deepEqual(verseSegments("resto do dois 3 tres", [[2], [3, 14]]), [{ n: null, text: "resto do dois" }, { n: 3, text: "tres" }]);
    assert.deepEqual(verseNumbers("resto do dois 3 tres", [[2], [3, 14]]), [2, 3]);
    assert.deepEqual(verseSegments("2 mil homens", [[1]]), [{ n: null, text: "2 mil homens" }]);
    // Verses picked apart, on a slide without marks: its label says the gap.
    assert.deepEqual(verseNumbers("28 a 38 b 39 c", "v. 28,38–39"), [28, 38, 39]);
    assert.deepEqual(verseNumbers("fim do 28 38 b 39 c", "v. 28,38–39 (2/2)"), [38, 39]);
    // A slide saved before they were kept: the numbers in sequence, as ever.
    assert.deepEqual(verseNumbers("16 a 17 b", undefined), [16, 17]);
});
