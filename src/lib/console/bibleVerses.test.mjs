import test from "node:test";
import assert from "node:assert/strict";
import { rangeLabel, numsFromLabel, notePassage, copyText, missingWords, verseStep, groupVerses, referenceNums, passageOf, chapterOf, chapterOnAir, airVerse, airVerses, airPassage, slideWithVerse, rebuiltIndex, verseNear, airStyle } from "./bibleVerses.js";
import { verseNumbers } from "../verseMarks.js";

const verses = [1, 2, 3, 4, 5].map((n) => ({ number: n, text: `texto ${n}` }));
const at = { version: "NVI", book: "João", chapter: 3 };

test("ranges read as the reference does", () => {
    assert.equal(rangeLabel([5, 3, 4, 9]), "3-5,9");
    assert.equal(rangeLabel([16]), "16");
    assert.equal(rangeLabel([]), "");
});

test("verses group per slide: by count, or by length", () => {
    assert.deepEqual(groupVerses(verses.slice(0, 3), "2").map((s) => s.label), ["v. 1–2", "v. 3"]);
    assert.deepEqual(groupVerses([1, 3, 4].map((n) => ({ number: n, text: "x" })), "3").map((s) => s.label), ["v. 1,3–4"], "verses picked apart keep the gap");
    assert.equal(groupVerses(verses, "1").length, 5);
    const long = [{ number: 1, text: "a".repeat(200) }, { number: 2, text: "b".repeat(50) }];
    assert.equal(groupVerses(long, "auto").length, 2);
    assert.equal(groupVerses(verses, "auto").length, 1);
});

test("a parsed reference names its verses; a chapter names none", () => {
    assert.deepEqual(referenceNums({ verseStart: 16, verseEnd: 18 }), [16, 17, 18]);
    assert.deepEqual(referenceNums({ verseStart: 16 }), [16]);
    assert.deepEqual(referenceNums({ verseStart: null }), []);
});

test("several verses are that passage, with the version in its reference", () => {
    const p = passageOf({ verses, nums: [2, 3], how: "1", ...at });
    assert.equal(p.reference, "João 3:2-3 · NVI");
    assert.equal(p.verses, "2-3");
    assert.deepEqual(p.slides.map((s) => s.text), ["2 texto 2", "3 texto 3"]);
    assert.equal(passageOf({ verses, nums: [9], ...at }), null);
    assert.equal(passageOf({ verses, nums: [2], ...at, version: null }), null);
});

test("one verse is its whole chapter, starting there", () => {
    const ch = chapterOf({ verses, n: 4, ...at });
    assert.equal(ch.title, "João 3:4");
    assert.equal(ch.index, 3);
    assert.equal(ch.passage.slides.length, 5);
    assert.equal(ch.passage.slides[3].ref, "João 3:4 · NVI");
    assert.deepEqual(ch.ref, { book: "João", chapter: 3, version: "NVI", how: "1", wholeChapter: true });
    assert.equal(chapterOf({ verses, n: 40, ...at }), null);
});

test("the chapter on air is recognised only in the same version", () => {
    const onAir = { ref: { wholeChapter: true, book: "João", chapter: "3", version: "NVI" } };
    assert.equal(chapterOnAir(onAir, at), true);
    assert.equal(chapterOnAir(onAir, { ...at, version: "ARA" }), false);
    assert.equal(chapterOnAir({ ref: { book: "João", chapter: 3, version: "NVI" } }, at), false);
    assert.equal(chapterOnAir(null, at), false);
});

// Rodada P (P2-2): a second edition on screen, joined to each slide by verse number.
const nvi = [1, 2, 3, 5].map((n) => ({ number: n, text: `outra ${n}` }));
const pair = { version: "ACF", verses: nvi };

test("a second edition rides each slide by verse number, with its sigla", () => {
    const s = groupVerses(verses.slice(0, 4), "2", pair);
    assert.deepEqual(s.map((x) => x.pair), [{ text: "1 outra 1 2 outra 2", version: "ACF", marks: [[1, 0], [2, 10]] }, { text: "3 outra 3", version: "ACF", marks: [[3, 0]] }], "verse 4 is not in it: left out");
    assert.equal(groupVerses([verses[3]], "1", pair)[0].pair, undefined, "a slide with none of its verses has no pair");
    assert.equal(groupVerses(verses, "1")[0].pair, undefined, "no second edition: as before");
    assert.equal(groupVerses(verses, "1", { version: "ACF", verses: [] })[0].pair, undefined);
});

