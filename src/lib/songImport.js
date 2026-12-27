// Songs from text: cifra/ChordPro and plain lyrics files from the computer,
// lyrics pasted or brought from the web. Pure (no React, no I/O), so node
// --test checks it; the console's "+ › Letras" and ChordImporter use it.
import { stripChords, hasInlineChords, isNoteLine, noteOf, hasNotes, notesOnly, sungRow } from "./chords.js";
import { CHORUS_RE, isNoLyrics, sungText, readBlocks, blocksBefore, hasParts, withoutPartRows } from "./songParts.js";
import { generateSlides } from "../utils/songSections.js";
import { isOpenLyrics, parseOpenLyrics } from "./songFormats/openlyrics.js";
import { isHolyrics, parseHolyrics } from "./songFormats/holyrics.js";
import { isChordPro, parseSongText } from "./songFormats/text.js";
import { songKey } from "../../shared/syncDuplicates.mjs";
import { isPlain, listOf, shapeRow } from "./rowShape.js";

export { NO_LYRICS_RE, isNoLyrics } from "./songParts.js";

export { isChordLine } from "./chords.js";
export { isChordPro } from "./songFormats/text.js";

// The words of a cifra for the editor's "Só a letra": each stanza with the
// name of its part ("" = none), no chords, the musicians' notes where they
// were (parseSongText). A part with no lyrics ([Solo]) has no text.
// -> [{ section, text }]
export const parseChords = (raw, known) => slidesFromLyrics(parseSongText(raw, known).lyrics, { chorded: true })
    .map((s) => ({ section: s.label, text: notesOnly(s.chorded) }));

