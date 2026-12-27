import test from "node:test";
import assert from "node:assert/strict";
import { groupsOf, columnOf, litGroups, litAt, nextLine, isNear, glideMs, placeRows, timeAt, underTitle, insetOf, FAINT, GLIDE_MS, EASE } from "./karaoke.js";

const slide = (text, start, more) => ({ text, start, ...more });
const song = (slides, karaoke, more) => ({ slides, stage: { karaoke }, index: 0, ...more });
const lit = (column, i) => { const s = column.steps[i]; return column.rows.slice(s.a, s.b).map((r) => (r.note ? "♪" : r.wall ? "" : r.text)).join("/"); };

test("the lines lit together: one by one, in pairs that never join two slides, the stanza", () => {
    assert.deepEqual(groupsOf(3, 1), [[0, 1], [1, 2], [2, 3]]);
    assert.deepEqual(groupsOf(3, 2), [[0, 2], [2, 3]]);
    assert.deepEqual(groupsOf(5, 2), [[0, 2], [2, 4], [4, 5]]);
    assert.deepEqual(groupsOf(4, 0), [[0, 4]]);
    const c = columnOf(song([slide("a\nb\nc", 10), slide("d", 20)], { n: 2, at: [[10, 12, 14], [20]], notes: [] }), true);
    assert.deepEqual(c.steps.map((_, i) => lit(c, i)), ["", "a/b", "c", "d"]);
    assert.deepEqual(c.steps.map((s) => s.at), [null, 10, 14, 20]);
});

test("the line lit is the last one passed, never outside the slide on air", () => {
    const c = columnOf(song([slide("a\nb", 10), slide("c\nd", 20)], { n: 1, at: [[10, 13], [20, 25]], notes: [] }), true);
    const at = (index, t) => lit(c, litAt(c, index, t));
    assert.equal(at(0, 10), "a");
    assert.equal(at(0, 13), "b");
    // The console's tick is late: past slide 2's time, slide 1 is still on air.
    assert.equal(at(0, 20.1), "b");
    // …and an arrow is early: its first line.
    assert.equal(at(1, 19.9), "c");
    assert.equal(at(1, 30), "d");
    assert.equal(litAt(c, 0, 4, true), 0, "the introduction");
    assert.equal(nextLine(c, litAt(c, 0, 11)), 13);
    assert.equal(nextLine(c, litAt(c, 0, 14)), null, "the next slide is the console's to bring");
});

test("by hand, paused or with nothing leading the whole stanza lights, once", () => {
    const content = song([slide("a\nb", 10, { again: [20, 30] }), slide("c", 40)], { n: 1, at: [[10, 13], [40]], notes: [] });
    const c = columnOf(content, false);
    assert.deepEqual(c.steps.map((_, i) => lit(c, i)), ["", "a/b", "c"]);
    assert.equal(lit(c, litAt(c, 1, null)), "c");
});

test("a repeated stanza is written out time by time: below its last line comes its own first", () => {
    const content = song([slide("a\nb", 10, { again: [20, 26] }), slide("c", 40)], { n: 1, at: [[10, 14], [40]], notes: [] });
    const c = columnOf(content, true);
    assert.deepEqual(c.rows.map((r) => r.text || ""), ["", "a", "b", "a", "b", "a", "b", "c"]);
    // The first time's distances (4 s); a shorter repetition runs faster.
    assert.deepEqual(c.steps.map((s) => s.at), [null, 10, 14, 20, 20 + 4 * 0.6, 26, 30, 40]);
    assert.equal(litAt(c, 0, 19.9), 2);
    assert.equal(litAt(c, 0, 20), 3);
    assert.equal(litAt(c, 0, 39), 6, "the last time stays until the next slide");
    assert.equal(new Set(c.rows.map((r) => r.key)).size, c.rows.length);
});

test("a count with no repetition marked lights the whole stanza", () => {
    const c = columnOf(song([slide("a\nb", 10), slide("c\nd", 20)], { n: 1, at: [[10], [20, 22]], notes: [] }), true);
    assert.deepEqual(c.steps.map((_, i) => lit(c, i)), ["", "a/b", "c", "d"]);
});