test("with two editions, auto puts half as much on a slide", () => {
    const mid = [{ number: 1, text: "a".repeat(90) }, { number: 2, text: "b".repeat(60) }];
    assert.equal(groupVerses(mid, "auto").length, 1);
    assert.equal(groupVerses(mid, "auto", { version: "ACF", verses: mid }).length, 2);
});

test("a passage and a chapter carry the second edition; the same edition twice is one", () => {
    const p = passageOf({ verses, nums: [2, 3], how: "1", ...at, pair });
    assert.deepEqual(p.slides.map((s) => s.pair?.text), ["2 outra 2", "3 outra 3"]);
    assert.equal(p.reference, "João 3:2-3 · NVI", "the reference stays the first edition's");
    assert.equal(passageOf({ verses, nums: [2, 3], how: "1", ...at, pair: { version: "NVI", verses: nvi } }).slides[0].pair, undefined);
    const ch = chapterOf({ verses, n: 2, ...at, pair });
    assert.equal(ch.id, "chapter:João:3:NVI+ACF");
    assert.equal(ch.ref.version2, "ACF");
    assert.deepEqual(ch.passage.slides[4].pair, { text: "5 outra 5", version: "ACF", marks: [[5, 0]] });
    assert.equal(ch.passage.slides[3].pair, undefined);
    assert.equal(chapterOf({ verses, n: 2, ...at, pair: { version: "NVI", verses: nvi } }).ref.version2, undefined);
});

test("the chapter on air is the same only with the same second edition", () => {
    const one = { ref: { wholeChapter: true, book: "João", chapter: 3, version: "NVI" } };
    const two = { ref: { ...one.ref, version2: "ACF" } };
    assert.equal(chapterOnAir(one, { ...at, version2: "" }), true);
    assert.equal(chapterOnAir(one, { ...at, version2: "ACF" }), false, "a second edition asked for: sent again");
    assert.equal(chapterOnAir(two, { ...at, version2: "ACF" }), true);
    assert.equal(chapterOnAir(two, at), false, "the second edition taken away: sent again");
    assert.equal(chapterOnAir(one, { ...at, version2: "NVI" }), true, "the same edition twice is one");
});

// The bar's fix (owner 2026-10-22): 1/2/3 group the chapter too, and the
// bar's changes reach what is on air at once.
const ten = Array.from({ length: 10 }, (_, i) => ({ number: i + 1, text: `texto ${i + 1}` }));

test("a chapter is grouped as asked, the verse chosen at the start of the slide shown", () => {
    const ch = chapterOf({ verses: ten, n: 4, how: "2", ...at });
    assert.deepEqual(ch.passage.slides.map((s) => s.label), ["v. 1–2", "v. 3", "v. 4–5", "v. 6–7", "v. 8–9", "v. 10"]);
    assert.equal(ch.index, 2, "verse 4's slide is the one shown");
    assert.equal(ch.passage.slides[2].ref, "João 3:4-5 · NVI", "each slide's reference names its verses");
    assert.equal(ch.ref.how, "2");
    assert.deepEqual(chapterOf({ verses: ten, n: 1, how: "3", ...at }).passage.slides.map((s) => s.label), ["v. 1–3", "v. 4–6", "v. 7–9", "v. 10"]);
    assert.equal(chapterOf({ verses: ten, n: 1, how: "auto", ...at }).passage.slides.length, 1, "auto: as groupVerses decides");
    assert.equal(chapterOf({ verses: ten, n: 1, how: "x", ...at }).ref.how, "1", "anything else is one a slide");
});

