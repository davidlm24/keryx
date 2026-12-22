import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { SHAPES, shapeRow, listOf } from "./rowShape.js";
import { ENTITIES } from "./keryxPackage.js";
import { fontFamilies } from "./fonts.js";

const { entities } = createRequire(import.meta.url)("../../electron/db/schema.json");

test("every list and object field a package row may have is in its shape, by its kind", () => {
    assert.deepEqual(Object.keys(SHAPES).sort(), Object.values(ENTITIES).sort());
    for (const [entity, shape] of Object.entries(SHAPES)) {
        const want = { objectLists: [], lists: [], objects: [] };
        for (const [name, col] of Object.entries(entities[entity].columns)) {
            if (col.type === "json") want[!col.list ? "objects" : col.list === true ? "lists" : "objectLists"].push(name);
        }
        for (const kind of Object.keys(want)) assert.deepEqual([...(shape[kind] || [])].sort(), want[kind].sort(), `${entity}: ${kind}`);
    }
});

test("shapeRow leaves out what is not in shape and keeps the rest as it is", () => {
    const row = { id: "s", title: "A", bpm: 90, is_favorite: true, lyrics: null, line_starts: [1, null], background: { kind: "color", value: "#000" } };
    assert.deepEqual(shapeRow("Song", { ...row, slides: [{ text: "a" }] }), { ...row, slides: [{ text: "a" }] });
    for (const bad of ["texto", 5, true, { a: 1 }]) assert.equal("slides" in shapeRow("Song", { ...row, slides: bad }), false);
    assert.deepEqual(shapeRow("Song", { slides: [null, "x", { text: "a" }, ["y"]] }).slides, [{ text: "a" }]);
    assert.deepEqual(shapeRow("Song", { id: "s", title: { a: 1 }, artist: ["x"], part_themes: ["t"], line_starts: { 0: 1 } }), { id: "s" });
    // A font's family that is no text broke every list of the church's fonts.
    const font = shapeRow("Media", { id: "f", font: { family: 7, weight: 700, style: ["italic"], face: { a: 1 }, origin: null } }).font;
    assert.deepEqual(font, { family: "7", weight: "700" });
    assert.deepEqual(fontFamilies([{ type: "font", title: "A", font }, { type: "font", title: "B", font: { family: "B" } }]).map((f) => f.family), ["7", "B"]);
    assert.deepEqual(listOf("abc"), []);
    assert.deepEqual(listOf(null), []);
    assert.deepEqual(listOf([1]), [1]);
});
