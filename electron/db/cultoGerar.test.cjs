// node --test electron/db/cultoGerar.test.cjs   (npm test)
// One culto of the GERAR = one Service row on every computer, whoever uses it
// first, whatever each had read, and whatever a KERYX 0.2.40 did to it.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createStore } = require("./store.cjs");
const { OWN_DATE_FIELDS } = require("./syncScope.cjs");
const schema = require("./schema.json");

const quiet = { log: () => {} };
const fresh = (file = ":memory:") => createStore({ file, schema, ...quiet });
const later = () => { for (const t = Date.now(); Date.now() === t;) { /* wait */ } };
const now = () => { later(); return new Date().toISOString(); };
const BORN = "2026-10-01T12:00:00.000Z";
const ID = "gerar-e1";
// What cultoFromEvent (shared/cultoTime.mjs) answers.
const culto = (more = {}, facts = {}) => {
    const row = { title: "Culto de domingo", date: "2026-12-27", startTime: "18:00", location: "Templo", ...more };
    return { ...row, gerar: { from: "https://g", id: "e1", title: row.title, date: "2026-12-27T17:00:00.000Z", start_time: row.startTime || null, end_time: null, location: row.location, status: "published", series_id: null, created_at: BORN, ...facts } };
};
const use = (s, row = culto(), read = now()) => s.call("Service", "fromGerar", [row, read]);
const here = (s, id = ID) => s.call("Service", "filter", [{ id }])[0] || null;
const set = (s, patch, id = ID) => { later(); return s.call("Service", "update", [id, patch]); };
const wire = (lines) => JSON.parse(JSON.stringify(lines));

// Stores that hear each other's lines, all of them or one way at a time.
function link(...stores) {
    const read = new Map();
    const send = (from, to) => {
        const key = `${stores.indexOf(from)}>${stores.indexOf(to)}`;
        const lines = wire(from.outbox(read.get(key) || 0));
        if (lines.length) read.set(key, lines.at(-1).seq);
        return on(to, () => to.applyRemote(lines));
    };
    return { send, all: () => { for (let i = 0; i < 2; i += 1) for (const a of stores) for (const b of stores) if (a !== b) send(a, b); } };
}
// A KERYX 0.2.40: no `gerar` columns, and no date of their own in a Service.
const olds = new Set();
function old040(file = ":memory:") {
    const { gerar, gerar_change, ...columns } = schema.entities.Service.columns; // eslint-disable-line no-unused-vars
    const s = createStore({ file, schema: { entities: { ...schema.entities, Service: { ...schema.entities.Service, columns } } }, ...quiet });
    olds.add(s);
    return s;
}
function on(s, fn) {
    if (!olds.has(s)) return fn();
    const { Service } = OWN_DATE_FIELDS;
    delete OWN_DATE_FIELDS.Service;
    try { return fn(); } finally { OWN_DATE_FIELDS.Service = Service; }
}
const del = (s, id = ID) => { later(); return on(s, () => s.call("Service", "delete", [id])); };

test("the first use makes the row, with the event's id and the event's date; the next ones find it", () => {
    const s = fresh();
    const heard = [];
    s.onChange((e) => heard.push([e.entity, e.type, e.id]));
    const read = now();
    const row = use(s, culto(), read);
    assert.deepEqual([row.id, row.title, row.date, row.startTime, row.location, row.gerar.id], [ID, "Culto de domingo", "2026-12-27", "18:00", "Templo", "e1"]);
    assert.deepEqual([row.created_date, row.updated_date], [BORN, BORN], "never now: a second birth would undo what was chosen on the first");
    assert.deepEqual([row.status, row.service_type, row.autoplay, row.theme_id, row.gerar_change], ["DRAFT", "culto", false, null, null]);
    assert.deepEqual(heard, [["Service", "create", ID]]);
    const [line, ...more] = s.outbox();
    assert.equal(more.length, 0);
    assert.deepEqual([line.op, line.at, line.versions.row[0]], ["upsert", read, BORN]);
    const said = Object.entries(line.versions.fields).filter(([, v]) => v[0] === read).map(([f]) => f);
    assert.deepEqual(said.sort(), ["date", "gerar", "location", "startTime", "title"], "what the GERAR says is as old as its reading");
    // Used again: as it is, whatever the caller read since (bringing it up to date is not this door's).
    set(s, { notes: "Santa ceia" });
    const again = use(s, culto({ startTime: "19:30" }));
    assert.deepEqual([again.notes, again.startTime], ["Santa ceia", "18:00"]);
    assert.equal(s.outbox().length, 2);
});