test("the chapter on air is sent again when its grouping or the church's display changed", () => {
    const onAir = { ref: { wholeChapter: true, book: "João", chapter: 3, version: "NVI", how: "2" }, style: {} };
    assert.equal(chapterOnAir(onAir, { ...at, how: "2" }), true);
    assert.equal(chapterOnAir(onAir, { ...at, how: "1" }), false);
    assert.equal(chapterOnAir({ ref: { ...onAir.ref, how: undefined } }, { ...at, how: "1" }), true, "sent before: one a slide");
    const look = { ref_line: null, pair: null };
    assert.equal(chapterOnAir(onAir, { ...at, how: "2", look }), true);
    assert.equal(chapterOnAir(onAir, { ...at, how: "2", look: { ...look, ref_line: "none" } }), false, "Ref. turned off");
    assert.equal(chapterOnAir({ ...onAir, style: { ref_line: "none" } }, { ...at, how: "2", look }), false, "Ref. turned on");
    const two = { ref: { ...onAir.ref, version2: "ACF" }, style: {} };
    assert.equal(chapterOnAir(two, { ...at, version2: "ACF", how: "2", look }), true);
    assert.equal(chapterOnAir(two, { ...at, version2: "ACF", how: "2", look: { ...look, pair: "stack" } }), false, "Empilhadas");
    assert.equal(chapterOnAir(onAir, { ...at, how: "2", look: { ...look, pair: "stack" } }), true, "one edition: its place does not matter");
});

test("what is on air: the verse its slide starts with, and what can be rebuilt", () => {
    const ch = chapterOf({ verses: ten, n: 4, how: "2", ...at });
    const content = { kind: "bible", ref: { reference: "João 3 · NVI", passageId: null, ...ch.ref }, slides: ch.passage.slides, index: 2 };
    assert.equal(airVerse(content), 4);
    assert.deepEqual(airPassage(content), { book: "João", chapter: 3, version: "NVI", nums: null, verse: 4 });
    assert.deepEqual(airPassage({ ...content, index: 3 }).verse, 6);
    const range = { kind: "bible", ref: { book: "João", chapter: 3, version: "NVI", how: "1", nums: [2, 3] }, slides: [{ text: "2 a" }, { text: "3 b" }], index: 1 };
    assert.deepEqual(airPassage(range), { book: "João", chapter: 3, version: "NVI", nums: [2, 3], verse: 3 });
    assert.equal(airPassage({ kind: "bible", ref: { reference: "João 3:16 · NVI", passageId: "p1" }, slides: [{ text: "16 a" }], index: 0 }), null, "a Setlist passage keeps its slides");
    assert.equal(airPassage({ kind: "lyrics", ref: ch.ref, slides: [], index: 0 }), null);
});

test("regrouped, the verse on air stays on screen", () => {
    const by3 = chapterOf({ verses: ten, n: 1, how: "3", ...at }).passage.slides;
    assert.equal(slideWithVerse(by3, 5), 1);
    assert.equal(slideWithVerse(by3, 10), 3);
    assert.equal(slideWithVerse([{ text: "1 a" }, { text: "4 b" }], 2), 1, "missing: the first slide past it");
    assert.equal(slideWithVerse([{ text: "1 a" }], 9), 0);
    assert.equal(verseNear(ten, 4), 4);
    assert.equal(verseNear(ten.filter((v) => v.number !== 4), 4), 5);
    assert.equal(verseNear(ten, 40), 10);
});

test("the style on air takes the reference line and the second edition's place", () => {
    const style = { font_size: "large", ref_line: "plain", pair: "stack" };
    assert.deepEqual(airStyle(style, { ref_line: "none", pair: null }, true), { font_size: "large", ref_line: "none" });
    assert.deepEqual(airStyle(style, { ref_line: null, pair: "stack" }, true), { font_size: "large", pair: "stack" });
    assert.deepEqual(airStyle(style, { ref_line: null, pair: "stack" }, false), { font_size: "large" }, "one edition: no place");
});

test("fit: Auto groups by the theme's measure, not a fixed count", () => {
    const vs = [1, 2, 3, 4, 5, 6].map((n) => ({ number: n, text: "x".repeat(70) }));
    assert.equal(groupVerses(vs, "auto").length, 2, "220: three verses a slide");
    assert.equal(groupVerses(vs, "auto", null, { limit: 100 }).length, 6, "a big theme: one a slide");
    assert.equal(groupVerses(vs, "auto", null, { limit: 500 }).length, 1, "a small theme: all in one");
});

