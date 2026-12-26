// node --test electron/db/store.test.cjs   (npm test)
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");
const { createStore, PROFILE_ID } = require("./store.cjs");
const { buildSchema } = require("./build-schema.cjs");
const schema = require("./schema.json");

const fresh = () => createStore({ file: ":memory:", schema, log: () => {} });

test("schema.json matches base44/entities (run npm run db:schema)", () => {
    assert.deepEqual(buildSchema(path.join(__dirname, "..", "..", "base44", "entities")), schema);
});

test("create fills id, timestamps and defaults; strips system fields", () => {
    const s = fresh();
    const song = s.call("Song", "create", [{ title: "A", lyrics: "x", id: "forged", created_date: "1999-01-01" }]);
    assert.notEqual(song.id, "forged");
    assert.match(song.id, /^[0-9a-f-]{36}$/);
    assert.equal(song.created_date, song.updated_date);
    assert.ok(Date.parse(song.created_date) > Date.parse("2020-01-01"));
    assert.equal(song.category, "worship"); // default from Song.jsonc
});

test("types round-trip: json, boolean, number", () => {
    const s = fresh();
    const slides = [{ text: "v1", duration: 10 }, { text: "v2" }];
    const song = s.call("Song", "create", [{ title: "A", slides, is_favorite: true, duration: "240" }]);
    assert.deepEqual(song.slides, slides);
    assert.equal(song.is_favorite, true);
    assert.equal(song.duration, 240);
    const off = s.call("Song", "update", [song.id, { is_favorite: false }]);
    assert.equal(off.is_favorite, false);
});

test("Date values are stored as ISO strings", () => {
    const s = fresh();
    const when = new Date("2026-10-06T12:00:00Z");
    const row = s.call("SongHistory", "create", [{ song_id: "x", song_title: "A", played_at: when }]);
    assert.equal(row.played_at, when.toISOString());
    assert.equal(s.call("SongHistory", "filter", [{ played_at: { $gte: new Date("2026-01-01") } }]).length, 1);
});

test("unknown fields are dropped and reported once", () => {
    const warnings = [];
    const s = createStore({ file: ":memory:", schema, log: (m) => warnings.push(m) });
    const row = s.call("LiveSession", "create", [{ status: "active", _probe: 1 }]);
    s.call("LiveSession", "update", [row.id, { _probe: 2 }]);
    assert.equal(row._probe, undefined);
    assert.equal(warnings.length, 1);
});

test("update bumps updated_date, keeps created_date, 404s on missing id", () => {
    const s = fresh();
    const a = s.call("Song", "create", [{ title: "A" }]);
    const b = s.call("Song", "update", [a.id, { title: "B", created_date: "2000-01-01" }]);
    assert.equal(b.title, "B");
    assert.equal(b.created_date, a.created_date);
    assert.ok(b.updated_date >= a.updated_date);
    assert.throws(() => s.call("Song", "update", ["nope", { title: "x" }]), { status: 404 });
    assert.throws(() => s.call("Song", "get", ["nope"]), { status: 404 });
});

test("filter: equality, null, undefined ignored, arrays as $in", () => {
    const s = fresh();
    s.call("ServiceItem", "bulkCreate", [[
        { serviceId: "s1", title: "a", order: 1 },
        { serviceId: "s1", title: "b", order: 2 },
        { serviceId: "s2", title: "c", order: 1 },
        { title: "orphan" },
    ]]);
    assert.equal(s.call("ServiceItem", "filter", [{ serviceId: "s1" }]).length, 2);
    assert.equal(s.call("ServiceItem", "filter", [{ serviceId: null }]).length, 1);
    assert.equal(s.call("ServiceItem", "filter", [{ serviceId: undefined }]).length, 4);
    assert.equal(s.call("ServiceItem", "filter", [{ serviceId: ["s1", "s2"] }]).length, 3);
    assert.equal(s.call("ServiceItem", "filter", [{ serviceId: [] }]).length, 0);
});

test("filter operators follow Base44/Mongo semantics", () => {
    const s = fresh();
    s.call("LiveSession", "bulkCreate", [[
        { status: "active", startedAt: 10 },
        { status: "ended", startedAt: 20 },
        { startedAt: 30, status: null },
    ]]);
    const f = (q) => s.call("LiveSession", "filter", [q]).length;
    assert.equal(f({ status: { $ne: "ended" } }), 2, "$ne keeps empty fields");
    assert.equal(f({ status: { $nin: ["ended"] } }), 2, "$nin keeps empty fields");
    assert.equal(f({ status: { $in: ["active", "ended"] } }), 2);
    assert.equal(f({ startedAt: { $gte: 20 } }), 2);
    assert.equal(f({ startedAt: { $gt: 10, $lt: 30 } }), 1);
    assert.equal(f({ status: { $exists: false } }), 1);
    assert.equal(f({ status: { $exists: true } }), 2);
    assert.equal(f({ status: { $eq: null } }), 1);
});

test("$regex is a substring match that ignores case and accents", () => {
    const s = fresh();
    s.call("Song", "bulkCreate", [[{ title: "CORAÇÃO Valente" }, { title: "Outra" }]]);
    assert.equal(s.call("Song", "filter", [{ title: { $regex: "coração" } }]).length, 1);
    assert.equal(s.call("Song", "filter", [{ title: { $regex: "coracao" } }]).length, 1, "accents optional");
    assert.equal(s.call("Song", "filter", [{ title: { $regex: "valente", $options: "i" } }]).length, 1);
});

test("boolean filters match stored flags", () => {
    const s = fresh();
    s.call("ServiceItem", "bulkCreate", [[{ title: "a", enabled: true }, { title: "b", enabled: false }, { title: "c" }]]);
    assert.equal(s.call("ServiceItem", "filter", [{ enabled: true }]).length, 2, "enabled defaults to true");
    assert.equal(s.call("ServiceItem", "filter", [{ enabled: false }]).length, 1);
    assert.equal(s.call("ServiceItem", "filter", [{ enabled: { $ne: false } }]).length, 2);
});

test("unknown filter field, sort field and operators are errors", () => {
    const s = fresh();
    assert.throws(() => s.call("Song", "filter", [{ nope: 1 }]), { status: 400 });
    assert.throws(() => s.call("Song", "list", ["-nope"]), { status: 400 });
    assert.throws(() => s.call("Song", "filter", [{ title: { $where: "1" } }]), { status: 400 });
    assert.throws(() => s.call("Song", "filter", [{ $or: [] }]), { status: 400 });
    assert.throws(() => s.call("Nope", "list", []), { status: 400 });
    assert.throws(() => s.call("Song", "drop", []), { status: 400 });
});

test("sort: asc/desc, nulls first ascending and last descending, stable ties", () => {
    const s = fresh();
    s.call("LiveSession", "bulkCreate", [[{ startedAt: 2, channel: "b" }, { channel: "n" }, { startedAt: 1, channel: "a" }]]);
    const order = (sort) => s.call("LiveSession", "list", [sort]).map((r) => r.channel).join("");
    assert.equal(order("startedAt"), "nab");
    assert.equal(order("+startedAt"), "nab");
    assert.equal(order("-startedAt"), "ban", "-startedAt puts the empty one last, so list('-startedAt', 1) finds a real session");
    assert.equal(order(undefined), "bna", "no sort = insertion order");
});

test("limit and skip, positional and paged forms", () => {
    const s = fresh();
    s.call("Song", "bulkCreate", [[1, 2, 3, 4, 5].map((n) => ({ title: `t${n}`, duration: n }))]);
    const titles = (rows) => rows.map((r) => r.title).join(",");
    assert.equal(titles(s.call("Song", "list", ["duration", 2])), "t1,t2");
    assert.equal(titles(s.call("Song", "list", ["duration", 2, 2])), "t3,t4");
    assert.equal(titles(s.call("Song", "list", ["duration", undefined, 3])), "t4,t5");
    const page = s.call("Song", "filter", [{}, { sort: "-duration", limit: 2 }]);
    assert.deepEqual(Object.keys(page).sort(), ["items", "next_cursor"]);
    assert.equal(titles(page.items), "t5,t4");
    assert.equal(titles(s.call("Song", "list", [{ sort: "duration", limit: 1, skip: 1 }]).items), "t2");
});

test("bulkUpdate is atomic", () => {
    const s = fresh();
    const [a, b] = s.call("ServiceItem", "bulkCreate", [[{ title: "a", order: 1 }, { title: "b", order: 2 }]]);
    s.call("ServiceItem", "bulkUpdate", [[{ id: a.id, order: 2 }, { id: b.id, order: 1 }]]);
    assert.equal(s.call("ServiceItem", "get", [a.id]).order, 2);
    assert.throws(() => s.call("ServiceItem", "bulkUpdate", [[{ id: a.id, order: 9 }, { id: "missing", order: 9 }]]), { status: 404 });
    assert.equal(s.call("ServiceItem", "get", [a.id]).order, 2, "first update rolled back");
});

test("delete returns success and is quiet for missing ids", () => {
    const s = fresh();
    const a = s.call("Song", "create", [{ title: "A" }]);
    assert.deepEqual(s.call("Song", "delete", [a.id]), { success: true });
    assert.deepEqual(s.call("Song", "delete", [a.id]), { success: true });
    assert.equal(s.call("Song", "list", []).length, 0);
});

