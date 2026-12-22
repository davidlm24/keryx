import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { applyOp, emptyState } from "../../../shared/live-state.mjs";
import { prefsOf } from "../prefs/schema.js";
import { focusesCancel } from "./confirm.js";
import { newOnAir } from "./autoplay.js";
import { JANELA_MESSAGES } from "../janelaRelay.js";
import { TRAINING_SAY, givenTo, owedSettings, settingsMark, trainingAfterReload, LOST_TRAINING, relayHeld, dropsCountdown } from "./training.js";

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

test("the church's logo and Tela ociosa saved while training are owed to its screens (DEZ-179)", () => {
    const before = prefsOf({ logo_corner: "top-left", logo_size: "small" });
    assert.deepEqual(owedSettings(before, before), []);
    assert.deepEqual(owedSettings(before, prefsOf({ logo_corner: "top-right", logo_size: "small" })), [["logo.set", { corner: "top-right" }]], "only what changed: Camadas' own corner stays");
    // As Configurações › Igreja sends them: a size drops the free width, the
    // default opacity and margin are none.
    assert.deepEqual(owedSettings(prefsOf({ logo_width: 12, logo_opacity: 0.4, logo_margin: 6 }), prefsOf({ logo_size: "large" })), [["logo.set", { size: "large", width: null, opacity: null, margin: null }]]);
    assert.deepEqual(owedSettings(before, prefsOf({ logo_corner: "top-left", logo_size: "small", idle_mode: "black" })), [["idle.set", { mode: "black" }]]);
    assert.deepEqual(owedSettings(null, before), [], "nothing known of before");
    // Main takes every one of them.
    let doc = emptyState(0);
    for (const [op, args] of owedSettings(prefsOf({}), prefsOf({ logo_corner: "top-left", logo_size: "large", logo_width: 20, logo_opacity: 0.7, logo_margin: 6, idle_mode: "black" }))) doc = applyOp(doc, op, args, 1);
    assert.deepEqual(doc.logo, { visible: doc.logo.visible, corner: "top-left", size: "large", width: 20, opacity: 0.7, margin: 6 });
    assert.equal(doc.idle, "black");
});

test("a console that opened again in the middle of a training knows it (DEZ-358)", () => {
    const flag = JSON.stringify(settingsMark(prefsOf({ logo_corner: "top-left" })));
    assert.equal(trainingAfterReload({ flag: null, training: false }), null, "no training, or one left with Sair do treino");
    assert.equal(trainingAfterReload({ flag, training: true }), null, "still training");
    const lost = trainingAfterReload({ flag, training: false });
    assert.ok(lost);
    // What is still owed to the church's screens survives the reload.
    assert.deepEqual(owedSettings(lost.from, prefsOf({ logo_corner: "top-right" })), [["logo.set", { corner: "top-right" }]]);
    assert.deepEqual(owedSettings(lost.from, prefsOf({ logo_corner: "top-left" })), []);
    assert.deepEqual(trainingAfterReload({ flag: "{", training: false }), { from: null }, "an unreadable mark is still a training");
});

test("the question after it: Enter and Esc go back to the training, where nothing reaches a screen", () => {
    assert.equal(focusesCancel(LOST_TRAINING), true);
    assert.equal(LOST_TRAINING.no, "Voltar ao treino");
    assert.match(LOST_TRAINING.text, /telas da igreja/);
});

// What a detached window (/Janela) may ask of the console, and which of it
// puts something on the screens or takes it off.
test("until it is answered, a detached window's Enter, double click and Esc reach no screen either", () => {
    for (const type of ["stage.send", "prev.send", "air.end", "air.undo"]) {
        assert.ok(JANELA_MESSAGES[type], `${type} is of the relay`);
        assert.equal(relayHeld(type, { from: null }), true, type);
        assert.equal(relayHeld(type, null), false, `${type} runs once it is answered, and in a training`);
    }
    for (const type of ["console.hello", "prev.set", "song.saved", "setlist.media", "panel.closed", "layout.patch"]) assert.equal(relayHeld(type, { from: null }), false, type);
    // The console asks it before it runs any message (its hook is not mounted here).
    const page = readFileSync(new URL("../../pages/Console.jsx", import.meta.url), "utf8");
    assert.match(page, /const relayRun = \(m\) => \{[^{}]*?if \(relayHeld\(m\.type, c\.lostTraining\)\) return;\s*switch \(m\.type\)/);
});

test("the Autoplay's countdown never crosses into or out of the training", () => {
    const pending = { kind: "count", nextId: "b", fromId: "a" };
    assert.equal(dropsCountdown(pending, true, false), true, "Sair do treino: the next item practised stays in the practice");
    assert.equal(dropsCountdown(pending, false, true), true, "Treinar o culto: the church's next item does not go to the copy");
    assert.equal(dropsCountdown(pending, true, true), false);
    assert.equal(dropsCountdown(pending, false, false), false);
    assert.equal(dropsCountdown(null, true, false), false);
    // Nothing else stops it: leaving, the church's air is older than the wait.
    let church = applyOp(emptyState(0), "content.show", { kind: "lyrics", title: "Hino", slides: [{ text: "a" }] }, 1000);
    church = { ...church, updatedAt: 1000 };
    assert.equal(newOnAir(church, 5000), false);
    const hook = readFileSync(new URL("../../components/console/useSetlistAutoplay.js", import.meta.url), "utf8");
    assert.match(hook, /if \(!dropsCountdown\(latest\.current\.pending, was, training\)\) return;/);
});
