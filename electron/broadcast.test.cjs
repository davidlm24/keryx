const test = require("node:test");
const assert = require("node:assert/strict");
const { sendToAll } = require("./broadcast.cjs");
const { snapshotFor } = require("./live.cjs");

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

test("the live state goes whole to the console and without its history to the outputs, one dying window or not (PERF-004)", () => {
    const at = (path, url = () => `http://127.0.0.1:7700${path}`) => { const w = win(); w.webContents.getURL = url; return w; };
    const console1 = at("/Console");
    const janela = at("/Janela?page=panel&module=roteiro");
    const dying = at("", () => { throw new Error("Object has been destroyed"); });
    const projector = at("/Projection");
    const sound = at("/Som");
    const logs = [];
    const live = { rev: 4, content: { title: "Hino" }, history: [{ title: "Salmo 23" }] };
    sendToAll([console1, janela, dying, projector, sound], "keryx:live-change:per-window", (w) => snapshotFor(w.webContents.getURL(), live), { log: (m) => logs.push(m) });
    for (const w of [console1, janela]) assert.deepEqual(w.got[0][1], live);
    for (const w of [projector, sound]) assert.deepEqual(w.got[0][1], { rev: 4, content: { title: "Hino" } });
    assert.equal(dying.got.length, 0);
    assert.equal(logs.length, 1);
});