// DEZ-173: a caller with no id was told "success" and said "excluída" over a row still there.
test("delete with no id at all is refused, never a quiet success", () => {
    const s = fresh();
    s.call("BibleSchoolClass", "create", [{ name: "Jovens" }]);
    for (const id of [undefined, null, ""]) assert.throws(() => s.call("BibleSchoolClass", "delete", [id]), { status: 400 }, String(id));
    assert.equal(s.call("BibleSchoolClass", "list", []).length, 1);
});

test("change events: create, update, delete carry the whole row", () => {
    const s = fresh();
    const events = [];
    const off = s.onChange((e) => events.push(e));
    const row = s.call("LyricSync", "create", [{ song_title: "A", timestamp: 1 }]);
    s.call("LyricSync", "update", [row.id, { slide_index: 3 }]);
    s.call("LyricSync", "delete", [row.id]);
    s.call("LyricSync", "delete", [row.id]);
    assert.deepEqual(events.map((e) => e.type), ["create", "update", "delete"]);
    assert.equal(events[1].data.slide_index, 3);
    assert.equal(events[2].data.song_title, "A", "delete carries the old row");
    assert.ok(events.every((e) => e.entity === "LyricSync" && e.id === row.id && e.timestamp));
    off();
    s.call("LyricSync", "create", [{ timestamp: 2 }]);
    assert.equal(events.length, 3);
});

test("bulk events fire only after the transaction commits", () => {
    const s = fresh();
    const events = [];
    s.onChange((e) => events.push(e));
    const [a] = s.call("Song", "bulkCreate", [[{ title: "a" }]]);
    events.length = 0;
    assert.throws(() => s.call("Song", "bulkUpdate", [[{ id: a.id, title: "z" }, { id: "missing" }]]));
    assert.equal(events.length, 0);
});

test("the local profile exists with the KERYX palette and can be updated", () => {
    const s = fresh();
    const me = s.call("User", "get", [PROFILE_ID]);
    assert.equal(me.primary_color, "#7d8470");
    assert.equal(me.full_name, "Operador");
    assert.equal(s.call("User", "update", [PROFILE_ID, { logo_url: "x" }]).logo_url, "x");
});

test("importRows keeps ids and timestamps, replaces on re-run, emits nothing", () => {
    const s = fresh();
    const events = [];
    s.onChange((e) => events.push(e));
    const rows = [{ id: "65f0c0ffee", title: "Old", created_date: "2025-03-01T10:00:00.000000", updated_date: "2025-03-02T10:00:00Z" }];
    assert.equal(s.importRows("Song", rows), 1);
    s.importRows("Song", [{ ...rows[0], title: "Older" }]);
    const song = s.call("Song", "get", ["65f0c0ffee"]);
    assert.equal(song.title, "Older");
    assert.equal(song.created_date, new Date("2025-03-01T10:00:00.000000").toISOString());
    assert.equal(s.call("Song", "list", []).length, 1);
    assert.equal(events.length, 0);
});

test("every entity is either synced or local, never both", () => {
    const { SYNC_ENTITIES, LOCAL_ENTITIES, LOCAL_USER_FIELDS } = require("./syncScope.cjs");
    for (const name of Object.keys(schema.entities)) {
        assert.ok(SYNC_ENTITIES.has(name) !== LOCAL_ENTITIES.has(name), `${name}: add it to SYNC_ENTITIES or LOCAL_ENTITIES in syncScope.cjs`);
    }
    for (const name of [...SYNC_ENTITIES, ...LOCAL_ENTITIES]) assert.ok(schema.entities[name], `${name} is not an entity`);
    for (const field of LOCAL_USER_FIELDS) assert.ok(schema.entities.User.columns[field], `User.${field} does not exist`);
});

test("syncRow: local entities stay, the profile travels without this computer's fields", () => {
    const { syncRow } = require("./syncScope.cjs");
    assert.equal(syncRow("OutputPref", { id: "x" }), null);
    assert.equal(syncRow("BibleVerse", { id: "x" }), null);
    const song = { id: "s", title: "A" };
    assert.deepEqual(syncRow("Song", song), song);
    assert.notEqual(syncRow("Song", song), song, "a copy");
    const me = syncRow("User", { id: PROFILE_ID, logo_url: "l", church_name: "Gerar", full_name: "Ana", prefs_version: 2, console_density: "compact" });
    assert.deepEqual(me, { id: PROFILE_ID, logo_url: "l", church_name: "Gerar" });
});

test("deleting a synced row leaves a tombstone; local entities leave none", () => {
    const s = fresh();
    const a = s.call("Song", "create", [{ title: "A" }]);
    const pref = s.call("OutputPref", "create", [{ page: "/Projection" }]);
    s.call("Song", "delete", [a.id]);
    s.call("Song", "delete", [a.id]);
    s.call("OutputPref", "delete", [pref.id]);
    s.call("Song", "delete", ["never-existed"]);
    const marks = s.tombstones();
    assert.equal(marks.length, 1);
    assert.equal(marks[0].entity, "Song");
    assert.equal(marks[0].id, a.id);
    assert.ok(Date.parse(marks[0].deleted_at) >= Date.parse(a.created_date));
});

test("tombstones: since filters, a row back clears its mark, prune forgets old ones", () => {
    const s = fresh();
    const [a, b] = s.call("Song", "bulkCreate", [[{ title: "A" }, { title: "B" }]]);
    s.call("Song", "delete", [a.id]);
    const first = s.tombstones()[0].deleted_at;
    s.call("Song", "delete", [b.id]);
    assert.equal(s.tombstones().length, 2);
    assert.ok(s.tombstones(first).every((m) => m.deleted_at > first));
    s.importRows("Song", [{ ...a }]);
    assert.deepEqual(s.tombstones().map((m) => m.id), [b.id], "restored row is no longer deleted");
    assert.equal(s.pruneTombstones("2000-01-01"), 0);
    assert.equal(s.pruneTombstones(new Date(Date.now() + 60_000)), 1);
    assert.equal(s.tombstones().length, 0);
    assert.throws(() => s.pruneTombstones("nope"), { status: 400 });
});

const tick = () => new Promise((resolve) => setTimeout(resolve, 5));
// Carries what `from` recorded after `cursor` to `to`; returns the new cursor.
const carry = (from, to, cursor = 0) => {
    const changes = from.outbox(cursor);
    to.applyRemote(changes);
    return changes.length ? changes[changes.length - 1].seq : cursor;
};

test("the computer's id is made once and kept in the database", () => {
    const fs = require("node:fs");
    const os = require("node:os");
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "keryx-")), "t.db");
    const first = createStore({ file, schema, log: () => {} });
    const id = first.pcId;
    first.close();
    const again = createStore({ file, schema, log: () => {} });
    assert.match(id, /^[0-9a-f-]{36}$/);
    assert.equal(again.pcId, id);
    assert.notEqual(fresh().pcId, id, "another database, another computer");
    again.close();
});

test("outbox: every change to a synced entity, in order, nothing local", () => {
    const s = fresh();
    const a = s.call("Song", "create", [{ title: "A" }]);
    const [b] = s.call("Song", "bulkCreate", [[{ title: "B" }]]);
    s.call("Song", "update", [a.id, { title: "A2" }]);
    s.call("Song", "bulkUpdate", [[{ id: b.id, title: "B2" }]]);
    s.call("Song", "delete", [b.id]);
    s.call("OutputPref", "create", [{ page: "/Projection" }]);
    s.call("LiveSession", "create", [{ status: "active" }]);
    s.importRows("Song", [{ id: "imported", title: "I" }]);
    const out = s.outbox();
    assert.deepEqual(out.map((c) => `${c.op}:${c.row?.title ?? "-"}`), ["upsert:A", "upsert:B", "upsert:A2", "upsert:B2", "delete:-"]);
    assert.ok(out.every((c) => c.entity === "Song" && c.pc === s.pcId));
    assert.ok(out.every((c, i) => i === 0 || c.seq > out[i - 1].seq));
    assert.equal(out[2].at, s.call("Song", "get", [a.id]).updated_date, "an upsert is at the row's date");
    assert.equal(out[4].at, s.tombstones()[0].deleted_at, "a delete is at its tombstone's");
    assert.equal(out[4].row, null);
    assert.deepEqual(s.outbox(out[2].seq).map((c) => c.seq), [out[3].seq, out[4].seq]);
    assert.equal(s.outbox(0, 2).length, 2);
    assert.equal(s.pruneOutbox(out[2].seq), 3);
    assert.deepEqual(s.outbox().map((c) => c.seq), [out[3].seq, out[4].seq], "seq keeps counting");
    assert.throws(() => s.pruneOutbox("x"), { status: 400 });
});

test("outbox: the profile travels only when a church field changes, without this computer's fields", () => {
    const s = fresh();
    s.call("User", "update", [PROFILE_ID, { full_name: "Ana", console_density: "compact" }]);
    assert.equal(s.outbox().length, 0, "who operates and the density stay here");
    s.call("User", "update", [PROFILE_ID, { logo_url: "l" }]);
    const [change] = s.outbox();
    assert.equal(change.entity, "User");
    assert.equal(change.row.logo_url, "l");
    assert.equal(change.row.full_name, undefined);
    assert.equal(change.row.console_density, undefined);
});

