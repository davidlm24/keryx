import test from "node:test";
import assert from "node:assert/strict";
import { applyOp, emptyState } from "../../shared/live-state.mjs";
import { streamCaption, captionSize, bandStyles } from "./streamCaption.js";

const T = 1_000_000;
const show = (args) => applyOp(emptyState(T), "content.show", args, T);

test("nothing on air: nothing on the stream", () => {
    assert.equal(streamCaption(null), null);
    assert.equal(streamCaption(emptyState(T)), null);
});

test("lyrics: the slide's lines, no reference", () => {
    const s = show({ kind: "lyrics", title: "Canto", slides: [{ text: "Linha um\nLinha dois" }, { text: "Refrão" }] });
    const c = streamCaption(s);
    assert.deepEqual([c.kind, c.text, c.ref], ["lyrics", "Linha um\nLinha dois", ""]);
    const next = streamCaption(applyOp(s, "content.next", {}, T + 1));
    assert.equal(next.text, "Refrão");
    assert.notEqual(next.key, c.key);
});

test("a Bible slide: the text without its verse numbers, and the reference", () => {
    const passage = show({ kind: "bible", title: "João 3:16-17 · NVI", slides: [{ text: "16 Porque Deus amou 17 Porque Deus enviou" }] });
    assert.deepEqual(
        (({ text, ref }) => ({ text, ref }))(streamCaption(passage)),
        { text: "Porque Deus amou Porque Deus enviou", ref: "João 3:16-17 · NVI" },
    );
    const digits = show({ kind: "bible", title: "2 Samuel 10:6 · X", slides: [{ text: "5 Vieram 6 mil homens. 6 E foram.", marks: [[5, 0], [6, 23]] }] });
    assert.equal(streamCaption(digits).text, "Vieram 6 mil homens. E foram.", "a number of the text stays");
    // A chapter goes out one verse per slide, each with its own reference.
    const chapter = show({ kind: "bible", title: "João 3 · NVI", slides: [{ text: "16 Porque Deus amou", ref: "João 3:16 · NVI" }] });
    assert.equal(streamCaption(chapter).ref, "João 3:16 · NVI");
    // The slide's label says its verses: no number is left behind by a gap in
    // the edition or by a piece that starts mid-verse (DEZ-186).
    const gap = show({ kind: "bible", title: "Mateus 17", slides: [{ text: "20 Por causa da fé 22 Reunidos", label: "v. 20–22" }, { text: "na Galileia 23 e o matarão", label: "v. 22–23 (2/2)" }] });
    assert.equal(streamCaption(gap).text, "Por causa da fé Reunidos");
    assert.equal(streamCaption(applyOp(gap, "content.next", {}, T + 1)).text, "na Galileia e o matarão");
    // A number that is not a verse mark stays text.
    const years = show({ kind: "bible", title: "Gênesis 5:5 · NVI", slides: [{ text: "5 Adão viveu ao todo 930 anos" }] });
    assert.equal(streamCaption(years).text, "Adão viveu ao todo 930 anos");
});

test("an Escola's hidden words are hidden on the stream too, step by step (DEZ-330)", () => {
    const at = (s) => streamCaption(s)?.text ?? null;
    const reveal = (s) => applyOp(s, "content.reveal", {}, T + 1);
    const frase = show({ kind: "text", title: "Aula", slides: [{ text: "Porque Deus amou o mundo.", activity: { kind: "blanks", blanks: [1, 4], explain: "João 3:16" } }] });
    assert.equal(at(frase), "Porque ____ amou o ____.");
    assert.equal(at(reveal(frase)), "Porque Deus amou o ____.");
    assert.equal(at(reveal(reveal(frase))), "Porque Deus amou o mundo.");
    assert.equal(streamCaption(reveal(frase)).key, streamCaption(frase).key, "the words change in place, the band does not fade");
    const verso = show({ kind: "text", title: "Aula", slides: [{ text: "O Senhor é", activity: { kind: "memorize", order: [2, 0, 1], rounds: 3 } }] });
    assert.equal(at(verso), "O Senhor é");
    assert.equal(at(reveal(verso)), "O Senhor ____");
    assert.equal(at(reveal(reveal(reveal(verso)))), null, "not a word left: no band");
    // A quiz's caption is its question, as before.
    const quiz = show({ kind: "text", title: "Aula", slides: [{ text: "Quem negou Jesus?", activity: { kind: "choice", options: ["João", "Pedro"], correct: 1 } }] });
    assert.equal(at(quiz), "Quem negou Jesus?");
});

