// A Bible slide's text carries its verse numbers inline ("16 Porque Deus…
// 17 Porque…"). The slide says where they are (`marks`, made with it in
// console/bibleVerses.js): [[16, 0], [17, 31]], each number and its place in
// the text; [2] alone is the verse the text goes on with (a verse cut in two
// slides). So "Vieram 6 mil homens" in verse 5 keeps its 6. A slide saved
// without them reads the numbers in sequence: the one the text starts with,
// then each next one ("930 anos" stays text). No imports: node --test runs it.
function inSequence(s) {
    const marks = [];
    for (const m of s.matchAll(/(^|\s)(\d{1,3})(?=\s+\S)/g)) {
        const n = Number(m[2]);
        if (marks.length ? n === marks[marks.length - 1][0] + 1 : m.index + m[1].length === 0) marks.push([n, m.index + m[1].length]);
    }
    return marks;
}

// -> [{ n, text }]: n is the verse number, or null for text before any mark.
export function verseSegments(text, marks) {
    const s = String(text ?? "");
    const out = [];
    let n = null, from = 0;
    for (const [next, at] of [...(marks || inSequence(s)).filter((m) => m.length > 1), [null, s.length + 1]]) {
        const t = s.slice(from, Math.max(from, at - 1)).trimStart();
        if (n !== null || t) out.push({ n, text: t });
        n = next;
        from = at + String(next).length;
    }
    return out.length ? out : [{ n: null, text: s }];
}

export const verseNumbers = (text, marks) => (marks || inSequence(String(text ?? ""))).map((m) => m[0]);

// A Bible slide's text without its verse numbers ("16 Porque Deus… 17 Porque…"
// -> "Porque Deus… Porque…"); "930 anos" keeps its number.
export const withoutVerseMarks = (text, marks) => verseSegments(text, marks).map((s) => s.text.trim()).filter(Boolean).join(" ");
