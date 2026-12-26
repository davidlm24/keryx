import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { MODULES, normalizeDock, fromArrangement, fromBibleArrangement, defaultDock, moveModules, hideModule, returnModule, trayFlags, applyTrayFlags, defaultSize, setActive, resizeChild, fitDock, goneModules, lyricsOnAir, onAirHeight, bandOf, moveBand, allocate, minSize, leaves, nodeAt, pathOf, group, split, NEW_PX, ONAIR_H, ONAIR_PAGE_LINES, TEMAS_H, PANEL_HEAD, PLAYER_SLOT, rebaseDock, setDockMode, snapPct, dockMode, PCT_STEP, FOLD_STRIP, canFoldModule, programaNatural, dockMotion, easesBetween, GUTTER, dockLocked, setDockLock, withLockOf, setSplitWeights, resizeExact, evenExact, presetsForSplit, weightsLabel, parseWeights, toWeights, allocateWeights, bibleLocks, bibleBooksRoom, BIBLE_FIT_MAX, bibleStepped, BIBLE_STEPS_H, BIBLE_STEP_MODULES, PLAYER_IDLE_SLOT, idlePlayerIn, STACK_W } from "./dock.js";
import { tierFor } from "./layout.js";
import { presetChanged } from "./dockPresets.js";

const g = (...tabs) => group(tabs);
// The window band: the console's shape before the strip went under the
// columns beside the Setlist (2026-10-14). These tests index its paths; the
// columns band, the default, has its own test below.
const W = { onairSpan: "window", stack: false };
// The console of the 2026-10-13 audit: Biblioteca | Slides | Programa over
// Prévia · Ferramentas | Camadas, Temas and the Setlist, and under all of them,
// edge to edge, the No ar strip (2026-10-14).
const fourColumns = () => split("col", [split("row", [
    g("lib"), g("slides"),
    split("col", [g("programa"), split("row", [g("previa"), g("abas")], [444, null])], [null, 250]),
    split("col", [g("camadas"), g("temas"), g("setlist")], [280, TEMAS_H, null]),
], [260, 300, null, 320]), g("onair")], [null, ONAIR_H]);

test("the No ar strip under the columns beside the Setlist: the default band (owner 2026-10-14)", () => {
    const d = defaultDock({ stack: false });
    assert.equal(bandOf(d.tree, "onair"), "columns");
    // The root row: the strip's column (the Biblioteca, the Slides and the
    // centre over the strip) and the Setlist's column, 320 px, to the bottom.
    assert.equal(d.tree.dir, "row");
    assert.deepEqual(d.tree.sizes, [null, 320]);
    assert.deepEqual(leaves(d.tree.children[1]), ["camadas", "temas", "setlist"]);
    assert.deepEqual(d.tree.children[0].sizes, [null, ONAIR_H]);
    assert.deepEqual(leaves(d.tree.children[0].children[0]), ["lib", "slides", "programa", "previa", "abas"]);
    assert.deepEqual(d.tree.children[0].children[1], g("onair"));
    // Editar painéis › No ar: the strip moves between the bands and back.
    assert.deepEqual(moveBand(d, "window"), defaultDock(W));
    assert.deepEqual(moveBand(defaultDock(W), "columns"), d);
    assert.deepEqual(moveBand(d, "columns"), d, "already there");
    assert.equal(bandOf(defaultDock(W).tree, "onair"), "window");
    // A save with the strip elsewhere (a tab beside the Programa) gets the columns band.
    const old = normalizeDock({ tree: split("row", [g("lib"), g("programa", "onair"), split("col", [g("camadas"), g("setlist")], [300, null])], [260, null, 320]) });
    assert.equal(bandOf(old.tree, "onair"), "columns");
    assert.deepEqual(leaves(old.tree.children[0].children[0]), ["lib", "programa", "previa"], "the Prévia, required, came back beside them");
    assert.deepEqual(leaves(old.tree.children[1]), ["camadas", "temas", "setlist"], "Temas came in under Camadas (below)");
    // No row at the root to put the Setlist's column beside: the window band.
    const stacked = normalizeDock({ tree: split("col", [g("programa"), g("previa"), g("setlist"), g("onair")], [null, 300, 300, 104]) });
    assert.equal(bandOf(stacked.tree, "onair"), "window");
    assert.equal(bandOf(moveBand(stacked, "columns").tree, "onair"), "window", "falls back");
    // In the tray it stays there, whatever the band asked.
    const out = hideModule(d, "onair");
    assert.deepEqual(moveBand(out, "window"), out);
    assert.equal(bandOf(returnModule(out, "onair").tree, "onair"), "columns");
    assert.equal(bandOf(returnModule(out, "onair", W).tree, "onair"), "window");
    // The medium and narrow consoles keep the strip in the tray.
    assert.ok(fromArrangement({}, { width: 1354, height: 768, tier: "medium" }).hidden.includes("onair"));
});

test("the window band: the four-column console with the strip under every column", () => {
    // centre = 1908 − 326 − 266 − 306 = 1010; the Prévia 44 % = 444; 444 · 9/16 = 250 (the Prévia has no header nor button since 2026-10-14)
    assert.deepEqual(defaultDock(W), { tree: fourColumns(), hidden: [] });
});

test("an old layout migrates: its column order, stack order, hidden modules and sizes", () => {
    const d = fromArrangement({ order: { culto: ["live", "side", "lib", "slides"] }, stacks: { side: ["roteiro", "camadas"] }, hidden: { lib: true, camadas: true }, slidesW: 340, prevPct: 25 }, { width: 1500, ...W });
    // centre = 1500 − 326 − 346 = 828; 25 % = 207, at least the Prévia's 220; 220 · 9/16 = 124, the Prévia's 200 at least
    assert.deepEqual(d.tree, split("col", [split("row", [
        split("col", [g("programa"), split("row", [g("previa"), g("abas")], [220, null])], [null, 200]),
        g("setlist"),
        g("slides"),
    ], [null, 320, 340]), g("onair")], [null, ONAIR_H]));
    assert.deepEqual(d.hidden, ["lib", "camadas", "temas"], "Temas goes where Camadas goes");
    // The Setlist over Camadas: Camadas keeps its own height, Temas under it.
    assert.deepEqual(fromArrangement({ stacks: { side: ["roteiro", "camadas"] }, camadasH: 200 }, W).tree.children[0].children[3], split("col", [g("setlist"), g("camadas"), g("temas")], [null, 200, TEMAS_H]));
});

test("a saved dock is made safe: every module in exactly one place", () => {
    const d = normalizeDock({
        tree: { dir: "row", children: [{ tabs: ["lib", "lib", "nope"] }, { tabs: [] }, { dir: "col", children: [{ tabs: ["programa"] }], sizes: [null] }], sizes: [200, 100, null] },
        hidden: ["player", "programa", "camadas", "camadas"],
    });
    // Repeats and unknown ids go, the empty group goes, a split of one is its
    // child; the missing Prévia and Setlist come back at the right; the
    // player rides the Programa (never the tray); modules the save did not
    // place go to the tray.
    assert.deepEqual(d.tree, split("row", [g("lib"), g("programa"), g("previa"), g("setlist")], [200, null, NEW_PX, NEW_PX]));
    assert.deepEqual(d.hidden, ["camadas", "slides", "abas", "temas", "onair"]);
    assert.deepEqual(normalizeDock(null), { tree: split("row", [g("programa"), g("previa"), g("setlist")], [null, NEW_PX, NEW_PX]), hidden: ["lib", "slides", "abas", "camadas", "temas", "onair"] });
    assert.deepEqual(normalizeDock({ tree: "junk", hidden: "junk" }), normalizeDock(null));
});

test("a save from before Temas gets it under Camadas, not in the tray", () => {
    // Camadas over the Setlist: Temas comes in between, its height from the Setlist.
    const old = normalizeDock({ tree: split("row", [g("programa"), g("previa"), split("col", [g("camadas"), g("setlist")], [360, null])], [null, 300, 320]), hidden: [] });
    assert.deepEqual(nodeAt(old.tree, [2]), split("col", [g("camadas"), g("temas"), g("setlist")], [360, TEMAS_H, null]));
    assert.equal(old.hidden.includes("temas"), false);
    // Camadas alone in a row: the two become a column in its place.
    const row = normalizeDock({ tree: split("row", [g("programa"), g("camadas"), g("previa"), g("setlist")], [null, 280, 300, 320]) });
    assert.deepEqual(nodeAt(row.tree, [1]), split("col", [g("camadas"), g("temas")], [null, TEMAS_H]));
    // Camadas among tabs: one more tab.
    const tabs = normalizeDock({ tree: split("row", [g("programa", "camadas"), g("previa"), g("setlist")], [null, 300, 400]) });
    assert.deepEqual(nodeAt(tabs.tree, [0]), group(["programa", "camadas", "temas"], "programa"));
    // Camadas in the tray, or Temas already known: nothing moves.
    assert.deepEqual(normalizeDock({ tree: split("row", [g("programa"), g("previa"), g("setlist")], [null, 300, 320]), hidden: ["camadas"] }).hidden, ["camadas", "lib", "slides", "abas", "temas", "onair"]);
    assert.deepEqual(normalizeDock(defaultDock(W)), defaultDock(W));
});

test("one flexible child per split, the Programa's when there is a choice", () => {
    const row = (...kids) => normalizeDock({ tree: split("row", [...kids.map((k) => k[0]), g("setlist")], [...kids.map((k) => k[1]), 400]) }).tree.sizes;
    assert.deepEqual(row([g("lib"), 100], [g("programa"), 200], [g("previa"), 300]), [100, null, 300, 400]);
    assert.deepEqual(row([g("lib"), null], [g("previa"), null], [g("programa"), 300]), [null, NEW_PX, 300, 400], "the first of the flexible ones");
    assert.deepEqual(row([g("lib"), null], [g("programa"), null], [g("previa"), 300]), [NEW_PX, null, 300, 400], "the Programa's when it is one of them");
    const noProg = normalizeDock({ tree: split("row", [split("col", [g("programa"), g("previa")], [null, 200]), split("col", [g("lib"), g("slides")], [500, 400]), g("setlist")], [null, 300, 400]) });
    assert.deepEqual(noProg.tree.children[1].sizes, [null, 400], "the largest becomes flexible");
});

