// node --test src/lib/console/rowSave.test.mjs   (npm test)
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { saveRow, orGone, changedFields, draftOver, clashes, draftStamp, movedQuestion, goneQuestion } from "./rowSave.js";
import { bgFields, bgSpec } from "./backgroundSpec.js";
import { materialDraft } from "./school.js";

const require = createRequire(import.meta.url);
const { createStore } = require("../../../electron/db/store.cjs");
const schema = require("../../../electron/db/schema.json");

// The real store, and an editor over one of its rows: what the three pages do.
const open = (entity, data, { fields = (row) => ({ ...row }), groups = [], finish } = {}) => {
    const store = createStore({ file: ":memory:", schema, log: () => {} });
    const call = (op, ...args) => store.call(entity, op, args);
    const row = call("create", data);
    const said = [];
    const save = (change, { yes = true, was = fields(row), read = async () => call("get", row.id) } = {}) => saveRow({
        was, draft: { ...was, ...change }, fields, groups, finish, read,
        update: async (patch) => { said.push(Object.keys(patch).sort()); return call("update", row.id, patch); },
        create: async (all) => { const { id: _i, created_date: _c, updated_date: _u, created_by_id: _b, ...rest } = all; return call("create", rest); },
        overwrite: async () => { said.push("overwrite"); return yes; },
        recreate: async () => { said.push("recreate"); return yes; },
    });
    return { row, said, save, get: () => call("get", row.id), there: (patch) => call("update", row.id, patch), drop: () => call("delete", row.id), list: () => call("list") };
};

test("an aviso corrected elsewhere keeps its text when only the size changed here (DEZ-159)", async () => {
    const it = open("CommunicationVideo", { type: "announcement", title: "Conferência", text: "Conferência · dia 12", font_size: "large" });
    it.there({ text: "Conferência · dia 19" });
    const saved = await it.save({ font_size: "xlarge" });
    assert.equal(saved.text, "Conferência · dia 19");
    assert.equal(saved.font_size, "xlarge");
    assert.deepEqual(it.said, [["font_size"]], "one field written, nobody asked");
});

test("the same field changed on both sides asks: no writes nothing, yes writes over it", async () => {
    const it = open("CommunicationVideo", { type: "announcement", title: "A", text: "dia 12" });
    it.there({ text: "dia 19" });
    assert.equal(await it.save({ text: "dia 20" }, { yes: false }), null);
    assert.equal(it.get().text, "dia 19");
    await it.save({ text: "dia 20" });
    assert.equal(it.get().text, "dia 20");
    assert.deepEqual(it.said, ["overwrite", "overwrite", ["text"]]);
    // The same change made on both sides is no quarrel.
    const same = open("CommunicationVideo", { type: "announcement", title: "A", text: "dia 12" });
    same.there({ text: "dia 19" });
    assert.equal((await same.save({ text: "dia 19" })).text, "dia 19");
    assert.deepEqual(same.said, []);
});

test("a theme whose background and font changed elsewhere keeps them; the background goes whole (DEZ-279)", async () => {
    const image = (value, dim) => bgFields({ kind: "image", value, dim });
    const fields = (row) => ({ ...row, ...bgFields(bgSpec(row)) });
    const groups = [Object.keys(bgFields(null))];
    const it = open("ProjectionTheme", { name: "Louvor", font_family: "sans", text_position: "", ...image("keryx-media://a.jpg", 0.4) }, { fields, groups });
    it.there({ font_family: "serif", ...bgFields({ kind: "color", value: "#112233" }) });
    const saved = await it.save({ text_position: "top" });
    assert.deepEqual([saved.font_family, saved.background, saved.background_image, saved.text_position], ["serif", { kind: "color", value: "#112233" }, "", "top"]);
    // Only the dim moved here, the picture there: never half of each.
    const two = open("ProjectionTheme", { name: "Louvor", ...image("keryx-media://a.jpg", 0.4) }, { fields, groups });
    two.there(image("keryx-media://b.jpg", 0.4));
    const over = await two.save(image("keryx-media://a.jpg", 0.7));
    assert.equal(two.said[0], "overwrite");
    assert.deepEqual([over.background_image, over.background.value, over.background_dim], ["keryx-media://a.jpg", "keryx-media://a.jpg", 0.7]);
});

