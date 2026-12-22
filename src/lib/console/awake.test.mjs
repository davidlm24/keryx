import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { awakeLook, LATE_MS, REST_MS } from "./awake.js";

const looks = (times) => {
    let now = 0;
    const awake = awakeLook(() => now);
    return times.map((t) => { now = t; return awake(); });
};

test("a look that comes hours late waits a moment: main says first where things stand (DEZ-316)", () => {
    const H = 2 * 3600_000;
    assert.deepEqual(looks([0, 150, 300]), [true, true, true]);
    assert.deepEqual(looks([0, 150, H, H + 150, H + REST_MS - 1, H + REST_MS, H + REST_MS + 150]), [true, true, false, false, false, true, true]);
    assert.deepEqual(looks([0, LATE_MS, 2 * LATE_MS]), [true, true, true], "a console busy for a moment looks on");
});

test("it never rests for good: timers slowed to one a minute, a clock put back", () => {
    const M = 60_000;
    assert.deepEqual(looks([0, M, 2 * M, 3 * M, 4 * M]), [true, false, true, false, true]);
    assert.deepEqual(looks([10 * M, 9 * M, 9 * M + 150]), [true, true, true], "put back");
    assert.deepEqual(looks([10 * M, 11 * M, M, M + 150]), [true, false, true, true], "put back while resting");
});

// What ends or moves things on the air by itself looks through it.
test("every watcher of the air by the clock waits after a sleep", () => {
    const src = (f) => readFileSync(new URL(`../../components/console/${f}`, import.meta.url), "utf8");
    for (const [file, times] of [["useConsole.js", 2], ["useMediaEnds.js", 1], ["useRealAir.js", 1], ["useSetlistAutoplay.js", 1]]) {
        assert.equal(src(file).split("= awakeLook()").length - 1, times, file);
        assert.equal(src(file).split("!awake()").length - 1, times, file);
    }
});