test("a split inside a split of the same direction merges into it", () => {
    const flexSlot = normalizeDock({ tree: split("row", [g("lib"), split("row", [g("slides"), g("programa")], [300, null]), g("previa"), g("setlist")], [200, null, 320, 400]) });
    assert.deepEqual(flexSlot.tree, split("row", [g("lib"), g("slides"), g("programa"), g("previa"), g("setlist")], [200, 300, null, 320, 400]));
    // A fixed slot: its flexible child keeps what was left of the slot.
    const fixedSlot = normalizeDock({ tree: split("row", [g("programa"), split("row", [g("slides"), g("lib")], [100, null]), g("previa"), g("setlist")], [null, 400, 320, 400]) });
    assert.deepEqual(fixedSlot.tree.sizes, [null, 100, 294, 320, 400]);
});

test("dropping in the middle of a group makes tabs", () => {
    const d = moveModules(defaultDock(W), ["camadas"], { kind: "group", path: [0, 2, 0], zone: "center" });
    assert.deepEqual(nodeAt(d.tree, [0, 2]), split("col", [group(["programa", "camadas"], "camadas"), split("row", [g("previa"), g("abas")], [444, null])], [null, 250]));
    assert.deepEqual(nodeAt(d.tree, [0, 3]), split("col", [g("temas"), g("setlist")], [TEMAS_H, null]), "Temas stays over the Setlist");
});

test("dropping on a side along the split inserts beside, halving a fixed neighbour", () => {
    // Half of the Biblioteca's 260, each kept at its minimum (Setlist 220, Biblioteca 260).
    const d = moveModules(defaultDock(W), ["setlist"], { kind: "group", path: [0, 0], zone: "left" });
    assert.deepEqual(leaves(d.tree), ["setlist", "lib", "slides", "programa", "previa", "abas", "camadas", "temas", "onair"]);
    assert.deepEqual(d.tree.children[0].sizes, [220, 260, 300, null, 320]);
    assert.deepEqual(nodeAt(d.tree, [0, 4]), split("col", [g("camadas"), g("temas")], [null, TEMAS_H]));
    const wide = moveModules(fromArrangement({ libW: 560 }, W), ["abas"], { kind: "group", path: [0, 0], zone: "right" });
    assert.deepEqual(wide.tree.children[0].sizes.slice(0, 2), [277, 277]);
    // Beside the flexible one: the new group gets the size it was given.
    const e = moveModules(defaultDock(W), ["lib"], { kind: "group", path: [0, 2, 1, 1], zone: "right" }, { px: 280 });
    assert.deepEqual(nodeAt(e.tree, [0, 1, 1]), split("row", [g("previa"), g("abas"), g("lib")], [444, null, 280]));
    // Over the Programa: the centre column takes it.
    const f = moveModules(defaultDock(W), ["slides"], { kind: "group", path: [0, 2, 0], zone: "top" }, { px: 180 });
    assert.deepEqual(nodeAt(f.tree, [0, 1]).sizes, [180, null, 250]);
});

test("dropping on a side across the split wraps the group in a new split", () => {
    const d = moveModules(defaultDock(W), ["slides"], { kind: "group", path: [0, 2, 1, 0], zone: "top" }, { px: 180 });
    assert.deepEqual(nodeAt(d.tree, [0, 1, 1, 0]), split("col", [g("slides"), g("previa")], [180, null]));
    assert.deepEqual(nodeAt(d.tree, [0, 1, 1]).sizes, [444, null], "the wrap keeps the Prévia's slot");
    assert.deepEqual(d.tree.children[0].sizes, [260, null, 320], "the column it left is gone");
    // The whole console: a new root.
    const one = { tree: group(["programa", "previa", "setlist"]), hidden: [] };
    const r = moveModules(one, ["setlist"], { kind: "group", path: [], zone: "bottom" }, { px: 250 });
    assert.deepEqual(r.tree, split("col", [g("programa", "previa"), g("setlist")], [null, 250]));
});

test("a drop onto where it already is changes nothing", () => {
    const d = defaultDock(W);
    assert.deepEqual(moveModules(d, ["programa"], { kind: "group", path: [0, 2, 0], zone: "center" }), d);
    assert.deepEqual(moveModules(d, ["programa"], { kind: "group", path: [0, 2, 0], zone: "left" }), d, "a lone tab beside itself");
    // One tab of several can leave its group for its own side.
    const tabs = normalizeDock({ tree: split("row", [g("programa", "camadas"), g("previa"), g("setlist")], [null, 300, 400]), hidden: ["temas"] });
    const out = moveModules(tabs, ["camadas"], { kind: "group", path: [0], zone: "right" }, { px: 280 });
    assert.deepEqual(out.tree, split("row", [g("programa"), g("camadas"), g("previa"), g("setlist")], [null, 280, 300, 400]));
});

test("the tray: modules leave the console; the Programa, the Prévia and the Setlist never do", () => {
    const d = hideModule(defaultDock(W), "camadas");
    assert.deepEqual(d.hidden, ["camadas"]);
    assert.deepEqual(nodeAt(d.tree, [0, 3]), split("col", [g("temas"), g("setlist")], [TEMAS_H, null]));
    assert.deepEqual(hideModule(defaultDock(W), "programa"), defaultDock(W));
    assert.deepEqual(hideModule(defaultDock(W), "setlist"), defaultDock(W));
    assert.deepEqual(moveModules(defaultDock(W), ["previa", "abas"], { kind: "tray" }), defaultDock(W));
    // Back from the tray onto the console.
    const back = moveModules(d, ["camadas"], { kind: "group", path: [0, 0], zone: "center" });
    assert.deepEqual(back.hidden, []);
    assert.deepEqual(back.tree.children[0].children[0], group(["lib", "camadas"], "camadas"));
});

test("the player rides the Programa until it is placed, and goes home instead of the tray", () => {
    // In a column the player comes in at its own height (100), whatever was asked.
    const placed = moveModules(defaultDock(W), ["player"], { kind: "group", path: [0, 3, 2], zone: "top" }, { px: 300 });
    assert.deepEqual(nodeAt(placed.tree, [0, 3]), split("col", [g("camadas"), g("temas"), g("player"), g("setlist")], [280, TEMAS_H, 100, null]));
    const underCamadas = moveModules(defaultDock(W), ["player"], { kind: "group", path: [0, 3, 1], zone: "bottom" });
    assert.deepEqual(nodeAt(underCamadas.tree, [0, 3]).sizes, [280, 120, 100, null], "a fixed neighbour gives up just that (down to its minimum)");
    assert.equal(minSize(g("player"), false, { playerDocked: false }), 100, "its panel header counts");
    assert.deepEqual(pathOf(placed.tree, "player"), [0, 3, 2]);
    const hidden = hideModule(placed, "player");
    assert.equal(pathOf(hidden.tree, "player"), null);
    assert.deepEqual(hidden.hidden, [], "never in the tray");
    assert.deepEqual(hidden.tree, defaultDock(W).tree);
    assert.deepEqual(moveModules(placed, ["player"], { kind: "home" }).tree, defaultDock(W).tree);
    assert.deepEqual(moveModules(defaultDock(W), ["lib"], { kind: "home" }), defaultDock(W), "only the player has a home");
});

test("back from the tray: to the default place, beside what is on screen", () => {
    const d = defaultDock(W);
    assert.deepEqual(returnModule(hideModule(d, "lib"), "lib", W), d);
    assert.deepEqual(returnModule(hideModule(d, "camadas"), "camadas", W), d, "over the Setlist, with its height");
    assert.deepEqual(leaves(returnModule(hideModule(d, "abas"), "abas", W).tree), leaves(d.tree));
    // The Slides gone too: the Biblioteca goes before the centre.
    const both = hideModule(hideModule(d, "lib"), "slides");
    assert.equal(leaves(returnModule(both, "lib", W).tree)[0], "lib");
    assert.deepEqual(returnModule(d, "lib", W), d, "not in the tray: nothing moves");
    // The No ar strip comes back across the whole console, at its height.
    assert.deepEqual(returnModule(hideModule(d, "onair"), "onair", W), d);
    const moved = hideModule(moveModules(d, ["setlist"], { kind: "group", path: [0, 0], zone: "left" }), "onair");
    assert.deepEqual(returnModule(moved, "onair", W).tree, split("col", [moved.tree, g("onair")], [null, ONAIR_H]));
});

test("back from the tray: where it was, beside the same neighbours (owner 2026-11-17)", () => {
    // Every module that can leave comes back exactly where it was, at every width.
    for (const tier of ["wide", "medium", "narrow"]) {
        const opts = { ...W, width: 1600, height: 900, tier };
        const d = defaultDock(opts);
        for (const id of leaves(d.tree).filter((m) => !MODULES[m].required && !MODULES[m].home)) {
            const out = hideModule(d, id);
            assert.ok(out.was?.[id], `${tier}: ${id} leaves a note of its place`);
            const back = returnModule(out, id, opts);
            assert.deepEqual(back.tree, d.tree, `${tier}: ${id} back in its place`);
            assert.equal(back.was, undefined, `${tier}: the note goes with it`);
        }
    }
    // The bug: the Slides came back beside the Programa, over the Prévia.
    const d = defaultDock(W);
    const slides = returnModule(hideModule(d, "slides"), "slides", W);
    assert.deepEqual(slides.tree, d.tree);
    assert.deepEqual(nodeAt(slides.tree, [0]).children.slice(0, 3).map(leaves), [["lib"], ["slides"], leaves(nodeAt(d.tree, [0, 2]))], "a column of its own beside the centre");
    // A dock arranged by hand: the Slides on the right of the centre comes back there.
    const moved = moveModules(d, ["slides"], { kind: "group", path: pathOf(d.tree, "abas"), zone: "right" });
    const at = pathOf(moved.tree, "slides");
    assert.deepEqual(pathOf(returnModule(hideModule(moved, "slides"), "slides", W).tree, "slides"), at);
    // As a tab beside Camadas: back as that tab.
    const tabs = moveModules(d, ["temas"], { kind: "group", path: pathOf(d.tree, "camadas"), zone: "center" });
    assert.deepEqual(nodeAt(returnModule(hideModule(tabs, "temas"), "temas", W).tree, pathOf(tabs.tree, "camadas")).tabs, ["camadas", "temas"]);
    // Its neighbours gone too: the default place, beside the whole column.
    const both = hideModule(hideModule(d, "slides"), "lib");
    const noNote = { ...both, was: { lib: both.was.lib } };
    assert.deepEqual(nodeAt(returnModule(noNote, "slides", W).tree, [0]).children.map(leaves)[0], ["slides"]);
    // The note rides the save and is dropped for a module not in the tray.
    assert.deepEqual(normalizeDock(JSON.parse(JSON.stringify(hideModule(d, "slides")))).was.slides.near, leaves(nodeAt(d.tree, [0, 2])));
    assert.equal(normalizeDock({ ...d, was: { lib: { near: ["slides"], side: "left" } } }).was, undefined);
});

