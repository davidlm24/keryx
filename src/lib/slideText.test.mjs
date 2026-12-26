import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { drawsText, lyricsEffect, cased, transitionMs, introTitle, wordsOut, wordsLeft, slideChange } from "./slideText.js";
import { applyOp, currentSlide, emptyState } from "../../shared/live-state.mjs";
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

// The last words fade out into a blank slide (owner 2026-12-26, request 2).
const T0 = 1_000_000;
const PARTS = [{ text: "Quando a manhã chegar", label: "Estrofe" }, { text: "", label: "Instrumental" }, { text: "Canta outra vez comigo", label: "Refrão" }, { text: "", label: "Solo" }, { text: "", label: "Ministração" }];
const sent = (more = {}) => applyOp(emptyState(T0), "content.show", { kind: "lyrics", title: "Canção", slides: PARTS, index: 0, ...more }, T0);
const to = (state, index) => applyOp(state, "content.goTo", { index }, T0 + 5000);
// The screen's own walk (useWordsOut): what fades out after each view.
const walk = (...states) => { let was = null, out = null; return states.map((s) => { out = wordsOut(was, s?.content || null, out); was = s?.content || null; return out && [out.from.index, out.ms]; }); };

test("how long the theme's transition lasts: its own ms, else the one the stylesheet has; Corte none", () => {
    assert.equal(transitionMs({ transition: "slide", transition_ms: 600 }), 600);
    assert.deepEqual(["fade", "slide", "focus", "lines"].map((transition) => transitionMs({ transition })), [400, 350, 360, 300]);
    assert.deepEqual([transitionMs({}), transitionMs(undefined), transitionMs({ transition: "" }), transitionMs({ transition: "crossfade" })], [400, 400, 400, 400]);
    assert.equal(transitionMs({ transition: "cut", transition_ms: 600 }), 0);
    assert.equal(transitionMs({ transition: "none" }), 0, "an old theme's");
});

test("the last words fade out into a blank slide, in the theme's time, and only there", () => {
    const a = sent();
    assert.deepEqual(walk(a, to(a, 1)), [null, [0, 400]]);
    assert.deepEqual(walk(a, to(a, 2)), [null, null], "words into words: the theme's transition, as before");
    assert.deepEqual(walk(a, to(a, 1), to(a, 2)), [null, [0, 400], null], "the next words come in as any slide, nothing left of the old ones");
    // A seek straight into a blank, or from one blank to another before the fade ended.
    const c = to(a, 2);
    assert.deepEqual(walk(c, to(c, 4)), [null, [2, 400]]);
    assert.deepEqual(walk(c, to(c, 3), to(c, 4)), [null, [2, 400], [2, 400]], "the same words, still going");
    // The same view drawn again (a volume, another screen) neither stops nor starts it.
    const blank = to(a, 1);
    assert.deepEqual(walk(a, blank, applyOp(blank, "alert.show", { message: "Carro na saída" }, T0 + 5100)), [null, [0, 400], [0, 400]]);
    const slow = sent({ style: { transition: "slide", transition_ms: 600 } });
    assert.deepEqual(walk(slow, to(slow, 1)), [null, [0, 600]]);
    const cut = sent({ style: { transition: "cut" } });
    assert.deepEqual(walk(cut, to(cut, 1)), [null, null], "a theme on Corte cuts");
});

test("a screen opened on a blank slide, Esc on it and Desfazer never bring the old words back", () => {
    const blank = to(sent(), 1);
    assert.deepEqual(walk(blank), [null], "the projector reopened there: only the background");
    const ended = applyOp(blank, "clear", { fade: 300 }, T0 + 6000);
    const back = applyOp(ended, "content.show", { kind: "lyrics", title: "Canção", slides: PARTS, index: 1 }, T0 + 7000);
    assert.deepEqual(walk(blank, ended, back), [null, null, null]);
    assert.deepEqual(walk(sent(), back), [null, null], "another item: the screen's own fade (exitFade.js)");
    assert.equal(wordsOut(null, null, null), null);
});