test("an event with no creation date is born on the same day on every computer", () => {
    const [a, b] = [fresh(), fresh()];
    for (const none of [null, "", "ontem"]) assert.equal(use(fresh(), culto({}, { created_at: none })).created_date, use(b, culto({}, { created_at: undefined })).created_date);
    const row = use(a, culto({}, { created_at: null }));
    assert.equal(row.updated_date, row.created_date);
    assert.ok(row.created_date < "2020");
});

test("only a culto of the GERAR enters by this door", () => {
    const s = fresh();
    const bad = [null, {}, culto({}, { id: "" }), culto({}, { id: "a.b" }), culto({}, { id: "a/b" }), culto({}, { id: 7 }), { ...culto(), gerar: null }, culto({ date: "" }), culto({ date: "2026-12-27T17:00:00Z" })];
    for (const row of bad) assert.throws(() => s.call("Service", "fromGerar", [row, now()]), (err) => err.status === 400, JSON.stringify(row));
    assert.throws(() => s.call("Song", "fromGerar", [culto(), now()]), (err) => err.status === 400);
    assert.equal(s.call("Service", "list", []).length + s.outbox().length, 0);
    // And nothing but the GERAR's own columns.
    const row = use(s, { ...culto(), theme_id: "t", id: "outro", created_date: "2030-01-01", gerar_change: { what: ["title"] } });
    assert.deepEqual([row.id, row.theme_id, row.created_date, row.gerar_change], [ID, null, BORN, null]);
});

test("two computers use the same culto before they hear of each other: one row, nothing chosen is lost, the newest reading wins", () => {
    for (const lateReader of [0, 1]) {
        const [a, b] = [fresh(), fresh()];
        const net = link(a, b);
        const reads = [now(), now()];
        use(a, culto({ startTime: lateReader ? "18:00" : "19:30" }), reads[1 - lateReader]);
        set(a, { theme_id: "natal", background: { kind: "color", value: "#123456" } });
        later();
        use(b, culto({ startTime: lateReader ? "19:30" : "18:00" }), reads[lateReader]);
        net.all();
        for (const s of [a, b]) assert.deepEqual([here(s).theme_id, here(s).startTime, here(s).background.value], ["natal", "19:30", "#123456"]);
        assert.equal(a.call("Service", "list", []).length, 1);
        assert.deepEqual(here(a), here(b));
    }
});

// The church's computer was off while the culto was planned at home: its own use
// makes an empty row, and the first thing done there is one click.
test("the first use on a second computer and an edit there never empty what was planned on the first", () => {
    const plan = { theme_id: "natal", background: { kind: "color", value: "#123456" }, notes: "Santa ceia", worship_team: [{ member_name: "Ana", role: "Voz" }], autoplay_gap: 3 };
    const planned = (s) => Object.fromEntries(Object.keys(plan).map((f) => [f, here(s)[f]]));
    for (const click of [{ autoplay: true }, { operator_notes: "luz baixa" }, { status: "COMPLETED" }]) {
        // Never used before, or deleted by a 0.2.40 and used again on both.
        for (const again of [false, true]) {
            const [old, home, church] = [old040(), fresh(), fresh()];
            const net = link(old, home, church);
            if (again) {
                use(home);
                net.all();
                del(old);
                net.all();
            }
            use(home);
            set(home, plan);
            use(church);
            set(church, click);
            set(church, { templateId: "t1" });
            net.all();
            for (const s of [old, home, church]) assert.deepEqual([planned(s), here(s)[Object.keys(click)[0]], here(s).templateId], [plan, Object.values(click)[0], "t1"], JSON.stringify([click, again]));
            assert.deepEqual(here(home), here(church));
        }
        // The click made on a 0.2.40, on the empty row that reached it first.
        const [old, home, church] = [old040(), fresh(), fresh()];
        const net = link(old, home, church);
        use(home);
        set(home, plan);
        use(church);
        net.send(church, old);
        later();
        on(old, () => old.call("Service", "update", [ID, click]));
        net.all();
        for (const s of [old, home, church]) assert.deepEqual(planned(s), plan, `on a 0.2.40: ${JSON.stringify(click)}`);
    }
});

