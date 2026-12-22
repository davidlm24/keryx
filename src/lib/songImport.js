// Songs from text: cifra/ChordPro and plain lyrics files from the computer,
// lyrics pasted or brought from the web. Pure (no React, no I/O), so node
// --test checks it; the console's "+ › Letras" and ChordImporter use it.
import { isChordLine, stripLine, stripChords, hasInlineChords, stripNote, isNoteLine, hasNotes } from "./chords.js";
import { generateSlides } from "../utils/songSections.js";
import { isOpenLyrics, parseOpenLyrics } from "./songFormats/openlyrics.js";
import { isHolyrics, parseHolyrics } from "./songFormats/holyrics.js";
import { songKey } from "../../shared/syncDuplicates.mjs";
import { isPlain, listOf, shapeRow } from "./rowShape.js";

// ChordPro uses directives in braces: {title:}, {c:}, {soc}, {eoc}, {sov}, {eov}.
export const isChordPro = (raw) => /\{(title|t|artist|c|soc|eoc|sov|eov|comment|start_of_chorus|end_of_chorus|start_of_verse|end_of_verse)(:|\})\s*/i.test(raw);

const CHORUS_RE = /refr[ãa]o|coro|chorus/i;
// A part with no lyrics (owner 2026-11-11: "um momento de ministração"): its
// name alone between blank lines is a slide with no text — the screens show
// only the background, the Palco the part's name — that is marked like any
// slide. Any other name alone keeps naming the stanzas after it.
export const NO_LYRICS_RE = /^(ministra[çc][ãa]o|instrumental|solo|interl[úu]dio|introdu[çc][ãa]o)(\s+\d+)?$/i;
export const isNoLyrics = (label) => NO_LYRICS_RE.test(String(label || "").trim());

// A lyrics row as sung: no chords, no musicians' note ("// suave").
const sungText = (raw) => stripLine(stripNote(raw));

// -> [{ section, text }]
export function parseChordPro(raw) {
    const lines = String(raw).split(/\r?\n/);
    const sections = [];
    let currentSection = "Verso 1";
    let currentLines = [];
    let inChorus = false;
    let inVerse = false;
    const flush = () => {
        if (currentLines.length > 0) sections.push({ section: currentSection, text: currentLines.join("\n").trim() });
        currentLines = [];
    };
    for (const line of lines) {
        const trimmed = line.trim();
        const directive = trimmed.match(/^\{(\w+):?\s*(.*?)\}$/i);
        if (directive) {
            const key = directive[1].toLowerCase();
            const val = directive[2] || "";
            if (key === "soc" || key === "start_of_chorus") { flush(); currentSection = "Refrão"; inChorus = true; continue; }
            if (key === "eoc" || key === "end_of_chorus") { inChorus = false; flush(); currentSection = "Verso"; continue; }
            if (key === "sov" || key === "start_of_verse") { flush(); currentSection = val ? `Verso ${val}` : "Verso"; inVerse = true; continue; }
            if (key === "eov" || key === "end_of_verse") { inVerse = false; flush(); currentSection = "Verso"; continue; }
            if (key === "c" || key === "comment") { flush(); currentSection = val || "Comentário"; continue; }
            continue; // title, artist, key… are read by songFromText
        }
        if (trimmed === "" && !inChorus && !inVerse && currentLines.length === 0) continue;
        currentLines.push(line.replace(/\[([^\]]+)\]/g, "")); // inline chords [C] [G] out
    }
    flush();
    return sections.filter((s) => s.text);
}

// A line that is only chords ("C   G/B   Am7   F") is dropped from lyrics.
export { isChordLine };

const SECTION_MARKERS = /^\s*\[?\s*(verso|refr[ãa]o|coro|ponte|intro|introdu[çc][ãa]o|outro|solo|pr[ée]-?refr[ãa]o|pr[ée]-?coro|bridge|chorus|verse|interlude|interl[úu]dio|final)\s*\d*\s*\]?\s*[:\-)]?\s*$/i;

