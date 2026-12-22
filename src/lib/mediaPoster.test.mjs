import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { needsPoster, needsLength, needsStillCheck, renewDarkStill, stillKey, posterTime, posterTimes, posterSize, tileUrl, frameBrightness, DARK_FRAME } from "./mediaPoster.js";

const file = { type: "video", file_url: "http://127.0.0.1:7700/media/v.mp4" };

test("needsPoster: a video file on this computer with no still yet", () => {
    assert.equal(needsPoster(file), true);
    assert.equal(needsPoster({ ...file, thumbnail_url: "http://127.0.0.1:7700/media/p.jpg" }), false, "already has one");
    assert.equal(needsPoster({ ...file, missing: true }), false, "the file is not found");
    assert.equal(needsPoster({ ...file, file_url: "https://youtu.be/abc" }), false, "YouTube");
    assert.equal(needsPoster({ ...file, file_url: "https://www.youtube.com/watch?v=abc" }), false, "YouTube");
    assert.equal(needsPoster({ ...file, file_url: "" }), false, "no file");
    assert.equal(needsPoster({ ...file, type: "audio" }), false);
    assert.equal(needsPoster(null), false);
});

test("needsPoster: a photo gets a small copy too (owner 2026-10-23); a GIF and an SVG keep the file", () => {
    const photo = { type: "image", file_url: "http://127.0.0.1:7700/media/foto.jpg" };
    assert.equal(needsPoster(photo), true);
    assert.equal(needsPoster({ ...photo, thumbnail_url: "http://127.0.0.1:7700/media/p.webp" }), false);
    assert.equal(needsPoster({ ...photo, file_url: "http://127.0.0.1:7700/media/anima.gif" }), false, "a GIF moves");
    assert.equal(needsPoster({ ...photo, file_url: "http://127.0.0.1:7700/media/logo.SVG" }), false, "an SVG has any size");
    assert.equal(needsPoster({ ...photo, type: "gif" }), false);
    assert.equal(needsPoster({ ...photo, file_url: "https://images.unsplash.com/photo-1?w=1920" }), false, "another site's picture: left alone");
    assert.equal(needsPoster({ ...photo, file_url: "keryx-media://foto.jpg" }), false, "not resolved to this computer");
});

