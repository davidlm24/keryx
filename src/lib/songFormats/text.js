// Text brought in — a .txt, a cifra with the chords over the lines, ChordPro,
// a lyric from the web or pasted in the editor — as KERYX writes lyrics: each
// part under its "[Name]", the chords inline ("[G]Deus é [D]fiel"), a blank
// line between stanzas. The names a file uses ("Refrão:", "[Primeira Parte]",
// "{soc}") all become that one form, so the slides, the Palco and the marks
// read them like any other song's. Lyrics with no name and no chord come out
// as they came in. Pure; songImport.js turns it into Song rows.
import { isChordLine, isChordToken, hasInlineChords, readKey } from "../chords.js";
import { chordLinesToInline } from "../cifra.js";
import { isNoLyrics, partRow, readBlocks, sungText, tidyName } from "../songParts.js";

// ChordPro uses directives in braces: {title:}, {c:}, {soc}, {eoc}, {sov}, {eov}.
export const isChordPro = (raw) => /\{(title|t|artist|c|soc|eoc|sov|eov|comment|start_of_chorus|end_of_chorus|start_of_verse|end_of_verse)(:|\})\s*/i.test(raw);

const directive = (raw, ...keys) => {
    for (const k of keys) {
        const m = new RegExp(`\\{${k}:\\s*(.*?)\\}`, "i").exec(raw);
        if (m) return m[1].trim();
    }
    return "";
};

// The sections' directives as "[Name]" rows, a blank line where one ends. A
// stanza after an {eoc} that names itself nothing is an [Estrofe]: a KERYX name
// lasts until the next one.
function chordProRows(text) {
    const out = [];
    let ended = false; // a section closed: the next words are not its
    const section = (name) => { out.push("", `[${name}]`); ended = false; };
    for (const line of text.split("\n")) {
        const m = /^\{(\w+):?\s*(.*?)\}$/.exec(line.trim());
        if (m) {
            const key = m[1].toLowerCase();
            const val = (/^label\s*=\s*"(.*)"$/i.exec(m[2])?.[1] ?? m[2]).replace(/[[\]]/g, "").trim();
            if (/^(soc|start_of_chorus)$/.test(key)) section(val || "Refrão");
            else if (/^(sov|start_of_verse)$/.test(key)) section(!val ? "Estrofe" : /^\d+$/.test(val) ? `Estrofe ${val}` : val);
            else if (/^(eo[cv]|end_of_(chorus|verse))$/.test(key)) { out.push(""); ended = true; }
            else if (/^(c|comment)$/.test(key) && val && !isChordToken(val)) section(val);
            continue; // title, artist, key… are read by parseSongText
        }
        // ChordPro has only chords and "[*comments]" in brackets.
        const named = partRow(line);
        const row = named ? line : line.replace(/\[([^\][]*)\]/g, (all, t) => (isChordToken(t) ? all : ""));
        if (row.trim() && ended) {
            if (named) ended = false; else section("Estrofe");
        }
        out.push(row);
    }
    return out.join("\n");
}

const letters = (s) => String(s || "").normalize("NFD").replace(/[^\p{L}\p{N}]+/gu, "").toLowerCase();

// What a cifra writes above its first part: "Artista: …", "Tom: G",
// "Letra e música: …", "Capotraste na 2ª casa".
const HEADER = /^\s*(t[ií]tulo|m[úu]sica|letra\s+e\s+m[úu]sica|letra(?=\s*:\s*$)|artista|banda|cantor(?:a|es)?|int[ée]rprete|autor(?:a|es)?|compositor(?:a|es)?|composi[çc][ãa]o|tom|tonalidade|capo(?:traste)?|afina[çc][ãa]o|bpm|ritmo)\s*:\s*(.*)$/i;
const CAPO = /^\s*capo(traste)?\s+(na\s+)?\d/i;