// Plain text with optional section markers ("Refrão:", "[Verso 2]"); else
// blocks split by blank lines. -> [{ section, text }]
export function parseChords(raw) {
    if (isChordPro(raw)) return parseChordPro(raw);
    const lines = String(raw).split(/\r?\n/).filter((l) => !isChordLine(l));
    const sections = [];
    let currentSection = null;
    let currentLines = [];
    for (const line of lines) {
        const trimmed = line.trim();
        if (trimmed === "" && currentLines.length === 0) continue;
        if (SECTION_MARKERS.test(trimmed) && trimmed.length < 40) {
            if (currentSection && currentLines.length > 0) sections.push({ section: currentSection, text: currentLines.join("\n").trim() });
            currentSection = trimmed.replace(/^\[|\]$|[:\-)]$/g, "").trim();
            currentLines = [];
        } else {
            currentLines.push(line);
        }
    }
    if (currentSection && currentLines.length > 0) sections.push({ section: currentSection, text: currentLines.join("\n").trim() });
    if (!currentSection && currentLines.length > 0) sections.push({ section: "Verso 1", text: currentLines.join("\n").trim() });
    if (sections.length <= 1) {
        // No sections found: blank lines split the slides.
        return lines.join("\n").split(/\n\s*\n/).filter((b) => b.trim()).map((b, i) => ({ section: `Parte ${i + 1}`, text: b.trim() }));
    }
    // A section longer than a slide splits on its own blank lines.
    return sections.flatMap((s) => s.text.split(/\n\s*\n/).filter((b) => b.trim()).map((b) => ({ section: s.section, text: b.trim() })));
}

const directive = (raw, ...keys) => {
    for (const k of keys) {
        const m = new RegExp(`\\{${k}:\\s*(.*?)\\}`, "i").exec(raw);
        if (m) return m[1].trim();
    }
    return "";
};

// Long stanzas cut into slides of at most n lines (the "Ao importar" preference, Configurações › Bíblia e músicas,
// "Ao importar"); 0 keeps each stanza whole.
export function splitLines(sections, n) {
    if (!n) return sections;
    return sections.flatMap((s) => {
        const lines = s.text.split("\n");
        if (lines.length <= n) return [s];
        const out = [];
        for (let i = 0; i < lines.length; i += n) out.push({ section: s.section, text: lines.slice(i, i + n).join("\n") });
        return out;
    });
}

// A Song row (Song entity: title and lyrics required) from one text.
// name: the file name, the fallback title; lines: see splitLines.
// -> { title, artist, lyrics, slides }
export function songFromText(raw, { name = "", title = "", artist = "", lines = 0 } = {}) {
    const text = String(raw || "").replace(/\r\n/g, "\n").trim();
    const stanzas = parseChords(text);
    const sections = splitLines(stanzas, lines);
    const lyrics = stanzas.map((s) => s.text).join("\n\n");
    const baseName = String(name).replace(/\.[^.]+$/, "").replace(/[_]+/g, " ").trim();
    return {
        title: title || directive(text, "title", "t") || baseName || (lyrics.split("\n")[0] || "Sem título").slice(0, 80),
        artist: artist || directive(text, "artist", "subtitle", "st"),
        ...(directive(text, "copyright") ? { copyright: directive(text, "copyright") } : {}),
        lyrics,
        slides: sections.map((s) => ({ text: s.text, duration: 0, ...(CHORUS_RE.test(s.section) ? { is_chorus: true } : {}) })),
        // The editor redoes the slides with the same split when the lyrics change.
        lines_per_slide: linesLimit(lines),
    };
}

// A song row from outside — a JSON, a .keryx package — as the library reads
// one (DEZ-086): every field in shape (rowShape.js), the title and the lyrics
// as text (a list of stanzas is joined) and the slides with their text, a
// slide written as a plain text included. Slides that say nothing where the
// lyrics do are left out: songSlidesFor makes them again from the lyrics.
const slideText = (v) => (typeof v === "string" || typeof v === "number" ? String(v) : null);
function slideFrom(s) {
    const text = slideText(isPlain(s) ? s.text : s);
    if (text !== null) return isPlain(s) ? { ...s, text } : { text };
    return isPlain(s) && isNoLyrics(s.label) ? { ...s, text: "" } : null;
}
export function cleanSongRow(row) {
    const out = shapeRow("Song", row);
    // No title is an empty one: the editor asks for it (null broke its Salvar).
    out.title = slideText(row.title) ?? "";
    if (Array.isArray(row.lyrics) && row.lyrics.every((v) => typeof v === "string")) out.lyrics = row.lyrics.join("\n\n");
    else if (out.lyrics != null && typeof out.lyrics !== "string") delete out.lyrics;
    if (row.slides != null) {
        const slides = listOf(row.slides).map(slideFrom).filter(Boolean);
        if (slides.some((s) => s.text.trim()) || (slides.length && !out.lyrics)) out.slides = slides;
        else delete out.slides;
    }
    return out;
}

