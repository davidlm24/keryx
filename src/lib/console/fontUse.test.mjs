import test from "node:test";
import assert from "node:assert/strict";
import { fontUsers, fontInUseSay, familiesInUse } from "./fontUse.js";

const themes = [{ id: "t1", name: "Noite", font_family: "Alfa" }, { id: "t2", font_family: "sans" }];
const pieces = [{ id: "p1", title: "Começa em", font_family: "Alfa" }, { id: "p2", title: "Retiro", font_family: "Beta" }, { id: "p3", title: "Velho" }];

test("a church font is in use by the themes and by the avisos that name it (DEZ-383)", () => {
    const ids = (u) => [u.themes.map((t) => t.id), u.pieces.map((p) => p.id)];
    assert.deepEqual(ids(fontUsers("Alfa", { themes, pieces })), [["t1"], ["p1"]]);
    assert.deepEqual(ids(fontUsers("Beta", { themes, pieces })), [[], ["p2"]], "an aviso alone is enough");
    assert.deepEqual(ids(fontUsers("Gama", {})), [[], []]);
});

test("the refusal names each one, and says nothing when nobody uses it", () => {
    assert.equal(fontInUseSay("Alfa", { themes, pieces: [] }), "A fonte Alfa está em uso: Noite. Troque a fonte desses temas antes de excluí-la.");
    assert.equal(fontInUseSay("Beta", { themes, pieces }), "A fonte Beta está em uso: avisos: Retiro. Troque a fonte desses avisos antes de excluí-la.");
    assert.equal(fontInUseSay("Alfa", { themes, pieces }), "A fonte Alfa está em uso: temas: Noite; avisos: Começa em. Troque a fonte deles antes de excluí-la.");
    assert.equal(fontInUseSay("Gama", { themes, pieces }), "");
});

test("Verificar tudo looks at the fonts of both", () => {
    assert.deepEqual(familiesInUse({ themes, pieces }), [{ family: "Alfa", by: "um tema e um aviso" }, { family: "sans", by: "um tema" }, { family: "Beta", by: "um aviso" }]);
});
