// node --test src/lib/console/setlistOrder.test.mjs   (npm test)
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { placesOf, savePlaces, endPlace } from "./setlistOrder.js";
import { moveTo } from "./dropOrder.js";

const require = createRequire(import.meta.url);
const { createStore } = require("../../../electron/db/store.cjs");
const schema = require("../../../electron/db/schema.json");
const root = fileURLToPath(new URL("../../..", import.meta.url));

// The store as the pages call it (keryx.entities.ServiceItem).
function culto(...titles) {
    const store = createStore({ file: ":memory:", schema, log: () => {} });
    const items = { bulkUpdate: async (rows) => store.call("ServiceItem", "bulkUpdate", [rows]), filter: async (...args) => store.call("ServiceItem", "filter", args) };
    titles.forEach((title, order) => store.call("ServiceItem", "create", [{ serviceId: "s", type: "SONG", title, order }]));
    const rows = () => store.call("ServiceItem", "filter", [{ serviceId: "s" }, "order"]);
    return { store, items, rows, now: () => rows().map((r) => `${r.order} ${r.title}`) };
}

test("placesOf: only the rows whose place changes; room opens a slot, and a gap left before it closes", () => {
    const list = [{ id: "a", order: 0 }, { id: "b", order: 1 }, { id: "c", order: 2 }];
    assert.deepEqual(placesOf(list), []);
    assert.deepEqual(placesOf(moveTo(list, 2, 0)), [{ id: "c", order: 0 }, { id: "a", order: 1 }, { id: "b", order: 2 }]);
    assert.deepEqual(placesOf(list, 1, 2), [{ id: "b", order: 3 }, { id: "c", order: 4 }]);
    // Items taken out elsewhere left holes: a row at the end is really the last.
    const holes = [{ id: "a", order: 0 }, { id: "d", order: 5 }];
    assert.deepEqual(placesOf(holes, 2, 1), [{ id: "d", order: 1 }]);
    assert.equal(endPlace(holes), 6);
    assert.equal(endPlace([]), 0);
    assert.equal(endPlace([{ id: "x" }]), 0);
});

test("savePlaces: all or nothing, the order as it was when the disk refuses", async () => {
    const s = culto("um", "dois", "três");
    // Room for every row but the last one.
    const places = placesOf(moveTo(s.rows(), 2, 0));
    const full = { ...s.items, bulkUpdate: async (rows) => { if (rows.some((r) => r.id === places.at(-1).id)) throw new Error("O disco está cheio."); return s.items.bulkUpdate(rows); } };
    await assert.rejects(savePlaces(full, places), /disco/);
    await savePlaces({ bulkUpdate: () => assert.fail("nothing moves: nothing is asked of the disk") }, []);
    assert.deepEqual(s.now(), ["0 um", "1 dois", "2 três"]);
    // The store's own promise: one row that is not there leaves every other.
    await assert.rejects(s.items.bulkUpdate([{ id: s.rows()[2].id, order: 0 }, { id: "nenhum", order: 1 }]), { status: 404 });
    assert.deepEqual(s.now(), ["0 um", "1 dois", "2 três"]);
    s.store.close();
});

test("savePlaces: an item another computer took out in that moment does not cost the whole move", async () => {
    const s = culto("um", "dois", "três", "quatro");
    const list = s.rows();
    s.store.call("ServiceItem", "delete", [list[1].id]);
    await savePlaces(s.items, placesOf(moveTo(list, 3, 0)));
    assert.deepEqual(s.now(), ["0 quatro", "1 um", "3 três"]);
    // Nothing left to move: nothing to say.
    for (const r of s.rows()) s.store.call("ServiceItem", "delete", [r.id]);
    await savePlaces(s.items, placesOf(moveTo(list, 3, 0)));
    s.store.close();
});

test("every page numbers a Setlist through savePlaces, never row by row", () => {
    const files = [...fs.readdirSync(path.join(root, "src/components/console"), { recursive: true }).filter((f) => /\.jsx?$/.test(f)).map((f) => path.join("src/components/console", f)), "src/pages/Console.jsx"];
    for (const f of files) {
        const code = fs.readFileSync(path.join(root, f), "utf8");
        assert.ok(!/ServiceItem\.update\([^)\n]*\border\b/.test(code), f);
        assert.ok(!/ServiceItem\.create\(\{[^}\n]*\border: (have|items)\.length/.test(code), `${f}: endPlace`);
    }
});