test("applyRemote: takes newer changes, emits events, never echoes them", () => {
    const a = fresh();
    const b = fresh();
    const song = a.call("Song", "create", [{ title: "A", slides: [{ text: "v1" }], is_favorite: true }]);
    const events = [];
    b.onChange((e) => events.push(e));
    const result = b.applyRemote(a.outbox());
    assert.deepEqual(result, { applied: 1, skipped: 0, failed: 0 });
    const copy = b.call("Song", "get", [song.id]);
    assert.deepEqual(copy, song, "same id, timestamps and values");
    assert.deepEqual(events.map((e) => `${e.entity}:${e.type}:${e.id}`), [`Song:create:${song.id}`]);
    assert.equal(b.outbox().length, 0, "a remote change is not this computer's");
    assert.deepEqual(b.applyRemote(a.outbox()), { applied: 0, skipped: 1, failed: 0 }, "the same change twice");
    assert.deepEqual(a.applyRemote(a.outbox()), { applied: 0, skipped: 1, failed: 0 }, "our own changes");
    assert.deepEqual(b.applyRemote([
        { entity: "OutputPref", id: "x", op: "upsert", row: { id: "x" }, at: new Date().toISOString(), pc: "p" },
        { entity: "Nope", id: "x", op: "upsert", row: { id: "x" }, at: new Date().toISOString(), pc: "p" },
        { entity: "Song", id: "x", op: "rename", at: new Date().toISOString(), pc: "p" },
        { entity: "Song", id: "x", op: "upsert", row: { id: "x" }, at: "nope", pc: "p" },
        null,
    ]).skipped, 5);
    assert.equal(events.length, 1);
    assert.throws(() => b.applyRemote("x"), { status: 400 });
});

test("applyRemote: a change that fails half-way leaves nothing of itself, and the next ones apply", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "keryx-half-"));
    const file = path.join(dir, "keryx.db");
    const s = createStore({ file, schema, log: () => {} });
    const [edited, deleted] = s.call("Song", "bulkCreate", [[{ title: "Como estava" }, { title: "Fica" }]]);
    // The row is written before its version: this makes the second write fail.
    const other = new DatabaseSync(file);
    other.exec(`CREATE TRIGGER quebra BEFORE INSERT ON _version WHEN NEW.id IN ('${edited.id}', '${deleted.id}') BEGIN SELECT RAISE(ABORT, 'quebrou'); END`);
    const at = new Date(Date.now() + 1000).toISOString();
    const pc = "outro";
    const changes = [
        { entity: "Song", id: edited.id, op: "upsert", row: { id: edited.id, title: "Pela metade" }, at, pc },
        { entity: "Song", id: deleted.id, op: "delete", at, pc },
        { entity: "Song", id: "nova", op: "upsert", row: { id: "nova", title: "Depois delas" }, at, pc },
    ];
    assert.deepEqual(s.applyRemote(changes), { applied: 1, skipped: 0, failed: 2 });
    assert.deepEqual(s.call("Song", "list").map((x) => x.title).sort(), ["Como estava", "Depois delas", "Fica"]);
    assert.equal(s.tombstones().length, 0);
    other.exec("DROP TRIGGER quebra");
    other.close();
    assert.deepEqual(s.applyRemote(changes), { applied: 2, skipped: 1, failed: 0 }, "and they apply when nothing is in the way");
    s.close();
    fs.rmSync(dir, { recursive: true, force: true });
});

test("applyRemote: a tie on the date goes to the computer with the greater id", () => {
    const s = fresh();
    const song = s.call("Song", "create", [{ title: "here" }]);
    const at = song.updated_date;
    const lower = "0".repeat(8), higher = "~";
    assert.ok(lower < s.pcId && higher > s.pcId);
    s.applyRemote([{ entity: "Song", id: song.id, op: "upsert", row: { ...song, title: "lower" }, at, pc: lower }]);
    assert.equal(s.call("Song", "get", [song.id]).title, "here");
    s.applyRemote([{ entity: "Song", id: song.id, op: "upsert", row: { ...song, title: "higher" }, at, pc: higher }]);
    assert.equal(s.call("Song", "get", [song.id]).title, "higher");
    s.applyRemote([{ entity: "Song", id: song.id, op: "upsert", row: { ...song, title: "between" }, at, pc: s.pcId + "0" }]);
    assert.equal(s.call("Song", "get", [song.id]).title, "higher", "the tie is against the computer that made the row's version");
});

test("two computers converge: edits on both, older vs newer, delete vs later edit", async () => {
    const a = fresh();
    const b = fresh();
    let fromA = 0, fromB = 0;
    const exchange = () => {
        fromA = carry(a, b, fromA);
        fromB = carry(b, a, fromB);
    };
    const titles = (s) => s.call("Song", "list", ["title"]).map((r) => r.title).join(",");

    // Edits on both computers meet.
    const one = a.call("Song", "create", [{ title: "Um" }]);
    const two = b.call("Song", "create", [{ title: "Dois" }]);
    const three = a.call("Song", "create", [{ title: "Três" }]);
    exchange();
    assert.equal(titles(a), "Dois,Três,Um");
    assert.equal(titles(b), titles(a));

    // The same song edited on both: the later edit wins on both, whichever
    // arrives first.
    a.call("Song", "update", [one.id, { title: "Um (A)" }]);
    await tick();
    b.call("Song", "update", [one.id, { title: "Um (B)" }]);
    fromB = carry(b, a, fromB);
    fromA = carry(a, b, fromA);
    assert.equal(a.call("Song", "get", [one.id]).title, "Um (B)", "the older edit does not overwrite the newer");
    assert.equal(b.call("Song", "get", [one.id]).title, "Um (B)");

    // A delete, then a later edit elsewhere: the edit wins and the song is back.
    a.call("Song", "delete", [two.id]);
    await tick();
    b.call("Song", "update", [two.id, { title: "Dois (B)" }]);
    exchange();
    assert.equal(a.call("Song", "get", [two.id]).title, "Dois (B)");
    assert.equal(b.call("Song", "get", [two.id]).title, "Dois (B)");
    assert.equal(a.tombstones().length, 0, "the song exists again on A");

    // An edit, then a later delete elsewhere: the delete wins.
    b.call("Song", "update", [three.id, { title: "Três (B)" }]);
    await tick();
    a.call("Song", "delete", [three.id]);
    exchange();
    assert.throws(() => a.call("Song", "get", [three.id]), { status: 404 });
    assert.throws(() => b.call("Song", "get", [three.id]), { status: 404 });
    assert.deepEqual(b.tombstones().map((m) => m.id), [three.id]);

    // Nothing bounced back: each outbox holds only its own computer's edits.
    assert.ok(a.outbox().every((c) => c.pc === a.pcId));
    assert.ok(b.outbox().every((c) => c.pc === b.pcId));
    assert.equal(titles(a), titles(b));
});

test("two computers: the profile merges the church's fields and keeps each one's own", async () => {
    const a = fresh();
    const b = fresh();
    a.call("User", "update", [PROFILE_ID, { full_name: "Ana", console_density: "compact", logo_url: "logo-A", church_name: "Igreja" }]);
    await tick();
    b.call("User", "update", [PROFILE_ID, { full_name: "Bia", church_name: "Gerar" }]);
    await tick();
    // A's later local-only edit must not hide B's church edit from it.
    a.call("User", "update", [PROFILE_ID, { console_density: "comfortable" }]);
    const events = [];
    a.onChange((e) => events.push(e));
    carry(a, b);
    carry(b, a);
    const meA = a.call("User", "get", [PROFILE_ID]);
    const meB = b.call("User", "get", [PROFILE_ID]);
    assert.equal(meA.full_name, "Ana");
    assert.equal(meA.console_density, "comfortable");
    assert.equal(meB.full_name, "Bia");
    assert.notEqual(meB.console_density, "compact", "A's density never reaches B");
    assert.equal(meA.church_name, "Gerar", "B's newer edit of the field reaches A");
    assert.equal(meB.church_name, "Gerar", "A's older edit of it does not overwrite B's");
    assert.equal(meA.logo_url, "logo-A", "a field B never edited stays");
    assert.equal(meB.logo_url, "logo-A", "and reaches B");
    assert.deepEqual(events.map((e) => `${e.entity}:${e.type}`), ["User:update"]);
    assert.equal(a.outbox().filter((c) => c.entity === "User").length, 1, "nothing echoed");
    // A remote copy that carries local fields anyway leaves them alone.
    a.applyRemote([{ entity: "User", id: "other", op: "upsert", at: new Date(Date.now() + 1000).toISOString(), pc: "p",
        row: { id: "other", full_name: "Intruso", prefs_version: 99, church_name: "Nova" } }]);
    const after = a.call("User", "get", [PROFILE_ID]);
    assert.equal(after.full_name, "Ana");
    assert.notEqual(after.prefs_version, 99);
    assert.equal(after.church_name, "Nova");
    assert.equal(a.call("User", "list", []).length, 1, "still one profile");
    assert.equal(a.applyRemote([{ entity: "User", id: PROFILE_ID, op: "delete", at: new Date(Date.now() + 2000).toISOString(), pc: "p" }]).applied, 0);
});

