import test from "node:test";
import assert from "node:assert/strict";
import { isFileRefusal } from "./caption.js";
import { fileRefusedWords } from "./fileRefused.js";

const refused = { layer: "media", kind: "video", id: "m1", url: "http://127.0.0.1:7700/media/t.avi", title: "Testemunho", code: 4, at: 9 };

test("isFileRefusal: a file, never a YouTube link (whose words are its own)", () => {
    assert.equal(isFileRefusal(refused), true);
    assert.equal(isFileRefusal({ ...refused, kind: "audio" }), true);
    assert.equal(isFileRefusal({ ...refused, kind: "youtube" }), false);
    assert.equal(isFileRefusal({ ...refused, kind: undefined }), false, "a mark saved before files had one");
    assert.equal(isFileRefusal(null), false);
});

test("fileRefusedWords: what left the air and why (FUNC-003)", () => {
    const say = (r, o) => fileRefusedWords(r, o);
    assert.equal(say(refused, { missing: true }), "“Testemunho” saiu do ar: o arquivo não está mais na pasta de mídia.");
    assert.equal(say(refused, { found: { codec: "avi" } }), "“Testemunho” saiu do ar: o KERYX não conseguiu tocar este vídeo em AVI. Converta para MP4 H.264 no HandBrake, predefinição \"Fast 1080p30\".");
    assert.match(say(refused, { found: { codec: "hvc1" } }), /este vídeo em HEVC \(H\.265\)\. Converta/);
    const broken = "“Testemunho” saiu do ar: o arquivo não abriu. Ele pode estar com defeito ou num formato que o KERYX não toca.";
    assert.equal(say(refused, { found: { codec: "avc1", bitDepth: 8, chroma: "420" } }), broken);
    assert.equal(say(refused), broken);
    // A sound is not converted in HandBrake.
    assert.equal(say({ ...refused, kind: "audio" }, { found: { codec: "wmv" } }), broken);
    assert.match(say({ ...refused, title: "" }), /^O arquivo saiu do ar: ele não abriu\. Pode estar/);
});