// Takes the heading off the first blocks (they change here) -> { title,
// artist, key }. Only what is clearly a heading goes: those rows, and a
// block that says no more than the title and the artist the song is known
// by, each once ("Santo" three times, or under "Título: Santo", is sung).
// In doubt a row stays: an extra slide is seen, a missing stanza is not.
function takeHeading(blocks, { title, artist }, own) {
    const out = {};
    const said = new Set([letters(own.title), letters(own.artist)]);
    // A title KERYX does not know stays, and the rows go from the block under
    // it too ("Outro nome", blank line, "Tom: G").
    let i = 0;
    while (blocks[i] && !blocks[i].head && blocks[i].rows.length) {
        const left = blocks[i].rows.filter((row) => {
            const m = HEADER.exec(row);
            if (!m) return !CAPO.test(row);
            // "Música: Fulano" is who wrote it as often as it is the title.
            const what = letters(m[1]);
            const field = what === "titulo" || (what === "musica" && !title) ? "title" : /^ton?[am]/.test(what) ? "key" : /^(capo|afin|bpm|ritmo|letra|musica)/.test(what) ? "" : "artist";
            if (field && m[2].trim()) { out[field] = out[field] || m[2].trim(); said.add(letters(m[2])); }
            return false;
        });
        const known = [out.title || title, out.artist || artist].map(letters);
        known.push(known.join(""), [...known].reverse().join(""));
        const keys = left.map(letters).filter(Boolean);
        const all = letters(left.join(" "));
        const heading = !i && blocks.length > 1 && (keys.every((k) => known.includes(k)) || known.includes(all))
            && new Set(keys).size === keys.length && !keys.some((k) => said.has(k));
        if (!left.length || heading) {
            for (const k of known) if (all.includes(k)) said.add(k);
            blocks.splice(i, 1);
            continue;
        }
        blocks[i].rows = left;
        if (i || left.some((row) => isChordLine(row) || hasInlineChords(row))) break;
        i = 1;
    }
    return out;
}

// Bars played, not a part the next words belong to.
const PLAYED = /^(intro|outro|final)(\s+\d+)?$/i;

// -> { title, artist, lyrics, song_key?, copyright? }: the title and the
// artist the text itself gives ("" = none). `title` and `artist`: what the
// song is known by already (the file's name, the editor's fields), to know a
// heading by.
export function parseSongText(raw, { title = "", artist = "" } = {}) {
    const text = String(raw || "").replace(/\r\n?/g, "\n");
    const pro = isChordPro(text);
    const own = pro ? { title: directive(text, "title", "t"), artist: directive(text, "artist", "subtitle", "st"), key: directive(text, "key") } : {};
    const blocks = readBlocks(pro ? chordProRows(text) : text, { bare: true });
    const isCifra = blocks.some((b) => b.head || b.rows.some((r) => isChordLine(r) || hasInlineChords(r)));
    const heading = isCifra ? takeHeading(blocks, { title: own.title || title, artist: own.artist || artist }, own) : {};

    const out = [];
    let label = "";
    blocks.forEach((b, i) => {
        const name = b.head ? tidyName(b.name) : "";
        const head = b.head ? [`[${name}]`] : [];
        // ChordPro's own "[G]  [D]" row stands for itself; bare chords go into the line under them.
        const over = b.rows.some((r) => isChordLine(r) && !(pro && hasInlineChords(r)));
        const body = over ? chordLinesToInline(b.rows.join("\n")) : b.rows.join("\n").trim();
        const next = blocks[i + 1];
        if (body.split("\n").some((r) => sungText(r).trim())) {
            out.push([...b.notes, ...head, body].join("\n"));
            label = name || label;
            return;
        }
        // Nothing sung under it. A name alone stays (it names what comes
        // next; [Solo] is a part with no lyrics) unless the next row says it
        // again or it only had the bars of an intro.
        const played = (b.bars || b.rows.some(isChordLine)) && PLAYED.test(name) && (!label || !next || next.head);
        const again = next?.head && letters(tidyName(next.name)) === letters(name);
        const keep = b.head && !played && !again;
        const rows = [...b.notes, ...(keep ? head : []), ...body.split("\n").filter(Boolean)];
        if (rows.length) out.push(rows.join("\n"));
        if (keep) label = isNoLyrics(name) ? "" : name;
    });

    // "G", "Sol", "Ré menor"; "a definir" is not one.
    const key = /^[A-Z]\S*(?:\s+(?:menor|maior))?/.exec(own.key || heading.key || "")?.[0] || "";
    const copyright = directive(text, "copyright");
    return {
        title: own.title || heading.title || "",
        artist: own.artist || heading.artist || "",
        lyrics: out.join("\n\n"),
        ...(readKey(key) ? { song_key: key } : {}),
        ...(copyright ? { copyright } : {}),
    };
}
