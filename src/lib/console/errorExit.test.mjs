import { test } from "node:test";
import assert from "node:assert/strict";
import { errorKey, leaveAir, blackArgs, HAND, STAYS_MS } from "./errorExit.js";

const key = (k, more = {}) => ({ key: k, target: null, ...more });

test("Esc and B on the console's error page are the church's own keys", () => {
    assert.equal(errorKey(key("Escape"), {}), "end");
    assert.equal(errorKey(key("Escape"), { esc_key: "end" }), "end");
    // It cannot ask there, as an output window cannot: the button is the way.
    assert.equal(errorKey(key("Escape"), { esc_key: "ask" }), null);
    assert.equal(errorKey(key("Escape"), { esc_key: "off" }), null);
    assert.equal(errorKey(key("b"), { letter_keys: "on" }), "black");
    assert.equal(errorKey(key("b"), { letter_keys: "off" }), null);
    assert.equal(errorKey(key("b"), { letter_keys: "shift" }), null);
    assert.equal(errorKey(key("B", { shiftKey: true }), { letter_keys: "shift" }), "black");
    // A held key acts once; the console's other keys do nothing there.
    assert.equal(errorKey(key("b", { repeat: true }), { letter_keys: "on" }), null);
    for (const k of ["Enter", "ArrowRight", "l", "c", " "]) assert.equal(errorKey(key(k), { letter_keys: "on" }), null, k);
});

test("Encerrar a projeção takes the item off first, and only then opens the console again", async () => {
    const did = [];
    let done;
    const call = (op, args) => { did.push([op, args]); return new Promise((ok) => { done = ok; }); };
    const leaving = leaveAir({ call, reload: () => did.push(["reload"]) }, { clear_transition: "fade", clear_transition_ms: 600 });
    await new Promise((r) => setImmediate(r));
    assert.deepEqual(did, [["clear", { fade: 600 }]], "with the church's fade, and no reload before the screens answered");
    done({});
    await leaving;
    assert.deepEqual(did[1], ["reload"]);
});

test("a clear that main refuses still opens the console again", async (t) => {
    t.mock.method(console, "error", () => {});
    const did = [];
    await leaveAir({ call: async () => { throw new Error("fechado"); }, reload: () => did.push("reload") }, {});
    assert.deepEqual(did, ["reload"]);
});

test("Tela preta covers, and pressed again uncovers", () => {
    assert.equal(blackArgs({ screen: "show" }, {}).mode, "black");
    assert.equal(blackArgs({ screen: "logo" }, {}).mode, "black");
    assert.equal(blackArgs({ screen: "black" }, {}).mode, "show");
    assert.equal(blackArgs(null, {}).mode, "black");
});

// Each import is one page of the same window: its sessionStorage goes on.
let loads = 0;
async function open(box) {
    globalThis.sessionStorage = { getItem: (k) => box.get(k) ?? null, setItem: (k, v) => box.set(k, String(v)), removeItem: (k) => box.delete(k) };
    const m = await import(`./errorExit.js?page=${++loads}`);
    m.noteOpened();
    m.noteOpened(); // React may ask twice
    return m;
}
const holding = () => new Map([["keryx.console.prev", "{}"], ["keryx.console.last", "{}"], ["keryx.console.training", "{}"]]);

test("the Prévia is kept over one fall and let go at the second in a row", async (t) => {
    t.after(() => { delete globalThis.sessionStorage; });
    const box = holding();
    await open(box);
    assert.equal(box.size, 4);
    await open(box); // fell once
    for (const k of HAND) assert.ok(box.has(k), k);
    await open(box); // and again, soon after opening
    for (const k of HAND) assert.ok(!box.has(k), k);
    assert.ok(box.has("keryx.console.training"), "the lost training is still said");
});

test("a console that stayed up starts the count over", async (t) => {
    t.after(() => { delete globalThis.sessionStorage; });
    const box = holding();
    await open(box);
    const second = await open(box);
    second.noteStayed(); // STAYS_MS later (useConsole)
    await open(box);
    for (const k of HAND) assert.ok(box.has(k), k);
    assert.equal(STAYS_MS, 60_000);
});
