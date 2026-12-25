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
// Rodada DS2 and are read, as they ship, from
// docs/design-system/tokens.css (what they mix is written in tokens.json);
// the rules that wear them from bundle.css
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
const JSON_TOKENS = JSON.parse(read("docs/design-system/tokens.json"));
const recipe = (name) => [...JSON_TOKENS.color.tokens, ...JSON_TOKENS.shadow.tokens].find((t) => `--${t.name}` === name).value;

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

const air = token("--live-bg");
const prev = token("--prev-bg");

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

// A colour that lets the ground show (#rrggbbaa), laid over it.
const over = (name, ground) => {
    const m = TOKENS_CSS.match(new RegExp(`${name}:\\s*#([0-9a-f]{6})([0-9a-f]{2})?\\b`, "i"));
    assert.ok(m, `tokens.css has ${name}`);
    const a = m[2] ? parseInt(m[2], 16) / 255 : 1;
    return hex(`#${m[1]}`).map((c, i) => c * a + ground[i] * (1 - a));
};

// The words that say the state (owner 2026-12-22, mark 5 = A): the letters
// are the brand's dark text on the two colours the owner picked; in white
// they were 3.2:1 on the green and 2.2:1 on the gold.
test("the No ar and Prévia tags and the number on both are dark letters that pass AA", () => {
    const ink = token("--on-brand");
    for (const state of ["--air", "--prev"]) {
        const r = contrast(ink, token(state));
        assert.ok(r >= 4.5, `on-brand on ${state}: ${r.toFixed(2)}:1`);
    }
    const rule = (sel) => BUNDLE.split("\n").find((l) => l.startsWith(`${sel} {`)) || "";
    assert.match(rule(".kx .kx-state"), /[; ]color: var\(--on-brand\);/);
    assert.match(rule(".kx .is-air.is-prev > .kx-slide-n, .kx .is-air.is-prev > .kx-verse-n"), /[; ]color: var\(--on-brand\);/);
    // Under Tela preta or the Logo the tag is grey, its letters light.
    assert.match(rule(".kx .is-covered .kx-state.is-air"), /background: var\(--bg-4\); color: var\(--fg-1\);/);
});

// The second line and the time of a row on air, in the Prévia or marked, in
// the console (bg-1) and inside a window (bg-2): fg-3 there was 4.0 to 4.4:1.
test("a row's second line and time pass AA on every wash, and its warning stays orange", () => {
    const grounds = { console: token("--bg-1"), window: token("--bg-2") };
    for (const [where, ground] of Object.entries(grounds)) {
        for (const wash of ["--air-tint", "--prev-tint", "--sel-bg"]) {
            for (const ink of ["--fg-2", "--warn-fg"]) {
                const r = contrast(token(ink), over(wash, ground));
                assert.ok(r >= 4.5, `${ink} on ${wash}, ${where}: ${r.toFixed(2)}:1`);
            }
        }
    }
    const lifted = ".kx-row:is(.is-air, .is-prev, .is-marked) :is(.kx-row-meta, .kx-row-time) { color: var(--fg-2); }";
    const warning = ".kx-row .kx-row-meta.kx-warn { color: var(--warn-fg); }";
    assert.ok(BUNDLE.includes(lifted));
    // "Arquivo não encontrado": as specific as the lift, so it comes after it.
    assert.ok(BUNDLE.indexOf(warning) > BUNDLE.indexOf(lifted));
    assert.ok(BUNDLE.indexOf(lifted) > BUNDLE.indexOf(".kx-row .kx-row-time {"));
    // The narrow lists (a notebook's Setlist) say it in the same orange.
    assert.match(read("src/components/console/console.css"), /\.kx-acts-list \.kx-row \.kx-row-meta\.kx-warn \{ color: var\(--warn-fg\); \}/);
    // The Setlist's "parou aqui" row lifts its line too, never over a warning.
    assert.match(read("src/components/console/console.css"), /\.rund \.kx-row\.is-last \.kx-row-meta:not\(\.kx-warn\) \{ color: var\(--fg-2\); \}/);
});