test("schema upgrade adds new columns to an existing database", () => {
    const fs = require("node:fs");
    const os = require("node:os");
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "keryx-")), "t.db");
    const small = { entities: { User: schema.entities.User, Song: { table: "song", columns: { id: { type: "text" }, created_date: { type: "text" }, updated_date: { type: "text" }, title: { type: "text" } } } } };
    createStore({ file, schema: small, log: () => {} }).close();
    const s = createStore({ file, schema, log: () => {} });
    const row = s.call("Song", "create", [{ title: "A", slides: [{ text: "x" }] }]);
    assert.deepEqual(row.slides, [{ text: "x" }]);
    s.close();
});

test("meta: this database's own bookkeeping, JSON values, the computer's id not settable", () => {
    const s = fresh();
    assert.equal(s.getMeta("sync.state"), null);
    s.setMeta("sync.state", { folder: "G:/KERYX", cursors: { "a/changes-000001.jsonl": 120 } });
    assert.deepEqual(s.getMeta("sync.state"), { folder: "G:/KERYX", cursors: { "a/changes-000001.jsonl": 120 } });
    s.setMeta("sync.state", null);
    assert.equal(s.getMeta("sync.state"), null);
    assert.throws(() => s.setMeta("pc_id", "x"), { status: 400 });
    assert.equal(s.getMeta("pc_id"), null, "a plain string id is not JSON");
    assert.equal(s.outbox().length, 0, "nothing in the outbox");
});

test("each computer keeps its own Bíblia version and 2ª versão (mark 26 = B, DEZ-280)", () => {
    const me = (s) => s.call("User", "get", [PROFILE_ID]);
    const set = (s, patch) => s.call("User", "update", [PROFILE_ID, patch]);
    const culto = fresh();
    const home = fresh();
    for (const s of [culto, home]) s.setRecording(true);
    set(culto, { bible_version: "ARA", church_name: "Igreja" });
    // At home someone picks the NVI to read, and the KJA beside it.
    set(home, { bible_version: "NVI", bible_version_2: "KJA" });
    assert.deepEqual(home.outbox(), [], "nothing to send");
    set(home, { bible_version: "ACF", bible_verses_per_slide: "2" });
    assert.deepEqual(home.outbox().map((c) => Object.keys(c.row).sort()), [["bible_verses_per_slide", "id"]], "how a passage shows is still the church's");
    culto.applyRemote(home.outbox());
    assert.deepEqual([me(culto).bible_version, me(culto).bible_version_2, me(culto).bible_verses_per_slide], ["ARA", null, "2"]);
    // Joining the account sends everything here, never the version.
    home.snapshot();
    assert.ok(home.outbox().every((c) => !("bible_version" in c.row) && !("bible_version_2" in c.row)));
    // A computer still on an older KERYX sends its own: it stays out.
    const line = { entity: "User", id: PROFILE_ID, op: "upsert", at: new Date(Date.now() + 60_000).toISOString(), pc: "0.2.39", row: { id: PROFILE_ID, bible_version: "NVI", bible_version_2: "AA", church_name: "Igreja Nova" } };
    culto.applyRemote([line]);
    assert.deepEqual([me(culto).bible_version, me(culto).bible_version_2, me(culto).church_name], ["ARA", null, "Igreja Nova"]);
});

test("the Bible question's answer is that computer's, and stays after it joins (DEZ-054, mark 26 = B)", async () => {
    const { versionAfterSetup } = await import("../../src/lib/console/bibleSetup.js");
    const { prefsOf } = await import("../../src/lib/prefs/schema.js");
    const me = (s) => s.call("User", "get", [PROFILE_ID]);
    const answer = (s) => { const u = me(s); const patch = versionAfterSetup(u, prefsOf(u).bible_version, ["ARA", "ARC"]); if (patch) s.call("User", "update", [PROFILE_ID, patch]); };
    const church = fresh();
    church.call("User", "update", [PROFILE_ID, { bible_version: "NAA", church_name: "Igreja" }]);
    // Answered before the join…
    const before = fresh();
    answer(before);
    assert.equal(prefsOf(me(before)).bible_version, "ARA");
    before.snapshot();
    church.applyRemote(before.outbox());
    assert.equal(me(church).bible_version, "NAA");
    assert.ok(!me(church).bible_version_here, "one computer's answer stays on it");
    // …it is still this computer's once the church's preferences come.
    church.snapshot();
    before.applyRemote(church.outbox());
    assert.equal(me(before).church_name, "Igreja");
    assert.equal(prefsOf(me(before)).bible_version, "ARA");
    // Answered after the join: the church has none to give.
    const after = fresh();
    after.applyRemote(church.outbox());
    after.setRecording(true);
    answer(after);
    church.applyRemote(after.outbox());
    assert.equal(me(church).bible_version, "NAA");
    assert.equal(prefsOf(me(after)).bible_version, "ARA");
    // The version picked by hand here wins over the answer, as before.
    after.call("User", "update", [PROFILE_ID, { bible_version: "NVI" }]);
    answer(after);
    assert.equal(prefsOf(me(after)).bible_version, "NVI");
});

test("snapshot: joining sends everything here, merging with what the others have", async () => {
    const a = fresh();
    const b = fresh();
    // Rows from before the outbox existed (an old install, the Base44 import).
    a.importRows("Song", [
        { id: "velha", title: "Velha", created_date: "2024-01-01T00:00:00.000Z", updated_date: "2024-01-01T00:00:00.000Z" },
        { id: "comum", title: "Comum (A)", created_date: "2024-01-01T00:00:00.000Z", updated_date: "2024-02-01T00:00:00.000Z" },
    ]);
    const gone = a.call("Song", "create", [{ title: "Apagada" }]);
    a.call("Song", "delete", [gone.id]);
    a.call("User", "update", [PROFILE_ID, { church_name: "Igreja Gerar", console_density: "compact" }]);
    assert.ok(a.outbox().length > 0);

    const n = a.snapshot();
    const out = a.outbox();
    assert.equal(out.length, n);
    const songs = out.filter((c) => c.entity === "Song");
    assert.deepEqual(songs.filter((c) => c.op === "upsert").map((c) => c.id).sort(), ["comum", "velha"]);
    assert.equal(songs.find((c) => c.id === "velha").at, "2024-01-01T00:00:00.000Z", "a row goes at its own version");
    assert.deepEqual(songs.filter((c) => c.op === "delete").map((c) => c.id), [gone.id], "and a delete at its tombstone's");
    const profile = out.filter((c) => c.entity === "User");
    assert.equal(profile.length, 1);
    assert.deepEqual(profile[0].row, { id: PROFILE_ID, church_name: "Igreja Gerar" }, "only what the church set; nothing of this computer's, no factory colours");

    // B had its own songs, and a later edit of the same row (a backup both had).
    b.call("Song", "create", [{ title: "Só de B" }]);
    b.importRows("Song", [{ id: "comum", title: "Comum (B)", created_date: "2024-01-01T00:00:00.000Z", updated_date: "2025-05-01T00:00:00.000Z" }]);
    b.applyRemote(a.outbox());
    const titles = (s) => s.call("Song", "list", []).map((r) => r.title).sort();
    assert.deepEqual(titles(b), ["Comum (B)", "Só de B", "Velha"], "both sets; the later edit of a shared row stays");

    // B's join: a fresh profile sends none of its defaults over A's (only
    // what it got from A, at A's version).
    assert.equal(b.snapshot() >= 2, true);
    assert.deepEqual(b.outbox().filter((c) => c.entity === "User").map((c) => Object.keys(c.row).sort()), [["church_name", "id"]]);
    a.applyRemote(b.outbox());
    assert.deepEqual(titles(a), ["Comum (B)", "Só de B", "Velha"]);
    assert.equal(a.call("User", "get", [PROFILE_ID]).church_name, "Igreja Gerar");
    assert.equal(a.tombstones().length, 1, "the delete stays a delete");
});

test("snapshot with bump: the rows here win everywhere (a backup restored for every computer)", async () => {
    const a = fresh();
    const b = fresh();
    a.importRows("Song", [{ id: "s", title: "Do backup", created_date: "2024-01-01T00:00:00.000Z", updated_date: "2024-01-01T00:00:00.000Z" }]);
    b.importRows("Song", [{ id: "s", title: "Editada depois", created_date: "2024-01-01T00:00:00.000Z", updated_date: "2025-01-01T00:00:00.000Z" }]);
    a.snapshot();
    b.applyRemote(a.outbox());
    assert.equal(b.call("Song", "get", ["s"]).title, "Editada depois", "without bump the newer copy wins");
    await tick();
    a.snapshot({ bump: true });
    assert.ok(a.outbox().find((c) => c.id === "s").at > "2025-01-01", "sent as an edit made now");
    b.applyRemote(a.outbox());
    assert.equal(b.call("Song", "get", ["s"]).title, "Do backup");
    assert.equal(a.snapshot(), a.outbox().length, "a second snapshot replaces the first");
});

