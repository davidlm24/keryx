import test from "node:test";
import assert from "node:assert/strict";
import { PANEL_TABS, DEFAULT_TABS, normalizeRow, normalizeTabs, toggleTab, showTab, tabsMenu, shownTabs, activeTab, libMediaKinds } from "./panelTabs.js";
import { attachModule } from "./detach.js";
import { DEFAULT_LAYOUT, restoreEnv } from "./layout.js";

test("the panel beside the Prévia and the Biblioteca: what each offers and shows by default", () => {
    assert.deepEqual(PANEL_TABS.panel.map((t) => t.id), ["notas", "avisos", "timers", "pedidos", "chat", "ferramentas", "historico"]);
    // The panel is Ferramentas (owner 2026-12-26): no tab of its own has that name.
    assert.equal(PANEL_TABS.panel.find((t) => t.id === "ferramentas").name, "Relógio");
    assert.deepEqual(DEFAULT_TABS.panel, ["notas", "avisos", "timers"], "Pedidos and Chat have the balloon (2026-12-26), still in the eye");
    assert.deepEqual(DEFAULT_TABS.lib, ["letras", "imagens", "videos"], "the Biblioteca is songs and media only (2026-11-09)");
    assert.deepEqual(PANEL_TABS.lib.map((t) => t.id), ["letras", "imagens", "videos", "audios", "apresentacoes"], "Áudios and Apresentações in the (+), off at first");
});

test("Áudios and Apresentações take their files out of Vídeos and Imagens only while shown", () => {
    const base = DEFAULT_TABS.lib;
    assert.deepEqual(libMediaKinds("videos", base), ["video", "audio"], "hidden: Vídeos keeps the audio");
    assert.deepEqual(libMediaKinds("imagens", base), ["image", "gif", "pdf", "powerpoint"]);
    assert.deepEqual(libMediaKinds("videos", [...base, "audios"]), ["video"]);
    assert.deepEqual(libMediaKinds("audios", [...base, "audios"]), ["audio"]);
    assert.deepEqual(libMediaKinds("imagens", [...base, "apresentacoes"]), ["image", "gif"]);
    assert.deepEqual(libMediaKinds("apresentacoes", [...base, "apresentacoes"]), ["pdf", "powerpoint"]);
    assert.equal(libMediaKinds("letras", base), null, "not a media tab");
});

test("a saved row is made safe: known ids, the list's order, never empty", () => {
    assert.deepEqual(normalizeRow("panel", ["historico", "notas", "notas", "nope"]), ["notas", "historico"]);
    assert.deepEqual(normalizeRow("panel", []), DEFAULT_TABS.panel, "zero tabs is the defaults");
    assert.deepEqual(normalizeRow("panel", "junk"), DEFAULT_TABS.panel);
    assert.deepEqual(normalizeRow("lib", ["setlist", "zz"]), DEFAULT_TABS.lib, "only unknown ids: the defaults");
    const rows = ({ panel, lib }) => ({ panel, lib });
    assert.deepEqual(rows(normalizeTabs(undefined)), DEFAULT_TABS, "a layout saved before the tabs existed");
    assert.deepEqual(rows(normalizeTabs({ lib: ["avisos", "letras"] })), { panel: DEFAULT_TABS.panel, lib: ["letras"] }, "the Biblioteca's old Avisos tab is gone");
    // A row's own list stays as saved; the console shows a tab on purpose
    // with showTab, in its place.
    assert.deepEqual(normalizeRow("panel", ["notas", "avisos", "timers"]), ["notas", "avisos", "timers"]);
    assert.deepEqual(showTab("panel", ["notas", "avisos", "timers", "historico"], "pedidos"), ["notas", "avisos", "timers", "pedidos", "historico"]);
});

test("the (+): unchecking hides a tab, checking puts it back in its place, the last one stays", () => {
    assert.deepEqual(toggleTab("panel", DEFAULT_TABS.panel, "avisos"), ["notas", "timers"]);
    assert.deepEqual(toggleTab("panel", ["notas", "timers"], "historico"), ["notas", "timers", "historico"]);
    assert.deepEqual(toggleTab("panel", ["timers", "historico"], "avisos"), ["avisos", "timers", "historico"]);
    assert.deepEqual(toggleTab("lib", ["videos"], "videos"), ["videos"], "at least one always checked");
    assert.deepEqual(toggleTab("lib", ["videos"], "nope"), ["videos"]);
    const menu = tabsMenu("lib", ["videos"]);
    assert.deepEqual(menu.map((t) => t.checked), [false, false, true, false, false], "Áudios and Apresentações listed, unchecked");
    assert.equal(menu.find((t) => t.id === "videos").last, true, "the last one says it cannot go");
});

test("the tabs on screen, and the one in front", () => {
    assert.deepEqual(shownTabs("panel", ["historico", "notas"]).map((t) => t.name), ["Notas", "Esteve no ar"]);
    assert.equal(activeTab("panel", ["notas", "historico"], "historico"), "historico");
    assert.equal(activeTab("panel", ["notas", "historico"], "avisos"), "notas", "a hidden tab hands over to the first");
    assert.deepEqual(showTab("lib", ["letras"], "videos"), ["letras", "videos"]);
});

