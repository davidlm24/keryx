import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { youTubeApi, API_RETRY_MS } from "./youtube.js";

// A loader that fails `times` times, then brings the API; `waits` the pauses asked for.
const loader = (times) => {
    const seen = { loads: 0, waits: [] };
    return {
        seen,
        load: () => { seen.loads += 1; return seen.loads > times ? Promise.resolve("YT") : Promise.reject(new Error("sem internet")); },
        wait: (ms) => { seen.waits.push(ms); return Promise.resolve(); },
    };
};

test("a window that does not watch the start waits for YouTube's script, it never refuses the link (DEZ-102)", async () => {
    const { seen, load, wait } = loader(3);
    assert.equal(await youTubeApi(() => false, () => false, load, wait), "YT");
    assert.equal(seen.loads, 4);
    assert.deepEqual(seen.waits, [API_RETRY_MS, API_RETRY_MS, API_RETRY_MS]);
});

test("the one window that watches it says so at once: the link leaves the screens", async () => {
    const { seen, load, wait } = loader(1);
    await assert.rejects(youTubeApi(() => true, () => false, load, wait));
    assert.deepEqual(seen, { loads: 1, waits: [] });
});

test("a link sent paused and played while offline is tried once more before it is refused", async () => {
    const { seen, load, wait } = loader(9);
    let playing = false;
    await assert.rejects(youTubeApi(() => playing, () => false, load, async (ms) => { await wait(ms); playing = true; }));
    assert.equal(seen.loads, 2);
});

test("a player taken off meanwhile stops asking", async () => {
    const { seen, load, wait } = loader(9);
    let gone = false;
    await assert.rejects(youTubeApi(() => false, () => gone, load, async (ms) => { await wait(ms); gone = true; }));
    assert.equal(seen.loads, 1, "not loaded again once it is gone");
});

test("the video channel's player in the browser preview watches the start, as the sound engine does", () => {
    const src = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
    assert.match(src("components/projection/TabletVideoReceiver.jsx"), /watchStart=\{!muted\}/);
    assert.match(src("components/projection/LiveVideo.jsx"), /youTubeApi\(\(\) => callbacks\.current\.watchStart/);
});