test("a reading of the future never locks the hour: it counts as now", () => {
    const [a, b] = [fresh(), fresh()];
    const net = link(a, b);
    use(a, culto(), new Date(Date.now() + 3600000).toISOString());
    net.all();
    set(b, { startTime: "19:30" });
    use(fresh(), culto(), "nunca");
    assert.ok(a.outbox()[0].at <= new Date().toISOString());
    net.all();
    assert.equal(here(a).startTime, "19:30");
});

test("a new hour from the GERAR never undoes a note written elsewhere, nor brings back a culto deleted elsewhere", () => {
    const [a, b] = [fresh(), fresh()];
    const net = link(a, b);
    use(a);
    net.all();
    set(b, { notes: "Santa ceia", operator_notes: "luz baixa" });
    const { startTime, gerar } = culto({ startTime: "19:30" });
    set(a, { startTime, gerar, gerar_change: { what: ["startTime"], from: { startTime: "18:00" }, to: { startTime }, when: now() } });
    net.all();
    for (const s of [a, b]) assert.deepEqual([here(s).notes, here(s).operator_notes, here(s).startTime, here(s).gerar.start_time, here(s).gerar_change.from.startTime], ["Santa ceia", "luz baixa", "19:30", "19:30", "18:00"]);
    del(a);
    set(b, { startTime: "20:00" });
    net.all();
    assert.deepEqual([here(a), here(b)], [null, null]);
});

// Renaming or moving a culto made by hand is a person's edit: it beats an
// earlier delete made on another computer, as it always did.
test("a culto made by hand keeps today's rule", () => {
    const [a, b] = [fresh(), fresh()];
    const net = link(a, b);
    const { id } = a.call("Service", "create", [{ title: "Culto de 06/01", date: "2027-01-06" }]);
    net.all();
    del(a, id);
    const moved = set(b, { title: "Culto de Reis", date: "2027-01-05", startTime: "20:00", location: "Salão" }, id);
    assert.notEqual(moved.updated_date, moved.created_date);
    net.all();
    for (const s of [a, b]) assert.deepEqual([here(s, id)?.title, here(s, id)?.date], ["Culto de Reis", "2027-01-05"]);
    // Whole-row again: a rename from an older copy takes the row.
    set(a, { notes: "de A" }, id);
    set(b, { title: "Reis" }, id);
    net.all();
    for (const s of [a, b]) assert.deepEqual([here(s, id).title, here(s, id).notes], ["Reis", null]);
    // One that has the GERAR's facts is the GERAR's, whatever its id.
    set(a, { gerar: culto().gerar }, id);
    const before = here(a, id).updated_date;
    assert.equal(set(a, { startTime: "21:00" }, id).updated_date, before);
});

test("deleted by a 0.2.40 and used here: it comes back as it was planned, with what the GERAR says now, and what was chosen since stays", () => {
    const [old, b, c] = [old040(), fresh(), fresh()];
    const net = link(old, b, c);
    use(b);
    set(b, { theme_id: "antes", status: "COMPLETED" });
    net.all();
    del(old);
    net.send(old, c);
    assert.equal(here(c), null);
    // B, not told of the delete, goes on with it; C uses it for the first time after it.
    later();
    set(b, { notes: "depois" });
    const row = use(c, culto({ startTime: "19:30" }));
    const mark = old.tombstones().find((t) => t.id === ID).deleted_at;
    assert.ok(row.updated_date > mark && row.updated_date < here(b).updated_date, "just after the delete, not now");
    assert.deepEqual([row.theme_id, row.status, row.startTime, row.created_date], ["antes", "COMPLETED", "19:30", BORN]);
    assert.deepEqual(c.tombstones(), []);
    net.all();
    for (const s of [old, b, c]) assert.deepEqual([here(s)?.notes, here(s)?.startTime, here(s)?.theme_id], ["depois", "19:30", "antes"]);
    // Deleted everywhere, with nothing chosen since: the same.
    del(old);
    net.all();
    assert.deepEqual([here(b), here(c)], [null, null]);
    use(c, culto({ startTime: "20:00" }));
    net.all();
    for (const s of [old, b, c]) assert.deepEqual([here(s)?.notes, here(s)?.startTime, here(s)?.theme_id, here(s)?.status], ["depois", "20:00", "antes", "COMPLETED"]);
    // One emptied by a person (Esvaziar) stays empty.
    set(b, { theme_id: "", notes: "", status: "DRAFT" });
    net.all();
    del(old);
    net.all();
    use(c);
    net.all();
    for (const s of [old, b, c]) assert.deepEqual([here(s)?.notes, here(s)?.theme_id, here(s)?.status], ["", "", "DRAFT"]);
});

