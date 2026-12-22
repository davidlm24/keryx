import test from "node:test";
import assert from "node:assert/strict";
import { layersSummary } from "./layersSummary.js";
import { FUNDO_TITLES } from "./defaultFundo.js";

const bg = { kind: "color", value: "#102030" };

test("layersSummary: the Fundo first, then only what is on", () => {
    assert.equal(layersSummary(null), "sem fundo");
    assert.equal(layersSummary({}), "sem fundo");
    assert.equal(layersSummary({ background: { ...bg, title: FUNDO_TITLES.culto } }), "Fundo do culto");
    assert.equal(layersSummary({ background: { ...bg, title: FUNDO_TITLES.igreja } }), "Fundo da igreja");
    assert.equal(layersSummary({ background: { ...bg, title: FUNDO_TITLES.setlist } }), "Fundo da Setlist");
    assert.equal(layersSummary({ background: { ...bg, title: "Hino de exemplo" } }), "Fundo do item");
    // The logo and the overlays only while on air; an overlay with no text never counts.
    const live = { background: { ...bg, title: FUNDO_TITLES.culto }, logo: { visible: true }, overlays: [{ content: "Bem-vindos" }, { content: "Oferta", enabled: false }, { content: "  " }] };
    assert.equal(layersSummary(live), "Fundo do culto · logo no canto · 1 sobreposição");
    assert.equal(layersSummary({ ...live, logo: { visible: false }, overlays: [{ content: "a" }, { content: "b" }] }), "Fundo do culto · 2 sobreposições");
});

test("layersSummary: hidden and locked are said, for the list is out of sight", () => {
    const base = { background: { ...bg, title: FUNDO_TITLES.culto }, content: { slides: [] } };
    assert.equal(layersSummary({ ...base, hiddenLayers: ["content"] }), "Fundo do culto · texto oculto");
    assert.equal(layersSummary({ ...base, hiddenLayers: ["background"] }), "Fundo do culto oculto");
    assert.equal(layersSummary({ ...base, lockedLayers: ["background"] }), "Fundo do culto travado");
    assert.equal(layersSummary({ ...base, hiddenLayers: ["background"], lockedLayers: ["background"] }), "Fundo do culto oculto e travado");
    // No text on air: a hidden text layer hides nothing.
    assert.equal(layersSummary({ background: base.background, hiddenLayers: ["content"] }), "Fundo do culto");
    // The padlock holds an empty Fundo too.
    assert.equal(layersSummary({ lockedLayers: ["background"] }), "sem fundo travado");
});