test("adoptFrom: only the rows the replaced database had and this one lacks, as they were", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "keryx-adopt-"));
    const file = path.join(dir, "keryx.db");
    const before = createStore({ file, schema, log: () => {} });
    const old = before.call("Song", "create", [{ title: "Editada hoje" }]);
    const late = before.call("Song", "create", [{ title: "Criada hoje" }]);
    const removed = before.call("Song", "create", [{ title: "Apagada no backup" }]);
    before.call("User", "update", ["local", { church_name: "Nome de hoje" }]);
    before.close();
    await tick();

    const s = fresh();
    s.importRows("Song", [{ ...old, title: "Do backup" }, removed]);
    s.call("Song", "delete", [removed.id]);
    s.pruneOutbox(Number.MAX_SAFE_INTEGER);
    assert.equal(s.adoptFrom(file), 1);
    assert.deepEqual(s.call("Song", "list").map((x) => x.title).sort(), ["Criada hoje", "Do backup"]);
    assert.equal(s.call("Song", "get", [late.id]).updated_date, late.updated_date, "its own date, so a newer edit elsewhere still wins");
    assert.notEqual(s.call("User", "get", ["local"]).church_name, "Nome de hoje", "the profile is the backup's");
    assert.deepEqual(s.outbox().map((c) => [c.id, c.op, c.at]), [[late.id, "upsert", late.updated_date]]);
    assert.equal(s.adoptFrom(file), 0, "once");
    s.close();
    fs.rmSync(dir, { recursive: true, force: true });
});

test("adoptFrom: each column keeps the version it had there, and the windows hear of the rows", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "keryx-adopt-"));
    const file = path.join(dir, "keryx.db");
    const before = createStore({ file, schema: olderSchema({ withoutField: ["Media", "takes"] }), log: () => {} });
    const at = (min) => new Date(Date.now() - min * 60_000).toISOString();
    const [made, between] = [at(30), at(20)];
    before.applyRemote([{ entity: "Media", id: "m1", op: "upsert", row: { id: "m1", title: "VID_2026", type: "video", file_url: "keryx-media://a.mp4", created_date: made }, at: made, pc: "other" }]);
    before.call("Media", "update", ["m1", { thumbnail_url: "keryx-media://still.webp" }]);
    const still = before.outbox().at(-1);
    before.close();

    const s = fresh();
    const heard = [];
    s.onChange((e) => heard.push([e.entity, e.type, e.id, e.data.title]));
    assert.equal(s.adoptFrom(file), 1);
    assert.deepEqual(heard, [["Media", "create", "m1", "VID_2026"]]);
    assert.equal(s.call("Media", "get", ["m1"]).updated_date, made, "the still is no edit of the row");
    const [line] = s.outbox();
    assert.equal(line.at, still.at, "an older KERYX compares the line's date alone");
    assert.deepEqual([line.versions.row, line.versions.fields.thumbnail_url, line.versions.fields.takes, line.versions.fields.title], [[made, "other"], [still.at, still.pc], ["", ""], undefined]);
    // What was edited elsewhere between the two still wins over the row, not over the still.
    s.applyRemote([{ entity: "Media", id: "m1", op: "upsert", row: { id: "m1", title: "Testemunho da Ana", type: "video", file_url: "keryx-media://a.mp4", thumbnail_url: null, takes: [{ id: "t" }] }, at: between, pc: "third" }]);
    const row = s.call("Media", "get", ["m1"]);
    assert.deepEqual([row.title, row.thumbnail_url, row.takes], ["Testemunho da Ana", "keryx-media://still.webp", [{ id: "t" }]]);
    s.close();
    fs.rmSync(dir, { recursive: true, force: true });
});

test("adoptFrom: what was read from the row's earlier file comes along, here and in the line it sends (EXT-005)", async () => {
    const { OWN_DATE_FIELDS } = require("./syncScope.cjs");
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "keryx-adopt-"));
    const file = path.join(dir, "keryx.db");
    const before = createStore({ file, schema, log: () => {} });
    const { id } = before.call("Media", "create", [{ title: "Playback", type: "video", file_url: "keryx-media://a.mp4" }]);
    before.call("Media", "update", [id, { thumbnail_url: "keryx-media://a.webp" }]);
    const [first] = before.outbox();
    before.call("Media", "update", [id, { file_url: "keryx-media://b.mp4", thumbnail_url: "" }]);
    before.close();

    const s = fresh();
    assert.equal(s.adoptFrom(file), 1);
    const other = fresh();
    other.applyRemote(s.outbox());
    // Another computer, still with the first file and no still of it, renames the row later.
    const at = new Date(Date.now() + 60_000).toISOString();
    const late = { ...first, seq: 9, pc: "other", at, row: { ...first.row, title: "Playback em G" }, versions: { row: [at, "other"], fields: Object.fromEntries(OWN_DATE_FIELDS.Media.map((f) => [f, [first.at, first.pc]])) } };
    for (const computer of [s, other]) {
        computer.applyRemote([late]);
        const row = computer.call("Media", "get", [id]);
        assert.deepEqual([row.title, row.file_url, row.thumbnail_url], ["Playback em G", "keryx-media://a.mp4", "keryx-media://a.webp"]);
    }
    s.close();
    other.close();
    fs.rmSync(dir, { recursive: true, force: true });
});

test("parkedRows: one entry per row, whatever fields of it wait, and none for a row that is not here", () => {
    const { take_id, requested_by, ...columns } = schema.entities.ServiceItem.columns;
    assert.ok(take_id && requested_by);
    const s = createStore({ file: ":memory:", schema: { entities: { ...schema.entities, ServiceItem: { ...schema.entities.ServiceItem, columns } } }, log: () => {} });
    const at = new Date().toISOString();
    const item = (id) => ({ entity: "ServiceItem", id, op: "upsert", row: { id, title: "Hino", take_id: "a", requested_by: "Ana" }, at, pc: "newer" });
    s.applyRemote([item("i1"), item("i2"), { entity: "Novidade", id: "n1", op: "upsert", row: { id: "n1", file_url: "keryx-media://n.mp4" }, at, pc: "newer" }]);
    s.call("ServiceItem", "delete", ["i2"]);
    assert.equal(s.parkedCount(), 5);
    assert.deepEqual(s.parkedRows(), [{ requested_by: "Ana", take_id: "a" }, { id: "n1", file_url: "keryx-media://n.mp4" }]);
    s.close();
});

test("recording: while this computer does not sync nothing goes to the outbox; versions are kept", async () => {
    const s = fresh();
    s.setRecording(false);
    assert.equal(s.isRecording(), false);
    const song = s.call("Song", "create", [{ title: "Sem sincronização" }]);
    s.call("Song", "update", [song.id, { title: "Ainda sem" }]);
    s.call("User", "update", [PROFILE_ID, { church_name: "Gerar" }]);
    assert.equal(s.outbox().length, 0);
    // Joining sends it all anyway, at the versions kept meanwhile.
    s.setRecording(true);
    s.snapshot();
    const out = s.outbox();
    assert.ok(out.some((c) => c.id === song.id && c.row.title === "Ainda sem"));
    assert.deepEqual(out.find((c) => c.entity === "User").row, { id: PROFILE_ID, church_name: "Gerar" });
    await tick();
    s.call("Song", "update", [song.id, { title: "Agora sim" }]);
    assert.equal(s.outbox().at(-1).row.title, "Agora sim");
});

// A database opened by an older KERYX: the same schema without what came later.
function olderSchema({ withoutEntity, withoutField }) {
    const entities = { ...schema.entities };
    if (withoutEntity) delete entities[withoutEntity];
    if (withoutField) {
        const [entity, field] = withoutField;
        const columns = Object.fromEntries(Object.entries(entities[entity].columns).filter(([k]) => k !== field));
        entities[entity] = { ...entities[entity], columns };
    }
    return { entities };
}

test("a newer version's entity is kept, never lost, and applied once this computer is updated", () => {
    const fs = require("node:fs");
    const os = require("node:os");
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "keryx-")), "old.db");
    const old = createStore({ file, schema: olderSchema({ withoutEntity: "TimerPreset" }), log: () => {} });
    const at = new Date().toISOString();
    const change = { entity: "TimerPreset", id: "t1", op: "upsert", row: { id: "t1", minutes: 40 }, at, pc: "newer" };
    assert.deepEqual(old.applyRemote([change, { entity: "not an entity", id: "x", op: "upsert", row: {}, at, pc: "newer" }]), { applied: 0, skipped: 2, failed: 0 });
    assert.equal(old.parkedCount(), 1);
    old.close();
    const updated = createStore({ file, schema, log: () => {} });
    assert.equal(updated.call("TimerPreset", "get", ["t1"]).minutes, 40);
    assert.equal(updated.parkedCount(), 0);
    assert.equal(updated.outbox().length, 0, "what came from elsewhere is not this computer's");
    updated.close();
});

