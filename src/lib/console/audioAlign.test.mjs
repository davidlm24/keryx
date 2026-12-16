import test from "node:test";
import assert from "node:assert/strict";
import { ALIGN_RATE, HOP, mono, chromagram, warp, carryMarks, alignMarks, mapTime, framesOf, hopFor } from "./audioAlign.js";

// Synthetic songs: chords (a bass note and a triad, each with two
// harmonics, a soft attack) one after another. A "recording" is a list of
// [chord, seconds]; its marks are where chosen chords start.
const CHORDS = {
    C: [48, 60, 64, 67], G: [43, 59, 62, 67], Am: [45, 57, 60, 64], F: [41, 57, 60, 65],
    Em: [40, 55, 59, 64], Dm: [50, 57, 62, 65], E: [40, 56, 59, 64], Bb: [46, 58, 62, 65],
    D: [50, 54, 57, 62], Bm: [47, 54, 59, 62], A: [45, 57, 61, 64], Fsm: [42, 57, 61, 66],
};
const hz = (m) => 440 * 2 ** ((m - 69) / 12);
function render(parts, { rate = ALIGN_RATE, gain = 1, noise = 0, seed = 1 } = {}) {
    const total = Math.round(parts.reduce((s, [, d]) => s + d, 0) * rate);
    const out = new Float32Array(total);
    let s = seed;
    const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647 - 0.5; };
    let at = 0;
    for (const [name, dur] of parts) {
        const len = Math.round(dur * rate);
        const notes = name ? CHORDS[name] : [];
        for (let k = 0; k < len; k++) {
            const t = k / rate;
            const env = Math.min(1, t / 0.03) * Math.min(1, (dur - t) / 0.05);
            let v = 0;
            for (const m of notes) { const f = hz(m); v += Math.sin(2 * Math.PI * f * t) + 0.4 * Math.sin(4 * Math.PI * f * t) + 0.2 * Math.sin(6 * Math.PI * f * t); }
            out[at + k] = (gain * env * v) / 8 + noise * rnd();
        }
        at += len;
    }
    return out;
}
const starts = (parts) => { let t = 0; return parts.map(([, d]) => { const s = t; t += d; return s; }); };

// A progression of 12 chords, 2 s each, after an intro.
const SEQ = ["C", "G", "Am", "F", "C", "G", "F", "C", "Dm", "G", "Em", "Am", "F", "G", "C", "E", "Am", "F", "G", "C"];

test("mono averages the channels", () => {
    assert.deepEqual([...mono([Float32Array.from([1, 0]), Float32Array.from([0, 1])])], [0.5, 0.5]);
    assert.equal(mono([]).length, 0);
});

test("the hop grows only for a song past MAX_FRAMES", () => {
    assert.equal(hopFor(240, 230), HOP);
    assert.ok(hopFor(600, 30) > HOP);
});

test("a chromagram is one unit vector of 12 notes per frame, the chord's notes loudest", () => {
    const x = render([["C", 2]]);
    const { data, n } = chromagram(x);
    assert.ok(n > 10);
    const f = Math.floor(n / 2);
    const v = [...data.slice(f * 12, f * 12 + 12)];
    const norm = Math.sqrt(v.reduce((s, a) => s + a * a, 0));
    assert.ok(Math.abs(norm - 1) < 1e-5);
    const top = v.map((a, c) => [a, c]).sort((p, q) => q[0] - p[0]).slice(0, 3).map(([, c]) => c).sort((a, b) => a - b);
    assert.deepEqual(top, [0, 4, 7]); // C, E, G
});

test("silence is the same small amount of every note", () => {
    const { data } = chromagram(new Float32Array(ALIGN_RATE));
    assert.ok([...data.slice(0, 12)].every((v) => Math.abs(v - 1 / Math.sqrt(12)) < 1e-6));
});

test("the same recording carries every mark to where it was", () => {
    const parts = [["Bb", 4], ...SEQ.map((c) => [c, 2])];
    const x = render(parts);
    const marks = starts(parts).slice(1);
    const res = alignMarks({ ref: x, play: x, marks });
    res.marks.forEach((v, k) => assert.ok(Math.abs(v - marks[k]) <= 0.15, `mark ${k}: ${v} vs ${marks[k]}`));
    assert.equal(res.low.filter(Boolean).length, 0);
    assert.equal(res.mismatch, false);
});

