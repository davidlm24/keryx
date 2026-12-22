import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { slideJump } from "./slideJump.js";
import { slidesFromLyrics } from "../songImport.js";

const song = (slides, index = 0, more = {}) => ({ kind: "lyrics", title: "Hino", slides, index, startedAt: 5, ...more });
const v = (text) => ({ text });
const r = (text, label = "Refrão") => ({ text, label, is_chorus: true });
const at = (content, key) => { const j = slideJump(content, key); return j && (j.say || j.index); };

test("1 to 9 go to the slide with that number, as the cards of No ar show it (UX-018)", () => {
    const slides = [v("a"), v("b"), v("c")];
    assert.equal(at(song(slides), 1), 0);
    assert.equal(at(song(slides), 3), 2);
    assert.equal(at(song(slides, 2), 3), 2, "the one on air already: nothing changes");
    assert.equal(at(song(slides), 4), "A letra no ar tem 3 slides.");
    assert.equal(at(song([v("a")]), 2), "A letra no ar tem 1 slide.");
});

test("R goes to the start of the next refrão, round the song", () => {
    const slides = [v("1"), r("2"), r("3"), v("4"), r("5"), v("6")];
    assert.equal(at(song(slides, 0), "chorus"), 1);
    assert.equal(at(song(slides, 1), "chorus"), 4, "in a refrão of two slides: the next one, never its second slide");
    assert.equal(at(song(slides, 2), "chorus"), 4);
    assert.equal(at(song(slides, 4), "chorus"), 1, "after the last, the first");
    assert.equal(at(song(slides, 5), "chorus"), 1);
    // The song with one refrão: from its second slide, sung again.
    const one = [v("1"), r("2"), r("3"), v("4")];
    assert.equal(at(song(one, 2), "chorus"), 1);
    assert.equal(at(song(one, 3), "chorus"), 1);
    // In the introduction the first slide is still to come.
    assert.equal(at(song([r("1"), v("2"), r("3")], 0, { intro: true }), "chorus"), 0);
});

test("R knows a refrão by its part's name, and is told apart from the Pré-refrão", () => {
    const slides = [v("1"), r("2", "Pré-refrão"), r("3"), r("4", "Refrão final"), { text: "5", is_chorus: true }];
    assert.equal(at(song(slides, 0), "chorus"), 2, "the Pré-refrão is not it");
    assert.equal(at(song(slides, 2), "chorus"), 3, "another name is another refrão");
    assert.equal(at(song(slides.slice(0, 2)), "chorus"), "A música no ar não tem refrão marcado.");
    assert.equal(at(song([v("1"), { text: "2", is_chorus: true }]), "chorus"), 1, "an old song: is_chorus alone");
    assert.equal(at(song([v("1"), { text: "2", label: "Coro" }]), "chorus"), 1);
    // As the lyrics become slides.
    const made = slidesFromLyrics("[Estrofe 1]\num\n\n[Pré-refrão]\ndois\n\n[Refrão]\ntrês\n\nquatro\n\n[Ponte]\ncinco");
    assert.equal(at(song(made), "chorus"), 2);
});

test("only with lyrics on air: a passage, a PDF, a text or nothing keep the keys quiet", () => {
    for (const kind of ["bible", "text", "presentation"]) for (const key of [1, "chorus"]) assert.equal(slideJump({ ...song([v("a"), r("b")]), kind }, key), null, kind);
    assert.equal(slideJump(null, 1), null);
    assert.equal(slideJump(song([]), 1), null);
    assert.equal(slideJump(song([v("a")]), null), null);
});

// Both pages that take the live keys: the same guards as the arrows, and
// never in the Bíblia, where a digit or a letter starts a reference.
test("the console and a detached window pass 1–9 and R through one door", () => {
    const src = (page) => readFileSync(new URL(`../../pages/${page}.jsx`, import.meta.url), "utf8");
    for (const page of ["Console", "Janela"]) {
        assert.match(src(page), /const jump = .*slideKey\(e, letters\)/, page);
        assert.match(src(page), /if \(jump && !e\.repeat && liveKeyPasses\("slide", /, `${page}: nothing open over it, never held`);
    }
    assert.match(src("Console"), /const jump = env === "biblia" \? null : slideKey/);
});