test("fit.split: a slide longer than the theme holds is cut into pieces (1/2)", () => {
    const long = "E até nomeou profetas para fazerem em Jerusalém a seguinte proclamação a seu respeito: “Há um rei em Judá!” Ora, essa informação será levada ao rei. Por isso, é bom que venha depressa e esclareçamos este assunto!";
    const vs = [{ number: 7, text: long }];
    assert.equal(groupVerses(vs, "1", null, { limit: 100 }).length, 1, "Diminuir a letra: one slide, the screen shrinks it");
    const cut = groupVerses(vs, "1", null, { limit: 100, split: true });
    assert.ok(cut.length >= 2, "Dividir: pieces");
    assert.ok(cut.every((s) => s.text.length <= 100));
    assert.equal(cut[0].label, `v. 7 (1/${cut.length})`);
    assert.ok(cut[0].text.startsWith("7 "), "the verse mark on the first piece");
    assert.equal(cut.map((s) => s.text).join(" "), `7 ${long}`, "nothing lost");
    // Never with a second edition: the two would split apart.
    const pair = { version: "ARA", verses: [{ number: 7, text: "outra" }] };
    assert.equal(groupVerses(vs, "1", pair, { limit: 100, split: true }).length, 1);
});

test("fit in a chapter: the verse chosen still starts the slide shown; a new measure is sent again", () => {
    const vs = [1, 2, 3, 4].map((n) => ({ number: n, text: "palavra ".repeat(19).trim() }));
    const ch = chapterOf({ verses: vs, n: 3, how: "1", version: "NVI", book: "Neemias", chapter: 6, fit: { limit: 90, split: true } });
    assert.ok(ch.passage.slides[ch.index].text.startsWith("3 "), "the slide shown starts with verse 3");
    assert.equal(ch.ref.limit, 90);
    const onAir = { ref: ch.ref, style: {} };
    assert.equal(chapterOnAir(onAir, { book: "Neemias", chapter: 6, version: "NVI", how: "1", fit: { limit: 90, split: true } }), true);
    assert.equal(chapterOnAir(onAir, { book: "Neemias", chapter: 6, version: "NVI", how: "1", fit: { limit: 200, split: true } }), false, "another theme: sent again");
    assert.equal(chapterOnAir(onAir, { book: "Neemias", chapter: 6, version: "NVI", how: "1", fit: { limit: 90, split: false } }), false);
});

test("each slide says where its verse numbers are, whatever numbers the text has (DEZ-190)", () => {
    const vs = [{ number: 5, text: "Vieram 6 mil homens e 7 mil carros." }, { number: 6, text: "Eram 7" }, { number: 7, text: "Texto." }, { number: 9, text: "Fim." }];
    const [one] = groupVerses(vs, "auto");
    assert.equal(one.text, "5 Vieram 6 mil homens e 7 mil carros. 6 Eram 7 7 Texto. 9 Fim.");
    assert.deepEqual(verseNumbers(one.text, one.marks), [5, 6, 7, 9]);
    assert.deepEqual(one.marks.map(([n, at]) => one.text.slice(at).startsWith(`${n} `)), [true, true, true, true]);
    // Asking for verse 6 goes to verse 6, not to the 6 inside verse 5.
    assert.equal(slideWithVerse(groupVerses(vs, "1"), 6), 1);
    assert.equal(slideWithVerse(groupVerses(vs, "1"), 9), 3);
});

test("a verse cut into pieces is still on air as that verse (DEZ-190)", () => {
    const vs = [1, 2, 3].map((n) => ({ number: n, text: "palavra ".repeat(24).trim() }));
    const ch = chapterOf({ verses: vs, n: 1, how: "1", ...at, fit: { limit: 100, split: true } });
    const labels = ch.passage.slides.map((s) => s.label);
    const index = labels.indexOf("v. 2 (2/2)");
    assert.ok(index > 0, labels.join(" | "));
    const content = { kind: "bible", ref: ch.ref, slides: ch.passage.slides, index };
    assert.equal(airVerse(content), 2);
    assert.equal(airPassage(content).verse, 2);
    // Two verses in a slide cut in two: the second piece has the end of 1 and all of 2.
    const both = groupVerses([{ number: 1, text: "a".repeat(60) + " " + "b".repeat(60) }, { number: 2, text: "curto 3 vezes" }], "2", null, { limit: 90, split: true });
    assert.deepEqual(both.map((s) => verseNumbers(s.text, s.marks)), [[1], [1, 2]]);
    assert.equal(both[1].marks[0].length, 1);
});

