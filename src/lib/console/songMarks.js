// A song's marks, in and out of Marcar os tempos (SyncView.jsx), for both of
// its hosts: the Editor de música (a draft; its Salvar keeps them) and Editar
// vídeo (MediaEditor.jsx, owner 2026-12-07: the file's window, which saves
// the marks straight on the song). One rule for both, so a song marked from
// either reads the same. Pure, tested (songMarks.test.mjs). Console only.
import { slidesFromLyrics, linesLimit, insertParts, reflowLyrics, sungLines } from "../songImport.js";
import { namedRow } from "../songParts.js";
import { readSaved } from "./songRepeats.js";
import { fitMarks, startsFromLines, savedMarks, linesFromStarts, slideFirstLines, lineCount, remapMarks, sungKeys, rowKeys, sameTime } from "./lyricSync.js";
import { timedSlides, slidesToSave } from "./slideEdit.js";
import { stripLine, stripNote } from "../chords.js";
import { songRevision } from "./songRevision.js";
import { listOf } from "../rowShape.js";

const unCR = (s) => String(s ?? "").replace(/\r\n?/g, "\n");
const isMark = (v) => Number.isFinite(v);

// Whether the slides read the lyrics line for line (by the words: chords,
// case and accents aside): the marks, by the rows of the slides, are then the
// marks of the sung lines. Not so for a letter imported with its "// nota"
// rows inside the slides, nor for one whose first stanza the import had lost,
// even when an empty part makes them as many.
export const readsLyrics = (slides, lyrics) => {
    const keys = sungKeys(unCR(lyrics));
    const rows = rowKeys(slides);
    return rows.length === keys.length && rows.every((row, i) => row === keys[i]);
};

const splitOf = (song) => slidesFromLyrics(unCR(song?.lyrics), { lines: linesLimit(song?.lines_per_slide), chorded: true });
const rowsOf = (slides) => slides.flatMap((s) => String(s?.text ?? "").split("\n"));

// A song saved when a part's name was a sung line, whose slides without the
// names do not count the lines its lyrics do: "[Intro] G  D" was a slide of
// its own, a "[Solo]" right under a stanza is one now. Its marks by number
// would sit on another line, so it is read again from the lyrics, each mark
// with its line -> { slides, marks }; null when its slides stay as they are
// (they agree, they go by Por tempo, or were made apart from the lyrics).
function readAgain(song) {
    const saved = song?.slides || [];
    if (!saved.length || song.follow_mode === "time") return null;
    const lines = sungLines(unCR(song.lyrics));
    if (readsLyrics(readSaved(song).slides, song.lyrics)) return null;
    const rows = rowsOf(saved);
    const own = savedMarks(saved, song.line_starts);
    const times = own.length === rows.length ? own : linesFromStarts(saved, saved.map((s) => s?.start));
    const marks = lines.map(() => null);
    let at = 0;
    let held = null;
    for (const [i, row] of rows.entries()) {
        const time = isMark(times[i]) ? times[i] : held;
        const name = namedRow(row)?.name;
        const line = lines[at];
        if (line && (name ? !line.text && line.label === name : line.text === row.trimEnd())) { marks[at] = time; at += 1; held = null; }
        else if (name || !row.trim()) held = time; // no line of its own: the next one takes its time
        else return null;
    }
    return at === lines.length ? { slides: splitOf(song), marks } : null;
}

// The slides a saved song has: its own (a part's name saved as a row of one
// out, readSaved), else the lyrics split as it asks.
export const songBase = (song) => ((song?.slides || []).length
    ? readAgain(song)?.slides || readSaved(song).slides
    : splitOf(song));

// One time per sung line: Song.line_starts, else the per-slide marks on each
// slide's first line (savedMarks: also where the two no longer agree), both
// without the rows a part's name left in the slides.
export function lineMarksOf(song) {
    const again = readAgain(song);
    if (again) return again.marks;
    const { slides, line_starts: lines } = readSaved(song) || {};
    return savedMarks(slides, lines);
}

// Whether the Editor de música opens it on the lyrics split now, not on its
// saved slides: it has none, or they are read again (songToEdit, songDraft.js).
export const splitsAgain = (song) => !(song?.slides || []).length || Boolean(readAgain(song));

// Values kept by the ROWS of these slides, put on the sung lines of the
// lyrics by their text (audit 2026-12-22, DEZ-306: the first word changed in
// the editor moved every time to another slide). One on a heading or a note
// row goes to the sung row after it, in its own slide. -> one per sung line.
export function rowsToLines(slides, lyrics, byRow) {
    const blocks = [];
    const values = [];
    const firsts = [];
    let at = 0;
    for (const s of slides || []) {
        const text = String(s.text || "");
        const block = text.trim() ? text : s.label ? `[${s.label}]` : "";
        const sung = sungLines(block);
        firsts.push(values.length);
        let next = 0;
        let waiting = null;
        text.split("\n").forEach((row, i) => {
            if (waiting === null && isMark(byRow?.[at + i])) waiting = byRow[at + i];
            if (next < sung.length && sung[next].text && stripLine(stripNote(row)).trim() === sung[next].text.trim()) { values.push(waiting); waiting = null; next += 1; }
        });
        // A part with no lyrics: its one line.
        for (; next < sung.length; next++) { values.push(waiting); waiting = null; }
        at += text.split("\n").length;
        blocks.push(block);
    }
    return remapMarks(blocks.join("\n\n"), unCR(lyrics), values, firsts);
}