test("what counts as blank: a song's slide with no words or picture, its introduction too, never its title", () => {
    const intro = sent({ introMode: "blank" });
    assert.equal(intro.content.intro, true);
    assert.deepEqual(walk({ content: { ...intro.content, intro: false } }, intro), [null, [0, 400]], "back to before the first mark");
    const titled = sent({ introMode: "title" });
    assert.equal(introTitle(titled.content), true);
    assert.equal(introTitle(intro.content), false);
    assert.deepEqual(walk({ content: { ...titled.content, intro: false } }, titled), [null, null], "the title comes in as a slide");
    // The title gives way to a song that begins with an [Introdução].
    const begins = sent({ introMode: "title", slides: [PARTS[1], PARTS[0]] });
    assert.deepEqual(walk(begins, to(begins, 0)), [null, [0, 400]]);
    const picture = sent({ slides: [PARTS[0], { text: "", image_url: "/media/a.png" }] });
    assert.deepEqual(walk(picture, to(picture, 1)), [null, null], "a picture is not a blank");
    const text = sent({ kind: "text", slides: [{ text: "Aula" }, { text: "", label: "Imagem" }] });
    assert.deepEqual(walk(text, to(text, 1)), [null, null], "a song's rule alone");
});

test("the screen taken off while the last words leave: the ghost goes on from where they were", () => {
    const a = sent();
    const blank = to(a, 1).content;
    const out = wordsOut(a.content, blank, null, 1000);
    assert.deepEqual([out.from.index, out.ms, out.gone], [0, 400, 0]);
    const left = wordsLeft(out, blank, 1150);
    assert.deepEqual([left.from, left.ms, left.gone], [a.content, 400, 150], "150 ms of the fade already gone");
    assert.equal(wordsLeft(out, blank, 1400), null, "the words had left");
    assert.equal(wordsLeft(out, to(a, 2).content, 1150), null, "the next words were on the screen");
    assert.equal(wordsLeft(out, { ...blank, startedAt: T0 + 9000 }, 1150), null, "another item");
    assert.equal(wordsLeft(null, blank, 1150), null);
});

test("a rapid change (under 300 ms) is timed by the slide on air, not by the words still leaving", () => {
    const step = (was, key, at, leaving = false) => slideChange(was, key, at, leaving);
    const words = step({ key: "s:0", at: 0, rapid: false }, "s:0", 900);
    assert.equal(words.rapid, false, "the same slide drawn again");
    // A blank of 750 ms under a fade of 600: the next words come in as any slide.
    const blank = step(words, "s:1", 5000, true);
    assert.equal(step(step(blank, "s:1", 5600), "s:2", 5750).rapid, false);
    assert.equal(step(blank, "s:2", 5200).rapid, true, "200 ms apart");
    // The leaving words keep the effect they had: a blank that comes fast does not redraw them.
    const second = step(words, "s:1", 5000);
    assert.equal(step(second, "s:2", 5200, true).rapid, false);
    assert.equal(step(step(second, "s:2", 5100), "s:3", 5900, true).rapid, true);
    assert.match(renderer, /slideChange\(change\.current, airKey, performance\.now\(\), leaving\)/);
});

test("every screen that draws the lyrics asks the same rule; the Palco's lyrics and the stills cut, the Pastor's monitor of the projection fades as it", () => {
    const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
    assert.match(renderer, /useWordsOut\(now, fades, left\)/);
    // A still, a ghost and a monitor asked for less motion do not fade.
    assert.match(renderer, /fades=\{!still && !\(preview && calmComputer\(\)\)\}/);
    assert.match(read("pages/StreamView.jsx"), /useWordsOut\(/);
    assert.match(read("components/screen/OutputScreen.jsx"), /transition: "cut"/, "musicians read the change at once");
    // The Pastor's Monitor da projeção mirrors the projector: the live state as it is, never the instant one.
    assert.match(read("pages/PastorView.jsx"), /live=\{live\} screenState=\{instantLyricsState\(live\)\}/);
    assert.match(read("components/screen/LayoutRenderer.jsx"), /"kl-mon"><ScreenRenderer state=\{live\}[^>]*motion=\{Boolean\(el\.props\.video\) && !embed\}/);
    assert.match(css, /@keyframes ks-out \{ to \{ opacity: 0; \} \}/);
});