test("switching tabs and resizing", () => {
    const tabs = moveModules(defaultDock(W), ["camadas"], { kind: "group", path: [0, 2, 0], zone: "center" });
    assert.equal(setActive(tabs, [0, 2, 0], "programa").tree.children[0].children[2].children[0].active, "programa");
    assert.deepEqual(setActive(tabs, [0, 2, 0], "lib"), tabs, "not a tab of that group");
    assert.equal(resizeChild(defaultDock(W), [0], 0, 400).tree.children[0].sizes[0], 400);
    assert.equal(resizeChild(defaultDock(W), [0], 0, 50).tree.children[0].sizes[0], 260, "never under the module's minimum");
    // The Biblioteca's floor holds its four tabs and the (+) (218 px) with room
    // to spare, as the Slides' 300 holds a 2-line verse (owner 2026-10-14).
    assert.equal(MODULES.lib.minW, 260);
    assert.equal(minSize(g("lib"), true), 260);
    assert.equal(resizeChild(defaultDock(W), [0], 1, -350).tree.children[0].sizes[1], 300, "a drag past the edge stops at the minimum");
    assert.deepEqual(resizeChild(defaultDock(W), [0], 2, 900), defaultDock(W), "the flexible one takes the rest");
    assert.equal(resizeChild(defaultDock(W), [], 1, 20).tree.sizes[1], 96, "the No ar strip: never under one row of cards");
});

test("a splitter's restore: the size the default console gives the same modules", () => {
    const d = defaultDock(W);
    assert.equal(defaultSize(d, [0], 0, W), 260);
    assert.equal(defaultSize(d, [0, 3], 0, W), 280);
    assert.equal(defaultSize(d, [0, 3], 1, W), TEMAS_H);
    assert.equal(defaultSize(d, [], 1, W), ONAIR_H);
    const moved = moveModules(d, ["camadas"], { kind: "group", path: [0, 0], zone: "center" });
    assert.equal(defaultSize(moved, [0], 0, W), null, "Biblioteca with Camadas: nothing to restore to");
});

test("sizes: fixed children keep theirs, then give way toward their minimums", () => {
    assert.deepEqual(allocate([260, 300, null, 320], [200, 300, 320, 280], 1890), [260, 300, 1010, 320]);
    assert.deepEqual(allocate([260, 300, null], [200, 200, 320], 800), [230, 250, 320]);
    // The Programa's minimum height includes the player riding under it.
    assert.equal(minSize(g("programa"), false), 172 + PLAYER_SLOT);
    assert.equal(minSize(g("programa"), false, { playerDocked: false }), 172);
    assert.equal(172 + PLAYER_SLOT, 244, "no header and a two-row player: the column needs what it did");
});

test("fitting: what does not fit side by side becomes tabs, the dock itself unchanged", () => {
    const d = defaultDock(W);
    const whole = fitDock(d, 1908, 1000);
    assert.deepEqual(whole.children.map((c) => [c.size, c.fold, c.gone]), [[886, undefined, undefined], [ONAIR_H, true, false]], "the No ar strip under every column");
    const wide = whole.children[0].frame;
    assert.deepEqual(wide.children.map((c) => c.size), [260, 300, 1010, 320]);
    assert.equal(JSON.stringify(wide).includes('"collapsed"'), false);
    // 1200 px: the side columns give way to their minimums; the centre is
    // too narrow for the Prévia and the Ferramentas panel side by side.
    const mid = fitDock(d, 1200, 700).children[0].frame;
    assert.deepEqual(mid.children.map((c) => Math.round(c.size)), [260, 300, 320, 302]);
    const bottom = mid.children[2].frame.children[1];
    assert.equal(Math.round(bottom.size), 328, "its 250 and what the Programa cannot use: 586 − 6 − 250 − (320 · 9/16 + 72)");
    assert.deepEqual({ ...bottom.frame, w: Math.round(bottom.frame.w), h: Math.round(bottom.frame.h) }, { kind: "group", path: [0, 2, 1], tabs: ["previa", "abas"], active: "previa", w: 320, h: 328, collapsed: true, target: [0, 2, 1, 0] });
    // 1000 px: the Biblioteca and the Slides join as tabs (the pair that
    // gives back the most room without touching the Programa); the rest stays.
    const small = fitDock(d, 1000, 700).children[0].frame;
    assert.deepEqual(small.children.map((c) => [c.index, Math.round(c.size), c.frame.tabs || c.frame.dir]), [[0, 300, ["lib", "slides"]], [2, 368, "col"], [3, 320, "col"]]);
    assert.deepEqual(small.children[0].frame.target, [0, 0]);
    assert.deepEqual(small.children.map((c) => c.at), [[0, 1], [2], [3]], "a splitter of the tabs resizes both");
    // 700 px: the Programa's column joins them too; Camadas and the Setlist stay apart.
    const narrow = fitDock(d, 700, 500).children[0].frame;
    assert.deepEqual(narrow.children.map((c) => c.frame.tabs || c.frame.dir), [["lib", "slides", "programa", "previa", "abas"], "col"]);
    // Nothing fits beside anything: one group of tabs over the strip.
    const tiny = fitDock(d, 400, 500).children[0].frame;
    assert.equal(tiny.collapsed, true);
    assert.deepEqual(tiny.tabs, ["lib", "slides", "programa", "previa", "abas", "camadas", "temas", "setlist"]);
    assert.deepEqual(tiny.target, [0, 0]);
});

test("the No ar strip exists only while lyrics are on air", () => {
    const song = { content: { kind: "lyrics", slides: [{ text: "a" }, { text: "b" }], index: 0 }, screen: "show" };
    assert.equal(lyricsOnAir(song), true);
    assert.equal(lyricsOnAir({ content: { kind: "bible", slides: [{ text: "Jo 3:16" }] } }), true, "a passage, free text: text slides too");
    assert.equal(lyricsOnAir(null), false);
    assert.equal(lyricsOnAir({ content: null }), false, "nothing on air, or Esc");
    assert.equal(lyricsOnAir({ content: { slides: [] } }), false);
    assert.equal(lyricsOnAir({ ...song, screen: "black" }), false, "Tela preta");
    assert.equal(lyricsOnAir({ ...song, screen: "logo" }), false);
    assert.equal(lyricsOnAir({ ...song, media: { url: "x.mp4" } }), false, "a video or a picture over it");
    assert.equal(lyricsOnAir({ ...song, tool: { mode: "timer" } }), false);
    assert.equal(lyricsOnAir({ ...song, communication: { item: {} } }), false, "an aviso");
    assert.equal(lyricsOnAir({ content: { kind: "presentation", slides: [{ text: "", image_url: "p1.jpg" }] } }), true, "a PDF's pages (Rodada F3)");
    assert.deepEqual(goneModules(song), []);
    assert.deepEqual(goneModules({}), ["onair"]);

    // Gone, it takes no room: the columns get the whole height, no gutter;
    // its place (and the dock) stay, so it comes back where it was.
    const d = defaultDock(W);
    const f = fitDock(d, 1908, 1000, { gone: ["onair"] });
    assert.deepEqual(f.children.map((c) => [c.index, c.size, c.fixed, Boolean(c.gone)]), [[0, 1000, false, false], [1, 0, true, true]]);
    assert.deepEqual(f.children[1].frame.path, [1]);
    assert.equal(f.children[0].frame.children[2].frame.children[0].size, 640, "the Programa takes the strip's 110 px up to its 16:9 (1010 · 9/16 + 72)");
    assert.deepEqual(fitDock(d, 1908, 1000, { gone: ["programa"] }), fitDock(d, 1908, 1000), "only a folding module folds");
});

test("the Programa never takes more than its 16:9: the rest goes to its neighbour (design audit C-51)", () => {
    assert.equal(programaNatural(false, 1010, 999), 568 + PLAYER_SLOT, "down a column: its width's 16:9 and the player");
    assert.equal(programaNatural(false, 1010, 999, false), 568, "the player placed elsewhere");
    assert.equal(programaNatural(true, 999, 432 + PLAYER_SLOT), 768, "across a row: its height's 16:9");
    // The wide console, nothing on air: the Programa is as tall as its screen
    // and the player, and the Prévia's band gets the rest — no empty band
    // under the player. The dock itself keeps the band's 250.
    const d = defaultDock(W);
    const centre = fitDock(d, 1908, 1000, { gone: ["onair"] }).children[0].frame.children[2].frame;
    assert.deepEqual(centre.children.map((c) => [c.size, c.fixed]), [[640, false], [354, true]]);
    assert.equal(nodeAt(d.tree, [0, 2]).sizes[1], 250);
    // With the strip on air the Programa is shorter than its 16:9: nothing moves.
    const onAir = fitDock(d, 1908, 1000).children[0].frame.children[2].frame;
    assert.deepEqual(onAir.children.map((c) => c.size), [886 - 6 - 250, 250]);
    // The operator's splitter still makes the band bigger (the Programa then
    // shorter than its 16:9), never the Programa past it.
    const taller = resizeChild(d, [0, 2], 1, 400);
    assert.deepEqual(fitDock(taller, 1908, 1000, { gone: ["onair"] }).children[0].frame.children[2].frame.children.map((c) => c.size), [594, 400]);
    // The player placed elsewhere: the screen alone.
    const placedPlayer = normalizeDock({ tree: split("row", [split("col", [g("programa"), split("row", [g("previa"), g("setlist")], [400, null])], [null, 300]), g("player")], [null, 300]) });
    const col = fitDock(placedPlayer, 1306, 1000).children[0].frame;
    assert.deepEqual(col.children.map((c) => c.size), [563, 1000 - 6 - 563]);
    // Across a row: its width past its height's 16:9 goes to the next one.
    const row = normalizeDock({ tree: split("row", [g("programa"), g("previa"), g("setlist")], [null, 300, 300]) });
    assert.deepEqual(fitDock(row, 1800, 500).children.map((c) => c.size), [761, 1800 - 12 - 300 - 761, 300]);
    // A locked or folded neighbour never takes it: the Programa keeps the room.
    const locked = { tree: split("col", [g("programa"), g("camadas")], [null, 200]), hidden: [] };
    assert.deepEqual(fitDock(locked, 400, 1000, { locked: { camadas: 150 } }).children.map((c) => c.size), [844, 150]);
});

