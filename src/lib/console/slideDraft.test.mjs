// node --test src/lib/console/slideDraft.test.mjs   (npm test)
// Marcar os tempos over one draft (owner 2026-12-26): the times every action
// of the page gives a song in Slides, pinned before the draft existed
// (`TODAY` is what SyncView.jsx did with one time per slide on its first line).
import test from "node:test";
import assert from "node:assert/strict";
import { setMark, recordMark, shiftMarks, distribute, fitMarks, chunkGroups, startsFromLines } from "./lyricSync.js";
import { anchorMarks, anchorIndex } from "./lrcPick.js";
import { cutsPlan } from "./videoCuts.js";
import { mapMarks } from "./audioAlign.js";
import { syncInputFor, marksPatch } from "./songMarks.js";
import { alignedFrom, marksOwner } from "./marksAlign.js";
import { draftOf, draftRows, draftGroups, draftShape, slideStarts, lineTimes, repeatStarts, withStarts, takeLines, innerTimes, innerKeys, placeInner, insertSlide, cutDraft, undoneDraft, swapDraft, swapEntry, draftSaved, spreadStarts, cutWaiting, espacoStops, afterSlide, partAt, partNo, removeSlide } from "./slideDraft.js";

const _ = null;
// Four slides: two lines, four lines, a part with no lyrics, three lines (its
// first one not found by LRCLIB); marked line by line.
const LYRICS = "[Estrofe 1]\na um\na dois\n\n[Refrão]\nb um\nb dois\nb três\nb quatro\n\n[Ministração]\n\n[Estrofe 2]\nc um\nc dois\nc três";
const LINES = [10, 13, 20, 24, 28, _, 40, _, 52, 55];
const N = LINES.length;
const FIRSTS = [0, 2, 6, 7];
const slidesOf = (starts, firsts = FIRSTS) => firsts.map((f) => starts[f]);

// The page as it was: one array, a slide's time — its first marked line's — on
// its first line, the others cleared.
const onFirsts = (marks, firsts, count) => {
    const out = Array(count).fill(_);
    firsts.forEach((f, k) => { out[f] = marks.slice(f, firsts[k + 1] ?? count).find(Number.isFinite) ?? _; });
    return out;
};
const TODAY = {
    open: (marks) => onFirsts(marks, FIRSTS, N),
    act: (page, f) => f(page),
    take: (page, marks) => onFirsts(fitMarks(marks, N), FIRSTS, N),
    insert: (page, k) => page.toSpliced(FIRSTS[k + 1] ?? N, 0, _),
    starts: (page) => page,
};
// The page now: the draft, whose slides show the same times.
const GROUPS = [{ first: 0, label: "Estrofe 1" }, { first: 2, label: "Refrão" }, { first: 6, label: "Ministração" }, { first: 7, label: "Estrofe 2" }];
const ROWS = ["a um", "a dois", "b um", "b dois", "b três", "b quatro", "", "c um", "c dois", "c três"].map((text, i) => ({ text, label: GROUPS.findLast((g) => g.first <= i).label }));
const open = (starts = LINES, more = {}) => draftOf({ lines: ROWS, groups: GROUPS, starts, ...more });
const DRAFT = {
    open: (marks) => open(marks),
    act: (page, f) => withStarts(page, f(slideStarts(page))),
    take: (page, marks) => takeLines(page, marks),
    insert: (page, k) => insertSlide(page, k + 1, { label: "Solo" }),
    starts: slideStarts,
};
const PAGES = { "as it was": TODAY, "over the draft": DRAFT };

