// The Bíblia's word search (audit ARCH-004): the page's searchBible
// (src/lib/bibleText.js) asks main, and main answers every slide too. A scan
// in SQL folded 31,000 verses again on every search and held it for most of a
// second. Here an edition is folded once, a book per turn of the event loop,
// and kept in memory: the first search waits for it, main never does, and the
// next ones only compare text (~10 ms).
//
// The last KEEP editions searched stay (~15 MB each). One whose verses changed
// (bibleWrite.cjs, or a write of the store) is read again.

const { stampOf } = require("./bibleWrite.cjs");

const KEEP = 2;
const MAX_TERMS = 20;
const MAX_HITS = 1000;

const turn = () => new Promise((resolve) => { setImmediate(resolve); });
// Must say the same as fold in src/lib/bibleSearch.js (a test checks).
const fold = (text) => String(text ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("pt-BR");

// books: the 66 names, in canonical order.
function createBibleSearch(store, { books }) {
    const kept = new Map(); // version -> { stamp, verses: Promise }
    let written = 0;
    store.onChange((change) => { if (change?.entity === "BibleVerse") written += 1; });
    const stamp = (version) => `${written}.${stampOf(store, version)}`;

    async function read(version) {
        const out = [];
        for (const book of books) {
            await turn();
            const rows = store.call("BibleVerse", "filter", [{ version, book }]);
            rows.sort((a, b) => a.chapter - b.chapter || a.verse - b.verse);
            for (const r of rows) out.push({ book, chapter: r.chapter, verse: r.verse, text: r.text, folded: fold(r.text) });
        }
        return out;
    }

    function versesOf(version) {
        const now = stamp(version);
        let entry = kept.get(version);
        kept.delete(version);
        if (entry?.stamp !== now) {
            entry = { stamp: now, verses: read(version) };
            entry.verses.catch(() => { if (kept.get(version) === entry) kept.delete(version); });
        }
        kept.set(version, entry); // the one used last is the last to go
        while (kept.size > KEEP) kept.delete(kept.keys().next().value);
        return entry.verses;
    }

    // terms: folded words and phrases, all of them in the verse; books: only
    // those (null = all). -> { total, verses } in canonical order, at most `limit`.
    return async function search({ version, terms, books: only = null, limit = 300 } = {}) {
        const words = (Array.isArray(terms) ? terms : []).map(fold).filter(Boolean).slice(0, MAX_TERMS);
        if (!version || !words.length) return { total: 0, verses: [] };
        const within = Array.isArray(only) ? new Set(only) : null;
        const most = Math.min(MAX_HITS, Math.max(1, Math.floor(Number(limit)) || 300));
        const verses = [];
        let total = 0;
        for (const v of await versesOf(String(version))) {
            if (within && !within.has(v.book)) continue;
            if (!words.every((w) => v.folded.includes(w))) continue;
            total += 1;
            if (verses.length < most) verses.push({ book: v.book, chapter: v.chapter, verse: v.verse, text: v.text });
        }
        return { total, verses };
    };
}

module.exports = { createBibleSearch, fold, KEEP };
