// node --test electron/gerarAgenda.test.cjs   (npm test)
// The GERAR's cultos to choose from, and the ones used here kept as the GERAR
// has them: the GERAR faked (its events table, its zone, whether this computer
// is still in), the store the real one.
const test = require("node:test");
const assert = require("node:assert/strict");
const { createGerarAgenda, READ_MS, RETRY_MS, TICK_MS } = require("./gerarAgenda.cjs");
const { createGerarCultos } = require("./gerarCultos.cjs");
const { createStore } = require("./db/store.cjs");
const schema = require("./db/schema.json");

const NOW = Date.parse("2026-12-27T12:00:00Z"); // Sunday, 13:00 in Luxembourg
const DAY = 86400000;
const URL = "https://igreja.example";
const BORN = "2026-10-01T12:00:00+00:00";
const refusal = (extra) => Object.assign(new Error("não"), extra);
const iso = (ms) => new Date(ms).toISOString();
// An event of the GERAR, `days` from now at `hour` (UTC), as PostgREST says it.
const event = (id, days = 0, extra = {}) => ({ id, title: `Culto ${id}`, date: iso(NOW + days * DAY + 6 * 3600000).replace(".000Z", "+00:00"), start_time: "19:00", end_time: null, location: "Templo", status: "published", series_id: "s1", created_at: BORN, notes: "segredo", cancelled_reason: "doença", ...extra });

// The GERAR, answering what the address asks (so the address is tested too).
function fakeGerar(events) {
    const g = { events, asked: [], zones: [{ church_timezone: "Europe/Luxembourg" }], linked: true, stills: 0, refuse: null, open: null };
    g.rest = async (method, path) => {
        g.asked.push(path);
        assert.equal(method, "GET");
        if (g.open) await g.open;
        if (g.wait) await g.wait(path);
        const refused = g.refuse && g.refuse(path);
        if (refused) { if (refused instanceof Error) throw refused; return refused.body; }
        if (path.startsWith("app_settings")) return g.linked ? g.zones : [];
        const q = new URLSearchParams(path.split("?")[1]);
        if (!g.linked) return []; // 200 and nothing: a computer disconnected there
        const cols = q.get("select").split(",");
        let rows = [...g.events].sort((a, b) => Date.parse(a.date) - Date.parse(b.date) || (a.id < b.id ? -1 : 1));
        for (const d of q.getAll("date")) { const at = Date.parse(d.slice(4)); rows = rows.filter((e) => (d.startsWith("gte.") ? Date.parse(e.date) >= at : Date.parse(e.date) <= at)); }
        if (q.get("id")) { const ids = q.get("id").replace(/^in\.\(|\)$/g, "").split(","); rows = rows.filter((e) => ids.includes(e.id)); }
        const from = Number(q.get("offset") || 0);
        return rows.slice(from, from + Number(q.get("limit") || 1000)).map((e) => Object.fromEntries(cols.map((c) => [c, e[c]])));
    };
    g.stillLinked = async () => { g.stills += 1; if (g.refuse && g.refuse("keryx_devices")) throw refusal({ code: "offline" }); return g.linked; };
    return g;
}

