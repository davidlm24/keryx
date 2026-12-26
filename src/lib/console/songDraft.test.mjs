// node --test src/lib/console/songDraft.test.mjs   (npm test)
import test from "node:test";
import assert from "node:assert/strict";
import { openMarks, carryMarks, followLyrics, songToEdit, draftToEdit, pickLines, undoPick, lostWords } from "./songDraft.js";
import { startsFromLines } from "./lyricSync.js";
import { slidesFromLyrics, songFromText } from "../songImport.js";
import { marksPatch, songBase } from "./songMarks.js";
import { editSlide, slidesToSave } from "./slideEdit.js";
import { songRevision } from "./songRevision.js";

// The slides as a save writes them: with their times, when the lines have marks.
const slidesOf = (lyrics, lines = 0, lineStarts = []) => {
    const slides = slidesToSave(slidesFromLyrics(lyrics, { lines, chorded: true }));
    const at = startsFromLines(slides, lineStarts);
    return slides.map((s, i) => (at[i] === null ? s : { ...s, start: at[i] }));
};
// Each slide's first line and its time, for a letter as it reads now.
const times = (base, lyrics, lines = 0) => startsFromLines(slidesFromLyrics(lyrics, { lines }), carryMarks(base, lyrics, lines).starts);
const secs = (base, lyrics, lines = 0) => startsFromLines(slidesFromLyrics(lyrics, { lines }), carryMarks(base, lyrics, lines).secs);

const THREE = "p1\np2\n\nr1\nr2\n\nf1\nf2";
const MARKS = [10, null, 30, null, 50, null];
const marked = { lyrics: THREE, lines_per_slide: 0, slides: slidesOf(THREE, 0, MARKS), line_starts: MARKS };

test("retyped, cut or undone in steps, a marked line keeps its time (DEZ-304)", () => {
    const base = openMarks(marked);
    assert.deepEqual(times(base, THREE), [10, 30, 50]);
    // Select "r1", Delete, type the right words.
    const steps = ["p1\np2\n\n\nr2\n\nf1\nf2", "p1\np2\n\nN\nr2\n\nf1\nf2", "p1\np2\n\nNovo verso\nr2\n\nf1\nf2"];
    for (const text of steps) assert.deepEqual(times(base, text), [10, 30, 50], text);
    // A stanza deleted and back (Ctrl+Z), the whole letter cut and pasted.
    assert.deepEqual(times(base, "p1\np2\n\nf1\nf2"), [10, 50]);
    assert.deepEqual(times(base, ""), []);
    assert.deepEqual(times(base, THREE), [10, 30, 50], "nothing was lost on the way");
    // Only the first line removed: the slide keeps its time.
    assert.deepEqual(times(base, THREE.replace("r1\n", "")), [10, 30, 50]);
});

test("each change follows the one before: a line rewritten, then more of them elsewhere (DEZ-304)", () => {
    // Every text a step of the typing, as the editor's set() hands them over.
    const run = (...texts) => texts.reduce((b, t) => followLyrics(b, t), openMarks(marked));
    const at = (b) => { const t = b.now?.lyrics ?? b.lyrics; return times(b, t); };
    // The chorus's first line retyped, then two lines more in the first stanza.
    const retyped = "p1\np2\n\nCoro novo\nr2\n\nf1\nf2";
    assert.deepEqual(at(run(THREE.replace("r1\n", "\n"), retyped, retyped.replace("p2", "p2\np3"), retyped.replace("p2", "p2\np3\np4"))), [10, 30, 50]);
    // Every line of the first stanza rewritten, then cut in two.
    assert.deepEqual(at(run("x1\np2\n\nr1\nr2\n\nf1\nf2", "x1\nx2\n\nr1\nr2\n\nf1\nf2", "x1\n\nx2\n\nr1\nr2\n\nf1\nf2")), [10, null, 30, 50]);
    // A stanza out, a word changed elsewhere, the stanza back at its place.
    assert.deepEqual(at(run("p1\np2\n\nf1\nf2", "p1\np2 dois\n\nf1\nf2", THREE.replace("p2", "p2 dois"))), [10, 30, 50]);
    // All of it cut, typed over and brought back.
    assert.deepEqual(at(run("", "z", "", THREE)), [10, 30, 50]);
    // A stanza out for good and a new line above: nobody takes its time.
    assert.deepEqual(at(run("p1\np2\n\nf1\nf2", "p1\np2\np3\n\nf1\nf2")), [10, 50]);
    // The lyrics as opened again: exactly the marks there were.
    assert.deepEqual(carryMarks(run("", retyped, THREE), THREE).starts, marked.line_starts);
});