// Por tempo, each slide's own seconds (its exception to the song's): by
// slide. Another mode's durations are the gaps between its marks.
export const secondsOf = (song, slides = songBase(song)) => (song?.follow_mode === "time" ? slides.map((s) => (s.duration > 0 ? s.duration : null)) : slides.map(() => null));

// What Song.line_starts keeps: one entry per sung line of the slides saved,
// or none when no line is marked.
export const linesMarkedOf = (lineStarts, slides) => {
    const out = fitMarks(lineStarts, lineCount(slides));
    return out.some(isMark) ? out : [];
};

// The page's props for these slides and marks (the lines, the slides as
// groups of them, whether a part with no lyrics can be inserted: only when
// the slides read the lyrics line for line).
export function syncProps({ title = "", artist = "", slides = [], lineStarts = [], lyrics = "", media = "", duration = null, start = null, end = null, endFade = null, introMode = "", karaoke = "", repeats = null }) {
    return {
        title: title || "Música",
        artist: artist || "",
        slides: slides.map(({ text, label }) => ({ text, ...(label ? { label } : {}) })),
        media,
        duration,
        lines: slides.flatMap((x) => String(x.text || "").split("\n").map((text) => ({ text, label: x.label || "" }))),
        groups: slideFirstLines(slides).map((first, k) => ({ first, label: slides[k].label || "" })),
        starts: fitMarks(lineStarts, lineCount(slides)),
        lyrics,
        canInsert: readsLyrics(slides, lyrics),
        end,
        endFade,
        start,
        introMode: introMode || "",
        karaoke: karaoke || "",
        repeats: listOf(repeats),
    };
}

// The same for a song as it is saved (Editar vídeo: no draft).
export function syncInputFor(song, { duration = null, media = song?.audio_url || "" } = {}) {
    const slides = songBase(song);
    return syncProps({
        title: song?.title, artist: song?.artist, slides, lineStarts: lineMarksOf(song), lyrics: unCR(song?.lyrics),
        media, duration: duration || song?.duration || null,
        start: song?.start_at ?? null, end: song?.end_at ?? null, endFade: song?.end_fade ?? null, introMode: song?.intro_mode || "", karaoke: song?.karaoke, repeats: song?.repeat_starts,
    });
}

// The slides' own seconds after the lyrics became `lyrics`, cut into `base`:
// each with its slide's first sung line (audit 2026-12-22, DEZ-166: they were
// by number, and a stanza on top gave the bridge's 30 s to the chorus). A
// slide cut in two: its first half keeps them.
export function secondsAfter(song, saved, base, lyrics) {
    const own = secondsOf(song, saved);
    if (!own.some((v) => v > 0)) return [];
    const before = unCR(song?.lyrics);
    const byRow = linesFromStarts(saved, own);
    const byLine = readsLyrics(saved, before) ? byRow : rowsToLines(saved, before, byRow);
    if (lyrics === before && base === saved) return own;
    return startsFromLines(base, remapMarks(before, lyrics, byLine, slideFirstLines(saved)));
}

// The fields of `extra` (what the page's Aplicar gives back) that are the
// song's own and go to it as they come.
const OWN = ["audio_url", "start_at", "end_at", "end_fade", "intro_mode", "playback_mode", "follow_mode", "slide_seconds", "karaoke", "repeat_starts"];

// The song as the page leaves it: its lyrics with the parts and the split
// (`x`) in, and the slides they make — the saved ones when nothing changed.
// `x.lyrics`: the slides were changed there (slideText.js), so they are the
// whole lyrics, a stanza a slide.
function shape(song, x, remake = false) {
    const before = unCR(song?.lyrics);
    const linesWas = linesLimit(song?.lines_per_slide);
    if (typeof x.lyrics === "string") return { before, linesWas, saved: songBase(song), lyrics: x.lyrics, lines: 0, rebuilt: true, base: slidesFromLyrics(x.lyrics, { chorded: true }) };
    let lyrics = before;
    let lines = linesWas;
    if (x.parts?.length) lyrics = insertParts(lyrics, x.parts);
    if (x.split > 0) { lines = linesLimit(x.split); lyrics = reflowLyrics(lyrics, lines); }
    const saved = songBase(song);
    const rebuilt = lyrics !== before || lines !== linesWas || (remake && !readsLyrics(saved, before));
    return { before, linesWas, saved, lyrics, lines, rebuilt, base: rebuilt ? slidesFromLyrics(lyrics, { lines, chorded: true }) : saved };
}

