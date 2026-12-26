// node --test electron/db/fieldVersions.test.cjs   (npm test)
// What a row's columns hold is not always as old as the row: what KERYX fills
// by itself, what an older KERYX does not know, what a newer one adds.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createStore } = require("./store.cjs");
const { OWN_DATE_FIELDS, SYNC_ENTITIES } = require("./syncScope.cjs");
const schema = require("./schema.json");

const quiet = { log: () => {} };
const fresh = () => createStore({ file: ":memory:", schema, ...quiet });
const dbFile = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), "keryx-fields-")), "t.db");
// The same schema without some columns: a KERYX from before them.
function without(entity, ...fields) {
    const def = schema.entities[entity];
    const columns = Object.fromEntries(Object.entries(def.columns).filter(([k]) => !fields.includes(k)));
    return { entities: { ...schema.entities, [entity]: { ...def, columns } } };
}
// The next millisecond, so two edits have two dates.
const later = () => { for (const t = Date.now(); Date.now() === t;) { /* wait */ } };
// What each store has not yet carried to the others.
function link(...stores) {
    const read = new Map();
    const send = (from, to) => {
        const key = `${stores.indexOf(from)}>${stores.indexOf(to)}`;
        const lines = from.outbox(read.get(key) || 0);
        if (lines.length) read.set(key, lines.at(-1).seq);
        return to.applyRemote(lines);
    };
    return { send, all: () => { for (const a of stores) for (const b of stores) if (a !== b) send(a, b); } };
}
const get = (s, entity, id) => s.call(entity, "get", [id]);
const TAKES = [{ id: "g", key: "G", vocal: "back", file_url: "keryx-media://g.mp4" }, { id: "a", key: "A", vocal: "noback", file_url: "keryx-media://a.mp4" }];

test("every column with a date of its own exists and is of a synced entity", () => {
    for (const [entity, fields] of Object.entries(OWN_DATE_FIELDS)) {
        assert.ok(SYNC_ENTITIES.has(entity) && entity !== "User", entity);
        for (const f of fields) assert.ok(schema.entities[entity].columns[f], `${entity}.${f}`);
    }
});

test("what KERYX fills by itself never undoes an edit made on another computer meanwhile", () => {
    const a = fresh();
    const b = fresh();
    const net = link(a, b);
    const video = a.call("Media", "create", [{ title: "VID_2026", type: "video", file_url: "keryx-media://v.mp4" }]);
    const asked = a.call("ServiceMessage", "create", [{ kind: "request", text: "Hino", status: "open" }]);
    net.all();
    later();
    b.call("Media", "update", [video.id, { title: "Testemunho da Ana", start_at: "12", end_at: "340" }]);
    b.call("ServiceMessage", "update", [asked.id, { status: "done" }]);
    later();
    // A's console, on its older copy: the still, the codec, the length, the GERAR.
    const still = a.call("Media", "update", [video.id, { thumbnail_url: "keryx-media://v.webp", duration: 344 }]);
    a.call("Media", "update", [video.id, { video_codec: "h264" }]);
    a.call("ServiceMessage", "update", [asked.id, { gerar_file: "missing" }]);
    assert.equal(still.updated_date, video.updated_date, "not an edit: the row keeps its date");
    net.all();
    for (const s of [a, b]) {
        const row = get(s, "Media", video.id);
        assert.deepEqual([row.title, row.start_at, row.end_at], ["Testemunho da Ana", "12", "340"]);
        assert.deepEqual([row.thumbnail_url, row.duration, row.video_codec], ["keryx-media://v.webp", 344, "h264"]);
        const msg = get(s, "ServiceMessage", asked.id);
        assert.deepEqual([msg.status, msg.gerar_file], ["done", "missing"]);
    }
    // And the edit made later than the still, from a copy without it, keeps the still.
    const other = a.call("Media", "create", [{ title: "Outro", type: "video", file_url: "keryx-media://o.mp4" }]);
    net.all();
    later();
    a.call("Media", "update", [other.id, { thumbnail_url: "keryx-media://o.webp" }]);
    later();
    b.call("Media", "update", [other.id, { title: "Outro nome" }]);
    net.all();
    for (const s of [a, b]) assert.deepEqual([get(s, "Media", other.id).title, get(s, "Media", other.id).thumbnail_url], ["Outro nome", "keryx-media://o.webp"]);
});

