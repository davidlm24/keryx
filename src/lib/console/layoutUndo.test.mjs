// node --test src/lib/console/layoutUndo.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { layoutUndo } from "./layoutUndo.js";
import { DEFAULT_LAYOUT, restoreEnv, switchTier } from "./layout.js";

const hand = { tree: { dir: "row", children: [{ tabs: ["programa"], active: "programa" }, { tabs: ["setlist"], active: "setlist" }], sizes: [null, 400] }, hidden: ["lib"], lock: true };
const small = { tree: { tabs: ["programa"], active: "programa" }, hidden: [] };
const bible = { env: "biblia", tree: { tabs: ["texto"], active: "texto" }, hidden: [] };
const mine = { ...DEFAULT_LAYOUT, dockTier: "wide", dock: hand, dockPreset: "p1", bibleDock: bible, tierDocks: { medium: { dock: small, dockPreset: null } },
    folded: { lib: true }, detached: { abas: true }, tabs: { ...DEFAULT_LAYOUT.tabs, lib: ["letras"] }, multiview: true, density: "compact", trayFromChurch: false };
// What Ver › Restaurar painéis leaves (Console.jsx restoreLayout).
const allBack = (l) => ({ ...DEFAULT_LAYOUT, hidden: l.hidden, trayFromChurch: false, dockPresets: l.dockPresets || [] });
const settled = (l, tier = "wide") => switchTier(l, tier);

test("Restaurar painéis: Desfazer brings back every arrangement, the tabs, the folds and the windows (DEZ-367)", () => {
    const after = allBack(mine);
    const back = layoutUndo(mine, after)(settled(after));
    assert.deepEqual(back, mine);
});

test("Padrão and the banner's Restaurar: the environment's own only", () => {
    const after = restoreEnv(mine, "culto");
    const undo = layoutUndo(mine, after);
    assert.deepEqual(undo(after), mine);
    // The Bíblia arranged meanwhile stays as it is now.
    const now = { ...after, bibleDock: { ...bible, lock: true } };
    assert.equal(undo(now).bibleDock, now.bibleDock);
    assert.deepEqual(undo(now).dock, hand);
});

test("what changed meanwhile and the restore did not touch stays", () => {
    const after = restoreEnv(mine, "culto");
    const now = { ...after, folded: { ...after.folded, slides: true }, tabs: { ...after.tabs, panel: ["chat"] }, libShowKey: false };
    const back = layoutUndo(mine, after)(now);
    assert.deepEqual(back.folded, { slides: true, lib: true }, "Camadas open again, the Biblioteca folded, the Slides as now");
    assert.deepEqual(back.tabs.panel, ["chat"]);
    assert.equal(back.libShowKey, false);
    assert.deepEqual(back.detached, { abas: true });
});

test("a named arrangement picked over one made by hand", () => {
    const after = { ...mine, dock: small, dockPreset: "p2" };
    assert.deepEqual(layoutUndo(mine, after)(after), mine);
});

test("another width meanwhile (Win+P): it goes back to its own tier, not over the notebook's", () => {
    const after = { ...restoreEnv(mine, "culto") };
    const now = switchTier(after, "medium");
    const back = layoutUndo(mine, after)(now);
    assert.equal(back.dockTier, "medium");
    assert.deepEqual(back.dock, now.dock);
    assert.deepEqual(back.tierDocks.wide, { dock: hand, dockPreset: "p1" });
    assert.deepEqual(switchTier(back, "wide").dock.tree, hand.tree);
    // Restaurar painéis forgot the notebook's too: it comes back on screen there.
    const all = allBack(mine);
    const there = layoutUndo(mine, all)(switchTier(settled(all), "medium"));
    assert.deepEqual(there.dock, small);
    assert.deepEqual(there.tierDocks.wide, { dock: hand, dockPreset: "p1" });
});

test("nothing replaced: no Desfazer to offer", () => {
    const fresh = { ...DEFAULT_LAYOUT, dockTier: "wide", trayFromChurch: false };
    assert.equal(layoutUndo(fresh, restoreEnv(fresh, "culto")), null);
    assert.equal(layoutUndo(fresh, allBack(fresh)), null, "the tier on screen is no arrangement");
});