test("a tab checked by default appears once on a list saved before it existed, and stays hidden once hidden", () => {
    // Saved before `seen`: Avisos, which took the hidden Aviso rápido tab's
    // place, comes. Pedidos and Chat are no default any more (2026-12-26).
    const old = normalizeTabs({ panel: ["notas", "historico"], lib: ["letras"] });
    assert.deepEqual(old.panel, ["notas", "avisos", "historico"]);
    assert.deepEqual(old.lib, ["letras"], "the Biblioteca had every tab already: nothing comes back");
    assert.deepEqual(old.seen, { panel: PANEL_TABS.panel.map((t) => t.id), lib: PANEL_TABS.lib.map((t) => t.id) });
    // The operator hides Avisos afterwards: the save carries `seen`, so it stays out.
    const hidden = { ...old, panel: toggleTab("panel", old.panel, "avisos") };
    assert.deepEqual(normalizeTabs(hidden).panel, ["notas", "historico"]);
    // A tab off by default never comes by itself.
    assert.ok(!normalizeTabs({ panel: ["notas"] }).panel.includes("ferramentas"));
    // A broken seen is read as an old save.
    assert.deepEqual(normalizeTabs({ panel: ["notas"], seen: { panel: "x" } }).panel, ["notas", "avisos"]);
});

test("Pedidos and Chat leave a saved list once, for the balloon (2026-12-26)", () => {
    const seen = { panel: PANEL_TABS.panel.map((t) => t.id), lib: PANEL_TABS.lib.map((t) => t.id) };
    const was = { panel: ["notas", "avisos", "timers", "pedidos", "chat"], lib: ["letras"], seen };
    const now = normalizeTabs(was);
    assert.deepEqual(now.panel, ["notas", "avisos", "timers"]);
    assert.equal(now.teamMoved, true);
    // Checked again in the eye they stay: the mark rides the save.
    const back = { ...now, panel: toggleTab("panel", now.panel, "chat") };
    assert.deepEqual(normalizeTabs(back).panel, ["notas", "avisos", "timers", "chat"]);
    // A list that held only them is the defaults, never empty.
    assert.deepEqual(normalizeTabs({ ...was, panel: ["chat"] }).panel, DEFAULT_TABS.panel);
    // Ferramentas in a window of its own keeps them, and stays unmarked: they
    // go when it comes back.
    const own = normalizeTabs(was, { teamStays: true });
    assert.deepEqual(own.panel, was.panel);
    assert.equal(own.teamMoved, undefined);
    assert.deepEqual(normalizeTabs(own).panel, ["notas", "avisos", "timers"]);
    // Back in the console they leave at once, and checked again there they
    // stay after the next start: the mark came with it.
    const home = attachModule({ detached: { abas: true }, tabs: own }, "abas");
    assert.deepEqual(home.tabs.panel, ["notas", "avisos", "timers"]);
    const again = { ...home.tabs, panel: toggleTab("panel", home.tabs.panel, "pedidos") };
    assert.deepEqual(normalizeTabs(again).panel, ["notas", "avisos", "timers", "pedidos"]);
    assert.equal(attachModule({ detached: { setlist: true }, tabs: own }, "setlist").tabs, own, "another panel's return changes nothing");
    const restored = restoreEnv({ ...DEFAULT_LAYOUT, detached: { abas: true }, tabs: own }, "culto");
    assert.deepEqual([restored.detached, restored.tabs.panel], [{}, ["notas", "avisos", "timers"]], "Restaurar brings it back too");
    // Once marked, the window changes nothing.
    assert.equal(normalizeTabs(back, { teamStays: true }).teamMoved, true);
});

test("the Ferramentas panel's Aviso rápido tab became Avisos (2026-11-09): shown stays shown, hidden comes once", () => {
    assert.deepEqual(normalizeRow("panel", ["notas", "aviso", "timers"]), ["notas", "avisos", "timers"]);
    const before = { panel: ["notas", "aviso", "timers", "pedidos", "chat", "ferramentas", "historico"], lib: ["letras"] };
    // Shown before: still shown, in its place.
    assert.deepEqual(normalizeTabs({ panel: ["notas", "aviso", "timers"], lib: ["letras"], seen: before }).panel, ["notas", "avisos", "timers"]);
    // Hidden before (it was only the Aviso rápido): the avisos list now lives
    // there, so it comes once; hidden afterwards it stays hidden.
    const hidden = normalizeTabs({ panel: ["notas", "timers"], lib: ["letras"], seen: before });
    assert.deepEqual(hidden.panel, ["notas", "avisos", "timers"]);
    assert.deepEqual(normalizeTabs({ panel: ["notas", "timers"], lib: ["letras"], seen: hidden.seen }).panel, ["notas", "timers"]);
});
