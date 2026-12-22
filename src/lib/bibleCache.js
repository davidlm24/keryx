// The chapters read from the internet, kept on this computer (localStorage)
// so they open again without it. The storage is the console's too (its
// panels, the theme in use, the editors' drafts), so only the MAX_CHAPTERS
// used last stay, and none of an edition that is installed. Nothing here ever
// fails: the cache is a convenience. `storage`: () => localStorage; tested in
// bibleCache.test.mjs.
const PREFIX = "bible_b_";
// The keys in the order they were used, the last one last. A key it does not
// name (kept before 2026-12, or by another window meanwhile) is the oldest.
const INDEX = `${PREFIX}index`;
// About 1 MB of the browser's 5.
export const MAX_CHAPTERS = 200;

export function createChapterCache(storage) {
    const keyOf = (version, book, chapter) => `${PREFIX}${version}_${book}_${chapter}`;
    const quietly = (fn, none = null) => { try { return fn(storage()); } catch { return none; } };
    const index = (s) => { try { const list = JSON.parse(s.getItem(INDEX)); return Array.isArray(list) ? list : []; } catch { return []; } };
    const kept = (s) => {
        const here = new Set(Array.from({ length: s.length }, (_, i) => s.key(i)).filter((k) => k?.startsWith(PREFIX) && k !== INDEX));
        const used = index(s).filter((k) => here.has(k));
        return [...new Set([...here].filter((k) => !used.includes(k)).concat(used))];
    };
    // Leaves the `max` used last -> their keys.
    const trim = (s, keys, max) => {
        for (const k of keys.slice(0, Math.max(0, keys.length - max))) s.removeItem(k);
        return keys.slice(-max);
    };
    return {
        // -> the chapter's verses, or null.
        read: (version, book, chapter) => quietly((s) => {
            const key = keyOf(version, book, chapter);
            const verses = JSON.parse(s.getItem(key));
            if (!Array.isArray(verses) || !verses.length) return null;
            quietly(() => s.setItem(INDEX, JSON.stringify([...index(s).filter((k) => k !== key), key])));
            return verses;
        }),
        save: (version, book, chapter, verses) => quietly((s) => {
            const key = keyOf(version, book, chapter);
            const value = JSON.stringify(verses);
            let keys = trim(s, kept(s).filter((k) => k !== key), MAX_CHAPTERS - 1);
            const put = () => { s.setItem(key, value); s.setItem(INDEX, JSON.stringify([...keys, key])); };
            // Full: half of them go, once.
            try { put(); } catch { keys = trim(s, keys, Math.floor(keys.length / 2) || 1); put(); }
        }),
        // When the console reads what is installed here: those editions'
        // chapters go, and what an older KERYX let pile up.
        tidy: (installed = []) => quietly((s) => {
            const gone = (k) => installed.some((v) => k.startsWith(`${PREFIX}${v}_`));
            const keys = kept(s);
            keys.filter(gone).forEach((k) => s.removeItem(k));
            s.setItem(INDEX, JSON.stringify(trim(s, keys.filter((k) => !gone(k)), MAX_CHAPTERS)));
        }),
    };
}
