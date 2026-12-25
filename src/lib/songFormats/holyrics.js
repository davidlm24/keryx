// Holyrics (holyrics.com.br): its JSON export of the song library, a list of
// { id, title, artist, author, copyright, key, bpm, note, order, arrangements,
//   lyrics: { full_text, paragraphs: [{ number, description, text,
//   text_with_comment }] } }. Each paragraph is one Holyrics slide; `text` is
// already without the operator's comments ("//(4x)", kept only in
// text_with_comment). Read from a real church export (fixtures/holyrics.json,
// its lyrics replaced by placeholders). Pure: data in, songs out;
// songImport.js turns them into Song rows.
import { isNoLyrics, partRow, tidyName } from "../songParts.js";

// Is this parsed JSON a Holyrics export (a list, or one song)?
export const isHolyrics = (data) => (Array.isArray(data) ? data : [data])
    .some((s) => s && typeof s.title === "string" && Array.isArray(s.lyrics?.paragraphs));

// The paragraph many songs open with, every line "Label: value" — the title
// slide the church typed, not lyrics.
const HEADER_LINE = /^\s*(t[ií]tulo|artista|autor|compositor|tom|bpm|tempo|ordem|anota[çc][ãa]o|copyright)\s*:\s*(.*)$/i;
function header(text) {
    const lines = String(text || "").split("\n").filter((l) => l.trim());
    if (!lines.length || !lines.every((l) => HEADER_LINE.test(l))) return null;
    const out = {};
    for (const l of lines) {
        const [, label, value] = HEADER_LINE.exec(l);
        out[label.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "")] = value.trim();
    }
    return out;
}

// A paragraph that opens with a part's name (partRow, the rule of every
// lyric): "[Refrão]", "[Refrão] (2 Vezes)", and the notes Holyrics puts after
// it in any words, "[Coro][repete até desaparecer]"; the note is dropped.
// Words after the name are sung: "[Refrão] Santo" is a row "Santo" under it.
const NOTED = /^(\s*\[[^\][]+\])\s*(?:(?:\[[^\][]*\]|\([^()]*\))\s*)+$/;
const WORDS = /^\s*(\[[^\][]+\])\s*([^\s[(].*)$/;
function partOf(row = "") {
    const part = partRow(NOTED.exec(row)?.[1] ?? row);
    if (part) return { label: tidyName(part.name), rest: [] };
    const m = WORDS.exec(row);
    const named = m && NAMED.test(m[1]) && partRow(m[1]);
    return named ? { label: tidyName(named.name), rest: [m[2]] } : null;
}
// The names that may have words after them; any other bracket is text.
const NAMED = /^\[\s*(refr[ãa]o|coro|ponte|verso|estrofe|pr[ée]-?refr[ãa]o|pr[ée]-?coro|final|chorus|bridge|verse|tag)\s*\d*\s*\]$/i;

const letters = (s) => String(s || "").replace(/[^\p{L}\p{N}]+/gu, "").toLocaleLowerCase("pt-BR");
// The same name with or without its accents ("[Refrao]", "[Refrão]").
const nameKey = (s) => letters(String(s || "").normalize("NFD").replace(/\p{M}/gu, ""));
const clean = (s) => String(s || "").replace(/\s+/g, " ").trim();

// One song -> { title, artist, lyrics, song_key?, copyright?, bpm?, check? } |
// null. check: the part a lone marker sings again and KERYX cannot be sure
// of, for the import's toast (importPlan takes it off the row).
function holyricsSong(song) {
    const paragraphs = song.lyrics.paragraphs.map((p) => ({ text: String(p?.text ?? "").replace(/\r/g, ""), description: tidyName(p?.description) }));
    const head = header(paragraphs[0]?.text);
    if (head) paragraphs.shift();

    // Stanzas with their labels: a lone "[Refrão] (2 Vezes)" sings the chorus
    // again; after a named part, the next unnamed one is an [Estrofe] (a
    // KERYX label lasts until the next one). A chorus of two paragraphs has
    // its name on the first alone, so an unnamed one right after it (not a
    // verse sung before) may be its second half: singing it again is a doubt.
    // A lone marker that finds no part is one too, and its row stays in the
    // lyrics, for the editor to show the gap.
    const blocks = [];
    const byLabel = new Map();
    const unnamed = new Set();
    let current = "";
    let last = null; // the named part the paragraph before this one was
    let check = "";
    for (const p of paragraphs) {
        let rows = p.text.split("\n").map((l) => l.replace(/\s+$/, "")).filter((l) => l.trim());
        let label = p.description;
        const part = rows.length ? partOf(rows[0]) : null;
        if (part) { label = part.label; rows = [...part.rest, ...rows.slice(1)]; }
        if (!rows.length) {
            const again = label && byLabel.get(nameKey(label));
            if (again) {
                blocks.push(`[${again.label}]\n${again.body}`);
                current = again.label;
                if (again.goesOn) check = check || again.label;
            } else if (part) {
                blocks.push(`[${label}]`);
                if (isNoLyrics(label)) current = ""; // a part with no lyrics: the label ends with it
                else { current = label; check = check || label; }
            }
            last = null;
            continue;
        }
        const body = rows.join("\n");
        if (label) {
            last = { label, body, goesOn: false };
            byLabel.set(nameKey(label), last);
            current = label;
            blocks.push(`[${label}]\n${body}`);
            continue;
        }
        if (last && !unnamed.has(letters(body))) last.goesOn = true;
        last = null;
        unnamed.add(letters(body));
        if (current && current !== "Estrofe") { current = "Estrofe"; blocks.push(`[Estrofe]\n${body}`); continue; }
        blocks.push(body);
    }
    const lyrics = blocks.join("\n\n");
    if (!lyrics) return null;

    // The header's title keeps the punctuation the title field lost
    // ("Aviva-nos / A Terra Clama", "De Quem É?") when it is the same title.
    const title = clean(song.title);
    const headTitle = clean(head?.titulo);
    const out = {
        title: headTitle && (!title || letters(headTitle) === letters(title)) ? headTitle : title || headTitle,
        artist: clean(song.artist) || clean(head?.artista) || clean(song.author) || clean(head?.autor),
        lyrics,
    };
    const key = clean(song.key) || clean(head?.tom);
    if (key) out.song_key = key;
    if (clean(song.copyright)) out.copyright = clean(song.copyright);
    const bpm = Number(song.bpm) > 0 ? Number(song.bpm) : Number(String(head?.bpm ?? "").replace(",", "."));
    if (Number.isFinite(bpm) && bpm > 0) out.bpm = bpm;
    if (check) out.check = check;
    return out;
}

// -> [{ title, artist, lyrics, … }]; songs with no lyrics are left out.
export function parseHolyrics(data) {
    return (Array.isArray(data) ? data : [data])
        .filter((s) => s && Array.isArray(s.lyrics?.paragraphs))
        .map(holyricsSong)
        .filter(Boolean);
}
