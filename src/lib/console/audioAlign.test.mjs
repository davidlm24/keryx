import test from "node:test";
import assert from "node:assert/strict";
import { alignAudio, chroma, features, segmentsOf, mixDown, ALIGN_SR } from "./audioAlign.js";

// Synthetic songs: a sequence of chords (triads, a few harmonics each), the
// reference with a "voice" (a sine on a chord note) and one timbre, the
// playback with another timbre and no voice — what a playback is to the
// sung recording. Marks are chord changes; the expected mark on the
// playback is the same change there.
const SR = ALIGN_SR;
const TRIADS = [];
for (let root = 0; root < 12; root++) { TRIADS.push([root, root + 4, root + 7]); TRIADS.push([root, root + 3, root + 7]); }
const freq = (n) => 130.81 * 2 ** (n / 12); // n semitones over C3
// A sine table: the synthesis is the slow part of these tests.
const TABLE = 8192;
const SINE = Float32Array.from({ length: TABLE }, (_, k) => Math.sin((2 * Math.PI * k) / TABLE));
const sin = (cycles) => SINE[Math.floor((cycles - Math.floor(cycles)) * TABLE)];

function rng(seed) {
    let s = seed;
    return () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
}

// A song: chords [triad index, seconds], played from `at` seconds of a
// signal `total` seconds long. Returns the samples and the start of each chord.
function render(chords, { total, at = 0, timbre = [1, 0.5, 0.25], voice = false, noise = 0, seed = 7 } = {}) {
    const out = new Float32Array(Math.round(total * SR));
    const r = rng(seed);
    for (let i = 0; i < out.length; i++) out[i] = (r() * 2 - 1) * noise;
    const starts = [];
    let t = at;
    for (const [c, len] of chords) {
        starts.push(t);
        const a = Math.round(t * SR);
        const b = Math.min(out.length, Math.round((t + len) * SR));
        const notes = TRIADS[c];
        for (let i = a; i < b; i++) {
            const s = (i - a) / SR;
            const env = Math.min(1, s / 0.02) * Math.min(1, (b - i) / SR / 0.02) * (0.7 + 0.3 * Math.exp(-s * 2));
            let v = 0;
            for (const n of notes) for (let h = 0; h < timbre.length; h++) v += timbre[h] * sin(freq(n) * (h + 1) * s);
            if (voice) v += 0.8 * sin(freq(notes[(c + Math.floor(s * 2)) % 3] + 12) * s);
            out[i] += 0.08 * env * v;
        }
        t += len;
    }
    return { samples: out, starts };
}

// 24 chords of 1.6–3 s, the same random sequence for a seed.
function progression(seed, count = 24) {
    const r = rng(seed);
    const out = [];
    let last = -1;
    for (let k = 0; k < count; k++) {
        let c;
        do c = Math.floor(r() * TRIADS.length); while (c === last);
        last = c;
        out.push([c, 1.6 + Math.round(r() * 14) / 10]);
    }
    return out;
}

const marksAt = (starts, picks) => picks.map((k) => Math.round(starts[k] * 100) / 100);
const near = (got, want, tol) => got.forEach((v, k) => assert.ok(Math.abs(v - want[k]) <= tol, `mark ${k}: ${v} vs ${want[k]} (±${tol})`));

const song = progression(11);
const PICKS = [1, 3, 6, 9, 12, 15, 18, 21];
const length = (chords) => chords.reduce((s, [, l]) => s + l, 0);

test("a longer intro on the playback: every mark moves by it", () => {
    const ref = render(song, { total: length(song) + 2, at: 1, voice: true });
    const play = render(song, { total: length(song) + 9.3, at: 7.37, timbre: [0.6, 0.8, 0.4, 0.2], noise: 0.002 });
    const res = alignAudio(ref.samples, play.samples, marksAt(ref.starts, PICKS));
    assert.equal(res.match, true);
    near(res.starts, marksAt(play.starts, PICKS), 0.15);
    assert.equal(res.low.filter(Boolean).length, 0);
});

test("a shorter intro on the playback (it starts with the song)", () => {
    const ref = render(song, { total: length(song) + 8, at: 6.2, voice: true });
    const play = render(song, { total: length(song) + 1, at: 0.05, timbre: [0.7, 0.7, 0.3] });
    const res = alignAudio(ref.samples, play.samples, marksAt(ref.starts, PICKS));
    assert.equal(res.match, true);
    near(res.starts, marksAt(play.starts, PICKS), 0.15);
});

