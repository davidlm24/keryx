import { test } from "node:test";
import assert from "node:assert/strict";
import { monitorMap, changeWords, undoPatch } from "./monitorMap.js";

const displays = [{ id: 1, primary: true }, { id: 2 }, { id: 3 }];
const out = (key, label, extra = {}) => ({ key, label, open: false, assignment: { target: "auto" }, placement: null, ...extra });

test("each monitor with the outputs on it; the rest apart, saying why", () => {
    const { mons, loose } = monitorMap(displays, [
        out("/Projection", "Projeção", { open: true, placement: { mode: "fullscreen", displayId: 2 }, assignment: { target: "auto", openAtLaunch: true } }),
        out("/StageView", "Palco", { assignment: { target: { id: 3 }, openAtLaunch: false } }),
        out("/PastorView", "Pastor", { assignment: { target: "window" } }),
        out("/LyricProjection", "Letras", { assignment: { target: { id: 9 } } }),
        out("/VideoProjection", "Vídeo"),
        out("/CommunicationProjection", "Avisos", { removed: true }),
    ]);
    assert.deepEqual(mons.map((m) => [m.n, m.primary, m.outs.map((o) => o.label)]), [[1, true, []], [2, false, ["Projeção"]], [3, false, ["Palco"]]]);
    assert.deepEqual(mons[1].outs[0], { key: "/Projection", label: "Projeção", open: true, launch: true, how: "" }, "open full screen there, Automático chose it");
    assert.deepEqual(mons[2].outs[0], { key: "/StageView", label: "Palco", open: false, launch: false, how: "" }, "chosen for it while closed");
    assert.deepEqual(loose.map((o) => [o.label, o.how]), [["Pastor", "window"], ["Letras", "gone"], ["Vídeo", "auto"]], "removed outputs are not listed");
});

test("the last change in words, and what its Desfazer sends", () => {
    const at = new Date(2026, 10, 30, 19, 42).getTime();
    const launch = { kind: "launch", key: "/StageView", label: "Palco", from: true, to: false, at };
    assert.equal(changeWords(launch), "Palco deixou de abrir ao iniciar às 19:42");
    assert.deepEqual(undoPatch(launch), { openAtLaunch: true });
    const move = { kind: "target", key: "/StageView", label: "Palco", from: "auto", to: { id: 3 }, toName: "Tela 3", at };
    assert.equal(changeWords(move), "Palco passou para Tela 3 às 19:42");
    assert.deepEqual(undoPatch(move), { target: "auto" });
    assert.equal(changeWords(null), "");
});
