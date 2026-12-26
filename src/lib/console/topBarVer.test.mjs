import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { MODULES as DOCK } from "./dock.js";
import { MODULES } from "./layoutChoices.js";

// "veja em Ver › Ferramentas": the toasts name a button of the top bar, so the bar
// has one with that word on it (owner 2026-12-22, mark 9 = A; since 0.2.37 it
// was only an arrow beside "Editar painéis"). Read from the sources.
const src = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const read = (p) => fs.readFileSync(path.join(src, p), "utf8");
const files = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(path.join(dir, e.name)) : /\.(jsx?|mjs)$/.test(e.name) && !e.name.includes(".test.") ? [path.join(dir, e.name)] : []));

test("the bar's Ver says Ver, by its text and by its name (143)", () => {
    const button = read("components/console/TopBar.jsx").match(/<button [^>]*className=\{`[^`]*\btb-ver\b[\s\S]*?<\/button>/)?.[0] || "";
    assert.match(button, />\s*Ver\s*<Icon name="chevron-down"/, "the word is on the button");
    assert.match(button, /title=\{verTitle\} aria-label=\{verTitle\}/);
    assert.match(read("components/console/TopBar.jsx"), /const verTitle = `Ver · painéis e densidade/, "its name starts with the word seen");
    assert.match(read("components/console/Popovers.jsx"), /className="pop kx-pop" label="Ver"/, "the menu it opens has the same name");
});

test("what is said to be in Ver is in Ver (143)", () => {
    const said = files(src).flatMap((f) => fs.readFileSync(f, "utf8").split("\n").filter((l) => !/^\s*(\/\/|\*|\/\*|\{\/\*)/.test(l)).flatMap((l) => [...l.matchAll(/ em Ver(?: › ([^"`<]*))?/g)].map((m) => m[1] || "")));
    assert.ok(said.length >= 6, `the messages that send someone there: ${said.length}`);
    const rows = MODULES.map(([, label]) => label);
    for (const place of new Set(said.filter(Boolean))) assert.ok(rows.some((row) => place.startsWith(row)), `Ver has no row for: ${place}`);
});

test("Ver and the panel's own header say the same name", () => {
    for (const [id, label] of MODULES) assert.equal(label, DOCK[id].name, id);
});

test("the dot of what is new on Ver is gold, whatever the bell's red one says (143)", () => {
    const css = read("components/console/console.css");
    // Both are .tb-bell-dot: the gold one needs more weight than the red.
    assert.match(css, /\.tb-bell-dot\.tb-new-dot \{ background: var\(--brand\); \}/);
    assert.doesNotMatch(css, /\.topbar \.tb-new-dot \{/);
});
