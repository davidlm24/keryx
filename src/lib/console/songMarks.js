// A song's marks, in and out of Marcar os tempos (SyncView.jsx), for both of
// its hosts: the Editor de música (a draft; its Salvar keeps them) and Editar
// vídeo (MediaEditor.jsx, owner 2026-12-07: the file's window, which saves
// the marks straight on the song). One rule for both, so a song marked from
// either reads the same. Pure, tested (songMarks.test.mjs). Console only.
import { slidesFromLyrics, linesLimit, insertParts, reflowLyrics, sungLines } from "../songImport.js";
import { withoutPartRows } from "../songParts.js";
import { fitMarks, startsFromLines, linesFromStarts, slideFirstLines, lineCount } from "./lyricSync.js";
import { timedSlides, slidesToSave } from "./slideEdit.js";

const unCR = (s) => String(s ?? "").replace(/\r\n?/g, "\n");
const isMark = (v) => Number.isFinite(v);

// The slides a saved song has: its own (a part's name saved as a row of one
// out, withoutPartRows), else the lyrics split as it asks.
export const songBase = (song) => ((song?.slides || []).length
    ? withoutPartRows(song).slides
    : slidesFromLyrics(unCR(song?.lyrics), { lines: linesLimit(song?.lines_per_slide), chorded: true }));

// One time per sung line: Song.line_starts, else the old per-slide marks on
// each slide's first line.
export const lineMarksOf = (song, slides = songBase(song)) => (Array.isArray(song?.line_starts) && song.line_starts.length
    ? withoutPartRows(song).line_starts.map((v) => (isMark(v) ? v : null))
    : linesFromStarts(slides, slides.map((x) => (isMark(x.start) ? x.start : null))));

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
