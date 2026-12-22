// Fundos gerados: the size of a moving canvas and when its GPU is too slow
// for it. Loaded with the WebGL (GeneratorBackground imports both on
// demand, and draws nothing before they arrive), so an output's first load
// carries none of it (scripts/bundle-budget.cjs).

// The size of a generator's canvas for a box (CSS pixels): the screen's
// own pixels (dpr), at most maxW wide, the box's proportions. `scale` (a
// step down for a slow GPU) never takes it below floorW CSS pixels (the
// 960 of before), nor the box itself.
export const canvasSize = (box, maxW, { dpr = 1, scale = 1, floorW = 0 } = {}) => {
    const full = Math.min(maxW, box.width * Math.max(1, dpr || 1));
    const w = Math.max(2, Math.round(Math.max(full * scale, Math.min(full, floorW, box.width))));
    return { w, h: Math.max(2, Math.round(w * box.height / box.width)) };
};

// Frame pacing: a sample of gaps between drawn frames (ms) whose median is
// SLOW_MS or more (under ~22 a second, on any refresh rate from 24 to
// 144 Hz) says the GPU cannot keep 30 a second at this size. A sample is
// PACE_SAMPLE gaps, or PACE_MS of them on a GPU so slow that 45 would take
// ten seconds (PACE_FEW at least).
export const PACE_SAMPLE = 45;
const SLOW_MS = 45, PACE_MS = 3000, PACE_FEW = 8;
const sampled = (gaps) => gaps.length >= PACE_SAMPLE || (gaps.length >= PACE_FEW && gaps.reduce((a, b) => a + b, 0) >= PACE_MS);
export const tooSlow = (gaps) => {
    if (!sampled(gaps)) return false;
    const sorted = [...gaps].sort((a, b) => a - b);
    return sorted[sorted.length >> 1] >= SLOW_MS;
};

// A moving canvas's size steps down for a slow GPU: QUALITY of the width,
// one step per too-slow sample, for every moving background of this window
// from then on (each window loads this module once).
const QUALITY = [1, 0.75, 0.5];
let step = 0;
export const movingSize = (box, dpr) => canvasSize(box, 1920, { dpr, scale: QUALITY[step], floorW: 960 });
export const stillSize = (box, dpr) => canvasSize(box, 960, { dpr });
// Frame gaps of one canvas. AWAY_MS or more is not the GPU (a throttled
// window draws once a second, a PC waking up) and is left out; anything
// shorter counts, for the slowest cards take a quarter of a second a frame
// and more, and the median already forgives a hitch (DEZ-206).
// onSlower(): the size just stepped down.
const AWAY_MS = 900;
export const pacer = (onSlower) => {
    let gaps = [];
    return {
        reset() { gaps = []; },
        add(gap) {
            if (gap >= AWAY_MS) return;
            gaps.push(gap);
            if (!sampled(gaps)) return;
            const slow = tooSlow(gaps);
            gaps = [];
            if (slow && step < QUALITY.length - 1) { step += 1; onSlower(); }
        },
    };
};

// The time every moving canvas of this window draws (u_time, seconds). With a
// clock of its own each one started at 0, so the Fundo jumped back to its
// first frame as soon as something covered it: the copy fading out over the
// new screen is another canvas (DEZ-205). It starts over only once none has
// been on the screen for gapMs, so the number never grows for a whole day.
// (`time`, never `at`: the build takes `.at(` for the array's, which an older
// TV does not have: scripts/bundle-budget.cjs.)
export const makeClock = (gapMs = 1000) => {
    let t0 = 0, users = 0, left = -Infinity;
    return {
        take(now) { if (!users && now - left > gapMs) t0 = now; users += 1; },
        release(now) { users -= 1; left = now; },
        time: (now) => Math.max(0, now - t0) / 1000,
    };
};
export const clock = makeClock();
