// Whether a song's lyrics follow its marks (Avanço "Pelas marcas" with a
// time marked, on a slide or a line): "letra sincronizada". Shared: the
// console reads it (src/lib/console/lyricSync.js and videoSound.js re-export
// it), and so does the main process, for the names it publishes in the GERAR
// (electron/gerarLibrary.cjs). Pure, tested where it is re-exported.
const listOf = (v) => (Array.isArray(v) ? v : []);
const isMark = (v) => Number.isFinite(v);

// "off" | "marks" | "time"; not chosen = by the marks when a slide has any.
export function followModeOf(song, slides = song?.slides) {
    const m = song?.follow_mode;
    if (m === "off" || m === "marks" || m === "time") return m;
    return listOf(slides).some((s) => isMark(s?.start)) ? "marks" : "off";
}

// `slides`: the editor's draft, else the song's saved ones.
export function syncedToMarks(song, slides = song?.slides) {
    if (followModeOf(song, slides) !== "marks") return false;
    return listOf(slides).some((s) => isMark(s?.start)) || listOf(song?.line_starts).some(isMark);
}