test("a part cut from the playback: the marks around it land, the ones inside it are checked", () => {
    const ref = render(song, { total: length(song) + 2, at: 1, voice: true });
    // Chords 10, 11 and 12 are not in the playback.
    const cut = song.filter((_, k) => k < 10 || k > 12);
    const play = render(cut, { total: length(cut) + 4, at: 2.5, timbre: [0.6, 0.8, 0.4] });
    const playStart = (k) => play.starts[k < 10 ? k : k - 3];
    const keep = [1, 3, 6, 9, 15, 18, 21];
    const res = alignAudio(ref.samples, play.samples, marksAt(ref.starts, keep));
    assert.equal(res.match, true);
    near(res.starts, keep.map((k) => Math.round(playStart(k) * 100) / 100), 0.15);
    // A mark inside the cut part: "confira".
    const inside = alignAudio(ref.samples, play.samples, marksAt(ref.starts, [3, 11, 18]));
    assert.deepEqual(inside.low, [false, true, false]);
});

test("a playback at 0.9× the tempo: the marks follow the slower pace", () => {
    const ref = render(song, { total: length(song) + 2, at: 1, voice: true });
    const slow = song.map(([c, l]) => [c, l / 0.9]);
    const play = render(slow, { total: length(slow) + 3, at: 1.5, timbre: [0.6, 0.8, 0.4] });
    const res = alignAudio(ref.samples, play.samples, marksAt(ref.starts, PICKS));
    assert.equal(res.match, true);
    near(res.starts, marksAt(play.starts, PICKS), 0.15);
});

test("an unrelated recording: they do not match, every mark is low", () => {
    const ref = render(song, { total: length(song) + 2, at: 1, voice: true });
    const other = progression(97);
    const play = render(other, { total: length(other) + 2, at: 1, timbre: [0.6, 0.8, 0.4] });
    const res = alignAudio(ref.samples, play.samples, marksAt(ref.starts, PICKS));
    assert.equal(res.match, false);
    assert.ok(res.low.every(Boolean));
    // Nothing shared: the marks stay where they were, never past the file.
    assert.deepEqual(res.starts, marksAt(ref.starts, PICKS));
});

test("held: the marks stay only when almost nothing is shared; a part shared moves them (DEZ-123)", () => {
    const ref = render(song, { total: length(song) + 2, at: 1, voice: true });
    const marks = marksAt(ref.starts, PICKS);
    const kept = (res) => res.starts.every((v, k) => v === marks[k]);
    const other = progression(97);
    const none = alignAudio(ref.samples, render(other, { total: length(other) + 2, at: 1 }).samples, marks);
    assert.equal(none.match, false);
    assert.equal(none.held, true);
    assert.equal(kept(none), true);
    // The first third is the song, the rest another one: no match either,
    // and here the marks were moved, so the page cannot say they were not.
    const mixed = [...song.slice(0, 8), ...other.slice(0, 16)];
    const part = alignAudio(ref.samples, render(mixed, { total: length(mixed) + 9, at: 7 }).samples, marks);
    assert.equal(part.match, false);
    assert.equal(part.held, false);
    assert.equal(kept(part), false);
});

test("slides with no mark stay without one; the order is kept", () => {
    const ref = render(song, { total: length(song) + 2, at: 1 });
    const play = render(song, { total: length(song) + 5, at: 4 });
    const starts = [null, ...marksAt(ref.starts, [2, 5]), null, ...marksAt(ref.starts, [8])];
    const res = alignAudio(ref.samples, play.samples, starts);
    assert.equal(res.starts[0], null);
    assert.equal(res.starts[3], null);
    assert.equal(res.conf[0], null);
    near([res.starts[1], res.starts[2], res.starts[4]], marksAt(play.starts, [2, 5, 8]), 0.15);
});

test("chroma: a C major triad lights C, E and G", () => {
    const { samples } = render([[0, 2]], { total: 2 });
    const c = features(chroma(samples), { smooth: 1 });
    const f = 10 * 12;
    const top = [...c.data.slice(f, f + 12)].map((v, k) => [v, k]).sort((a, b) => b[0] - a[0]).slice(0, 3).map(([, k]) => k).sort((a, b) => a - b);
    assert.deepEqual(top, [0, 4, 7]);
});

test("silence is all zero: it resembles nothing", () => {
    const c = features(chroma(new Float32Array(SR)));
    assert.ok(c.data.every((v) => v === 0));
});

test("segmentsOf: a straight run of the reference is a part only it has", () => {
    const pts = [];
    for (let k = 0; k < 5; k++) pts.push(k, k);
    for (let k = 5; k < 15; k++) pts.push(k, 4); // the reference goes on, the playback holds
    for (let k = 1; k < 5; k++) pts.push(14 + k, 4 + k);
    const { segs, gaps } = segmentsOf(new Int32Array(pts));
    assert.equal(segs.length, 2);
    assert.deepEqual(gaps.map((g) => g.kind), ["ref"]);
});

test("mixDown averages the channels", () => {
    const out = mixDown([new Float32Array([1, 0]), new Float32Array([0, 1])]);
    assert.deepEqual([...out], [0.5, 0.5]);
});
