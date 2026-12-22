const test = require("node:test");
const assert = require("node:assert/strict");
const { createNetworkAwake, GRACE_MS } = require("./networkAwake.cjs");

function fakeBlocker() {
    const on = new Map();
    let next = 1;
    return {
        starts: 0,
        start(type) { this.starts += 1; on.set(next, type); return next++; },
        stop(id) { on.delete(id); },
        active: () => [...on.values()],
    };
}

test("one screen or phone on the network keeps the PC awake; it is let go 5 minutes after the last one leaves", (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const blocker = fakeBlocker();
    const awake = createNetworkAwake({ blocker });
    awake.clients(0);
    assert.deepEqual(blocker.active(), [], "nobody connected");
    awake.clients(1);
    awake.clients(2);
    assert.deepEqual(blocker.active(), ["prevent-app-suspension"], "one blocker, and never the display's");
    awake.clients(1);
    awake.clients(0);
    t.mock.timers.tick(GRACE_MS - 1);
    assert.equal(blocker.active().length, 1, "a page reloading is not leaving");
    awake.clients(1);
    t.mock.timers.tick(GRACE_MS * 2);
    assert.equal(blocker.active().length, 1);
    assert.equal(blocker.starts, 1, "the same one all along");
    awake.clients(0);
    t.mock.timers.tick(GRACE_MS);
    assert.deepEqual(blocker.active(), []);
    awake.clients(1);
    awake.stop();
    assert.deepEqual(blocker.active(), [], "on the way out");
});

test("a blocker Windows refuses never costs a screen its connection", () => {
    const logs = [];
    const awake = createNetworkAwake({ blocker: { start: () => { throw new Error("refused"); }, stop: () => {} }, log: (m) => logs.push(m) });
    assert.doesNotThrow(() => { awake.clients(1); awake.clients(0); awake.stop(); });
    assert.match(logs[0], /refused/);
});
