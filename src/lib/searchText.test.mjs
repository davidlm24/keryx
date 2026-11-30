import test from "node:test";
import assert from "node:assert/strict";
import { includesSearch, searchText } from "./searchText.js";

test("Portuguese search folds accents and case", () => {
    assert.equal(searchText("Pregação"), "pregacao");
    assert.equal(includesSearch("pregacao", "Pregação de domingo"), true);
    assert.equal(includesSearch("DOMINGO", "Pregação de domingo"), true);
    assert.equal(includesSearch("louvor", "Pregação de domingo"), false);
    assert.equal(includesSearch("", "qualquer coisa"), true);
});
