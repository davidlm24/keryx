import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { inlineCommit } from "./inlineEdit.js";

const read = (path) => readFileSync(new URL(`../../components/console/${path}`, import.meta.url), "utf8");

test("leaving an inline field saves what was typed; Esc never does (DEZ-177)", () => {
    assert.equal(inlineCommit({ typed: " Domingo à noite ", saved: "Domingo", cancelled: false }), "Domingo à noite");
    assert.equal(inlineCommit({ typed: "Domingo ", saved: "Domingo", cancelled: false }), null, "the same name");
    assert.equal(inlineCommit({ typed: "Domingo à noite", saved: "Domingo", cancelled: true }), null, "Esc");
    assert.equal(inlineCommit({ typed: "", saved: "9999-0000", cancelled: false }), "", "emptied is a change");
    assert.equal(inlineCommit({ typed: "", saved: null, cancelled: false }), null);
});

test("Configurações › Culto and the libraries' categories share the one inline field", () => {
    const field = read("InlineField.jsx");
    // The blur() of the Esc runs the onBlur of the render before it, still
    // with the text typed: only a ref tells it.
    assert.match(field, /cancelled\.current = e\.key === "Escape";/);
    assert.match(field, /inlineCommit\(\{ typed: v, saved: value, cancelled: cancelled\.current \}\)/);
    assert.match(field, /onFocus=\{\(\) => \{ cancelled\.current = false; \}\}/);
    for (const file of ["settings/CultoSection.jsx", "library/FundoCategories.jsx"]) {
        assert.match(read(file), /<InlineField /, file);
        assert.doesNotMatch(read(file), /Escape/, `${file}: no Esc of its own`);
    }
});