// Numbering the Setlist again (a song added or dragged above) is no edit of the
// rows below: nobody touched them (audit DEZ-052).
test("a Setlist numbered again never brings back an item taken out elsewhere, nor undoes who sings it", () => {
    const a = fresh();
    const b = fresh();
    const c = fresh();
    const net = link(a, b, c);
    const [um, dois, tres] = ["um", "dois", "tres"].map((title, order) => a.call("ServiceItem", "create", [{ serviceId: "s", type: "SONG", title, order }]));
    net.all();
    later();
    a.call("ServiceItem", "delete", [tres.id]);
    a.call("ServiceItem", "update", [dois.id, { requested_by: "Maria", notes: "tom de sol" }]);
    later();
    // B, not told yet, adds a song above them: the rows below move down one.
    const moved = b.call("ServiceItem", "bulkUpdate", [[{ id: dois.id, order: 2 }, { id: tres.id, order: 3 }]]);
    assert.equal(moved[0].updated_date, dois.updated_date, "not an edit: the row keeps its date");
    b.call("ServiceItem", "create", [{ serviceId: "s", type: "SONG", title: "nova", order: 1 }]);
    net.send(b, c); // the third one hears of the new order before the delete
    net.all();
    for (const s of [a, b, c]) {
        const rows = s.call("ServiceItem", "filter", [{ serviceId: "s" }, "order"]);
        assert.deepEqual(rows.map((r) => [r.title, r.order]), [["um", 0], ["nova", 1], ["dois", 2]]);
        assert.deepEqual([rows[2].requested_by, rows[2].notes], ["Maria", "tom de sol"]);
    }
    // And the other way: an edit of the row, from a list not told of the new
    // order, keeps its place.
    later();
    a.call("ServiceItem", "bulkUpdate", [[{ id: um.id, order: 2 }, { id: dois.id, order: 0 }]]);
    later();
    b.call("ServiceItem", "update", [um.id, { end_action: "stop" }]);
    net.all();
    for (const s of [a, b, c]) assert.deepEqual([get(s, "ServiceItem", um.id).order, get(s, "ServiceItem", um.id).end_action], [2, "stop"]);
});

