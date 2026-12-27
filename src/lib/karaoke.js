// The Karaokê (owner 2026-12-26, request 4): a song's lyrics as one column that
// goes up the screen, one line, two or the whole stanza lit at a time, the lines
// before and after it faint. What the console sends is content.stage.karaoke
// (karaokeStage.js); which lines are lit now, and where every line stands, is
// worked out here by each screen. Pure, tested (karaoke.test.mjs). A screen loads
// it with the drawing, on demand (components/screen/Karaoke.jsx).

export const GLIDE_MS = 600; // one place up
export const JUMP_MS = 300; // the fade of anything farther
export const FAINT = 0.35;
export const FAINT_LINES = 2; // each side, at most
export const GAP = 1.4; // cqw between two slides, over the lines' own height

const linesOf = (slide) => String((slide && slide.text) || "").split("\n");
export const hasWords = (slide) => Boolean(String((slide && slide.text) || "").trim());

// The lines of a slide lit together: one by one, in pairs (3 = 2 + 1; a pair
// never joins two slides) or all (n 0). -> [[from, to)]
export function groupsOf(count, n) {
    if (!(n > 0)) return [[0, count]];
    const out = [];
    for (let i = 0; i < count; i += n) out.push([i, Math.min(count, i + n)]);
    return out;
}

// The whole song, top to bottom: `steps`, what is lit in turn, and `rows`, every
// line. `led`: the music (or the clock) says which line is sung. Only then is a
// repeated slide (`again`) written once per time; by hand each slide is one step,
// lit whole. A slide whose times are fewer than its lines lights whole too (a
// count with no repetition marked). A slide with no words is the three notes
// (`notes`) or a wall: the background alone, and no faint line shows across it.
// The first step is the introduction, a wall.
export function columnOf(content, led) {
    const slides = (content && content.slides) || [];
    const k = (content && content.stage && content.stage.karaoke) || {};
    const times = k.at || [];
    const steps = [{ slide: -1, pass: 0, at: null, a: 0, b: 1, wall: true }];
    const rows = [{ key: "intro", slide: -1, wall: true, first: true }];
    slides.forEach((slide, i) => {
        const at = times[i] || [];
        if (!hasWords(slide)) {
            const note = (k.notes || []).indexOf(i) >= 0;
            steps.push({ slide: i, pass: 0, at: at.length ? at[0] : null, a: rows.length, b: rows.length + 1, wall: !note });
            rows.push({ key: `${i}:0:0`, slide: i, first: true, ...(note ? { note: true } : { wall: true }) });
            return;
        }
        const lines = linesOf(slide);
        const again = led ? slide.again || [] : [];
        const groups = groupsOf(lines.length, led && at.length >= lines.length ? k.n : 0);
        const starts = [at[0]].concat(again);
        // A repetition runs at the first time's own pace, faster only when it is
        // shorter and its last lines would not come.
        const first = again.length ? again[0] - at[0] : 0;
        const next = slides.slice(i + 1).find((s) => Number.isFinite(s.start) && s.start > slide.start);
        const end = next ? next.start : content.ends ? content.ends.at : NaN;
        starts.forEach((t0, pass) => {
            const long = (pass + 1 < starts.length ? starts[pass + 1] : end) - t0;
            const pace = pass && long > 0 && long < first ? long / first : 1;
            for (const [from, to] of groups) steps.push({ slide: i, pass, at: Number.isFinite(t0) ? t0 + (at[from] - at[0]) * pace : null, a: rows.length + from, b: rows.length + to });
            lines.forEach((text, line) => rows.push({ key: `${i}:${pass}:${line}`, slide: i, line, text, first: !line }));
        });
    });
    return { steps, rows, led: Boolean(led) };
}

// The lines of slide `i` that light together in this column, [[from, to)]: what
// must fit the screen's height. A slide lit whole (by hand, paused, a count with
// no repetition marked) is one group, whatever the song's own lines at a time.
export function litGroups(column, i) {
    const steps = column.steps.filter((s) => s.slide === i && !s.pass);
    return steps.map((s) => [s.a - steps[0].a, s.b - steps[0].a]);
}

// The step lit at `t` seconds (null: nothing leads), never outside the slide on
// air (`index`): the console moves the slide, up to 150 ms after its time. Before
// the first slide (`intro`) the introduction's.
export function litAt(column, index, t, intro = false) {
    if (intro) return 0;
    let lit = -1;
    column.steps.forEach((s, i) => {
        if (s.slide === index && (lit < 0 || (t !== null && s.at !== null && s.at <= t + 1e-6))) lit = i;
    });
    return Math.max(0, lit);
}

// When the next line of the slide on air comes (seconds), or null: none, the next
// slide is the console's to bring.
export function nextLine(column, lit) {
    const next = column.steps[lit + 1];
    return next && next.slide === column.steps[lit].slide && next.at !== null ? next.at : null;
}