// The Song patch for the marks the page gives back: `lineStarts` one per
// sung line (of the lyrics with `extra.parts` already in), `extra` as the
// page's Aplicar builds it (parts inserted, a split of one-slide lyrics, the
// Início, the Fim and its fade, the introduction, the file). Both slides[].start
// and line_starts are written: the screens read the slides.
// `byLine`: they are by the sung lines whatever rows the saved slides have
// (marksOver), so slides that do not read the lyrics are made again.
export function marksPatch(song, lineStarts, extra = null, { total = null, byLine = false } = {}) {
    const x = extra || {};
    const { before, linesWas, saved, lyrics, lines, base, rebuilt } = shape(song, x, byLine);
    const apart = !byLine && rebuilt && typeof x.lyrics !== "string" && !readsLyrics(saved, before);
    const marks = fitMarks(apart ? rowsToLines(saved, before, lineStarts) : lineStarts, lineCount(base));
    // Por tempo: each slide's own duration stays with its first line.
    const followMode = x.follow_mode ?? song?.follow_mode;
    const secs = Array.isArray(x.durations) ? x.durations : followMode === "time" ? secondsAfter(song, saved, base, lyrics) : [];
    const slides = timedSlides(base, startsFromLines(base, marks), { followMode, secs, total: total || song?.duration || null });
    const patch = { slides: slidesToSave(slides), line_starts: linesMarkedOf(marks, slides) };
    if (lyrics !== before) patch.lyrics = lyrics;
    if (lines !== linesWas) patch.lines_per_slide = lines;
    for (const k of OWN) if (k in x && x[k] !== undefined) patch[k] = x[k];
    // In Karaokê the file's length goes too (SyncView): the last slide's lines share it.
    if (x.duration > 0) patch.duration = x.duration;
    // The times of repetitions with no slide at theirs go (owner 2026-12-26).
    const repeats = listOf(patch.repeat_starts ?? song?.repeat_starts);
    if (repeats.length) patch.repeat_starts = repeats.filter((r) => slides.some((s) => sameTime(s.start, r?.of)));
    return patch;
}

// Editar vídeo › "Salvar por cima" (audit 2026-12-22, DEZ-305): the marks
// were made on the lyrics as the page opened them (`opened`), and the song
// was saved elsewhere since (`fresh`: a line added with "Editar este
// slide…", another computer). By position every slide after that line took
// the next one's time; here each mark, inserted part and slide's own seconds
// goes to its line in the lyrics as they are now. -> what marksPatch takes.
export function marksOver(opened, fresh, marks, extra = null) {
    const x = extra || {};
    const texts = (song) => JSON.stringify([unCR(song?.lyrics), linesLimit(song?.lines_per_slide), songBase(song).map((s) => s.text)]);
    // Its own lyrics go whole, with the marks on their lines (asked before: slideText.js overLyricsWords).
    if (typeof x.lyrics === "string" || texts(opened) === texts(fresh)) return { marks, extra: x, byLine: false };
    const was = shape(opened, x);
    const reads = readsLyrics(was.saved, was.before);
    const lined = (slides, lyrics, byRow) => (reads ? byRow : rowsToLines(slides, lyrics, byRow));
    // Where each line of the opened lyrics is now; a part goes before the
    // line it was put before, else before the next one still there.
    const came = remapMarks(was.before, unCR(fresh?.lyrics), sungLines(was.before).map((_, i) => i));
    const place = (before) => { const j = came.findIndex((i) => i !== null && i >= before); return j < 0 ? came.length : j; };
    const mine = { ...x, ...(x.parts ? { parts: x.parts.map((p) => ({ ...p, before: place(p.before) })) } : {}) };
    const now = shape(fresh, mine, true);
    const firsts = reads || was.rebuilt ? slideFirstLines(was.base) : null;
    const carry = (byLine) => remapMarks(was.lyrics, now.lyrics, byLine, firsts);
    if (Array.isArray(x.durations)) {
        const byRow = linesFromStarts(was.base, x.durations);
        mine.durations = startsFromLines(now.base, carry(was.rebuilt ? byRow : lined(was.base, was.lyrics, byRow)));
    }
    return { marks: carry(lined(was.saved, was.before, marks)), extra: mine, byLine: true };
}

// The fields Editar vídeo writes on a song: only these changed elsewhere are
// worth a question (songRevision.js; a title or a play is not).
const MARKS_FIELDS = ["lyrics", "slides", "line_starts", "lines_per_slide", ...OWN];
export const marksRevision = (song) => (song ? songRevision(Object.fromEntries(MARKS_FIELDS.map((k) => [k, song[k]]))) : "");
