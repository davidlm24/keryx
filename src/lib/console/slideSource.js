// Marcar os tempos › the lyrics behind each slide (owner 2026-12-26, request
// 1): a slide of the page's draft (slideDraft.js) carries the rows of the
// lyrics it was made of, as they are written:
//   head  what is above its rows: the notes and the part's name ("[Refrão]"),
//         "" when it goes on with the name of the slide before
//   body  its rows, with their chords and notes; "" for a slide with no words
// — so the page can change a slide's words and write the lyrics back
// (slideText.js) with nothing lost. Read through readBlocks, as every other
// reader of the lyrics. Pure, tested (slideText.test.mjs). Console only.
import { readBlocks, sungText, partRow, namedRow, isNoLyrics } from "../songParts.js";
import { isNoteLine, noteOf, stripNote, isChordToken } from "../chords.js";
import { lineKey } from "../songImport.js";

const rowsOf = (text) => String(text ?? "").split("\n");
const filled = (list) => list.filter(Boolean);

// The rows in groups, one per sung row: a row of chords or a note rides with
// the sung row after it, the ones at the end with the last.
export function sungGroups(rows) {
    const out = [];
    let lead = [];
    for (const row of rows) {
        if (!row.trim()) continue;
        if (!sungText(row).trim()) { lead.push(row); continue; }
        out.push([...lead, row]);
        lead = [];
    }
    if (lead.length && out.length) out.at(-1).push(...lead);
    return out;
}
export const wordsOf = (groups) => groups.map((g) => sungText(g.findLast((row) => sungText(row).trim())).trimEnd());

// The lyrics as the slides read them with no count of lines, one entry per
// stanza or part with no lyrics: { lead, notes, title, name, groups, rest } — `lead` what makes
// no slide and stands before it (a note alone, "[Intro] G  D"), `title` the
// name's own row, `groups` the sung rows, `rest` the rows of a part with none.
// `tail`: what is left after the last one.
export function readStanzas(lyrics) {
    const list = [];
    let lead = [];
    for (const { notes, head, name, rows } of readBlocks(lyrics)) {
        const title = head ? head.trim() : "";
        const groups = sungGroups(rows);
        if (!groups.length && !(head && isNoLyrics(name))) { lead.push(filled([...notes, title, ...rows]).join("\n")); continue; }
        list.push({ lead: lead.join("\n\n"), notes, title, name: head ? name : null, groups, rest: groups.length ? [] : rows });
        lead = [];
    }
    return { list, tail: lead.join("\n\n") };
}

// ---------- How many times (//5x) ----------

// "//5x" alone under the slide, or after the one line of a one-line slide:
// the whole slide is sung that many times (owner 2026-12-26). -> 0: no count.
const TIMES = /^(?:(\d{1,2})\s*x|x\s*(\d{1,2})|(\d{1,2})\s*vez(?:es)?|(bis))$/i;
const timesIn = (row) => { const m = TIMES.exec(noteOf(row)); return m ? Number(m[1] || m[2] || m[3] || 2) : 0; };
function countRow(body) {
    const rows = rowsOf(body);
    let i = rows.length - 1;
    while (i > 0 && !rows[i].trim()) i--;
    if (isNoteLine(rows[i])) return timesIn(rows[i]) ? i : -1;
    // After a row of chords it is the band's: the screens leave that row out whole.
    return sungGroups(rows).length === 1 && sungText(rows[i]).trim() && timesIn(rows[i]) ? i : -1;
}
// How many times a row of its own says ("//5x"), else 0.
export const countInRow = (row) => (isNoteLine(row) ? timesIn(row) : 0);
export const countOf = (body) => { const i = countRow(body); return i < 0 ? 0 : timesIn(rowsOf(body)[i]); };
// Cut in pieces, or joined to another, the slide is not the one that repeats:
// the count becomes a note that says so and counts nothing, "// estrofe 5x".
export function countAsNote(body) {
    const i = countRow(body);
    if (i < 0) return body;
    const note = `// estrofe ${countOf(body)}x`;
    return rowsOf(body).map((row, k) => (k !== i ? row : isNoteLine(row) ? note : `${stripNote(row)} ${note}`)).join("\n");
}
// The body without its count.
export function withoutCount(body) {
    const i = countRow(body);
    return i < 0 ? body : rowsOf(body).flatMap((row, k) => (k !== i ? [row] : isNoteLine(row) ? [] : [stripNote(row)])).join("\n");
}

