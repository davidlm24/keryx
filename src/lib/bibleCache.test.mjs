import test from "node:test";
import assert from "node:assert/strict";
import { createChapterCache, MAX_CHAPTERS } from "./bibleCache.js";

// localStorage, with a quota in characters as the browser's.
function fakeStorage(quota = Infinity) {
    const map = new Map();
    const size = () => [...map].reduce((n, [k, v]) => n + k.length + v.length, 0);
    return {
        get length() { return map.size; },
        key: (i) => [...map.keys()][i] ?? null,
        getItem: (k) => map.get(k) ?? null,
        setItem: (k, v) => {
            const before = map.get(k);
            map.set(k, String(v));
            if (size() > quota) { if (before === undefined) map.delete(k); else map.set(k, before); throw new Error("QuotaExceededError"); }
        },
        removeItem: (k) => { map.delete(k); },
        chapters: () => [...map.keys()].filter((k) => k.startsWith("bible_b_") && k !== "bible_b_index"),
    };
}
const verses = (n = 1) => [{ number: 1, text: "a".repeat(n) }];

test("chapters read online are kept up to a number, the ones used last (PERF-016)", () => {
    const s = fakeStorage();
    const cache = createChapterCache(() => s);
    for (let i = 1; i <= MAX_CHAPTERS; i++) cache.save("ARA", "Salmos", i, verses());
    assert.deepEqual(cache.read("ARA", "Salmos", 1), verses());
    cache.save("ARA", "João", 3, verses());
    assert.equal(s.chapters().length, MAX_CHAPTERS);
    assert.ok(cache.read("ARA", "Salmos", 1), "read a moment ago: it stays");
    assert.equal(cache.read("ARA", "Salmos", 2), null, "the oldest one went");
    assert.equal(cache.read("NAA", "Salmos", 3), null);
});

test("a computer full of the chapters kept before is trimmed, the rest of the storage left alone", () => {
    const s = fakeStorage();
    for (let i = 1; i <= MAX_CHAPTERS + 60; i++) s.setItem(`bible_b_ARA_Salmos_${i}`, JSON.stringify(verses()));
    s.setItem("keryx.themeInUse", "t1");
    createChapterCache(() => s).tidy([]);
    assert.equal(s.chapters().length, MAX_CHAPTERS);
    assert.equal(s.getItem("keryx.themeInUse"), "t1");
});

test("an edition installed here needs no online copy", () => {
    const s = fakeStorage();
    const cache = createChapterCache(() => s);
    cache.save("ARA", "João", 3, verses());
    cache.save("ARC", "João", 3, verses());
    cache.tidy(["ARA", "NVI"]);
    assert.deepEqual(s.chapters(), ["bible_b_ARC_João_3"]);
});

test("a full storage: half of the chapters go and the new one is kept", () => {
    const s = fakeStorage(4000);
    const cache = createChapterCache(() => s);
    for (let i = 1; i <= 12; i++) cache.save("ARA", "Salmos", i, verses(300));
    assert.ok(cache.read("ARA", "Salmos", 12));
    assert.ok(s.chapters().length < 12);
});

test("a storage that refuses everything never breaks the reading", () => {
    const cache = createChapterCache(() => { throw new Error("SecurityError"); });
    cache.save("ARA", "João", 3, verses());
    cache.tidy(["ARA"]);
    assert.equal(cache.read("ARA", "João", 3), null);
    const s = fakeStorage();
    s.setItem("bible_b_ARA_João_3", "{quebrado");
    s.setItem("bible_b_index", "[1");
    assert.equal(createChapterCache(() => s).read("ARA", "João", 3), null);
});
