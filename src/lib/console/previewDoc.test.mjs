import test from "node:test";
import assert from "node:assert/strict";
import { previewDoc } from "./previewDoc.js";
import { outputsNotShowing } from "./airScreens.js";
import { stageFromTool, stageFromPiece, stageFromMedia } from "./stage.js";
import { normalizePref, prefState } from "../outputPrefs.js";
import { RULE_KIND_IDS } from "../contentKinds.js";
import { applyOp, emptyState, mainLayer } from "../../../shared/live-state.mjs";

const run = (ops) => ops.reduce((s, [op, args], i) => applyOp(s, op, args, 1000 + i), { ...emptyState(0), screen: "show" });
const song = ["content.show", { title: "Hino", kind: "lyrics", slides: [{ text: "a" }, { text: "b" }] }];
const next = { kind: "lyrics", slides: [{ text: "c" }], index: 0, op: "content.show", args: { title: "Outro", kind: "lyrics", slides: [{ text: "c" }] } };
const covers = {
    Imagens: stageFromMedia({ id: "m1", type: "image", title: "Foto", file_url: "keryx-media://a.jpg" }),
    "Relógio e timer": stageFromTool("timer", { minutes: 5 }),
    Avisos: stageFromPiece({ id: "p1", title: "Ceia" }),
};

test("what covers the item on air keeps it under, as the air itself will (DEZ-296)", () => {
    const cur = run([song]);
    for (const [name, stage] of Object.entries(covers)) {
        const doc = previewDoc(stage, cur, 5000);
        assert.deepEqual([doc.content?.title, mainLayer(doc) !== "content"], ["Hino", true], name);
        const sent = applyOp(cur, stage.op, stage.args, 5000);
        assert.deepEqual([mainLayer(doc), doc.content], [mainLayer(sent), sent.content], name);
        assert.equal(previewDoc(stage, null, 5000).content, null, name);
    }
    // A song takes its place, and what plays no picture leaves the Prévia empty.
    assert.equal(previewDoc(next, cur, 5000).content.title, "Outro");
    assert.equal(previewDoc(next, run([song, ["media.show", { kind: "image", url: "keryx-media://a.jpg" }]]), 5000).media, null);
    const audio = stageFromMedia({ id: "a1", type: "audio", title: "Som", file_url: "keryx-media://a.mp3" });
    assert.equal(mainLayer(previewDoc(audio, cur, 5000)), "none");
    // A text hidden in Camadas is not shown under the timer either.
    const hidden = run([song, ["layers.hide", { layer: "content" }]]);
    assert.deepEqual(previewDoc(covers["Relógio e timer"], hidden, 5000).hiddenLayers, ["content"]);
    assert.deepEqual(previewDoc(next, hidden, 5000).hiddenLayers, []);
    // A stage the live state refuses draws nothing, never the item on air.
    assert.equal(previewDoc({ kind: "tool", slides: [], op: "tool.show", args: { mode: "?" } }, cur, 5000).content, null);
});

test("the Prévia's warning says what the screen will show instead: the song that stays, never the papel de parede (DEZ-286)", () => {
    const only = (kinds) => [{ screen_path: "/Projection", content_rule: { kinds, top: { alert: true, logo: true }, empty: "wall" } }];
    const cur = run([song]);
    for (const [name, stage] of Object.entries(covers)) {
        const rows = only(["lyrics"]);
        const doc = previewDoc(stage, cur, 5000);
        const [hit] = outputsNotShowing(stage, rows, doc);
        assert.deepEqual([hit.kind, hit.instead], [name, "com Letras"], name);
        assert.equal(mainLayer(prefState("/Projection", doc, normalizePref(rows[0]))), "content", "and the Prévia draws it");
        assert.equal(outputsNotShowing(stage, rows, previewDoc(stage, run([]), 5000))[0].instead, "o papel de parede", name);
    }
    // A song left out takes the one on air off too: nothing of it stays.
    const noText = only(RULE_KIND_IDS.filter((k) => k !== "lyrics"));
    assert.equal(outputsNotShowing(next, noText, previewDoc(next, cur, 5000))[0].instead, "o papel de parede");
});