test("referenceNums: a range, a chapter alone, a list of verses (FUNC-007)", () => {
    assert.deepEqual(referenceNums({ verseStart: 3, verseEnd: 5 }), [3, 4, 5]);
    assert.deepEqual(referenceNums({ verseStart: null }), []);
    assert.deepEqual(referenceNums({ verseStart: 28, verseEnd: 39, verses: "28,38-39" }), [28, 38, 39]);
    assert.deepEqual(referenceNums({ verseStart: 16, verseEnd: 18, verses: "16-18,17" }), [16, 17, 18]);
});

// -- What a slide shows, when its verse is cut in pieces or the edition
// leaves a number out (audit 2026-12-20, DEZ-185/186).
const cutFit = { limit: 200, split: true };
const words = (n, len) => { let t = `Verso${n}`; for (let i = 0; t.length < len; i++) t += i % 9 === 8 ? ". Depois" : " palavra"; return `${t}.`; };
const longOnes = Array.from({ length: 24 }, (_, i) => ({ number: i + 1, text: words(i + 1, 60 + ((i * 97) % 330)) }));
const onAirOf = (ch, index = ch.index) => ({ kind: "bible", ref: ch.ref, slides: ch.passage.slides, index });
// Slides from before they said where their numbers are: read by the label.
const bare = (slides) => slides.map(({ marks: _, ...s }) => s);

test("a verse cut in pieces: every piece is that verse on air, never verse 1", () => {
    const vs = longOnes.map((v) => (v.number === 16 ? { ...v, text: words(16, 520) } : v));
    const ch = chapterOf({ verses: vs, n: 16, how: "1", ...at, fit: cutFit });
    const pieces = ch.passage.slides.filter((s) => s.label.startsWith("v. 16 ("));
    assert.ok(pieces.length >= 3, "cut in three at least");
    for (let i = 0; i < pieces.length; i++) {
        const now = onAirOf(ch, ch.index + i);
        for (const on of [now, { ...now, slides: bare(now.slides) }]) {
            assert.equal(airVerse(on), 16, pieces[i].label);
            assert.equal(airPassage(on).verse, 16);
            assert.deepEqual(airVerses(on), [16], "marked in the reading");
        }
    }
    // A range the Bíblia sent, on its last verse's second piece.
    const p = passageOf({ verses: vs, nums: [15, 16], how: "1", ...at, fit: cutFit });
    const index = p.slides.findIndex((s) => s.label.startsWith("v. 16 (2/"));
    assert.equal(airPassage({ kind: "bible", ref: { ...at, how: "1", nums: [15, 16] }, slides: p.slides, index }).verse, 16);
});

test("a piece holding the end of a verse and the start of the next shows both", () => {
    const vs = [{ number: 16, text: words(16, 260) }, { number: 17, text: words(17, 260) }];
    const cut = groupVerses(vs, "2", null, cutFit);
    assert.ok(cut.length >= 3);
    const begins17 = cut.findIndex((s) => s.text.includes("Verso17"));
    assert.ok(begins17 > 0 && !cut[begins17].text.startsWith("17 "), "17 starts inside a piece");
    assert.ok(cut[begins17].text.includes("17 Verso17"), "the number stays with its verse");
    for (const slides of [cut, bare(cut)]) {
        assert.deepEqual(airVerses({ slides, index: begins17 }), [16, 17]);
        assert.equal(airVerse({ slides, index: begins17 }), 17);
        assert.equal(airVerse({ slides, index: slides.length - 1 }), 17, "the last piece is 17's");
    }
});

