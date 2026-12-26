import test from "node:test";
import assert from "node:assert/strict";
import { frontModules, reachable, revealPanel } from "./panelFront.js";
import { fromArrangement, fromBibleArrangement, fitDock, returnModule, moveModules, hideModule, pathOf } from "./dock.js";
import { DEFAULT_LAYOUT } from "./layout.js";

// The Ferramentas panel brought back on a notebook: it joins the Prévia as a tab.
const NB = { width: 1354, height: 656, tier: "medium", onairSpan: "columns" };
const notebook = () => returnModule(fromArrangement({}, NB), "abas", NB);
const fitNb = (d, more = {}) => fitDock(d, NB.width, NB.height, { gone: ["onair"], ...more });
const WIDE = { width: 1508, height: 768, tier: "wide", onairSpan: "columns" };

test("a panel behind another tab is not on screen: its pedidos are neither read nor silent (DEZ-364)", () => {
    const joined = fitNb(notebook());
    const front = frontModules(joined);
    assert.ok(front.includes("previa") && !front.includes("abas"), "joined by the size, the Prévia in front");
    assert.ok(frontModules(joined, { "[1,1,0]": "abas" }).includes("abas"), "the tab the operator clicked (DockView's shown)");
    assert.ok(!frontModules(joined, { "[1,1,0]": "abas" }).includes("previa"));
    assert.ok(frontModules(joined, { "[1,1,0]": "lib" }).includes("previa"), "one no longer in the group counts for nothing");
    // A group the operator made: the dock keeps its tab in front.
    const wide = fromArrangement({}, WIDE);
    const grouped = moveModules(wide, ["abas"], { kind: "group", path: pathOf(wide.tree, "setlist"), zone: "center" });
    const f = fitDock(grouped, WIDE.width, WIDE.height, { gone: ["onair"] });
    assert.ok(frontModules(f).includes("abas"), "dropped there, in front");
    assert.ok(!frontModules(f).includes("setlist"));
    // Folded to its header, away in a window, gone: not on screen.
    const plain = (more) => frontModules(fitDock(wide, WIDE.width, WIDE.height, { gone: ["onair"], ...more }));
    assert.ok(plain({}).includes("abas"));
    assert.ok(!plain({ folded: ["abas"] }).includes("abas"));
    assert.ok(!plain({ away: ["abas"] }).includes("abas"));
    assert.ok(!plain({}).includes("onair"));
    assert.deepEqual(frontModules(null), []);
});

test("a menu that leads to a tab shows the Ferramentas panel whatever hides it, in one layout (DEZ-365)", () => {
    const base = { ...DEFAULT_LAYOUT, folded: { camadas: true, abas: true }, tabs: { ...DEFAULT_LAYOUT.tabs, panel: ["notas"] } };
    const wide = fromArrangement({}, WIDE);
    const frameOf = (dock, layout) => fitDock(dock, WIDE.width, WIDE.height, { gone: ["onair"], folded: Object.keys(layout.folded) });
    // Folded, and its Pedidos tab unchecked: both at once (two writes in a row lost the first).
    const open = revealPanel(base, { dock: wide, frame: frameOf(wide, base), id: "abas", row: "panel", tab: "pedidos" });
    assert.deepEqual(open.layout.folded, { camadas: true });
    assert.ok(open.layout.tabs.panel.includes("pedidos") && open.layout.tabs.panel.includes("notas"));
    assert.equal(open.layout.dock, base.dock, "the arrangement stays the console's own");
    assert.equal(open.shown, null);
    assert.ok(frontModules(frameOf(wide, open.layout)).includes("abas"));
    // Behind the Setlist in a group the operator made: that group's tab.
    const at = pathOf(wide.tree, "abas");
    const grouped = moveModules(wide, ["setlist"], { kind: "group", path: at, zone: "center" });
    const behind = { ...base, folded: {}, dock: grouped };
    assert.ok(!frontModules(frameOf(grouped, behind)).includes("abas"));
    const front = revealPanel(behind, { dock: grouped, frame: frameOf(grouped, behind), id: "abas", row: "panel", tab: "chat" });
    assert.ok(frontModules(frameOf(front.layout.dock, front.layout)).includes("abas"));
    assert.equal(front.shown, null);
    // Joined with the Prévia by the window's size: nothing saved, the tab shown.
    const nb = notebook();
    const small = { ...DEFAULT_LAYOUT, dock: nb };
    const tab = revealPanel(small, { dock: nb, frame: fitNb(nb), id: "abas", row: "panel", tab: "pedidos" });
    assert.equal(tab.layout.dock, nb);
    assert.ok(frontModules(fitNb(nb), tab.shown).includes("abas"));
    // Already there: the same layout, so nothing is written.
    const seen = { ...DEFAULT_LAYOUT, folded: {} };
    assert.equal(revealPanel(seen, { dock: wide, frame: frameOf(wide, seen), id: "abas", row: "panel", tab: "avisos" }).layout, seen);
});

test("in the Bíblia, Texto behind another tab comes in front; the culto's dock is not touched", () => {
    const dock = moveModules(fromBibleArrangement({}), ["air"], { kind: "group", path: pathOf(fromBibleArrangement({}).tree, "reading"), zone: "center" });
    const fit = (d) => fitDock(d, 1354, 700, {});
    const layout = { ...DEFAULT_LAYOUT, bibleDock: dock };
    assert.ok(!frontModules(fit(dock)).includes("reading"));
    const to = revealPanel(layout, { dock, frame: fit(dock), id: "reading", at: "bibleDock" });
    assert.ok(frontModules(fit(to.layout.bibleDock)).includes("reading"));
    assert.equal(to.layout.dock, layout.dock);
});

test("folded on a notebook, the Ferramentas panel opened by Ver comes in front of the Prévia it then joins (DEZ-365)", () => {
    for (const [width, height, tier] of [[1354, 656, "medium"], [1228, 736, "medium"], [948, 536, "narrow"]]) {
        const opts = { width, height, tier, onairSpan: "columns" };
        const dock = returnModule(fromArrangement({}, opts), "abas", opts);
        const fit = (l) => fitDock(l.dock, width, height, { gone: ["onair"], folded: Object.keys(l.folded) });
        const layout = { ...DEFAULT_LAYOUT, dock, folded: { camadas: true, abas: true } };
        // A strip beside the Prévia: nothing joined yet.
        assert.ok(frontModules(fit(layout)).includes("previa") && !frontModules(fit(layout)).includes("abas"));
        const to = revealPanel(layout, { dock, frame: fit(layout), fit, id: "abas", row: "panel", tab: "chat" });
        assert.deepEqual(to.layout.folded, { camadas: true });
        assert.ok(frontModules(fit(to.layout), to.shown || {}).includes("abas"), `${width} × ${height}`);
    }
});

test("a Ferramentas panel in a window of its own is within reach though a smaller console has it in the tray (DEZ-365)", () => {
    const dock = fromArrangement({}, NB);
    assert.ok(dock.hidden.includes("abas"));
    assert.equal(reachable(DEFAULT_LAYOUT, dock, "abas"), false, "the words say where: Ver › Ferramentas");
    assert.equal(reachable({ ...DEFAULT_LAYOUT, detached: { abas: true } }, dock, "abas"), true, "its window comes forward");
    assert.equal(reachable(DEFAULT_LAYOUT, notebook(), "abas"), true);
    assert.equal(reachable(DEFAULT_LAYOUT, hideModule(notebook(), "abas"), "abas"), false);
});