function computer(g, { store = createStore({ file: ":memory:", schema, log: () => {} }), data = { gerar: { device: { id: "dev-1" } } }, from = URL, on = true } = {}) {
    const c = { store, data, on, clock: NOW, skew: 0, said: [], heard: [], ticks: [], saved: 0, wrote: [] };
    const settings = { get: (k, d) => data[k] ?? d, keep: (k, v) => { c.saved += 1; if (v === null) delete data[k]; else data[k] = JSON.parse(JSON.stringify(v)); } };
    const link = { status: () => ({ configured: true, state: c.on ? "on" : "offline", device: (data.gerar || {}).device || null }), rest: g.rest, skew: () => c.skew };
    // The Chat's own reading, handed over as in main.cjs.
    c.chat = createGerarCultos({ link, settings, onRead: (what) => { c.handed = c.agenda.near(what); }, log: (m) => c.said.push(m), now: () => c.clock });
    c.agenda = createGerarAgenda({
        link, store, settings, from, stillLinked: g.stillLinked, onChange: (v) => c.heard.push(v), log: (m) => c.said.push(m), now: () => c.clock,
        timers: { setInterval: (fn, ms) => { c.ticks.push({ fn, ms }); return c.ticks.length; }, clearInterval: () => { c.ticks.pop(); } },
    });
    store.onChange((e) => { if (e.type === "update") c.wrote.push(e.id); });
    c.use = async (id) => {
        const { cultoFromEvent } = await import("../shared/cultoTime.mjs");
        const v = c.agenda.view();
        return store.call("Service", "fromGerar", [cultoFromEvent(v.list.find((e) => e.id === id) || g.events.find((e) => e.id === id), v.tz, v.from), v.at]);
    };
    c.row = (id) => store.call("Service", "filter", [{ id: `gerar-${id}` }])[0];
    c.said1 = () => c.said.join("\n");
    return c;
}
// What a reading nobody waits for takes, in the fake GERAR.
const settle = async () => { for (let i = 0; i < 30; i += 1) await new Promise((r) => setImmediate(r)); };
const changed = (row) => row.gerar_change && row.gerar_change.what;

test("two days back to eight weeks ahead, every status, only the columns it needs, with the church's zone", async () => {
    const g = fakeGerar([event("ontem", -1), event("velho", -3), event("hoje", 0, { status: "cancelled" }), event("rascunho", 20, { status: "draft" }), event("longe", 55), event("além", 57)]);
    const c = computer(g);
    await c.agenda.read();
    assert.match(g.asked[0], /^events\?select=id,title,date,start_time,end_time,location,status,series_id,created_at&date=gte\.2026-12-25T12%3A00%3A00\.000Z&date=lte\.2027-02-21T12%3A00%3A00\.000Z&order=date\.asc,id\.asc&limit=100&offset=0$/);
    assert.equal(g.asked[1], "app_settings?select=church_timezone&order=updated_at.desc.nullslast&limit=1", "the row the GERAR's own functions read");
    const v = c.agenda.view();
    assert.deepEqual([v.list.map((e) => e.id), v.tz, v.from, v.at], [["ontem", "hoje", "rascunho", "longe"], "Europe/Luxembourg", URL, iso(NOW)]);
    assert.ok(!JSON.stringify(c.data).includes("segredo") && !JSON.stringify(c.data).includes("doença"));
    assert.deepEqual([c.data.gerarAgenda.from, c.data.gerarAgenda.device], [URL, "dev-1"]);
    assert.deepEqual(c.heard, [v]);
    assert.equal(c.store.call("Service", "list", []).length, 0, "a culto is made here only when it is used");
    // Nothing moved: not written again, and the pages hear when it was read.
    c.clock += READ_MS;
    await c.agenda.read();
    assert.deepEqual([c.saved, c.heard.length, c.agenda.view().at], [1, 2, iso(NOW + READ_MS)]);
});

test("a full page is never the end", async () => {
    const g = fakeGerar(Array.from({ length: 200 }, (_, i) => event(`e${String(i).padStart(3, "0")}`, Math.floor(i / 5))));
    const c = computer(g);
    await c.agenda.read();
    assert.equal(c.agenda.view().list.length, 200);
    assert.deepEqual(g.asked.filter((p) => p.startsWith("events")).map((p) => /offset=(\d+)/.exec(p)[1]), ["0", "100", "200"]);
});

