// A Bible slide's text carries its verse numbers inline ("16 Porque Deus…
// 17 Porque…"). The slide says where they are (`marks`, made with it in
// console/bibleVerses.js): [[16, 0], [17, 31]], each number and its place in
// the text; [2] alone is the verse the text goes on with (a verse cut in two
// slides). So "Vieram 6 mil homens" in verse 5 keeps its 6. A slide saved
// without them is read by its label ("v. 20–22", a cut one "v. 16–17 (2/3)"),
// which says which verses it holds: a number the edition leaves out does not
// hide the ones after it, and its first verse only opens a text, never comes
// in the middle. With neither, the numbers in sequence: the one the text
// starts with, then each next one ("930 anos" stays text). No imports: node
// --test runs it; and the TVs' old browsers do (no Array.prototype.at here).
function read(s, label) {
    const found = [...s.matchAll(/(^|\s)(\d{1,3})(?=(\s+)\S)/g)];
    const [, from, to] = /^v\. (\d+)(?:[\d,–]*\D(\d{1,3}))?/.exec(label) || [];
    const first = Number(from || found[0]?.[2]);
    const marks = [];
    let at = 0; // where the text of the last one begins
    for (let n = first; n <= (from ? to || from : 999); n++) {
        const m = found.find((x) => Number(x[2]) === n && (n > first ? x.index >= at : !x.index));
        if (m) {
            marks.push([n, m.index + m[1].length]);
            at = m.index + m[0].length + m[3].length;
        } else if (!from) break;
    }
    return marks;
}
// by: the slide's marks, else its label (`slide.marks || slide.label`).
const marksOf = (s, by) => (Array.isArray(by) ? by : read(s, by));

// -> [{ n, text }]: n is the verse number, or null for text before any mark.
export function verseSegments(text, by) {
    const s = String(text ?? "");
    const out = [];
    let n = null, from = 0;
    for (const [next, at] of [...marksOf(s, by).filter((m) => m.length > 1), [null, s.length + 1]]) {
        const t = s.slice(from, Math.max(from, at - 1)).trimStart();
        if (n !== null || t) out.push({ n, text: t });
        n = next;
        from = at + String(next).length;
    }
    return out.length ? out : [{ n: null, text: s }];
}

// The verses the slide shows, the one it goes on with ([2] alone) included.
export const verseNumbers = (text, by) => marksOf(String(text ?? ""), by).map((m) => m[0]);

// A Bible slide's text without its verse numbers ("16 Porque Deus… 17 Porque…"
// -> "Porque Deus… Porque…"); "930 anos" keeps its number.
export const withoutVerseMarks = (text, by) => verseSegments(text, by).map((s) => s.text.trim()).filter(Boolean).join(" ");