test("every verse of the chapter is sent to a slide that has it", () => {
    const chapters = {
        whole: longOnes,
        "no verse 21": longOnes.filter((v) => v.number !== 21),
        "17-18 and 5 merged": longOnes.filter((v) => ![18, 5].includes(v.number)),
    };
    for (const [name, vs] of Object.entries(chapters)) for (const how of ["1", "2", "3", "auto"]) for (const fit of [null, cutFit, { limit: 300, split: true }, { limit: 130, split: true }]) for (const n of [1, 2, 7, 16, 18, 20].filter((x) => vs.some((v) => v.number === x))) {
        const sent = chapterOf({ verses: vs, n, how, ...at, fit }).passage.slides;
        for (const slides of [sent, bare(sent)]) for (const v of vs) {
            const s = slides[slideWithVerse(slides, v.number)];
            assert.ok(s.text.includes(`${v.number} Verso${v.number}`), `${name}, how ${how}, limit ${fit?.limit}, from ${n}: ${v.number} went to ${s.label}`);
        }
    }
    // Verses picked apart: 5 is on "v. 3,5", not on "v. 9".
    const apart = groupVerses(ten.filter((v) => [3, 5, 9].includes(v.number)), "2");
    assert.equal(slideWithVerse(apart, 5), 0);
    assert.deepEqual(airVerses({ slides: apart, index: 0 }), [3, 5]);
    // A verse the edition does not have: the slide that spans it.
    assert.equal(slideWithVerse(groupVerses(ten.filter((v) => v.number !== 4), "3"), 4), 1);
    assert.equal(slideWithVerse(groupVerses(ten.filter((v) => v.number !== 4), "auto"), 4), 0, "v. 1–3,5–10");
    assert.equal(slideWithVerse([{ text: "9 i", label: "v. 9" }, { text: "3 c 5 e 6 f", label: "v. 3,5–6" }], 4), 1);
});

test("the pieces of a cut slide know where their numbers are, whatever the text has", () => {
    // Other numbers (17 mil, before 17 begins) and odd spaces, which the cut
    // tidies away.
    const long = `Eram 17 mil  homens, ${"que vieram  de longe ".repeat(14)}e 17 cavalos.`;
    const cut = groupVerses([{ number: 16, text: long }, { number: 17, text: "Então 18 deles voltaram." }], "2", null, cutFit);
    assert.ok(cut.length >= 2);
    const at17 = cut.findIndex((s) => s.text.includes("17 Então"));
    assert.ok(at17 > 0);
    cut.forEach((s, i) => {
        assert.deepEqual(verseNumbers(s.text, s.marks), i < at17 ? [16] : i === at17 && !s.text.startsWith("17 ") ? [16, 17] : [17], s.label);
        for (const [n, place] of s.marks) if (place !== undefined) assert.ok(s.text.slice(place).startsWith(`${n} `), `${s.label}: ${n}`);
    });
    assert.equal(slideWithVerse(cut, 17), at17, "never the slide of the 17 mil homens");
});

test("rebuilt, the passage stays at the same verse and as far into it", () => {
    const vs = longOnes.map((v) => (v.number === 16 ? { ...v, text: words(16, 700) } : v));
    const ch = chapterOf({ verses: vs, n: 16, how: "1", ...at, fit: cutFit });
    const on = onAirOf(ch, ch.index + 1);
    // Another edition, where it takes two pieces.
    const other = vs.map((v) => (v.number === 16 ? { ...v, text: words(16, 380) } : v));
    for (const how of ["1", "2", "3", "auto"]) {
        const next = chapterOf({ verses: other, n: 16, how, ...at, version: "ARA", fit: cutFit }).passage.slides;
        const i = rebuiltIndex(on, next, 16);
        assert.ok(airVerses({ slides: next, index: i }).includes(16), `how ${how}: ${next[i].label}`);
        assert.equal(i, slideWithVerse(next, 16) + 1, `how ${how}: the second piece again`);
        assert.ok(airVerses({ slides: next, index: rebuiltIndex(onAirOf(ch, ch.index + 3), next, 16) }).includes(16), "fewer pieces: its last one, never the next verse");
    }
    const whole = chapterOf({ verses: other, n: 16, how: "1", ...at }).passage.slides;
    assert.equal(whole[rebuiltIndex(on, whole, 16)].label, "v. 16", "not cut any more: its slide");
    assert.equal(rebuiltIndex(on, whole, 17), slideWithVerse(whole, 17), "another verse (this edition lacks the first): from its start");
});