test("needsLength: only an audio on this computer whose length nobody knows is opened for it (DEZ-209)", () => {
    const audio = { type: "audio", file_url: "http://127.0.0.1:7700/media/a.mp3", duration: 0 };
    assert.equal(needsLength(audio), true, "just imported");
    assert.equal(needsLength({ ...audio, duration: undefined }), true);
    assert.equal(needsLength({ ...audio, duration: 212 }), false);
    assert.equal(needsLength({ ...audio, missing: true }), false);
    assert.equal(needsLength({ ...audio, type: "video" }), false, "a video's comes with its still");
    assert.equal(needsLength({ ...audio, file_url: "keryx-media://a.mp3" }), false);
    assert.equal(needsLength(null), false);
    // The Mídia's grid opens an audio by this rule and no other.
    const page = readFileSync(new URL("../components/console/MediaView.jsx", import.meta.url), "utf8");
    assert.match(page, /\{needsLength\(m\) && <audio /);
    assert.equal(page.match(/<audio /g).length, 1);
});

test("tileUrl: the small copy once it is here, else the file", () => {
    const photo = { file_url: "http://h/media/foto.jpg" };
    assert.equal(tileUrl(photo), "http://h/media/foto.jpg");
    assert.equal(tileUrl({ ...photo, thumbnail_url: "http://h/media/t.webp" }), "http://h/media/t.webp");
    assert.equal(tileUrl({ ...photo, thumbnail_url: "http://h/media/t.webp", posterSyncing: true }), "http://h/media/foto.jpg", "the copy still coming from another computer");
    assert.equal(tileUrl(null), "");
});

test("posterTime: a tenth in, between 1 s and 5 s; short clips from their middle", () => {
    assert.equal(posterTime(30), 3);
    assert.equal(posterTime(5), 1);
    assert.equal(posterTime(600), 5);
    assert.equal(posterTime(1), 0.5);
    assert.equal(posterTime(0), 0);
    assert.equal(posterTime(NaN), 0);
    assert.equal(posterTime(Infinity), 0, "a stream has no length: its start");
});

test("posterSize: the video's shape, at most 480 px", () => {
    assert.deepEqual(posterSize(1920, 1080), { width: 480, height: 270 });
    assert.deepEqual(posterSize(1080, 1920), { width: 270, height: 480 });
    assert.deepEqual(posterSize(320, 240), { width: 320, height: 240 }, "never enlarged");
    assert.deepEqual(posterSize(0, 0), { width: 480, height: 270 }, "unknown: 16:9");
});

test("posterTimes: the best guess first, then three more places in the clip", () => {
    assert.deepEqual(posterTimes(60), [5, 15, 30, 45]);
    assert.deepEqual(posterTimes(10), [1, 2.5, 5, 7.5]);
    assert.deepEqual(posterTimes(1), [0.5], "a very short clip: one place");
    assert.deepEqual(posterTimes(0), [0]);
    assert.deepEqual(posterTimes(Infinity), [0], "a stream has no length: its start");
    for (const t of posterTimes(3)) assert.ok(t < 3);
});

test("frameBrightness: black is dark, a picture is not", () => {
    const px = (r, g, b, n = 4) => new Uint8ClampedArray(Array.from({ length: n }, () => [r, g, b, 255]).flat());
    assert.equal(frameBrightness(px(0, 0, 0)), 0);
    assert.ok(frameBrightness(px(3, 3, 3)) < DARK_FRAME, "a fade, nearly black");
    assert.ok(frameBrightness(px(120, 90, 40)) > DARK_FRAME);
    assert.ok(Math.abs(frameBrightness(px(255, 255, 255)) - 255) < 0.001);
    assert.equal(frameBrightness(new Uint8ClampedArray(0)), 0);
    assert.equal(frameBrightness(null), 0);
});

test("needsStillCheck: a video with a still, once per file, not while either is coming", () => {
    const row = { ...file, id: "m", thumbnail_url: "http://127.0.0.1:7700/media/p.jpg" };
    const none = new Set();
    assert.equal(needsStillCheck(row, none), true);
    assert.equal(needsStillCheck({ ...row, thumbnail_url: "" }, none), false);
    assert.equal(needsStillCheck({ ...row, posterSyncing: true }, none), false, "the still is coming");
    assert.equal(needsStillCheck({ ...row, missing: true }, none), false);
    assert.equal(needsStillCheck({ ...row, type: "image" }, none), false);
    assert.equal(needsStillCheck({ ...row, file_url: "https://youtu.be/abc" }, none), false);
    const checked = new Set([stillKey(row)]);
    assert.equal(needsStillCheck({ ...row, thumbnail_url: "http://127.0.0.1:7700/media/outra.jpg" }, checked), false, "another still, the same file");
    assert.equal(needsStillCheck({ ...row, file_url: "http://127.0.0.1:5173/media/v.mp4" }, checked), false, "the same file on another port");
    assert.equal(needsStillCheck({ ...row, file_url: "http://127.0.0.1:7700/media/novo.mp4" }, checked), true, "Localizar… gives it another chance");
});

// Two computers in sync over one row, each with its own memory of what it
// checked: how many times the row is written.
async function rewrites(light, rounds = 10) {
    let row = { ...file, id: "m", thumbnail_url: "http://127.0.0.1:7700/media/0.jpg" };
    const brightness = new Map([[row.thumbnail_url, 2]]);
    const computers = [new Set(), new Set()];
    let writes = 0;
    for (let i = 0; i < rounds; i += 1) {
        for (const checked of computers) {
            if (!needsStillCheck(row, checked)) continue;
            await renewDarkStill(row, {
                isDark: async (url) => brightness.get(url) < DARK_FRAME,
                capture: async () => ({ light }),
                save: async (old, shot) => {
                    writes += 1;
                    row = { ...old, thumbnail_url: `http://127.0.0.1:7700/media/${writes}.jpg` };
                    brightness.set(row.thumbnail_url, shot.light);
                },
                done: () => checked.add(stillKey(row)),
            });
        }
    }
    return writes;
}

test("two computers never remake a dark video's still in turns", async () => {
    assert.equal(await rewrites(7.5), 0, "dark at every place: the row is not touched");
    assert.equal(await rewrites(60), 1, "a brighter frame: once, by one of them");
});

test("a still that cannot be read is not marked as checked", async () => {
    let marked = false;
    const made = await renewDarkStill({ ...file, id: "m", thumbnail_url: "x" }, { isDark: async () => null, capture: async () => ({ light: 90 }), save: async () => assert.fail("nothing to replace"), done: () => { marked = true; } });
    assert.equal(made, false);
    assert.equal(marked, false);
});
