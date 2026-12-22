// The wave of the alerts (the important toast and the top bar's alerts,
// owner 2026-12-22, 36 A): both use one ring that moves a few px out on every
// side and stays inside the top bar, which hides what passes its height. It
// was a scale, so it grew by the alert's width and the bar cut it.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const bundle = read("docs/design-system/components/bundle.css"), page = read("src/components/console/console.css"), tokens = read("docs/design-system/tokens.css");
const rule = (css, sel) => css.slice(css.indexOf(`${sel} {`) + sel.length).split("}")[0];

test("both alerts draw the same ring, an outline", () => {
    for (const r of [rule(bundle, ".kx .kx-toast-wave"), rule(page, ".console .topbar .tb-alert-wave")]) {
        assert.match(r, /outline: 2px solid/);
        assert.match(r, /animation: kx-toast-wave /);
    }
});

test("the ring grows by px, never by the alert's size, and fits the top bar", () => {
    const wave = bundle.slice(bundle.indexOf("@keyframes kx-toast-wave")).split("\n")[0];
    assert.doesNotMatch(wave, /scale/);
    const out = Math.max(...[...wave.matchAll(/outline-offset: (-?\d+)px/g)].map((m) => Number(m[1]))) + 2;
    const pill = Number(/height: (\d+)px/.exec(rule(page, ".console .topbar .tb-alert"))[1]);
    const bar = Number(/--topbar: (\d+)px/.exec(tokens)[1]);
    assert.ok(pill + 2 * out <= bar, `${pill} + 2 × ${out} px in a bar of ${bar}`);
});