test("a newer version's fields: kept by the older computer, never erased by its edits, filled in after its update", () => {
    const fs = require("node:fs");
    const os = require("node:os");
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "keryx-")), "old.db");
    const newer = fresh();
    const old = createStore({ file, schema: olderSchema({ withoutField: ["Song", "lines_per_slide"] }), log: () => {} });
    const song = newer.call("Song", "create", [{ title: "Hino", lines_per_slide: 2 }]);
    old.applyRemote(newer.outbox());
    assert.equal(old.call("Song", "get", [song.id]).title, "Hino");
    assert.equal(old.parkedCount(), 1);

    // The older computer edits the song: its line does not carry the field,
    // and the newer computer keeps it. The edit comes a millisecond later at
    // least: in the same one, last-edit-wins breaks the tie by the computers'
    // random ids, and half the fast runs (CI) kept the newer's title.
    for (const t = Date.now(); Date.now() === t;) { /* the next millisecond */ }
    old.call("Song", "update", [song.id, { title: "Hino (editado)" }]);
    newer.applyRemote(old.outbox());
    const there = newer.call("Song", "get", [song.id]);
    assert.equal(there.title, "Hino (editado)");
    assert.equal(there.lines_per_slide, 2, "an older computer never erases what it cannot see");
    old.close();

    const updated = createStore({ file, schema, log: () => {} });
    const here = updated.call("Song", "get", [song.id]);
    assert.equal(here.title, "Hino (editado)");
    assert.equal(here.lines_per_slide, 2, "filled in once the version knows the field");
    assert.equal(updated.parkedCount(), 0);
    updated.close();
});

test("timeline updates commit together or roll back on a concurrent change", () => {
    const store = fresh();
    const media = store.call("Media", "create", [{ title: "Arquivo", type: "video" }]);
    const song = store.call("Song", "create", [{ title: "Letra" }]);
    const events = [];
    store.onChange((event) => events.push(event));
    const file = { entity: "Media", id: media.id, stamp: media.updated_date, patch: { start_at: 4 } };
    const lyric = { entity: "Song", id: song.id, stamp: song.updated_date, patch: { start_at: 4, playback_mode: "sound" } };
    assert.throws(() => store.call("Media", "saveTimeline", [[file, { ...lyric, stamp: "old" }]]), /mudou/);
    assert.deepEqual(store.call("Media", "get", [media.id]), media);
    assert.equal(events.length, 0);
    const saved = store.call("Media", "saveTimeline", [[file, lyric]]);
    assert.equal(events.length, 2);
    assert.deepEqual(saved.map(({ data }) => data.start_at), ["4", "4"]);
    assert.equal(saved[1].data.playback_mode, "sound");
});

test("timeline accepts automatic poster updates and rejects conflicting cuts", () => {
    const store = fresh();
    const media = store.call("Media", "create", [{ title: "Teste", type: "video", file_url: "clip.webm" }]);
    const edit = { entity: "Media", id: media.id, stamp: "previous", expected: media, patch: { end_at: 12 } };
    store.call("Media", "update", [media.id, { thumbnail_url: "clip.jpg" }]);
    const [saved] = store.call("Media", "saveTimeline", [[edit]]);
    assert.equal(saved.data.thumbnail_url, "clip.jpg");
    assert.equal(saved.data.end_at, "12");
    assert.throws(() => store.call("Media", "saveTimeline", [[edit]]), /mudou/);
});

test("Localizar…: everything that named the lost file names the one found, in one go (DEZ-378)", () => {
    const store = fresh();
    const from = "keryx-media://campanha.mp4";
    const to = "keryx-media://achado.mp4";
    const add = (entity, data) => store.call(entity, "create", [data]).id;
    const get = (entity, id) => store.call(entity, "get", [id]);
    const media = add("Media", { title: "Campanha", type: "video", file_url: from, thumbnail_url: "keryx-media://still.webp", video_codec: "hevc" });
    // A copy brought to the backgrounds, and a playback with the file among its versions.
    const copy = add("Media", { title: "Campanha", type: "video", category: "background", file_url: from, thumbnail_url: "keryx-media://still.webp", video_codec: "hevc", duration: 30 });
    const takes = add("Media", { title: "Playback", type: "video", file_url: "keryx-media://g.mp4", take_id: "g", takes: [{ id: "g", key: "G", file_url: "keryx-media://g.mp4", title: "Santo G" }, { id: "a", key: "A", file_url: from, title: "Campanha" }] });
    const song = add("Song", { title: "Hino", audio_url: from, lyrics: `Uma letra que diz ${from}` });
    const notice = add("CommunicationVideo", { title: "Campanha", type: "announcement", background_video: from, files: [{ url: from, name: "x" }] });
    const material = add("BibleMaterial", { title: "Lição", type: "video", video_url: from });
    const theme = add("ProjectionTheme", { name: "Domingo", background: { kind: "video", value: from, dim: 0.4 } });
    const service = add("Service", { title: "Culto", background: { kind: "video", value: from } });
    const template = add("ServiceTemplate", { name: "Domingo", background: { kind: "video", value: from } });
    const pref = add("BackgroundPref", { source: from, dim_pct: 20 });
    const output = add("OutputPref", { name: "/Projection", design: { elements: [{ id: "i", type: "image", props: { url: from } }], background: null } });
    const other = add("ProjectionTheme", { name: "Outro", background: { kind: "video", value: "keryx-media://outro.mp4" } });
    store.call("User", "update", [PROFILE_ID, { default_background: { kind: "video", value: from }, logo_url: "keryx-media://logo.png" }]);
    const was = get("ProjectionTheme", other);
    const events = [];
    store.onChange((e) => events.push(`${e.entity}.${e.type}`));

    const patch = { file_url: to, thumbnail_url: "", video_codec: "h264", video_bit_depth: 8, video_chroma: "4:2:0" };
    const { row, moved } = store.call("Media", "relocate", [media, patch, { from, to }]);
    assert.equal(row.file_url, to);
    assert.equal(row.video_codec, "h264");
    assert.deepEqual(moved, { BackgroundPref: 1, BibleMaterial: 1, CommunicationVideo: 1, Media: 2, OutputPref: 1, ProjectionTheme: 1, Service: 1, ServiceTemplate: 1, Song: 1, User: 1 });
    const back = get("Media", copy);
    assert.deepEqual([back.file_url, back.thumbnail_url, back.video_codec, back.duration], [to, "", null, 30], "its still and its codec were the lost file's");
    assert.deepEqual(get("Media", takes).takes, [{ id: "g", key: "G", file_url: "keryx-media://g.mp4", title: "Santo G" }, { id: "a", key: "A", file_url: to }], "the lost file's name goes with it (DEZ-154)");
    assert.equal(get("Media", takes).file_url, "keryx-media://g.mp4");
    assert.equal(get("Song", song).audio_url, to);
    assert.equal(get("Song", song).lyrics, `Uma letra que diz ${from}`, "only an address is one");
    assert.deepEqual([get("CommunicationVideo", notice).background_video, get("CommunicationVideo", notice).files[0].url], [to, to]);
    assert.equal(get("BibleMaterial", material).video_url, to);
    assert.deepEqual(get("ProjectionTheme", theme).background, { kind: "video", value: to, dim: 0.4 });
    assert.equal(get("Service", service).background.value, to);
    assert.equal(get("ServiceTemplate", template).background.value, to);
    assert.equal(get("BackgroundPref", pref).source, to);
    assert.equal(get("OutputPref", output).design.elements[0].props.url, to);
    const me = get("User", PROFILE_ID);
    assert.deepEqual([me.default_background.value, me.logo_url], [to, "keryx-media://logo.png"]);
    assert.deepEqual(get("ProjectionTheme", other), was, "a row that never named it is not written");
    assert.equal(events.length, 12, "each window hears of every row");
    // The other computers of the church too, but for what stays on each one.
    const sent = store.outbox().slice(-events.length + 1).map((c) => c.entity);
    assert.ok(["CommunicationVideo", "ProjectionTheme", "Service", "User"].every((e) => sent.includes(e)) && !sent.includes("OutputPref"));

    // All of it or nothing.
    assert.throws(() => store.call("Media", "relocate", ["nobody", { file_url: "keryx-media://z.mp4" }, { from: to, to: "keryx-media://z.mp4" }]), /não encontrado/);
    assert.equal(get("Song", song).audio_url, to);
    assert.deepEqual(store.call("Media", "relocate", [media, { title: "Vídeo" }, { from: "", to }]).moved, {}, "an empty address is in every row: it moves none");
});

test("Localizar… that fails in the middle writes none of its rows (DEZ-446)", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "keryx-locate-"));
    const file = path.join(dir, "keryx.db");
    const store = createStore({ file, schema, log: () => {} });
    const from = "keryx-media://g.mp3";
    const media = store.call("Media", "create", [{ title: "Santo", type: "audio", file_url: from }]);
    const song = store.call("Song", "create", [{ title: "Santo", audio_url: from }]);
    const other = new DatabaseSync(file);
    other.exec(`CREATE TRIGGER full BEFORE UPDATE ON "${schema.entities.Song.table}" BEGIN SELECT RAISE(ABORT, 'disco cheio'); END`);
    const sent = store.outbox().length;
    const heard = [];
    store.onChange((e) => heard.push(e));
    const locate = () => store.call("Media", "relocate", [media.id, { file_url: "keryx-media://b.mp3" }, { from, to: "keryx-media://b.mp3", stamp: media.updated_date }]);
    assert.throws(locate, /disco cheio/);
    assert.deepEqual([store.call("Media", "get", [media.id]).file_url, store.call("Song", "get", [song.id]).audio_url], [from, from]);
    assert.deepEqual([heard.length, store.outbox().length], [0, sent]);
    other.exec("DROP TRIGGER full");
    other.close();
    assert.deepEqual(locate().moved, { Song: 1 });
    assert.throws(locate, (err) => err.status === 409, "a row that changed since it was read");
    store.close();
    fs.rmSync(dir, { recursive: true, force: true });
});

