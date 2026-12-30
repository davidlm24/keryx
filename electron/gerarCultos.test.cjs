// node --test electron/gerarCultos.test.cjs   (npm test)
// The GERAR's cultos the chat may go to (owner 2026-12-22), the GERAR faked.
const test = require("node:test");
const assert = require("node:assert/strict");
const { createGerarCultos, READ_MS } = require("./gerarCultos.cjs");

const NOW = Date.parse("2026-12-20T09:00:00Z");
const culto = (id, extra = {}) => ({ id, title: `Culto ${id}`, date: "2026-12-20T09:00:00Z", start_time: "10:00:00", end_time: null, status: "confirmed", ...extra });
const refusal = (extra) => Object.assign(new Error("não"), extra);

function setup({ events = () => [culto("a"), culto("b")], zone = () => [{ church_timezone: "America/Sao_Paulo" }], on = true, gerar = { device: { id: "dev-1" } } } = {}) {
    const data = { gerar };
    const settings = { get: (k, d) => data[k] ?? d, keep: (k, v) => { data[k] = v; } };
    const asked = [];
    const said = [];
    const state = { on, changed: 0 };
    const link = {
        status: () => ({ configured: true, state: state.on ? "on" : "offline", device: data.gerar.device || null }),
        rest: async (method, path) => {
            asked.push(`${method} ${path}`);
            const out = await (path.startsWith("events") ? events() : zone());
            if (out instanceof Error) throw out;
            return out;
        },
        skew: () => 0,
        changed: () => { state.changed += 1; },
    };
    const ticks = [];
    const timers = { setInterval: (fn, ms) => { ticks.push({ fn, ms }); return ticks.length; }, clearInterval: () => { ticks.pop(); } };
    return { cultos: createGerarCultos({ link, settings, log: (m) => said.push(m), now: () => NOW, timers }), data, asked, said, state, ticks };
}

test("two days back to two ahead, never a cancelled one, a draft too (as the GERAR's Mesa); with the church's time zone", async () => {
    const t = setup({ events: () => [culto("a", { notes: "x" }), culto("d", { status: "draft" }), culto("p", { status: "planning" }), culto("c", { status: "cancelled" })] });
    await t.cultos.read();
    assert.match(t.asked[0], /^GET events\?select=id,title,date,start_time,end_time,status&status=neq\.cancelled&date=gte\.2026-12-18T09%3A00%3A00\.000Z&date=lte\.2026-12-22T09%3A00%3A00\.000Z&/);
    assert.deepEqual(t.data.gerar.cultos, { list: [culto("a"), culto("d", { status: "draft" }), culto("p", { status: "planning" })], tz: "America/Sao_Paulo" });
    assert.equal(t.state.changed, 1);
});

test("read when it comes on and every five minutes, not on every status", async () => {
    const t = setup();
    t.cultos.follow();
    t.cultos.follow();
    await t.cultos.read();
    assert.equal(t.asked.filter((x) => x.includes("events")).length, 1);
    assert.deepEqual(t.ticks.map((x) => x.ms), [READ_MS]);
    t.state.on = false;
    t.cultos.follow();
    assert.equal(t.ticks.length, 0);
    await t.cultos.read();
    assert.equal(t.asked.filter((x) => x.includes("events")).length, 1, "not connected: not asked");
});

test("a time zone that cannot be read keeps the last one, else the GERAR's own", async () => {
    const t = setup({ zone: () => refusal({ status: 403, pg: "42501" }) });
    await t.cultos.read();
    assert.equal(t.data.gerar.cultos.tz, "Europe/Luxembourg");
    t.data.gerar.cultos.tz = "America/Bahia";
    await t.cultos.read();
    assert.equal(t.data.gerar.cultos.tz, "America/Bahia");
});

test("a read that fails keeps what there was, and never says this computer was disconnected", async () => {
    const t = setup({ events: () => refusal({ status: 403, pg: "42501" }), gerar: { device: { id: "dev-1" }, cultos: { list: [culto("a")], tz: "UTC" } } });
    await t.cultos.read();
    assert.equal(t.data.gerar.cultos.list.length, 1);
    assert.equal(t.said.length, 1);
});

test("Desconectar while it reads: nothing is kept of the one before", async () => {
    let open;
    const t = setup({ events: () => new Promise((r) => { open = () => r([culto("a")]); }) });
    const reading = t.cultos.read();
    await new Promise((r) => setImmediate(r));
    t.data.gerar = {};
    open();
    await reading;
    assert.deepEqual(t.data.gerar, {});
});

test("Trocar keeps one of the list, not published yet too; null gives the choice back", async () => {
    const t = setup({ events: () => [culto("a"), culto("b", { status: "draft" }), culto("c", { status: "cancelled" })] });
    await t.cultos.read();
    t.cultos.choose("b");
    assert.equal(t.data.gerar.culto, "b");
    t.cultos.choose("unknown");
    t.cultos.choose("c");
    assert.equal(t.data.gerar.culto, "b");
    await t.cultos.read();
    assert.equal(t.data.gerar.culto, "b", "a read keeps it");
    t.cultos.choose(null);
    assert.equal("culto" in t.data.gerar, false);
});