// Who uses it again may have heard of the delete alone: the culto is planned, and
// in use, on a computer whose lines have not arrived (the church, offline).
test("using a deleted culto again never empties what was planned on a computer not heard of yet", () => {
    const plan = { theme_id: "natal", background: { kind: "color", value: "#123456" }, notes: "Santa ceia", worship_team: [{ member_name: "Ana", role: "Voz" }], autoplay: true };
    const planned = (s) => Object.fromEntries(Object.keys(plan).map((f) => [f, here(s)?.[f]]));
    const sunday = (s) => {
        s.call("ServiceItem", "create", [{ serviceId: ID, type: "SONG", title: "Hino" }]);
        s.call("User", "update", ["local", { active_service_id: ID }]);
    };
    const whole = (stores, how) => { for (const s of stores) assert.deepEqual([planned(s), here(s).startTime], [plan, "18:00"], how); };
    // The plan known only there, or by everyone.
    for (const heard of [false, true]) {
        const [old, church, home] = [old040(), fresh(), fresh()];
        const net = link(old, church, home);
        use(home);
        net.all();
        set(church, plan);
        if (heard) net.all();
        sunday(church);
        del(old);
        net.send(old, home);
        later();
        use(home);
        net.all();
        whole([old, church, home], `heard: ${heard}`);
        assert.deepEqual(here(church), here(home));
    }
    // The church goes on working on it after the delete, with a theme that came from another computer.
    {
        const [old, office, church, home] = [old040(), fresh(), fresh(), fresh()];
        const net = link(old, office, church, home);
        use(home);
        net.all();
        const { notes, ...rest } = plan;
        set(office, rest);
        net.send(office, church);
        del(old);
        net.send(old, home);
        later();
        use(home);
        set(church, { notes });
        sunday(church);
        net.all();
        whole([old, office, church, home], "edited after the delete");
    }
    // The 0.2.40 that deleted it kept nothing of it, is updated, and uses it there.
    {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), "keryx-culto-"));
        const file = path.join(dir, "keryx.db");
        const [old, church] = [old040(file), fresh()];
        const before = link(old, church);
        use(church);
        before.all();
        set(church, plan);
        sunday(church);
        del(old);
        old.close();
        const updated = fresh(file);
        later();
        use(updated);
        link(updated, church).all();
        whole([updated, church], "updated");
        updated.close();
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

test("used again on an older reading: the GERAR's columns are the newest anyone here ever knew", () => {
    const [old, b, c] = [old040(), fresh(), fresh()];
    const net = link(old, b, c);
    const stale = now();
    use(b);
    set(b, { startTime: "19:30", gerar: culto({ startTime: "19:30" }).gerar, gerar_change: { what: ["startTime"], from: { startTime: "18:00" }, to: { startTime: "19:30" }, when: now() } });
    net.all();
    del(old);
    net.all();
    const row = use(c, culto(), stale); // C was without the GERAR meanwhile
    assert.deepEqual([row.startTime, row.gerar.start_time, row.gerar_change.to.startTime], ["19:30", "19:30", "19:30"]);
    net.all();
    for (const s of [old, b, c]) assert.equal(here(s)?.startTime, "19:30");
    assert.deepEqual(here(b), here(c));
});

