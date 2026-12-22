// node --test src/lib/console/joinSetlists.test.mjs   (npm test)
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import { createSetlistJoiner } from "./joinSetlists.js";
import { consoleSetlistOf, consoleSetlistRow } from "./consoleSetlist.js";

const require = createRequire(import.meta.url);
const { createStore } = require("../../../electron/db/store.cjs");
const schema = require("../../../electron/db/schema.json");
// The next millisecond, so two edits have two dates.
const later = () => { for (const t = Date.now(); Date.now() === t;) { /* wait */ } };

// A computer: its store as the pages call it (keryx.entities).
function computer() {
    const store = createStore({ file: ":memory:", schema, log: () => {} });
    const call = (entity, op, ...args) => store.call(entity, op, args);
    const entities = Object.fromEntries(["Service", "ServiceItem", "ServiceMessage"].map((name) => [name, Object.fromEntries(["filter", "update", "bulkUpdate", "delete"].map((op) => [op, async (...args) => call(name, op, ...args)]))]));
    return {
        store, call, entities, join: createSetlistJoiner(entities),
        shared: () => consoleSetlistOf(call("Service", "filter", { service_type: "console" })),
        song: (serviceId, title, order) => call("ServiceItem", "create", { serviceId, type: "SONG", title, order }),
        // What this console shows: the shared Setlist's items.
        shows() { return call("ServiceItem", "filter", { serviceId: this.shared().id }, "order").map((r) => r.title); },
    };
}
// What each has not yet carried to the other.
function link(a, b) {
    const read = new Map();
    const send = (from, to) => {
        const lines = from.store.outbox(read.get(from) || 0);
        if (lines.length) read.set(from, lines.at(-1).seq);
        to.store.applyRemote(lines);
    };
    return { send, all: () => { send(a, b); send(b, a); send(a, b); } };
}
// Two computers that made the shared Setlist before their first sync.
function apart() {
    const a = computer();
    const b = computer();
    const ra = a.call("Service", "create", consoleSetlistRow());
    later();
    const rb = b.call("Service", "create", consoleSetlistRow());
    return { a, b, ra, rb, net: link(a, b) };
}

test("an item added to the list that goes, before that computer knew, reaches the one every console shows", async () => {
    const { a, b, ra, rb, net } = apart();
    a.song(ra.id, "do A", 0);
    const doB = b.song(rb.id, "do B", 0);
    net.send(b, a);
    await a.join();
    assert.deepEqual(a.shows(), ["do A", "do B"]);
    later();
    // B, not told yet: a song above its own, which moves down and is edited,
    // and a message of the Equipe.
    b.call("ServiceItem", "bulkUpdate", [{ id: doB.id, order: 1 }]);
    b.song(rb.id, "do B, logo depois", 0);
    b.call("ServiceItem", "update", doB.id, { requested_by: "Ana" });
    b.call("ServiceMessage", "create", { serviceId: rb.id, kind: "chat", text: "Boa noite" });
    net.all();
    await a.join();
    await b.join();
    net.all();
    for (const pc of [a, b]) {
        assert.equal(pc.shared().id, ra.id);
        assert.deepEqual([...pc.shows()].sort(), ["do A", "do B", "do B, logo depois"]);
        assert.deepEqual(pc.call("ServiceMessage", "filter", { serviceId: ra.id }).map((m) => m.text), ["Boa noite"]);
        assert.equal(pc.call("ServiceItem", "filter", { serviceId: rb.id }).length, 0);
    }
    assert.deepEqual(a.shows(), b.shows(), "in the same order");
});