// A Song row (Song entity: title and lyrics required) from one text: a
// file, a lyric from the web. name: the file name, the title when the text
// gives none; lines: the "Ao importar" preference (Configurações › Bíblia e
// músicas), 0 keeps each stanza whole. -> { title, artist, lyrics, slides, … }
export function songFromText(raw, { name = "", title = "", artist = "", lines = 0 } = {}) {
    const known = title || fileTitle(name);
    const parsed = parseSongText(raw, { title: known, artist });
    const row = songRow({
        ...parsed,
        title: title || parsed.title || known,
        artist: artist || parsed.artist,
    }, { lines });
    const first = row.slides.find((s) => s.text)?.text.split("\n")[0];
    return parsed.title || known || !first ? row : { ...row, title: first.slice(0, 80) };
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

const fileTitle = (name) => String(name).replace(/\.[^.]+$/, "").replace(/[_]+/g, " ").trim();

// A parsed song (title, artist, lyrics with [Parte] labels and inline
// chords…) as a Song row: its slides from the lyrics, with the Palco's
// chorded twins when there are chords.
export function songRow(parsed, { name = "", lines = 0 } = {}) {
    const n = linesLimit(lines);
    return {
        ...parsed,
        title: parsed.title || fileTitle(name) || "Sem título",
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
    return { format: isChordPro(text) ? "ChordPro" : "texto", rows: song.slides.length ? [song] : [] };
}

// -- Importar músicas (ImportSongsDialog) ---------------------------------------

// The rows of a lyric that are only a musicians' note ("// suave"), or whose
// note closes a mark opened after the first words ("Santo //é o Senhor//"):
// the import says how many (owner 2026-12-22, DEZ-312), for a printed lyric
// may have written // for something else and those never reach the projector.
export const noteRows = (lyrics) => String(lyrics || "").split(/\r?\n/).filter((row) => /[^\s:]\/\//.test(noteOf(row)) || (isNoteLine(row) && noteOf(row))).length;
export const noteRowsSay = (n) => (n ? `${n} ${n === 1 ? "linha virou" : "linhas viraram"} anotação` : "");

// What the import will do, file by file: one item per song (ok, or
// repeated — already in the library or earlier in this import, by songKey)
// and one per file that gave none (bad, with the reason). files: [{ name,
// format, rows } | { name, error }]. A row's `check` (holyrics.js: a repeat
// to look at) and its note rows (`notes`; not KERYX's own export, where they
// were notes already) go on the item, never into the library.
// -> { items, counts }
export function importPlan(files, existing = []) {
    const library = new Set(existing.map(songKey));
    const seen = new Set();
    const items = [];
    files.forEach((f, i) => {
        if (f.error || !f.rows?.length) {
            items.push({ key: `${i}`, status: "bad", title: f.name, reason: f.error || "nenhuma letra encontrada", format: f.format || "" });
            return;
        }
        f.rows.forEach(({ check, ...row }, j) => {
            const k = songKey(row);
            const where = library.has(k) ? "library" : seen.has(k) ? "import" : "";
            seen.add(k);
            const notes = f.format === "KERYX" ? 0 : noteRows(row.lyrics);
            items.push({ key: `${i}:${j}`, status: where ? "repeated" : "ok", where, title: row.title, row, format: f.format, file: f.name, ...(check ? { check } : {}), ...(notes ? { notes } : {}) });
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
    return [noteRowsSay(item.notes), row.artist, row.song_key && `Tom ${row.song_key}`].filter(Boolean).join(" · ");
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

// The toast after an import. bad: ["nome (motivo)"]; check: the titles whose
// repeated part KERYX could not be sure of; notes: their rows that are notes.
export function importSummary({ made = 0, repeated = 0, bad = [], check = [], notes = 0 }) {
    if (!made && !repeated) return `Nenhuma letra encontrada${bad.length ? ` · não deu: ${bad.join(", ")}` : ""}.`;
    const parts = [];
    if (made) parts.push(`${made} ${made === 1 ? "música importada" : "músicas importadas"}`);
    if (repeated) parts.push(`${repeated} ${repeated === 1 ? "já estava na biblioteca e ficou de fora" : "já estavam na biblioteca e ficaram de fora"}`);
    if (made && notes) parts.push(noteRowsSay(notes));
    if (made && check.length) parts.push(`confira as partes repetidas de ${check.slice(0, 3).join(", ")}${check.length > 3 ? ` e mais ${check.length - 3}` : ""}`);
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
// by a blank line or by a part's name (readBlocks, songParts.js); a "[Label]"
// row names the rows after it and the stanzas after them until the next label
// (chorus labels mark is_chorus); lines > 0 cuts long stanzas.
// -> [{ text, label, is_chorus? }]
// With { chorded: true } each slide also carries `chorded`: the same rows
// with their inline chords and the musicians' notes, for the Palco (same
// cuts as the text). Chords-only rows ("[G] [D]") leave both. A note alone
// on a row ("// suave", owner 2026-11-26) rides in `chorded` above the sung
// row after it (at a stanza's end, after its last row; alone between blank
// lines, on the next stanza's first row), so the twin may have more rows
// than the text; a note after a row ("… // 2x") stays on that row.
export function slidesFromLyrics(lyrics, opts) { return slidesOf(readBlocks(lyrics), opts); }

// The slides a song saved by 0.2.38 or older has of these lyrics, its names
// already out of the text (withoutPartRows): cut where they were cut then.
export function slidesBefore(lyrics, opts) { return withoutPartRows({ slides: slidesOf(blocksBefore(readBlocks(lyrics)), opts) }).slides; }

function slidesOf(blocks, { lines = 0, chorded = false } = {}) {
    const out = [];
    let label = "";
    let notes = [];
    blocks.forEach(({ notes: above, head, name, rows }) => {
        notes.push(...above.map((n) => n.trim()));
        if (head) label = name;
        const pairs = [];
        for (const raw of rows) {
            const text = sungText(raw).replace(/\s+$/, "");
            if (text.trim()) { pairs.push({ raw: [...notes, sungRow(raw)].join("\n"), text }); notes = []; }
            else if (isNoteLine(raw)) notes.push(raw.trim());
        }
        if (pairs.length && notes.length) { pairs[pairs.length - 1].raw += `\n${notes.join("\n")}`; notes = []; }
        if (!pairs.length) {
            // A part with no lyrics alone: its own empty slide (its notes
            // with it); the stanzas after it carry no label of its.
            if (head && isNoLyrics(label)) {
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
// cuts the stanza there. A stanza keeps its own name and the notes above it;
// lines that took their label from above lose it after a part
// (slidesFromLyrics resets it), so they get it back as their own "[Label]"
// heading. -> the new lyrics.
export function insertParts(lyrics, parts = []) {
    const want = (parts || []).filter((p) => Number.isInteger(p?.before) && p.before >= 0 && String(p.label || "").trim());
    if (!want.length) return String(lyrics || "");
    const partBlock = (p) => `[${String(p.label).trim()}]`;
    const at = (j) => want.filter((p) => p.before === j);
    const out = [];
    // Notes alone between blank lines are the next stanza's: a part put
    // before it goes above them.
    let held = [];
    let label = "";
    let j = 0;
    readBlocks(lyrics).forEach(({ notes, head, name, rows }) => {
        if (!head && !rows.length) { held.push(notes.join("\n")); return; }
        if (head) label = name;
        const sung = rows.map((r, i) => (sungText(r).trim() ? i : -1)).filter((i) => i >= 0);
        // A part already there is one slot of its own; a name alone, none.
        const slots = sung.length || (head && isNoLyrics(label) ? 1 : 0);
        const first = slots ? at(j) : [];
        for (const p of first) out.push(partBlock(p));
        out.push(...held);
        held = [];
        // After a part the label is gone: what took it from above names itself.
        let piece = [...notes, ...(head ? [head] : first.length && sung.length && label ? [`[${label}]`] : [])];
        let from = 0;
        // Cut the stanza before each sung line that has parts to go before it.
        sung.forEach((ri, s) => {
            const here = s ? at(j + s) : [];
            if (!here.length) return;
            // Chords-only and note rows right above the line go with it.
            let cut = ri;
            while (!sungText(rows[cut - 1]).trim()) cut--;
            out.push([...piece, ...rows.slice(from, cut)].join("\n"));
            for (const p of here) out.push(partBlock(p));
            piece = label ? [`[${label}]`] : [];
            from = cut;
        });
        out.push([...piece, ...rows.slice(from)].join("\n"));
        j += slots;
        if (slots && !sung.length) label = "";
    });
    const end = want.filter((x) => x.before >= j);
    // The notes after the last stanza are its own ("//5x"): they stay under it.
    if (end.length && held.length && out.length) out.push([out.pop(), ...held.splice(0)].join("\n"));
    for (const p of end) out.push(partBlock(p));
    out.push(...held);
    return out.join("\n\n");
}

// Saved slides from before the editor kept their chorded twins (chords
// in the lyrics, none in the slides): the twins from the lyrics, when the
// lyrics still split into exactly those slides, today or as they were split
// when it was saved; else the slides as saved.
function withChordedTwins(song, saved) {
    if (saved.some((s) => s?.chorded) || !hasMarks(song.lyrics || "")) return saved;
    for (const split of [slidesFromLyrics, slidesBefore]) {
        const live = split(song.lyrics, { lines: linesLimit(song.lines_per_slide), chorded: true });
        const same = live.length === saved.length && live.every((s, i) => s.text === stripChords(String(saved[i]?.text || "")));
        if (same) return saved.map((s, i) => ({ ...s, chorded: live[i].chorded }));
    }
    return saved;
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
    // The names left as rows of old saved slides come out first (songParts.js).
    const saved = listOf(withoutPartRows(song).slides).filter(Boolean);
    if (saved.length) base = withChordedTwins(song, saved);
    else if (linesLimit(song.lines_per_slide)) base = slidesFromLyrics(song.lyrics || "", { lines: linesLimit(song.lines_per_slide), chorded: true });
    else if (hasMarks(song.lyrics || "")) base = slidesFromLyrics(song.lyrics || "", { chorded: true });
    // A song never saved in the editor with [Parte] lines: the editor's own
    // split (labels, a part with no lyrics), not generateSlides, which showed
    // "[Refrão]" as a line (2026-11-11).
    else if (hasParts(song.lyrics)) base = slidesFromLyrics(song.lyrics || "");
    else base = generateSlides(song.lyrics || "");
    const texts = base.map((s) => String(s.chorded ?? s.text ?? "").split("\n").map(sungRow).join("\n"));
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
    readBlocks(lyrics).forEach(({ notes, head, rows }) => {
        // The notes above the name and the name go with the first block.
        const top = [...notes, ...(head ? [head.trim()] : [])];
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
        if (!groups.length) { out.push(top.join("\n")); return; }
        for (let i = 0; i < groups.length; i += lines) {
            out.push([...(i ? [] : top), ...groups.slice(i, i + lines).flat()].join("\n"));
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
export function sameLine(a, b) {
    if (a === b || (Math.min(a.length, b.length) >= 8 && (a.startsWith(b) || b.startsWith(a)))) return true;
    const wa = a.split(" ");
    const wb = b.split(" ");
    const most = Math.max(wa.length, wb.length);
    if (most < 3 || Math.min(wa.length, wb.length) / most < 0.75) return false;
    const left = [...wb];
    const common = wa.filter((w) => { const i = left.indexOf(w); if (i < 0) return false; left.splice(i, 1); return true; }).length;
    return common / most >= 0.75;
}

// The marks a recording's timed lines give the slides (songFromText cut
// them; or one entry per sung line): seconds or null, for withTimings. The
// lines of both are matched in order, as many as there can be, the earliest
// of the recording on a tie: a chorus the recording repeats never pulls the
// slides ahead, and one the lyrics repeat once more than it stays unmarked
// (the follow shares its gap, lyricSync.js followStarts) — it took the last
// chorus's time before, and what is sung between them had none (audit
// 2026-12-22, DEZ-308). A slide takes the time of its first line, or of the
// line before its second one when the first is spelled otherwise.
export function lrcMarks(slides, lrc) {
    const lines = (Array.isArray(lrc) ? lrc : parseLrc(lrc)).map((l) => ({ t: l.t, k: lineKey(l.text) })).filter((l) => l.k);
    const own = (slides || []).map((s) => String(s?.text || "").split("\n").map(lineKey).filter(Boolean));
    const all = own.flat();
    const n = all.length;
    const m = lines.length;
    const same = all.map((k) => lines.map((l) => sameLine(l.k, k)));
    const len = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) len[i][j] = Math.max(len[i + 1][j], len[i][j + 1], same[i][j] ? len[i + 1][j + 1] + 1 : 0);
    const at = Array(n).fill(-1); // each line's place in the recording
    for (let i = 0, j = 0; i < n && j < m;) {
        if (same[i][j] && len[i][j] === len[i + 1][j + 1] + 1) at[i++] = j++;
        else if (len[i][j + 1] === len[i][j]) j += 1;
        else i += 1;
    }
    let i = 0;
    let used = -1; // the recording's last line taken
    return own.map((texts) => {
        const mine = at.slice(i, (i += texts.length));
        const second = mine[0] === -1 && mine[1] >= 0;
        const k = second && mine[1] - 1 > used ? mine[1] - 1 : second ? mine[1] : mine[0] ?? -1;
        used = Math.max(used, ...mine);
        return k >= 0 ? lines[k].t : null;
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
