// The parts of a lyric, one rule for every reader (audit DEZ-087, 302, 303,
// 309): what row is a part's name ("[Refrão]"), and the lyrics cut into
// blocks — the notes above a name, the name, the rows under it. The slides
// (slidesFromLyrics), the marks (sungLines), the inserted parts (insertParts),
// the 2/4 linhas (reflowLyrics) and every import read the text through here,
// so none of them can show a name to the congregation or count it as a line.
// Pure, tested (songParts.test.mjs). Console only, never on an output's path.
import { isChordToken, isChordLine, isNoteLine, hasInlineChords, stripLine, stripNote } from "./chords.js";

// A part with no lyrics (owner 2026-11-11: "um momento de ministração"): its
// name alone between blank lines is a slide with no text — the screens show
// only the background, the Palco the part's name — that is marked like any
// slide. Any other name alone keeps naming the stanzas after it.
export const NO_LYRICS_RE = /^(ministra[çc][ãa]o|instrumental|solo|interl[úu]dio|introdu[çc][ãa]o)(\s+\d+)?$/i;
export const isNoLyrics = (label) => NO_LYRICS_RE.test(String(label || "").trim());

export const CHORUS_RE = /refr[ãa]o|coro|chorus/i;

// A lyrics row as sung: no chords, no musicians' note ("// suave").
export const sungText = (raw) => stripLine(stripNote(raw));

// "2x", "x2", "2 vezes", "bis": how many times, never a part's name.
const TIMES = "(?:\\d+\\s*(?:x|vez(?:es)?)|x\\s*\\d+|bis)";
const TIMES_RE = new RegExp(`^${TIMES}$`, "i");
const TIMES_IN = new RegExp(`(^|[\\s\\])])[([]?\\s*${TIMES}\\s*[)\\]]?(?=$|[\\s([:])`, "gi");
// After a name: nothing, how many times it is sung, or only its chords
// ("[Refrão] (2x)", "[Intro] G  D/F#  Em  C").
const afterName = (rest) => {
    const left = rest.replace(TIMES_IN, "$1").replace(/:\s*$/, "").trim();
    return { ok: !left || isChordLine(left), bars: Boolean(left) };
};

// The names a file writes with no brackets ("Refrão:", "Verso 2", "Primeira
// parte", "Refrão 2x"): only these, a lyric line may be one word too.
const BARE_RE = new RegExp("^((?:verso|verse|estrofe|refr[ãa]o|coro|chorus|ponte|bridge|intro|introdu[çc][ãa]o|outro|final|tag|solo|instrumental|ministra[çc][ãa]o"
    + "|interl[úu]dio|interlude|(?:pr[ée]|p[óo]s)[-\\s]?(?:refr[ãa]o|coro))(?:\\s*\\d+)?|parte\\s*\\d+"
    + "|(?:primeira|segunda|terceira|quarta|quinta|[úu]ltima|\\d\\s*[ªa])\\s+(?:parte|estrofe))(?![\\p{L}\\d])\\s*([:)-]?)\\s*(.*)$", "iu");

// A row that is a part's name -> { name, bars } (bars: it carries chords of
// its own), else null. Any "[Name]" that is not a chord is one, whatever it
// says; `bare` (the files brought in, never what is typed in the editor)
// also reads the known names with no brackets.
export function partRow(row, { bare = false } = {}) {
    const t = String(row ?? "").trim();
    const m = /^\[([^\][]+)\]\s*:?(.*)$/.exec(t);
    if (m) {
        const name = m[1].trim();
        const { ok, bars } = afterName(m[2]);
        return name && ok && !isChordToken(name) ? { name, bars } : null;
    }
    const b = bare ? BARE_RE.exec(t) : null;
    if (!b) return null;
    const { ok, bars } = afterName(b[3]);
    // "Ponte A" is not a bridge in A: chords only after the colon.
    return ok && (!bars || b[2]) ? { name: b[1].trim(), bars } : null;
}

// A name as a file brought in gives it to the song: "REFRÃO" is "Refrão", a
// stanza is an Estrofe ("Verso 2" is "Estrofe 2": owner 2026-12-22, one word
// for it, and "verso" is the Bíblia's), any other as it is written. Only what
// comes in: a song saved with [Verso 2] is read and shown as it is.
export const tidyName = (name) => {
    const s = String(name || "").replace(/\s+/g, " ").trim();
    const said = s === s.toLocaleUpperCase("pt-BR") ? s.charAt(0) + s.slice(1).toLocaleLowerCase("pt-BR") : s;
    return said.replace(/^verso(?= ?\d*( ?\(?(\d+x|x\d+|bis)\)?)?$)/i, "Estrofe");
};