test("a stanza deleted and typed again from nothing keeps its slide's time (DEZ-304)", () => {
    const run = (...texts) => texts.reduce((b, t) => followLyrics(b, t), openMarks(marked));
    const at = (b, lines) => times(b, b.now.lyrics, lines);
    // All of the chorus selected, Delete, the right words typed.
    const gone = "p1\np2\n\n\n\nf1\nf2";
    assert.deepEqual(at(run(gone, "p1\np2\n\nN\n\nf1\nf2")), [10, 30, 50]);
    assert.deepEqual(at(run(gone, "p1\np2\n\nN\n\nf1\nf2", "p1\np2\n\nNova\nletra\n\nf1\nf2")), [10, 30, 50]);
    // One line a slide: a line backspaced to nothing and typed again.
    const one = "p1\n\nr1\n\nf1";
    const base = openMarks({ lyrics: one, slides: slidesOf(one, 0, [10, 30, 50]), line_starts: [10, 30, 50] });
    assert.deepEqual(at(["p1\n\nr\n\nf1", "p1\n\n\n\nf1", "p1\n\nq\n\nf1"].reduce(followLyrics, base)), [10, 30, 50]);
    // The same of a letter whose slides are cut by count, not in the text.
    const whole = openMarks({ lyrics: "p1\nr1\nf1", lines_per_slide: 1, slides: slidesOf("p1\nr1\nf1", 1, [10, 30, 50]), line_starts: [10, 30, 50] });
    assert.deepEqual(times(["p1\n\nf1", "p1\nq\nf1"].reduce(followLyrics, whole), "p1\nq\nf1", 1), [10, 30, 50]);
    // Only lent: the old stanza pasted back takes its time again.
    assert.deepEqual(at(run(gone, "p1\np2\n\nN\n\nf1\nf2", "p1\np2\n\nN\n\nr1\nr2\n\nf1\nf2")), [10, null, 30, 50]);
    // Put after the last one, it is sung at another time: none.
    assert.deepEqual(at(run("p1\np2\n\nf1\nf2", "p1\np2\n\nf1\nf2\n\nr1\nr2")), [10, 50, null]);
    // Por tempo, its own seconds too.
    const b = ["a1\na2\n\nb1\nb2\n\nc1\nc2\n\nd1\nd2", "a1\na2\n\nb1\nb2\n\nc1\nc2\n\nd1\nd2\n\nPonte"].reduce(followLyrics, openMarks(band));
    assert.deepEqual(secs(b, b.now.lyrics), [null, null, null, null, 30]);
});

test("the lyrics as opened, by whatever way back, have every mark on its line (DEZ-304)", () => {
    const base = openMarks(marked);
    // The chorus rewritten with a line more, then the whole letter pasted back.
    const b = ["p1\np2\n\nx\nr1\nr2\n\nf1\nf2", "p1\np2\n\nx\ny\nz\n\nf1\nf2", THREE].reduce(followLyrics, base);
    assert.deepEqual(carryMarks(b, THREE).starts, marked.line_starts);
});

test("a slide's first line deleted: the same times here and in Editar este slide (2026-12-26)", () => {
    const lyrics = "a um\na dois\na três\n\nb um\nb dois";
    const byLine = [10, 13, 16, 30, 33];
    const song = { lyrics, slides: slidesOf(lyrics, 0, byLine), line_starts: byLine };
    const edited = editSlide(song, 0, "a dois\na três").patch;
    const next = "a dois\na três\n\nb um\nb dois";
    const typed = carryMarks(followLyrics(openMarks(song), next), next).starts;
    assert.equal(edited.lyrics, next);
    assert.deepEqual(typed, edited.line_starts);
    assert.deepEqual(typed, [10, 16, 30, 33], "repeat_starts still finds the slide at 10");
});

const FIVE = "a1\na2\n\nb1\nb2\n\nc1\nc2\n\nd1\nd2\n\ne1\ne2";
const band = { lyrics: FIVE, follow_mode: "time", slide_seconds: 8, slides: slidesOf(FIVE).map((s, i) => (i === 4 ? { ...s, duration: 30 } : s)) };

