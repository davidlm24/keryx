import { referenceFrom } from "./quickRef.js";
import { getYouTubeId } from "../../utils/youtube.js";
import { searchText } from "../searchText.js";

// Planejar o culto's quick add and where a new item lands (owner 2026-11-30,
// the audit's cards "adicionar rápido" and "depois do selecionado" = Trazer).

// Where a new item goes: right after the anchor (the item opened, then the
// one just added, so two adds in a row keep their order), else at the end.
export function insertionIndex(items, anchorId) {
    const list = items || [];
    const at = anchorId ? list.findIndex((it) => it.id === anchorId) : -1;
    return at < 0 ? list.length : at + 1;
}

// The songs whose title is exactly what was typed (no case, no accents).
const folded = (text) => searchText(text).trim().replace(/\s+/g, " ");
const titled = (songs, title) => { const t = folded(title); return t ? (songs || []).filter((s) => folded(s.title) === t) : []; };
// The planner's song list with those first: it is cut at 30, in title order,
// and "Santo" itself fell outside it (DEZ-160).
export function exactFirst(songs, query) {
    const same = titled(songs, query);
    return same.length ? [...same, ...songs.filter((s) => !same.includes(s))] : songs;
}

const MINUTES = /^(\d{1,3})\s*(?:m|min|mins|minuto|minutos)$/i;
const CLOCK = /^(\d{1,2}):([0-5]\d)$/;

// What the one field means. A song's own title wins over everything that
// could read otherwise ("Salmo 91" the song is a song, not the psalm) — two
// songs with that title open the list, which says whose each one is —; then
// a YouTube link (checked in the Mídia's dialog), a pasted lyric (several
// lines: a new song, never a text item — there is no Texto livre, 09/11), a
// reference, a duration (a timer), and anything else searches the songs.
export function quickAddKind(value, songs = []) {
    const text = String(value ?? "").trim();
    if (!text) return { kind: "empty" };
    if (getYouTubeId(text)) return { kind: "youtube", url: text };
    if (/\r?\n/.test(text)) {
        const lines = text.split(/\r?\n/).map((l) => l.trim());
        const title = (lines.find((l) => l && !/^\[.*\]$/.test(l)) || "Nova música").slice(0, 80);
        return { kind: "lyrics", title, lyrics: text.replace(/\r\n/g, "\n") };
    }
    const same = titled(songs, text);
    if (same.length) return same.length > 1 ? { kind: "search", query: text } : { kind: "song", song: same[0] };
    if (referenceFrom(text)) return { kind: "bible", reference: text };
    const minutes = MINUTES.exec(text);
    const clock = CLOCK.exec(text);
    const seconds = minutes ? Number(minutes[1]) * 60 : clock ? Number(clock[1]) * 60 + Number(clock[2]) : 0;
    if (seconds > 0 && seconds <= 3 * 60 * 60) return { kind: "timer", seconds };
    return { kind: "search", query: text };
}
