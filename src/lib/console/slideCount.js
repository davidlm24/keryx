// Marcar os tempos › Repete (owner 2026-12-26, request 5): how many times a
// slide of the page's draft (slideDraft.js) is sung, which lives in its rows of
// the lyrics as "//5x" (read by countOf, slideSource.js), and how it is written
// there. Its `again` always has one place per time after the 1st.
// Pure, tested (slideRepeat.test.mjs). Console only.
import { countOf, withoutCount, sungGroups } from "./slideSource.js";
import { namedRow, sungText } from "../songParts.js";

const isMark = (v) => Number.isFinite(v);

// The slide's own rows, and what stands apart under it with a name of its own
// ("[Intro] G  D" at the end of the song), which no slide shows.
function ownRows(body) {
    const parts = String(body ?? "").split("\n\n");
    const at = parts.findIndex((p, i) => i > 0 && p.split("\n").some((row) => namedRow(row)));
    return at < 0 ? [parts.join("\n\n"), ""] : [parts.slice(0, at).join("\n\n"), `\n\n${parts.slice(at).join("\n\n")}`];
}

// 0: once, or a slide with no words, which does not repeat.
export const timesSung = (slide) => (String(slide?.text ?? "").trim() ? countOf(ownRows(slide.body)[0]) : 0);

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

// The slide with as many repetitions as its rows say, the times it had kept in
// order. One whose rows are not known (made apart from the lyrics) stays.
export function sized(slide) {
    if (typeof slide.body !== "string") return slide;
    const n = Math.max(0, timesSung(slide) - 1);
    return slide.again.length === n ? slide : { ...slide, again: Array.from({ length: n }, (_, i) => (isMark(slide.again[i]) ? slide.again[i] : null)) };
}