test("medium: the centre is as wide as its screens can use, and the Slides take the rest (C-51)", () => {
    // A 1366 × 768 screen, the window maximized: a grid of 1354 × 654. The
    // centre whose Programa and band (Prévia | Biblioteca) use its whole width
    // there is 645 px; the Slides get the other 137.
    const spare = (d, w, h) => { const live = fitDock(d, w, h).children[1]; return live.size - programaNatural(true, 0, live.frame.children[0].size); };
    const medium = fromArrangement({}, { width: 1354, height: 654, tier: "medium" });
    assert.deepEqual(medium.tree.sizes, [437, null, 260]);
    assert.ok(Math.abs(spare(medium, 1354, 654)) <= 1, "the Programa fills the centre");
    assert.deepEqual(nodeAt(medium.tree, [1, 1]).sizes, [379, null], "the Prévia beside the Biblioteca, which keeps its 260");
    assert.deepEqual(fromArrangement({}, { width: 1268, height: 606, tier: "medium" }).tree.sizes, [394, null, 260], "1280 × 720");
    // 1240 × 800 (1228 × 722): the centre takes all the room, the Slides keep 300.
    assert.deepEqual(fromArrangement({}, { width: 1228, height: 722, tier: "medium" }).tree.sizes, [300, null, 260]);
    // The layout's own width for the Slides wins; the wide console keeps its columns.
    assert.deepEqual(fromArrangement({ slidesW: 300 }, { width: 1354, height: 654, tier: "medium" }).tree.sizes, [437, null, 260], "300 is every layout's default (layout.js)");
    assert.deepEqual(fromArrangement({ slidesW: 340 }, { width: 1354, height: 654, tier: "medium" }).tree.sizes, [340, null, 260]);
    assert.deepEqual(fromArrangement({}, { width: 1908, height: 654, tier: "wide", stack: false }).tree.children[0].children[0].sizes, [260, 300, null]);
    // Slides in the tray: nothing to give it to, and the Prévia is no larger for it.
    const noSlides = fromArrangement({ hidden: { slides: true } }, { width: 1354, height: 654, tier: "medium" });
    assert.deepEqual(noSlides.tree.sizes, [null, 260]);
    assert.deepEqual(nodeAt(noSlides.tree, [0, 1]).sizes, [379, null]);
    // The Biblioteca in the tray: the Prévia alone under the Programa, the two screens the same size.
    const noLib = fromArrangement({ hidden: { lib: true } }, { width: 1354, height: 654, tier: "medium" });
    assert.deepEqual(nodeAt(noLib.tree, [1]), split("col", [g("programa"), g("previa")], [null, 288]));
    // Narrow: the two screens as wide as the height lets both be; the Setlist takes the rest.
    assert.deepEqual(fromArrangement({}, { width: 1000, height: 600, tier: "narrow" }).tree.sizes, [300, null, 224]);
    assert.deepEqual(fromArrangement({}, { width: 948, height: 510, tier: "narrow" }).tree.sizes, [300, null, 252], "960 × 600");
});

test("the No ar strip is pinned to the bottom: never moved, only to the tray and back", () => {
    const d = defaultDock(W);
    const bottom = (dk) => { const t = dk.tree; const last = t.children?.[t.children.length - 1]; return t.dir === "col" && JSON.stringify(last?.tabs) === '["onair"]'; };
    assert.ok(bottom(d));
    // Never dragged elsewhere, and nothing goes into it or beside it.
    assert.deepEqual(moveModules(d, ["onair"], { kind: "group", path: [0, 3, 0], zone: "center" }), d);
    assert.deepEqual(moveModules(d, ["onair"], { kind: "edge", zone: "left" }), d);
    assert.deepEqual(moveModules(d, ["lib"], { kind: "group", path: pathOf(d.tree, "onair"), zone: "center" }), d);
    assert.deepEqual(moveModules(d, ["lib"], { kind: "group", path: pathOf(d.tree, "onair"), zone: "left" }), d);
    // A save with it somewhere else (as a tab beside Camadas, under the
    // Prévia) gets it back across the bottom, the rest as it was.
    const tabSave = normalizeDock({ tree: split("row", [g("lib"), g("programa", "onair"), split("col", [g("previa"), g("setlist")], [300, null])], [260, null, 320]) });
    assert.equal(bandOf(tabSave.tree, "onair"), "columns", "the default band (the window one for a W dock below)");
    assert.deepEqual(nodeAt(tabSave.tree, pathOf(tabSave.tree, "programa")).tabs, ["programa"]);
    // The tray and back: across the bottom again, whatever is on screen.
    const out = hideModule(d, "onair");
    assert.ok(out.hidden.includes("onair") && !pathOf(out.tree, "onair"));
    const back = returnModule(out, "onair", W);
    assert.ok(bottom(back) && !back.hidden.includes("onair"));
    assert.deepEqual(back.tree, d.tree);
});

test("locked heights: the console's, exact, with no splitter, only down a column", () => {
    const d = defaultDock(W);
    // The No ar strip at the height its lines ask, whatever the dock saved.
    const f = fitDock(d, 1908, 1000, { locked: { onair: 150 } });
    assert.deepEqual(f.children.map((c) => [c.size, Boolean(c.locked)]), [[844, false], [150, true]]);
    assert.deepEqual(f.children[1].frame.tabs, ["onair"]);
    // Gone wins: nothing on air, no room.
    assert.deepEqual(fitDock(d, 1908, 1000, { gone: ["onair"], locked: { onair: 150 } }).children.map((c) => c.size), [1000, 0]);
    // Camadas over the Setlist: Camadas exactly its list, the Setlist the rest.
    const side = fitDock(d, 1908, 1000, { locked: { camadas: 152 } }).children[0].frame.children[3].frame;
    assert.deepEqual(side.children.map((c) => [c.frame.tabs[0], Boolean(c.locked)]), [["camadas", true], ["temas", false], ["setlist", false]]);
    assert.equal(side.children[0].size, 152);
    // Across a row, or as a tab beside another module, the lock does not apply.
    const row = normalizeDock({ tree: split("row", [g("camadas"), g("programa"), g("previa"), g("setlist")], [300, null, 300, 300]), hidden: ["temas", "onair"] });
    assert.equal(JSON.stringify(fitDock(row, 1600, 900, { locked: { camadas: 152 } })).includes('"locked":true'), false);
    const tab = moveModules(d, ["camadas"], { kind: "group", path: pathOf(d.tree, "setlist"), zone: "center" });
    assert.equal(JSON.stringify(fitDock(tab, 1908, 1000, { locked: { camadas: 152 } })).includes('"locked":true'), false);
    // A locked child that was the flexible one: the largest free one takes the rest.
    const flex = normalizeDock({ tree: split("col", [g("camadas"), split("row", [g("programa"), g("previa"), g("setlist")], [null, 300, 300])], [null, 400]), hidden: ["temas", "onair"] });
    assert.deepEqual(fitDock(flex, 1600, 900, { locked: { camadas: 152 } }).children.map((c) => c.size), [152, 742]);
});

test("folded panels (Rodada F4): a header down a column, a strip across a row, one open child kept", () => {
    const d = defaultDock(W);
    const at = (f) => f.children.map((c) => [c.frame.tabs?.[0], c.size, Boolean(c.locked), Boolean(c.folded)]);
    // The right column (886 px under the 108 px strip): Camadas folded to its
    // header — the fold wins over its measured height — Temas measured, the
    // Setlist the rest.
    const f = fitDock(d, 1908, 1000, { folded: ["camadas"], locked: { camadas: 152, temas: 220 }, head: 28 });
    const side = f.children[0].frame.children[3].frame;
    assert.deepEqual(at(side), [["camadas", 28, true, true], ["temas", 220, true, false], ["setlist", 886 - 28 - 220 - 12, false, false]]);
    assert.deepEqual(side.children.map((c) => c.frame.fold), [{ dir: "col", on: true, can: true }, { dir: "col", on: false, can: true }, { dir: "col", on: false, can: true }]);
    // Across a row: the Biblioteca a 28 px strip, the Programa's column grows.
    const r = fitDock(d, 1908, 1000, { folded: ["lib"] }).children[0].frame;
    assert.deepEqual(r.children.map((c) => c.size), [FOLD_STRIP, 300, 1890 - FOLD_STRIP - 300 - 320, 320]);
    assert.deepEqual([r.children[0].locked, r.children[0].folded, r.children[0].frame.fold], [true, true, { dir: "row", on: true, can: true }]);
    // The Setlist and Temas folded: Camadas is the last open one — its
    // chevron cannot fold it, and it takes the rest instead of its list's height.
    const last = fitDock(d, 1908, 1000, { folded: ["setlist", "temas"], locked: { camadas: 152, temas: 220 } }).children[0].frame.children[3].frame;
    assert.deepEqual(at(last), [["camadas", 886 - 72 - 12, false, false], ["temas", PANEL_HEAD, true, true], ["setlist", PANEL_HEAD, true, true]]);
    assert.deepEqual(last.children[0].frame.fold, { dir: "col", on: false, can: false });
    // All three folded (a save from another width): the flexible one stays open.
    const all = fitDock(d, 1908, 1000, { folded: ["camadas", "temas", "setlist"] }).children[0].frame.children[3].frame;
    assert.deepEqual(at(all), [["camadas", PANEL_HEAD, true, true], ["temas", PANEL_HEAD, true, true], ["setlist", 886 - 72 - 12, false, false]]);
    assert.deepEqual(all.children[2].frame.fold, { dir: "col", on: false, can: false });
    // The No ar strip folded is its header; gone (no lyrics on air), no room at all.
    assert.deepEqual(fitDock(d, 1908, 1000, { folded: ["onair"], locked: { onair: 150 }, head: 28 }).children.map((c) => c.size), [1000 - 6 - 28, 28]);
    assert.deepEqual(fitDock(d, 1908, 1000, { folded: ["onair"], gone: ["onair"] }).children.map((c) => c.size), [1000, 0]);
    // The Programa, the Prévia and the player never fold; as a tab beside
    // another module, or alone at the root, a module has no fold either.
    assert.deepEqual(["programa", "previa", "player", "lib", "setlist", "reading", "air"].map(canFoldModule), [false, false, false, true, true, false, false]);
    const plain = fitDock(d, 1908, 1000);
    assert.equal(JSON.stringify(fitDock(d, 1908, 1000, { folded: ["programa", "previa"] })), JSON.stringify(plain));
    const live = plain.children[0].frame.children[2].frame;
    assert.equal(live.children[0].frame.fold, undefined, "the Programa has no chevron");
    const tab = moveModules(d, ["camadas"], { kind: "group", path: pathOf(d.tree, "setlist"), zone: "center" });
    const tabSide = fitDock(tab, 1908, 1000, { folded: ["camadas", "setlist"] }).children[0].frame.children[3].frame;
    assert.deepEqual(tabSide.children[1].frame.tabs, ["setlist", "camadas"]);
    assert.equal(tabSide.children[1].frame.fold, undefined);
    assert.equal(tabSide.children[1].folded, undefined);
    assert.equal(fitDock(normalizeDock({ tree: g("programa", "previa", "setlist") }), 800, 600, { folded: ["setlist"] }).fold, undefined);
    // Nothing folded: the frames are the same as before, but for `fold`.
    assert.equal(JSON.stringify(plain).includes('"folded"'), false);
});