// [the action, what it does to the slides' times, the times after it]
const slide = (k) => FIRSTS[k];
const spread = (total, from) => { const all = distribute(FIRSTS.length, total, from); return Array.from({ length: N }, (x, i) => all[FIRSTS.indexOf(i)] ?? null); };
const typed = (k, v) => (s) => setMark(s, slide(k), v);
const ACTIONS = [
    ["nothing", (s) => s, [10, 20, 40, 52]],
    ["Espaço on slide 2, past where its second line was", (s) => recordMark(s, slide(1), 26.04), [10, 26, 40, 52]],
    ["Espaço on slide 2, past slide 3", (s) => recordMark(s, slide(1), 41), [10, 41, _, 52]],
    ["Espaço on slide 3, before slide 2", (s) => recordMark(s, slide(2), 15), [10, _, 15, 52]],
    ["a time typed on slide 2, or Aqui", typed(1, 28), [10, 28, 40, 52]],
    ["a time typed past the next slide", typed(1, 60), [10, 39.9, 40, 52]],
    ["a time typed before the slide before", typed(1, 3), [10, 10.1, 40, 52]],
    ["− on slide 2", (s) => setMark(s, slide(1), s[slide(1)] - 0.1), [10, 19.9, 40, 52]],
    ["+ on slide 4", (s) => setMark(s, slide(3), s[slide(3)] + 0.1), [10, 20, 40, 52.1]],
    ["slide 1 dragged to the right", (s) => setMark(s, slide(0), 16.27), [16.3, 20, 40, 52]],
    ["slide 2 dragged over slide 1", (s) => setMark(s, slide(1), 0), [10, 10.1, 40, 52]],
    ["slides 2 and 3 moved together", (s) => shiftMarks(s, [slide(1), slide(2)], 5), [10, 25, 45, 52]],
    ["slides 2 and 3 as far as slide 4 lets them", (s) => shiftMarks(s, [slide(1), slide(2)], 30), [10, 31.9, 51.9, 52]],
    ["Distribuir", () => spread(80, 4), [4, 23, 42, 61]],
    ["Tirar a marca of slide 2", typed(1, _), [10, _, 40, 52]],
    ["Tirar todas as marcações", (s) => s.map(() => _), [_, _, _, _]],
    ["the video's cuts", () => { const plan = cutsPlan([{ t: 9.1, s: 9 }, { t: 21.3, s: 9 }, { t: 39.7, s: 9 }, { t: 53.5, s: 9 }], 4, { left: 0, right: 80 }); const out = Array(N).fill(_); plan.values.forEach((v, k) => { out[slide(k)] = v; }); return out; }, [9.1, 21.3, 39.7, 53.5]],
    ["Buscar marcas anchored by Espaço", (s) => anchorMarks(s, anchorIndex(s), 15.13).starts, [15.1, 25.1, 45.1, 57.1]],
];

for (const [name, page] of Object.entries(PAGES)) {
    for (const [action, f, after] of ACTIONS) {
        test(`${name}: the slides' times after ${action}`, () => {
            const next = page.act(page.open(LINES), f);
            assert.deepEqual(slidesOf(page.starts(next)), after);
            assert.equal(page.starts(next).filter(Number.isFinite).length, after.filter(Number.isFinite).length, "one mark a slide, none on the lines inside it");
        });
    }
    test(`${name}: Buscar marcas, one time a slide`, () => {
        const next = page.take(page.open(LINES), [5, 7, _, 11, 13, _, _, 30, 32]);
        assert.deepEqual(page.starts(next), [5, _, 11, _, _, _, _, 30, _, _]);
    });
    test(`${name}: a part with no lyrics inserted moves no other time`, () => {
        const next = page.insert(page.open(LINES), 1);
        assert.deepEqual(page.starts(next), [10, _, 20, _, _, _, _, 40, 52, _, _]);
    });
}

