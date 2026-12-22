// node --test src/lib/console/categoryMoves.test.mjs   (npm test)
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import { moveMedia, moveFundos } from "./categoryMoves.js";
import { managedMediaCategories, renameMediaCategory, mediaInCategory } from "./mediaCategories.js";
import { managedCategories, renameCategory, inCategory } from "./backgroundPrefs.js";

const require = createRequire(import.meta.url);
const { createStore } = require("../../../electron/db/store.cjs");
const schema = require("../../../electron/db/schema.json");

// The store as the pages call it, one entity; `refuses`: the write of that
// row fails, as on a full disk.
function table(name) {
    const store = createStore({ file: ":memory:", schema, log: () => {} });
    const call = (op, ...args) => store.call(name, op, args);
    const s = { call, close: () => store.close(), refuses: null };
    const checked = (op) => async (rows) => {
        if (s.refuses && rows.some(s.refuses)) throw new Error("O disco está cheio.");
        return call(op, rows);
    };
    s.entity = { filter: async (...args) => call("filter", ...args), bulkUpdate: checked("bulkUpdate"), bulkCreate: checked("bulkCreate"), update: async (id, data) => (await checked("bulkUpdate")([{ id, ...data }]))[0] };
    return s;
}

test("Mídia: a rename that stops half way moves no file, so the same name can be asked again", async () => {
    const s = table("Media");
    const files = ["Pregação", "Pregação", "sermon", "Louvor"].map((category, i) => s.call("create", { title: `v${i}`, type: "video", category }));
    let list = ["Pregação", "Louvor", "Outros"];
    const rename = async () => {
        const all = s.call("filter", {});
        const r = renameMediaCategory(managedMediaCategories(list, all), "Pregação", "Mensagens");
        assert.equal(r.error, undefined);
        await moveMedia(s.entity, mediaInCategory(all, "Pregação"), r.name);
        list = r.list;
    };
    s.refuses = (row) => row.id === files[2].id;
    await assert.rejects(rename(), /disco/);
    assert.deepEqual(s.call("filter", {}).map((m) => m.category), ["Pregação", "Pregação", "sermon", "Louvor"]);
    s.refuses = null;
    await rename();
    assert.deepEqual(s.call("filter", {}).map((m) => m.category), ["Mensagens", "Mensagens", "Mensagens", "Louvor"]);
    assert.deepEqual(managedMediaCategories(list, s.call("filter", {})), ["Mensagens", "Louvor", "Outros"]);
    s.close();
});

test("Mídia: a file deleted on another computer in that moment does not hold the others", async () => {
    const s = table("Media");
    const files = ["a", "b", "c"].map((title) => s.call("create", { title, type: "video", category: "Pregação" }));
    s.call("delete", files[1].id);
    await moveMedia(s.entity, files, "Mensagens");
    assert.deepEqual(s.call("filter", {}).map((m) => [m.title, m.category]), [["a", "Mensagens"], ["c", "Mensagens"]]);
    await moveMedia(s.entity, [], "Mensagens");
    s.close();
});

test("Fundos: a photo with no settings yet gets its row, and a write that fails is an error, never said as done", async () => {
    const s = table("BackgroundPref");
    const mine = s.call("create", { source: "keryx-media://praia.jpg", category: "Natureza", dim_pct: 40 });
    const entries = () => ["keryx-media://praia.jpg", "bundled:mar", "bundled:serra"].map((source) => {
        const pref = s.call("filter", { source })[0] || null;
        return { source, pref, category: pref?.category || "Natureza" };
    });
    const rename = async () => {
        const r = renameCategory(managedCategories(["Natureza", "Outros"], entries()), "Natureza", "Paisagens");
        assert.equal(r.error, undefined);
        await moveFundos(s.entity, inCategory(entries(), "Natureza"), r.name);
    };
    s.refuses = (row) => row.source === "bundled:serra";
    await assert.rejects(rename(), /disco/);
    assert.deepEqual(entries().map((b) => b.category), ["Natureza", "Natureza", "Natureza"], "nothing moved");
    s.refuses = null;
    await rename();
    assert.deepEqual(entries().map((b) => b.category), ["Paisagens", "Paisagens", "Paisagens"]);
    assert.equal(s.call("get", mine.id).dim_pct, 40, "its other settings stay");
    assert.equal(s.call("filter", {}).length, 3, "one row a background");
    s.close();
});

test("the editor moves what is in a category before its list changes, and a failed rename gives the name back", () => {
    const code = fs.readFileSync(new URL("../../components/console/library/FundoCategories.jsx", import.meta.url), "utf8");
    assert.ok(/await moveAll\(from, r\.name\); await keep\(r\.list\);/.test(code));
    assert.ok(/moveFundos\(/.test(code) && /moveMedia\(/.test(code));
    assert.ok(/return run\(async \(\) => \{ await moveAll\(from/.test(code), "CategoryName hears that it failed");
    const view = fs.readFileSync(new URL("../../components/console/MediaView.jsx", import.meta.url), "utf8");
    assert.ok(/recategorise = [^\n]*moveMedia\(/.test(view));
});