test("read on connecting, every fifteen minutes, sooner after a failure, and once as a used culto enters its last half hour", async () => {
    const g = fakeGerar([event("a", 0)]); // 18:00 UTC
    const c = computer(g);
    const reads = () => g.asked.filter((p) => p.startsWith("events") && p.includes("offset=0")).length;
    c.agenda.follow();
    c.agenda.follow();
    await c.agenda.read();
    assert.deepEqual([reads(), c.ticks.map((t) => t.ms)], [1, [TICK_MS]]);
    c.clock += READ_MS - 1;
    await c.agenda.tick();
    assert.equal(reads(), 1);
    c.clock += 1;
    await c.agenda.tick();
    assert.equal(reads(), 2);
    // 17:20, read; 17:31, once more, for its last half hour begins.
    await c.use("a");
    c.clock = Date.parse("2026-12-27T17:20:00Z");
    await c.agenda.tick();
    c.clock += 9 * 60000;
    await c.agenda.tick();
    assert.equal(reads(), 3);
    c.clock += 2 * 60000;
    await c.agenda.tick();
    await c.agenda.tick();
    c.clock += 60000;
    await c.agenda.tick();
    assert.equal(reads(), 4, "once");
    // A reading that failed is tried again before the fifteen minutes.
    g.refuse = () => refusal({ status: 500 });
    c.clock += READ_MS;
    await c.agenda.tick();
    c.clock += RETRY_MS;
    g.refuse = null;
    await c.agenda.tick();
    assert.equal(reads(), 6);
    assert.match(c.said1(), /agenda: 500/);
    // No internet: nothing is asked; back, it is read at once.
    c.on = false;
    c.agenda.follow();
    await c.agenda.tick();
    await c.agenda.read();
    assert.deepEqual([reads(), c.ticks.length], [6, 0]);
    c.on = true;
    c.agenda.follow();
    await c.agenda.read();
    assert.equal(reads(), 7);
    // The PC's clock put back a day does not stop it.
    c.clock -= DAY;
    await c.agenda.tick();
    assert.equal(reads(), 8);
});

test("the list is of one link: gone with Desconectar and with another code, kept while there is no internet", async () => {
    const g = fakeGerar([event("a", 0)]);
    const c = computer(g);
    await c.agenda.read();
    c.on = false;
    c.agenda.follow();
    assert.equal(c.agenda.view().list.length, 1);
    delete c.data.gerar;
    assert.equal(c.agenda.view(), null, "never another link's, even before it is taken away");
    c.agenda.follow();
    assert.deepEqual([c.data.gerarAgenda, c.heard.at(-1)], [undefined, null]);
    // Another code: another computer there.
    c.data.gerar = { device: { id: "dev-1" } };
    c.on = true;
    await c.agenda.read();
    c.data.gerar = { device: { id: "dev-2" } };
    assert.equal(c.agenda.view(), null);
    g.events = [event("b", 1)];
    c.agenda.follow();
    await c.agenda.read();
    assert.deepEqual([c.data.gerarAgenda.device, c.agenda.view().list[0].id], ["dev-2", "b"]);
    // And another GERAR's (a test one) with the same computer's settings.
    assert.equal(computer(g, { data: c.data, from: "https://teste.example" }).agenda.view(), null);
    assert.equal(computer(g, { data: c.data, from: `${URL}/` }).agenda.view().list.length, 1);
});

test("Desconectar, or another code, while it reads: nothing is kept of the link before, and the new one reads at once", async () => {
    const g = fakeGerar([event("a", 0)]);
    const c = computer(g);
    let open;
    g.open = new Promise((r) => { open = r; });
    const left = computer(g);
    const alone = left.agenda.read();
    const before = c.agenda.read();
    await new Promise((r) => setImmediate(r));
    left.data.gerar = {};
    c.data.gerar = { device: { id: "dev-2" } };
    const after = c.agenda.read();
    g.open = null;
    open();
    await Promise.all([alone, before, after]);
    assert.deepEqual([left.saved, left.heard], [0, []]);
    assert.equal(c.data.gerarAgenda.device, "dev-2");
    assert.equal(c.saved, 1);
    // Between the list and the question by id: the culto is left as it was.
    await c.use("a");
    g.events = [event("a", 90), event("z", 1)];
    g.refuse = (p) => { if (p.includes("id=in.")) c.data.gerar = {}; return null; };
    c.wrote.length = 0;
    await c.agenda.read();
    assert.deepEqual([c.wrote, c.row("a").date], [[], "2026-12-27"]);
});

