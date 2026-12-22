import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { typedNumber, fieldText, leftNumber } from "./numberField.js";

// A field as NumInput (kx.jsx) runs it: `keys` are what the field holds after
// each key. -> what it shows at each step, and the value at the end and once
// the field is left.
function type(value, keys, min, max) {
    let typed = null;
    const shows = [];
    // React puts the shown text back in the field: a key adds to that.
    let field = String(value);
    for (const k of keys) {
        field = k === "⌫" ? field.slice(0, -1) : field + k;
        const n = typedNumber(field, min, max);
        typed = { text: field, of: n ?? value, before: typed && typed.of === value ? typed.before : value };
        if (n !== null) value = n;
        field = String(fieldText(typed, value));
        shows.push(field);
    }
    return { value, shows, left: String(fieldText(null, leftNumber(typed, value) ?? value)) };
}

// DEZ-435: an empty field was a 1 at once, so 10 emptied and a 5 typed was 15.
test("a number emptied to type another gives that other one", () => {
    assert.deepEqual(type(10, ["⌫", "⌫", "5"], 1, 180), { value: 5, shows: ["1", "", "5"], left: "5" });
    assert.equal(type(5, ["⌫", "8"], 1, Infinity).value, 8, "a picture's seconds in an aviso");
    assert.equal(type(40, ["⌫", "⌫", "3", "0"], 2, 100).value, 30, "an element's width in the Editor de telas");
    assert.equal(type(12.5, ["⌫", "2"], 0, 100).value, 12.2);
});

test("an empty field, or half a number, is no change; past a limit it is the limit", () => {
    assert.equal(typedNumber("", 1, 180), null);
    assert.equal(typedNumber("  ", 1, 180), null);
    assert.equal(typedNumber("-", 1, 180), null);
    assert.equal(typedNumber("4,5", 0, 100), 4.5);
    assert.equal(typedNumber("230", 1, 180), 180);
    assert.equal(typedNumber("0", 1, 180), 1);
    assert.equal(type(10, ["0", "0"], 1, 180).left, "180", "leaving the field shows what it holds");
});

test("a field left empty has the number it had, not the one it passed by on the way", () => {
    assert.deepEqual(type(10, ["⌫", "⌫"], 1, 180), { value: 1, shows: ["1", ""], left: "10" });
    assert.equal(type(40, ["⌫", "⌫"], 2, 100).left, "40", "an element is not left 4 % wide");
    assert.equal(type(10, ["⌫", "⌫", "5", "⌫"], 1, 180).left, "10");
    assert.equal(type(10, ["⌫"], 1, 180).left, "1", "a number typed is that number");
    assert.equal(leftNumber(null, 10), null, "nothing typed");
    assert.equal(leftNumber({ text: "", of: 1, before: 10 }, 15), null, "a ready timer was clicked meanwhile");
});

test("a value changed from elsewhere while the field is being typed in shows at once", () => {
    assert.equal(fieldText({ text: "", of: 10 }, 10), "");
    assert.equal(fieldText({ text: "", of: 10 }, 15), 15, "a ready timer was clicked");
});

// A bare number field puts the clamped number back while it is being emptied.
test("a number field is NumInput or NumBox (kx.jsx), never a bare input", () => {
    const src = path.join(path.dirname(fileURLToPath(import.meta.url)), "../..");
    // These keep the text themselves: the splitter's % and LinesPicker's Outro.
    const own = ["components/console/kx.jsx", "components/console/LinesPicker.jsx"];
    const stray = [];
    const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).forEach((e) => {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) { if (e.name !== "ui") walk(p); return; }
        const file = path.relative(src, p).split(path.sep).join("/");
        if (/\.jsx$/.test(e.name) && !own.includes(file) && /<input\b[^>]*type="number"/.test(fs.readFileSync(p, "utf8"))) stray.push(file);
    });
    walk(src);
    assert.deepEqual(stray, []);
});
