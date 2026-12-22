import test from "node:test";
import assert from "node:assert/strict";
import { isFileRefusal } from "./caption.js";
import { readFileSync } from "node:fs";
import { comesRound, fileRefusedWords, refusalKey, refusalNews, SAY_AGAIN_MS } from "./fileRefused.js";
import { applyOp, emptyState } from "../../../shared/live-state.mjs";
import { sendOps } from "./sendChain.js";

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

// Sent as the console sends it (sendOps): the lyrics are still on the screens
// when the song's clip or playback does not open.
test("fileRefusedWords: a song whose video or playback did not open is still on air", () => {
    const missing = { missing: true };
    const send = (stage) => sendOps({ title: "Hino", ...stage }, { op: "content.show", args: { title: "Hino", kind: "lyrics", slides: [{ text: "a" }] }, live: null })
        .concat({ op: "content.show", args: { title: "Hino", kind: "lyrics", slides: [{ text: "a" }] } })
        .filter((o) => !o.op.startsWith("session")).reduce((s, o) => applyOp(s, o.op, o.args, 10), emptyState(1));
    const url = "keryx-media://h.mp4";
    const sound = applyOp(send({ playback: url, playbackKind: "video" }), "audio.clear", { refused: 4, url }, 20);
    assert.equal(fileRefusedWords(sound.refused, { ...missing, live: sound }), "O som de “Hino” parou: o arquivo não está mais na pasta de mídia.");
    const clip = applyOp(send({ video: url }), "video.clear", { refused: 4, url }, 20);
    assert.equal(fileRefusedWords(clip.refused, { ...missing, live: clip }), "O vídeo de “Hino” saiu do ar: o arquivo não está mais na pasta de mídia.");
    // A file of the Mídia of the same name is itself what left.
    assert.match(fileRefusedWords({ ...clip.refused, id: "m1" }, { ...missing, live: clip }), /^“Hino” saiu do ar:/);
});

test("comesRound: a list going round says a file that does not play once in a while, not at every turn", () => {
    const list = { media: { playlist: [{}, {}] } };
    const r = { ...refused, at: 1000 };
    assert.equal(comesRound(undefined, r, list), false, "the first time");
    assert.equal(comesRound(400, r, list), true);
    assert.equal(comesRound(1000 - SAY_AGAIN_MS, r, list), false, "said long ago");
    assert.equal(comesRound(400, r, { media: null }), false, "sent by itself, it is said every time");
    assert.equal(comesRound(400, { ...r, layer: "audio" }, { audio: { playlist: [{}, {}] } }), false, "audios do not go round: the list was sent again");
});

test("a refusal is said once, whatever the computer's clock did; one from before the console opened, never (DEZ-316)", () => {
    // As an effect with the hooks' key runs it: once per key.
    const opened = (docs) => {
        const news = refusalNews();
        let key;
        return docs.filter((d) => { const k = refusalKey(d); if (k === key) return false; key = k; return news(d); }).map((d) => d.refused.at);
    };
    const at = (n) => ({ refused: n ? { ...refused, at: n } : null });
    assert.deepEqual(opened([null, at(0), at(5000), at(5000), at(9000)]), [5000, 9000]);
    assert.deepEqual(opened([null, at(5000), at(5000), at(9000)]), [9000], "a reload says nothing again");
    assert.deepEqual(opened([at(0), at(600_000), at(3000), at(4000)]), [600_000, 3000, 4000], "the clock went back in between");
    assert.deepEqual(opened([at(0), at(5000), at(0), at(5000)]), [5000], "the training's copy is of before it");
    for (const hook of ["useFileRefused", "useYouTubeRefused"]) {
        const src = readFileSync(new URL(`../../components/console/${hook}.js`, import.meta.url), "utf8");
        assert.match(src, /refusalNews\(\)/);
        assert.match(src, /\[refusalKey\(/);
    }
});