// Another recording's marks: a straight map, ten seconds later.
const later = (d) => { const path = new Int32Array(2000); for (let i = 0; i < 1000; i++) { path[2 * i] = i; path[2 * i + 1] = i + d; } return { path, d: new Float32Array(1000), hop: 0.1, nx: 1000, ny: 1000 + d }; };
test("another recording: the slides' times on this file", () => {
    const res = mapMarks(onFirsts(LINES, FIRSTS, N), later(100));
    assert.equal(res.match, true);
    assert.deepEqual(slidesOf(res.starts), [20, 30, 50, 62]);
    // The lines inside go along, and never count for the result nor move it.
    const page = open(LINES, { repeats: [{ of: 40, again: [44, _, 47] }] });
    const all = mapMarks(slideStarts(page), later(100), innerTimes(page));
    const { inner, innerLow, ...same } = all;
    assert.deepEqual(same, res);
    assert.equal(innerLow.length, inner.length);
    const there = placeInner(page, all.starts, inner);
    assert.deepEqual(lineTimes(there), [20, 23, 30, 34, 38, _, 50, 62, _, 65]);
    assert.deepEqual(repeatStarts(there), [{ of: 50, again: [54, _, 57] }]);
    // Which of them are repetitions, by their slide's first line.
    assert.deepEqual(innerKeys(page).filter(Boolean), [[6, 0], [6, 1], [6, 2]]);
    assert.equal(innerKeys(page).length, inner.length);
    // A recording of LRCLIB on the other file: its lines and its repetitions.
    const lrc = takeLines(page, LINES.map((v) => (v === _ ? _ : v + 1)), [[], [], [45, 49, _], []]);
    const from = mapMarks(slideStarts(lrc), later(100), innerTimes(lrc));
    const mine = placeInner(lrc, from.starts, from.inner);
    assert.deepEqual(lineTimes(mine), [21, 24, 31, 35, 39, _, 51, 63, _, 66]);
    assert.deepEqual(repeatStarts(mine), [{ of: 51, again: [55, 59, _] }]);
    // Two files that do not match leave every one where it was.
    const held = mapMarks(slideStarts(page), { path: new Int32Array(0), d: new Float32Array(0), hop: 0.1, nx: 1000, ny: 1000 }, innerTimes(page));
    assert.deepEqual(lineTimes(placeInner(page, held.starts, held.inner)), lineTimes(page));
    // A worker that says nothing of the lines: they keep their distances.
    assert.deepEqual(lineTimes(placeInner(page, res.starts)), [20, 23, 30, 34, 38, _, 50, 62, _, 65]);
});

test("a letter that is one slide, split in 2 and in 4 linhas", () => {
    const firsts = (n) => chunkGroups(6, n).map((g) => g.first);
    const one = onFirsts([10, _, _, _, _, _], [0], 6);
    assert.deepEqual(onFirsts(one, firsts(2), 6), [10, _, _, _, _, _]);
    assert.deepEqual(onFirsts(one, firsts(4), 6), [10, _, _, _, _, _]);
    const rows = [..."abcdef"].map((text) => ({ text, label: "Coro" }));
    const page = draftOf({ lines: rows, groups: [{ first: 0, label: "Coro" }], starts: one, seconds: [12] });
    for (const n of [2, 4]) {
        const cut = cutDraft(page, n);
        assert.deepEqual(slideStarts(cut), one);
        assert.deepEqual(draftGroups(cut), chunkGroups(6, n, "Coro"));
        assert.deepEqual(cut.map((s) => s.seconds), [12, ...Array(cut.length - 1).fill(_)]);
        assert.equal(draftShape(cutDraft(cut, 0)), draftShape(page), "Desfazer: one slide again");
    }
});

const song = (extra) => {
    const input = syncInputFor({ lyrics: LYRICS });
    const starts = startsFromLines(input.slides, extra?.line_starts || []);
    return { id: "s", title: "Hino", lyrics: LYRICS, audio_url: "keryx-media://v.mp3", duration: 80, slides: input.slides.map((s, i) => ({ ...s, ...(starts[i] === _ ? {} : { start: starts[i] }) })), ...extra };
};
test("open and save untouched: the same slides, the same lines", () => {
    const input = syncInputFor(song({ line_starts: LINES }));
    assert.deepEqual(input.groups.map((g) => g.first), FIRSTS);
    const patch = marksPatch(song({ line_starts: LINES }), input.starts);
    assert.deepEqual(patch.line_starts, LINES);
    assert.deepEqual(patch.slides.map((s) => s.start), [10, 20, 40, 52]);
    assert.deepEqual(patch.slides.map((s) => s.duration), [10, 20, 12, 28]);
});

// ---------- The lines and the repetitions, now kept ----------

test("the page opens with every line's time, the slide's on its first line", () => {
    const page = open();
    assert.deepEqual(page.map(({ at, lines }) => [at, lines]), [[10, [0, 3]], [20, [0, 4, 8, _]], [40, [0]], [52, [0, _, 3]]]);
    assert.deepEqual(slideStarts(page), onFirsts(LINES, FIRSTS, N));
    assert.deepEqual(lineTimes(page), [10, 13, 20, 24, 28, _, 40, 52, _, 55], "slide 4 comes in at its second line, as always");
    assert.deepEqual([draftRows(page), draftGroups(page)], [ROWS, GROUPS]);
    assert.deepEqual([draftOf(), draftOf({ lines: null, groups: null })], [[], []], "a file with no lyrics");
});

