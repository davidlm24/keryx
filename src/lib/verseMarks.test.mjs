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
    // A slide saved before they were kept: the numbers in sequence, as ever.
    assert.deepEqual(verseNumbers("16 a 17 b", undefined), [16, 17]);
});