// A KERYX up to 0.2.39 does not know that the place has its own date: its delete
// says nothing of where the row was, and an edit made after it, from a list not
// told of the last move, brought the row back there in the old place for good.
test("an item an older KERYX moved and deleted, edited here after that, is in one place on every computer", () => {
    const a = fresh();
    const c = fresh();
    const old = fresh();
    const net = link(a, c, old);
    const before = (fn) => {
        const { ServiceItem } = OWN_DATE_FIELDS;
        delete OWN_DATE_FIELDS.ServiceItem;
        try { return fn(); } finally { OWN_DATE_FIELDS.ServiceItem = ServiceItem; }
    };
    const all = () => { net.send(a, c); net.send(c, a); net.send(old, a); net.send(old, c); before(() => { net.send(a, old); net.send(c, old); }); };
    const [, dois] = ["um", "dois", "tres"].map((title, order) => a.call("ServiceItem", "create", [{ serviceId: "s", type: "SONG", title, order }]));
    all();
    later();
    before(() => old.call("ServiceItem", "update", [dois.id, { order: 7, serviceId: "outro" }]));
    later();
    before(() => old.call("ServiceItem", "delete", [dois.id]));
    later();
    const edited = a.call("ServiceItem", "update", [dois.id, { title: "dois, tom de sol" }]);
    all();
    all();
    for (const s of [a, c, old]) {
        const row = get(s, "ServiceItem", dois.id);
        assert.deepEqual([row.title, row.order, row.serviceId], ["dois, tom de sol", 7, "outro"], ["a", "c", "old"][[a, c, old].indexOf(s)]);
        assert.equal(row.updated_date, edited.updated_date, "sent again is no edit");
    }
    // It is sent once, and nobody answers it.
    const lines = () => [a, c, old].map((s) => s.outbox().length);
    const sent = lines();
    all();
    assert.deepEqual(lines(), sent);
    // Between computers that know, a delete says where the row was: nothing goes again.
    const x = fresh();
    const y = fresh();
    const two = link(x, y);
    const row = x.call("ServiceItem", "create", [{ serviceId: "s", type: "SONG", title: "um", order: 0 }]);
    two.all();
    later();
    y.call("ServiceItem", "update", [row.id, { order: 3 }]);
    later();
    y.call("ServiceItem", "delete", [row.id]);
    later();
    x.call("ServiceItem", "update", [row.id, { title: "um, tom de ré" }]);
    two.all();
    two.all();
    for (const s of [x, y]) assert.deepEqual([get(s, "ServiceItem", row.id).title, get(s, "ServiceItem", row.id).order], ["um, tom de ré", 3]);
    assert.equal(x.outbox().length, 2);
});

test("a computer that joins later gets the whole row from a line KERYX wrote by itself, and an older KERYX too", () => {
    const a = fresh();
    const video = a.call("Media", "create", [{ title: "Clipe", type: "video", file_url: "keryx-media://v.mp4" }]);
    later();
    a.call("Media", "update", [video.id, { thumbnail_url: "keryx-media://v.webp" }]);
    const last = a.outbox().at(-1);
    assert.equal(last.row.title, "Clipe", "the compaction keeps only this line");
    assert.ok(last.at > video.updated_date);
    const joined = fresh();
    joined.applyRemote([last]);
    assert.deepEqual([get(joined, "Media", video.id).title, get(joined, "Media", video.id).thumbnail_url], ["Clipe", "keryx-media://v.webp"]);
    assert.equal(get(joined, "Media", video.id).updated_date, video.updated_date);
    // The first join of a computer (snapshot) says the same versions.
    const third = fresh();
    joined.snapshot();
    third.applyRemote(joined.outbox());
    later();
    const edited = fresh();
    edited.applyRemote([a.outbox()[0]]);
    edited.call("Media", "update", [video.id, { title: "Nome novo" }]);
    third.applyRemote(edited.outbox());
    assert.deepEqual([get(third, "Media", video.id).title, get(third, "Media", video.id).thumbnail_url], ["Nome novo", "keryx-media://v.webp"]);
});

test("the still of a file that was swapped does not come back, and a deleted row is not made again by one", () => {
    const a = fresh();
    const b = fresh();
    const c = fresh();
    const video = a.call("Media", "create", [{ title: "V", type: "video", file_url: "keryx-media://old.mp4" }]);
    const gone = a.call("Media", "create", [{ title: "Sai", type: "video", file_url: "keryx-media://g.mp4" }]);
    for (const s of [b, c]) s.applyRemote(a.outbox());
    const from = a.outbox().at(-1).seq;
    later();
    a.call("Media", "update", [video.id, { file_url: "keryx-media://new.mp4", thumbnail_url: null, video_codec: null }]);
    a.call("Media", "delete", [gone.id]);
    later();
    b.call("Media", "update", [video.id, { thumbnail_url: "keryx-media://old.webp" }]);
    b.call("Media", "update", [gone.id, { thumbnail_url: "keryx-media://g.webp" }]);
    const mine = a.outbox(from);
    const theirs = b.outbox();
    a.applyRemote(theirs);
    b.applyRemote(mine);
    c.applyRemote([...theirs, ...mine]);
    for (const s of [a, b, c]) {
        assert.deepEqual([get(s, "Media", video.id).file_url, get(s, "Media", video.id).thumbnail_url], ["keryx-media://new.mp4", null]);
        assert.equal(s.call("Media", "filter", [{ id: gone.id }]).length, 0);
    }
    // What fills it here finds no row: said as for any other write.
    assert.throws(() => a.call("Media", "update", ["nunca", { thumbnail_url: "keryx-media://v.webp" }]), { status: 404 });
});

