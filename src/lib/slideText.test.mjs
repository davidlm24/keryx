import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { drawsText, lyricsEffect, cased } from "./slideText.js";
import { currentSlide } from "../../shared/live-state.mjs";
import { songSlidesFor } from "./songImport.js";

const css = readFileSync(new URL("../components/screen/screen.css", import.meta.url), "utf8");
const renderer = readFileSync(new URL("../components/screen/ScreenRenderer.jsx", import.meta.url), "utf8");

test("a slide with no words draws no text element: no empty band or block (DEZ-103)", () => {
    const slides = [{ text: "Grande é o Senhor" }, { text: "", label: "Ministração" }];
    const on = (index, more) => currentSlide({ kind: "lyrics", slides, index, ...more }) || { text: "" };
    assert.equal(drawsText(on(0, { intro: true })), false, "the introduction");
    assert.equal(drawsText(on(1)), false, "a part with no lyrics");
    assert.equal(drawsText({ text: "", image_url: "/media/a.png" }), false, "a picture alone");
    assert.equal(drawsText(on(0)), true);
    assert.equal(drawsText({ text: "Legenda", image_url: "/media/a.png" }), true, "a picture with its words");
    assert.equal(drawsText({ text: "" }, { text: "Porque Deus", version: "NVI" }), true, "a second edition");
    // The renderer asks it, and nothing else, whether to draw the element.
    assert.match(renderer, /const words = drawsText\(slide, pair \|\| chorded\);/);
    assert.match(renderer, /\) : words && \(\s*<div ref=\{textRef\}/);
});

test("a part with no lyrics keeps the musicians' note on a screen with Anotações; the introduction draws nothing", () => {
    const { slides, chordedSlides } = songSlidesFor({ lyrics: "[Verso]\n[G]Grande é o Senhor\n\n[Solo]\n// só violão\n\nE mui digno" });
    assert.equal(slides[1].text, "");
    assert.equal(chordedSlides[1], "// só violão", "the twin ScreenRenderer gets from twinFor");
    assert.equal(drawsText(slides[1], chordedSlides[1]), true);
    assert.equal(drawsText(slides[1], null), false, "Anotações off");
    // In the introduction content.index is 0 already: the first slide's twin is not its words.
    assert.equal(currentSlide({ kind: "lyrics", slides, index: 0, intro: true }), null);
    assert.match(renderer, /const current = currentSlide\(content\);[\s\S]*const chorded = lyrics && current \? twinFor\(/);
});

test("letters in degradê are never split: the pieces would be invisible (DEZ-132)", () => {
    const song = { kind: "lyrics" };
    for (const transition of ["lines", "focus"]) {
        assert.equal(lyricsEffect(song, { transition }, false), transition);
        assert.equal(lyricsEffect(song, { transition, text_color_2: "" }, false), transition, "a theme with no second colour");
        assert.equal(lyricsEffect(song, { transition, text_color_2: "#ffee00" }, false), "", "the plain fade");
        assert.equal(lyricsEffect(song, { transition }, true), "", "a still preview");
        assert.equal(lyricsEffect({ kind: "bible" }, { transition }, false), "", "a passage");
    }
    assert.equal(lyricsEffect(song, { transition: "slide" }, false), "");
    assert.equal(lyricsEffect(song, {}, false), "");
    // The same in an Escola activity: the word given back does not pop in degradê.
    const activity = readFileSync(new URL("../components/screen/ActivityView.jsx", import.meta.url), "utf8");
    assert.match(activity, /const pops = !text\.backgroundImage;/);
    assert.match(activity, /r\.last && pops \? "is-new"/);
});

test("the theme's capitals survive the split into letters (DEZ-137)", () => {
    assert.equal(cased("grande é o senhor\ne mui digno", "capitalize"), "Grande É O Senhor\nE Mui Digno");
    assert.equal(cased("d'água d’água guarda-chuva (amor) 2ª vez", "capitalize"), "D'água D’água Guarda-Chuva (Amor) 2ª Vez");
    assert.equal(cased("corac\u0327a\u0303o", "capitalize"), "Corac\u0327a\u0303o", "a decomposed accent does not start a word");
    assert.equal(cased("Coração", "upper"), "CORAÇÃO");
    for (const how of ["", undefined, "none"]) assert.equal(cased("grande É", how), "grande É");
    assert.match(css, /\.ks-lyrics-animated \.ks-letter \{[^}]*text-transform: none/, "a letter's own box starts no word");
    assert.match(renderer, /<AnimatedLyrics text=\{cased\(slide\.text, style\.text_case\)\}/);
});

test("the split lyrics keep the theme's underline, and no mask once a line is in (DEZ-137)", () => {
    // An inline-block takes no decoration from its parent: passed down at every level.
    assert.match(css, /\.ks-lyrics-animated > span, \.ks-lyrics-animated :is\(\.ks-word, \.ks-letter, \.ks-reveal-line\) \{ text-decoration: inherit; \}/);
    // The mask clips the shadow and the outline to the line's box: only while it is revealed.
    const [frames] = css.match(/@keyframes ks-reveal \{[\s\S]*?\n\}/) || [""];
    assert.equal((frames.match(/mask-image:/g) || []).length, 2, "in both keyframes, or it flips half way");
    assert.doesNotMatch(css.replace(frames, ""), /mask-/);
    assert.match(css, /animation: ks-reveal [^;]*backwards;/, "nothing of it is left after the last frame");
    // A line with chords stays a line of its own (.ns-line is a block).
    assert.match(css, /\.ks-lyrics-animated > \.ks-reveal-line \{ display: inline-block;/);
});

test("the outputs play the lyric transitions whatever this computer's animations setting (DEZ-136)", () => {
    // Every rule about the lyrics' own animations under reduced motion is the console's (.kx).
    const blocks = [...css.matchAll(/@media \(prefers-reduced-motion: reduce\) \{([\s\S]*?\})\s*\}/g)].map((m) => m[1]);
    const rules = blocks.flatMap((b) => [...b.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{[^}]*\}/g)].map((m) => m[1].trim()));
    const lyrics = rules.filter((s) => /ks-(lyrics-animated|anim-|letter|focus-line|reveal-line)/.test(s));
    assert.equal(lyrics.length, 2);
    for (const s of lyrics) assert.match(s, /^\.kx /, s);
});