test("bringBackCulto: a deleted culto comes back whole, on every computer, whoever does it and in whatever order they hear of it", () => {
    const [old, b, c] = [old040(), fresh(), fresh()];
    const net = link(old, b, c);
    use(b);
    net.all();
    set(b, { theme_id: "natal", worship_team: [{ member_name: "Ana", role: "Voz" }], autoplay: true });
    net.send(b, c); // the 0.2.40 never heard of the theme
    del(old);
    net.all();
    for (const s of [b, c]) assert.equal(here(s), null);
    const row = b.bringBackCulto(ID);
    c.bringBackCulto(ID);
    assert.deepEqual([row.theme_id, row.autoplay, row.worship_team[0].member_name, row.startTime, row.created_date], ["natal", true, "Ana", "18:00", BORN]);
    net.all();
    for (const s of [old, b, c]) assert.deepEqual([here(s)?.theme_id, here(s)?.autoplay, here(s)?.startTime], ["natal", true, "18:00"]);
    assert.deepEqual(here(b), here(c));
    // Chosen on another computer after the delete: it stays.
    del(old);
    net.send(old, c);
    set(b, { theme_id: "pascoa" });
    c.bringBackCulto(ID);
    net.all();
    for (const s of [old, b, c]) assert.equal(here(s)?.theme_id, "pascoa");
});

test("bringBackCulto: one that had not heard of the theme never erases it", () => {
    const [old, b, c] = [old040(), fresh(), fresh()];
    const net = link(old, b, c);
    use(b);
    net.all();
    set(b, { theme_id: "natal" });
    net.send(b, old);
    del(old);
    net.send(old, c); // C hears of the delete, never of the theme
    assert.equal(c.bringBackCulto(ID).theme_id, null);
    net.send(old, b);
    b.bringBackCulto(ID);
    net.all();
    for (const s of [old, b, c]) assert.equal(here(s)?.theme_id, "natal");
});

test("bringBackCulto answers null for what is here, was never here, was made by hand, or was never deleted", () => {
    const [a, b] = [fresh(), fresh()];
    use(a);
    assert.equal(a.bringBackCulto(ID), null, "it is here");
    assert.equal(a.bringBackCulto("gerar-e9"), null, "nobody deleted it");
    const mine = a.call("Service", "create", [{ title: "Vigília", date: "2027-01-01" }]);
    del(a, mine.id);
    assert.equal(a.bringBackCulto(mine.id), null, "a person's delete of a culto made by hand");
    b.applyRemote([{ entity: "Service", id: ID, op: "delete", row: null, at: now(), pc: "x" }]);
    const lines = b.outbox().length;
    assert.equal(b.bringBackCulto(ID), null, "nothing was ever known of it here");
    assert.deepEqual([here(b), b.outbox().length, b.tombstones().length], [null, lines, 1]);
});

// The console shows the active culto and its setlist: not for a moment without it.
test("in use here (active, or with a setlist), a culto deleted by a 0.2.40 is whole again before anyone sees it gone", () => {
    const inUse = {
        active: (s) => s.call("User", "update", ["local", { active_service_id: ID }]),
        setlist: (s) => s.call("ServiceItem", "create", [{ serviceId: ID, type: "SONG", title: "Hino" }]),
    };
    for (const [how, start] of Object.entries(inUse)) {
        const [old, b, c] = [old040(), fresh(), fresh()];
        const net = link(old, b, c);
        use(b);
        set(b, { theme_id: "natal", notes: "Santa ceia", worship_team: [{ member_name: "Ana" }] });
        net.all();
        start(b);
        const was = here(b);
        del(old);
        const heard = [];
        b.onChange((e) => heard.push([e.entity, e.type, e.data?.theme_id]));
        const sent = b.outbox().at(-1).seq;
        assert.deepEqual(net.send(old, b).failed, 0);
        assert.deepEqual(heard, [["Service", "update", "natal"]], how);
        const { updated_date, ...row } = here(b);
        const { updated_date: before, ...whole } = was;
        assert.deepEqual(row, whole);
        assert.ok(updated_date > before);
        assert.deepEqual(b.outbox(sent).map((l) => [l.entity, l.op, l.id]), [["Service", "upsert", ID]], "and the others hear of it");
        net.all();
        for (const s of [old, b, c]) assert.deepEqual([here(s)?.theme_id, here(s)?.notes, here(s)?.startTime], ["natal", "Santa ceia", "18:00"], how);
    }
});