test("what changes in the GERAR reaches the culto used here, and only what changed; the rest of it is never touched", async () => {
    const g = fakeGerar([event("a", 0), event("b", 7), event("c", 7)]);
    const c = computer(g);
    await c.agenda.read();
    await c.use("a");
    await c.use("b");
    c.store.call("Service", "update", ["gerar-b", { notes: "Santa ceia", theme_id: "natal" }]);
    c.wrote.length = 0;
    await c.agenda.read();
    assert.deepEqual(c.wrote, [], "the same: nothing is written");
    const stamp = c.row("b").updated_date;
    g.events = [event("a", 0), event("b", 7, { date: "2027-01-03T18:30:00+00:00", title: "Ceia" }), event("c", 9)];
    await c.agenda.read();
    assert.deepEqual(c.wrote, ["gerar-b"]);
    const b = c.row("b");
    assert.deepEqual([b.title, b.date, b.startTime, b.notes, b.theme_id, changed(b), b.updated_date], ["Ceia", "2027-01-03", "19:30", "Santa ceia", "natal", ["title", "startTime"], stamp]);
    assert.equal(c.store.call("Service", "list", []).length, 2);
    await c.agenda.read();
    assert.deepEqual(c.wrote, ["gerar-b"]);
});

test("compared with the row, not with the reading before: a restored backup, a KERYX 0.2.40", async () => {
    const g = fakeGerar([event("a", 0)]);
    const c = computer(g);
    await c.agenda.read();
    await c.use("a");
    c.store.call("Service", "update", ["gerar-a", { startTime: "07:00", title: "Ensaio" }]);
    await c.agenda.read();
    assert.deepEqual([c.row("a").startTime, c.row("a").title, c.row("a").gerar_change], ["19:00", "Culto a", null]);
});

test("cancelled, back in planning, archived, moved past the eight weeks and back on: read from the GERAR, in any status", async () => {
    const g = fakeGerar([event("a", 7)]);
    const c = computer(g);
    await c.agenda.read();
    await c.use("a");
    const now = async (extra, days = 7) => { g.events = [event("a", days, extra), event("z", 1)]; c.clock += 2 * DAY; await c.agenda.read(); c.clock -= 2 * DAY; const r = c.row("a"); return [r.gerar.status, changed(r)?.at(-1), r.date]; };
    assert.deepEqual(await now({ status: "cancelled" }), ["cancelled", "cancelled", "2027-01-03"]);
    assert.deepEqual(await now({ status: "planning" }), ["planning", "unpublished", "2027-01-03"]);
    assert.deepEqual(await now({}), ["published", "published", "2027-01-03"]);
    // Out of the window: asked by its id, and it is only another day.
    assert.deepEqual(await now({}, 90), ["published", "date", "2027-03-27"]);
    assert.equal(g.asked.at(-1), "events?select=id,title,date,start_time,end_time,location,status,series_id,created_at&id=in.(a)");
    assert.equal(g.stills, 0);
});

test("gone only when its id has no row and this computer is still in; said once; back when it comes back", async () => {
    const g = fakeGerar([event("a", 3), event("z", 1)]);
    const c = computer(g);
    await c.agenda.read();
    await c.use("a");
    g.events = [event("z", 1)];
    await c.agenda.read();
    assert.deepEqual([c.row("a").gerar.status, changed(c.row("a")), c.row("a").date, g.stills], ["gone", ["gone"], "2026-12-30", 1]);
    c.wrote.length = 0;
    await c.agenda.read();
    assert.deepEqual([c.wrote, g.stills], [[], 1], "nothing more to ask nor to write");
    g.events = [event("a", 3), event("z", 1)];
    await c.agenda.read();
    assert.equal(c.row("a").gerar.status, "published");
});