test("three computers end the same, whatever order the lines arrive in", () => {
    let seed = 7;
    const rnd = (n) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return (seed >> 8) % n; };
    for (let round = 0; round < 25; round += 1) {
        const stores = [fresh(), fresh(), fresh()];
        const first = stores[0].call("ServiceMessage", "create", [{ kind: "request", text: "0", sender: "0", status: "open" }]);
        const lines = stores[0].outbox();
        for (const s of stores.slice(1)) s.applyRemote(lines);
        const waiting = new Map(stores.map((s) => [s, []]));
        const marks = new Map(stores.map((s) => [s, s.outbox().at(-1)?.seq || 0]));
        for (let step = 0; step < 14; step += 1) {
            const s = stores[rnd(3)];
            if (rnd(3)) {
                const patch = [{ text: `t${step}` }, { sender: `s${step}` }, { status: rnd(2) ? "done" : "open" }, { gerar_file: `f${step}` }, { text: `u${step}`, status: "open" }][rnd(5)];
                if (rnd(2)) later();
                s.call("ServiceMessage", "update", [first.id, patch]);
                const made = s.outbox(marks.get(s));
                marks.set(s, made.at(-1).seq);
                for (const o of stores) if (o !== s) waiting.get(o).push(...made);
            } else {
                const box = waiting.get(s);
                if (box.length) s.applyRemote(box.splice(rnd(box.length), 1));
            }
        }
        for (const s of stores) {
            const box = waiting.get(s);
            while (box.length) s.applyRemote(box.splice(rnd(box.length), 1));
        }
        const seen = stores.map((s) => get(s, "ServiceMessage", first.id));
        assert.deepEqual(seen[1], seen[0], `round ${round}`);
        assert.deepEqual(seen[2], seen[0], `round ${round}`);
    }
});

// The wire: what a line is after Drive.
const wire = (lines) => JSON.parse(JSON.stringify(lines));

test("a file that comes back by an older copy's edit brings what was read from it, on every computer (EXT-005)", () => {
    const [a, b, c] = [fresh(), fresh(), fresh()];
    const video = a.call("Media", "create", [{ title: "V", type: "video", file_url: "keryx-media://old.mp4" }]);
    const made = wire(a.outbox());
    for (const s of [b, c]) s.applyRemote(made);
    later();
    // A makes the still, then the row takes another file; B, which saw neither, renames.
    a.call("Media", "update", [video.id, { thumbnail_url: "keryx-media://old.webp", duration: 60 }]);
    later();
    a.call("Media", "update", [video.id, { file_url: "keryx-media://new.mp4", thumbnail_url: "", duration: 90 }]);
    later();
    b.call("Media", "update", [video.id, { title: "Nome" }]);
    const [still, swap] = wire(a.outbox(made.at(-1).seq));
    const rename = wire(b.outbox());
    a.applyRemote(rename);
    b.applyRemote([still, swap]);
    c.applyRemote([swap, ...rename]);
    c.applyRemote([still]);
    const last = fresh(); // what a compaction leaves for one that joins later
    last.applyRemote([swap, ...rename]);
    for (const s of [a, b, c, last]) {
        const row = get(s, "Media", video.id);
        assert.deepEqual([row.title, row.file_url, row.thumbnail_url, row.duration], ["Nome", "keryx-media://old.mp4", "keryx-media://old.webp", 60]);
    }
    // And the file swapped again there: never the old one's still.
    later();
    c.call("Media", "update", [video.id, { file_url: "keryx-media://third.mp4", thumbnail_url: "" }]);
    for (const s of [a, b, last]) {
        s.applyRemote(wire(c.outbox()));
        assert.deepEqual(get(s, "Media", video.id), get(c, "Media", video.id));
    }
});

