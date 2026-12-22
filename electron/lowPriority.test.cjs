const test = require("node:test");
const assert = require("node:assert/strict");
const os = require("node:os");
const { spawn } = require("node:child_process");
const { lowPriority, halfCores } = require("./lowPriority.cjs");

test("lowPriority: one class down, and a refusal never stops the job", () => {
    const asked = [];
    const proc = { pid: 42 };
    assert.equal(lowPriority(proc, { setPriority: (...a) => asked.push(a) }), proc);
    assert.deepEqual(asked, [[42, os.constants.priority.PRIORITY_BELOW_NORMAL]]);
    assert.equal(lowPriority(proc, { setPriority: () => { throw new Error("ESRCH"); } }), proc);
    const none = { pid: undefined };
    assert.equal(lowPriority(none, { setPriority: () => assert.fail("no process to change") }), none);
});

test("lowPriority on a real process", (t) => {
    const child = spawn(process.execPath, ["-e", "setTimeout(() => {}, 5000)"], { windowsHide: true });
    t.after(() => child.kill());
    lowPriority(child);
    assert.equal(os.getPriority(child.pid), os.constants.priority.PRIORITY_BELOW_NORMAL);
});

test("halfCores: half of them, one at least", () => {
    assert.deepEqual([1, 2, 5, 8].map(halfCores), [1, 1, 2, 4]);
    assert.ok(halfCores() >= 1);
});