test("the Bíblia's panels never fold (owner 2026-10-16)", () => {
    const d = defaultDock({ env: "biblia" });
    assert.equal(["books", "chapters", "verses", "reading", "air"].some(canFoldModule), false);
    // A fold saved before (layout.folded) is ignored: the same frames, and no chevron.
    const plain = fitDock(d, 1908, 1000);
    assert.equal(JSON.stringify(fitDock(d, 1908, 1000, { folded: ["books", "chapters", "verses", "reading", "air"] })), JSON.stringify(plain));
    assert.equal(plain.children[1].frame.fold, undefined);
    assert.equal(plain.children[0].frame.children[0].frame.fold, undefined);
});

test("the No ar strip is as tall as the slide with the most lines", () => {
    assert.equal(onAirHeight([]), ONAIR_H, "never under the default strip");
    assert.equal(onAirHeight([{ text: "a\nb" }]), Math.max(ONAIR_H, 76 + 2 * 18));
    assert.equal(onAirHeight([{ text: "a\nb" }, { text: "a\nb\nc\nd" }]), 76 + 4 * 18, "4 lines a slide (the song's editor)");
    assert.ok(onAirHeight([{ text: "1\n2\n3\n4\n5\n6" }]) > onAirHeight([{ text: "1\n2\n3\n4" }]), "a whole stanza");
    assert.equal(onAirHeight([{ text: "a\nb\nc" }], 32), 76 + 3 * 18 - 4, "a compact header is 4 px shorter");
    assert.equal(onAirHeight([{ text: "", image_url: "p1.jpg", label: "Página 1" }]), 76 + ONAIR_PAGE_LINES * 18, "a presentation's page: a thumbnail of ONAIR_PAGE_LINES lines");
});

test("lyrics that are one slide never hide the Programa and the Prévia: the strip stops where they need the room (DEZ-363)", () => {
    const joined = (f) => (f.kind === "group" ? (f.collapsed ? [f.tabs] : []) : f.children.flatMap((ch) => joined(ch.frame)));
    const strip = (f) => (f.kind === "group" ? null : f.children.reduce((a, ch) => a ?? (ch.frame.tabs?.[0] === "onair" ? ch.size : strip(ch.frame)), null));
    const lines = (n) => onAirHeight([{ text: Array.from({ length: n }, () => "verso").join("\n") }]);
    for (const [w, h, tier] of [[1908, 968, "wide"], [1524, 752, "wide"], [1428, 788, "wide"], [1354, 656, "medium"], [948, 536, "narrow"]]) {
        for (const onairSpan of ["columns", "window"]) {
            const opts = { width: w, height: h, tier, onairSpan };
            const base = fromArrangement({}, opts);
            const d = leaves(base.tree).includes("onair") ? base : returnModule(base, "onair", opts);
            // What joins as tabs by itself at this size, the strip at its smallest.
            const own = joined(fitDock(d, w, h, { locked: { onair: ONAIR_H } }));
            if (tier !== "narrow") assert.deepEqual(own, [], `${w} × ${h}`);
            for (const n of [1, 4, 8, 15, 25, 40]) {
                const f = fitDock(d, w, h, { locked: { onair: lines(n) } });
                assert.deepEqual(joined(f), own, `${n} lines at ${w} × ${h} (${onairSpan})`);
                assert.ok(strip(f) >= ONAIR_H && strip(f) <= lines(n), `${n} lines at ${w} × ${h}: ${strip(f)}`);
            }
        }
    }
    // Room for it: as tall as its slides, as before.
    const d = fromArrangement({}, { width: 1908, height: 968 });
    assert.equal(strip(fitDock(d, 1908, 968, { locked: { onair: lines(15) } })), lines(15));
    // `capped` says its slides are taller than it: only then it scrolls down.
    const capped = (f) => (f.kind === "group" ? false : f.children.some((ch) => ch.capped || capped(ch.frame)));
    assert.equal(capped(fitDock(d, 1908, 968, { locked: { onair: lines(15) } })), false);
    assert.equal(capped(fitDock(d, 1908, 968, { locked: { onair: lines(25) } })), true);
});

// The Bíblia's dock: the same engine, its own modules.
const bible = () => split("row", [
    split("col", [g("books"), g("chapters"), g("verses")], [320, 200, null]),
    g("reading"),
    g("air"),
], [300, null, 400]);

test("the Bíblia: its default dock is the three columns it had", () => {
    assert.deepEqual(defaultDock({ env: "biblia" }), { env: "biblia", tree: bible(), hidden: [] });
    // An old arrangement: the text first, the pickers in another order, a wider picker column.
    const d = fromBibleArrangement({ order: { biblia: ["reading", "picker", "air"] }, stacks: { picker: ["verses", "books", "chapters"] }, bibleSelW: 340 });
    assert.deepEqual(d.tree, split("row", [
        g("reading"),
        split("col", [g("verses"), g("books"), g("chapters")], [200, 320, null]),
        g("air"),
    ], [null, 340, 400]));
});

test("the Bíblia: only its modules, its required ones back, the environment kept", () => {
    const d = normalizeDock({ env: "biblia", tree: split("row", [g("reading", "lib"), g("programa")], [null, 300]), hidden: ["slides", "books"] });
    assert.equal(d.env, "biblia");
    assert.deepEqual(leaves(d.tree), ["reading", "air"], "culto modules are not the Bíblia's; No ar comes back");
    // "Versão e busca" (bhead) folded into Livros and the text's header (2026-10-14): an old save loses it.
    const old = normalizeDock({ env: "biblia", tree: split("row", [split("col", [g("bhead"), g("books"), g("chapters"), g("verses")], [132, 320, 200, null]), g("reading"), g("air")], [300, null, 400]) });
    assert.deepEqual(old.tree, bible(), "the picker column closes up without it");
    assert.deepEqual(d.hidden, ["books", "chapters", "verses"]);
    // The culto never takes the Bíblia's modules.
    assert.equal(leaves(normalizeDock({ tree: g("programa", "reading") }).tree).includes("reading"), false);
    const off = hideModule(defaultDock({ env: "biblia" }), "books");
    assert.equal(off.env, "biblia");
    assert.deepEqual(off.hidden, ["books"]);
    assert.deepEqual(hideModule(defaultDock({ env: "biblia" }), "air"), defaultDock({ env: "biblia" }), "No ar never leaves");
    assert.deepEqual(returnModule(off, "books", W), defaultDock({ env: "biblia" }));
    const tabs = moveModules(defaultDock({ env: "biblia" }), ["chapters"], { kind: "group", path: [0, 0], zone: "center" });
    assert.equal(tabs.env, "biblia");
    assert.deepEqual(nodeAt(tabs.tree, [0, 0]), group(["books", "chapters"], "chapters"));
    assert.equal(defaultSize(defaultDock({ env: "biblia" }), [], 2), 400);
});

test("the Bíblia fits the smallest window side by side", () => {
    const f = fitDock(defaultDock({ env: "biblia" }), 960, 600);
    assert.equal(JSON.stringify(f).includes('"collapsed"'), false);
    // 948 px: the side columns give way in proportion to their room (100 px
    // each: the pickers column is 200 px at least since "Versão e busca" left).
    assert.deepEqual(f.children.map((c) => Math.round(c.size)), [244, 360, 344]);
});

test("a console never edited, under the wide tier: the Setlist has the right column (G1 = A)", () => {
    // 1354 × 768: Slides | Programa over (Prévia | Biblioteca) | Setlist. The
    // Slides keep the whole height, the Biblioteca sits beside the Prévia.
    const medium = fromArrangement({}, { width: 1354, height: 768, tier: "medium" });
    assert.deepEqual(medium.tree, split("row", [
        g("slides"),
        split("col", [g("programa"), split("row", [g("previa"), g("lib")], [480, null])], [null, 270]),
        g("setlist"),
    ], [336, null, 260]));
    assert.deepEqual(medium.hidden, ["camadas", "temas", "abas", "onair"]);
    // Nothing joins as tabs, and the Setlist is as tall as the console.
    const fit = fitDock(medium, 1354, 768);
    assert.deepEqual(fit.children.map((c) => Math.round(c.size)), [336, 746, 260]);
    assert.equal(fit.children[1].frame.children[1].frame.kind, "split", "no tabs at 1366");
    assert.equal(fit.children[2].frame.h, 768);
    // 1240 × 800 (1228 × 722), the mockup's numbers: Programa 656 wide, Prévia 390.
    const small = fitDock(fromArrangement({}, { width: 1228, height: 722, tier: "medium" }), 1228, 722);
    assert.equal(Math.round(small.children[1].size), 656);
    assert.equal(Math.round(small.children[1].frame.children[1].frame.children[0].size), 390);
    // Narrow: the Biblioteca over the Slides (the stack's order, the Slides the
    // taller), the Programa over a Prévia of its size, the Setlist at the right.
    const narrow = fromArrangement({ stacks: { source: ["slides", "lib"] } }, { width: 1000, height: 700, tier: "narrow" });
    assert.deepEqual(narrow.tree, split("row", [
        split("col", [g("slides"), g("lib")], [389, null]),
        split("col", [g("programa"), g("previa")], [null, 263]),
        g("setlist"),
    ], [300, null, 220]));
    // 960 × 600: both screens 384 wide, the Slides taller than the Biblioteca.
    const notebook = fitDock(fromArrangement({}, { width: 948, height: 510, tier: "narrow" }), 948, 510);
    assert.deepEqual(notebook.children[0].frame.children.map((c) => [c.frame.tabs[0], Math.round(c.size)]), [["lib", 222], ["slides", 282]]);
    assert.deepEqual(notebook.children[1].frame.children.map((c) => Math.round(c.frame.w)), [384, 384]);
    assert.equal(Math.round(notebook.children[1].frame.children[1].size), 216, "the Prévia's 16:9");
    assert.equal(notebook.children[2].frame.h, 510);
    // Padrão follows the width too.
    assert.deepEqual(defaultDock({ width: 1354, height: 768, tier: "medium" }), medium);
});

