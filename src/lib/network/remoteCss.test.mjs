import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// The phone's stylesheet: one selector, one component. A class two components
// share takes the later rule's look and leaks its own (DEZ-395: the musicians'
// note and the explanation card were both .rm-note).
test("remote.css never declares a selector twice with another value for the same property", () => {
    const css = readFileSync(new URL("../../components/network/remote.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    const seen = new Map();
    const clashes = [];
    let depth = 0;
    let at = 0;
    let head = "";
    // The top level only: a media or container query is an override by design.
    for (const m of css.matchAll(/[{}]/g)) {
        const text = css.slice(at, m.index);
        at = m.index + 1;
        if (m[0] === "{") {
            if (depth === 0) head = text.trim();
            depth++;
            continue;
        }
        depth--;
        if (depth !== 0 || head.startsWith("@")) continue;
        for (const selector of head.split(",").map((s) => s.trim().replace(/\s+/g, " "))) {
            const had = seen.get(selector) || {};
            for (const line of text.split(";")) {
                const i = line.indexOf(":");
                if (i < 0) continue;
                const [prop, value] = [line.slice(0, i).trim(), line.slice(i + 1).trim()];
                if (prop in had && had[prop].value !== value && had[prop].block !== m.index) clashes.push(`${selector} { ${prop} }`);
                had[prop] = { value, block: m.index };
            }
            seen.set(selector, had);
        }
    }
    assert.deepEqual(clashes, []);
});
