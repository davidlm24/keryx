import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { sheetTakesFocus, sheetGivesBack } from "./sheetFocus.js";

// Stand-ins for the DOM: a node knows what it holds.
const node = (...inside) => { const n = { isConnected: true, contains: (x) => x === n || inside.some((i) => i.contains(x)) }; return n; };

test("a sheet takes the focus as it opens, never out of a field inside it (DEZ-213)", () => {
    const field = node();
    const box = node(field);
    const body = node(box);
    assert.equal(sheetTakesFocus(box, body), true, "just opened: nothing in it has the focus");
    assert.equal(sheetTakesFocus(box, null), true);
    assert.equal(sheetTakesFocus(box, field), false, "autoFocus, or the field being typed in, keeps it");
    assert.equal(sheetTakesFocus(null, body), false);
});

test("closed, the focus goes back to what opened it, unless something else took it", () => {
    const opener = node();
    const other = node();
    const body = node(opener, other);
    assert.equal(sheetGivesBack(opener, body, body), true);
    assert.equal(sheetGivesBack(opener, null, body), true);
    assert.equal(sheetGivesBack(opener, other, body), false, "another sheet opened over it");
    assert.equal(sheetGivesBack({ ...opener, isConnected: false }, body, body), false, "it left the page");
    assert.equal(sheetGivesBack({ ...opener, tagName: "INPUT" }, body, body), false, "a field would open the keyboard");
    assert.equal(sheetGivesBack(body, body, body), false, "nothing opened it (iOS gives a tapped button no focus)");
});

test("the sheet's effect does not run again when its onClose is a new function (every caller's is)", () => {
    const parts = fs.readFileSync(new URL("../../components/network/remote/parts.jsx", import.meta.url), "utf8");
    const sheet = parts.slice(parts.indexOf("export function Sheet("), parts.indexOf("export function Toggle("));
    assert.ok(!/\[[^\]]*onClose[^\]]*\]\)/.test(sheet), "onClose in an effect's deps");
});