test("a slide moved takes its lines along; the others' stay to the thousandth", () => {
    const raw = [10, 13, 131.1, 134.2, 138.456, _, 171, _, 180, 182.3];
    const page = open(raw);
    assert.deepEqual(lineTimes(page), [10, 13, 131.1, 134.2, 138.456, _, 171, 180, _, 182.3]);
    const moved = DRAFT.act(page, (s) => setMark(s, 2, s[2] + 0.1));
    assert.deepEqual(lineTimes(moved), [10, 13, 131.2, 134.3, 138.556, _, 171, 180, _, 182.3]);
    const both = DRAFT.act(page, (s) => shiftMarks(s, [2, 6], 2));
    assert.deepEqual(lineTimes(both), [10, 13, 133.1, 136.2, 140.456, _, 173, 180, _, 182.3]);
});

test("the mark of slide 2 from 20 to 28: its own second line at 24 does not hold it, and goes along", () => {
    assert.equal(setMark(LINES, 2, 28)[2], 23.9, "over every line's time it stopped there");
    const moved = DRAFT.act(open(), typed(1, 28));
    assert.deepEqual(lineTimes(moved), [10, 13, 28, 32, 36, _, 40, 52, _, 55]);
});

test("a line the next slide passes has no time, until the slide moves back", () => {
    const far = DRAFT.act(open(), typed(1, 35));
    assert.deepEqual(lineTimes(far), [10, 13, 35, 39, _, _, 40, 52, _, 55]);
    assert.deepEqual(lineTimes(DRAFT.act(far, typed(1, 20))), lineTimes(open()));
    // The slide before too: slide 2 dragged onto its lines.
    const near = DRAFT.act(open(), typed(1, 12));
    assert.deepEqual(lineTimes(near), [10, _, 12, 16, 20, _, 40, 52, _, 55]);
});

test("a slide that loses its mark loses its lines' and repetitions'; Desfazer brings all back", () => {
    const page = open(LINES, { repeats: [{ of: 20, again: [31, 35] }] });
    const cleared = DRAFT.act(page, typed(1, _));
    assert.deepEqual(lineTimes(cleared), [10, 13, _, _, _, _, 40, 52, _, 55]);
    assert.deepEqual(repeatStarts(cleared), []);
    assert.equal(cleared[1].again.length, 2, "it still repeats as many times");
    assert.deepEqual(lineTimes(DRAFT.act(cleared, typed(1, 22))), [10, 13, 22, _, _, _, 40, 52, _, 55], "marked again: only its own time");
    const back = undoneDraft(page, cleared);
    assert.deepEqual([lineTimes(back), repeatStarts(back)], [lineTimes(page), [{ of: 20, again: [31, 35] }]]);
});

test("Desfazer keeps the seconds of Por tempo, and takes an inserted slide's away", () => {
    const page = open(LINES, { seconds: [8, _, _, 12] });
    const typedNow = page.map((s, i) => (i === 1 ? { ...s, seconds: 20 } : s));
    assert.deepEqual(undoneDraft(page, typedNow).map((s) => s.seconds), [8, 20, _, 12]);
    const longer = insertSlide(typedNow, 2, { label: "Solo" });
    assert.deepEqual(longer.map((s) => s.seconds), [8, 20, _, _, 12]);
    assert.deepEqual(undoneDraft(page, longer, { inserted: 2 }).map((s) => s.seconds), [8, 20, _, 12]);
    assert.deepEqual(draftRows(longer)[6], { text: "", label: "Solo", part: true });
    assert.deepEqual(lineTimes(longer), [10, 13, 20, 24, 28, _, _, 40, 52, _, 55]);
});

test("a recording of LRCLIB brings every line's time", () => {
    const got = takeLines(open(LINES, { repeats: [{ of: 10, again: [16] }] }), [_, 7, 11, 13, _, 19, _, 30, 32]);
    assert.deepEqual(lineTimes(got), [7, _, 11, 13, _, 19, _, 30, 32, _]);
    // Its repetitions stay as far from the slide as they were: past slide 2 now, no time.
    assert.deepEqual(repeatStarts(got), []);
    assert.deepEqual(got[0].again, [6]);
});

