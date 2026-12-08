import test from "node:test";
import assert from "node:assert/strict";
import { focusesCancel, unsavedQuestion } from "./confirm.js";

test("a question that deletes or throws work away opens on Cancelar (C-10)", () => {
    assert.equal(focusesCancel({ title: "Excluir a música?" }), true, "no ok: the action is Excluir");
    assert.equal(focusesCancel({ ok: "Excluir" }), true);
    assert.equal(focusesCancel({ ok: "Descartar" }), true, "Descartar as mudanças?");
    assert.equal(focusesCancel(), true);
});

test("other actions keep the focus on the action unless they say danger", () => {
    for (const ok of ["Tirar", "Remover", "Sair", "Escolher a pasta", "Distribuir"]) assert.equal(focusesCancel({ ok }), false, ok);
    for (const ok of ["Trocar o código", "Juntar", "Substituir", "Voltar ao padrão", "Tirar"]) assert.equal(focusesCancel({ ok, danger: true }), true, ok);
    assert.equal(focusesCancel({ ok: "Excluir", danger: false }), false, "danger: false overrides the verb");
});

test("leaving with changes: Salvar, Descartar, Continuar editando, and Enter answers Continuar (Fase C)", () => {
    const q = unsavedQuestion('"Hino" tem mudanças não salvas.');
    assert.deepEqual([q.title, q.ok, q.save, q.no], ["Mudanças não salvas", "Descartar", "Salvar", "Continuar editando"]);
    assert.equal(focusesCancel(q), true, "the safe button is the focused one");
    const marks = unsavedQuestion("x", { save: "Aplicar", title: "Marcas não aplicadas" });
    assert.deepEqual([marks.title, marks.save], ["Marcas não aplicadas", "Aplicar"]);
});