test("silence is not an answer: disconnected there, an error, a cut page, no internet and an empty GERAR never mark a culto", async () => {
    const byId = (p) => p.includes("id=in.");
    const cases = {
        "disconnected there: 200 and an empty list": (g) => { g.linked = false; },
        "disconnected between the list and the question": (g) => { g.events = [event("z", 1)]; g.refuse = (p) => { if (byId(p)) g.linked = false; return null; }; },
        "the list refused": (g) => { g.events = []; g.refuse = () => refusal({ status: 500 }); },
        "not a list": (g) => { g.events = []; g.refuse = () => ({ body: null }); },
        "the second page lost": (g) => { g.events = Array.from({ length: 150 }, (_, i) => event(`x${i}`, 1)); g.refuse = (p) => (p.includes("offset=100") ? refusal({ code: "offline" }) : null); },
        "the question refused": (g) => { g.events = [event("z", 1)]; g.refuse = (p) => (byId(p) ? refusal({ status: 500 }) : null); },
        "the answer to it is not a list": (g) => { g.events = [event("z", 1)]; g.refuse = (p) => (byId(p) ? { body: {} } : null); },
        "no internet when it asks whether it is still in": (g) => { g.events = [event("z", 1)]; g.refuse = (p) => (p === "keryx_devices" ? refusal({ code: "offline" }) : null); },
        "a GERAR that shows nothing at all": (g) => { g.events = []; },
    };
    for (const [name, happen] of Object.entries(cases)) {
        const g = fakeGerar([event("a", 3)]);
        const c = computer(g);
        await c.agenda.read();
        await c.use("a");
        const before = c.row("a");
        c.wrote.length = 0;
        happen(g);
        await c.agenda.read();
        await c.agenda.read();
        assert.deepEqual([c.wrote, c.row("a")], [[], before], name);
    }
});

test("an empty list from a computer that is not in any more leaves the agenda as it was; from one that is, it is the truth", async () => {
    const g = fakeGerar([event("a", 3)]);
    const c = computer(g);
    await c.agenda.read();
    g.linked = false;
    await c.agenda.read();
    assert.equal(c.agenda.view().list.length, 1);
    g.linked = true;
    g.events = [];
    await c.agenda.read();
    assert.deepEqual(c.agenda.view().list, []);
});

test("asked by id in groups of fifty, from yesterday on; a past one keeps its last facts", async () => {
    const many = Array.from({ length: 120 }, (_, i) => event(`m${i}`, 60 + (i % 20)));
    const g = fakeGerar([...many, event("z", 1), event("ontem", -1.1), event("velho", -2)]);
    const c = computer(g);
    await c.agenda.read();
    for (const e of [...many.map((m) => m.id), "ontem", "velho"]) await c.use(e);
    g.events = [...many, event("z", 1)];
    g.asked.length = 0;
    await c.agenda.read();
    const asked = g.asked.filter((p) => p.includes("id=in.")).map((p) => p.split("in.(")[1].split(",").length);
    assert.deepEqual(asked, [50, 50, 21]);
    assert.equal(c.store.call("Service", "list", []).filter((r) => r.gerar.status === "gone").length, 1);
    assert.deepEqual([c.row("velho").gerar.status, c.row("ontem").gerar.status, c.row("ontem").gerar_change], ["published", "gone", null], "a culto that is over gets no notice");
});

test("a culto of another GERAR is never touched, nor one made here", async () => {
    const g = fakeGerar([event("a", 1, { title: "Igreja" })]);
    const church = computer(g);
    await church.agenda.read();
    await church.use("a");
    const hand = church.store.call("Service", "create", [{ title: "Ensaio", date: "2026-12-28", startTime: "19:00" }]);
    // A test GERAR made as a copy of the church's: the same ids.
    const copy = fakeGerar([event("a", 5, { title: "Teste" }), event("b", 5)]);
    const test = computer(copy, { store: church.store, from: "https://teste.example" });
    await test.agenda.read();
    copy.events = [event("b", 5)];
    await test.agenda.read();
    assert.deepEqual([church.row("a").title, church.row("a").gerar.status, church.row("a").gerar_change], ["Igreja", "published", null]);
    assert.deepEqual(church.store.call("Service", "get", [hand.id]), hand);
    assert.ok(!copy.asked.some((p) => p.includes("id=in.")));
});