test("Tela preta, Logo and Limpar clear the stream; the text comes back after", () => {
    const s = show({ kind: "text", title: "Boas-vindas", slides: [{ text: "Sejam bem-vindos" }] });
    assert.equal(streamCaption(applyOp(s, "screen.set", { mode: "black" }, T + 1)), null);
    assert.equal(streamCaption(applyOp(s, "screen.set", { mode: "logo" }, T + 1)), null);
    assert.equal(streamCaption(applyOp(s, "content.clear", {}, T + 1)), null);
    assert.equal(streamCaption(applyOp(s, "layers.hide", { layer: "content" }, T + 1)), null, "hidden in Camadas");
    const back = applyOp(applyOp(s, "screen.set", { mode: "black" }, T + 1), "screen.set", { mode: "show" }, T + 2);
    assert.equal(streamCaption(back).text, "Sejam bem-vindos");
});

test("media, avisos and tools over the text keep the stream clear", () => {
    const s = show({ kind: "lyrics", title: "Canto", slides: [{ text: "Linha" }] });
    const media = applyOp(s, "media.show", { kind: "image", url: "keryx-media://a.png", title: "Foto" }, T + 1);
    assert.equal(streamCaption(media), null);
    const tool = applyOp(s, "tool.show", { mode: "clock" }, T + 1);
    assert.equal(streamCaption(tool), null);
});

test("an empty slide shows nothing", () => {
    assert.equal(streamCaption(show({ kind: "lyrics", title: "Canto", slides: [{ text: "   " }] })), null);
});

test("long text steps down in size", () => {
    assert.equal(captionSize("curto"), "l");
    assert.equal(captionSize("x".repeat(150)), "m");
    assert.equal(captionSize("x".repeat(260)), "s");
});

test("the stream's reference follows the church's choice (ref_line)", () => {
    const show = (ref_line) => streamCaption(applyOp(emptyState(1), "content.show", { kind: "bible", title: "João 3:16 · NVI", slides: [{ text: "16 Porque Deus amou o mundo" }], style: ref_line ? { ref_line } : {} }, 1));
    assert.equal(show(null).ref, "João 3:16 · NVI");
    assert.equal(show("plain").ref, "João 3:16");
    assert.equal(show("none").ref, "");
});

// DEZ-453: OBS 28 to 30 carry Chromium 103, which has no container units.
test("the page's band is in the window's units, the preview's in its box's, the same numbers", () => {
    for (const position of ["bottom", "middle", "top"]) {
        for (const size of ["auto", "l", "m", "s"]) {
            const page = JSON.stringify(bandStyles({ size, position, band: "#102030", band_opacity: 0.5 }, "curto", 1.2));
            const preview = JSON.stringify(bandStyles({ size, position, band: "#102030", band_opacity: 0.5 }, "curto", 1.2, "cq"));
            assert.doesNotMatch(page, /cq[a-z]/);
            assert.doesNotMatch(preview, /\dv[wh]/);
            assert.equal(preview.replaceAll("cq", "v"), page);
        }
    }
    const { band, text, ref } = bandStyles({ size: "auto", position: "bottom", band: "#102030", band_opacity: 0.5 }, "x".repeat(150), 1);
    assert.equal(band.left, "6vw");
    assert.equal(band.bottom, "6vh");
    assert.equal(band.background, "rgba(16, 32, 48, 0.5)");
    assert.equal(text.fontSize, "calc(2.7vw * 1)", "Automático follows the text's length");
    assert.equal(ref.fontSize, "calc(1.5vw * 1)");
});
