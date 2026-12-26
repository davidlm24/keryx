// node --test src/lib/console/slideDraft.test.mjs   (npm test)
// Marcar os tempos over one draft (owner 2026-12-26): the times every action
// of the page gives a song in Slides, pinned before the draft existed
// (`TODAY` is what SyncView.jsx did with one time per slide on its first line).
import test from "node:test";
import assert from "node:assert/strict";
import { onFirsts, setMark, nudge, recordMark, shiftMarks, distributeSlides, fitMarks, chunkGroups, spliceMarks, startsFromLines } from "./lyricSync.js";
import { anchorMarks, anchorIndex } from "./lrcPick.js";
import { cutsPlan } from "./videoCuts.js";
import { mapMarks } from "./audioAlign.js";
import { syncInputFor, marksPatch } from "./songMarks.js";

const _ = null;
// Four slides: two lines, four lines, a part with no lyrics, three lines (its
// first one not found by LRCLIB); marked line by line.
const LYRICS = "[Estrofe 1]\na um\na dois\n\n[Refrão]\nb um\nb dois\nb três\nb quatro\n\n[Ministração]\n\n[Estrofe 2]\nc um\nc dois\nc três";
const LINES = [10, 13, 20, 24, 28, _, 40, _, 52, 55];
const N = LINES.length;
const FIRSTS = [0, 2, 6, 7];
const slidesOf = (starts, firsts = FIRSTS) => firsts.map((f) => starts[f]);

// The page as it was: one array, a slide's time on its first line.
const TODAY = {
    open: (marks) => onFirsts(marks, FIRSTS, N),
    act: (page, f) => f(page),
    take: (page, marks) => onFirsts(fitMarks(marks, N), FIRSTS, N),
    insert: (page, k) => spliceMarks(page, FIRSTS[k + 1] ?? N, 0, 1),
    starts: (page) => page,
};
export const PAGES = { "as it was": TODAY };

// [the action, what it does to the slides' times, the times after it]
const slide = (k) => FIRSTS[k];
const typed = (k, v) => (s) => setMark(s, slide(k), v);
const ACTIONS = [
    ["nothing", (s) => s, [10, 20, 40, 52]],
    ["Espaço on slide 2, past where its second line was", (s) => recordMark(s, slide(1), 26.04), [10, 26, 40, 52]],
    ["Espaço on slide 2, past slide 3", (s) => recordMark(s, slide(1), 41), [10, 41, _, 52]],
    ["Espaço on slide 3, before slide 2", (s) => recordMark(s, slide(2), 15), [10, _, 15, 52]],
    ["a time typed on slide 2, or Aqui", typed(1, 28), [10, 28, 40, 52]],
    ["a time typed past the next slide", typed(1, 60), [10, 39.9, 40, 52]],
    ["a time typed before the slide before", typed(1, 3), [10, 10.1, 40, 52]],
    ["− on slide 2", (s) => nudge(s, slide(1), -0.1), [10, 19.9, 40, 52]],
    ["+ on slide 4", (s) => nudge(s, slide(3), 0.1), [10, 20, 40, 52.1]],
    ["slide 1 dragged to the right", (s) => setMark(s, slide(0), 16.27), [16.3, 20, 40, 52]],
    ["slide 2 dragged over slide 1", (s) => setMark(s, slide(1), 0), [10, 10.1, 40, 52]],
    ["slides 2 and 3 moved together", (s) => shiftMarks(s, [slide(1), slide(2)], 5), [10, 25, 45, 52]],
    ["slides 2 and 3 as far as slide 4 lets them", (s) => shiftMarks(s, [slide(1), slide(2)], 30), [10, 31.9, 51.9, 52]],
    ["Distribuir", () => distributeSlides(FIRSTS, N, 80, 4), [4, 23, 42, 61]],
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
});

test("a letter that is one slide, split in 2 and in 4 linhas", () => {
    const firsts = (n) => chunkGroups(6, n).map((g) => g.first);
    const one = onFirsts([10, _, _, _, _, _], [0], 6);
    assert.deepEqual(onFirsts(one, firsts(2), 6), [10, _, _, _, _, _]);
    assert.deepEqual(onFirsts(one, firsts(4), 6), [10, _, _, _, _, _]);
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
