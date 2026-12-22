const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { createStore } = require("./db/store.cjs");
const schema = require("./db/schema.json");
const { BOOK_NAMES, installFromJson } = require("./bible.cjs");
const { createBibleSearch, fold, KEEP } = require("./bibleSearch.cjs");

const edition = (extra) => JSON.stringify(BOOK_NAMES.map((name) => ({ chapters: [[`${name} fala do amor`, `o Coração e o amor ${extra}`]] })));
// Notes the turn of the event loop of each read of the store.
function watch(store) {
    const reads = [];
    let turns = 0;
    const tick = () => { turns += 1; setImmediate(tick).unref(); };
    setImmediate(tick).unref();
    const call = store.call;
    store.call = (...args) => { const r = call(...args); reads.push({ turn: turns, rows: Array.isArray(r) ? r.length : 1 }); return r; };
    return reads;
}

test("fold and the verses found say the same as the page's rule", async () => {
    const page = await import(pathToFileURL(path.join(__dirname, "..", "src", "lib", "bibleSearch.js")).href);
    const s = createStore({ file: ":memory:", schema, log: () => {} });
    const texts = ["Amarás o teu próximo", "o próximo amarás", "Coração de pedra", "amar ao próximo como a ti"];
    s.call("BibleVerse", "bulkCreate", [texts.map((text, i) => ({ version: "X", book: "Lucas", chapter: 1, verse: i + 1, text }))]);
    const search = createBibleSearch(s, { books: BOOK_NAMES });
    for (const q of ["proximo amaras", '"teu proximo"', "CORACAO", "amar proximo ti", "nada"]) {
        const terms = page.searchTerms(q);
        assert.deepEqual((await search({ version: "X", terms })).verses.map((v) => v.text), texts.filter((t) => page.verseMatches(t, terms)), q);
    }
    for (const s of ["Coração", "ÁGUA à beira", "São João", "İ", "", null, "pão — vinho"]) assert.equal(fold(s), page.fold(s), String(s));
});

test("a search never holds the main process: a book a turn the first time, no read at all after", async () => {
    const s = createStore({ file: ":memory:", schema, log: () => {} });
    await installFromJson(s, "NVI", edition("um"));
    const reads = watch(s);
    const search = createBibleSearch(s, { books: BOOK_NAMES });
    const r = await search({ version: "NVI", terms: ["coracao", "amor"], limit: 3 });
    assert.equal(r.total, 66);
    assert.deepEqual(r.verses.map((v) => [v.book, v.chapter, v.verse, v.text]), ["Gênesis", "Êxodo", "Levítico"].map((b) => [b, 1, 2, "o Coração e o amor um"]));
    assert.ok(reads.every((x) => x.rows <= 2), "never the whole edition in one read");
    assert.equal(new Set(reads.map((x) => x.turn)).size, reads.length, "two reads never share a turn");
    const before = reads.length;
    assert.equal((await search({ version: "NVI", terms: ["fala do amor"] })).total, 66);
    assert.equal(reads.length, before);
    // Within some books; a word of no verse; nothing asked.
    assert.deepEqual((await search({ version: "NVI", terms: ["amor"], books: ["João"] })).total, 2);
    assert.deepEqual(await search({ version: "NVI", terms: ["xyz"] }), { total: 0, verses: [] });
    assert.deepEqual(await search({ version: "NVI", terms: [] }), { total: 0, verses: [] });
    assert.deepEqual(await search({ version: "ARA", terms: ["amor"] }), { total: 0, verses: [] });
});

test("an edition installed again, or its verses written, is read again; few editions stay in memory", async () => {
    const s = createStore({ file: ":memory:", schema, log: () => {} });
    await installFromJson(s, "NVI", edition("velho"));
    const reads = watch(s);
    const search = createBibleSearch(s, { books: BOOK_NAMES });
    assert.equal((await search({ version: "NVI", terms: ["velho"] })).total, 66);
    await installFromJson(s, "NVI", edition("novo"));
    assert.equal((await search({ version: "NVI", terms: ["velho"] })).total, 0);
    assert.equal((await search({ version: "NVI", terms: ["novo"] })).total, 66);
    s.call("BibleVerse", "create", [{ version: "NVI", book: "João", chapter: 2, verse: 1, text: "novo aqui" }]);
    assert.equal((await search({ version: "NVI", terms: ["novo"] })).total, 67);
    // KEEP editions: the one used longest ago goes, the others are at hand.
    for (const v of ["ACF", "AA"]) { await installFromJson(s, v, edition(v)); await search({ version: v, terms: ["amor"] }); }
    assert.equal(KEEP, 2);
    let n = reads.length;
    await search({ version: "ACF", terms: ["amor"] });
    assert.equal(reads.length, n);
    await search({ version: "NVI", terms: ["amor"] });
    assert.ok(reads.length > n);
    n = reads.length;
    await search({ version: "ACF", terms: ["amor"] });
    assert.equal(reads.length, n, "the ACF was used after the AA");
});
