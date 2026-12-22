import test from "node:test";
import assert from "node:assert/strict";
import { editionNote, readReference, referencePassage } from "./biblePassage.js";

const VERSES = [1, 2, 3, 4].map((n) => ({ number: n, text: `texto ${n}` }));
// readChapter as the app answers: the NAA is off the internet, the NVI not here.
const read = async (wanted) => {
    if (wanted === "NAA") return { verses: VERSES, version: "ACF", fellBack: "NAA" };
    if (wanted === "NVI") return { verses: VERSES, version: "ACF", fellBack: null };
    if (wanted === "KJA") throw new Error("não abriu");
    return { verses: VERSES, version: wanted, fellBack: null };
};
const ROMANS = { book: "Romanos", chapter: 8, verseStart: 2, verseEnd: 3 };
const PSALM = { book: "Salmos", chapter: 23, verseStart: null, verseEnd: null };

test("the edition that came instead of the one wanted is said, else nothing (DEZ-192)", async () => {
    assert.equal(editionNote({ wanted: "NAA", version: "ACF", fellBack: "NAA" }), "NAA sem internet · usando a ACF.");
    assert.equal(editionNote({ wanted: "NVI", version: "ACF", fellBack: null }), "NVI não está instalada · usando a ACF.");
    assert.equal(editionNote({ wanted: "ACF", version: "ACF", fellBack: null }), "");
    // A name that left the list is not an edition the operator misses.
    assert.equal(editionNote({ wanted: "BKJ1611", version: "KJA", fellBack: null }), "");
    assert.equal((await readReference(ROMANS, { wanted: "NAA" }, read)).note, "NAA sem internet · usando a ACF.");
});

test("a reference is read with the 2ª versão, or without it when that one cannot be read (DEZ-201)", async () => {
    const two = await readReference(ROMANS, { wanted: "ACF", second: "ARA" }, read);
    assert.deepEqual([two.version, two.pair.version, two.pair.verses.length, two.note], ["ACF", "ARA", 4, ""]);
    for (const second of ["", "ACF", "KJA", "NVI"]) assert.equal((await readReference(ROMANS, { wanted: "ACF", second }, read)).pair, null, second);
});

test("the two editions are read at once, and a phone does not wait for a slow 2ª versão (DEZ-021)", async () => {
    const asked = [];
    let answer = {};
    const slow = (wanted) => { asked.push(wanted); return new Promise((r) => { answer[wanted] = () => r({ verses: VERSES, version: wanted, fellBack: null }); }); };
    const both = readReference(ROMANS, { wanted: "ACF", second: "ARA" }, slow);
    assert.deepEqual(asked.sort(), ["ACF", "ARA"], "neither waits for the other");
    answer.ACF(); answer.ARA();
    assert.equal((await both).pair.version, "ARA");
    // The 2ª never comes: the passage goes alone after pairMs.
    const phone = readReference(ROMANS, { wanted: "ACF", second: "ARA", pairMs: 5 }, slow);
    answer.ACF();
    const got = await phone;
    assert.deepEqual([got.version, got.pair], ["ACF", null]);
    // One edition that fails is the whole failure; the other's never is.
    await assert.rejects(readReference(ROMANS, { wanted: "KJA", second: "ACF", pairMs: 5 }, read), /não abriu/);
});

test("the passage follows Versículos por slide, the 2ª versão and the theme's measure (DEZ-201)", () => {
    const asked = [];
    const fitFor = (kind, pair) => { asked.push([kind, pair]); return null; };
    const one = referencePassage({ ref: ROMANS, version: "ACF", verses: VERSES, pair: null, prefs: { bible_verses_per_slide: "1" }, fitFor });
    assert.deepEqual([one.reference, one.verses, one.slides.map((s) => s.label)], ["Romanos 8:2-3 · ACF", "2-3", ["v. 2", "v. 3"]]);
    const pair = { version: "ARA", verses: VERSES };
    const two = referencePassage({ ref: ROMANS, version: "ACF", verses: VERSES, pair, prefs: { bible_verses_per_slide: "2", bible_pair: "stack" }, fitFor });
    assert.deepEqual([two.slides.length, two.slides[0].label, two.slides[0].pair.version], [1, "v. 2–3", "ARA"]);
    assert.deepEqual(asked, [["bible", null], ["bible", "stack"]]);
});

test("a reference with no verses is the whole chapter, named so", () => {
    const p = referencePassage({ ref: PSALM, version: "ACF", verses: VERSES, prefs: { bible_verses_per_slide: "3" } });
    assert.deepEqual([p.reference, p.verses, p.slides.map((s) => s.label)], ["Salmos 23 · ACF", "", ["v. 1–3", "v. 4"]]);
    // Verses the edition does not have: no passage.
    assert.equal(referencePassage({ ref: { ...ROMANS, verseStart: 90, verseEnd: 91 }, version: "ACF", verses: VERSES, prefs: {} }), null);
    assert.equal(referencePassage({ ref: PSALM, version: "ACF", verses: [], prefs: {} }), null);
});
