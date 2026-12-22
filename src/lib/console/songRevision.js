// The song an editor has open against the song as it is stored now (audit
// 2026-12-22, DEZ-130 and DEZ-138). The row's updated_date moves for more
// than its words: the star, and on a KERYX up to 0.2.38 every play
// (play_count, last_played_at; here only SongHistory counts them,
// songCounters.test.mjs). An editor with unsaved changes then never saved
// again, and a draft was never offered back. What an editor compares is the
// song's CONTENT (songRevision); the store's strict check of updated_date
// (saveTimeline) stays, for the moment between the read and the write. Pure, tested (songRevision.test.mjs).
// Console only.

import { orGone } from "./rowSave.js";

// Written as the song was played (another computer's older KERYX still does),
// never by an editor.
export const COUNTERS = ["play_count", "last_played_at"];
const SYSTEM = ["id", "created_date", "updated_date", "created_by_id"];
// The star is the Biblioteca's too: toggled there, it is not another song.
const NOT_CONTENT = new Set([...SYSTEM, ...COUNTERS, "is_favorite"]);

// A short, stable name for a text (cyrb53): the draft keeps it, not the song.
function hash(text) {
    let a = 0xdeadbeef, b = 0x41c6ce57;
    for (let i = 0; i < text.length; i++) {
        const ch = text.charCodeAt(i);
        a = Math.imul(a ^ ch, 2654435761);
        b = Math.imul(b ^ ch, 1597334677);
    }
    a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
    b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
    return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}

// The content of a Song row, as one short string: the same for two reads of
// the same song whatever was played or starred meanwhile. "" with no row.
export function songRevision(row) {
    if (!row) return "";
    const fields = Object.keys(row).filter((k) => !NOT_CONTENT.has(k) && row[k] !== null && row[k] !== undefined && row[k] !== "").sort();
    return hash(JSON.stringify(fields.map((k) => [k, row[k]])));
}

// What the Editor de música writes over the row read just before: its whole
// draft but the counters (its own are as old as its opening: they would take
// a play back), and the star only when it was changed here (`starred`: as
// the editor opened it).
export function songWrite(draft, starred) {
    const out = { ...draft };
    for (const k of [...SYSTEM, ...COUNTERS]) delete out[k];
    if (starred !== undefined && Boolean(out.is_favorite) === Boolean(starred)) delete out.is_favorite;
    return out;
}

// Saving over a song that may have moved: it is read again; the same content
// as `opened` (songRevision, or the page's own `rev`) saves without a word, another asks (`overwrite`,
// "Gravar por cima"). The store still refuses a row written between that read
// and the write (409: the song sent at this very second): once more, from the
// read, and a yes is not asked twice. -> what `write` answers, or null when
// the operator said no (here, or in `changes`, which then answers null).
// `recreate`: the song was deleted meanwhile (DEZ-442) — a yes goes on to
// `changes(null)`, which makes it new.
export async function saveSongOver({ opened, read, changes, write, overwrite, recreate = null, rev = songRevision }) {
    let agreed = false;
    const attempt = async () => {
        const fresh = recreate ? await orGone(read()) : await read();
        if (!fresh && opened && recreate && !agreed && !(agreed = await recreate())) return null;
        if (fresh && !agreed && rev(fresh) !== opened) {
            if (!(await overwrite(fresh))) return null;
            agreed = true;
        }
        const rows = await changes(fresh);
        return rows && write(rows);
    };
    try { return await attempt(); } catch (err) {
        if (err?.status !== 409) throw err;
        return attempt();
    }
}
