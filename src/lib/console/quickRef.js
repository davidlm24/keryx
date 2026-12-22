// The Bible quick jump (Holyrics-style): what the operator has typed so far,
// read as Livro → Capítulo → Versículo. Plain JS, no imports beyond the book
// table, so node --test can check it.
//
// "j"          -> step livro, candidates Josué, Juízes, Jó, Jeremias, …
// "jo"         -> João (exact short form wins), step capitulo; not `unique`:
//                 Josué, Jó, Joel and Jonas still start so
// "joã"        -> João, `unique` (the one book left): typing completes it
// "jo 3" / "jo3" -> chapter 3, still on capitulo
// "jo 3 " / "jo 3:" -> step versiculo
// "jo 3 16-18" -> verses 16 to 18
// "1co 13 4-7" -> 1 Coríntios 13:4-7
// "rm 8 28,38-39" -> Romanos 8:28,38-39 (`verses`, the list as text)
// "sl 1-2"     -> Salmos 1: chapters with a dash open the first one
// "jd 24"      -> Judas 1:24 (a book of one chapter)
import { bibleBooks, bookWithChapter, findBook, fold, formatReference, normalizeRef, parseReference, verseSpan } from "../bibleBooks.js";

const MAX_CANDIDATES = 14;

// A book name typed so far: an optional 1-3, then letters (accents and inner
// spaces allowed: "1 sam", "cantico dos"); the rest is numbers.
const SHAPE = /^\s*((?:[1-3]\s*)?\p{L}[\p{L}\s.]*?)\s*((?:\d|[\s:.,-])*)$/u;

export function readQuickRef(text) {
    const raw = String(text || "");
    const out = { text: raw, step: "livro", query: "", candidates: [], book: null, unique: false, chapter: null, verseStart: null, verseEnd: null, valid: false, error: "" };
    const m = SHAPE.exec(normalizeRef(raw));
    if (!m) {
        out.query = raw.trim();
        out.error = raw.trim() ? "Livro não reconhecido" : "";
        return out;
    }
    const [, bookText, rest] = m;
    out.query = bookText.trim();
    const key = fold(bookText);
    const prefixed = bibleBooks.filter((b) => fold(b.name).startsWith(key) || fold(b.short).startsWith(key));
    out.candidates = prefixed.slice(0, MAX_CANDIDATES).map((b) => ({ name: b.name, short: b.short }));
    // Only one book starts with these letters (the autocomplete's cue; `book`
    // alone is not, an exact short form resolves while others still match).
    out.unique = prefixed.length === 1;
    const book = (rest ? bookWithChapter : findBook)(bookText) || (out.unique ? prefixed[0] : null);
    if (!book) {
        if (!prefixed.length) out.error = "Livro não reconhecido";
        return out;
    }
    out.book = book;
    out.candidates = [{ name: book.name, short: book.short }];
    out.step = "capitulo";

    // Numbers: the chapter, then the verses.
    let [, first, sep, tail] = /^[\s:.,-]*(\d*)([\s:.,-]*)(.*)$/.exec(rest);
    if (!first) return out;
    let chapter = Number(first);
    // A book of one chapter: its verses ("jd 24", "jd 3-5"), never "jd 3:5".
    if (book.chapters === 1 && (tail ? sep.includes("-") : chapter > 1)) {
        tail = first + sep + tail;
        chapter = 1;
    }
    if (chapter < 1 || chapter > book.chapters) {
        out.error = `${book.name} tem ${book.chapters} capítulo${book.chapters > 1 ? "s" : ""}`;
        return out;
    }
    out.chapter = chapter;
    out.valid = true;
    // "1-2": chapters, unless the book has no such chapter ("jo 3-36").
    const to = sep.includes("-") && parseInt(tail);
    const chapters = to > chapter && to <= book.chapters;
    if (chapters && /^\d+$/.test(tail)) return out;
    if (!tail && !sep.replace(/-/g, "")) return out;
    out.step = "versiculo";
    if (!tail) return out;
    // Over two chapters ("16-4:2"), or numbers that go back.
    if (chapters || /-\s*\d+[\s:.]+\d/.test(tail)) {
        out.error = "Um capítulo de cada vez";
        out.valid = false;
        return out;
    }
    const max = book.verses[chapter - 1];
    const runs = [];
    for (const [, dash, n] of tail.matchAll(/(-?)[\s:.,]*(\d+)/g)) {
        if (dash && runs.length) runs[runs.length - 1][1] = Number(n);
        else runs.push([Number(n), Number(n)]);
    }
    if (!runs.every(([a]) => a >= 1 && a <= max)) {
        out.error = `${book.name} ${chapter} tem ${max} versículos`;
        out.valid = false;
        return out;
    }
    const span = verseSpan(runs, max);
    return { ...out, ...span, verseEnd: runs.length > 1 || /-\s*\d/.test(tail) ? span.verseEnd : null };
}

// The autocomplete (owner 2026-10-16, Rodada E0): once the letters typed
// leave only one book, the field becomes its whole name and a space, on to
// the chapter ("joã" -> "João "). Letters typed after that which go on
// spelling the book are absorbed (then "o" and a space keep "João "), so
// typing the name out in full still reads; anything else is typed as usual.
// Only typing completes (`inserted`), never Backspace or a paste. The
// opening letter counts as typed: "i" opens on "Isaías ".
//
// field: { text, typed }, `typed` being what the operator typed of the book
// while the field holds the name completed from it (else null).
export function typeQuickRef(field, value, inserted) {
    let text = normalizeRef(value);
    if (!inserted) return { text, typed: null };
    const book = field?.typed != null && text.startsWith(field.text) ? readQuickRef(field.text).book : null;
    if (book) {
        // One character at a time (an insert may hold several): the ones
        // that go on spelling the book go, the rest is typed after the name.
        const spells = (s) => { const k = fold(s); return fold(book.name).startsWith(k) || fold(book.short).startsWith(k); };
        const added = [...text.slice(field.text.length)];
        let typed = field.typed;
        while (added.length && spells(typed + added[0])) typed += added.shift();
        if (!added.length) return { text: field.text, typed };
        text = field.text + added.join("");
    }
    // The last character a letter: still in the book's name, no number yet.
    const r = readQuickRef(text);
    if (r.unique && /\p{L}$/u.test(text)) return { text: `${r.book.name} `, typed: r.query };
    return { text, typed: null };
}

// The reference the quick jump shows ("João 3:16-18").
export function quickRefLabel(r) {
    if (!r.book) return r.query;
    return r.chapter ? formatReference({ ...r, book: r.book.name }) : r.book.name;
}

// The quick jump's reading as a reference ({ book, chapter, verseStart,
// verseEnd, verses? }, verses null for a whole chapter), or null.
export function quickReference(text) {
    const r = readQuickRef(text);
    return r.valid && r.book && r.chapter ? { book: r.book.name, chapter: r.chapter, verseStart: r.verseStart, verseEnd: r.verseEnd ?? r.verseStart, ...(r.verses ? { verses: r.verses } : {}) } : null;
}

// Any reference typed by hand: "Jo 3:16" (parseReference) or the quick
// jump's "jo 3 16" — the palette and the controle remoto read it alike.
export const referenceFrom = (text) => parseReference(String(text || "").trim()) || quickReference(text);