test("the Chat's reading, every five minutes, brings the near ones up to date before the agenda does", async () => {
    const g = fakeGerar([event("a", 0), event("b", 7)]);
    const c = computer(g);
    await c.agenda.read();
    await c.use("a");
    const at = c.agenda.view().at;
    c.heard.length = 0;
    c.clock += 5 * 60000;
    await c.agenda.near({ rows: [event("a", 0, { date: "2026-12-27T17:30:00+00:00" })], tz: "Europe/Luxembourg" });
    assert.deepEqual([c.row("a").startTime, changed(c.row("a"))], ["18:30", ["startTime"]]);
    assert.deepEqual([c.agenda.view().list.map((e) => e.date), c.agenda.view().at, c.heard.length], [["2026-12-27T17:30:00+00:00", event("b", 7).date], at, 1], "in the list too, whose reading is not newer for it");
    c.wrote.length = 0;
    await c.agenda.near({ rows: [event("a", 0, { date: "2026-12-27T17:30:00+00:00" })], tz: "" });
    assert.deepEqual([c.wrote, c.heard.length], [[], 1]);
    // A near one that did not come: cancelled, moved or deleted, and the whole agenda says which now.
    g.events = [event("a", 0, { status: "cancelled" }), event("b", 7)];
    g.asked.length = 0;
    await c.agenda.near({ rows: [], tz: "Europe/Luxembourg" });
    await settle();
    assert.deepEqual([c.row("a").gerar.status, changed(c.row("a"))[0], g.asked.filter((p) => p.startsWith("events")).length], ["cancelled", "cancelled", 1]);
    await c.agenda.near({ rows: [], tz: "Europe/Luxembourg" });
    await settle();
    assert.equal(g.asked.filter((p) => p.startsWith("events")).length, 1, "and not again at each reading");
});

// Both start in the same minute, each asks the events and then the zone, and the
// culto moves between the two: whichever is late says 19:00 again.
test("the Chat's reading and the agenda's cross: the older answer never puts the old hour back, nor says the GERAR did", async () => {
    const moved = event("a", 0, { date: "2026-12-27T18:30:00+00:00" });
    for (const late of ["chat", "agenda"]) {
        const g = fakeGerar([event("a", 0), event("b", 9)]);
        const c = computer(g);
        await c.agenda.read();
        await c.use("a");
        let open;
        const zone = new Promise((r) => { open = r; });
        // The late one's own answer: its events are read, its zone waits.
        let zones = 0;
        g.wait = (path) => (path.startsWith("app_settings") && (zones += 1) === 1 ? zone : null);
        const [first, second] = late === "chat" ? [c.chat, c.agenda] : [c.agenda, c.chat];
        const waiting = first.read();
        await settle();
        g.events = [moved, event("b", 9)];
        await second.read();
        await c.handed;
        const says = () => [c.row("a").startTime, c.row("a").gerar_change?.from.startTime, c.agenda.view().list.find((e) => e.id === "a").date];
        assert.deepEqual(says(), ["19:30", "19:00", moved.date], late);
        c.wrote.length = 0;
        open();
        await waiting;
        await c.handed;
        assert.deepEqual([says(), c.wrote, c.agenda.view().list.length], [["19:30", "19:00", moved.date], [], 2], `${late}: the late answer`);
        // The next one, of either, speaks again.
        g.events = [event("a", 0, { date: "2026-12-27T19:00:00+00:00" }), event("b", 9)];
        await first.read();
        await c.handed;
        assert.equal(c.row("a").startTime, "20:00", late);
    }
});

test("one nobody used yet, cancelled or moved away right before: the Chat's reading does not bring it, and the agenda is read at once", async () => {
    const happen = { cancelled: event("a", 0, { status: "cancelled" }), moved: event("a", 7), deleted: null };
    for (const [name, now] of Object.entries(happen)) {
        const g = fakeGerar([event("a", 0), event("b", 9), event("d", 0, { status: "draft" })]);
        const c = computer(g);
        await c.agenda.read();
        const near = async () => { c.clock += 5 * 60000; g.asked.length = 0; await c.agenda.near({ rows: g.events.filter((e) => e.id === "a" && e.status === "published" && Date.parse(e.date) < NOW + 2 * DAY), tz: "Europe/Luxembourg" }); await settle(); return g.asked.filter((p) => p.startsWith("events")).length; };
        assert.equal(await near(), 0, "a draft and a far one are not missed");
        g.events = [...(now ? [now] : []), event("b", 9), event("d", 0, { status: "draft" })];
        assert.equal(await near(), 1, name);
        const a = c.agenda.view().list.find((e) => e.id === "a");
        assert.deepEqual([a?.status, a?.date], [now?.status, now?.date], name);
        assert.equal(await near(), 0, `${name}: and not again at each reading`);
    }
});