// The file of a song's playback when it is one of a KERYX's media folder, in
// the form a page or the store names it; null = another address, or none.
const MEDIA_FILE = /^(?:keryx-media:\/\/|https?:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?\/media\/)([^/?#]+)$/i;
export const playbackName = (url) => MEDIA_FILE.exec(typeof url === "string" ? url : "")?.[1] ?? null;

// A song that names a file of a media folder, on this computer: the file is
// here (`has(name)`), or the song comes without it and what is the file's (its
// cut, o som ou o vídeo). The marks stay, as when a song's playback is taken
// off: with no file nothing follows them by itself (DEZ-089).
export function playbackHere(row, has) {
    const name = playbackName(row.audio_url);
    if (!name) return row;
    if (has(name)) return { ...row, audio_url: `keryx-media://${name}` };
    const { audio_url: _a, playback_mode: _p, start_at: _s, end_at: _e, end_fade: _f, ...rest } = row;
    return rest;
}

// The JSON the songs page exports ({ songs: [...] } or a bare list): rows
// with a title and lyrics only.
export function songsFromJson(raw) {
    let data;
    try { data = JSON.parse(raw); } catch { throw new Error("Arquivo JSON inválido."); }
    return listOf(Array.isArray(data) ? data : data?.songs).filter(isPlain).map(cleanSongRow)
        .filter((s) => s.title && s.lyrics).map(({ id, created_date, updated_date, created_by_id, ...rest }) => rest);
}

// A file's bytes as text: a BOM says UTF-8 or UTF-16; else UTF-8 when it is
// valid, else the XML declaration's encoding, else Windows-1252 (the old
// Brazilian .txt). A string passes as it is; null = a binary file.
export function decodeSongBytes(raw) {
    if (typeof raw === "string") return raw;
    const bytes = raw instanceof Uint8Array ? raw : new Uint8Array(raw);
    if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) return new TextDecoder("utf-8").decode(bytes.subarray(3));
    if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes.subarray(2));
    if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes.subarray(2));
    if (bytes.subarray(0, 8192).includes(0)) return null; // ProPresenter 7, a database, a zip
    try { return new TextDecoder("utf-8", { fatal: true }).decode(bytes); } catch { /* not UTF-8 */ }
    const head = new TextDecoder("latin1").decode(bytes.subarray(0, 200));
    const declared = /^\s*<\?xml[^>]*encoding=["']([\w-]+)["']/i.exec(head)?.[1];
    try { if (declared) return new TextDecoder(declared).decode(bytes); } catch { /* a label this runtime lacks */ }
    return new TextDecoder("windows-1252").decode(bytes);
}

