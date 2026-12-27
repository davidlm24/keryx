// Marcar os tempos › Repete (owner 2026-12-26, request 5): how many times a
// slide of the page's draft (slideDraft.js) is sung, which lives in its rows of
// the lyrics as "//5x" (read by countOf, slideSource.js), and how it is written
// there. Its `again` always has one place per time after the 1st.
// Pure, tested (slideRepeat.test.mjs). Console only.
import { countOf, countInRow, countAsNote, withoutCount, sungGroups } from "./slideSource.js";
import { reflowLyrics } from "../songImport.js";
import { namedRow, readBlocks, sungText } from "../songParts.js";
import { isNoteLine } from "../chords.js";

const isMark = (v) => Number.isFinite(v);

// The slide's own rows, and what stands apart under it, which no slide shows:
// from the first part that is not notes and chords alone ("[Intro] G  D" at the end
// of the song, "[Bis]"). Under the slide with no empty row, "[Bis]" would be sung.
function ownRows(body) {
    const parts = String(body ?? "").split("\n\n");
    const at = parts.findIndex((p, i) => i > 0 && p.split("\n").some((row) => sungText(row).trim()));
    return at < 0 ? [parts.join("\n\n"), ""] : [parts.slice(0, at).join("\n\n"), `\n\n${parts.slice(at).join("\n\n")}`];
}

// Its own rows one under the other: an empty one over "//5x" gives it to the
// stanza after, in the lyrics and on the Palco. A count under "[Bis]" is the
// stanza's too, as the Palco reads it: up with the notes there, in their order.
function together(body) {
    const [own, apart] = ownRows(body);
    const rows = apart.split("\n");
    const up = countOf(apart) && !rows.some(namedRow) ? rows.filter(isNoteLine) : [];
    const rest = up.length ? apart.split("\n\n").map((p) => p.split("\n").filter((row) => !isNoteLine(row)).join("\n")).filter(Boolean).map((p) => `\n\n${p}`).join("") : apart;
    return [...own.split("\n"), ...up].filter((row) => row.trim()).join("\n") + rest;
}

// What is typed in the field, the same way: a count alone between empty rows is
// the stanza's above it.
export function countUnder(text) {
    const parts = String(text ?? "").split(/\n\s*\n/);
    const out = [];
    for (const part of parts) {
        const alone = countOf(part) > 0 && part.split("\n").every((row) => !row.trim() || isNoteLine(row));
        if (alone && readBlocks(out.at(-1)).at(-1)?.rows.some((row) => sungText(row).trim())) out.push(`${out.pop()}\n${part}`);
        else out.push(part);
    }
    return out.length < parts.length ? out.join("\n\n") : text;
}

// The rows under the slide's last line ("//5x", a note, chords).
export function rowsUnder(body) {
    const rows = ownRows(body)[0].split("\n").filter((row) => row.trim());
    return rows.slice(rows.findLastIndex((row) => sungText(row).trim()) + 1);
}

// The rows its screens read (the chorded twin): what stands apart is on none.
export const rowsShown = (body) => ownRows(body)[0];

// 0: once, or a slide with no words, which does not repeat.
export const timesSung = (slide) => (String(slide?.text ?? "").trim() ? countOf(ownRows(slide.body)[0]) : 0);

// The body with its count as the note of a cut stanza.
export const countNoted = (body) => { const [own, apart] = ownRows(body); return countAsNote(own) + apart; };

// The body with "//Nx" in its place: at the end of a one-line slide that had it
// there, else in the last row under the stanza, where it is read. Never a second
// one: every other count there goes, one above another note too. `n` under 2: with none.
export function withCount(body, n) {
    const [own, apart] = ownRows(body);
    const rows = own.split("\n");
    const last = rows.findLastIndex((row) => sungText(row).trim());
    const atEnd = last >= 0 && sungGroups(rows).length === 1 && countOf(rows[last]) > 0;
    const kept = rows.flatMap((row, i) => (i > last && countOf(row) ? [] : [i === last && atEnd ? withoutCount(row) : row]));
    const bare = kept.join("\n").trimEnd();
    if (!(n > 1)) return bare + apart;
    const inline = atEnd && !kept.slice(last + 1).some((row) => row.trim());
    return `${bare}${inline ? " " : "\n"}//${n}x${apart}`;
}

// The body typed over `was`, whose count was the whole slide's: a row typed under
// "//5x" (the field opens with the caret there) leaves it in the middle, where it
// counts nothing, so it goes back under the last row. Taken out by the operator, gone.
export function countKept(body, was) {
    const n = countOf(ownRows(was)[0]);
    const [own, apart] = ownRows(body);
    if (!n || countOf(own)) return body;
    const rows = own.split("\n");
    const before = ownRows(was)[0].split("\n");
    // On a row of its own, or at the end of the slide's only line: a row of the
    // same kind still there, whatever number it says now.
    const alone = countInRow(before.findLast((row) => row.trim())) > 0;
    const says = (row) => (alone ? countInRow(row) > 0 : !countInRow(row) && countOf(row) === n);
    const at = alone ? rows.findLastIndex(says) : rows.findIndex(says);
    if (at < 0 || rows.filter(says).length < before.filter(says).length) return body;
    const bare = rows.flatMap((row, i) => (i !== at ? [row] : alone ? [] : [withoutCount(row)])).join("\n");
    return withCount(bare, countOf(rows[at])) + apart;
}

// The lyrics cut every `lines` rows (reflowLyrics): a stanza cut there is no
// longer what repeats, and its count becomes the note that says so. -> { lyrics,
// turned }: the counts that stopped counting.
export function reflowCounted(lyrics, lines) {
    const turned = new Set();
    const blocks = lines > 0 ? readBlocks(lyrics) : [];
    // The notes after the last stanza are its own.
    const last = blocks.findLastIndex((b) => b.head || b.rows.length);
    if (last >= 0) blocks[last].rows.push(...blocks.splice(last + 1).flatMap((b) => b.notes));
    const text = blocks.map(({ notes, head, rows }) => {
        const own = rows.join("\n");
        const n = sungGroups(rows).length > lines ? countOf(own) : 0;
        if (n) turned.add(n);
        return [...notes, head, n ? countAsNote(own) : own].filter(Boolean).join("\n");
    }).join("\n\n");
    return { lyrics: reflowLyrics(turned.size ? text : lyrics, lines), turned: [...turned] };
}

// The slide as its rows say it: they stand together, and it has as many
// repetitions as they count, the times it had kept in order. One whose rows are
// not known (made apart from the lyrics) stays.
export function sized(from) {
    if (typeof from.body !== "string") return from;
    const body = together(from.body);
    const slide = body === from.body ? from : { ...from, body };
    const n = Math.max(0, timesSung(slide) - 1);
    return slide.again.length === n ? slide : { ...slide, again: Array.from({ length: n }, (_, i) => (isMark(slide.again[i]) ? slide.again[i] : null)) };
}
