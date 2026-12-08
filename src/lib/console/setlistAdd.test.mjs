import test from "node:test";
import assert from "node:assert/strict";
import { addSlot, addedAt } from "./setlistAdd.js";

test("addSlot: after the Setlist item in the Prévia, else at the end; a drop says its own place (Fase B)", () => {
    const items = [{ id: "a" }, { id: "b" }, { id: "c" }];
    assert.equal(addSlot(items, { afterId: "a" }), 1);
    assert.equal(addSlot(items, { afterId: "c" }), 3);
    assert.equal(addSlot(items, { afterId: "zz" }), 3, "the Prévia holds something that is not of this list");
    assert.equal(addSlot(items), 3);
    assert.equal(addSlot([], { afterId: "a" }), 0);
    assert.equal(addSlot(items, { afterId: "a", index: 2 }), 2, "a drop wins");
    assert.equal(addSlot(items, { index: 99 }), 3);
    assert.equal(addSlot(items, { index: -4 }), 0);
});

test("addedSay says where the item went and into which list (Fase B)", () => {
    const items = [{ id: "a", title: "Abertura" }, { id: "b", type: "SECTION", title: "Louvor" }];
    assert.equal(addedAt(["Graça"], 0, { items, at: 1, list: "" }), "Graça na setlist, depois de Abertura.");
    assert.equal(addedAt(["Graça"], 0, { items, at: 2, list: "" }), "Graça no fim da setlist.");
    assert.equal(addedAt(["Graça"], 0, { items, at: 0, list: "" }), "Graça no começo da setlist.");
    assert.equal(addedAt(["Graça"], 0, { items: [], at: 0, list: "" }), "Graça na setlist.", "an empty list has no place to name");
    assert.equal(addedAt(["Graça"], 0, { items, at: 1, list: "Culto de domingo" }), "Graça em “Culto de domingo”, depois de Abertura.");
    assert.equal(addedAt(["Graça"], 0, { items, at: 2, list: "Culto de domingo" }), "Graça no fim de “Culto de domingo”.");
    assert.equal(addedAt(["A", "B"], 1, { items, at: 2, list: "" }), "2 itens no fim da setlist · 1 não entra.");
    assert.equal(addedAt(["Graça"]), "Graça na setlist.", "without a place, as before");
});
