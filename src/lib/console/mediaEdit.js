// Editar vídeo (owner 2026-12-07, mockup "Editar vídeo · uma janela só",
// E1–E4 = A): ONE window for a video or an audio of the Mídia — its name and
// information, its cut (Início, Fim, fade) and, if wanted, a lyric to follow
// it. The page is MediaEditor.jsx over SyncView; these are its rules. Pure,
// tested (mediaEdit.test.mjs). Console only.
import { marksWith, songsUsing } from "./songPick.js";
import { rowStart, rowEnd, trimSummary, DEFAULT_END_FADE } from "./mediaEnd.js";

const isSet = (v) => v !== null && v !== undefined && v !== "" && Number.isFinite(Number(v));
const byTitle = (a, b) => String(a.title || "").localeCompare(String(b.title || ""), "pt-BR");

// The rows whose Editar opens the window: a video or an audio of the Mídia
// (a YouTube link too: only its information, until it is downloaded). A
// picture or a PDF still goes to the Mídia.
export function editsInWindow(m) {
    if (!m || m.category === "background" || m.category === "font") return false;
    return m.type === "video" || m.type === "audio";
}
// The whole window (the timeline, the cut, a lyric): a file of the computer.
export const cutsHere = (m) => marksWith(m);

export const editorTitle = (m) => (m?.type === "audio" ? "Editar áudio" : "Editar vídeo");
export const savedWord = (m) => (m?.type === "audio" ? "Áudio salvo." : "Vídeo salvo.");

// The lyric the window opens with: the one asked for, else the first song
// (by title) that uses the file; null = none ("o vídeo toca como está").
export function linkedSong(m, songs = [], wanted = null) {
    if (wanted) { const s = songs.find((x) => String(x.id) === String(wanted)); if (s) return s; }
    return songsUsing(m, songs).sort(byTitle)[0] || null;
}

// The cut the window opens with (E3 = A: a video has ONE Início and Fim, the
// file's). A file with neither that gets a lyric which had its own takes the
// song's, so nothing is lost; `adopted` says so (it counts as a change).
export function cutFor(m, song = null) {
    const own = { start: isSet(m?.start_at) && Number(m.start_at) > 0 ? Number(m.start_at) : null, end: isSet(m?.end_at) ? Number(m.end_at) : null, endFade: isSet(m?.end_fade) ? Number(m.end_fade) : null };
    if (own.start !== null || own.end !== null || !song) return { ...own, adopted: false };
    const start = isSet(song.start_at) && Number(song.start_at) > 0 ? Number(song.start_at) : null;
    const end = isSet(song.end_at) ? Number(song.end_at) : null;
    if (start === null && end === null) return { ...own, adopted: false };
    return { start, end, endFade: isSet(song.end_fade) ? Number(song.end_fade) : null, adopted: true };
}

// What Salvar writes for the cut as the page has it, or {} when the row
// already says so: on the Media row, and the same on the lyric linked (E3:
// the song follows the file's points, so its Fim takes the lyrics off with
// the sound). The fade only with a Fim.
export function cutPatch(m, { start = null, end = null, endFade = null } = {}) {
    const out = {};
    const s = start > 0 ? start : null;
    const was = { start: isSet(m?.start_at) && Number(m.start_at) > 0 ? Number(m.start_at) : null, end: isSet(m?.end_at) ? Number(m.end_at) : null, fade: isSet(m?.end_fade) ? Number(m.end_fade) : DEFAULT_END_FADE };
    if (s !== was.start) out.start_at = s;
    if (end !== was.end) out.end_at = end;
    if (end !== null && isSet(endFade) && Number(endFade) !== was.fade) out.end_fade = Number(endFade);
    return out;
}

// The line of the Mídia's side panel under Editar: the cut and the lyric.
export function editSummary(m, songs = []) {
    const using = songsUsing(m, songs).sort(byTitle);
    const cut = rowStart(m) !== null || rowEnd(m) ? trimSummary(m) : "Toca inteiro";
    const lyric = !using.length ? "sem letra" : using.length === 1 ? `letra: ${using[0].title || "Sem título"}` : `letra: ${using[0].title || "Sem título"} e mais ${using.length - 1}`;
    return `${cut} · ${lyric}`;
}

// The Corte group's one line while it is closed.
export function cutSummary({ start = null, end = null, endFade = null } = {}, fmt = (v) => String(v)) {
    if (!(start > 0) && end === null) return "toca inteiro";
    const parts = [];
    if (start > 0) parts.push(`começa em ${fmt(start)}`);
    if (end !== null) parts.push(`termina em ${fmt(end)}`, Number(endFade) > 0 ? `fade ${String(endFade).replace(".", ",")} s` : "corte");
    return parts.join(" · ");
}

// A codec or poster can arrive while the user is editing. The transaction
// checks all editable file fields together even when only one was changed.
export function mediaRevision(row) {
    const { file_url, title, description, category, source_url, start_at, end_at, end_fade } = row;
    return { file_url, title, description, category, source_url, start_at, end_at, end_fade };
}

export function timelineFile(row, patch) {
    return { entity: "Media", id: row.id, stamp: row.updated_date, expected: mediaRevision(row), patch };
}

// All versions share the same file boundaries. Only the edited version's
// lyrics, intro, marks, and playback options are part of its own patch.
export function sharedCutChanges(versions, cut) {
    return versions.flatMap((song) => {
        const patch = cutPatch(song, cut);
        return Object.keys(patch).length ? [{ entity: "Song", id: song.id, stamp: song.updated_date, patch }] : [];
    });
}
