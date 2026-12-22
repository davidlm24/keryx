import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

// What a class says to the eye an attribute says to a screen reader
// (DEZ-222): a <button> drawn as chosen has aria-pressed (on or off, or one
// of several), aria-current (the one of many) or its role's own state.

const SRC = fileURLToPath(new URL("..", import.meta.url));
function sources(dir, out = []) {
    for (const f of readdirSync(dir)) {
        const p = join(dir, f);
        if (statSync(p).isDirectory()) { if (relative(SRC, p).replace(/\\/g, "/") !== "components/ui") sources(p, out); }
        else if (/\.jsx$/.test(f)) out.push(p);
    }
    return out;
}

// Every <button …> opening tag: up to the ">" outside its braces and strings.
function buttons(text) {
    const tags = [];
    for (let at = text.indexOf("<button"); at >= 0; at = text.indexOf("<button", at + 1)) {
        let depth = 0;
        let end = at;
        for (; end < text.length; end += 1) {
            const ch = text[end];
            if (ch === "{") depth += 1;
            else if (ch === "}") depth -= 1;
            else if (ch === ">" && depth === 0) break;
        }
        tags.push({ tag: text.slice(at, end), line: text.slice(0, at).split("\n").length });
    }
    return tags;
}

test("a button drawn as chosen says so to a screen reader", () => {
    const bad = [];
    let seen = 0;
    for (const p of sources(SRC)) {
        for (const { tag, line } of buttons(readFileSync(p, "utf8"))) {
            const cls = /className=(\{[\s\S]*?\}(?=\s[a-zA-Z-]+=|\s*$)|"[^"]*")/.exec(tag)?.[1] || "";
            if (!/\bis-(on|sel|prev|selected|cur|active)\b/.test(cls)) continue;
            seen += 1;
            if (!/aria-(pressed|current|selected|checked|expanded)=/.test(tag)) bad.push(`${relative(SRC, p).replace(/\\/g, "/")}:${line}`);
        }
    }
    assert.ok(seen > 40, `the scan reads the buttons (${seen})`);
    assert.deepEqual(bad, []);
});

test("the quick jump reads its candidates as the search does: a combobox over a listbox", () => {
    const text = readFileSync(join(SRC, "components/console/BibleQuickJump.jsx"), "utf8");
    for (const part of [/role="combobox"/, /aria-activedescendant=/, /"listbox"/, /role="option"/, /aria-selected=/]) assert.match(text, part);
});