// The height a slide must fit is the one of the lines it really lights together:
// a stanza lit whole in a song of 1 linha ran past the top and the bottom.
test("what must fit the screen: the lines a slide lights together", () => {
    const slides = [slide("a\nb\nc", 10), slide("d\ne\nf", 20), slide("", 30), slide("g\nh", 40, { again: [50] })];
    const content = song(slides, { n: 1, at: [[10, 12, 14], [20], [30], [40, 43]], notes: [2] });
    const led = columnOf(content, true), byHand = columnOf(content, false);
    assert.deepEqual(litGroups(led, 0), [[0, 1], [1, 2], [2, 3]]);
    assert.deepEqual(litGroups(led, 1), [[0, 3]], "//5x with no repetition marked");
    assert.deepEqual(litGroups(led, 2), [[0, 1]]);
    assert.deepEqual(litGroups(led, 3), [[0, 1], [1, 2]], "a repetition is no other group");
    // By hand, paused, the sound stopped, before Iniciar.
    assert.deepEqual([0, 1, 2, 3].map((i) => litGroups(byHand, i)), [[[0, 3]], [[0, 3]], [[0, 1]], [[0, 2]]]);
    assert.deepEqual(litGroups(columnOf(song(slides.slice(0, 1), { n: 2, at: [[10, 12, 14]] }), true), 0), [[0, 2], [2, 3]]);
});

test("the notes are lit in the column; a blank slide is a wall no faint line crosses", () => {
    const c = columnOf(song([slide("a", 1), slide("", 5), slide("b", 9), slide("", 12), slide("c", 15)], { n: 1, at: [[1], [5], [9], [12], [15]], notes: [1] }), true);
    assert.deepEqual(c.steps.map((_, i) => lit(c, i)), ["", "a", "♪", "b", "", "c"]);
    const h = c.rows.map((r) => ({ ...r, h: 10 }));
    const show = (i) => placeRows(h, [c.steps[i].a, c.steps[i].b], { room: 90 }).show;
    assert.deepEqual(show(1), [0, 1, FAINT, FAINT, 0, 0], "the introduction before it is a wall");
    assert.deepEqual(show(2), [0, FAINT, 1, FAINT, 0, 0]);
    assert.deepEqual(show(4), [0, 0, 0, 0, 0, 0], "only the background");
    assert.deepEqual(show(5), [0, 0, 0, 0, 0, 1]);
});

test("one place glides, before the next line comes; anything farther is a jump", () => {
    const at = (led, i, slideNo = 0, pass = 0) => ({ led, lit: i, step: { slide: slideNo, pass } });
    assert.equal(isNear(at(true, 3), at(true, 4)), true);
    assert.equal(isNear(at(true, 4), at(true, 3)), true);
    assert.equal(isNear(at(true, 3), at(true, 5)), false);
    // Letra automática paused: the lines of the same slide light where they are.
    assert.equal(isNear(at(true, 7, 2), at(false, 3, 2)), true);
    assert.equal(isNear(at(true, 7, 2, 1), at(false, 3, 2)), false);
    assert.equal(glideMs(), GLIDE_MS);
    assert.equal(glideMs(5), GLIDE_MS);
    assert.equal(glideMs(0.4), 360);
    assert.equal(glideMs(0.05), 120);
});

// The default safe area is 42.25 cqw high; a line is 1.22 of its size. In px of a
// 1280 screen.
const PX = 12.8;
const rowsOf = (n, size, every = 4) => Array.from({ length: n }, (_, i) => ({ h: size * 1.22 * PX, first: i % every === 0 }));
const sides = (size, lines) => {
    const { show, height, top } = placeRows(rowsOf(20, size, 1), [8, 8 + lines], { room: 42.25 * PX, gap: 1.4 * PX });
    assert.ok(Math.abs(top + height / 2 - 21.125 * PX) < 1e-6, "the lit lines stay in the middle");
    return [show.slice(0, 8).filter((o) => o === FAINT).length, show.slice(8 + lines).filter((o) => o === FAINT).length];
};
test("how many faint lines fit: only whole ones, never moving the lit ones (G 7, GG 5, GGG 4 lines)", () => {
    assert.deepEqual([1, 2, 4, 6].map((n) => sides(4.8, n)), [[2, 2], [2, 2], [1, 1], [0, 0]]);
    assert.deepEqual([1, 2, 4].map((n) => sides(5.8, n)), [[2, 2], [1, 1], [0, 0]]);
    assert.deepEqual([1, 2, 4].map((n) => sides(7, n)), [[1, 1], [1, 1], [0, 0]]);
});

test("the gap between two slides shrinks before a faint line goes", () => {
    const rows = rowsOf(20, 4.8, 1);
    const wide = placeRows(rows, [8, 9], { room: 60 * PX, gap: 18 });
    assert.ok(Math.abs(wide.y[9] - (wide.top + wide.height) - 18) < 1e-6);
    // 2 lines lit: 156 px a side for two faint lines of 75 and two gaps.
    const tight = placeRows(rows, [8, 10], { room: 36 * PX, gap: 18 });
    const gap = tight.y[10] - (tight.top + tight.height);
    assert.ok(gap >= 0 && gap < 18, String(gap));
    assert.equal(tight.show[11], FAINT);
    assert.ok(tight.y[11] + rows[11].h <= 36 * PX + 0.5);
});

