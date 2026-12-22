const test = require("node:test");
const assert = require("node:assert/strict");
const { retrying, isBusy, pause } = require("./retry.cjs");

const refused = (code) => Object.assign(new Error(`${code}: refused`), { code });

test("a file held for a moment is tried again after each wait; any other error, and the last one, is thrown", () => {
    const waited = [];
    const wait = (ms) => waited.push(ms);
    let calls = 0;
    const heldFor = (n, code = "EPERM") => () => { calls += 1; if (calls <= n) throw refused(code); return "ok"; };
    assert.equal(retrying(heldFor(2), [10, 40, 100], { wait }), "ok");
    assert.deepEqual(waited, [10, 40]);
    calls = 0;
    assert.throws(() => retrying(heldFor(9), [1, 2], { wait }), /EPERM/);
    assert.equal(calls, 3);
    calls = 0;
    assert.throws(() => retrying(heldFor(9, "ENOSPC"), [1, 2], { wait }), /ENOSPC/);
    assert.equal(calls, 1, "a full disk is not a held file");
    assert.equal(isBusy(null), false);
});

test("a process that may not sleep still waits, and never puts its own error over the file's", (t) => {
    t.mock.method(Atomics, "wait", () => { throw new TypeError("Atomics.wait cannot be called in this context"); });
    const from = Date.now();
    pause(15);
    assert.ok(Date.now() - from >= 14);
    assert.throws(() => retrying(() => { throw refused("EBUSY"); }, [1]), /EBUSY/);
});
