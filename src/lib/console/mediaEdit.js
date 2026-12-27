// Editar vídeo (owner 2026-12-07, mockup "Editar vídeo · uma janela só",
// E1–E4 = A): ONE window for a video or an audio of the Mídia — its name and
// information, its cut (Início, Fim, fade) and, if wanted, a lyric to follow
// it. The page is MediaEditor.jsx over SyncView; these are its rules. Pure,
// tested (mediaEdit.test.mjs). Console only.
import { marksWith, songsUsing } from "./songPick.js";
import { rowStart, rowEnd, trimSummary, DEFAULT_END_FADE } from "./mediaEnd.js";
import { filesOfMedia } from "./mediaTakes.js";
import { marksOver, marksPatch } from "./songMarks.js";
import { changedFields, sameValue, orGone, movedQuestion } from "./rowSave.js";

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

// The file's part of a Salvar over its row as it is NOW (audit 2026-12-22,
// DEZ-278: a name or a category changed on another computer refused every
// Salvar, for good). `opened`: the row as the page opened it; `info`: the
// information changed here; `cut`: the cut as the page has it. What was not
// touched here stays as it is there — the cut too, and `cut` comes back as
// that one, for the songs. `clash`: "fields" (the same field changed on both
// sides), "file" (another file is the row's now, and the marks or the cut —
// `timed` — were made on the one before), "" when nobody has to be asked.
const CUT = ["start_at", "end_at", "end_fade"];
export function fileOver(opened, fresh, info = {}, cut = {}, { timed = false } = {}) {
    const moved = changedFields(mediaRevision(opened), mediaRevision(fresh));
    const cutHere = Object.keys(cutPatch(opened, cut)).length > 0;
    const written = cutHere ? cutPatch(fresh, cut) : {};
    const other = moved.includes("file_url") && (cutHere || timed);
    const both = (moved.some((k) => CUT.includes(k)) && Object.keys(written).length > 0) || Object.keys(info).some((k) => moved.includes(k) && !sameValue(info[k], fresh[k]));
    const { adopted: _a, ...stored } = cutFor(fresh);
    return { patch: { ...info, ...written }, cut: cutHere ? cut : stored, clash: other ? "file" : both ? "fields" : "" };
}
export const fileQuestion = (file, clash) => (clash === "file"
    ? { title: "O arquivo mudou em outro lugar", text: `"${file.title || "Arquivo"}" toca outro arquivo agora: a versão foi trocada em outra janela ou computador. As marcas e o corte daqui foram feitos no de antes. Salvar por cima?`, ok: "Salvar por cima", danger: true }
    : movedQuestion("O arquivo", file.title || "Arquivo"));

// The rows Editar vídeo's Salvar sends to the store's one transaction
// (Media.saveTimeline): the file, the songs that left it, the lyric linked and
// the other lyrics on it, each over the row read just before. `linked`: { opened,
// fresh }, the song as the page opened it and as it is now. A song deleted
// meanwhile is only left out (DEZ-424: its 404 refused the whole save).
// `read`: { media, song } by id; `overwrite(file, clash)` asks.
// -> the rows, or null when the operator said no.
export async function mediaChanges({ row, info = {}, cut = {}, marks = [], extra = null, removed = [], linked = null, others = [], read, overwrite }) {
    const file = await read.media(row.id);
    const songOf = (id) => orGone(read.song(id));
    const now = filesOfMedia(file);
    const files = new Set([...filesOfMedia(row), ...now]);
    const fresh = linked?.fresh || null;
    const links = Boolean(fresh) && !now.includes(fresh.audio_url);
    const over = fileOver(row, file, info, cut, { timed: Boolean(fresh) && (Boolean(cut.marksDirty) || links) });
    if (over.clash && !(await overwrite(file, over.clash))) return null;
    const changes = Object.keys(over.patch).length ? [timelineFile(file, over.patch)] : [];
    for (const id of removed) {
        const was = await songOf(id);
        if (was && files.has(was.audio_url)) changes.push({ entity: "Song", id, stamp: was.updated_date, patch: { audio_url: "" } });
    }
    if (fresh) {
        // The page's extra says what changed there; the cut goes as it IS now.
        const { start_at: _s, end_at: _e, end_fade: _f, audio_url: _u, ...own } = extra || {};
        // The marks are by the lines of the lyrics the page opened: over
        // lyrics saved since, each goes to its line there.
        const at = marksOver(linked.opened, fresh, marks, own);
        const patch = {
            ...(cut.marksDirty ? marksPatch(fresh, at.marks, at.extra, { total: row.duration || null, byLine: at.byLine }) : {}),
            ...cutPatch(fresh, over.cut),
            ...(links ? { audio_url: now.includes(row.file_url) ? row.file_url : file.file_url, ...(own.duration > 0 ? { duration: own.duration } : {}) } : {}),
        };
        if (Object.keys(patch).length) changes.push({ entity: "Song", id: fresh.id, stamp: fresh.updated_date, patch });
    }
    // The file has one cut. Alternate versions keep their own marks,
    // introduction, advance and playback mode (each read again: one just sent
    // on air would refuse the save by its play count).
    if (CUT.some((key) => key in over.patch)) {
        const songs = (await Promise.all(others.map((s) => songOf(s.id)))).filter((s) => s && files.has(s.audio_url));
        changes.push(...sharedCutChanges(songs, over.cut));
    }
    return changes;
}

// What a draft of the timeline is stamped with (useDraftRecovery): the marks
// belong to the file the page opened on and to the lyrics as they were. Never
// the file chosen there with Trocar… (the draft is what holds it: stamped with
// it, it was never offered back, DEZ-139), nor the row's name and category.
export const timelineStamp = (fileUrl, ...song) => JSON.stringify([fileUrl || "", ...song]);
