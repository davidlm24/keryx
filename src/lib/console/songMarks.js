// A song's marks, in and out of Marcar os tempos (SyncView.jsx), for both of
// its hosts: the Editor de música (a draft; its Salvar keeps them) and Editar
// vídeo (MediaEditor.jsx, owner 2026-12-07: the file's window, which saves
// the marks straight on the song). One rule for both, so a song marked from
// either reads the same. Pure, tested (songMarks.test.mjs). Console only.
import { slidesFromLyrics, linesLimit, insertParts, reflowLyrics, sungLines } from "../songImport.js";
import { namedRow, withoutPartRows } from "../songParts.js";
import { fitMarks, startsFromLines, linesFromStarts, slideFirstLines, lineCount } from "./lyricSync.js";
import { timedSlides, slidesToSave } from "./slideEdit.js";

const unCR = (s) => String(s ?? "").replace(/\r\n?/g, "\n");
const isMark = (v) => Number.isFinite(v);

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
    const own = rowsOf(withoutPartRows(song).slides);
    if (own.length === lines.length && own.every((row, i) => row.trimEnd() === lines[i].text)) return null;
    const rows = rowsOf(saved);
    const times = song.line_starts?.length === rows.length ? song.line_starts : linesFromStarts(saved, saved.map((s) => s?.start));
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
// out, withoutPartRows), else the lyrics split as it asks.
export const songBase = (song) => ((song?.slides || []).length
    ? readAgain(song)?.slides || withoutPartRows(song).slides
    : splitOf(song));

// One time per sung line: Song.line_starts, else the old per-slide marks on
// each slide's first line.
export const lineMarksOf = (song, slides = songBase(song)) => readAgain(song)?.marks || (Array.isArray(song?.line_starts) && song.line_starts.length
    ? withoutPartRows(song).line_starts.map((v) => (isMark(v) ? v : null))
    : linesFromStarts(slides, slides.map((x) => (isMark(x.start) ? x.start : null))));

// A saved song as the Editor de música opens it: its marks by line, and
// whether its slides are the lyrics split now (`resplit`) or the saved ones.
export function songDraft(saved) {
    const song = withoutPartRows(saved);
    return { song, marks: lineMarksOf(saved), resplit: !(song.slides || []).length || Boolean(readAgain(saved)) };
}

// What Song.line_starts keeps: one entry per sung line of the slides saved,
// or none when no line is marked.
export const linesMarkedOf = (lineStarts, slides) => {
    const out = fitMarks(lineStarts, lineCount(slides));
    return out.some(isMark) ? out : [];
};

// The page's props for these slides and marks (the lines, the slides as
// groups of them, whether a part with no lyrics can be inserted: only when
// the slides read the lyrics line for line).
export function syncProps({ title = "", artist = "", slides = [], lineStarts = [], lyrics = "", media = "", duration = null, start = null, end = null, endFade = null, introMode = "" }) {
    return {
        title: title || "Música",
        artist: artist || "",
        slides: slides.map(({ text, label }) => ({ text, ...(label ? { label } : {}) })),
        media,
        duration,
        lines: slides.flatMap((x) => String(x.text || "").split("\n").map((text) => ({ text, label: x.label || "" }))),
        groups: slideFirstLines(slides).map((first, k) => ({ first, label: slides[k].label || "" })),
        starts: fitMarks(lineStarts, lineCount(slides)),
        canInsert: lineCount(slides) === sungLines(lyrics || "").length,
        end,
        endFade,
        start,
        introMode: introMode || "",
    };
}

// The same for a song as it is saved (Editar vídeo: no draft).
export function syncInputFor(song, { duration = null, media = song?.audio_url || "" } = {}) {
    const slides = songBase(song);
    return syncProps({
        title: song?.title, artist: song?.artist, slides, lineStarts: lineMarksOf(song, slides), lyrics: unCR(song?.lyrics),
        media, duration: duration || song?.duration || null,
        start: song?.start_at ?? null, end: song?.end_at ?? null, endFade: song?.end_fade ?? null, introMode: song?.intro_mode || "",
    });
}

// The fields of `extra` (what the page's Aplicar gives back) that are the
// song's own and go to it as they come.
const OWN = ["audio_url", "start_at", "end_at", "end_fade", "intro_mode", "playback_mode", "follow_mode", "slide_seconds"];

// The Song patch for the marks the page gives back: `lineStarts` one per
// sung line (of the lyrics with `extra.parts` already in), `extra` as the
// page's Aplicar builds it (parts inserted, a split of one-slide lyrics, the
// Início, the Fim and its fade, the introduction, the file). Both slides[].start
// and line_starts are written: the screens read the slides.
export function marksPatch(song, lineStarts, extra = null, { total = null } = {}) {
    const x = extra || {};
    const before = unCR(song?.lyrics);
    const linesWas = linesLimit(song?.lines_per_slide);
    let lyrics = before;
    let lines = linesWas;
    if (x.parts?.length) lyrics = insertParts(lyrics, x.parts);
    if (x.split > 0) { lines = linesLimit(x.split); lyrics = reflowLyrics(lyrics, lines); }
    const saved = songBase(song);
    const rebuilt = lyrics !== before || lines !== linesWas;
    const base = rebuilt ? slidesFromLyrics(lyrics, { lines, chorded: true }) : saved;
    const marks = fitMarks(lineStarts, lineCount(base));
    // Por tempo: each slide's own duration stays while the count is the same.
    const followMode = x.follow_mode ?? song?.follow_mode;
    const secs = Array.isArray(x.durations) ? x.durations : followMode === "time" && song?.follow_mode === "time" && base.length === saved.length ? saved.map((s) => (s.duration > 0 ? s.duration : null)) : [];
    const slides = timedSlides(base, startsFromLines(base, marks), { followMode, secs, total: total || song?.duration || null });
    const patch = { slides: slidesToSave(slides), line_starts: linesMarkedOf(marks, slides) };
    if (lyrics !== before) patch.lyrics = lyrics;
    if (lines !== linesWas) patch.lines_per_slide = lines;
    for (const k of OWN) if (k in x && x[k] !== undefined) patch[k] = x[k];
    return patch;
}
