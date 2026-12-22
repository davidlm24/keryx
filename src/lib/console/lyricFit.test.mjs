import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { lineLimit, slideFit, stanzaAt, slideSpan, fitScale, fitSearch, clampShift, HEIGHT_MIN } from "./lyricFit.js";

test("the characters that fit on a screen line shrink as the letters grow", () => {
    assert.equal(lineLimit("large"), 31);
    assert.equal(lineLimit("medium"), 40);
    assert.equal(lineLimit("xxlarge"), 21);
    assert.equal(lineLimit(undefined), lineLimit("large"), "unknown size: the default");
    assert.ok(lineLimit("xsmall") > lineLimit("small"));
});

test("a free size, the font's width and the letter spacing (Rodada HF2)", () => {
    assert.equal(lineLimit("4.8"), lineLimit("large"), "a preset's number is the preset");
    assert.equal(lineLimit(12), 12);
    assert.equal(lineLimit(1), 152);
    assert.ok(lineLimit("4.8", { em: 0.6 }) < lineLimit("4.8"), "wider letters, fewer per line");
    assert.ok(lineLimit("4.8", { spacing: 0.1 }) < lineLimit("4.8"), "spaced letters, fewer per line");
    assert.ok(lineLimit("4.8", { spacing: -0.1 }) > lineLimit("4.8"));
    assert.equal(lineLimit("4.8", { em: 0 }), lineLimit("4.8"), "no measure: Geist's 0.55");
    assert.deepEqual(slideFit("A tua bondade me alcança", 7, { em: 0.55 }).wraps, [1]);
});

test("a slide's lines, characters and the lines that will wrap", () => {
    const fit = slideFit("Tu és fiel, Senhor\n\nA tua bondade me alcança todos os dias da minha vida\n", "large");
    assert.equal(fit.lines, 2, "blank lines do not count");
    assert.equal(fit.longest, 52);
    assert.deepEqual(fit.wraps, [2]);
    assert.equal(slideFit("Tu és fiel, Senhor", "large").wraps.length, 0);
    assert.equal(slideFit("ação", "large").chars, 4, "accents count as one character");
    assert.deepEqual(slideFit("", "large"), { lines: 0, chars: 0, longest: 0, limit: 31, wraps: [] });
});

test("the stanza around the caret, for Duplicar estrofe", () => {
    const text = "[Verso]\nlinha 1\nlinha 2\n\n[Refrão]\nrefrão 1\n\nfim";
    const refrao = text.indexOf("refrão 1");
    const [a, b] = stanzaAt(text, refrao);
    assert.equal(text.slice(a, b), "[Refrão]\nrefrão 1");
    assert.equal(text.slice(...stanzaAt(text, 0)), "[Verso]\nlinha 1\nlinha 2");
    assert.equal(text.slice(...stanzaAt(text, text.length)), "fim");
    const spaced = "um\ndois\n  \ntrês\n\n\nquatro\n";
    assert.equal(spaced.slice(...stanzaAt(spaced, 1)), "um\ndois", "a line of spaces separates stanzas, as the slides split them");
    assert.equal(spaced.slice(...stanzaAt(spaced, spaced.indexOf("\n\n") + 1)), "quatro", "on a blank line: the stanza after it");
    assert.equal(spaced.slice(...stanzaAt(spaced, spaced.length)), "quatro", "trailing blank: the stanza before it");
});

test("slideSpan finds each slide's own lines, a repeated chorus its own copy", () => {
    const text = "[Verso]\nlinha 1\nlinha 2\n\n[Refrão]\nrefrão 1\nrefrão 2\n\n[Verso 2]\noutra 1\n\n[Refrão]\nrefrão 1\nrefrão 2";
    const slides = [{ text: "linha 1\nlinha 2" }, { text: "refrão 1\nrefrão 2" }, { text: "outra 1" }, { text: "refrão 1\nrefrão 2" }];
    const [a, b] = slideSpan(text, slides, 1);
    assert.equal(text.slice(a, b), "refrão 1\nrefrão 2");
    const second = slideSpan(text, slides, 3);
    assert.equal(text.slice(...second), "refrão 1\nrefrão 2");
    assert.ok(second[0] > b);
    // Two-line slides of one stanza (Dividir por 2 linhas) each find their part.
    const four = "a\nb\nc\nd";
    assert.equal(four.slice(...slideSpan(four, [{ text: "a\nb" }, { text: "c\nd" }], 1)), "c\nd");
    // Whole lines only, trailing spaces ignored.
    assert.deepEqual(slideSpan("linha 10\nlinha 1  ", [{ text: "linha 1" }], 0), [9, 16]);
});

test("slideSpan is null when the slide is not in the lyrics", () => {
    assert.equal(slideSpan("outra letra", [{ text: "não está" }], 0), null);
    assert.equal(slideSpan("x", [], 0), null);
    assert.equal(slideSpan("x", [{ text: "" }], 0), null);
});

test("slideSpan maps stripped slides back to chorded lyric lines", () => {
    const text = "[Verso]\n[G]Deus é [D]fiel\n[Em]Santo é Ele\n\n[Refrão]\nrefrão um";
    const slides = [{ text: "Deus é fiel\nSanto é Ele" }, { text: "refrão um" }];
    const [a, b] = slideSpan(text, slides, 0);
    assert.equal(text.slice(a, b), "[G]Deus é [D]fiel\n[Em]Santo é Ele", "the selection covers the chorded lines");
    assert.equal(text.slice(...slideSpan(text, slides, 1)), "refrão um");
});

