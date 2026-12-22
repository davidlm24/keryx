// The search of the Biblioteca, the Mídia and the phone's Biblioteca (audit
// PERF-002): without case or accents, as the palette ("gloria" finds
// "Glória"). What a row is found by is worked out once, the first time a search
// reads the row, and kept while that row is in the list (a change makes a new
// row): taking the chords out of every lyric at every letter held the console
// 50 ms with 1,000 songs, and 400 with chords. Tested (rowSearch.test.mjs).
import { stripChords } from "../chords.js";

// Only the accents of Latin letters: \p{M} over every lyric is five times slower.
const plain = (value) => String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]+/g, "").toLowerCase();

// fieldsOf(row): what it is found by, each on its own -> (rows, query) => the
// rows that have the query, in order; no query, the same list.
export function rowSearch(fieldsOf) {
    const texts = new WeakMap();
    const textOf = (row) => {
        let text = texts.get(row);
        if (text === undefined) texts.set(row, text = plain(fieldsOf(row).map((f) => f ?? "").join("\n")));
        return text;
    };
    return (rows, query) => {
        const q = plain(query).trim();
        return q ? rows.filter((row) => textOf(row).includes(q)) : rows;
    };
}

export const findSongs = rowSearch((s) => [s.title, s.artist, stripChords(s.lyrics || "")]);
export const findMedia = rowSearch((m) => [m.title, m.description]);
// The files being copied (copyingRows in libraryRows.js), as the rows they will be.
export const findCopies = rowSearch((c) => [c.title || c.name]);
