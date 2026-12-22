import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import { fillGrain, grainSheet } from "./generatorGrain.js";

const grain = (w, h) => { const data = new Uint8ClampedArray(w * h * 4); fillGrain(data, w, h); return data; };

test("the grain is the one it always was, and a smaller one is a corner of a larger one", () => {
    const big = grain(64, 40), small = grain(24, 16);
    for (let y = 0; y < 16; y++) {
        assert.deepEqual(small.subarray(y * 24 * 4, (y + 1) * 24 * 4), big.subarray(y * 64 * 4, y * 64 * 4 + 24 * 4), `row ${y}`);
    }
    assert.equal(createHash("sha256").update(big).digest("hex").slice(0, 16), "191c45eafd4ad0a1");
});

test("a window paints its grain once: again only for a larger screen (DEZ-210)", () => {
    let painted = 0;
    const sheet = grainSheet(() => ({
        width: 0, height: 0,
        getContext: () => ({ createImageData: (w, h) => { painted += 1; return { data: new Uint8ClampedArray(w * h * 4) }; }, putImageData() {} }),
    }));
    const first = sheet(192, 108);
    assert.equal(painted, 1);
    assert.equal(sheet(192, 108), first, "the copy fading out");
    assert.equal(sheet(80, 45), first, "a preview");
    assert.equal(painted, 1);
    const larger = sheet(120, 200);
    assert.deepEqual([larger.width, larger.height], [192, 200], "never smaller than what it had: the two sizes share it");
    assert.equal(sheet(192, 108), larger);
    assert.equal(painted, 2);
    assert.equal(grainSheet(() => ({ getContext: () => null }))(10, 10), null, "no 2D context");
    // The component copies it, and computes nothing of its own.
    const jsx = fs.readFileSync(new URL("../components/screen/GeneratorGrain.jsx", import.meta.url), "utf8");
    assert.match(jsx, /drawImage\(texture, 0, 0\)/);
    assert.doesNotMatch(jsx, /createImageData|Math\.imul/);
});
