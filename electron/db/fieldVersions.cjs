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
//
// What was read from a file (READ_FROM, syncScope.cjs) belongs to that file,
// not to the row: a later edit made on a copy with the old file brings the old
// file back, and the still read from it must come back with it, in whatever
// order the lines arrive (audit EXT-005). So what a row's OTHER files gave is
// kept, never shown, and rides in its lines: `read` = { <file>: { <column>:
// [value, at, pc] } }, the newest of each. A row that was deleted keeps its own
// there too (one with no such file under ""), for an edit later than the delete.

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
    return { row: me, fields, read: was.read };
}

const fileOf = (row, file) => (file ? String(row?.[file] ?? "") : "");

// What the row's own file gave it: its columns `apart`, each at its version.
function cellsOf(row, v, apart) {
    const cells = {};
    for (const f of apart) {
        const at = versionOf(v, f);
        if (f in row && at.at) cells[f] = [row[f] ?? null, at.at, at.pc];
    }
    return cells;
}

// Several `read` as one: the newest of each column of each file.
function joinRead(...all) {
    const out = {};
    for (const read of all) {
        for (const [file, cells] of Object.entries(read || {})) {
            for (const [f, cell] of Object.entries(cells)) {
                const was = out[file]?.[f];
                if (!was || newer({ at: cell[1], pc: cell[2] }, { at: was[1], pc: was[2] })) (out[file] ||= {})[f] = cell;
            }
        }
    }
    return out;
}

// `read` once the row, at `v`, gives its file up: for another one (`next`)
// whose columns are all said now, or because it is deleted.
function readAfter(row, v, apart, file, next) {
    const read = joinRead(v.read, { [fileOf(row, file)]: cellsOf(row, v, apart) });
    if (next !== undefined) delete read[next];
    return read;
}

// A row's versions as its line carries them; undefined when the line's own
// date says it all.
function lineVersions(v, line) {
    const fields = Object.entries(v.fields);
    const read = Object.keys(v.read || {}).length ? { read: v.read } : null;
    if (!fields.length && !read && same(v.row, line)) return undefined;
    return { row: [v.row.at, v.row.pc], fields: Object.fromEntries(fields.map(([f, x]) => [f, [x.at, x.pc]])), ...read };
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
    if (!row?.at) return { row: line, fields: {}, read: {} };
    const fields = {};
    for (const [f, x] of Object.entries(versions.fields || {})) {
        const v = read(x);
        if (v) fields[f] = v;
    }
    const others = {};
    for (const [file, cells] of Object.entries(versions.read || {})) {
        for (const [f, x] of Object.entries(cells || {})) {
            const v = Array.isArray(x) ? read(x.slice(1)) : null;
            if (v?.at) (others[file] ||= {})[f] = [x[0] ?? null, v.at, v.pc];
        }
    }
    return { row, fields, read: others };
}

// A line's row over the one here (`old`, null when there is none), column by
// column, the newer of each. `apart` are the columns with a date of their own;
// with `file` (the column of the file they were read from) they are the newest
// read from the file the row ends with, whoever knew it.
// -> { taken: the columns to write, versions, rowNewer }
function mergeRow({ columns, old, mine, incoming, sent, apart = [], file = null }) {
    const rowNewer = !mine.row || newer(sent.row, mine.row);
    const row = rowNewer ? sent.row : mine.row;
    const taken = {};
    const fields = {};
    const put = (f, value, at, take) => {
        if (take) taken[f] = value;
        if (!same(at, row)) fields[f] = at;
    };
    for (const f of columns) {
        if (apart.includes(f)) continue;
        const here = old ? versionOf(mine, f) : NEVER;
        const there = f in incoming ? versionOf(sent, f) : null;
        const take = Boolean(there) && (!old || newer(there, here));
        put(f, incoming[f], take ? there : here, take);
    }
    if (!apart.length) return { taken, versions: { row, fields, read: {} }, rowNewer };
    const was = fileOf(old, file);
    const now = file && file in taken ? fileOf(taken, file) : was;
    const theirs = file && !(file in incoming) ? was : fileOf(incoming, file);
    const read = joinRead(old && { [was]: cellsOf(old, mine, apart) }, mine.read, { [theirs]: cellsOf(incoming, sent, apart) }, sent.read);
    const cells = read[now] || {};
    delete read[now];
    for (const f of apart) {
        const here = old && now === was ? versionOf(mine, f) : NEVER;
        const cell = cells[f];
        if (cell) put(f, cell[0], { at: cell[1], pc: cell[2] }, !old || now !== was || newer({ at: cell[1], pc: cell[2] }, here));
        else put(f, null, here, Boolean(old) && now !== was);
    }
    return { taken, versions: { row, fields, read }, rowNewer };
}

module.exports = { NEVER, newer, versionOf, advance, fileOf, cellsOf, joinRead, readAfter, lineVersions, sentVersions, mergeRow };
