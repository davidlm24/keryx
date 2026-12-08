import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// On air and selected (the Prévia) in the console's lists. Rodada P (owner
// 2026-10-22, P1 = B): green = on air, gold = selected, a light wash plus a
// 1px ring of each colour, no left bars. Two audits (Rodada DS1) found that
// washes of the same strength differ by hue alone (1.06:1 in lightness, one
// colour to a protanope), so the gold wash is the lighter one (34 % against
// green 16 %); this keeps the numbers honest when a token or a percentage
// changes. The washes are tokens since
// Rodada DS2 and are read, with the colours they mix, from
// docs/design-system/tokens.css; the rules that wear them from bundle.css
// (the slide's component since Rodada DS3), so the test follows what ships.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");

const TOKENS_CSS = read("docs/design-system/tokens.css");
const TOKENS = Object.fromEntries([...TOKENS_CSS.matchAll(/(--[\w-]+):\s*(#[0-9a-f]{6})\b/gi)].map(([, k, v]) => [k, v]));
const BUNDLE = read("docs/design-system/components/bundle.css");

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const token = (name) => {
    assert.ok(TOKENS[name], `tokens.css has ${name}`);
    return hex(TOKENS[name]);
};
// `color-mix(in srgb, var(--a) N%, var(--b))`: a straight mix of the sRGB values.
function wash(name) {
    const m = TOKENS_CSS.match(new RegExp(`${name}:\\s*color-mix\\(in srgb,\\s*var\\((--[\\w-]+)\\)\\s*([\\d.]+)%,\\s*var\\((--[\\w-]+)\\)\\)`));
    assert.ok(m, `tokens.css defines ${name} as a color-mix`);
    const [, a, pct, b] = m;
    const p = Number(pct) / 100;
    const ca = token(a), cb = token(b);
    return ca.map((x, i) => x * p + cb[i] * (1 - p));
}

const linear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const luminance = (rgb) => { const [r, g, b] = rgb.map(linear); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a, b) => { const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };

// CIE L*a*b* (D65) and CIE76 ΔE, enough to tell two fills apart.
function lab(rgb) {
    const [r, g, b] = rgb.map(linear);
    const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
    const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047);
    const y = f(0.2126 * r + 0.7152 * g + 0.0722 * b);
    const z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883);
    return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
const deltaE = (a, b) => { const [p, q] = [lab(a), lab(b)]; return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); };

// The classic dichromat matrices on sRGB values (the same protan matrix the
// PR's screenshots apply to the page with an SVG feColorMatrix).
const PROTAN = [[0.567, 0.433, 0], [0.558, 0.442, 0], [0, 0.242, 0.758]];
const DEUTAN = [[0.625, 0.375, 0], [0.7, 0.3, 0], [0, 0.3, 0.7]];
const simulate = (rgb, m) => m.map((row) => row[0] * rgb[0] + row[1] * rgb[1] + row[2] * rgb[2]);

// ΔE 20 is "clearly two colours" at a glance, in a hurry, on a dim church
// monitor (ΔE 2–3 is the just-noticeable step; 10 already reads as
// different side by side). The old 24 %/24 % pair was 16.4 for a protanope.
const CVD_MIN = 20;

const air = wash("--live-bg");
const prev = wash("--prev-bg");

test("on air and Prévia differ in lightness, not only in hue", () => {
    const ratio = contrast(air, prev);
    assert.ok(ratio >= 1.4, `on air / Prévia lightness ratio ${ratio.toFixed(2)}:1 (at least 1.4:1; it was 1.06:1)`);
});

test("on air and Prévia stay apart for protanopes and deuteranopes", () => {
    for (const [name, m] of [["protan", PROTAN], ["deutan", DEUTAN]]) {
        const d = deltaE(simulate(air, m), simulate(prev, m));
        assert.ok(d >= CVD_MIN, `${name}: ΔE ${d.toFixed(1)} (at least ${CVD_MIN})`);
    }
});

test("the labels and numbers on the washes pass AA", () => {
    const fg1 = token("--fg-1"), fg2 = token("--fg-2");
    const aa = (fg, bg, what) => { const r = contrast(fg, bg); assert.ok(r >= 4.5, `${what}: ${r.toFixed(2)}:1`); };
    aa(fg2, air, "fg-2 on the on-air wash");
    aa(fg1, prev, "fg-1 on the selected wash");
    // fg-2 on the gold wash is 4.3:1 at 34 %: the console draws the label
    // and the number there in fg-1. Pin the rule so nobody puts fg-2 back.
    assert.match(BUNDLE, /\.is-prev > \.kx-slide-n, \.kx \.is-prev > \.kx-verse-n, \.kx \.is-prev \.kx-slide-lab \{ color: var\(--fg-1\); \}/);
    assert.match(BUNDLE, /\.is-air > :is\(\.kx-slide-n, \.kx-verse-n\), \.kx \.is-air \.kx-slide-lab \{ color: var\(--fg-2\); \}/);
});

test("each state carries a ring of its colour, the next slide a grey one, and no left bar", () => {
    assert.match(TOKENS_CSS, /--live-ring:\s*inset 0 0 0 1px color-mix\(in srgb, var\(--air\) 75%, transparent\)/);
    assert.match(TOKENS_CSS, /--prev-ring:\s*inset 0 0 0 1px color-mix\(in srgb, var\(--prev\) 75%, transparent\)/);
    assert.match(TOKENS_CSS, /--next-ring:\s*inset 0 0 0 1px var\(--line-strong\)/);
    assert.match(BUNDLE, /\.kx \.kx-slide\.is-air, \.kx \.kx-verse\.is-air, \.kx \.onair-card\.is-air \{ background: var\(--live-bg\); box-shadow: var\(--live-ring\); \}/);
    assert.match(BUNDLE, /\.kx \.kx-slide\.is-prev, \.kx \.kx-verse\.is-prev, \.kx \.onair-card\.is-prev \{ background: var\(--prev-bg\); box-shadow: var\(--prev-ring\); \}/);
    assert.match(BUNDLE, /\.kx :is\(\.kx-slide, \.onair-card\)\.is-next \{ box-shadow: var\(--next-ring\); \}/);
    assert.doesNotMatch(TOKENS_CSS, /--(live|next)-bar:/);
    assert.doesNotMatch(BUNDLE, /\.kx-row\.is-(air|prev|rh)::before \{ background/);
});

// "ok" is the same green as the air, so it stays on what works now — a
// connection, an output open, the meters — and what is only information is
// neutral (owner 2026-12-08, mockup "Auditoria de layout 08/12" round 2,
// J5 = A: a licence chip or "Atendido" read as NO AR).
test("passive badges and bars are neutral, never the ok green (J5 = A)", () => {
    const sheets = {
        "src/components/console/console.css": [".ready-g", ".ped-badge.is-done", ".prog2 > i", ".upd-bar > b", ".import-dialog .is-ok .im-glyph", ".bib-lic.is-open", ".ob-steps > .is-done", ".sync .sync-ok", ".sm-chip.is-ok"],
        "src/components/network/remote.css": [".rm-added", ".rm-b.is-plan.is-added", ".rm-ped-s.is-done"],
    };
    for (const [file, selectors] of Object.entries(sheets)) {
        const css = read(file);
        for (const sel of selectors) {
            const rules = css.split("\n").filter((l) => l.includes(sel) && l.includes("{"));
            assert.ok(rules.length, `${sel} is in ${file}`);
            for (const r of rules) assert.ok(!/var\(--ok/.test(r), `${sel} uses the ok green: ${r}`);
        }
    }
    // The live dots keep it.
    assert.match(BUNDLE, /\.kx-status \.kx-dot \{ background: var\(--ok\); \}/);
});