// ---------- The part's name ----------

// The name a slide's `head` gives it; null: none, it goes on with the one before.
export const nameIn = (head) => readBlocks(head).findLast((b) => b.head)?.name ?? null;
// What a name's row has beside it ("[Final] G  D": "G  D").
const besideName = (row) => row.trim().replace(/^\[[^\]]*\]\s*:?\s*/, "");
// The same head with `row` ("[Refrão]") as its name; what was beside the name
// before stays, unless the new one brings its own.
export function withName(head, row) {
    const rows = rowsOf(head).filter((r, i, all) => r.trim() || (i && i < all.length - 1));
    const last = rows.findLastIndex((r) => partRow(r));
    // "[2x]" under chords would be sung.
    return last < 0 ? filled(namedRow(row) ? [...rows, row] : [row, ...rows]).join("\n") : rows.map((r, i) => (i === last ? [row, !besideName(row) && besideName(r)].filter(Boolean).join(" ") : r)).join("\n");
}
// Rows that go into the middle of a slide: with no empty one and no name in them,
// which would start another. The chords beside a name go on as a row of chords,
// how many times it said as a note that counts nothing. `apart`: they stood on
// their own, where "[2x]" is not sung.
export const innerRows = (text, apart = false) => rowsOf(text).filter((row) => row.trim()).flatMap((row) => {
    if (!(apart ? partRow : namedRow)(row)) return [row];
    const words = (namedRow(row) ? besideName(row) : row).split(/\s+/).filter(Boolean);
    const chord = (w) => [w.replace(/[()|[\]]/g, ""), w.replace(/[|[\]]/g, "")].find(isChordToken);
    const chords = words.map(chord).filter(Boolean).map((c) => `[${c}]`).join("  ");
    const times = words.filter((w) => !chord(w)).join(" ").replace(/[()[\]|:–-]/g, "").trim();
    return chords || times ? [[chords, times && `// ${chords ? "" : "estrofe "}${times}`].filter(Boolean).join(" ")] : [];
});

// ---------- The slides over the lyrics ----------

// Each slide's { head, body }, or null when they do not follow the lyrics
// line for line (made apart from them: only the Editor de música can say
// where a slide is). A stanza cut by the song's 2 or 4 linhas is several
// slides, the first with the head.
export function slideSources(slides, lyrics) {
    const { list, tail } = readStanzas(lyrics);
    const lines = list.flatMap((s) => {
        // A note with no name under it is the slide's own row.
        const head = filled([s.lead, s.title && filled([...s.notes, s.title]).join("\n")]).join("\n\n");
        const top = s.title ? [] : s.notes;
        if (!s.groups.length) return [{ head, rows: s.rest, words: "" }];
        // The count is the whole stanza's: a last piece of it is not what repeats.
        const count = countOf(s.groups.flat().join("\n")) > 0;
        return s.groups.map((g, i) => ({ first: !i, count: count && i === s.groups.length - 1, head: i ? "" : head, rows: i ? g : [...top, ...g], words: wordsOf([g])[0] }));
    });
    let at = 0;
    const out = [];
    for (const s of slides || []) {
        const rows = rowsOf(s.text);
        const mine = lines.slice(at, at + rows.length);
        at += rows.length;
        if (mine.length < rows.length || mine.some((l, i) => lineKey(l.words) !== lineKey(rows[i]) || (i && l.head))) return null;
        const body = mine.flatMap((l) => l.rows).join("\n");
        out.push({ head: mine[0].head, body: mine.at(-1).count && !mine[0].first ? countAsNote(body) : body });
    }
    if (at !== lines.length || !out.length) return null;
    if (tail) out.at(-1).body = [out.at(-1).body, tail].join("\n\n");
    return out;
}