test("Por tempo: a slide's own seconds follow its slide (DEZ-166)", () => {
    const base = openMarks(band);
    assert.deepEqual(secs(base, FIVE), [null, null, null, null, 30]);
    // A stanza on top: the bridge is slide 6 now.
    assert.deepEqual(secs(base, `x1\nx2\n\n${FIVE}`), [null, null, null, null, null, 30]);
    // Slide 1 in two; the bridge itself in two: its first half keeps them.
    assert.deepEqual(secs(base, FIVE.replace("a1\n", "a1\n\n")), [null, null, null, null, null, 30]);
    assert.deepEqual(secs(base, FIVE.replace("e1\n", "e1\n\n")), [null, null, null, null, 30, null]);
    // The bridge gone: so are they.
    assert.deepEqual(secs(base, FIVE.replace("\n\ne1\ne2", "")), [null, null, null, null]);
    // Of another mode, a duration is the gap between two marks, not an exception.
    assert.ok(openMarks({ ...band, follow_mode: "marks" }).secs.every((v) => v === null));
});

test("a letter imported with [Estrofe n] or // rows: one word changed moves no time (DEZ-306)", () => {
    for (const text of [
        "[Estrofe 1]\na1\na2\n\n[Estrofe 2]\nb1\nb2\n\n[Estrofe 3]\nc1\nc2\n\n[Estrofe 4]\nd1\nd2",
        "a1\n// suave\na2\n\nb1\nb2\n\n// 2x\nc1\nc2\n\nd1\nd2",
    ]) {
        // As the import made it before the parts and the notes were read
        // (songParts.js), and as it makes it now.
        const before = { title: "Hino", lyrics: text, lines_per_slide: 0, slides: text.split("\n\n").map((t) => ({ text: t })) };
        for (const row of [before, songFromText(text, { name: "Hino.txt" })]) {
            assert.equal(row.slides.length, 4);
            // Marked by the rows of its slides: in Editar vídeo now, or saved so by the KERYX of before.
            const byRow = (slides) => slides.flatMap((s, k) => s.text.split("\n").map((_, i) => (i === 0 ? (k + 1) * 10 : null)));
            const now = { ...row, ...marksPatch(row, byRow(songBase(row))) };
            const then = { ...row, slides: row.slides.map((s, k) => ({ ...s, start: (k + 1) * 10 })), line_starts: byRow(row.slides) };
            for (const saved of [now, then]) {
                assert.deepEqual(saved.slides.map((s) => s.start), [10, 20, 30, 40]);
                const { song, marks: base, resplit } = songToEdit(saved);
                assert.equal(base.lost, 0);
                // As saved, its slides keep their rows (a part's name is none) and their marks.
                assert.equal(resplit, false);
                assert.equal(Boolean(base.rows), row === before && text.includes("//"));
                assert.deepEqual(startsFromLines(song.slides, (base.rows || base).starts), [10, 20, 30, 40]);
                assert.deepEqual(times(base, saved.lyrics.replace("d2", "D dois")), [10, 20, 30, 40], text);
            }
        }
    }
    // Slides made apart from the lyrics: what has no line there is said, never moved.
    const apart = openMarks({ lyrics: "a1\na2\n\nb1\nb2", slides: [{ text: "a1\na2", start: 5 }, { text: "z1\nz2\nz3", start: 9 }, { text: "b1\nb2", start: 12 }], line_starts: [5, null, 9, null, null, 12, null] });
    assert.deepEqual(startsFromLines(slidesFromLyrics("a1\na2\n\nb1\nb2"), apart.starts), [5, 12]);
    assert.equal(apart.lost, 1);
    assert.equal(lostWords(1), "1 tempo marcado não achou o seu slide na letra: confira em Marcar os tempos.");
    assert.equal(lostWords(2), "2 tempos marcados não acharam o seu slide na letra: confira em Marcar os tempos.");
});

