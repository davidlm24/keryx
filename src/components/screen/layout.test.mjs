import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("./layout.css", import.meta.url), "utf8");

test("the stage root cannot inherit the on-air progress fill", () => {
    assert.match(css, /\.kl-seg > \.kl-fill \{[^}]*background: var\(--air\)/);
    assert.doesNotMatch(css, /^\.kl-fill \{[^}]*background: var\(--air\)/m);
});