// What a file is, by its content — never its extension alone: ".pro" is
// ChordPro text and also ProPresenter 7's binary. -> "json" | "openlyrics" |
// "text", or throws the pt-BR reason the import shows next to the file name.
export function sniffSongFile(name, text) {
    if (text === null) {
        if (/\.pro$/i.test(name)) throw new Error("do ProPresenter 7, que o KERYX ainda não lê");
        throw new Error("não é um arquivo de texto");
    }
    const head = text.replace(/^﻿/, "").trimStart();
    if (head.startsWith("<")) {
        if (/<RVPresentationDocument\b/.test(head.slice(0, 4096))) throw new Error("do ProPresenter 6, que o KERYX ainda não lê");
        if (isOpenLyrics(head)) return "openlyrics";
        if (head.startsWith("<?xml") || /^<([\w:]+)[\s\S]*<\/\1>\s*$/.test(head)) throw new Error("XML que não é do OpenLyrics");
    }
    if (/\.json$/i.test(name)) return "json";
    if (/^[[{]/.test(head) && !isChordPro(head)) { try { JSON.parse(head); return "json"; } catch { /* text */ } }
    return "text";
}

// A parsed song (title, artist, lyrics with [Parte] labels and inline
// chords…) as a Song row: its slides from the lyrics, with the Palco's
// chorded twins when there are chords.
export function songRow(parsed, { name = "", lines = 0 } = {}) {
    const n = linesLimit(lines);
    const baseName = String(name).replace(/\.[^.]+$/, "").replace(/[_]+/g, " ").trim();
    return {
        ...parsed,
        title: parsed.title || baseName || "Sem título",
        slides: slidesFromLyrics(parsed.lyrics, { lines: n, chorded: hasInlineChords(parsed.lyrics) }),
        lines_per_slide: n,
    };
}

// Any file the "+ › Do computador" picker accepts: its text or its bytes.
// -> [song rows]; throws the reason a file cannot come in.
export const songsFromFile = (name, raw, opts) => readSongFile(name, raw, opts).rows;

// The same, with the format's name the import shows. -> { format, rows }
export function readSongFile(name, raw, { lines = 0 } = {}) {
    const text = decodeSongBytes(raw);
    const kind = sniffSongFile(name, text);
    if (kind === "json") {
        let data;
        try { data = JSON.parse(text); } catch { throw new Error("Arquivo JSON inválido."); }
        if (isHolyrics(data)) return { format: "Holyrics", rows: parseHolyrics(data).map((s) => songRow(s, { name, lines })) };
        return { format: "KERYX", rows: songsFromJson(text) };
    }
    if (kind === "openlyrics") return { format: "OpenLyrics", rows: parseOpenLyrics(text).map((s) => songRow(s, { name, lines })) };
    const song = songFromText(text, { name, lines });
    return { format: isChordPro(text) ? "ChordPro" : "texto", rows: song.lyrics ? [song] : [] };
}

// -- Importar músicas (ImportSongsDialog) ---------------------------------------

// What the import will do, file by file: one item per song (ok, or
// repeated — already in the library or earlier in this import, by songKey)
// and one per file that gave none (bad, with the reason). files: [{ name,
// format, rows } | { name, error }]. -> { items, counts }
export function importPlan(files, existing = []) {
    const library = new Set(existing.map(songKey));
    const seen = new Set();
    const items = [];
    files.forEach((f, i) => {
        if (f.error || !f.rows?.length) {
            items.push({ key: `${i}`, status: "bad", title: f.name, reason: f.error || "nenhuma letra encontrada", format: f.format || "" });
            return;
        }
        f.rows.forEach((row, j) => {
            const k = songKey(row);
            const where = library.has(k) ? "library" : seen.has(k) ? "import" : "";
            seen.add(k);
            items.push({ key: `${i}:${j}`, status: where ? "repeated" : "ok", where, title: row.title, row, format: f.format, file: f.name });
        });
    });
    const counts = { ok: 0, repeated: 0, bad: 0 };
    for (const it of items) counts[it.status] += 1;
    return { items, counts };
}

// The rows that go in: every ready one, and a repeated one when the
// operator does not skip them or asked for that one ("Importar mesmo assim").
export const importedItems = (items, { skip = true, forced = new Set() } = {}) =>
    items.filter((it) => it.status === "ok" || (it.status === "repeated" && (!skip || forced.has(it.key))));

// A row's second line and its size, as the list shows them.
export function importRowMeta(item) {
    if (item.status === "bad") return item.reason;
    if (item.status === "repeated") return item.where === "library" ? "parece repetida · já está na biblioteca" : "parece repetida · já está nesta importação";
    const { row } = item;
    return [row.artist, row.song_key && `Tom ${row.song_key}`].filter(Boolean).join(" · ");
}
export function importRowSize(row) {
    const slides = listOf(row?.slides);
    const n = slides.length;
    const chords = slides.some((s) => s?.chorded) ? " · com cifra" : "";
    return n ? `${n} ${n === 1 ? "slide" : "slides"}${chords}` : "";
}

// The band over the list: "15 arquivos de Músicas OpenLP · OpenLyrics, ChordPro".
export function importSource(files, folder = "") {
    const n = files.length;
    const formats = [...new Set(files.map((f) => f.format).filter(Boolean))];
    return `${n} ${n === 1 ? "arquivo" : "arquivos"}${folder ? ` de ${folder}` : ""}${formats.length ? ` · ${formats.join(", ")}` : ""}`;
}

// "11 prontas · 2 repetidas · 2 não deram"
export function importCounts({ ok, repeated, bad }) {
    return [
        ok && `${ok} ${ok === 1 ? "pronta" : "prontas"}`,
        repeated && `${repeated} ${repeated === 1 ? "repetida" : "repetidas"}`,
        bad && `${bad} ${bad === 1 ? "não deu" : "não deram"}`,
    ].filter(Boolean).join(" · ");
}

// Songs already in the library (or earlier in the same import) stay out:
// the same title and lyrics, as Sincronização compares them (songKey).
// -> { fresh, repeated }
export function splitRepeated(rows, existing = []) {
    const seen = new Set(existing.map(songKey));
    const fresh = [];
    const repeated = [];
    for (const row of rows) {
        const key = songKey(row);
        if (seen.has(key)) repeated.push(row);
        else { seen.add(key); fresh.push(row); }
    }
    return { fresh, repeated };
}

// The toast after an import. bad: ["nome (motivo)"].
export function importSummary({ made = 0, repeated = 0, bad = [] }) {
    if (!made && !repeated) return `Nenhuma letra encontrada${bad.length ? ` · não deu: ${bad.join(", ")}` : ""}.`;
    const parts = [];
    if (made) parts.push(`${made} ${made === 1 ? "música importada" : "músicas importadas"}`);
    if (repeated) parts.push(`${repeated} ${repeated === 1 ? "já estava na biblioteca e ficou de fora" : "já estavam na biblioteca e ficaram de fora"}`);
    if (bad.length) parts.push(`não deu: ${bad.join(", ")}`);
    const text = `${parts.join(" · ")}.`;
    return text[0].toUpperCase() + text.slice(1);
}

// -- The song editor -------------------------------------------------------------

// A song's limit of lines per slide (Song.lines_per_slide, the import
// preference): 0 = one stanza per slide, else 1 to 12.
export const MAX_LINES = 12;
export const linesLimit = (n) => { const v = Math.round(Number(n)); return Number.isFinite(v) && v > 0 ? Math.min(MAX_LINES, v) : 0; };

// The editor's live split of the lyrics into slides: stanzas are separated
// by a blank line; a stanza that starts with "[Label]" names itself and the
// stanzas after it until the next label (chorus labels mark is_chorus);
// lines > 0 cuts long stanzas. -> [{ text, label, is_chorus? }]
// With { chorded: true } each slide also carries `chorded`: the same rows
// with their inline chords and the musicians' notes, for the Palco (same
// cuts as the text). Chords-only rows ("[G] [D]") leave both. A note alone
// on a row ("// suave", owner 2026-11-26) rides in `chorded` above the sung
// row after it (at a stanza's end, after its last row; alone between blank
// lines, on the next stanza's first row), so the twin may have more rows
// than the text; a note after a row ("… // 2x") stays on that row.
export function slidesFromLyrics(lyrics, { lines = 0, chorded = false } = {}) {
    const out = [];
    let label = "";
    let notes = [];
    String(lyrics || "").replace(/\r/g, "").split(/\n\s*\n/).forEach((block) => {
        let rows = block.split("\n").map((l) => l.replace(/\s+$/, "")).filter((l) => l.trim());
        if (!rows.length) return;
        while (rows.length && isNoteLine(rows[0])) { notes.push(rows[0].trim()); rows = rows.slice(1); }
        const m = rows.length ? /^\s*\[(.+?)\]\s*$/.exec(rows[0]) : null;
        if (m && !hasInlineChords(rows[0])) { label = m[1].trim(); rows = rows.slice(1); }
        const pairs = [];
        for (const raw of rows) {
            const text = sungText(raw).replace(/\s+$/, "");
            if (text.trim()) { pairs.push({ raw: [...notes, raw].join("\n"), text }); notes = []; }
            else if (isNoteLine(raw)) notes.push(raw.trim());
        }
        if (pairs.length && notes.length) { pairs[pairs.length - 1].raw += `\n${notes.join("\n")}`; notes = []; }
        if (!pairs.length) {
            // A part with no lyrics alone: its own empty slide (its notes
            // with it); the stanzas after it carry no label of its.
            if (m && isNoLyrics(label)) {
                out.push({ text: "", label, ...(chorded ? { chorded: notes.join("\n") } : {}) });
                label = "";
                notes = [];
            }
            return;
        }
        const chunks = [];
        if (lines > 0) for (let i = 0; i < pairs.length; i += lines) chunks.push(pairs.slice(i, i + lines));
        else chunks.push(pairs);
        for (const chunk of chunks) {
            out.push({
                text: chunk.map((p) => p.text).join("\n"), label,
                ...(CHORUS_RE.test(label) ? { is_chorus: true } : {}),
                ...(chorded ? { chorded: chunk.map((p) => p.raw).join("\n") } : {}),
            });
        }
    });
    // Notes after the last stanza: under its last row.
    const last = out[out.length - 1];
    if (chorded && notes.length && last) last.chorded = [last.chorded, ...notes].filter(Boolean).join("\n");
    return out;
}

// The sung lines of the lyrics, in order, as the slides show them (no
// [Label] row, no chords-only row, no blank line, chords stripped): what
// Marcar os tempos marks one by one (owner 2026-11-10). -> [{ text, label }]
export const sungLines = (lyrics) => slidesFromLyrics(lyrics, { lines: 1 }).map(({ text, label }) => ({ text, label }));

// Parts with no lyrics put into the lyrics (owner 2026-11-14: Marcar os
// tempos inserts a Ministração or an Instrumental between slides, keeping
// every time): each { before, label } goes alone between blank lines right
// before sung line `before` (sungLines' index; the count of lines puts it
// at the end). Between two stanzas it is a block of its own; inside one it
// cuts the stanza there. The lines after a part lose the label they took
// from above (slidesFromLyrics resets it), so they get it back as their own
// "[Label]" heading. -> the new lyrics.
export function insertParts(lyrics, parts = []) {
    const want = (parts || []).filter((p) => Number.isInteger(p?.before) && p.before >= 0 && String(p.label || "").trim());
    if (!want.length) return String(lyrics || "");
    const partBlock = (p) => `[${String(p.label).trim()}]`;
    const at = (j) => want.filter((p) => p.before === j);
    const out = [];
    let label = "";
    let j = 0;
    String(lyrics || "").replace(/\r/g, "").split(/\n\s*\n/).forEach((block) => {
        let rows = block.split("\n").map((l) => l.replace(/\s+$/, "")).filter((l) => l.trim());
        if (!rows.length) return;
        const m = /^\s*\[(.+?)\]\s*$/.exec(rows[0]);
        let head = null;
        if (m && !hasInlineChords(rows[0])) { head = rows[0]; label = m[1].trim(); rows = rows.slice(1); }
        const sung = rows.map((r, i) => (sungText(r).trim() ? i : -1)).filter((i) => i >= 0);
        if (!sung.length) {
            if (head && isNoLyrics(label)) {
                // A part already there: one slot of its own.
                for (const p of at(j)) out.push(partBlock(p));
                j += 1;
                label = "";
            }
            out.push([head, ...rows].filter(Boolean).join("\n"));
            return;
        }
        // Cut the stanza before each sung line that has parts to go before it.
        let piece = head ? [head] : [];
        let from = 0;
        let pieceLabel = label;
        sung.forEach((ri, s) => {
            const here = at(j + s);
            if (here.length) {
                // Chords-only and note rows right above the line go with it.
                let cut = ri;
                while (cut > from && !sungText(rows[cut - 1]).trim() && !(/^\s*\[(.+?)\]\s*$/.test(rows[cut - 1]) && !hasInlineChords(rows[cut - 1]))) cut--;
                // What comes before the part, only when it holds a sung line
                // (a stanza's own heading alone goes with the rest, below).
                const before = rows.slice(from, cut);
                piece.push(...before);
                if (before.some((r) => sungText(r).trim())) out.push(piece.join("\n"));
                for (const p of here) out.push(partBlock(p));
                // After a part the label is gone: the rest names itself again.
                piece = pieceLabel && !isNoLyrics(pieceLabel) ? [`[${pieceLabel}]`] : [];
                from = cut;
            }
        });
        piece.push(...rows.slice(from));
        out.push(piece.join("\n"));
        j += sung.length;
    });
    for (const p of want.filter((x) => x.before >= j)) out.push(partBlock(p));
    return out.join("\n\n");
}

// Saved slides from before the editor kept their chorded twins (chords
// in the lyrics, none in the slides): the twins from the lyrics, when the
// lyrics still split into exactly those slides; else the slides as saved.
function withChordedTwins(song, saved) {
    if (saved.some((s) => s?.chorded) || !hasMarks(song.lyrics || "")) return saved;
    const live = slidesFromLyrics(song.lyrics, { lines: linesLimit(song.lines_per_slide), chorded: true });
    const same = live.length === saved.length && live.every((s, i) => s.text === stripChords(String(saved[i]?.text || "")));
    return same ? saved.map((s, i) => ({ ...s, chorded: live[i].chorded })) : saved;
}

// Lyrics with what only the musicians see: inline chords or notes.
const hasMarks = (text) => hasInlineChords(text) || hasNotes(text);

// A song's slides as they go on air, with the Palco's chorded twins when the
// lyrics carry inline chords or notes: saved slides win (their `chorded` twin
// too, saved by the editor); else the lyrics split as the song asks
// (lines_per_slide); else one stanza per slide. Every slide text is stripped
// here, whatever wrote it — the projector never shows a chord or a note.
export function songSlidesFor(song) {
    let base;
    const saved = listOf(song.slides).filter(Boolean);
    if (saved.length) base = withChordedTwins(song, saved);
    else if (linesLimit(song.lines_per_slide)) base = slidesFromLyrics(song.lyrics || "", { lines: linesLimit(song.lines_per_slide), chorded: true });
    else if (hasMarks(song.lyrics || "")) base = slidesFromLyrics(song.lyrics || "", { chorded: true });
    // A song never saved in the editor with [Parte] lines: the editor's own
    // split (labels, a part with no lyrics), not generateSlides, which showed
    // "[Refrão]" as a line (2026-11-11).
    else if (/^\s*\[[^\]]+\]\s*$/m.test(song.lyrics || "")) base = slidesFromLyrics(song.lyrics || "");
    else base = generateSlides(song.lyrics || "");
    const texts = base.map((s) => String(s.chorded ?? s.text ?? ""));
    const chordedSlides = texts.some((t) => hasMarks(t)) ? texts : null;
    return {
        slides: base.map(({ chorded: _c, ...rest }) => ({ ...rest, text: stripChords(String(rest.text || "")) })),
        chordedSlides,
    };
}

// The lyrics rewritten so the text reads like the slides (owner request
// 2026-10-11; removed 2026-10-14, back 2026-11-10: the owner wants 2/4
// linhas to show in the text field, knowing Estrofe cannot join the
// stanzas again): each stanza cut into blocks of `lines` rows separated by
// a blank line, a "[Label]" row kept on its first block. lines 0 returns
// the text untouched: merged stanzas cannot be rebuilt.
export function reflowLyrics(lyrics, lines = 0) {
    if (!(lines > 0)) return String(lyrics || "");
    const out = [];
    String(lyrics || "").replace(/\r/g, "").split(/\n\s*\n/).forEach((block) => {
        let rows = block.split("\n").map((l) => l.replace(/\s+$/, "")).filter((l) => l.trim());
        if (!rows.length) return;
        let head = null;
        if (/^\s*\[(.+?)\]\s*$/.test(rows[0]) && !hasInlineChords(rows[0])) { head = rows[0].trim(); rows = rows.slice(1); }
        if (!rows.length) { out.push(head); return; }
        // Only sung rows count toward the block size; a chords-only row
        // ("[G] [D]") or a note ("// suave") rides with the row after it,
        // never a slide of its own.
        const groups = [];
        let lead = [];
        for (const raw of rows) {
            if (!sungText(raw).trim()) { lead.push(raw); continue; }
            groups.push([...lead, raw]);
            lead = [];
        }
        if (lead.length) (groups[groups.length - 1] || groups[0] || (groups.push([]) && groups[0])).push(...lead);
        if (!groups.length) { out.push([head, ...rows].filter(Boolean).join("\n")); return; }
        for (let i = 0; i < groups.length; i += lines) {
            const chunk = groups.slice(i, i + lines).flat().join("\n");
            out.push(i === 0 && head ? head + "\n" + chunk : chunk);
        }
    });
    return out.join("\n\n");
}

// Lyric timing (the song's video): each slide's start in seconds, the
// duration up to the next start (the last one to the end of the video).
// starts: [seconds | null] by slide index. Slides without a start keep theirs.
export function withTimings(slides, starts, total = null) {
    const marked = slides.map((s, i) => (Number.isFinite(starts?.[i]) ? starts[i] : null));
    return slides.map((s, i) => {
        const start = marked[i];
        if (start === null) return s;
        const next = marked.slice(i + 1).find((x) => x !== null);
        const end = next ?? (Number.isFinite(total) ? total : null);
        return { ...s, start: Math.round(start * 100) / 100, ...(end !== null ? { duration: Math.max(0, Math.round((end - start) * 100) / 100) } : {}) };
    });
}

// Timed lyrics (LRC, LRCLIB's syncedLyrics; Rodada P12): [{ t, text }] in
// time order. "[mm:ss.xx]" stamps (several on one line repeat it), the
// [offset:±ms] tag applied (+ = the lyrics earlier), the other tags and the
// empty lines left out.
export function parseLrc(lrc) {
    let offset = 0;
    const out = [];
    for (const raw of String(lrc || "").split(/\r?\n/)) {
        let rest = raw.trim();
        const off = /^\[offset:\s*([+-]?\d+)\s*\]/i.exec(rest);
        if (off) { offset = Number(off[1]) / 1000; continue; }
        const stamps = [];
        for (let m; (m = /^\[(\d+):(\d{1,2}(?:[.:]\d+)?)\]/.exec(rest)); rest = rest.slice(m[0].length).trimStart()) {
            stamps.push(Number(m[1]) * 60 + Number(m[2].replace(":", ".")));
        }
        if (!stamps.length || !rest.trim()) continue;
        for (const t of stamps) out.push({ t, text: rest.trim() });
    }
    return out
        .map(({ t, text }) => ({ t: Math.round(Math.max(0, t - offset) * 100) / 100, text }))
        .sort((a, b) => a.t - b.t);
}

// A line as the matching sees it: no chords, accents, case or punctuation.
export const lineKey = (s) => stripChords(String(s || "")).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ").trim();
// The same line, give or take its end (one of them cut short) or a word
// spelled otherwise ("ó" / "oh"): three words in four the same.
function sameLine(a, b) {
    if (a === b || (Math.min(a.length, b.length) >= 8 && (a.startsWith(b) || b.startsWith(a)))) return true;
    const wa = a.split(" ");
    const wb = b.split(" ");
    const most = Math.max(wa.length, wb.length);
    if (most < 3) return false;
    const left = [...wb];
    const common = wa.filter((w) => { const i = left.indexOf(w); if (i < 0) return false; left.splice(i, 1); return true; }).length;
    return common / most >= 0.75;
}

// The marks a recording's timed lines give the slides (songFromText cut
// them): one entry per slide, seconds or null, for withTimings. The slides
// are walked in order against the lines, each slide taking the time of its
// first line (or of its second, when the first is not found); a slide not
// found within `window` lines from where the last one ended stays unmarked
// (the follow shares its gap, lyricSync.js followStarts), so a chorus the
// recording repeats never pulls the slides ahead.
export function lrcMarks(slides, lrc, { window = 12 } = {}) {
    const lines = (Array.isArray(lrc) ? lrc : parseLrc(lrc)).map((l) => ({ t: l.t, k: lineKey(l.text) })).filter((l) => l.k);
    let j = 0;
    return (slides || []).map((s) => {
        const own = String(s?.text || "").split("\n").map(lineKey).filter(Boolean);
        for (let k = j; k < Math.min(lines.length, j + window); k++) {
            for (let m = 0; m < Math.min(own.length, 2); m++) {
                if (!sameLine(lines[k].k, own[m])) continue;
                const first = m && k - 1 >= j ? k - 1 : k;
                j = k + 1;
                for (let n = m + 1; n < own.length && j < lines.length && sameLine(lines[j].k, own[n]); n++) j++;
                return lines[first].t;
            }
        }
        return null;
    });
}

// "m:ss" or seconds -> seconds (null when empty or unreadable).
export function parseDuration(text) {
    const t = String(text ?? "").trim();
    if (!t) return null;
    const m = /^(\d+):([0-5]?\d)$/.exec(t);
    if (m) return Number(m[1]) * 60 + Number(m[2]);
    return /^\d+$/.test(t) ? Number(t) : null;
}
export const formatDuration = (s) => (Number.isFinite(s) && s > 0 ? `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}` : "");
