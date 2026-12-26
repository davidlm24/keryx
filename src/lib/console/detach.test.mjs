import test from "node:test";
import assert from "node:assert/strict";
import { DETACHABLE, HOSTED, canDetach, normalizeDetached, isDetached, detachedList, detachModule, attachModule, panelTitle, panelWindowName, panelQuery, panelFromParams, trayed } from "./detach.js";
import { fromArrangement, hideModule, moveModules, resizeChild, returnModule, applyTrayFlags } from "./dock.js";

test("which panels may leave for a window: never the Programa, the Prévia, the No ar strip, the Player or the Bíblia's", () => {
    for (const id of ["programa", "previa", "onair", "player", "books", "reading", "air"]) assert.equal(DETACHABLE.includes(id), false, id);
    assert.deepEqual(HOSTED, DETACHABLE, "every one is hosted (D2 = A)");
    for (const id of ["lib", "slides", "abas", "setlist", "camadas", "temas"]) assert.equal(canDetach(id), true, id);
    assert.equal(canDetach("toString"), false);
});

test("layout.detached is made safe, and detaching never leaves the panel folded", () => {
    assert.deepEqual(normalizeDetached({ lib: true, setlist: "yes", onair: true, abas: true, temas: true, zz: true }), { lib: true, abas: true, temas: true });
    assert.deepEqual(normalizeDetached(null), {});
    assert.deepEqual(normalizeDetached(["lib"]), {});
    const layout = { folded: { lib: true, setlist: true }, detached: {} };
    const out = detachModule(layout, "lib");
    assert.deepEqual(out.detached, { lib: true });
    assert.deepEqual(out.folded, { setlist: true });
    assert.equal(detachModule(out, "lib"), out, "twice: nothing changes");
    assert.equal(detachModule(layout, "programa"), layout, "the Programa never leaves");
    assert.equal(isDetached(out, "lib"), true);
    assert.deepEqual(detachedList({ detached: { lib: true, setlist: true, onair: true } }), ["lib", "setlist"]);
    const back = attachModule(out, "lib");
    assert.deepEqual(back.detached, {});
    assert.equal(attachModule(back, "lib"), back, "already back: nothing changes");
});

test("the window: its name, its URL, its title", () => {
    assert.equal(panelWindowName("setlist"), "keryx-janela-panel-setlist");
    assert.equal(panelQuery("lib"), "page=panel&module=lib");
    assert.equal(panelFromParams(new URLSearchParams(panelQuery("abas"))), "abas");
    assert.equal(panelFromParams(new URLSearchParams("page=panel&module=programa")), null);
    assert.equal(panelFromParams(new URLSearchParams("page=song&module=lib")), null);
    assert.equal(panelTitle("abas"), "Ferramentas");
    assert.equal(panelTitle("lib"), "Biblioteca");
});

test("a panel taken to the tray closes its window, by any way; what was already there keeps it (DEZ-370)", () => {
    const wide = fromArrangement({}, { width: 1908, height: 968, tier: "wide" });
    const at = (...ids) => ({ detached: Object.fromEntries(ids.map((id) => [id, true])) });
    // The × of the edit header and Mover para… › Tirar para a bandeja.
    assert.deepEqual(trayed(at("lib", "abas"), wide, hideModule(wide, "lib")).detached, { abas: true });
    // A group dropped on the Bandeja: every panel of it.
    assert.deepEqual(trayed(at("camadas", "temas", "lib"), wide, moveModules(wide, ["camadas", "temas"], { kind: "tray" })).detached, { lib: true });
    // Ver's switch, and a named arrangement whose tray holds it.
    assert.deepEqual(trayed(at("slides"), wide, applyTrayFlags(wide, { slides: true }, ["slides"])).detached, {});
    // On a smaller window the Ferramentas panel is in the tray by the console's own
    // default: a splitter there leaves its window alone, on the other monitor.
    const medium = fromArrangement({}, { width: 1228, height: 736, tier: "medium" });
    assert.ok(medium.hidden.includes("abas"));
    const layout = at("abas");
    assert.equal(trayed(layout, medium, resizeChild(medium, [], 0, 420)), layout, "nothing moved: the same layout");
    assert.equal(trayed(layout, medium, returnModule(medium, "camadas", { width: 1228, height: 736, tier: "medium" })), layout);
});