test("a material's questions written elsewhere stay when only its title changed here (DEZ-279)", async () => {
    const q = (question) => ({ question, options: ["a", "b"], correct: 0 });
    const it = open("BibleMaterial", { title: "Lição 12", type: "quiz", quiz_questions: [q("Um?")] }, { fields: materialDraft, finish: (d) => ({ ...d, title: d.title.trim() }) });
    it.there({ quiz_questions: [q("Um?"), q("Dois?")] });
    const saved = await it.save({ title: " Lição 13 " });
    assert.equal(saved.title, "Lição 13");
    assert.deepEqual(saved.quiz_questions.map((x) => x.question), ["Um?", "Dois?"]);
});

test("a row deleted meanwhile is saved as a new one, or the draft stays (DEZ-442)", async () => {
    const it = open("CommunicationVideo", { type: "announcement", title: "A", text: "dia 12", font_size: "large" });
    it.drop();
    assert.equal(await it.save({ text: "dia 20" }, { yes: false }), null, "a no writes nothing");
    assert.deepEqual(it.list(), []);
    const saved = await it.save({ text: "dia 20" });
    assert.notEqual(saved.id, it.row.id);
    assert.deepEqual([saved.text, saved.font_size, it.list().length], ["dia 20", "large", 1], "the whole draft, once");
    assert.deepEqual(it.said, ["recreate", "recreate"]);
    // Deleted between the read and the write: the same question.
    const late = open("CommunicationVideo", { type: "announcement", title: "A", text: "um" });
    const copy = late.get();
    late.drop();
    assert.equal((await late.save({ text: "dois" }, { read: async () => copy })).text, "dois");
    assert.deepEqual(late.said, [["text"], "recreate"]);
});

test("any other error is only said: nothing is made new", async () => {
    const fail = (status) => async () => { throw Object.assign(new Error("disco cheio"), { status }); };
    const never = async () => assert.fail("not asked");
    await assert.rejects(saveRow({ was: {}, draft: { a: 1 }, read: fail(500), update: never, create: never, overwrite: never, recreate: never }), /disco cheio/);
    await assert.rejects(saveRow({ was: {}, draft: { a: 1 }, read: async () => ({}), update: fail(500), create: never, overwrite: never, recreate: never }), /disco cheio/);
    assert.equal(await orGone(fail(404)()), null);
    await assert.rejects(orGone(fail(500)()), /disco cheio/);
});

test("changedFields, draftOver and clashes: blanks are one value, a group goes together", () => {
    assert.deepEqual(changedFields({ a: null, b: "x", c: [1] }, { a: "", b: "y", c: [1] }), ["b"]);
    assert.deepEqual(changedFields({ a: 1, b: 2, c: 3 }, { a: 1, b: 5, c: 3 }, [["b", "c"]]), ["b", "c"]);
    assert.deepEqual(draftOver({ a: 1, b: 1 }, { a: 2, b: 1 }, { a: 1, b: 9, id: 7 }), { a: 2, b: 9, id: 7 });
    assert.deepEqual(clashes({ a: 1, b: 1 }, { a: 2, b: 1 }, { a: 1, b: 9 }), []);
    assert.deepEqual(clashes({ a: 1 }, { a: 2 }, { a: 3 }), ["a"]);
    // The stamp of a draft: the fields, not the row's date.
    assert.equal(draftStamp({ text: "a", updated_date: "1" }), draftStamp({ text: "a", updated_date: "2" }));
    assert.notEqual(draftStamp({ text: "a" }), draftStamp({ text: "b" }));
});

test("the questions agree with what they name", () => {
    assert.match(movedQuestion("O tema", "Louvor").text, /^"Louvor" foi salvo .* abriu este\./);
    assert.match(movedQuestion("A música", "Hino").text, /^"Hino" foi salva .* abriu esta\./);
    assert.equal(goneQuestion("A música", "Hino").ok, "Salvar como nova");
    assert.equal(goneQuestion("O aviso", "Conferência").title, "O aviso foi excluído em outro lugar");
});
