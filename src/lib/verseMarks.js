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
    const found = [...s.matchAll(/(^|\s)(\d{1,3})(?=(\s+)\S)/g)];
    const [, from, to] = /^v\. (\d+)(?:\D(\d{1,3}))?/.exec(label) || [];
    const out = [{ n: null, text: s }];
    const first = Number(from || found[0]?.[2]);
    let at = 0; // where the text of the last one begins
    for (let n = first; n <= (from ? to || from : 999); n++) {
        const m = found.find((x) => Number(x[2]) === n && (n > first ? x.index >= at : !x.index));
        if (m) {
            out[out.length - 1].text = s.slice(at, m.index); // (never .at(): a TV's old browser has none)
            at = m.index + m[0].length + m[3].length;
            out.push({ n, text: s.slice(at) });
        } else if (!from) break;
    }
    return out[1] && !out[0].text ? out.slice(1) : out;
}

export const verseNumbers = (text, label) => verseSegments(text, label).filter((x) => x.n !== null).map((x) => x.n);

// A Bible slide's text without its verse numbers ("16 Porque Deus… 17 Porque…"
// -> "Porque Deus… Porque…"); "930 anos" keeps its number.
export const withoutVerseMarks = (text, label) => verseSegments(text, label).map((s) => s.text.trim()).filter(Boolean).join(" ");