test("back from the tray at medium width: Camadas over the Setlist, as in the wide console", () => {
    const medium = fromArrangement({}, { width: 1354, height: 768, tier: "medium" });
    const back = returnModule(medium, "camadas", { width: 1354, height: 768, tier: "medium" });
    assert.deepEqual(nodeAt(back.tree, [2]), split("col", [g("camadas"), g("setlist")], [280, null]));
    assert.deepEqual(back.hidden, ["temas", "abas", "onair"], "Temas stays in the tray: Camadas shows the themes then");
});

test("Ver's module switches over the tray: off goes to the tray, on comes back to its place", () => {
    const ids = ["lib", "slides", "camadas"];
    const d = defaultDock(W);
    assert.deepEqual(trayFlags(d, ids), { lib: false, slides: false, camadas: false });
    const off = applyTrayFlags(d, { camadas: true }, ids, W);
    assert.deepEqual(off.hidden, ["camadas"]);
    assert.deepEqual(trayFlags(off, ids), { lib: false, slides: false, camadas: true });
    assert.deepEqual(applyTrayFlags(off, {}, ids), d, "back over the Setlist");
    assert.equal(applyTrayFlags(d, { lib: false }, ids), d, "nothing changed: the same dock");
    // A module outside the switches passed (here the Ferramentas panel) keeps its tray.
    const abas = hideModule(d, "abas");
    assert.deepEqual(applyTrayFlags(abas, {}, ids).hidden, ["abas"]);
});

test("Por %: the proportions survive a smaller box (owner 2026-10-15, Rodada D)", () => {
    const free = normalizeDock({ tree: fourColumns(), hidden: [] });
    assert.equal(dockMode(free), "free");
    const pct = setDockMode(free, "pct", 1908, 1000);
    assert.equal(dockMode(pct), "pct");
    assert.deepEqual(pct.ref, { w: 1908, h: 1000 });
    // Normalizing (a save read back, any edit) keeps the mode.
    assert.deepEqual(normalizeDock(pct).ref, { w: 1908, h: 1000 });
    assert.equal(dockMode(hideModule(pct, "temas")), "pct");
    const cols = (f) => f.children[0].frame.children.map((c) => c.size);
    // At the box it was made for, pct draws what free draws.
    assert.deepEqual(cols(fitDock(pct, 1908, 1000)), cols(fitDock(free, 1908, 1000)));
    // In a box 0.9 as wide, the fixed columns keep their share; free keeps pixels.
    const small = cols(fitDock(pct, 1717, 1000));
    assert.equal(small[0], MODULES.lib.minW); // 195 would be under its minimum
    assert.ok(Math.abs(small[3] - 288) <= 1, `side ${small[3]}`);
    assert.equal(cols(fitDock(free, 1717, 1000))[3], 320);
    // Minimums still win: the Slides never go under theirs.
    const tiny = cols(fitDock(pct, 1000, 1000));
    assert.ok(tiny[1] >= MODULES.slides.minW || tiny.length < 4);
});

test("Por %: rebase makes the sizes the ones drawn, and Livre keeps them", () => {
    const pct = setDockMode(normalizeDock({ tree: fourColumns(), hidden: [] }), "pct", 1908, 1000);
    const re = rebaseDock(pct, 954, 1000);
    assert.deepEqual(re.ref, { w: 954, h: 1000 });
    assert.equal(nodeAt(re.tree, [0]).sizes[3], 160);
    // Back to Livre: the pixels on screen stay, the mode goes.
    const free = setDockMode(pct, "free", 954, 1000);
    assert.equal(dockMode(free), "free");
    assert.equal(free.ref, undefined);
    assert.equal(nodeAt(free.tree, [0]).sizes[3], 160);
    // A free dock is never rebased.
    assert.equal(rebaseDock(free, 100, 100), free);
    // A save with a broken ref keeps pct and draws as free until rebased.
    const odd = normalizeDock({ ...pct, ref: { w: 0, h: "x" } });
    assert.equal(dockMode(odd), "pct");
    assert.equal(odd.ref, undefined);
    assert.deepEqual(fitDock(odd, 1000, 900).w, 1000);
});

test("Por %: splitters snap to 5 %", () => {
    assert.equal(PCT_STEP, 5);
    assert.equal(snapPct(312, 1000), 300);
    assert.equal(snapPct(326, 1000), 350);
    assert.equal(snapPct(324, 1000), 300);
    assert.equal(snapPct(5, 1000), 50);
    assert.equal(snapPct(999, 1000), 950);
    assert.equal(snapPct(100, 0), 100);
});

test("dockMotion: folds, the strip and measured heights ease; a new window or shape does not (POL-01)", () => {
    const d = defaultDock(W);
    const locked = { camadas: 152, temas: 220 };
    const open = dockMotion(fitDock(d, 1908, 1000, { locked, gone: ["onair"] }));
    // Folding the Setlist (the right column's flexible child) eases, and
    // every cell keeps a size to ease from and to (none collapses to 0).
    const shut = dockMotion(fitDock(d, 1908, 1000, { locked, gone: ["onair"], folded: ["setlist"] }));
    assert.equal(easesBetween(open, shut), true);
    assert.equal(easesBetween(shut, open), true);
    assert.equal(open.shape, shut.shape);
    const changed = Object.keys(open.sizes).filter((k) => Math.abs(open.sizes[k] - shut.sizes[k]) > 1);
    assert.ok(changed.length >= 2);
    assert.ok(changed.every((k) => open.sizes[k] > 0 && shut.sizes[k] > 0));
    // The No ar strip coming: eased; Camadas measuring another height: eased.
    assert.equal(easesBetween(open, dockMotion(fitDock(d, 1908, 1000, { locked }))), true);
    assert.equal(easesBetween(open, dockMotion(fitDock(d, 1908, 1000, { locked: { ...locked, camadas: 300 }, gone: ["onair"] }))), true);
    // Nothing changed, another window size, another arrangement: drawn at once.
    assert.equal(easesBetween(open, dockMotion(fitDock(d, 1908, 1000, { locked, gone: ["onair"] }))), false);
    assert.equal(easesBetween(open, dockMotion(fitDock(d, 1600, 900, { locked, gone: ["onair"], folded: ["setlist"] }))), false);
    const moved = moveModules(d, ["camadas"], { kind: "group", path: [0, 2, 0], zone: "center" });
    assert.equal(easesBetween(open, dockMotion(fitDock(moved, 1908, 1000, { locked, gone: ["onair"] }))), false);
    assert.equal(easesBetween(null, open), false);
});

// ---------- Rodada P4 (owner 2026-10-22): Travar fora da edição, Exato ----------

const bibleDock = () => fromBibleArrangement({});
const rootSizes = (f) => f.children.map((c) => Math.round(c.size));

test("Travar fora da edição: the flag rides on the dock, through every change", () => {
    const d = bibleDock();
    assert.equal(dockLocked(d), false);
    const on = setDockLock(d, true);
    assert.equal(on.lock, true);
    assert.equal(setDockLock(on, true), on, "the same dock when nothing changes");
    assert.equal(dockLocked(normalizeDock(on)), true, "a save read back");
    assert.equal(dockLocked(resizeChild(on, [], 0, 280)), true);
    assert.equal(dockLocked(setDockMode(on, "pct", 1240, 700)), true);
    assert.equal(dockLocked(setDockMode(on, "exact", 1240, 700)), true);
    const culto = setDockLock(defaultDock({ width: 1908, height: 900 }), true);
    assert.equal(dockLocked(hideModule(culto, "temas")), true);
    assert.equal(dockLocked(moveBand(culto, "window")), true);
    assert.equal(setDockLock(on, false).lock, undefined);
    // A dock coming in (a named arrangement, another tier's) takes the switch as it is.
    assert.equal(dockLocked(withLockOf(d, on)), true);
    assert.equal(dockLocked(withLockOf(on, d)), false);
});

test("Exato: 33 · 33 · 34 holds exactly at any window size (Rodada P4-2)", () => {
    const ex = setDockMode(bibleDock(), "exact", 1240, 700);
    assert.equal(dockMode(ex), "exact");
    assert.deepEqual(ex.ref, { w: 1240, h: 700 });
    const third = setSplitWeights(ex, [], [33, 33, 34]);
    assert.deepEqual(third.tree.weights, [33, 33, 34]);
    for (const w of [1908, 1600, 1400]) {
        const f = fitDock(third, w, 800);
        const room = w - 2 * GUTTER;
        assert.equal(f.exact, true);
        assert.equal(f.room, room);
        f.children.forEach((c, i) => assert.ok(Math.abs(c.size - (room * [33, 33, 34][i]) / 100) < 1e-9, `${w}: ${c.size}`));
        // The last one takes the rounding (flex), the others are fixed.
        assert.deepEqual(f.children.map((c) => c.fixed), [true, true, false]);
    }
    // No 5 % snap: what was set is what is kept, through a save read back.
    assert.deepEqual(normalizeDock(JSON.parse(JSON.stringify(third))).tree.weights, [33, 33, 34]);
    assert.deepEqual(setSplitWeights(ex, [], [25, 50, 25]).tree.weights, [25, 50, 25]);
    // Only an exact dock, and one number per child.
    assert.equal(setSplitWeights(ex, [], [50, 50]).tree.weights.length, 3);
    assert.equal(setSplitWeights(bibleDock(), [], [33, 33, 34]).tree.weights, undefined);
});

