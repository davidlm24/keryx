// A Bible slide's text carries its verse numbers inline ("16 Porque Deus…
// 17 Porque…"). Which numbers are verse marks: the one the text starts with,
// then each next one in sequence — so "Adão viveu ao todo 930 anos" keeps its
// 930 as text. The slide's label ("v. 20–22", a cut one "v. 16–17 (2/3)")
// says which verses it holds: with it a number the edition leaves out does
// not hide the ones after it, and a piece that starts mid-verse still marks
// the verse that begins inside it (its first verse only opens a text, never
// comes in the middle). Plain JS, no imports, so node --test can check it.

// -> [{ n, text }]: n is the verse number, or null for text before any mark.
export function verseSegments(text, label) {
    const s = String(text ?? "");
    const found = [...s.matchAll(/(^|\s)(\d{1,3})(?=(\s+)\S)/g)].map((m) => ({ at: m.index, end: m.index + m[0].length + m[3].length, n: Number(m[2]) }));
    const span = /^v\. (\d+)(?:\D(\d+))?/.exec(label);
    const marks = [];
    let n = Number(span ? span[1] : found[0]?.at === 0 ? found[0].n : NaN);
    const to = span ? Number(span[2] || n) : Infinity;
    for (const first = n; n <= to; n++) {
        const mark = found.find((x) => x.n === n && (n > first ? x.at > (marks.at(-1)?.at ?? -1) : !x.at));
        if (mark) marks.push(mark);
        else if (!span) break;
    }
    if (!marks.length) return [{ n: null, text: s }];
    const out = marks[0].at > 0 ? [{ n: null, text: s.slice(0, marks[0].at) }] : [];
    marks.forEach((mk, i) => out.push({ n: mk.n, text: s.slice(mk.end, i + 1 < marks.length ? marks[i + 1].at : s.length) }));
    return out;
}

export const verseNumbers = (text, label) => verseSegments(text, label).filter((x) => x.n !== null).map((x) => x.n);

// A Bible slide's text without its verse numbers ("16 Porque Deus… 17 Porque…"
// -> "Porque Deus… Porque…"); "930 anos" keeps its number.
export const withoutVerseMarks = (text, label) => verseSegments(text, label).map((s) => s.text.trim()).filter(Boolean).join(" ");