test("Localizar… on a PDF that two rows of the Mídia have: the other one's pages were the lost file's too (DEZ-375)", () => {
    const store = fresh();
    const pdf = { title: "Estudo", type: "pdf", file_url: "keryx-media://a.pdf", pages: [{ url: "keryx-media://a-1.jpg", w: 1920, h: 1080 }] };
    const [one, two] = [pdf, pdf].map((row) => store.call("Media", "create", [row]).id);
    store.call("Media", "relocate", [one, { file_url: "keryx-media://b.pdf", pages: [] }, { from: pdf.file_url, to: "keryx-media://b.pdf" }]);
    const back = store.call("Media", "get", [two]);
    assert.deepEqual([back.file_url, back.pages], ["keryx-media://b.pdf", []]);
});

test("Localizar… and what was read from the lost file: it stays with that file on every computer, and comes back only with it (DEZ-378, EXT-005)", () => {
    const [a, b] = [fresh(), fresh()];
    const from = "keryx-media://perdido.mp4";
    const to = "keryx-media://achado.mp4";
    // The row located and its copy among the backgrounds, each with the lost file's still.
    const ids = ["Vídeo", "Fundo"].map((title) => a.call("Media", "create", [{ title, type: "video", file_url: from }]).id);
    for (const id of ids) a.call("Media", "update", [id, { thumbnail_url: "keryx-media://perdido.webp", video_codec: "hevc" }]);
    b.applyRemote(a.outbox());
    a.call("Media", "relocate", [ids[0], { file_url: to, thumbnail_url: "", video_codec: "h264" }, { from, to }]);
    const here = (s, id) => { const m = s.call("Media", "get", [id]); return [m.title, m.file_url, m.thumbnail_url || "", m.video_codec]; };
    b.applyRemote(a.outbox());
    for (const s of [a, b]) {
        assert.deepEqual(here(s, ids[0]), ["Vídeo", to, "", "h264"]);
        assert.deepEqual(here(s, ids[1]), ["Fundo", to, "", null], "the copy's still and codec were the lost file's");
    }
    // An edit made later on a copy that had not heard of the new file brings the lost one back, with its own still.
    const at = new Date(Date.now() + 60_000).toISOString();
    const first = a.outbox().find((l) => l.id === ids[1]);
    const late = { ...first, seq: 9, pc: "other", at, row: { ...first.row, title: "Fundo novo" }, versions: { row: [at, "other"], fields: { thumbnail_url: [first.at, first.pc], video_codec: [first.at, first.pc] } } };
    for (const s of [a, b]) {
        s.applyRemote([late]);
        assert.deepEqual(here(s, ids[1]), ["Fundo novo", from, "keryx-media://perdido.webp", "hevc"]);
        assert.deepEqual(here(s, ids[0]), ["Vídeo", to, "", "h264"]);
        s.close();
    }
});

// Separar versão, Juntar como versões and Tirar da mídia… (takeWrites.js):
// a stop between separate writes left one file in two places (DEZ-446).
test("one edit makes, changes and deletes rows of the Mídia and of what points at them, or nothing", () => {
    const store = fresh();
    const make = (entity, data) => store.call(entity, "create", [data]);
    const media = make("Media", { title: "Santo", type: "audio", file_url: "g.mp3" });
    const gone = make("Media", { title: "Santo A", type: "audio", file_url: "a.mp3" });
    const item = make("ServiceItem", { serviceId: "s", type: "AUDIO", title: "Santo A", contentId: gone.id });
    const model = make("ServiceTemplate", { name: "Domingo", items: [{ type: "AUDIO", contentId: gone.id }] });
    const asked = make("ServiceMessage", { serviceId: "s", kind: "pedido", mediaId: gone.id });
    const seen = [];
    const from = store.outbox().at(-1).seq;
    store.onChange((e) => seen.push([e.entity, e.type, e.id]));
    const at = (entity, row, more) => ({ entity, id: row.id, stamp: row.updated_date, ...more });
    const rows = [
        { entity: "Media", op: "create", id: "novo", patch: { title: "Santo B", type: "audio", file_url: "b.mp3" } },
        at("ServiceItem", item, { patch: { contentId: "novo" } }),
        at("ServiceTemplate", model, { patch: { items: [{ type: "AUDIO", contentId: "novo" }] } }),
        at("ServiceMessage", asked, { patch: { mediaId: "novo" } }),
        at("Media", gone, { op: "delete" }),
    ];
    const lists = () => ["Media", "ServiceItem", "ServiceTemplate", "ServiceMessage"].map((e) => store.call(e, "list", []));
    const before = lists();
    // Whatever fails, the last one included, nothing is written, told or sent.
    for (const last of [{ entity: "Media", id: "nenhum", stamp: "x", patch: { title: "x" } }, { ...rows[4], id: "nenhum" }, at("Media", media, { stamp: "old", op: "delete" }), { ...rows[0] }, { entity: "User", id: "local", patch: {} }, at("Media", media, { op: "drop", patch: {} })]) {
        assert.throws(() => store.call("Media", "saveTimeline", [[...rows, last]]));
        assert.deepEqual(lists(), before);
        assert.equal(seen.length, 0);
        assert.equal(store.outbox(from).length, 0);
    }
    assert.throws(() => store.call("Media", "saveTimeline", [[{ entity: "Media", op: "create", id: "", patch: { title: "sem id" } }]]));
    const saved = store.call("Media", "saveTimeline", [rows]);
    assert.equal(saved[0].data.id, "novo");
    assert.deepEqual(seen, [["Media", "create", "novo"], ["ServiceItem", "update", item.id], ["ServiceTemplate", "update", model.id], ["ServiceMessage", "update", asked.id], ["Media", "delete", gone.id]]);
    assert.deepEqual(store.outbox(from).map((c) => [c.entity, c.op]), [["Media", "upsert"], ["ServiceItem", "upsert"], ["ServiceTemplate", "upsert"], ["ServiceMessage", "upsert"], ["Media", "delete"]]);
    // The other computer ends with the same rows.
    const other = fresh();
    other.applyRemote(store.outbox());
    assert.deepEqual(other.call("Media", "list", ["title"]).map((m) => m.title), ["Santo", "Santo B"]);
    assert.equal(other.call("ServiceItem", "get", [item.id]).contentId, "novo");
    // A row deleted in the edit leaves what was read from its file, as one deleted alone does (EXT-005).
    const lines = ["saveTimeline", "delete"].map((op) => {
        const row = make("Media", { title: "Vídeo", type: "video", file_url: "v.mp4", video_codec: "h264" });
        store.call("Media", op, op === "delete" ? [row.id] : [[at("Media", row, { op: "delete" })]]);
        return store.outbox().at(-1).versions.read["v.mp4"].video_codec[0];
    });
    assert.deepEqual(lines, ["h264", "h264"]);
});

test("two computers that add at the same place of the Setlist show one order, unmoved by a later edit", async () => {
    const a = fresh();
    const b = fresh();
    const add = (s, title) => s.call("ServiceItem", "create", [{ serviceId: "culto", title, order: 3 }]);
    const first = add(a, "Ofertório");
    await tick();
    add(b, "Pregação");
    const order = (s) => s.call("ServiceItem", "filter", [{ serviceId: "culto" }, "order"]).map((r) => r.title);
    const fromA = carry(a, b);
    const fromB = carry(b, a);
    assert.deepEqual(order(a), ["Ofertório", "Pregação"], "the one added first comes first");
    assert.deepEqual(order(b), order(a), "on both computers");
    await tick();
    b.call("ServiceItem", "update", [first.id, { requested_by: "Ana" }]);
    carry(b, a, fromB);
    carry(a, b, fromA);
    assert.deepEqual(order(a), ["Ofertório", "Pregação"], "an edit moves nothing");
    assert.deepEqual(order(b), order(a));
    assert.deepEqual(a.call("ServiceItem", "filter", [{ serviceId: "culto" }, "-order"]).map((r) => r.title), ["Pregação", "Ofertório"]);
});

test("snapshot: a church preference cleared here goes as cleared, with recording off, waiting, or for a restore", async () => {
    const a = fresh();
    const b = fresh();
    const colour = { kind: "color", value: "#405060" };
    a.call("User", "update", [PROFILE_ID, { default_background: colour, text_theme_id: "t1" }]);
    carry(a, b);
    assert.deepEqual(b.call("User", "get", [PROFILE_ID]).default_background, colour);
    await tick();
    a.setRecording(false);
    a.call("User", "update", [PROFILE_ID, { default_background: null }]);
    a.setRecording(true);
    a.snapshot();
    b.applyRemote(a.outbox());
    assert.equal(b.call("User", "get", [PROFILE_ID]).default_background, null, "cleared before the join");
    // Still waiting in the outbox when a snapshot takes its place.
    await tick();
    a.call("User", "update", [PROFILE_ID, { text_theme_id: null }]);
    a.snapshot();
    b.applyRemote(a.outbox());
    assert.equal(b.call("User", "get", [PROFILE_ID]).text_theme_id, null);
    // A backup restored for everyone clears what it had cleared.
    await tick();
    b.call("User", "update", [PROFILE_ID, { default_background: colour }]);
    await tick();
    a.snapshot({ bump: true });
    b.applyRemote(a.outbox());
    assert.equal(b.call("User", "get", [PROFILE_ID]).default_background, null);
    const never = a.outbox().filter((c) => c.entity === "User").flatMap((c) => Object.keys(c.row));
    assert.equal(never.includes("alert_look"), false, "a field nobody ever set is not sent as empty");
});