test("when it was read is kept too: once an hour and on the way out, never at every reading", async () => {
    const g = fakeGerar([event("a", 0)]);
    const c = computer(g);
    const reopened = () => computer(g, { data: JSON.parse(JSON.stringify(c.data)), on: false }).agenda.view().at;
    for (let i = 0; i < 8; i += 1) { await c.agenda.read(); c.clock += READ_MS; }
    assert.deepEqual([c.saved, reopened()], [2, iso(NOW + 4 * READ_MS)]);
    c.agenda.stop();
    c.agenda.stop();
    assert.deepEqual([c.saved, reopened(), c.agenda.view().at], [3, iso(NOW + 7 * READ_MS), iso(NOW + 7 * READ_MS)]);
    // Desconectar: nothing of it is written back.
    await c.agenda.read();
    delete c.data.gerar;
    c.agenda.stop();
    c.agenda.follow();
    assert.deepEqual([c.data.gerarAgenda, c.agenda.view()], [undefined, null]);
});

test("the office is on all week and the sound desk only on Sunday: the desk gets every change by the sync", async () => {
    const g = fakeGerar([event("a", 7)]);
    const [office, sound] = [computer(g), computer(g, { data: { gerar: { device: { id: "dev-2" } } } })];
    await office.agenda.read();
    await office.use("a");
    g.events = [event("a", 7, { status: "cancelled" })];
    office.clock += 2 * DAY;
    await office.agenda.read();
    g.events = [event("a", 7, { status: "cancelled", title: "Ceia" })];
    office.clock += 2 * DAY;
    await office.agenda.read();
    sound.store.applyRemote(JSON.parse(JSON.stringify(office.store.outbox(0))));
    sound.wrote.length = 0;
    sound.clock = office.clock + 2 * DAY;
    await sound.agenda.read();
    assert.deepEqual([sound.wrote, changed(sound.row("a"))], [[], ["cancelled", "title"]]);
});

test("the church's zone: the last one read when it cannot be, never a guess, never one this KERYX does not know", async () => {
    const g = fakeGerar([event("a", 0)]);
    const c = computer(g);
    g.refuse = (p) => (p.startsWith("app_settings") ? refusal({ status: 403, pg: "42501" }) : null);
    await c.agenda.read();
    assert.equal(c.agenda.view(), null);
    g.refuse = (p) => (p.startsWith("app_settings") ? { body: {} } : null);
    await c.agenda.read();
    assert.equal(c.agenda.view(), null, "not a list is not a church with no zone chosen");
    g.refuse = null;
    g.zones = [{ church_timezone: "America/Sao_Paulo" }];
    await c.agenda.read();
    await c.use("a");
    assert.equal(c.row("a").startTime, "15:00");
    c.wrote.length = 0;
    g.refuse = (p) => (p.startsWith("app_settings") ? refusal({ status: 500 }) : null);
    await c.agenda.read();
    g.refuse = null;
    for (const zones of [[{ church_timezone: "Lua/Base" }], []]) { g.zones = zones; await c.agenda.read(); }
    await c.agenda.near({ rows: g.events, tz: "" });
    assert.deepEqual([c.agenda.view().tz, c.wrote], ["America/Sao_Paulo", []]);
    // A GERAR with no settings row: its own default.
    const d = computer(g);
    await d.agenda.read();
    assert.equal(d.agenda.view().tz, "Europe/Luxembourg");
});

