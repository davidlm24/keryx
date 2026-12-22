import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stageFromTool } from "./stage.js";
import { BUILTIN_MINUTES, cleanMinutes, timerChoices, canKeepTimer, minutesLabel, ADJUST_STEPS } from "./timerPresets.js";

test("the five that always come, in order", () => {
    assert.deepEqual(BUILTIN_MINUTES, [5, 10, 15, 30, 60]);
    assert.deepEqual(timerChoices([]).map((c) => c.minutes), [5, 10, 15, 30, 60]);
    assert.ok(timerChoices([]).every((c) => c.id === null));
});

test("a Setlist timer with seconds counts what its row says (DEZ-432)", () => {
    const of = (duration) => { const s = stageFromTool("timer", { seconds: duration }); return [s.args.durationMs, s.title, s.id]; };
    assert.deepEqual(of(30), [30000, "Timer 0:30", "tool:timer::0.5"]);
    assert.deepEqual(of(90), [90000, "Timer 1:30", "tool:timer::1.5"]);
    assert.equal(of(320)[0], 320000);
    assert.equal(of(320)[1], "Timer 5:20");
    assert.deepEqual(of(300), [300000, "Timer 5 min", "tool:timer::5"]);
    // Asked in minutes, as the ready timers, the Escola and the phone do.
    assert.equal(stageFromTool("timer", { minutes: 10 }).args.durationMs, 600000);
    assert.equal(stageFromTool("timer").title, "Timer 5 min");
    assert.equal(stageFromTool("clock").args.durationMs, undefined);
    // The item's own seconds go to it (the hook is not mounted here).
    const hook = readFileSync(new URL("../../components/console/useBuildStage.js", import.meta.url), "utf8");
    assert.match(hook, /stageFromTool\("timer", \{ seconds: item\.duration \|\| 300 \}\)/);
});

test("minutes must be a whole number from 1 to 180", () => {
    assert.equal(cleanMinutes("7"), 7);
    assert.equal(cleanMinutes(7.4), 7);
    assert.equal(cleanMinutes(180), 180);
    for (const bad of [0, -3, 181, "", null, undefined, "abc", NaN]) assert.equal(cleanMinutes(bad), null);
});

test("kept times join the list, sorted, once each, with their row to delete", () => {
    const rows = [{ id: "a", minutes: 45 }, { id: "b", minutes: 7 }, { id: "c", minutes: 10 }, { id: "d", minutes: 7 }, { id: "e", minutes: 999 }, { minutes: 20 }, null];
    const choices = timerChoices(rows);
    assert.deepEqual(choices.map((c) => c.minutes), [5, 7, 10, 15, 30, 45, 60]);
    assert.equal(choices.find((c) => c.minutes === 7).id, "b"); // the first row of a repeated time
    assert.equal(choices.find((c) => c.minutes === 10).id, null); // the built-in one wins over a kept copy
    assert.equal(choices.find((c) => c.minutes === 45).id, "a");
});

test("a time can be kept when valid and not already on offer; the reason says why not", () => {
    const rows = [{ id: "a", minutes: 45 }];
    assert.deepEqual(canKeepTimer(7, rows), { ok: true, why: "" });
    assert.match(canKeepTimer(10, rows).why, /10 min já está/); // a built-in one
    assert.match(canKeepTimer(45, rows).why, /45 min já está/); // a kept one
    assert.match(canKeepTimer(0, rows).why, /de 1 a 180/);
    assert.match(canKeepTimer("", rows).why, /de 1 a 180/);
});

test("times as they read on a button", () => {
    assert.equal(minutesLabel(5), "5 min");
    assert.equal(minutesLabel(60), "1 h");
    assert.equal(minutesLabel(90), "1 h 30 min");
    assert.equal(minutesLabel(120), "2 h");
});

test("the steps for a timer on air", () => {
    assert.deepEqual(ADJUST_STEPS.map(([ms]) => ms), [-60000, 60000, 300000]);
});
