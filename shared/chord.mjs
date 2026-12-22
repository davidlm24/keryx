// What is a chord, the one rule: src/lib/chords.js (the lyrics, the cifra,
// the Palco) and syncDuplicates.mjs (what one copy of a song has and the other
// lacks), which the main process also loads and which cannot reach src.
//
// Strict: G, Am7, G/B, C#m, Bb, C7(9), Gsus4, E7M, Cº, and the Brazilian
// spellings C7+, G5+, D7/9, F#m7/9, Cm7-5, D7/9/F#, G7(9)(13). NOT section
// markers or words: Verso, Final (F + "inal" fails the anchor), Bridge, x2,
// Deus. The old transpose regex matched [Final] as a chord and corrupted it to
// [Ginal]; this one cannot. Always anchored by who uses it.
export const CHORD_BODY = "[A-G][#b]?(?:maj|min|dim|aug|m|M|º|°|\\+)?(?:\\/?(?:(?:sus|add|[#b+-])?\\d+|sus|add)(?!\\d)(?:M|[+-](?!\\d))?|\\([^()\\s]{1,9}\\))*(?:\\/[A-G][#b]?)?";