test("Exato: minimums, locked heights and folds still win", () => {
    const third = setSplitWeights(setDockMode(bibleDock(), "exact", 1240, 700), [], [33, 33, 34]);
    // At 1100 the text's third (359) is under its minimum: it takes 360, the
    // other two share what is left by their weights (33 : 34).
    const f = fitDock(third, 1100, 600);
    const [a, b, c] = f.children.map((ch) => ch.size);
    assert.equal(b, MODULES.reading.minW);
    assert.ok(Math.abs(a / c - 33 / 34) < 1e-9);
    assert.ok(Math.abs(a + b + c - (1100 - 2 * GUTTER)) < 1e-9);
    // At 960 No ar's share is under its minimum too: both take theirs.
    const [, b9, c9] = fitDock(third, 960, 600).children.map((ch) => ch.size);
    assert.deepEqual([b9, c9], [MODULES.reading.minW, MODULES.air.minW]);
    // The picker column in Exato: Capítulos locked to its cells; Livros and
    // Versículos share the rest by their weights.
    const col = setSplitWeights(third, [0], [50, 20, 30]);
    const pf = fitDock(col, 1240, 700, { locked: { chapters: 150 } }).children[0].frame;
    const [books, chapters, verses] = pf.children.map((ch) => ch.size);
    assert.equal(chapters, 150);
    assert.ok(Math.abs(books / verses - 50 / 30) < 1e-9);
    assert.equal(pf.room, 700 - 2 * GUTTER - 150);
    assert.equal(pf.wsum, 80);
    // A fold wins over the weights.
    const culto = setDockMode(defaultDock({ width: 1908, height: 900 }), "exact", 1908, 900);
    const side = pathOf(culto.tree, "setlist").slice(0, -1);
    const folded = fitDock(culto, 1908, 900, { folded: ["camadas"] });
    const sideFrame = side.reduce((fr, i) => fr.children.find((ch) => ch.index === i).frame, folded);
    assert.equal(sideFrame.children.find((ch) => ch.folded).size, PANEL_HEAD);
});

test("Exato: going in and out keeps what is on screen", () => {
    const free = bibleDock();
    const before = rootSizes(fitDock(free, 1240, 700));
    const ex = setDockMode(free, "exact", 1240, 700);
    assert.deepEqual(rootSizes(fitDock(ex, 1240, 700)), before);
    // The weights follow the box; then back to Livre at another size: those pixels stay.
    const third = setSplitWeights(ex, [], [33, 33, 34]);
    const at = fitDock(third, 1600, 700);
    const out = setDockMode(third, "free", 1600, 700, at);
    assert.equal(dockMode(out), "free");
    assert.equal(out.tree.weights, undefined);
    assert.deepEqual(rootSizes(fitDock(out, 1600, 700)), rootSizes(at));
    // Por % from Exato: no weights either.
    assert.equal(setDockMode(third, "pct", 1600, 700).tree.weights, undefined);
    // A Livre dock never keeps weights a save may carry.
    assert.equal(normalizeDock({ ...free, tree: { ...free.tree, weights: [1, 2, 3] } }).tree.weights, undefined);
});

test("Exato: a splitter trades weight between its two sides, in whole %", () => {
    const third = setSplitWeights(setDockMode(bibleDock(), "exact", 1240, 700), [], [33, 33, 34]);
    const f = fitDock(third, 1240, 700);
    // Dragging the second gap to 40 % of the room: the text gets 40, No ar 27, the first keeps 33.
    const moved = resizeExact(third, f, 1, 2, f.room * 0.403);
    assert.deepEqual(moved.tree.weights, [33, 40, 27]);
    // Typed: as typed (no snap, no rounding to whole %).
    assert.deepEqual(resizeExact(third, f, 0, 1, f.room * 0.315, 0).tree.weights, [31.5, 34.5, 34]);
    // Never under a minimum: the text stays at 360 px at least.
    const squeezed = resizeExact(third, f, 0, 1, f.room);
    const g = fitDock(squeezed, 1240, 700);
    assert.ok(g.children[1].size >= MODULES.reading.minW - 1e-9);
    // The double click: both sides share evenly.
    assert.deepEqual(evenExact(moved, fitDock(moved, 1240, 700), 1, 2).tree.weights, [33, 33.5, 33.5]);
    // Not an exact dock: nothing.
    const free = bibleDock();
    assert.equal(resizeExact(free, fitDock(free, 1240, 700), 0, 1, 400).tree.weights, undefined);
});

test("Exato: a structural edit keeps the weights of the splits it does not touch", () => {
    const culto = setDockMode(defaultDock({ width: 1908, height: 900 }), "exact", 1908, 900);
    const root = nodeAt(culto.tree, []);
    assert.equal(root.weights.length, root.children.length);
    const w = [...root.weights];
    // Temas to the tray: the root's weights stay; the side column's are made anew.
    const off = hideModule(culto, "temas");
    assert.deepEqual(nodeAt(off.tree, []).weights, w);
    const side = nodeAt(off.tree, pathOf(off.tree, "setlist").slice(0, -1));
    assert.equal(side.weights.length, side.children.length);
    assert.ok(Math.abs(side.weights.reduce((a, b) => a + b, 0) - 100) < 0.05);
});

test("Exato: presets, labels and what is typed", () => {
    assert.deepEqual(presetsForSplit(2), [[50, 50]]);
    assert.deepEqual(presetsForSplit(3), [[33, 33, 34], [25, 50, 25]]);
    assert.deepEqual(presetsForSplit(4), []);
    assert.equal(weightsLabel([33, 33.5, 33.5]), "33 · 33,5 · 33,5");
    assert.deepEqual(parseWeights("33 33 34", 3), [33, 33, 34]);
    assert.deepEqual(parseWeights("33,5 · 66,5", 2), [33.5, 66.5]);
    assert.deepEqual(parseWeights("1/2", 2), [1, 2]);
    assert.equal(parseWeights("50", 2), null);
    assert.equal(parseWeights("0 100", 2), null);
    assert.deepEqual(toWeights([1, 2]), [33.33, 66.67]);
    assert.deepEqual(allocateWeights([50, 50], [100, 400], 600), [200, 400]);
    assert.deepEqual(allocateWeights([1, 1, 2], [0, 0, 0], 400), [100, 100, 200]);
});

test("bibleLocks: Livros, Capítulos and Versículos stay stacked at 1366 × 768", () => {
    // Compacta at 1366 × 768: a 654 px column, 32 px headers. Salmos' 150
    // chapters and the 66 books both reach 40 %: with Versículos' minimum
    // the column overflowed and fitDock joined Livros and Capítulos as tabs.
    const d = fromBibleArrangement({});
    const h = 654, head = 32;
    const groups = (f) => f.children[0].frame.children.map((ch) => ch.frame.tabs.join(" "));
    const naive = { books: head + Math.round(h * BIBLE_FIT_MAX), chapters: head + Math.round(h * BIBLE_FIT_MAX) };
    assert.deepEqual(groups(fitDock(d, 1366, h, { locked: naive, head })), ["books chapters", "verses"]);
    const locks = bibleLocks(d, { books: 324, chapters: 600, verses: 0 }, h, head);
    // Livros whole, never capped at 40 % (owner 2026-10-29, mockup R6).
    assert.equal(locks.books, head + 324);
    assert.equal(locks.chapters, h - 2 * GUTTER - MODULES.verses.minH - locks.books);
    assert.equal(locks.verses, 0);
    const f = fitDock(d, 1366, h, { locked: locks, head });
    assert.deepEqual(groups(f), ["books", "chapters", "verses"]);
    assert.ok(f.children[0].frame.children[2].size >= MODULES.verses.minH);
    // A short book (Rute): nothing to give, the measured heights as they are.
    assert.deepEqual(bibleLocks(d, { books: 324, chapters: 34, verses: 60 }, h, head), { books: head + 324, chapters: head + 34, verses: head + 60 });
    // Books taller than the column allows: up to what Capítulos' and
    // Versículos' minimums leave (bibleBooksRoom), Capítulos at its minimum.
    const room = bibleBooksRoom(d, h, head);
    assert.equal(room, h - 2 * GUTTER - MODULES.chapters.minH - MODULES.verses.minH - head);
    const big = bibleLocks(d, { books: 900, chapters: 600, verses: 300 }, h, head);
    assert.equal(big.books, head + room);
    assert.equal(big.chapters, MODULES.chapters.minH);
    assert.deepEqual(groups(fitDock(d, 1366, h, { locked: big, head })), ["books", "chapters", "verses"]);
    // 1920 × 1080 (a 1000 px column), Salmos 119: the books with names
    // take 694 px; Capítulos and Versículos share the rest, both in pages.
    const wide = bibleLocks(d, { books: 658, chapters: 643, verses: 700 }, 1000, 36);
    const rest = 1000 - 2 * GUTTER - wide.books;
    assert.equal(wide.books, 694);
    assert.equal(wide.chapters, rest - Math.floor(rest / 2));
    assert.ok(wide.verses >= Math.floor(rest / 2));
    // Never under a module's minimum (a column too short for even that
    // joins them, as before).
    const tiny = bibleLocks(d, { books: 400, chapters: 400 }, 300, head);
    assert.equal(tiny.chapters, MODULES.chapters.minH);
    assert.equal(tiny.books, MODULES.books.minH);
    // The operator's own arrangement (Livros beside the text): left alone.
    const apart = moveModules(d, ["books"], { kind: "group", path: pathOf(d.tree, "reading"), zone: "left" });
    assert.notDeepEqual(pathOf(apart.tree, "books").slice(0, -1), pathOf(apart.tree, "chapters").slice(0, -1));
    assert.deepEqual(bibleLocks(apart, { books: 324, chapters: 600 }, h, head), { books: head + 324, chapters: naive.chapters, verses: 0 });
    assert.equal(bibleBooksRoom(apart, h, head), 0);
});

test("bibleVersionsHome: the version band on Livros, else above the No ar screen (Rodada R, R2b)", async () => {
    const { bibleVersionsHome } = await import("./dock.js");
    const d = fromBibleArrangement({});
    assert.equal(bibleVersionsHome(d), "books");
    assert.equal(bibleVersionsHome(hideModule(d, "books")), "air", "Livros in the tray");
    assert.equal(bibleVersionsHome(null), "air");
});