test("2 / 4 linhas and its Desfazer: text, split, marks and seconds come back exactly (DEZ-314)", () => {
    const four = "a1\na2\na3\na4\n\nb1\nb2\nb3\nb4";
    const lineStarts = [3, null, null, null, 9, null, null, null];
    const row = { lyrics: four, follow_mode: "time", slides: slidesOf(four, 0, lineStarts).map((s, i) => (i === 1 ? { ...s, duration: 20 } : s)), line_starts: lineStarts };
    const base = openMarks(row);
    const before = { lyrics: four, split: 0, resplit: false, reflow: null };
    const after = pickLines(before, 2);
    assert.equal(after.lyrics, "a1\na2\n\na3\na4\n\nb1\nb2\n\nb3\nb4");
    assert.deepEqual([after.split, after.resplit], [2, true]);
    assert.deepEqual(secs(base, after.lyrics, 2), [null, null, 20, null], "the first half keeps them");
    assert.deepEqual(times(base, after.lyrics, 2), [3, null, 9, null]);
    const back = undoPick(before, after, after.lyrics);
    assert.deepEqual(back, before, "the saved slides too: resplit as it was");
    assert.deepEqual(secs(base, back.lyrics), [null, 20]);
    assert.deepEqual(times(base, back.lyrics), [3, 9]);
    // Typed since: nothing is taken back over it.
    assert.equal(undoPick(before, after, `${after.lyrics}\nmais uma`), null);
});

test("picks never stack: the next one starts from the text before the last", () => {
    const four = "a1\na2\na3\na4";
    const one = pickLines({ lyrics: four, split: 0, resplit: true, reflow: null }, 1);
    const two = pickLines(one, 2);
    assert.equal(two.lyrics, "a1\na2\n\na3\na4");
    const whole = pickLines(two, 0);
    assert.equal(whole.lyrics, four);
    assert.equal(whole.reflow, null);
    assert.equal(pickLines(whole, 0), null, "the same pick does nothing");
    // Edited by hand, the text is the new start.
    assert.equal(pickLines({ ...two, lyrics: "x1\nx2" }, 0).lyrics, "x1\nx2");
});

test("a draft written before the baseline existed still opens", () => {
    const old = { song: { lyrics: FIVE }, split: 0, lineStarts: [1, null, 2, null, null, null, null, null, null, null], secs: [null, null, null, null, 30] };
    const base = draftToEdit(old).marks;
    assert.deepEqual(times(base, FIVE), [1, 2, null, null, null]);
    assert.deepEqual(secs(base, FIVE), [null, null, null, null, 30]);
    const now = openMarks(marked);
    assert.equal(draftToEdit({ marks: now }).marks, now);
    // Its lines counted a part's name inside a stanza ("[Refrão]", 9): on the
    // letter split again, and still on the slides as they were saved.
    const lyrics = "a\nb\n[Refrão]\nc\n\nd";
    const lineStarts = [5, null, 9, null, 20];
    const slides = [{ text: "a\nb\n[Refrão]\nc", start: 5 }, { text: "d", start: 20 }];
    const split = draftToEdit({ song: { lyrics, slides }, split: 0, lineStarts, secs: [], resplit: true });
    assert.deepEqual([split.resplit, times(split.marks, lyrics)], [true, [5, null, 20]]);
    const kept = draftToEdit({ song: { lyrics, slides }, split: 0, lineStarts, secs: [], resplit: false });
    assert.deepEqual([kept.resplit, kept.song.slides.map((s) => s.text)], [false, ["a\nb\nc", "d"]]);
    assert.deepEqual([startsFromLines(kept.song.slides, kept.marks.starts), times(kept.marks, lyrics)], [[5, 20], [5, 9, 20]]);
    // Marked again since the last Salvar: the draft's own times, not the ones
    // its saved slides still carry (what a stored song is read by); taken all
    // off, none of them back.
    const open = (lines) => draftToEdit({ song: { lyrics: THREE, slides: marked.slides }, split: 0, lineStarts: lines, secs: [], resplit: false });
    assert.deepEqual(times(open([11, null, null, null, 55, null]).marks, THREE), [11, null, 55]);
    assert.deepEqual(times(open(Array(6).fill(null)).marks, THREE), [null, null, null]);
});

// Two repairs meeting (DEZ-130 with DEZ-302): the names saved as rows leave the
// slides the editor shows, and that alone is not the song changing elsewhere.
test("a song saved with a part's name as a row: what Salvar compares is the row as it was read", () => {
    const saved = { id: "s", lyrics: "Santo\n\n[Segunda Parte]\nOutra linha", slides: [{ text: "Santo" }, { text: "[Segunda Parte]\nOutra linha" }] };
    const copy = structuredClone(saved);
    const { song } = songToEdit(saved);
    assert.deepEqual(song.slides.map((s) => s.text), ["Santo", "Outra linha"]);
    assert.deepEqual(saved, copy, "the row read is not touched");
    assert.notEqual(songRevision(song), songRevision(saved), "so the editor keeps the revision of the row, never of what it shows");
});