// Whether the column goes from one step to another by itself: one place, up or
// down, or lines of the same slide that light or go out where they are (the letra
// automática paused). Anything farther is a quick fade to the right place.
// a, b: { led, lit, step }
export function isNear(a, b) {
    if (a.led === b.led) return Math.abs(a.lit - b.lit) <= 1;
    return a.step.slide === b.step.slide && a.step.pass === b.step.pass;
}
// How long it takes: it ends before the next line comes (`left` seconds, or null).
export const glideMs = (left = null) => (left > 0 ? Math.round(Math.max(120, Math.min(GLIDE_MS, left * 900))) : GLIDE_MS);

// The glide's curve, a cubic-bezier, and when in its time (0–1) it has gone `share` of the way.
const CURVE = [0.22, 0.7, 0.2, 1];
export const EASE = `cubic-bezier(${CURVE.join(", ")})`;
const bezier = (s, a, b) => 3 * (1 - s) * (1 - s) * s * a + 3 * (1 - s) * s * s * b + s * s * s;
export function timeAt(share) {
    if (share <= 0 || share >= 1) return share <= 0 ? 0 : 1;
    let from = 0, to = 1;
    for (let i = 0; i < 24; i++) { const s = (from + to) / 2; if (bezier(s, CURVE[1], CURVE[3]) < share) from = s; else to = s; }
    return bezier(to, CURVE[0], CURVE[2]);
}

// The song's title stands over the column (`head`: where it ends, as in
// placeRows), and a row passes there only out of sight: one that goes out is gone
// before it gets to it, one that comes down from there shows once it is past.
// from, to: { y, o }; -> { delay, duration, easing } of its opacity, or null, the
// glide's own. A row that stands under the title at rest (the theme's Margem at
// Sem) comes in as ever.
export function underTitle(from, to, head, ms) {
    const goes = from.o > 0 && !to.o && to.y < head;
    if (!goes && !(to.o > 0 && !from.o && from.y < head && to.y >= head)) return null;
    const at = Math.floor(ms * timeAt((from.y - head) / (from.y - to.y)));
    return goes ? { delay: 0, duration: at, easing: "linear" } : { delay: at, duration: ms - at, easing: EASE };
}

// How far in from the left of its room a line of justified text starts: the block,
// as wide as the slide's widest line (`wide`), stands where the text is aligned and
// its lines start together. The Faixa is the whole room: they start at its left.
export function insetOf({ justify, band, align }, room, wide) {
    if (!justify || band || align === "left") return 0;
    return (room - wide) / (align === "right" ? 1 : 2);
}

// Where every row stands, in the px of the safe area (`room` high): the lit ones
// where the theme puts its text (`pos`, `nudge` px) and never smaller or moved for
// the faint ones, which show only whole, up to FAINT_LINES each side. Short of
// room, the gap between two slides shrinks first, then the faint lines go. `pad`:
// what the theme's Faixa or Bloco stands past the lit lines, above and below.
// `head`: how far down the song's title comes into the area; no faint line goes there.
// rows: [{ h, first, wall }], lit [a, b). -> { y: [], show: [] (1 lit, FAINT, 0), top, height }
export function placeRows(rows, [a, b], { room, pos = "middle", nudge = 0, pad = 0, gap = 0, head = 0 }) {
    const sum = (from, to) => { let t = 0; for (let i = from; i < to; i++) t += rows[i].h; return t; };
    const height = sum(a, b);
    let top = pos === "top" ? pad : pos === "bottom" ? room - pad - height : (room - height) / 2;
    // The nudge moves the lit lines only inside the area (clampShift).
    top += Math.max(Math.min(0, pad - top), Math.min(Math.max(0, room - pad - height - top), nudge));
    const y = rows.map(() => 0);
    const show = rows.map((_, i) => (i >= a && i < b && !rows[i].wall ? 1 : 0));
    let at = top;
    for (let i = a; i < b; i++) { y[i] = at; at += rows[i].h; }
    const dark = rows[a].wall;
    // One side: `row(k)` is the k-th away from the lit ones, `cut(k)` whether a
    // slide ends between it and the one before.
    const side = (count, space, row, cut, set) => {
        let fit = 0;
        while (!dark && fit < Math.min(count, FAINT_LINES) && !rows[row(fit)].wall) fit++;
        const need = (n) => { let t = 0; for (let k = 0; k < n; k++) t += rows[row(k)].h; return t; };
        while (fit && need(fit) > space + 0.5) fit--;
        let cuts = 0;
        for (let k = 0; k < fit; k++) if (cut(k)) cuts++;
        const tight = cuts ? Math.min(gap, Math.max(0, space - need(fit)) / cuts) : gap;
        let d = pad;
        for (let k = 0; k < count; k++) {
            if (cut(k)) d += k < fit ? tight : gap;
            set(row(k), d);
            d += rows[row(k)].h;
            if (k < fit) show[row(k)] = FAINT;
        }
    };
    side(a, top - pad - Math.max(0, head), (k) => a - 1 - k, (k) => rows[a - k].first, (i, d) => { y[i] = top - d - rows[i].h; });
    side(rows.length - b, room - top - height - pad, (k) => b + k, (k) => rows[b + k].first, (i, d) => { y[i] = top + height + d; });
    return { y, show, top, height };
}
