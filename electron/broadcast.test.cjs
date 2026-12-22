const test = require("node:test");
const assert = require("node:assert/strict");
const { sendToAll } = require("./broadcast.cjs");

const win = (send, destroyed = false) => {
    const got = [];
    return { got, isDestroyed: () => destroyed, webContents: { send: send || ((channel, payload) => got.push([channel, payload])) } };
};

test("a window that cannot be told never keeps the others from hearing (DEZ-447)", () => {
    const logs = [];
    const console1 = win();
    const dying = win(() => { throw new Error("Render frame was disposed before WebFrameMain could be accessed"); });
    const gone = win(() => { throw new Error("never asked"); }, true);
    const projector = win();
    for (let i = 0; i < 3; i += 1) sendToAll([console1, dying, gone, projector], "keryx:live-change", { rev: i }, { log: (m) => logs.push(m) });
    assert.equal(projector.got.length, 3);
    assert.deepEqual(projector.got[2], ["keryx:live-change", { rev: 2 }]);
    assert.equal(logs.length, 1, "said once a minute, not on every change");
    assert.match(logs[0], /keryx:live-change.*disposed/);
});

test("the sender does not hear itself when it is left out", () => {
    const a = win();
    const b = win();
    sendToAll([a, b], "keryx:audio-level", 0.4, { except: a.webContents });
    assert.deepEqual([a.got.length, b.got.length], [0, 1]);
});