// The move is KERYX's, on whichever computer hears first: as an edit of the
// rows it brought back what the other had just taken out, and undid the rest.
test("the join undoes nothing the other computer did to its list before it knew", async () => {
    const { a, b, ra, rb, net } = apart();
    a.song(ra.id, "do A", 0);
    const out = b.song(rb.id, "sai", 0);
    const stays = b.song(rb.id, "fica", 1);
    const asked = b.call("ServiceMessage", "create", { serviceId: rb.id, kind: "request", text: "Um pedido" });
    net.send(b, a);
    later();
    b.call("ServiceItem", "delete", out.id);
    b.call("ServiceItem", "update", stays.id, { requested_by: "Maria" });
    b.call("ServiceMessage", "delete", asked.id);
    later();
    await a.join();
    net.all();
    await a.join();
    await b.join();
    net.all();
    for (const pc of [a, b]) {
        assert.deepEqual(pc.shows(), ["do A", "fica"]);
        assert.equal(pc.call("ServiceItem", "get", stays.id).requested_by, "Maria");
        assert.equal(pc.call("ServiceMessage", "filter", {}).length, 0);
    }
});

test("the notes, the papel de parede and the theme of the list that goes come along once, and never over the kept one's", async () => {
    const { a, b, ra, rb, net } = apart();
    const sea = { kind: "color", value: "#123456" };
    a.call("Service", "update", ra.id, { operator_notes: "Ligar o ar" });
    b.call("Service", "update", rb.id, { operator_notes: "Batismo às 20h", background: sea, theme_id: "tema-b", autoplay: true });
    net.all();
    await a.join();
    await b.join();
    net.all();
    for (const pc of [a, b]) {
        assert.equal(pc.shared().operator_notes, "Ligar o ar\n\nBatismo às 20h");
        assert.deepEqual(pc.shared().background, sea);
        assert.equal(pc.shared().theme_id, "tema-b");
        assert.equal(pc.shared().autoplay, false, "a list never starts to go on by itself");
    }
    // Taken off here: it does not come back from the other row.
    later();
    a.call("Service", "update", ra.id, { background: null, operator_notes: "", theme_id: "" });
    await a.join();
    assert.deepEqual([a.shared().background, a.shared().operator_notes, a.shared().theme_id], [null, "", ""]);
    // Nothing left to move: nothing is written.
    const seq = a.store.outbox().at(-1).seq;
    await a.join();
    assert.equal(a.store.outbox().at(-1).seq, seq);
    // One of its own stays, whatever the other row had.
    a.call("Service", "update", ra.id, { background: { kind: "color", value: "#000000" }, theme_id: "tema-a" });
    b.call("Service", "update", rb.id, { background: sea, theme_id: "tema-b" });
    net.all();
    await a.join();
    assert.deepEqual([a.shared().background.value, a.shared().theme_id], ["#000000", "tema-a"]);
});

test("asked again while it works, it goes once more, and an item deleted meanwhile stops nothing", async () => {
    const { a, ra } = apart();
    later();
    const two = a.call("Service", "create", consoleSetlistRow());
    const gone = a.song(two.id, "um", 0);
    a.song(two.id, "dois", 1);
    const bulk = a.entities.ServiceItem.bulkUpdate;
    let first = true;
    a.entities.ServiceItem.bulkUpdate = async (rows) => {
        if (first) { first = false; a.call("ServiceItem", "delete", gone.id); a.song(two.id, "três", 2); a.join(); }
        return bulk(rows);
    };
    await a.join();
    assert.deepEqual(a.shows(), ["dois", "três"]);
    assert.equal(a.shared().id, ra.id);
    // One shared row: nothing to do.
    const lone = computer();
    lone.call("Service", "create", consoleSetlistRow());
    await lone.join();
});

test("the console joins again when a late item or message still names a list that went", () => {
    const code = fs.readFileSync(new URL("../../pages/Console.jsx", import.meta.url), "utf8");
    assert.ok(/ServiceItem\.subscribe\(late\)/.test(code) && /ServiceMessage\.subscribe\(late\)/.test(code));
    assert.ok(!/Service\.delete\(/.test(code), "the row that goes is kept: another computer may still write to it");
});