test("one that comes into use after its delete was heard is whole again with the next line; one nobody uses, or whose setlist went with it, stays deleted", () => {
    const [old, b, c] = [old040(), fresh(), fresh()];
    const net = link(old, b, c);
    use(b);
    set(b, { theme_id: "natal" });
    const item = b.call("ServiceItem", "create", [{ serviceId: ID, title: "Hino" }]);
    net.all();
    // The planner of a 0.2.40: the culto, then its items.
    del(old);
    old.call("ServiceItem", "delete", [item.id]);
    net.all();
    for (const s of [old, b, c]) assert.equal(here(s), null);
    c.call("User", "update", ["local", { active_service_id: ID }]);
    net.send(c, b);
    assert.equal(here(b).theme_id, "natal");
    net.all();
    for (const s of [old, b, c]) assert.equal(here(s).theme_id, "natal");
    // This computer never had it: what the delete's own line says is enough.
    const s = fresh();
    s.applyRemote([{ entity: "Service", id: ID, op: "delete", row: null, at: now(), pc: "x", versions: { row: [now(), "x"], fields: {}, read: { "": { title: ["Culto", BORN, "x"], date: ["2026-12-27", BORN, "x"] } } } }]);
    s.call("ServiceItem", "create", [{ serviceId: ID, title: "Hino" }]);
    assert.deepEqual(s.applyRemote([{ entity: "Song", id: "s1", op: "upsert", row: { id: "s1", title: "Hino" }, at: now(), pc: "x" }]), { applied: 1, skipped: 0, failed: 0 });
    assert.equal(here(s).title, "Culto");
});

// The 0.2.40 dropped the newer hour (older than its delete), and then took the
// old one from the computer that brought the culto back.
test("a 0.2.40 that deleted a culto hears again of what another computer knew better than the one that brought it back", () => {
    for (const back of [(c) => c.bringBackCulto(ID), (c) => use(c, culto(), c.stale)]) {
        const [old, b, c] = [old040(), fresh(), fresh()];
        const net = link(old, b, c);
        use(b);
        set(b, { theme_id: "natal" });
        net.all();
        c.stale = now();
        set(b, { startTime: "19:30", gerar: culto({ startTime: "19:30" }).gerar });
        del(old);
        net.send(old, c);
        back(c);
        net.send(b, old);
        net.send(c, old);
        assert.equal(here(old).startTime, "18:00");
        net.send(old, b);
        net.all();
        net.all();
        for (const s of [old, b, c]) assert.equal(here(s).startTime, "19:30");
        assert.deepEqual(here(b), here(c));
        // Said once: nothing answers it.
        const lines = [old, b, c].map((s) => s.outbox().length);
        net.all();
        assert.deepEqual([old, b, c].map((s) => s.outbox().length), lines);
    }
});

test("a 0.2.40 that deleted a culto hears again of an edit of another 0.2.40 that it refused as older than its delete", () => {
    const [old, other, b] = [old040(), old040(), fresh()];
    const net = link(old, other, b);
    use(b);
    b.call("ServiceItem", "create", [{ serviceId: ID, title: "Hino" }]);
    net.all();
    later();
    on(other, () => other.call("Service", "update", [ID, { notes: "Santa ceia" }]));
    del(old);
    net.send(old, b); // in use there: whole again, without the note
    net.send(other, old);
    net.send(other, b);
    net.all();
    for (const s of [old, other, b]) assert.equal(here(s)?.notes, "Santa ceia");
});

// The preview runs the same backend; from the network it is a 403 (lan.test.cjs).
test("the console asks for it through its entity", () => {
    const backend = fs.readFileSync(path.join(__dirname, "..", "..", "src", "api", "backends", "desktop.js"), "utf8");
    assert.match(backend, /name === "Service" \? \{ fromGerar: \(culto, readAt\) => call\(name, "fromGerar", \[culto, readAt\]\) \}/);
});

