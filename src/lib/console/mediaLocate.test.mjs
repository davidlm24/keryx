import test from "node:test";
import assert from "node:assert/strict";
import { locatedPatch, locatedSay } from "./mediaLocate.js";
import { needsPages, presentationBlock } from "../presentation.js";

const NEW = "http://127.0.0.1:7700/media/novo.pdf";
const pages = [{ url: "http://127.0.0.1:7700/media/a-1.jpg", w: 1920, h: 1080 }];

test("Localizar… on a PDF: the pages of the old file go, and new ones are made before it can go on air (DEZ-375)", () => {
    const pdf = { id: "m1", type: "pdf", title: "Estudo", file_url: "http://127.0.0.1:7700/media/a.pdf", thumbnail_url: pages[0].url, pages, missing: true };
    const patch = locatedPatch(pdf, { file_url: NEW });
    assert.deepEqual(patch.pages, []);
    const row = { ...pdf, ...patch, missing: false };
    assert.equal(needsPages(row), true);
    assert.ok(presentationBlock(row), "refused until the pages are ready");
});

test("Localizar… on a video or an audio: the new file's codec and length, never the old one's", () => {
    const video = { id: "m2", type: "video", file_url: "http://x/a.mp4", duration: 180, video_codec: "hevc", video_bit_depth: 10, video_chroma: "4:2:0", thumbnail_url: "http://x/a.jpg" };
    assert.deepEqual(locatedPatch(video, { file_url: "http://x/b.mp4", codec: { codec: "h264", bitDepth: 8, chroma: "4:2:0" }, duration: 200 }), {
        file_url: "http://x/b.mp4", thumbnail_url: "", video_codec: "h264", video_bit_depth: 8, video_chroma: "4:2:0", duration: 200,
    });
    // Its length could not be read: the old one is the best there is (the same file, most times).
    assert.ok(!("duration" in locatedPatch(video, { file_url: "http://x/b.mp4", duration: 0 })));
    const image = locatedPatch({ id: "m3", type: "image", file_url: "http://x/a.png" }, { file_url: "http://x/b.png" });
    assert.ok(!("pages" in image) && !("duration" in image));
});

test("the toast of Localizar… says what else had the file (DEZ-378)", () => {
    assert.equal(locatedSay("Campanha", {}), "Campanha: arquivo encontrado.");
    assert.equal(locatedSay("Campanha", { Media: 1, BackgroundPref: 1 }), "Campanha: arquivo encontrado.", "the same picture's own rows");
    assert.equal(locatedSay("Campanha", { CommunicationVideo: 1 }), "Campanha: arquivo encontrado. Trocado também em 1 aviso.");
    assert.equal(locatedSay("Campanha", { ProjectionTheme: 2, CommunicationVideo: 1, Service: 1 }), "Campanha: arquivo encontrado. Trocado também em 1 aviso, 2 temas e 1 culto.");
    assert.equal(locatedSay("Campanha", { User: 1 }), "Campanha: arquivo encontrado. Trocado também nas Configurações.");
    assert.equal(locatedSay("Campanha", { User: 1, Song: 1, ServiceTemplate: 1 }), "Campanha: arquivo encontrado. Trocado também em 1 música, 1 modelo de culto e nas Configurações.");
    assert.equal(locatedSay("", {}), "Arquivo: arquivo encontrado.");
});