test("a computer whose clock is behind still wins with what it edits after receiving the other's", () => {
    const logs = [];
    const slow = createStore({ file: ":memory:", schema, log: (m) => logs.push(m) });
    const fast = fresh();
    const hour = 3600_000;
    const real = Date;
    // The fast computer's clock is an hour ahead.
    const ahead = (fn) => {
        global.Date = class extends real {
            constructor(...a) { if (a.length) super(...a); else super(real.now() + hour); }
            static now() { return real.now() + hour; }
        };
        try { return fn(); } finally { global.Date = real; }
    };
    const song = ahead(() => fast.call("Song", "create", [{ title: "v1", artist: "x" }]));
    const other = ahead(() => fast.call("Song", "create", [{ title: "Sai" }]));
    ahead(() => fast.call("User", "update", [PROFILE_ID, { active_service_id: "fast", church_name: "F" }]));
    let fromFast = carry(fast, slow);
    let fromSlow = 0;
    const meet = () => { fromSlow = carry(slow, fast, fromSlow); fromFast = carry(fast, slow, fromFast); };

    const edited = slow.call("Song", "update", [song.id, { title: "corrigida" }]);
    assert.equal(slow.outbox().at(-1).at, edited.updated_date, "the row, its version and its line say one date");
    slow.call("Song", "delete", [other.id]);
    slow.call("User", "update", [PROFILE_ID, { active_service_id: "slow", song_themes: true, church_name: "S" }]);
    meet();
    assert.equal(fast.call("Song", "get", [song.id]).title, "corrigida");
    assert.equal(fast.call("Song", "filter", [{ id: other.id }]).length, 0, "a delete too");
    assert.equal(fast.call("User", "get", [PROFILE_ID]).active_service_id, "slow", "and each preference of one write");
    assert.equal(fast.call("User", "get", [PROFILE_ID]).church_name, "S");

    // The fast one then edits another field: the correction stays on both.
    ahead(() => fast.call("Song", "update", [song.id, { artist: "y" }]));
    meet();
    for (const s of [slow, fast]) assert.equal(s.call("Song", "get", [song.id]).title, "corrigida");
    // bulkUpdate and saveTimeline are edits like the others.
    slow.call("Song", "bulkUpdate", [[{ id: song.id, title: "em lote" }]]);
    meet();
    assert.equal(fast.call("Song", "get", [song.id]).title, "em lote");
    // A restore for everyone is an edit made now, of every row and field.
    ahead(() => fast.call("Song", "update", [song.id, { title: "do rápido" }]));
    ahead(() => fast.call("User", "update", [PROFILE_ID, { church_name: "F2" }]));
    fromFast = carry(fast, slow, fromFast);
    slow.importRows("Song", [{ ...slow.call("Song", "get", [song.id]), title: "do backup" }]);
    slow.snapshot({ bump: true });
    assert.equal(logs.filter((l) => l.includes(fast.pcId) && /relógio/.test(l)).length, 1, "the log says it once");
    const church = (s) => s.outbox().filter((c) => c.entity === "User" && "church_name" in c.row).at(-1);
    assert.ok(church(slow).at > church(fast).at, "past the version it replaces");
    fast.applyRemote(slow.outbox());
    assert.equal(fast.call("Song", "get", [song.id]).title, "do backup");
});

test("a clock that went back does not put this computer's new edits behind its own old ones", () => {
    const s = fresh();
    const song = s.call("Song", "create", [{ title: "A" }]);
    const real = Date;
    global.Date = class extends real {
        constructor(...a) { if (a.length) super(...a); else super("2016-01-01T00:00:00.000Z"); }
        static now() { return real.parse("2016-01-01T00:00:00.000Z"); }
    };
    let row;
    try { row = s.call("Song", "update", [song.id, { title: "B" }]); } finally { global.Date = real; }
    assert.ok(row.updated_date > song.updated_date);
    const other = fresh();
    other.applyRemote([s.outbox()[0]]);
    assert.equal(other.applyRemote([s.outbox()[1]]).applied, 1);
    assert.equal(other.call("Song", "get", [song.id]).title, "B");
});

// A .keryx package, a JSON or another computer can bring anything in a list
// column, and one row read the wrong way took the whole console down with no
// way back (DEZ-086, 261, 265, 266, 152): what is read is always a list.
test("a list column is read as a list whatever was written in it", () => {
    const s = fresh();
    const read = (entity, field, value) => { const row = s.call(entity, "create", [{ title: "A", name: "A", [field]: value }]); return s.call(entity, "get", [row.id])[field]; };
    for (const [entity, field] of [["Song", "slides"], ["Song", "line_starts"], ["Song", "repeat_starts"], ["CommunicationVideo", "files"], ["BibleMaterial", "slides"], ["BibleMaterial", "quiz_questions"], ["BibleMaterial", "quiz_options"], ["Media", "takes"], ["Media", "pages"], ["BibleSchoolClass", "students"]]) {
        for (const bad of ["texto", 5, true, { a: 1 }]) assert.equal(read(entity, field, bad), null, `${entity}.${field} ${JSON.stringify(bad)}`);
        assert.deepEqual(read(entity, field, []), []);
        assert.equal(read(entity, field, null), null);
    }
    // A list of objects holds objects only; a list of values is as written.
    assert.deepEqual(read("Song", "slides", [null, "Linha um", { text: "a" }, 3, ["x"]]), [{ text: "a" }]);
    assert.deepEqual(read("Media", "takes", [null, { id: "a", file_url: "x.mp3" }]), [{ id: "a", file_url: "x.mp3" }]);
    assert.deepEqual(read("Song", "line_starts", [1.5, null, 3]), [1.5, null, 3]);
    assert.deepEqual(read("Song", "repeat_starts", [{ of: 131.04, again: [139.2, null] }, null, { of: 5, again: "x" }]), [{ of: 131.04, again: [139.2, null] }, { of: 5 }]);
    assert.deepEqual(read("BibleMaterial", "quiz_options", ["a", "b"]), ["a", "b"]);
    assert.deepEqual(read("BibleMaterial", "quiz_options", ["a", { toString: 1 }, "c"]), ["a", null, "c"]);
});

test("inside a list each declared field is one value, or the list it should be", () => {
    const s = fresh();
    const song = s.call("Song", "create", [{ title: "A", slides: [{ text: { a: 1 }, label: ["x"], start: 2, extra: { ok: 1 } }, { text: "b", start: null }] }]);
    assert.deepEqual(song.slides, [{ start: 2, extra: { ok: 1 } }, { text: "b", start: null }]);
    const quiz = s.call("BibleMaterial", "create", [{ title: "Q", quiz_questions: [{ question: "Quem?", options: "Pedro" }, { question: "Onde?", options: ["a", "b"], correct: 1 }, { question: "O quê?", options: ["a", {}] }], slides: [{ text: "x", blanks: 3 }] }]);
    assert.deepEqual(quiz.quiz_questions, [{ question: "Quem?" }, { question: "Onde?", options: ["a", "b"], correct: 1 }, { question: "O quê?", options: ["a", null] }]);
    assert.deepEqual(quiz.slides, [{ text: "x" }]);
    const turma = s.call("BibleSchoolClass", "create", [{ name: "T", students: [{ name: "Ana", attendance: "sim" }, { name: "Bia", attendance: ["2026-12-20"] }] }]);
    assert.deepEqual(turma.students, [{ name: "Ana" }, { name: "Bia", attendance: ["2026-12-20"] }]);
});

// What the jsonc does not declare comes back whole: where a passage's verse
// numbers are, a list of pairs (src/lib/console/bibleVerses.js), among it.
test("a passage of the Setlist keeps its slides' marks and its second edition", () => {
    const s = fresh();
    const slides = [{ text: "28 Porque 29 Pois", label: "v. 28–29", marks: [[28, 0], [29, 10]], pair: { text: "28 E 29 Mas", version: "ARA", marks: [[28, 0], [29, 5]] } }];
    const row = s.call("BiblePassage", "create", [{ reference: "Romanos 8:28-29", text: "…", slides }]);
    assert.deepEqual(row.slides, slides);
    assert.deepEqual(s.call("BiblePassage", "list", [])[0].slides, slides);
});

test("a row that came by the sync, and the list and the events, read the same way", () => {
    const s = fresh();
    const events = [];
    s.onChange((e) => events.push(e));
    s.applyRemote([{ entity: "Song", id: "r1", op: "upsert", row: { id: "r1", title: "R", lyrics: "a", slides: "texto", line_starts: { 0: 1 } }, at: "2026-12-20T10:00:00.000Z", pc: "outro" }]);
    const [row] = s.call("Song", "list", []);
    assert.equal(row.slides, null);
    assert.equal(row.line_starts, null);
    assert.equal(events.at(-1).data.slides, null);
});
