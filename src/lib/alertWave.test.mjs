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

// A pedido's or a chat message's notice in the bar, over the search (owner
// 2026-12-22, mark 37 = A): taller than the alerts, so its ring stops sooner.
test("the notice in the bar has a ring of its own, inside the bar too", () => {
    const wave = rule(page, ".console .topbar .tb-notice-wave");
    assert.match(wave, /outline: 2px solid var\(--brand\)/);
    assert.match(wave, /animation: tb-notice-wave calc\(var\(--dur-fold\) \* 9\) ease-out 3 both/, "WAVE_MS counts these");
    const frames = page.slice(page.indexOf("@keyframes tb-notice-wave")).split("\n")[0];
    assert.doesNotMatch(frames, /scale/);
    const out = Math.max(...[...frames.matchAll(/outline-offset: (-?\d+)px/g)].map((m) => Number(m[1]))) + 2;
    const field = Number(/height: (\d+)px/.exec(rule(page, ".console .topbar .tb-search"))[1]);
    const bar = Number(/--topbar: (\d+)px/.exec(tokens)[1]);
    assert.match(rule(page, ".console .topbar .tb-notice"), /position: absolute; inset: 0;/, "as tall as the search it covers");
    assert.ok(field + 2 * out <= bar, `${field} + 2 × ${out} px in a bar of ${bar}`);
    // Reduced motion and a contrast theme keep the fixed ring alone.
    assert.match(page, /@media \(prefers-reduced-motion: reduce\) \{ \.console \.topbar \.tb-notice-wave \{ display: none; \} \}/);
    assert.match(page.slice(page.indexOf("@media (forced-colors: active)")), /\.tb-notice-wave \{ display: none; \}/);
});

test("only its Ver is a button: a click meant for the search opens nothing else", () => {
    const toast = read("src/components/console/Toast.jsx");
    const notice = toast.slice(toast.indexOf('className={`tb-notice'), toast.indexOf('className={`toast kx-toast'));
    assert.equal((notice.match(/onClick=/g) || []).length, 1);
    assert.match(notice, /title=\{shown\.text\}/, "the whole name in the tooltip");
    // The pointer that rests on the search is not a hand on the notice: only
    // a move holds its time, else the search never came back.
    assert.match(toast, /\[bar \? "onMouseMove" : "onMouseEnter"\]: \(\) => hold\(true\)/);
    // The place it left (a window over the bar) lets go of the time it held.
    assert.match(toast, /if \(holding\.current\) hold\(false\);\s*setLeaving\(true\);/);
    // The search stays there under it, with its focus and its key.
    assert.match(read("src/components/console/TopBar.jsx"), /tb-search"[\s\S]*?<\/button>\s*\{notice\}/);
});