test("fitScale: the font shrinks only as much as the longest line needs", () => {
    assert.equal(fitScale(800, 600), 1, "fits: untouched");
    assert.equal(fitScale(800, 1000), 0.8);
    assert.equal(fitScale(800, 4000), 0.55, "never below the minimum");
    assert.equal(fitScale(800, 4000, 0.3), 0.3);
    assert.equal(fitScale(0, 100), 1, "nothing measured yet: untouched");
});

test("fitSearch: the largest share of the font at which the slide fits", () => {
    assert.equal(fitSearch(() => true), 1, "fits as it is: untouched");
    // Fits at 0.6 and below (a height that rewraps is still monotone).
    const f = fitSearch((x) => x <= 0.6);
    assert.ok(f <= 0.6 && f > 0.59, `close below the edge: ${f}`);
    assert.equal(fitSearch(() => false), HEIGHT_MIN, "never fits: the floor");
    assert.equal(fitSearch(() => false, 0.3), 0.3);
});

test("clampShift: the nudge moves the text, never out of the safe area", () => {
    // Text 100..300 in an area 50..400: room 50 up, 100 down.
    assert.equal(clampShift(0, 100, 300, 50, 400), 0);
    assert.equal(clampShift(30, 100, 300, 50, 400), 30);
    assert.equal(clampShift(250, 100, 300, 50, 400), 100, "down only as far as the area");
    assert.equal(clampShift(-80, 100, 300, 50, 400), -50, "up only as far as the area");
    // Text taller than the area (should not happen after the fit): no push out.
    assert.equal(clampShift(40, 40, 420, 50, 400), 0);
    assert.equal(clampShift("x", 100, 300, 50, 400), 0);
});

import { boxHolds, boxSizes, lineRoom } from "../screenFit.js";

test("boxHolds: the glyphs standing past their lines are not overflow; a line more is (owner 2026-11-12)", () => {
    // Measured on the Palco at 1024 x 768: one line at 92 px overflowed its box by 5 px with room to spare.
    assert.equal(boxHolds({ scrollH: 226, clientH: 221, scrollW: 963, clientW: 963, fontPx: 92 }), true);
    assert.equal(boxHolds({ scrollH: 71, clientH: 68, scrollW: 500, clientW: 500, fontPx: 57 }), true);
    // A whole line more does not fit.
    assert.equal(boxHolds({ scrollH: 650 + 110, clientH: 650, scrollW: 900, clientW: 900, fontPx: 92 }), false);
    // The width keeps 1 px: a chord line never wraps.
    assert.equal(boxHolds({ scrollH: 100, clientH: 100, scrollW: 905, clientW: 900, fontPx: 92 }), false);
    // A tiny font (a Multiview tile) keeps the 1 px floor.
    assert.equal(boxHolds({ scrollH: 12, clientH: 10, scrollW: 50, clientW: 50, fontPx: 4 }), false);
});

test("boxSizes: a slide is measured again only when its box or its text changed size (PERF-005)", () => {
    const box = { clientWidth: 1920, clientHeight: 1080 }, text = { clientWidth: 900, clientHeight: 130 };
    const measured = boxSizes(box, text);
    assert.equal(boxSizes({ ...box }, { ...text }), measured);
    assert.notEqual(boxSizes({ ...box, clientHeight: 1000 }, text), measured, "the output's Margens, a resize");
    assert.notEqual(boxSizes(box, { ...text, clientHeight: 156 }), measured, "the output's Escala");
    assert.equal(boxSizes(box, null), "1920x1080 ", "a slide with no words");
});

test("lineRoom: a line has the same room with the theme's Faixa as without a box (DEZ-112)", () => {
    // 1920 wide, the content 84 % of it; the band's padding is its negative margin.
    const plain = { maxWidth: "100%", paddingLeft: "0px", paddingRight: "0px", marginLeft: "0px", marginRight: "0px" };
    const band = (m) => ({ maxWidth: "none", paddingLeft: `${m}px`, paddingRight: `${m}px`, marginLeft: `-${m}px`, marginRight: `-${m}px` });
    assert.equal(lineRoom(1612.8, plain), 1612.8);
    assert.equal(lineRoom(1612.8, band(153.6)), 1612.8);
    assert.equal(lineRoom(1459.2, band(230.4)), 1459.2, "Margem G");
    assert.equal(lineRoom(1600, { ...plain, maxWidth: "80%" }), 1280, "the width a theme asks for");
    assert.equal(lineRoom(1600, { ...plain, maxWidth: "80%", paddingLeft: "46px", paddingRight: "46px" }), 1188, "Bloco takes its padding");
});

test("the theme's Faixa is as wide as its Margem says, and two editions' bands never overlap (DEZ-112)", () => {
    const read = (p) => readFileSync(new URL("../../components/screen/" + p, import.meta.url), "utf8");
    const jsx = read("ScreenRenderer.jsx"), css = read("screen.css");
    assert.match(jsx, /"1\.4cqw var\(--ks-br\) 1\.4cqw var\(--ks-bl\)"/);
    assert.match(jsx, /marginInline = "calc\(-1 \* var\(--ks-bl\)\) calc\(-1 \* var\(--ks-br\)\)"/);
    assert.match(css, /--ks-bl: var\(--ks-mx, 8cqw\); --ks-br: var\(--ks-mx, 8cqw\);/);
    // Beside each other, each takes half of the 3cqw between them.
    assert.match(css, /\.ks-pair \{ display: grid; gap: 3cqw;/);
    assert.match(css, /\.is-side \.ks-text:first-child \{ --ks-br: 1\.5cqw; \}/);
    assert.match(css, /\.is-side \.ks-text:last-child \{ --ks-bl: 1\.5cqw; \}/);
});
