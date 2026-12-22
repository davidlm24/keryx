import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pendingSave } from "./pendingSave.js";

// A clock moved by hand.
function clock() {
    let now = 0;
    let id = 0;
    const waiting = new Map();
    return {
        timers: { set: (fn, ms) => { waiting.set(++id, { fn, at: now + ms }); return id; }, clear: (k) => { waiting.delete(k); } },
        pass(ms) { now += ms; for (const [k, t] of [...waiting]) if (t.at <= now) { waiting.delete(k); t.fn(); } },
    };
}

test("a change is saved once, a moment after the last one", () => {
    const c = clock();
    const saved = [];
    const p = pendingSave((v) => saved.push(v), 250, c.timers);
    p.later("a"); c.pass(200); p.later("b"); c.pass(200);
    assert.deepEqual(saved, []);
    c.pass(50);
    assert.deepEqual(saved, ["b"]);
    p.flush(); c.pass(1000);
    assert.deepEqual(saved, ["b"], "nothing waiting: nothing saved");
});

test("closing the page saves what was waiting, once; Voltar ao padrão lets it go (DEZ-113)", () => {
    const c = clock();
    const saved = [];
    const p = pendingSave((v) => saved.push(v), 250, c.timers);
    p.later("Bem-vindos"); p.flush(); c.pass(1000);
    assert.deepEqual(saved, ["Bem-vindos"]);
    p.later("x"); p.now("y"); c.pass(1000);
    assert.deepEqual(saved, ["Bem-vindos", "y"], "now takes the place of what was waiting");
    p.later("z"); p.drop(); p.flush(); c.pass(1000);
    assert.deepEqual(saved, ["Bem-vindos", "y"]);
});

test("a colour of a page that saves as it changes is saved when the picker closes, not at every step (DEZ-183)", () => {
    for (const f of ["settings/TelasSection.jsx", "settings/ajustes/AparenciaBlock.jsx", "../editor/IdleEditor.jsx"]) {
        const src = readFileSync(new URL(`../../components/console/${f}`, import.meta.url), "utf8");
        assert.ok(!src.includes('type="color"'), `${f}: use ColorField (settings/parts.jsx)`);
    }
    const field = readFileSync(new URL("../../components/console/settings/parts.jsx", import.meta.url), "utf8");
    assert.match(field, /addEventListener\("change"/, "the native change: React's onChange is every step");
    assert.match(field, /removeEventListener\("change", onClose\); onClose\(\);/, "a page closed with the picker open saves the colour");
});

test("the Tela ociosa saves what waits when its window closes too: nothing unmounts then (DEZ-113)", () => {
    const src = readFileSync(new URL("../../components/editor/IdleEditor.jsx", import.meta.url), "utf8");
    assert.match(src, /addEventListener\("pagehide", bye\)/);
    assert.match(src, /removeEventListener\("pagehide", bye\); bye\(\);/);
});
