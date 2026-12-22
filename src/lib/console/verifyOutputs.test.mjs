import test from "node:test";
import assert from "node:assert/strict";
import { outputHealth } from "./outputs.js";
import { outputLine } from "./verifyOutputs.js";

const displays = [{ id: 11 }, { id: 2528732444 }];
const on = (extra) => outputHealth({ displays, outputs: [{ key: "/Projection", label: "Projeção", open: true, placement: { mode: "fullscreen", displayId: 2528732444 }, ...extra }] }).rows[0];

test("an output that stopped responding is never Pronto, and its button opens it again (DEZ-285)", () => {
    const l = outputLine(on({ failure: { at: 1 } }));
    assert.deepEqual([l.state, l.meta, l.action], ["miss", "Parou de responder", "Reabrir"]);
});

test("the monitor by the number Identificar telas shows, never Windows' id", () => {
    assert.deepEqual(outputLine(on()), { state: "ok", meta: "Tela cheia · Tela 2", action: "Identificar" });
    assert.equal(outputLine(on({ placement: { mode: "fullscreen", displayId: 99 } })).meta, "Tela cheia");
    assert.equal(outputLine(on({ placement: { mode: "window" } })).meta, "Numa janela");
});

test("a monitor that is off, and an output closed", () => {
    const off = outputLine(on({ placement: { mode: "hidden", missing: true } }));
    assert.deepEqual([off.state, off.action], ["warn", "Telas e saídas"]);
    assert.match(off.meta, /desligada/);
    assert.deepEqual(outputLine(on({ open: false })), { state: "warn", meta: "Fechada", action: "Abrir" });
    const palco = outputHealth({ outputs: [{ key: "/StageView", label: "Palco", open: false, placement: {} }] }).rows[0];
    assert.equal(outputLine(palco).state, "info", "only the Projeção closed is a warning");
});
