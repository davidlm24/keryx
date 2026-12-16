// Fundos gerados: the size of a moving canvas and when its GPU is too slow
// for it. Loaded with the shaders (GeneratorBackground imports both on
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

// Frame pacing: PACE_SAMPLE gaps between drawn frames (ms) whose median is
// SLOW_MS or more (under ~22 a second, on any refresh rate from 24 to
// 144 Hz) say the GPU cannot keep 30 a second at this size.
export const PACE_SAMPLE = 45;
const SLOW_MS = 45;
export const tooSlow = (gaps) => {
    if (gaps.length < PACE_SAMPLE) return false;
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
// Frame gaps of one canvas; a gap of a quarter second or more is not the
// GPU (a hidden or throttled window, a hitch) and starts the sample over.
// onSlower(): the size just stepped down.
export const pacer = (onSlower) => {
    let gaps = [];
    return {
        reset() { gaps = []; },
        add(gap) {
            if (gap >= 250) { gaps = []; return; }
            gaps.push(gap);
            if (gaps.length < PACE_SAMPLE) return;
            const slow = tooSlow(gaps);
            gaps = [];
            if (slow && step < QUALITY.length - 1) { step += 1; onSlower(); }
        },
    };
};