test("the lyrics split on the page: each new slide comes in at its own first line's time", () => {
    const rows = [..."abcdef"].map((text) => ({ text, label: "" }));
    const page = draftOf({ lines: rows, groups: [{ first: 0, label: "" }], starts: [10, 12, _, 16, 18, _], repeats: [{ of: 10, again: [30, 50] }] });
    assert.deepEqual(slideStarts(page), [10, _, _, _, _, _]);
    const two = cutDraft(page, 2);
    assert.deepEqual(slideStarts(two), [10, _, 16, _, 18, _]);
    assert.deepEqual(lineTimes(two), [10, 12, 16, _, 18, _]);
    assert.deepEqual(two.map((s) => s.again), [[20, 40], [], []]);
    const back = cutDraft(two, 0);
    assert.deepEqual(back, draftOf({ lines: rows, groups: [{ first: 0, label: "" }], starts: [10, 12, 16, _, 18, _], repeats: [{ of: 10, again: [30, 50] }] }));
    // Undo entries from before the split come back split, as the page is.
    assert.deepEqual(slideStarts(undoneDraft(page, two, { recut: 2 })), slideStarts(two));
    assert.deepEqual(undoneDraft(two, back, { recut: 0 }).length, 1);
});

test("repeat_starts: read by the slide's own time, moved with it, cleaned of what has no slide", () => {
    const stored = [{ of: 20.005, again: [30.1, _, 36.3] }, { of: 99, again: [100] }, null, { of: "20", again: "x" }, { of: 52, again: [_, _] }];
    const page = open(LINES, { repeats: stored });
    assert.deepEqual(page.map((s) => s.again), [[], [10.1, _, 16.3], [], [_, _]]);
    assert.deepEqual(repeatStarts(page), [{ of: 20, again: [30.1, _, 36.3] }]);
    assert.deepEqual(repeatStarts(DRAFT.act(page, typed(1, 22))), [{ of: 22, again: [32.1, _, 38.3] }]);
    // One the next slide passes is not kept; the lines come before the first repetition.
    assert.deepEqual(repeatStarts(DRAFT.act(page, typed(1, 25))), [{ of: 25, again: [35.1, _, _] }]);
    assert.deepEqual(lineTimes(open(LINES, { repeats: [{ of: 20, again: [26, 32] }] })), [10, 13, 20, 24, _, _, 40, 52, _, 55]);
    for (const bad of [null, "x", {}, [{ of: 20 }], [{ of: 20, again: { 0: 3 } }]]) assert.deepEqual(repeatStarts(open(LINES, { repeats: bad })), []);
});

const [A, B, C] = ["cantada", "errado", "certo"].map((f) => `http://127.0.0.1:7700/media/${f}.mp3`);
test("another file: the lines stay with their slides, and a result waiting gives the marks before it back", () => {
    const page = { draft: open(), aligned: null, owner: { url: A, kept: [] } };
    const b = swapDraft({ ...page, from: A, to: B });
    assert.equal(b.offer, A);
    assert.equal(b.draft, page.draft);
    assert.equal(marksOwner(b.owner, { media: B, starts: slideStarts(b.draft) }), A);
    const waiting = alignedFrom({ starts: slideStarts(open()), low: [], match: true }, { from: "cantada", door: "swap", before: page.draft, now: slideStarts(page.draft) });
    const c = swapDraft({ draft: DRAFT.act(open(), typed(1, 28)), aligned: waiting, owner: b.owner, from: B, to: C });
    assert.deepEqual([lineTimes(c.draft), c.offer, c.aligned], [lineTimes(page.draft), A, null]);
});

