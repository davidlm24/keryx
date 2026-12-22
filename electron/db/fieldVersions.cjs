// The version of each column of a synced row (docs/desktop-architecture.md
// §8b, item 12). Last edit wins per row: a write sets every column at its own
// version, { at, pc }. Three kinds of column are not as new as their row, and
// taking them for it erased what someone had chosen on another computer:
//
//   - what KERYX fills by itself (OWN_DATE_FIELDS, syncScope.cjs: the still, the
//     codec, the GERAR's state): no edit of the row, so it has a date of
//     its own and leaves the row's alone;
//   - what the sender does not mention, being on an older KERYX: the row
//     moves on, that column stays at the version it had;
//   - what a newer KERYX added and this one never knew: at no version (NEVER),
//     so any value that arrives wins over the empty column.
//
// { row: {at, pc}, fields: { <column>: {at, pc} } } holds a row's versions:
// `fields` only what differs from the row. A change's line carries the same as
// `versions` ([at, pc] pairs) beside the whole row and its own date, so an
// older KERYX reads it as it reads any other.

const NEVER = Object.freeze({ at: "", pc: "" });

// a is newer than b: later, or as late from a computer with a greater id.
const newer = (a, b) => a.at > b.at || (a.at === b.at && a.pc > b.pc);
const same = (a, b) => a.at === b.at && a.pc === b.pc;
const versionOf = (v, field) => v.fields[field] || v.row || NEVER;

// The versions after a whole write at `me`, which said the columns `said`: the
// ones `apart` (their own date, or unknown here) it did not say stay as they were.
function advance(was, me, said, apart) {
    const fields = { ...was.fields };
    for (const f of apart) fields[f] = versionOf(was, f);
    for (const f of said) delete fields[f];
    return { row: me, fields };
}

// A row's versions as its line carries them; undefined when the line's own
// date says it all.
function lineVersions(v, line) {
    const fields = Object.entries(v.fields);
    if (!fields.length && same(v.row, line)) return undefined;
    return { row: [v.row.at, v.row.pc], fields: Object.fromEntries(fields.map(([f, x]) => [f, [x.at, x.pc]])) };
}

// The versions a line came with. With none (an older KERYX) every column it
// carries is at the line's date.
function sentVersions(versions, line, toIso) {
    const read = (x) => {
        if (!Array.isArray(x)) return null;
        const at = x[0] === "" ? "" : toIso(x[0]);
        return at === null ? null : { at, pc: String(x[1] ?? "") };
    };
    const row = read(versions?.row);
    if (!row?.at) return { row: line, fields: {} };
    const fields = {};
    for (const [f, x] of Object.entries(versions.fields || {})) {
        const v = read(x);
        if (v) fields[f] = v;
    }
    return { row, fields };
}

// A line's row over the one here (`old`, null when there is none), column by
// column, the newer of each. `apart` are the columns with a date of their own;
// with `file` (the column of the file they were read from) they only go with
// that file. -> { taken: the columns to write, versions, rowNewer }
function mergeRow({ columns, old, mine, incoming, sent, apart = [], file = null }) {
    const rowNewer = !mine.row || newer(sent.row, mine.row);
    const row = rowNewer ? sent.row : mine.row;
    const otherFile = Boolean(old && file && file in incoming && (incoming[file] ?? null) !== (old[file] ?? null));
    const taken = {};
    const fields = {};
    for (const f of columns) {
        const here = old ? versionOf(mine, f) : NEVER;
        const there = f in incoming ? versionOf(sent, f) : null;
        const take = Boolean(there) && (!old || (otherFile && apart.includes(f) ? rowNewer : newer(there, here)));
        if (take) taken[f] = incoming[f];
        const at = take ? there : here;
        if (!same(at, row)) fields[f] = at;
    }
    return { taken, versions: { row, fields }, rowNewer };
}

module.exports = { NEVER, newer, versionOf, advance, lineVersions, sentVersions, mergeRow };