test("what is read from a file ends the same on every computer, whatever was swapped, deleted or renamed and in whatever order it arrives (EXT-005)", () => {
    let seed = 11;
    const rnd = (n) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return (seed >> 8) % n; };
    let n = 0;
    const patch = () => {
        n += 1;
        return [
            () => ({ title: `t${n}` }),
            () => ({ category: `c${n}`, title: `t${n}` }),
            () => ({ thumbnail_url: `keryx-media://s${n}.webp` }),
            () => ({ video_codec: `h${n}`, video_bit_depth: n }),
            () => ({ duration: n, pages: [{ url: `keryx-media://p${n}.webp`, w: n, h: n }] }),
            () => ({ file_url: `keryx-media://f${rnd(3)}.mp4` }),
            () => ({ file_url: `keryx-media://f${rnd(3)}.mp4`, thumbnail_url: "", video_codec: null }),
            () => ({ thumbnail_url: "" }),
        ][rnd(8)]();
    };
    for (let round = 0; round < 25; round += 1) {
        const stores = [fresh(), fresh(), fresh()];
        const { id } = stores[0].call("Media", "create", [{ title: "0", type: "video", file_url: "keryx-media://f0.mp4" }]);
        const here = (s) => s.call("Media", "filter", [{ id }])[0] || null;
        for (const s of stores.slice(1)) s.applyRemote(wire(stores[0].outbox()));
        const waiting = new Map(stores.map((s) => [s, []]));
        const marks = new Map(stores.map((s) => [s, s.outbox().at(-1)?.seq || 0]));
        const all = wire(stores[0].outbox());
        for (let step = 0; step < 16; step += 1) {
            const s = stores[rnd(3)];
            if (rnd(3) && here(s)) {
                if (rnd(2)) later();
                if (rnd(14)) s.call("Media", "update", [id, patch()]);
                else s.call("Media", "delete", [id]);
                const made = wire(s.outbox(marks.get(s)));
                marks.set(s, s.outbox().at(-1).seq);
                all.push(...made);
                for (const o of stores) if (o !== s) waiting.get(o).push(...made);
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
        lasts.applyRemote(stores.flatMap((s) => { const l = s.outbox().at(-1); return l ? wire([l]) : []; }));
        const seen = [...stores, joined, lasts].map(here);
        for (const [i, row] of seen.entries()) assert.deepEqual(row, seen[0], `round ${round}, computer ${i}`);
        for (const s of [...stores, joined, lasts]) s.close();
    }
});

test("an Atendido outlives a delete that a later edit undid, also where the delete arrived first (EXT-005)", () => {
    const [a, b, c] = [fresh(), fresh(), fresh()];
    const asked = a.call("ServiceMessage", "create", [{ kind: "request", text: "Hino", status: "open" }]);
    const made = wire(a.outbox());
    for (const s of [b, c]) s.applyRemote(made);
    later();
    a.call("ServiceMessage", "update", [asked.id, { status: "done" }]);
    later();
    a.call("ServiceMessage", "delete", [asked.id]);
    later();
    // C knew neither, and corrects the text.
    c.call("ServiceMessage", "update", [asked.id, { text: "Hino 5" }]);
    const [done, gone] = wire(a.outbox(made.at(-1).seq));
    const edit = wire(c.outbox());
    a.applyRemote(edit);
    b.applyRemote([gone, ...edit, done]);
    c.applyRemote([done, gone]);
    const joined = fresh();
    joined.applyRemote([gone, ...edit]);
    for (const s of [a, b, c, joined]) assert.deepEqual([get(s, "ServiceMessage", asked.id).text, get(s, "ServiceMessage", asked.id).status], ["Hino 5", "done"]);
    // Every computer has read a delete: what the row had goes with its mark.
    c.call("ServiceMessage", "delete", [asked.id]);
    c.pruneTombstones(new Date(Date.now() + 60_000));
    const at = new Date(Date.now() + 60_000).toISOString();
    c.applyRemote([{ ...edit[0], at, pc: "outro", versions: { ...edit[0].versions, row: [at, "outro"] } }]);
    assert.equal(get(c, "ServiceMessage", asked.id).status, "open");
});

test("back on an older KERYX: the newer columns stay whole here and never leave damaged", () => {
    const file = dbFile();
    const home = fresh();
    let church = createStore({ file, schema, ...quiet });
    const net = () => { church.applyRemote(home.outbox()); home.applyRemote(church.outbox()); };
    const video = home.call("Media", "create", [{ title: "Playback", type: "video", file_url: "keryx-media://g.mp4", takes: TAKES, take_id: "g" }]);
    net();
    church.close();
    church = createStore({ file, schema: without("Media", "takes", "take_id"), ...quiet });
    later();
    church.call("Media", "update", [video.id, { title: "Playback 2" }]);
    assert.equal(church.outbox().some((l) => l.row && ("takes" in l.row || "take_id" in l.row)), false, "what this version does not know it does not send");
    net();
    assert.deepEqual(get(home, "Media", video.id).takes, TAKES);
    later();
    home.call("Media", "update", [video.id, { title: "Playback 3" }]);
    net();
    later();
    church.call("Media", "update", [video.id, { category: "Louvor" }]);
    net();
    assert.deepEqual(get(home, "Media", video.id).takes, TAKES, "after an edit that came and one made there");
    church.snapshot({ bump: true });
    assert.equal(church.outbox().some((l) => l.entity === "Media" && "takes" in l.row), false);
    net();
    assert.deepEqual(get(home, "Media", video.id).takes, TAKES, "after Voltar todos");
    church.close();
    church = createStore({ file, schema, ...quiet });
    assert.deepEqual(get(church, "Media", video.id).takes, TAKES, "and whole here once updated again");
    assert.equal(get(church, "Media", video.id).category, "Louvor");
    church.close();
});

test("a newer field changed elsewhere while this computer was back on an older KERYX is filled in by the update, never undone", () => {
    // `editsAfter`: the row is edited here before the other's change arrives.
    for (const editsAfter of [false, true]) {
        const file = dbFile();
        const home = fresh();
        let church = createStore({ file, schema, ...quiet });
        const video = home.call("Media", "create", [{ title: "Playback", type: "video", file_url: "keryx-media://g.mp4", takes: TAKES.slice(0, 1), take_id: "g" }]);
        church.applyRemote(home.outbox());
        church.close();
        church = createStore({ file, schema: without("Media", "takes", "take_id"), ...quiet });
        later();
        home.call("Media", "update", [video.id, { takes: TAKES }]);
        later();
        if (editsAfter) church.call("Media", "update", [video.id, { category: "Louvor" }]);
        assert.equal(church.applyRemote(home.outbox()).failed, 0, `edited here after: ${editsAfter}`);
        home.applyRemote(church.outbox());
        church.close();
        church = createStore({ file, schema, ...quiet });
        assert.deepEqual(get(church, "Media", video.id).takes, TAKES, `edited here after: ${editsAfter}`);
        later();
        church.call("Media", "update", [video.id, { title: "Playback 2" }]);
        home.applyRemote(church.outbox());
        assert.deepEqual(get(home, "Media", video.id).takes, TAKES, "and the next edit here takes no version off there");
        church.close();
    }
});

test("a JSON column an older KERYX sent as text is read as what it is", () => {
    const home = fresh();
    const video = home.call("Media", "create", [{ title: "Playback", type: "video", file_url: "keryx-media://g.mp4", takes: TAKES }]);
    const line = home.outbox()[0];
    const at = new Date(Date.parse(line.at) + 5).toISOString();
    home.applyRemote([{ ...line, seq: 2, versions: undefined, row: { ...line.row, title: "2", takes: JSON.stringify(TAKES) }, at, pc: "antigo" }]);
    assert.equal(get(home, "Media", video.id).title, "2");
    assert.deepEqual(get(home, "Media", video.id).takes, TAKES);
    // A row damaged before this version heals on read, and leaves healed.
    home.importRows("Media", [{ ...get(home, "Media", video.id), takes: JSON.stringify(TAKES) }]);
    assert.deepEqual(get(home, "Media", video.id).takes, TAKES);
    later();
    home.call("Media", "update", [video.id, { title: "3" }]);
    assert.deepEqual(home.outbox().at(-1).row.takes, TAKES);
    // A plain text is never taken for JSON.
    home.importRows("Service", [{ id: "s", title: "Culto", background: "azul" }]);
    assert.equal(get(home, "Service", "s").background, "azul");
});

test("a newer field on a row the older computer edited later is kept and never erased after its update", () => {
    const file = dbFile();
    const home = fresh();
    const third = fresh();
    let church = createStore({ file, schema: without("Song", "start_at"), ...quiet });
    const song = home.call("Song", "create", [{ title: "Hino", lyrics: "a" }]);
    const created = home.outbox();
    for (const s of [church, third]) s.applyRemote(created);
    later();
    home.call("Song", "update", [song.id, { start_at: "12.5" }]);
    const early = home.outbox(created.at(-1).seq);
    later();
    church.call("Song", "update", [song.id, { artist: "G" }]);
    const late = church.outbox();
    // The church's edit is later: its row wins, and says nothing of start_at.
    church.applyRemote(early);
    home.applyRemote(late);
    third.applyRemote(late);
    third.applyRemote(early);
    church.close();
    church = createStore({ file, schema, ...quiet });
    for (const s of [home, church, third]) {
        const row = get(s, "Song", song.id);
        assert.deepEqual([row.artist, row.start_at], ["G", "12.5"], ["home", "church", "third"][[home, church, third].indexOf(s)]);
    }
    later();
    const mark = church.outbox().at(-1).seq;
    church.call("Song", "update", [song.id, { artist: "A" }]);
    const next = church.outbox(mark);
    assert.equal(next[0].row.start_at, "12.5");
    for (const s of [home, third]) {
        s.applyRemote(next);
        assert.deepEqual([get(s, "Song", song.id).artist, get(s, "Song", song.id).start_at], ["A", "12.5"]);
    }
    church.close();
});

test("a computer updated before the newer field reached it does not answer with an empty one", () => {
    const file = dbFile();
    const home = fresh();
    let church = createStore({ file, schema: without("Song", "start_at"), ...quiet });
    const song = home.call("Song", "create", [{ title: "Hino", lyrics: "a" }]);
    church.applyRemote(home.outbox());
    later();
    home.call("Song", "update", [song.id, { start_at: "12.5" }]);
    later();
    church.call("Song", "update", [song.id, { artist: "G" }]);
    church.close();
    church = createStore({ file, schema, ...quiet });
    later();
    church.call("Song", "update", [song.id, { artist: "A" }]);
    home.applyRemote(church.outbox());
    church.applyRemote(home.outbox());
    for (const s of [home, church]) assert.deepEqual([get(s, "Song", song.id).artist, get(s, "Song", song.id).start_at], ["A", "12.5"]);
    church.close();
});

test("each newer field is kept apart: a change with only some of them drops none", () => {
    const file = dbFile();
    const newest = fresh();
    const middle = createStore({ file: ":memory:", schema: without("Song", "start_at"), ...quiet });
    let church = createStore({ file, schema: without("Song", "start_at", "intro_mode"), ...quiet });
    const song = newest.call("Song", "create", [{ title: "Hino", lyrics: "a", start_at: "12.5", intro_mode: "title" }]);
    newest.call("User", "update", ["local", { idle_mode: "black" }]);
    middle.applyRemote(newest.outbox());
    church.applyRemote(newest.outbox());
    later();
    middle.call("Song", "update", [song.id, { intro_mode: "slide" }]);
    church.applyRemote(middle.outbox());
    church.close();
    church = createStore({ file, schema, ...quiet });
    assert.deepEqual([get(church, "Song", song.id).start_at, get(church, "Song", song.id).intro_mode], ["12.5", "slide"]);
    assert.equal(church.parkedCount(), 0);
    church.close();
});

// Marcar os tempos (owner 2026-12-26): what Karaokê and a slide that repeats
// keep on the song, against a computer still on 0.2.39 that saves the song.
test("a computer without karaoke and repeat_starts never erases them, whatever it saves", () => {
    const file = dbFile();
    const home = fresh();
    let church = createStore({ file, schema: without("Song", "karaoke", "repeat_starts"), ...quiet });
    const REPEATS = [{ of: 131.04, again: [139.2, 147.1, null, 163.3] }];
    const marks = (at) => ({ line_starts: [10, 13, at, 171], slides: [{ text: "a\nb", start: 10 }, { text: "c", start: at }, { text: "d", start: 171 }] });
    const song = home.call("Song", "create", [{ title: "Hino", lyrics: "a\nb\n\nc\n//5x\n\nd", ...marks(131.04), karaoke: "1", repeat_starts: REPEATS }]);
    church.applyRemote(home.outbox());
    const kept = (s) => { const row = get(s, "Song", song.id); return [row.karaoke, row.repeat_starts]; };
    // The lyrics corrected and every mark saved there, as its Salvar does (the whole song).
    later();
    const { karaoke, repeat_starts: repeats, ...there } = get(church, "Song", song.id);
    assert.deepEqual([karaoke, repeats], [undefined, undefined], "it does not know them");
    church.call("Song", "update", [song.id, { ...there, title: "Hino novo", ...marks(131.04), line_starts: [10, null, 131.04, 171] }]);
    home.applyRemote(church.outbox());
    assert.deepEqual([get(home, "Song", song.id).title, get(home, "Song", song.id).line_starts, ...kept(home)], ["Hino novo", [10, null, 131.04, 171], "1", REPEATS]);
    // A change of the style here meets one of the lyrics there: both stay.
    later();
    home.call("Song", "update", [song.id, { karaoke: "2" }]);
    later();
    church.call("Song", "update", [song.id, { artist: "Coral" }]);
    const [ours, theirs] = [home.outbox(), church.outbox()];
    home.applyRemote(theirs);
    church.applyRemote(ours);
    assert.deepEqual([get(home, "Song", song.id).artist, ...kept(home)], ["Coral", "2", REPEATS]);
    // And they are there when that computer updates.
    church.close();
    church = createStore({ file, schema, ...quiet });
    assert.deepEqual([get(church, "Song", song.id).artist, ...kept(church)], ["Coral", "2", REPEATS]);
    church.close();
});

test("a church preference this version did not know, filled in after the update, keeps its date", () => {
    const file = dbFile();
    const home = fresh();
    let church = createStore({ file, schema: without("User", "alert_look", "manual_intro"), ...quiet });
    home.call("User", "update", ["local", { manual_intro: "title" }]);
    const early = home.outbox();
    later();
    home.call("User", "update", ["local", { alert_look: { style: "pill" } }]);
    later();
    home.call("User", "update", ["local", { manual_intro: "blank" }]);
    church.applyRemote(home.outbox());
    church.close();
    church = createStore({ file, schema, ...quiet });
    const me = () => get(church, "User", "local");
    assert.deepEqual([me().alert_look, me().manual_intro], [{ style: "pill" }, "blank"]);
    church.applyRemote(early);
    assert.equal(me().manual_intro, "blank", "an older change that arrives later does not win");
    church.close();
});
