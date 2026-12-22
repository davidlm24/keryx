import test from "node:test";
import assert from "node:assert/strict";
import { TRAINING_SAY, givenTo } from "./training.js";

test("a detached window refuses in the phones' words", () => {
    assert.match(TRAINING_SAY, /modo treino/);
});

// The console's effect, run as it runs: every time the key or the training changes.
function gives() {
    let given = {};
    const sent = [];
    return {
        sent,
        run: (key, training) => {
            const g = givenTo(given, key, training);
            given = g.given;
            if (g.was !== key) sent.push([training ? "treino" : "igreja", key]);
        },
    };
}

test("a papel de parede chosen while training reaches the church's screens when it ends (DEZ-011)", () => {
    const g = gives();
    g.run("semana passada", false);
    g.run("semana passada", true);
    assert.deepEqual(g.sent, [["igreja", "semana passada"]], "the practice starts with the church's");
    g.run("culto de domingo", true);
    assert.deepEqual(g.sent.at(-1), ["treino", "culto de domingo"], "the practice shows it");
    g.run("culto de domingo", false);
    assert.deepEqual(g.sent.at(-1), ["igreja", "culto de domingo"], "and leaving gives it to the church's screens");
    g.run("culto de domingo", false);
    assert.equal(g.sent.length, 3, "once");
});

test("nothing chosen while training: leaving sends nothing; one chosen and undone neither", () => {
    const g = gives();
    g.run("a", false);
    g.run("a", true);
    g.run("a", false);
    assert.equal(g.sent.length, 1);
    g.run("a", true);
    g.run("b", true);
    g.run("a", true);
    g.run("a", false);
    assert.deepEqual(g.sent.slice(1), [["treino", "b"], ["treino", "a"]]);
    // A second training starts from the church's again, not from the last practice.
    g.run("a", true);
    assert.equal(g.sent.length, 3);
});