test("the washes are mixed from their state's colour and the row's ground", () => {
    assert.equal(recipe("--live-bg"), "color-mix(in srgb, var(--air) 16%, var(--bg-2))");
    assert.equal(recipe("--prev-bg"), "color-mix(in srgb, var(--prev) 34%, var(--bg-2))");
});

// DEZ-455: the phone and the screens on the network draw these on browsers
// with no color-mix (Chrome before 111, Safari before 16.2), where a colour
// made with it and a var() is no colour at all. What says something there
// has a plain colour to fall back to, and the glass keeps its solid ground.
test("what a phone's colours say survives a browser with no color-mix", () => {
    const plain = (file) => { const m = read(file).match(/@supports not \(color: color-mix\(in srgb, red, blue\)\) \{([\s\S]*?)\n\}/); return m ? m[1] : ""; };
    const remote = plain("src/components/network/remote.css");
    for (const sel of [".rm-hold-fill", ".rm-hold.is-end .rm-hold-fill", ".rm-b.rm-act.is-end .rm-hold-fill", ".rm-vrow.is-in", ".rm-stage"]) assert.ok(remote.includes(sel), `${sel} has a plain colour`);
    assert.ok(plain("src/components/network/net.css").includes(".net-reconnect"));
    for (const sel of [".kl-el.is-box", ".kl-el.kl-band"]) assert.ok(plain("src/components/screen/layout.css").includes(sel), sel);
    // The slide on air with no time to count is lit: it is .is-cur too, and this block comes last.
    assert.match(plain("src/components/screen/layout.css"), /\.kl-seg\.is-cur:not\(\.is-lit\)/);
    for (const block of [remote, plain("src/components/network/net.css"), plain("src/components/screen/layout.css")]) assert.doesNotMatch(block, /color-mix/);
    const glass = read("src/components/network/remote.css").split("\n").filter((l) => l.startsWith("@supports (") && l.includes("backdrop-filter"));
    assert.equal(glass.length, 1);
    assert.match(glass[0], /and \(color: color-mix\(in srgb, red, blue\)\)/);
});

test("each state carries a ring of its colour, the next slide a grey one, and no left bar", () => {
    assert.equal(recipe("--live-ring"), "inset 0 0 0 1px color-mix(in srgb, var(--air) 75%, transparent)");
    assert.equal(recipe("--prev-ring"), "inset 0 0 0 1px color-mix(in srgb, var(--prev) 75%, transparent)");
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

// Found on screen (mark 33, 2026-12-22): the row's own grey won over .kx-warn,
// so no list ever showed a missing file or a refused link in orange.
test("a row's second line in kx-warn is orange, whatever the row's own rule says", () => {
    const rules = [...BUNDLE.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]*\.kx-row-meta[^{}]*)\{([^}]*)\}/g)].map(([, sel, body]) => ({ sel: sel.trim(), color: /(?:^|;)\s*color:\s*([^;]+)/.exec(body)?.[1].trim() })).filter((r) => r.color);
    // An :is() weighs as one of its choices.
    const classes = (sel) => (sel.replace(/:is\(([^,)]*)[^)]*\)/g, "$1").match(/\.[\w-]+/g) || []).length;
    const warn = rules.find((r) => r.sel.endsWith(".kx-row-meta.kx-warn"));
    assert.equal(warn?.color, "var(--warn-fg)");
    for (const r of rules) if (r !== warn) assert.ok(classes(warn.sel) > classes(r.sel), r.sel);
    // Readable on the row's grounds: plain, and with the Prévia's light wash.
    const wash = hex("#d9a84e").map((c, i) => c * 0x29 / 255 + token("--bg-1")[i] * (1 - 0x29 / 255));
    for (const ground of [token("--bg-1"), token("--bg-2"), wash]) assert.ok(contrast(token("--warn-fg"), ground) >= 4.5);
});
