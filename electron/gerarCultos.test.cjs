// node --test electron/gerarCultos.test.cjs   (npm test)
// The GERAR's cultos the chat may go to (owner 2026-12-22), the GERAR faked.
const test = require("node:test");
const assert = require("node:assert/strict");
const { createGerarCultos, READ_MS, ZONE, turn } = require("./gerarCultos.cjs");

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
    const read = [];
    const timers = { setInterval: (fn, ms) => { ticks.push({ fn, ms }); return ticks.length; }, clearInterval: () => { ticks.pop(); } };
    return { cultos: createGerarCultos({ link, settings, onRead: (what) => read.push(what), log: (m) => said.push(m), now: () => NOW, timers }), data, asked, said, read, state, ticks };
}

test("two days back to two ahead, never a cancelled one, a draft too (as the GERAR's Mesa); with the church's time zone", async () => {
    const t = setup({ events: () => [culto("a", { notes: "x" }), culto("d", { status: "draft" }), culto("p", { status: "planning" }), culto("c", { status: "cancelled" })] });
    await t.cultos.read();
    assert.match(t.asked[0], /^GET events\?select=id,title,date,start_time,end_time,status,location,series_id,created_at&status=neq\.cancelled&date=gte\.2026-12-18T09%3A00%3A00\.000Z&date=lte\.2026-12-22T09%3A00%3A00\.000Z&/);
    assert.deepEqual(t.data.gerar.cultos, { list: [culto("a"), culto("d", { status: "draft" }), culto("p", { status: "planning" })], tz: "America/Sao_Paulo" });
    assert.equal(t.asked[1], `GET ${ZONE}`);
    assert.equal(t.state.changed, 1);
});

test("what it read goes to the agenda as it came, with the zone only when it was read now", async () => {
    const near = culto("a", { location: "Templo", series_id: null, created_at: "2026-10-01T12:00:00Z" });
    const turns = [];
    const t = setup({ events: () => { turns.push(turn()); return [near]; } });
    turns.push(turn());
    await t.cultos.read();
    const { asked, ...read } = t.read[0];
    assert.deepEqual([read, t.read.length], [{ rows: [near], tz: "America/Sao_Paulo" }, 1]);
    assert.ok(turns[0] < asked && asked < turns[1], "asked before the events' answer, not after the zone's");
    assert.deepEqual(t.data.gerar.cultos.list, [culto("a")], "the Chat keeps what it kept");
    for (const zone of [() => [], () => refusal({ status: 500 })]) {
        const u = setup({ zone });
        await u.cultos.read();
        assert.equal(u.read[0].tz, "");
    }
    const failed = setup({ events: () => refusal({ code: "offline" }) });
    await failed.cultos.read();
    assert.deepEqual(failed.read, []);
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