test("two linked computers that hear each other settle: each change is written, then nothing more is", async () => {
    const g = fakeGerar([event("a", 0), event("b", 7)]);
    const [sound, office] = [computer(g), computer(g, { data: { gerar: { device: { id: "dev-2" } } } })];
    const seen = new Map();
    const sync = () => { for (const [x, y] of [[sound, office], [office, sound]]) { const lines = JSON.parse(JSON.stringify(x.store.outbox(seen.get(x) || 0))); if (lines.length) seen.set(x, lines.at(-1).seq); y.store.applyRemote(lines); } };
    const round = async () => { for (const c of [sound, office]) { c.clock += READ_MS; await c.agenda.read(); } sync(); };
    await sound.agenda.read();
    await office.agenda.read();
    await sound.use("a");
    await office.use("a");
    sync();
    office.store.call("Service", "update", ["gerar-a", { notes: "Santa ceia" }]);
    g.events = [event("a", 0, { date: "2026-12-27T17:00:00+00:00", location: "Salão" }), event("b", 7)];
    await round();
    await round();
    assert.deepEqual([sound, office].map((c) => [c.row("a").startTime, c.row("a").location, c.row("a").notes, changed(c.row("a"))]), Array(2).fill(["18:00", "Salão", "Santa ceia", ["startTime", "location"]]));
    assert.deepEqual(sound.row("a"), office.row("a"));
    const lines = () => [sound, office].map((c) => c.store.outbox().length);
    const before = lines();
    for (let i = 0; i < 4; i += 1) await round();
    assert.deepEqual(lines(), before);
});

// Deleted on a KERYX 0.2.40 that was then updated, and written meanwhile on
// another 0.2.40: the row is back with everything that KERYX knows, and no facts.
test("a used culto that came back with no facts of the GERAR gets them with the next reading, with no notice", async () => {
    const g = fakeGerar([event("a", 5, { date: "2027-01-01T18:30:00+00:00" }), event("z", 1)]);
    const c = computer(g);
    const line = (id, row) => ({ entity: "Service", id, op: "upsert", at: iso(NOW - DAY), pc: "p040", row: { id, status: "DRAFT", created_date: iso(NOW - 9 * DAY), updated_date: iso(NOW - DAY), ...row } });
    c.store.applyRemote([line("gerar-a", { title: "Culto a", date: "2027-01-01", startTime: "19:00", location: "Templo", notes: "Santa ceia" }), line("gerar-x", { title: "Sumiu", date: "2026-12-30", startTime: "19:00" })]);
    assert.equal(c.row("a").gerar, null);
    await c.agenda.read();
    const a = c.row("a");
    assert.deepEqual([a.startTime, a.gerar.id, a.gerar.from, a.notes, a.gerar_change], ["19:30", "a", URL, "Santa ceia", null]);
    // One whose event did not come is left alone: nothing says whose it is.
    assert.ok(!g.asked.some((p) => p.includes("id=in.")));
    assert.equal(c.row("x").gerar, null);
    c.wrote.length = 0;
    await c.agenda.read();
    assert.deepEqual(c.wrote, []);
});

test("a row with a broken date does not stop the reading of the others", async () => {
    const g = fakeGerar([event("a", 0), event("b", 1)]);
    const c = computer(g);
    await c.agenda.read();
    await c.use("a");
    await c.use("b");
    c.store.call("Service", "update", ["gerar-a", { date: "", gerar: { ...c.row("a").gerar, date: null } }]);
    g.events = [event("b", 1, { title: "Dois" })];
    await c.agenda.read();
    assert.deepEqual([c.row("b").title, c.said], ["Dois", []]);
});

test("a disk that refuses one culto never stops the others", async () => {
    const g = fakeGerar([event("a", 0), event("b", 1)]);
    const c = computer(g);
    await c.agenda.read();
    await c.use("a");
    await c.use("b");
    g.events = [event("a", 0, { title: "Um" }), event("b", 1, { title: "Dois" })];
    const { call } = c.store;
    c.store.call = (entity, op, args) => { if (op === "update" && args[0] === "gerar-a") throw new Error("database or disk is full"); return call(entity, op, args); };
    await c.agenda.read();
    assert.deepEqual([c.row("a").title, c.row("b").title], ["Culto a", "Dois"]);
    assert.match(c.said1(), /disk is full/);
});