test("not syncing, nothing goes to the outbox; joining sends the culto at its own dates", () => {
    const [a, b] = [fresh(), fresh()];
    a.setRecording(false);
    use(a);
    assert.equal(a.outbox().length, 0);
    a.setRecording(true);
    a.snapshot();
    use(b, culto(), now());
    set(b, { theme_id: "natal" });
    b.applyRemote(wire(a.outbox()));
    a.applyRemote(wire(b.outbox()));
    for (const s of [a, b]) assert.equal(here(s).theme_id, "natal");
    assert.deepEqual(here(a), here(b));
});

// A backup restored for every computer dates every column now: its old hour
// wins until the next reading is compared with the ROW, and then loses.
test("Voltar todos puts the backup's hour back; the GERAR's, written over it, wins on every computer", () => {
    const [a, b] = [fresh(), fresh()];
    const net = link(a, b);
    use(a);
    net.all();
    set(b, { startTime: "19:30" });
    later();
    a.snapshot({ bump: true });
    b.applyRemote(wire(a.outbox()));
    assert.equal(here(b).startTime, "18:00");
    later();
    b.call("Service", "update", [ID, { startTime: "19:30" }]);
    a.applyRemote(wire(b.outbox()));
    for (const s of [a, b]) assert.equal(here(s).startTime, "19:30");
});

test("whatever three computers do to a culto of the GERAR, and in whatever order they hear of it, they end the same, and nothing chosen ends empty", () => {
    let seed = 7;
    const rnd = (n) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return (seed >> 8) % n; };
    let n = 0;
    let chosen = new Set();
    const act = (s) => {
        n += 1;
        if (!here(s)) return rnd(2) ? use(s, culto({ startTime: `1${rnd(10)}:0${n % 10}` })) : s.bringBackCulto(ID);
        const patch = [
            () => ({ theme_id: `t${n}` }),
            () => ({ notes: `n${n}`, autoplay: Boolean(rnd(2)) }),
            () => ({ startTime: `2${rnd(4)}:0${n % 10}`, gerar: culto({}, { status: `s${n}` }).gerar }),
            () => ({ gerar_change: { what: ["title"], when: String(n) } }),
            () => ({ title: `c${n}`, notes: `n${n}` }),
        ][rnd(5)]();
        if (!rnd(5)) return s.call("Service", "delete", [ID]);
        for (const f of Object.keys(patch)) chosen.add(f);
        return s.call("Service", "update", [ID, patch]);
    };
    for (let round = 0; round < 60; round += 1) {
        chosen = new Set();
        const stores = [fresh(), fresh(), fresh()];
        const waiting = new Map(stores.map((s) => [s, []]));
        const marks = new Map(stores.map((s) => [s, 0]));
        const all = [];
        const tell = (s) => {
            const made = wire(s.outbox(marks.get(s)));
            if (made.length) marks.set(s, made.at(-1).seq);
            all.push(...made);
            for (const o of stores) if (o !== s) waiting.get(o).push(...made);
        };
        for (let step = 0; step < 18; step += 1) {
            const s = stores[rnd(3)];
            if (rnd(2)) {
                if (rnd(2)) later();
                act(s);
                tell(s);
            } else {
                const box = waiting.get(s);
                if (box.length) s.applyRemote([box[rnd(box.length)]]); // some twice
                if (box.length) s.applyRemote(box.splice(rnd(box.length), 1));
            }
        }
        for (const s of stores) {
            const box = waiting.get(s);
            while (box.length) s.applyRemote(box.splice(rnd(box.length), 1));
        }
        // One that joins later: every line, backwards; or only the last of each computer (compaction).
        const joined = fresh();
        joined.applyRemote([...all].reverse());
        const lasts = fresh();
        lasts.applyRemote(stores.flatMap((s) => wire(s.outbox().slice(-1))));
        const seen = [...stores, joined, lasts].map((s) => here(s));
        for (const [i, row] of seen.entries()) assert.deepEqual(row, seen[0], `round ${round}, computer ${i}`);
        for (const f of seen[0] ? chosen : []) assert.notEqual(seen[0][f], null, `round ${round}, ${f}`);
        // And they would bring it back the same.
        if (!seen[0] && all.length) {
            const back = [...stores, joined].map((s) => s.bringBackCulto(ID));
            for (const row of back) assert.deepEqual({ ...row }, { ...back[0] }, `round ${round}, brought back`);
        }
        for (const s of [...stores, joined, lasts]) s.close();
    }
});
