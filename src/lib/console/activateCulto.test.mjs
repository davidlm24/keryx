// node --test src/lib/console/activateCulto.test.mjs   (npm test)
import test from "node:test";
import assert from "node:assert/strict";
import { activateCulto } from "./activateCulto.js";
import { emptyToasts, pushToast, nextToast } from "./toastQueue.js";

// The church's pointer and its cultos, as the window sees them.
function church(active = "") {
    const cultos = new Map([["dom", { id: "dom", title: "Culto de domingo" }], ["qua", { id: "qua", title: "Culto de quarta" }]]);
    const s = { active, cultos, said: [], refuses: null };
    s.deps = {
        now: () => s.active,
        write: async (id) => { if (s.refuses) throw new Error(s.refuses); s.active = id; },
        read: async (id) => cultos.get(id) || null,
        say: (text, action) => { s.said.push({ text, action: action || null }); },
    };
    s.last = () => s.said.at(-1);
    return s;
}

test("activating a culto says so with Desfazer, which gives every computer the one before", async () => {
    const s = church("dom");
    assert.equal(await activateCulto(s.cultos.get("qua"), s.deps), true);
    assert.equal(s.active, "qua");
    assert.equal(s.last().text, "“Culto de quarta” ativado em todos os computadores.");
    assert.deepEqual([s.last().action.label, s.last().action.undo], ["Desfazer", undefined], "its button; Ctrl+Z is the air's");
    await s.last().action.run();
    assert.equal(s.active, "dom");
    assert.equal(s.last().text, "“Culto de domingo” ativado em todos os computadores.");
    assert.equal(s.last().action, null, "no Desfazer of the Desfazer");
    // From the shared Setlist and back to it.
    s.active = "";
    await activateCulto(s.cultos.get("dom"), s.deps);
    await s.last().action.run();
    assert.equal(s.active, "");
    assert.equal(s.last().text, "De volta à Setlist em todos os computadores.");
    // And "Voltar à Setlist" itself.
    s.active = "dom";
    await activateCulto(null, s.deps);
    assert.equal(s.active, "");
    await s.last().action.run();
    assert.equal(s.active, "dom");
});

test("right after Esc the way back of the air stays on screen, and the culto's waits behind it", async () => {
    const s = church("dom");
    const esc = { id: 1, text: "Projeção encerrada.", action: { label: "Desfazer", undo: true, air: true } };
    let toasts = pushToast(emptyToasts, esc);
    s.deps.say = (text, action) => { toasts = pushToast(toasts, { id: 2, text, action }); };
    await activateCulto(s.cultos.get("qua"), s.deps);
    assert.equal(toasts.cur.id, 1, "Ctrl+Z puts back what Esc took off, never the culto of every computer");
    toasts = nextToast(toasts);
    assert.equal(toasts.cur.text, "“Culto de quarta” ativado em todos os computadores.");
    await toasts.cur.action.run();
    assert.equal(s.active, "dom", "its button still works in its turn");
});

test("Desfazer never takes back what another computer activated since, nor a culto that is gone", async () => {
    const s = church("dom");
    await activateCulto(s.cultos.get("qua"), s.deps);
    const undo = s.last().action;
    s.active = "sab"; // another computer, meanwhile
    await undo.run();
    assert.equal(s.active, "sab");
    assert.equal(s.last().text, "O culto ativo já mudou.");
    s.active = "qua";
    s.cultos.delete("dom");
    await undo.run();
    assert.equal(s.active, "qua");
    assert.equal(s.last().text, "O culto anterior não existe mais.");
});

test("the one already active says nothing; a refused save says why; a culto deleted has no way back", async () => {
    const s = church("dom");
    assert.equal(await activateCulto(s.cultos.get("dom"), s.deps), true);
    assert.equal(s.said.length, 0);
    s.refuses = "Disco cheio.";
    assert.equal(await activateCulto(s.cultos.get("qua"), s.deps), false);
    assert.deepEqual([s.active, s.last().text, s.last().action], ["dom", "Disco cheio.", null]);
    s.refuses = null;
    // The active culto was just deleted: the pointer goes, with nothing to undo.
    await activateCulto(null, { ...s.deps, undo: false });
    assert.deepEqual([s.active, s.last().action], ["", null]);
});