// The theme's Margem at P or Sem brings the area up to the song's title.
test("no faint line runs over the song's title, and the lit ones do not move for it", () => {
    const rows = rowsOf(20, 4.8, 4), h = rows[0].h;
    const at = (head) => placeRows(rows, [8, 12], { room: 540, gap: 18, head });
    const free = at(0), under = at(50);
    assert.equal(free.show[7], FAINT);
    assert.ok(free.y[7] < 50);
    assert.equal(under.show[7], 0);
    assert.equal(under.top, free.top);
    assert.deepEqual(under.show.slice(8), free.show.slice(8), "the ones below stay");
    // One that fits under it only with a narrower gap keeps showing.
    const tight = at(free.y[7] + 10);
    assert.equal(tight.show[7], FAINT);
    assert.ok(tight.y[7] >= free.y[7] + 10 - 0.5 && tight.y[7] + h <= tight.top + 0.5);
    // The title over the area (the theme's own Margem): nothing changes.
    assert.deepEqual(at(-40), free);
});

// While the column glided up, the lines that left slid through the title still
// fading (up to a quarter of a second, 27/12).
test("a line that leaves is gone before the song's title, one that comes back shows once past it", () => {
    assert.deepEqual([0, 1, -3, 7].map(timeAt), [0, 1, 0, 1]);
    // The curve on the screen (cubic-bezier(.22, .7, .2, 1)): half the way in 15 % of the time.
    assert.ok(Math.abs(timeAt(0.5) - 0.153) < 0.001);
    assert.equal(EASE, "cubic-bezier(0.22, 0.7, 0.2, 1)");
    for (let p = 0.05; p < 1; p += 0.05) assert.ok(timeAt(p) > timeAt(p - 0.05));

    const fade = (a, oa, b, ob, head = 40) => underTitle({ y: a, o: oa }, { y: b, o: ob }, head, 600);
    // From 90 up to -10, the title ends at 40: half the way, then nothing is left of it.
    assert.deepEqual(fade(90, 1, -10, 0), { delay: 0, duration: 91, easing: "linear" });
    assert.deepEqual(fade(90, FAINT, -10, 0), fade(90, 1, -10, 0));
    // The way back (←) is the same one: out of sight until there.
    assert.deepEqual(fade(-10, 0, 90, 1), { delay: 91, duration: 509, easing: EASE });
    // One that stops short of the title, that stays, or that goes the other way: the glide's own fade.
    assert.equal(fade(90, 1, 40, 0), null);
    assert.equal(fade(150, 1, 60, FAINT), null);
    assert.equal(fade(300, 1, 200, 1), null);
    assert.equal(fade(90, 1, 300, 0), null);
    assert.equal(fade(-10, 0, -90, 0), null);
    // The theme's Margem at Sem puts the lit lines over the title at rest, as in
    // Slides: they come in as ever, and leaving do not cross what is left of it.
    assert.equal(fade(-60, 0, 20, 1), null);
    assert.equal(fade(20, 1, -80, 0).duration, 0);
});

test("justified lines start together where the theme aligns them; in the Faixa, at its left", () => {
    const of = (align, band = false, justify = true) => insetOf({ justify, band, align }, 1000, 400);
    assert.deepEqual(["left", "center", "right"].map((a) => of(a)), [0, 300, 600]);
    // The slide's Faixa is as wide as the screen: its justified text starts at the left, whatever the alignment.
    assert.deepEqual(["left", "center", "right"].map((a) => of(a, true)), [0, 0, 0]);
    // Not justified: each line is aligned by itself in the whole room.
    assert.deepEqual(["left", "center", "right"].map((a) => of(a, false, false)), [0, 0, 0]);
});

test("the lit lines stand where the theme puts its text, and the nudge keeps them inside", () => {
    const rows = rowsOf(9, 5, 3).map((r) => ({ ...r, h: 6.1 }));
    const at = (more) => placeRows(rows, [3, 4], { room: 42, gap: 1, ...more });
    assert.equal(at({ pos: "top" }).top, 0);
    assert.deepEqual(at({ pos: "top" }).show, [0, 0, 0, 1, FAINT, FAINT, 0, 0, 0]);
    assert.ok(Math.abs(at({ pos: "bottom" }).top - (42 - 6.1)) < 1e-6);
    assert.deepEqual(at({ pos: "bottom" }).show, [0, FAINT, FAINT, 1, 0, 0, 0, 0, 0]);
    assert.ok(Math.abs(at({ nudge: -5 }).top - (17.95 - 5)) < 1e-6);
    assert.equal(at({ nudge: -500 }).top, 0);
    // The Faixa's own height: inside the area, and never under a faint line.
    const band = at({ pos: "top", pad: 1.4 });
    assert.equal(band.top, 1.4);
    assert.ok(band.y[4] >= band.top + band.height + 1.4 - 1e-6);
});