// -- What the reading does with a selection (audit 2026-12-20) --
test("a favourite opens on its own verses, picked apart or not (DEZ-197)", () => {
    for (const nums of [[16], [3, 4, 5], [3, 5], [3, 4, 5, 9], [1, 3, 5, 6, 7, 20]]) assert.deepEqual(numsFromLabel(rangeLabel(nums)), nums);
    assert.deepEqual(numsFromLabel(""), []);
    assert.deepEqual(numsFromLabel("abc"), [], "not a list of verses");
    assert.deepEqual(numsFromLabel("1-999999999"), [], "nor one no chapter has");
    assert.deepEqual(notePassage({ reference: "João 3:3-5,9", book: "João", chapter: 3, verse: 3 }), { book: "João", chapter: 3, nums: [3, 4, 5, 9] });
    assert.deepEqual(notePassage({ reference: "João 3:3,5", book: "João", chapter: "3", verse: 3 }), { book: "João", chapter: 3, nums: [3, 5] });
    assert.deepEqual(notePassage({ reference: "João 3:3,5" }), { book: "João", chapter: 3, nums: [3, 5] }, "an old row, only its reference");
    assert.deepEqual(notePassage({ reference: "Jo 3:16-18" }), { book: "João", chapter: 3, nums: [16, 17, 18] });
    assert.deepEqual(notePassage({ reference: "1 João 4", book: "1 João", chapter: 4, verse: null }), { book: "1 João", chapter: 4, nums: [] }, "a whole chapter");
    assert.deepEqual(notePassage({ reference: "?", book: "João", chapter: 3, verse: 7 }), { book: "João", chapter: 3, nums: [7] });
    assert.equal(notePassage({ reference: "nada disso" }), null);
    assert.equal(notePassage(null), null);
    // Saved from an edition that counts one verse more than the app's table.
    assert.deepEqual(notePassage({ reference: "3 João 1:14-19", book: "3 João", chapter: 1, verse: 14 }), { book: "3 João", chapter: 1, nums: [14, 15, 16, 17, 18, 19] });
    // Pasted with a line break: the row's own fields still open it.
    assert.deepEqual(notePassage({ reference: "João 3:3\nnota", book: "João", chapter: 3, verse: 3 }), { book: "João", chapter: 3, nums: [3] });
    assert.equal(notePassage({ reference: "nada\ndisso" }), null);
});

test("copying a verse names the edition it was read in (DEZ-198)", () => {
    assert.equal(copyText({ verse: { number: 16, text: "Porque Deus" }, book: "João", chapter: 3, edition: "NVI" }), "Porque Deus (João 3:16 NVI)");
    assert.equal(copyText({ verse: { number: 16, text: "Porque Deus" }, book: "João", chapter: 3 }), "Porque Deus (João 3:16)");
});

test("a verse the edition does not have is said, and ↑/↓ go on from it (DEZ-202)", () => {
    const vs = ten.filter((v) => v.number !== 4);
    const where = { book: "Mateus", chapter: 17, version: "NVI" };
    assert.equal(missingWords(vs, [3], where), null);
    assert.deepEqual(missingWords(vs, [4], where), { all: true, text: "Mateus 17:4 não existe na NVI" });
    assert.deepEqual(missingWords(vs, [3, 4, 5], where), { all: false, text: "4 não existe na NVI" });
    assert.deepEqual(missingWords(vs, [9, 11, 12], where), { all: false, text: "11-12 não existem na NVI" });
    assert.equal(missingWords([], [4], where), null, "still being read: nothing is known");
    assert.equal(missingWords(vs, [], where), null);
    assert.equal(verseStep(vs, 4, 1), 5);
    assert.equal(verseStep(vs, 4, -1), 3);
    assert.equal(verseStep(vs, 3, 1), 5);
    assert.equal(verseStep(vs, null, 1), 1);
    assert.equal(verseStep(vs, null, -1), 10);
    assert.equal(verseStep(vs, 10, 1), 10);
    assert.equal(verseStep(vs, 1, -1), 1);
    assert.equal(verseStep(vs, 30, 1), 10, "past the end: the last");
    assert.equal(verseStep([], 4, 1), null);
});
