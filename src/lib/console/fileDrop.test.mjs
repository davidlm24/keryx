import test from "node:test";
import assert from "node:assert/strict";
import { hasFiles, dropPlan, othersSay, veilWords, DROP_TITLE, pushDropTarget, topDropTarget } from "./fileDrop.js";

const typeOf = (f) => (/\.(mp4)$/.test(f.name) ? "video" : /\.(mp3)$/.test(f.name) ? "audio" : /\.pptx$/.test(f.name) ? "powerpoint" : /\.ttf$/.test(f.name) ? "font" : "other");

test("only a drag from the system carries files; the console's own drags do not", () => {
    assert.equal(hasFiles({ types: ["Files"] }), true);
    assert.equal(hasFiles({ types: ["text/plain", "Files"] }), true);
    assert.equal(hasFiles({ types: ["application/x-keryx-element"] }), false);
    assert.equal(hasFiles(null), false);
});

test("what is not media stays out by name; a PowerPoint and a font go on to be refused with their own words", () => {
    const files = [{ name: "louvor.mp4" }, { name: "notas.txt" }, { name: "culto.pptx" }, { name: "Inter.ttf" }, { name: "playback.mp3" }, { name: "Pasta" }];
    const { media, others } = dropPlan(files, typeOf);
    assert.deepEqual(media.map((f) => f.name), ["louvor.mp4", "culto.pptx", "Inter.ttf", "playback.mp3"]);
    assert.deepEqual(others, ["notas.txt", "Pasta"]);
    assert.deepEqual(dropPlan(null, typeOf), { media: [], others: [] });
});

test("the toast names one file that is not media, counts several", () => {
    assert.equal(othersSay([]), "");
    assert.equal(othersSay(["notas.txt"]), "\"notas.txt\" não é mídia: o KERYX aceita vídeo, áudio, imagem e PDF.");
    assert.equal(othersSay(["a.txt", "b.exe"]), "2 arquivos não são mídia: o KERYX aceita vídeo, áudio, imagem e PDF.");
});

test("the veil says where the files go and how many", () => {
    assert.deepEqual(veilWords(3), { title: DROP_TITLE, sub: "3 arquivos · vídeos, áudios, imagens e PDF" });
    assert.equal(veilWords(1).sub, "1 arquivo · vídeos, áudios, imagens e PDF");
    assert.equal(veilWords(0).sub, "vídeos, áudios, imagens e PDF", "a count the browser does not give is left out");
    assert.deepEqual(veilWords(2, { label: "Solte para adicionar aos fundos", kinds: "imagens e vídeos" }), { title: "Solte para adicionar aos fundos", sub: "2 arquivos · imagens e vídeos" });
});

test("the place opened last takes the drop, and gives it back when it closes", () => {
    assert.equal(topDropTarget(), null);
    const media = { label: "Mídia · Louvor" };
    const fundos = { label: "fundos" };
    const offMedia = pushDropTarget(media);
    const offFundos = pushDropTarget(fundos);
    assert.equal(topDropTarget(), fundos);
    offFundos();
    assert.equal(topDropTarget(), media);
    offFundos();
    assert.equal(topDropTarget(), media, "closing twice takes nothing else out");
    offMedia();
    assert.equal(topDropTarget(), null);
});
