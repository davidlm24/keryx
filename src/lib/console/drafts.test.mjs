// node --test src/lib/console/drafts.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { createDrafts } from "./drafts.js";

test("what was being written is there when the field comes back: another tab, the Bíblia, another panel in front (DEZ-366)", () => {
    const drafts = createDrafts();
    assert.equal(drafts.get("alert", ""), "");
    drafts.set("alert", "Dono do Gol prata placa ABC1D23");
    // The field left the page and a new one mounted.
    assert.equal(drafts.get("alert", ""), "Dono do Gol prata placa ABC1D23");
    assert.equal(drafts.get("chat", ""), "", "each field has its own");
});

test("sent, it goes; what was written while it was going out stays", () => {
    const drafts = createDrafts();
    drafts.set("chat", "Já vai");
    drafts.sent("chat", "Já vai");
    assert.equal(drafts.get("chat", ""), "");
    drafts.set("chat", "Já vai");
    drafts.set("chat", "Já vai, no próximo louvor");
    drafts.sent("chat", "Já vai");
    assert.equal(drafts.get("chat", ""), "Já vai, no próximo louvor");
});

test("one box in two places (the Aviso rápido in the Ferramentas panel and in the menu) shows one text", () => {
    const drafts = createDrafts();
    const seen = [];
    const off = drafts.subscribe("alert", () => seen.push(drafts.get("alert", "")));
    drafts.set("alert", "Kids");
    drafts.set("chat", "outra coisa");
    drafts.set("alert", "Kids"); // the same: nobody is told
    drafts.drop("alert");
    off();
    drafts.set("alert", "Carro");
    assert.deepEqual(seen, ["Kids", ""]);
});

test("the Novo pedido's fields are one draft: they come back together and Cancelar drops them", () => {
    const drafts = createDrafts();
    const none = { singer: "", song: "" };
    assert.equal(drafts.get("pedido", none), none);
    drafts.set("pedido", { singer: "Ana", song: "Hino de exemplo" });
    assert.deepEqual(drafts.get("pedido", none), { singer: "Ana", song: "Hino de exemplo" });
    drafts.drop("pedido");
    assert.equal(drafts.get("pedido", none), none);
});