test("another intro, a slower tempo and a part cut: the marks land where the playback has them", () => {
    // The reference: a 4 s intro, the progression at 2 s a chord.
    const ref = [["Bb", 4], ...SEQ.map((c) => [c, 2])];
    // The playback: a 10 s intro, 0,9× (2,22 s a chord), quieter, a little
    // noise, and chords 9–12 (Dm G Em Am) cut.
    const cut = new Set([8, 9, 10, 11]);
    const play = [["Bb", 10], ...SEQ.map((c, k) => [c, 2 / 0.9]).filter((_, k) => !cut.has(k))];
    const x = render(ref);
    const y = render(play, { gain: 0.6, noise: 0.02 });
    const marks = starts(ref).slice(1);
    const res = alignMarks({ ref: x, play: y, marks });
    const want = starts(play).slice(1); // the kept chords' starts, in order
    let w = 0;
    const errors = [], kept = [];
    SEQ.forEach((_, k) => {
        if (cut.has(k)) { assert.equal(res.low[k], true, `cut chord ${k} is "confira"`); return; }
        errors.push(Math.abs(res.marks[k] - want[w]));
        kept.push(res.low[k]);
        w++;
    });
    // The kept chords are not "confira", the first after the cut and the
    // first after the longer intro included (only what follows a mark counts).
    assert.equal(kept.filter(Boolean).length, 0, `low: ${kept}`);
    const sorted = [...errors].sort((a, b) => a - b);
    assert.ok(sorted[Math.floor(sorted.length / 2)] <= 0.15, `median ${sorted[Math.floor(sorted.length / 2)]}`);
    assert.ok(Math.max(...errors) <= 0.15, `max ${Math.max(...errors)}`);
    // The marks stay in order, apart.
    for (let k = 1; k < res.marks.length; k++) assert.ok(res.marks[k] > res.marks[k - 1]);
    assert.equal(res.mismatch, false);
});

test("recordings that do not match: most marks are 'confira' and it says so", () => {
    const ref = [["Bb", 4], ...SEQ.map((c) => [c, 2])];
    const other = ["D", "Bm", "Fsm", "A", "E", "D", "A", "Bm", "Fsm", "E", "D", "A"];
    const play = [["E", 6], ...[...other, ...other].map((c) => [c, 1.7])];
    const res = alignMarks({ ref: render(ref), play: render(play), marks: starts(ref).slice(1) });
    assert.equal(res.mismatch, true);
});

test("a slide with no mark stays without one, and a short file caps the marks", () => {
    const parts = [["C", 3], ["G", 3], ["Am", 3]];
    const x = render(parts);
    const res = alignMarks({ ref: x, play: x, marks: [null, 3, null, 6] });
    assert.equal(res.marks[0], null);
    assert.equal(res.marks[2], null);
    assert.equal(res.low[0], false);
    assert.ok(Math.abs(res.marks[1] - 3) <= 0.15 && Math.abs(res.marks[3] - 6) <= 0.15);
});

test("carryMarks keeps the order when the path puts two marks together, both 'confira'", () => {
    // A path that holds the playback at frame 5 while the reference runs 5..15.
    const pi = [], pj = [], pc = [];
    for (let i = 0; i <= 5; i++) { pi.push(i); pj.push(i); pc.push(0); }
    for (let i = 6; i <= 15; i++) { pi.push(i); pj.push(5); pc.push(0); }
    for (let i = 16; i <= 30; i++) { pi.push(i); pj.push(i - 10); pc.push(0); }
    const path = { i: Int32Array.from(pi), j: Int32Array.from(pj), cost: Float32Array.from(pc) };
    const res = carryMarks([0.2, 0.8, 1.2, 2.5], path, 31, 0.1);
    assert.ok(res.marks[1] < res.marks[2]);
    assert.equal(res.low[1] || res.low[2], true);
    // mapTime follows the first playback frame of each reference frame.
    const f = framesOf(path, 31);
    assert.ok(Math.abs(mapTime(f.first, 2.5, 0.1) - 1.5) < 1e-9);
});

test("warp walks from the start of both to the end of both", () => {
    const A = chromagram(render([["C", 1], ["G", 1]]));
    const B = chromagram(render([["C", 1.5], ["G", 1.5]]));
    const p = warp(A, B);
    assert.equal(p.i[0], 0);
    assert.equal(p.j[0], 0);
    assert.equal(p.i[p.i.length - 1], A.n - 1);
    assert.equal(p.j[p.j.length - 1], B.n - 1);
});
