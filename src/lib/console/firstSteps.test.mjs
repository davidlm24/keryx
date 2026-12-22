import test from "node:test";
import assert from "node:assert/strict";
import { firstSteps, FIRST_STEP_GOALS } from "./firstSteps.js";
import { keyHint } from "./keys.js";
import { END_STAYS } from "./airActions.js";

test("Primeiros passos: seven steps, each with a title and a text, buttons the console knows", () => {
    const steps = firstSteps((a) => keyHint(a, "on"));
    assert.equal(steps.length, 7);
    for (const s of steps) {
        assert.ok(s.title && s.text, s.title);
        if (s.go) assert.ok(FIRST_STEP_GOALS.includes(s.go.id), s.go.id);
    }
});

test("Primeiros passos: the keys follow the church's Teclas de uma letra", () => {
    const text = (letters) => firstSteps((a) => keyHint(a, letters)).map((s) => s.text).join(" ");
    assert.match(text("on"), /Tela preta \(B\), Logo \(L\) e Limpar \(C\)/);
    assert.match(text("on"), /A busca do topo \(\/\)/);
    assert.match(text("shift"), /Tela preta \(Shift\+B\)/);
    assert.match(text("off"), /Tela preta, Logo e Limpar ficam no Programa/);
    assert.match(text("off"), /A busca do topo \(Ctrl\+F\)/);
    // No English copy, no pt-PT forms (CLAUDE.md copy rules).
    assert.doesNotMatch(text("on"), /\b(ecrã|guardar|ficheiro|eliminar)\b/i);
});

test("Primeiros passos: no double click where the church has it only prepare", () => {
    const text = (dbl) => firstSteps(() => null, { dbl }).map((s) => s.text).join(" ");
    assert.match(text("send"), /Enter ou um duplo clique envia/);
    assert.match(text("prepare"), /Enter ou o botão Enviar ao ar envia o que está na Prévia/);
    assert.doesNotMatch(text("prepare"), /duplo clique/);
});

const said = (opts) => firstSteps((a) => keyHint(a, "on"), opts).map((s) => s.text).join(" ");

test("Primeiros passos: Esc and the double click as the church chose them (DEZ-230)", () => {
    // The same three answers the console gives (escKey, doubleClick in keys.js).
    assert.match(said(), /Esc encerra na hora/);
    assert.match(said({ esc: "ask" }), /Esc pergunta antes de encerrar/);
    assert.doesNotMatch(said({ esc: "off" }), /Esc (encerra|tira|pergunta)/);
    assert.match(said({ esc: "off" }), /Esc não encerra: use Encerrar, no Programa/);
    for (const esc of ["end", "ask", "off"]) {
        assert.match(said({ esc }), /Desfazer \(Ctrl\+Z\)/, esc);
        // It never takes everything off: what stays is airActions.js's to say.
        assert.ok(said({ esc }).includes(END_STAYS), esc);
        assert.doesNotMatch(said({ esc }), /tudo do ar/, esc);
    }
    assert.match(said({ dbl: "send" }), /duplo clique envia/);
    assert.doesNotMatch(said({ dbl: "prepare" }), /duplo clique/);
    assert.match(said({ dbl: "prepare" }), /Enter ou o botão Enviar ao ar/);
});

test("Primeiros passos: a culto planned is not on the console until it is activated (UX-107)", () => {
    assert.match(firstSteps()[1].text, /Ativar o culto/);
    assert.match(firstSteps()[1].text, /em todos os computadores/);
});

test("Primeiros passos: a Setlist, never o Setlist (DEZ-244)", () => {
    for (const esc of ["end", "ask", "off"]) for (const dbl of ["send", "prepare"]) assert.doesNotMatch(said({ esc, dbl }), /\b(o|do|no|ao|pelo) setlist\b/i);
});