// The lyrics in blocks: a blank line ends one, and so does a part's name
// wherever it is (pasted lyrics often have no blank line above "[Refrão]").
// -> [{ notes, head, name, bars, rows, inside? }]: the note rows above the
// name (or above the first row), the name's own row (null: none) and the rows
// under it, as typed; inside = the name was in the middle of a stanza. A note
// right above a name goes with the name.
export function readBlocks(lyrics, { bare = false } = {}) {
    const out = [];
    for (const chunk of String(lyrics || "").replace(/\r/g, "").split(/\n\s*\n/)) {
        const rows = chunk.split("\n").map((l) => l.replace(/\s+$/, "")).filter((l) => l.trim());
        if (!rows.length) continue;
        let cur = { notes: [], head: null, name: "", bars: false, rows: [] };
        for (const row of rows) {
            const part = partRow(row, { bare });
            const first = !cur.head && !cur.rows.length;
            // "[2x]" inside a stanza is not a part.
            if (part && (first || !TIMES_RE.test(part.name))) {
                let notes = cur.notes;
                if (!first) {
                    notes = [];
                    if (!cur.rows.every(isNoteLine)) while (isNoteLine(cur.rows[cur.rows.length - 1])) notes.unshift(cur.rows.pop());
                    out.push(cur);
                }
                cur = { notes, head: row, name: part.name, bars: part.bars, rows: [], ...(first ? {} : { inside: true }) };
            } else if (first && isNoteLine(row)) cur.notes.push(row);
            else cur.rows.push(row);
        }
        out.push(cur);
    }
    return out;
}

// The same blocks as they were read before a name inside a stanza was one
// (0.2.38 and older): only a name alone on a stanza's first row was, and any
// other was a row like the sung ones, counted by 2 / 4 linhas.
export function blocksBefore(blocks) {
    const out = [];
    for (const b of blocks) {
        const alone = b.head && /^\s*\[.+?\]\s*$/.test(b.head) && !hasInlineChords(b.head);
        if (b.inside) out[out.length - 1].rows.push(...b.notes, b.head, ...b.rows);
        else if (b.head && !alone) out.push({ ...b, head: null, name: "", rows: [b.head, ...b.rows] });
        else out.push({ ...b, rows: [...b.rows] });
    }
    return out;
}

// The marks of lyrics read before a name inside a stanza was one: it was a
// sung line then, with an entry of its own. -> the marks without those
// entries (the same ones when they do not count that way).
export function marksWithoutNames(lyrics, marks) {
    const counted = readBlocks(lyrics).flatMap(({ head, name, rows, inside }) => {
        const sung = rows.filter((r) => sungText(r).trim()).map(() => true);
        if (!sung.length && head && isNoLyrics(name)) return [true];
        return inside ? [false, ...sung] : sung;
    });
    return marks.length === counted.length ? marks.filter((_, i) => counted[i]) : marks;
}

// Lyrics with a part's name in them.
export const hasParts = (lyrics) => String(lyrics || "").split("\n").some((row) => partRow(row));

// The part a row of a saved slide names, or null ("[2x]" is not one there).
export const namedRow = (row) => { const p = partRow(row); return p && !TIMES_RE.test(p.name) ? p : null; };

// A song saved before this rule may keep a name as a row of its slides
// ("[Segunda Parte]\nOutra linha", "[Final] G  D"), with a mark on it: the
// row leaves the slide (its first one names it) and its mark goes to the row
// after it. The slides stay as many as they were; one left with no row is a
// part with no lyrics. A song with none comes back as it is.
export function withoutPartRows(song) {
    const slides = song?.slides;
    if (!Array.isArray(slides)) return song;
    if (!slides.some((s) => String(s?.text || "").split("\n").some(namedRow))) return song;
    const rows = slides.map((s) => String(s?.text || "").split("\n"));
    const marks = song.line_starts;
    const byLine = Array.isArray(marks) && marks.length === rows.reduce((n, r) => n + r.length, 0);
    const lineStarts = [];
    let at = 0;
    const out = slides.map((s, i) => {
        const keep = rows[i].filter((row) => !namedRow(row));
        let held = null;
        rows[i].forEach((row, k) => {
            const mark = byLine ? marks[at + k] ?? null : null;
            if (namedRow(row)) { held = held ?? mark; return; }
            lineStarts.push(mark ?? held);
            held = null;
        });
        if (!keep.length) lineStarts.push(held);
        at += rows[i].length;
        if (keep.length === rows[i].length) return s;
        const { is_chorus: was, ...rest } = s;
        const named = namedRow(rows[i][0]);
        const chorus = named ? CHORUS_RE.test(named.name) : was;
        return {
            ...rest,
            text: keep.join("\n"),
            ...(s.chorded ? { chorded: s.chorded.split("\n").filter((row) => !namedRow(row)).join("\n") } : {}),
            ...(named ? { label: named.name } : {}),
            ...(chorus ? { is_chorus: true } : {}),
        };
    });
    return { ...song, slides: out, ...(byLine ? { line_starts: lineStarts } : {}) };
}