test("swapEntry: Ctrl+Z past a swap still knows whose marks they are (DEZ-121)", () => {
    // A mark moved on A (its undo entry says "A's, none left from before"),
    // then B comes in and that move is undone: the marks are A's, not B's.
    const entry = { draft: open(), aligned: null, owner: { url: A, kept: [] }, end: 9 };
    const onB = swapEntry(entry, { from: A, to: B });
    assert.equal(marksOwner(onB.owner, { media: B, starts: slideStarts(onB.draft) }), A);
    assert.equal(swapDraft({ ...onB, from: B, to: C }).offer, A);
    assert.equal(onB.end, 9);
    // An entry with a result waiting goes back to the marks before it.
    const before = open([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    const aligned = alignedFrom({ starts: slideStarts(open()), low: [], match: true }, { from: "cantada", door: "swap", before, now: slideStarts(before) });
    const waiting = swapEntry({ ...entry, aligned }, { from: A, to: B });
    assert.deepEqual([lineTimes(waiting.draft), waiting.aligned], [[1, 2, 3, 4, 5, 6, 7, 8, 9, 10], null]);
    // The Início and the Fim are the new file's: the old one's are not put on it.
    const cut = { start: 2, end: 180, endFade: 3 };
    assert.deepEqual((({ start, end, endFade }) => ({ start, end, endFade }))(swapEntry(entry, { from: A, to: B, cut })), cut);
    // LRCLIB marks still to be placed are of no file, in an entry too.
    assert.equal(swapEntry({ ...entry, sug: { from: "x", missing: [] } }, { from: A, to: B }).owner.url, B);
});

test("a draft kept by a KERYX from before still opens, split or not", () => {
    const page = open(LINES, { repeats: [{ of: 20, again: [30] }], seconds: [_, 9, _, _] });
    assert.deepEqual(draftSaved(JSON.parse(JSON.stringify({ draft: page }))), page);
    const old = draftSaved({ starts: onFirsts(LINES, FIRSTS, N), lineRows: ROWS, groupRows: GROUPS, durations: [_, 9, _, _], split: 0 });
    assert.deepEqual([slideStarts(old), old[1].seconds, draftShape(old)], [slideStarts(page), 9, draftShape(page)]);
    const rows = [..."abcd"].map((text) => ({ text, label: "" }));
    const split = draftSaved({ starts: [10, _, 14, _], lineRows: rows, groupRows: [{ first: 0, label: "" }], durations: null, split: 2 });
    assert.deepEqual([split.length, slideStarts(split)], [2, [10, _, 14, _]]);
    assert.deepEqual(draftSaved({ starts: [], lineRows: null, groupRows: null, split: 0 }), []);
});

test("an old draft whose seconds nobody touched (durations null) keeps the song's, split or not", () => {
    const old = { starts: onFirsts(LINES, FIRSTS, N), lineRows: ROWS, groupRows: GROUPS, durations: null, split: 0 };
    assert.deepEqual(draftSaved(old, [_, 30, _, _]).map((s) => s.seconds), [_, 30, _, _]);
    assert.deepEqual(draftSaved({ ...old, durations: [_, _, 5, _] }, [_, 30, _, _]).map((s) => s.seconds), [_, _, 5, _], "touched: the draft's own");
    const rows = [..."abcd"].map((text) => ({ text, label: "" }));
    const split = { starts: [10, _, 14, _], lineRows: rows, groupRows: [{ first: 0, label: "" }], split: 2 };
    assert.deepEqual(draftSaved({ ...split, durations: null }, [30]).map((s) => s.seconds), [30, _]);
    assert.deepEqual(draftSaved({ ...split, durations: [_, 9] }, [30]).map((s) => s.seconds), [_, 9], "given after the split");
    assert.deepEqual(draftSaved({ draft: open(LINES, { seconds: [_, _, 7, _] }) }, [1, 2, 3, 4]).map((s) => s.seconds), [_, _, 7, _]);
});

test("Distribuir: the lines inside enter by estimate, the repetitions lose their times", () => {
    const page = open([10, 13, 16.5, _, 30, 34, 50, 54, 58, 70], { repeats: [{ of: 16.5, again: [40, 45] }], seconds: [_, 6, _, _] });
    const out = spreadStarts(page, spread(296));
    assert.deepEqual(lineTimes(out), [0, _, 74, _, _, _, 148, 222, _, _], "no distance of the old recording");
    assert.deepEqual([repeatStarts(out), out[1].again, out[1].seconds], [[], [_, _], 6]);
});

test("slides with no words are walls: the lyrics on each side are cut apart (owner 2026-12-26)", () => {
    const rows = [..."abcdef"].map((text) => ({ text, label: "Coro" }));
    const one = draftOf({ lines: rows, groups: [{ first: 0, label: "Coro" }], starts: [5, 7, 9, 11, 13, 15], seconds: [12] });
    const cut = cutDraft(one, 2);
    const page = insertSlide(insertSlide(cut, 2, { label: "Solo" }), 4, { label: "Instrumental" }).map((s) => (s.label === "Instrumental" ? { ...s, at: 20, lines: [0] } : s));
    const texts = (d) => d.map((s) => s.text.replaceAll("\n", "") || `[${s.label}]`).join(" ");
    assert.equal(texts(page), "ab cd [Solo] ef [Instrumental]");
    // Desfazer of the split: each stretch one slide, the blanks where they were.
    const back = cutDraft(page, 0);
    assert.equal(texts(back), "abcd [Solo] ef [Instrumental]");
    assert.deepEqual(slideStarts(back).filter(Number.isFinite), [5, 13, 20]);
    assert.deepEqual(back.map((s) => Boolean(s.part)), [false, true, false, true]);
    assert.equal(back[0].seconds, 12);
    assert.equal(texts(cutDraft(back, 2)), "ab cd [Solo] ef [Instrumental]");
    // Numbers of the slides inserted, which a split in between does not move.
    assert.deepEqual([partNo(page, 4), partAt(back, 1), partAt(back, 5)], [1, 3, null]);
});

test("a slide put in and taken out again: Desfazer gives each its own seconds", () => {
    const page = open(LINES, { seconds: [8, 9, _, 12] });
    const longer = insertSlide(page, 1, { label: "Solo" }).map((s) => (s.part ? { ...s, seconds: 4 } : s));
    const without = removeSlide(longer, 1);
    assert.deepEqual(without.map((s) => s.seconds), [8, 9, _, 12]);
    assert.deepEqual(undoneDraft(longer, without, { removed: 1 }).map((s) => s.seconds), [8, 4, 9, _, 12]);
});

test("Depois da letra is the last slide with no words, after some that has", () => {
    const slide = (text) => ({ text, label: "", at: _, lines: text.split("\n").map(() => _), again: [] });
    assert.equal(afterSlide([slide("a"), slide("")]), 1);
    assert.equal(afterSlide([slide("a"), slide(""), slide("b")]), -1);
    assert.equal(afterSlide([slide("")]), -1, "a song of parts alone has no lyrics to leave");
    assert.equal(afterSlide([slide(""), slide(" ")]), -1);
    assert.equal(afterSlide([]), -1);
});

test("the lyrics split with a Desfazer waiting: the marks it goes back to are split too", () => {
    const rows = [..."abcdef"].map((text) => ({ text, label: "" }));
    const one = draftOf({ lines: rows, groups: [{ first: 0, label: "" }], starts: [5, 7, 9, 11, 13, 15] });
    const page = cutDraft(one, 2);
    const done = cutWaiting({ delta: 3, before: one }, 2);
    assert.equal(done.delta, 3);
    assert.deepEqual(slideStarts(undoneDraft(done.before, page)), [5, _, 9, _, 13, _]);
    assert.equal(cutWaiting(done, 0).before.length, 1, "and one slide again with the page");
    assert.equal(cutWaiting(null, 2), null);
    const same = { before: one };
    assert.equal(cutWaiting(same, null), same, "an undo entry cut as the page is");
});

test("the order of Espaço: the lines when asked, the repetitions, the next slide, Depois da letra", () => {
    const five = { text: "1\n2\n3\n4\n5", label: "", at: _, lines: Array(5).fill(_), again: [_, _], seconds: _ };
    const three = { ...five, text: "1\n2\n3", lines: Array(3).fill(_), again: [] };
    const say = (stops) => stops.map((s) => (s.after ? "after" : s.again !== undefined ? `${s.slide + 1}:${s.again + 2}ª` : `${s.slide + 1}.${s.row + 1}`)).join(" ");
    const page = [five, three];
    for (const karaoke of [undefined, "", "all"]) assert.equal(say(espacoStops(page, { karaoke })), "1.1 1:2ª 1:3ª 2.1 after");
    assert.equal(say(espacoStops(page, { karaoke: "1" })), "1.1 1.2 1.3 1.4 1.5 1:2ª 1:3ª 2.1 2.2 2.3 after");
    assert.equal(say(espacoStops(page, { karaoke: "2" })), "1.1 1.3 1.5 1:2ª 1:3ª 2.1 2.3 after", "2 + 2 + 1, never a pair across two slides");
    assert.equal(say(espacoStops(page, { repeats: false })), "1.1 2.1 after", "no file: no repetitions");
    assert.deepEqual(espacoStops([]), []);
});
