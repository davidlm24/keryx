// A passage asked for by its reference, read and built the same way at every
// door: the palette, the controle remoto, Planejar o culto and the Escola
// (the Bíblia itself has its chapter on screen). Pure: `read` is readChapter
// (src/lib/bibleText.js), handed in; tested in biblePassage.test.mjs.
import { renamedVersion } from "../bibleBooks.js";
import { lookDefaults } from "./lookDefaults.js";
import { passageOf, referenceNums } from "./bibleVerses.js";

// Another edition came instead of the one wanted: the sentence that says so,
// "" when it is the one wanted.
export function editionNote({ wanted, version, fellBack }) {
    if (fellBack) return `${fellBack} sem internet · usando a ${version}.`;
    return version === renamedVersion(wanted) ? "" : `${wanted} não está instalada · usando a ${version}.`;
}

// The chapter a reference is in, in the edition wanted (or the one readChapter
// falls back to: `note` says it). pair: the Bíblia's 2ª versão of the chapter
// (`second`), null when it cannot be read: one edition, never the first twice.
// -> { version, verses, pair, note }
export async function readReference(ref, { wanted, second = "" }, read) {
    const { verses, version, fellBack } = await read(wanted, ref.book, ref.chapter);
    const two = second && second !== version ? await read(second, ref.book, ref.chapter).catch(() => null) : null;
    return { version, verses, pair: two?.version === second ? { version: second, verses: two.verses } : null, note: editionNote({ wanted, version, fellBack }) };
}

// The BiblePassage of a reference (none of its verses: the whole chapter),
// grouped as the Bíblia sends it: Versículos por slide, the 2ª versão, the
// Bíblia theme's measure (fitFor, useStamp). Null when the edition has none
// of its verses.
export function referencePassage({ ref, version, verses, pair = null, prefs, fitFor = null }) {
    const asked = referenceNums(ref);
    const passage = passageOf({
        verses, nums: asked.length ? asked : verses.map((v) => v.number), how: prefs.bible_verses_per_slide, version, book: ref.book, chapter: ref.chapter, pair,
        fit: fitFor?.("bible", pair ? lookDefaults(prefs).bible.pair || "side" : null) || null,
    });
    return passage && !asked.length ? { ...passage, reference: `${ref.book} ${ref.chapter} · ${version}`, verses: "" } : passage;
}
