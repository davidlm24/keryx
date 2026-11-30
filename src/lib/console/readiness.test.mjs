import { test } from "node:test";
import assert from "node:assert/strict";
import { readiness, opensByItself, OPEN_BEFORE_MS } from "./readiness.js";

const outputs = [
    { key: "/Projection", label: "Projeção", open: true },
    { key: "/StageView", label: "Palco", open: true },
    { key: "/PastorView", label: "Pastor", open: false },
];
const items = [
    { id: "s", type: "SECTION", title: "Louvor" },
    { id: "a", type: "SONG", title: "Jardim" },
    { id: "b", type: "VIDEO", title: "Vinheta de abertura", contentId: "m1" },
    { id: "c", type: "VIDEO", title: "Testemunho", contentId: "m2" },
];
const service = { id: "c1", title: "Culto de domingo" };

test("everything ready: every row ok", () => {
    const r = readiness({ outputs, service, items, media: [{ id: "m1" }, { id: "m2" }], bibles: ["NVI"] });
    assert.equal(r.problems, 0);
    assert.deepEqual(r.rows.map((x) => [x.id, x.text]), [
        ["telas", "Projeção e Palco abertas"],
        ["culto", "Culto de domingo · 3 itens"],
        ["arquivos", "os 2 arquivos da Setlist neste computador"],
        ["biblia", "NVI instalada"],
    ]);
});

test("each pendência says what is wrong and the button that fixes it", () => {
    const r = readiness({ outputs: [{ ...outputs[0], open: false }], service, items, media: [{ id: "m1", missing: true }, { id: "m2" }], bibles: [] });
    assert.equal(r.problems, 3);
    const by = Object.fromEntries(r.rows.map((x) => [x.id, x]));
    assert.deepEqual(by.telas.action, { kind: "open", key: "/Projection", label: "Abrir" });
    assert.equal(by.arquivos.title, "1 arquivo faltando");
    assert.equal(by.arquivos.text, "Vinheta de abertura");
    assert.deepEqual(by.arquivos.action, { kind: "media", id: "m1", label: "Localizar…" });
    assert.equal(by.biblia.action.kind, "bibles");
    const syncing = readiness({ outputs, service, items, media: [{ id: "m1", syncing: true }, { id: "m2" }], bibles: ["NVI"] });
    assert.equal(syncing.rows.find((x) => x.id === "arquivos").title, "1 arquivo chegando");
    const empty = readiness({ outputs, service: null, items: [], bibles: ["NVI"] });
    assert.deepEqual([empty.rows[1].text, empty.rows[1].action.kind], ["Nenhum culto ativo", "planner"]);
    assert.equal(empty.rows.some((x) => x.id === "arquivos"), false, "no files to check");
});

test("it opens by itself 30 min before the culto, once, only with something to fix", () => {
    const startAt = 10_000_000;
    assert.equal(opensByItself({ startAt, now: startAt - OPEN_BEFORE_MS + 1, problems: 1, shown: false }), true);
    assert.equal(opensByItself({ startAt, now: startAt - OPEN_BEFORE_MS - 1, problems: 1, shown: false }), false, "too early");
    assert.equal(opensByItself({ startAt, now: startAt + 1, problems: 1, shown: false }), false, "the culto started");
    assert.equal(opensByItself({ startAt, now: startAt - 1000, problems: 0, shown: false }), false, "nothing to fix");
    assert.equal(opensByItself({ startAt, now: startAt - 1000, problems: 1, shown: true }), false, "once");
});
