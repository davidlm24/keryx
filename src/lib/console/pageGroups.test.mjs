import { test } from "node:test";
import assert from "node:assert/strict";
import { notesSummary, noticeTextSummary, noticeBackgroundSummary, songInfoSummary } from "./pageGroups.js";

test("small summaries", () => {
    assert.equal(notesSummary(""), "vazio");
    assert.equal(notesSummary("Intro"), "Intro");
    assert.ok(notesSummary("x".repeat(80)).endsWith("…"));
});
test("notice summaries", () => {
    const sizes = [["large", "Grande"]], effects = [["shadow", "Sombra"]];
    assert.equal(noticeTextSummary({}, sizes, effects), "Grande · Sombra");
    assert.equal(noticeBackgroundSummary({}), "sem fundo");
    assert.equal(noticeBackgroundSummary({ background_image: "x", background_audio: "y", files: [1, 2] }), "imagem · áudio · sequência de 2");
});

test("songInfoSummary: the one fold over the lyrics says the artist, the key, the notes and the size (I3 = A)", () => {
    assert.equal(songInfoSummary({ artist: "Hinário de exemplo", song_key: "C" }), "Hinário de exemplo · C · tamanho do tema");
    assert.equal(songInfoSummary({ artist: " Ministério ", song_key: "", musician_notes: "Intro suave" }, 1), "Ministério · com notas · tamanho +1");
    assert.equal(songInfoSummary({ song_key: "Am", musician_notes: "   " }, -2), "Am · tamanho −2");
    assert.equal(songInfoSummary({}), "sem artista nem tom · tamanho do tema");
    assert.equal(songInfoSummary(null), "sem artista nem tom · tamanho do tema");
});
