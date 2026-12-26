import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

// The Prévia's badge sits in the screen's top-left corner, where a long title
// starts (owner 2026-12-22, mark 6 = A): with the title on the screen the
// badge is "Prévia 2/6", without it "Prévia · Hino · 2/6" as before. CSS asks
// what the renderer drew, so no second copy of its rules says when a title
// shows (the theme's, the item's, Camadas', an activity's); this holds the
// names it asks for.
const read = (p) => fs.readFileSync(new URL(`../../../${p}`, import.meta.url), "utf8");

test("the badge drops the name while the title is on the screen (462)", () => {
    const rule = read("src/components/console/console.css").split("\n").find((l) => l.startsWith(".console .prev-panel .kx-mon-screen:has(")) || "";
    assert.match(rule, /\.kx-mon-badge > \.kx-mon-t \{ display: none; \}$/, "the name alone: the word Prévia and the position stay");
    const asked = [...rule.match(/:has\((.*)\) \.kx-mon-badge/)[1].matchAll(/\.([\w-]+)/g)].map((m) => m[1]);
    assert.deepEqual(asked, ["ks-title", "ks-intro", "kl-title", "kl-v"]);
    const screen = read("src/components/screen/ScreenRenderer.jsx");
    assert.match(screen, /content\.title && <div className=\{`ks-title /);
    assert.match(screen, /className="ks-text ks-intro"/);
    assert.match(read("src/components/screen/ActivityView.jsx"), /content\.title && <div className="ks-title"/);
    // A Projeção with a drawing of its own: its Título element, with words in it.
    assert.match(read("src/components/screen/LayoutRenderer.jsx"), /`kl-el kl-\$\{el\.type\}/);
    assert.match(read("src/components/screen/LayoutRenderer.jsx"), /<div className="kl-v">/);
    // The screen holds both: the badge is the Monitor's child, beside what it draws.
    assert.match(read("src/components/console/CenterPanel.jsx"), /<span className="kx-mon-t" title=\{capTitle\}>/);
});