test("a panel in a window of its own (fitDock's away): no room, its place kept, nothing else moves", () => {
    const d = defaultDock({ stack: false });
    const plain = fitDock(d, 1908, 1000, { gone: ["onair"] });
    assert.deepEqual(fitDock(d, 1908, 1000, { gone: ["onair"], away: [] }), plain, "nothing away: the same frame");
    const f = fitDock(d, 1908, 1000, { gone: ["onair"], away: ["lib"] });
    const cols = f.children[0].frame.children[0].frame;
    // The Biblioteca's column: size 0, gone, its path kept (the dock is untouched).
    assert.deepEqual([cols.children[0].size, cols.children[0].gone, cols.children[0].fixed], [0, true, true]);
    assert.deepEqual(cols.children[0].frame.path, [0, 0, 0]);
    assert.deepEqual(cols.children[0].frame.tabs, [], "nothing of it is drawn in the console");
    assert.deepEqual(cols.children[0].frame.away, ["lib"]);
    // The Slides keep their width; the centre takes the Biblioteca's room.
    assert.equal(cols.children[1].size, 300);
    assert.equal(cols.children[2].size, 1582 - 300 - GUTTER);
    // The Setlist (required: never the tray) leaves the same way.
    const side = fitDock(d, 1908, 1000, { gone: ["onair"], away: ["setlist"] }).children[1].frame;
    assert.deepEqual(side.children.map((c) => Boolean(c.gone)), [false, false, true]);
    assert.equal(nodeAt(d.tree, pathOf(d.tree, "setlist")).tabs[0], "setlist", "still in the tree");
    // A group of tabs leaves its away tab out and keeps the rest.
    const tabbed = normalizeDock({ tree: split("row", [g("programa"), split("col", [g("camadas", "temas"), g("setlist"), g("previa")], [200, null, 200])], [null, 320]), hidden: [] });
    const grp = fitDock(tabbed, 1600, 900, { away: ["temas"] }).children[1].frame.children[0].frame;
    assert.deepEqual([grp.tabs, grp.active, grp.away], [["camadas"], "camadas", ["temas"]]);
    // Only the culto's modules: a Bíblia id changes nothing.
    assert.deepEqual(fitDock(d, 1908, 1000, { gone: ["onair"], away: ["books"] }), plain);
    // Coming back eases (same shape, another motion), as the No ar strip does.
    assert.equal(easesBetween(dockMotion(plain), dockMotion(f)), true);
    // Its minimum no longer counts where it was.
    assert.equal(minSize(nodeAt(d.tree, [0, 0]), true, { playerDocked: true, away: new Set(["lib", "slides"]) }, false), MODULES.previa.minW + MODULES.abas.minW + GUTTER, "the centre alone: the Prévia beside the Ferramentas panel");
});

test("bibleStepped: a short default column shows the three grids as one, in steps", () => {
    const d = fromBibleArrangement({});
    // 960 × 600 (510 px of column) and 1280 × 720 (630): in steps.
    assert.equal(bibleStepped(d, 510), true);
    assert.equal(bibleStepped(d, 630), true);
    // 1366 × 768 (678 px) keeps the three grids; nothing is measured yet at 0.
    assert.equal(bibleStepped(d, 678), false);
    assert.equal(bibleStepped(d, BIBLE_STEPS_H), false);
    assert.equal(bibleStepped(d, 0), false);
    // Only the default column: with Capítulos in the tray the operator arranged it.
    assert.equal(bibleStepped(hideModule(d, "chapters"), 510), false);
    assert.deepEqual(BIBLE_STEP_MODULES, ["chapters", "verses"]);
});

test("fitDock merged: Capítulos and Versículos take no room and Livros gets the column", () => {
    const d = fromBibleArrangement({});
    const h = 510;
    const col = (f) => f.children.find((c) => c.frame.kind === "split").frame;
    const three = col(fitDock(d, 948, h, {}));
    assert.equal(three.children.filter((c) => c.size > 0).length, 3, "the three grids stacked");
    const one = col(fitDock(d, 948, h, { merged: BIBLE_STEP_MODULES }));
    const open = one.children.filter((c) => !c.gone && c.size > 0);
    assert.equal(open.length, 1, "one panel left in the column");
    assert.deepEqual(open[0].frame.tabs, ["books"]);
    assert.equal(open[0].size, h, "Livros takes the whole column, no gap kept for the others");
    // An unknown id is ignored; the culto's `away` rule (its modules only) is untouched.
    assert.deepEqual(fitDock(d, 948, h, { merged: ["nope"] }), fitDock(d, 948, h, {}));
    assert.deepEqual(fitDock(d, 948, h, { away: ["chapters"] }), fitDock(d, 948, h, {}));
});

test("the idle player's strip: the Programa's column gives 36 px to the band, its screen the same size (G3 = A)", () => {
    // 1240 × 800: Slides | Programa over (Prévia | Biblioteca) | Setlist.
    const d = fromArrangement({}, { width: 1228, height: 722, tier: "medium" });
    const live = (f) => f.children[1].frame;
    const playing = fitDock(d, 1228, 722);
    const idle = fitDock(d, 1228, 722, { playerIdle: true });
    const give = PLAYER_SLOT - PLAYER_IDLE_SLOT;
    assert.equal(give, 36);
    assert.equal(live(playing).children[0].size - live(idle).children[0].size, give, "the Programa's cell is shorter by the slot it does not use");
    assert.equal(live(idle).children[1].size - live(playing).children[1].size, give, "the band under it takes them");
    // The screen (the cell less its slot, 16:9) is the same in both: nothing but the band moves.
    assert.equal(live(playing).children[0].size - PLAYER_SLOT, live(idle).children[0].size - PLAYER_IDLE_SLOT);
    assert.equal(idlePlayerIn(idle), true);
    assert.equal(idlePlayerIn(playing), false);
    // A Programa already squeezed gives nothing: its screen would grow idle and shrink when a media starts.
    const wide = fromArrangement({}, { width: 1908, height: 700, tier: "wide", stack: false });
    assert.deepEqual(fitDock(wide, 1908, 700, { gone: ["onair"], playerIdle: true }), fitDock(wide, 1908, 700, { gone: ["onair"] }));
    assert.equal(idlePlayerIn(fitDock(wide, 1908, 700, { gone: ["onair"], playerIdle: true })), false);
    // The player placed as a module of its own: no slot under the Programa to shorten.
    const apart = moveModules(d, ["player"], { kind: "group", path: [2], zone: "bottom" });
    assert.ok(pathOf(apart.tree, "player"));
    assert.equal(idlePlayerIn(fitDock(apart, 1228, 722, { playerIdle: true })), false);
});

test("a big monitor stacks the centre: the Programa over a Prévia of its size, the Ferramentas panel in a column (J6 = B)", () => {
    // A maximized window on a 1920 × 1080 monitor: the console's grid 1908 × 942.
    const d = fromArrangement({}, { width: 1908, height: 942 });
    assert.equal(bandOf(d.tree, "onair"), "columns", "the strip keeps its band beside the Setlist");
    const over = d.tree.children[0].children[0];
    assert.deepEqual(leaves(over), ["lib", "slides", "programa", "previa", "abas"]);
    // 1908 − 326 − 266 − 306 = 1010 for the centre and the Ferramentas panel; two 16:9 screens and the
    // player fit (942 − 6 − 72) · 16/9 / 2 = 768 wide; the Ferramentas panel's 300 + 6 leave 704.
    assert.deepEqual(over.sizes, [260, 300, 704, null]);
    assert.deepEqual(over.children[2], split("col", [g("programa"), g("previa")], [Math.round((704 * 9) / 16) + PLAYER_SLOT, null]));
    assert.deepEqual(over.children[3], g("abas"));
    const centre = (f) => f.children[0].frame.children[0].frame.children[2].frame;
    // Nothing on air: the Programa 704 × 396, the Prévia's cell as tall or taller.
    const quiet = centre(fitDock(d, 1908, 942, { gone: ["onair"] }));
    assert.equal(quiet.children[0].size - PLAYER_SLOT, 396);
    assert.ok(quiet.children[1].size >= 396);
    // Lyrics on air: the strip takes its room from the Prévia; the Programa keeps its size.
    const air = centre(fitDock(d, 1908, 942, { locked: { onair: 112 } }));
    assert.equal(air.children[0].size, quiet.children[0].size);
    assert.ok(air.children[1].size < quiet.children[1].size);
    // A wider monitor: the screens stop at what the height fits; the Ferramentas panel takes the rest.
    const big = fromArrangement({}, { width: 2548, height: 1300 }).tree.children[0].children[0];
    assert.equal(big.sizes[2], Math.floor(((1300 - GUTTER - PLAYER_SLOT) * 16) / 9 / 2));
    // Under STACK_W (a 1600 or 1680 monitor) the four columns stay.
    assert.ok(STACK_W > 1668 && STACK_W <= 1788);
    const smaller = fromArrangement({}, { width: 1668, height: 942 }).tree.children[0].children[0];
    assert.equal(smaller.children.length, 3);
    assert.deepEqual(leaves(smaller.children[2]), ["programa", "previa", "abas"]);
});

test("a splitter's restore gives the console's own size at every width, not the big monitor's (DEZ-368)", () => {
    const sizes = [[1908, 968], [1700, 900], [1428, 788], [1354, 656], [1228, 736], [948, 536]];
    for (const [width, height] of sizes) {
        const opts = { width, height, tier: tierFor(width), onairSpan: "columns" };
        const dock = fromArrangement({}, opts);
        let fixed = 0;
        const walk = (n, path) => {
            if (!n.children) return;
            n.children.forEach((ch, i) => {
                if (n.sizes[i] !== null) { fixed += 1; assert.equal(defaultSize(dock, path, i, opts), n.sizes[i], `${width} × ${height} · ${leaves(ch).join("+")}`); }
                walk(ch, [...path, i]);
            });
        };
        walk(dock.tree, []);
        assert.ok(fixed > 0);
    }
});

test("the No ar strip comes back to the band it was in, and the default with that band is not \"alterada\" (DEZ-369)", () => {
    for (const onairSpan of ["columns", "window"]) {
        const opts = { width: 1908, height: 968, tier: "wide", onairSpan };
        const dock = fromArrangement({}, opts);
        assert.equal(bandOf(dock.tree, "onair"), onairSpan);
        const back = returnModule(hideModule(dock, "onair"), "onair", opts);
        assert.equal(bandOf(back.tree, "onair"), onairSpan);
        assert.deepEqual(back.tree, dock.tree);
        assert.equal(presetChanged({ dock: defaultDock(opts) }, dock), false);
    }
});

test("what builds the default again is told the window it is for (DEZ-368, DEZ-369)", () => {
    // Without the options these answer for a big monitor with the default band.
    const at = (file) => readFileSync(new URL(file, import.meta.url), "utf8");
    const page = at("../../pages/Console.jsx");
    const view = at("../../components/console/Dock.jsx");
    for (const call of page.match(/returnModule\([^)]*\)/g)) assert.match(call, /, (dockOpts|envDockOpts)\)$/, call);
    for (const call of view.match(/defaultSize\([^)]*\)/g)) assert.match(call, /, dockOpts\)$/, call);
    assert.match(page, /<DockView frame=\{dockFrame\}[^>]*dockOpts=\{dockOpts\}/);
    assert.match(page, /padraoDock = useMemo\(\(\) => defaultDock\(dockOpts\), \[mainSize\.w, mainSize\.h, tier, layout\.onairSpan\]\)/);
});
