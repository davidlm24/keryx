import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { codeQuestion, dropQuestion, pinQuestion, installQuestion, keepQuestion, resetQuestion } from "./cfgQuestions.js";
import { focusesCancel } from "./confirm.js";

test("Configurações asks once, on Cancelar, before what cannot be taken back (UX-101)", () => {
    const all = [codeQuestion(), dropQuestion(), pinQuestion("123456"), pinQuestion(""), installQuestion(), keepQuestion(7), resetQuestion("Projeção")];
    for (const q of all) {
        assert.equal(focusesCancel(q), true, q.title);
        assert.match(q.title, /\?$/);
        assert.ok(q.text && q.ok, q.title);
    }
    assert.equal(codeQuestion().title, "Trocar o código do Controle?");
    assert.equal(pinQuestion("").title, "Tirar o PIN?");
    assert.equal(keepQuestion(14).title, "Manter só os últimos 14 dias?");
});

test("no button of Configurações is armed by a first click", () => {
    for (const f of ["PhonesBlock.jsx", "RedeSection.jsx", "DadosSection.jsx", "ajustes/OutputAjustes.jsx"]) {
        const text = readFileSync(new URL(`../../components/console/settings/${f}`, import.meta.url), "utf8");
        assert.doesNotMatch(text, /Clique de novo|de novo para confirmar| mesmo"/, f);
        assert.match(text, /useConfirm\(\)/, f);
    }
});
