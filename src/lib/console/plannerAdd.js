import { referenceFrom } from "./quickRef.js";
import { videoLink } from "../youtubeLinks.js";
import { searchText } from "../searchText.js";
import { formatDuration } from "../songImport.js";
import { isPowerPoint, presentationMeta, PPTX_HINT } from "../presentation.js";

// Planejar o culto's quick add and where a new item lands (owner 2026-11-30,
// the audit's cards "adicionar rápido" and "depois do selecionado" = Trazer).

// Where a new item goes: right after the anchor (the item opened, then the
// one just added, so two adds in a row keep their order), else at the end.
export function insertionIndex(items, anchorId) {
    const list = items || [];
    const at = anchorId ? list.findIndex((it) => it.id === anchorId) : -1;
    return at < 0 ? list.length : at + 1;
}

// The page's adds, one after another, each handed the setlist as the store
// has it when its turn comes (`read`): a passage still being fetched came back
// to the list of when it was asked, and two items took the same place
// (audit DEZ-161). -> turns(work) -> what work(list) answers
export function inTurn(read) {
    let last = Promise.resolve();
    return (work) => {
        const turn = last.then(async () => work((await read()) || []));
        last = turn.catch(() => {});
        return turn;
    };
}

// One row at `at` of that list; the rows whose order it changes follow.
export async function insertItem(store, list, row, at) {
    const created = await store.create({ enabled: true, ...row, order: at });
    for (const [i, it] of list.entries()) {
        const order = i < at ? i : i + 1;
        if (it.order !== order) await store.update(it.id, { order });
    }
    return created;
}

// A file of the Mídia in the Adicionar list: { note, blocked } — what its line
// says beside the kind, and why it cannot be an item (null = it can). Every
// other door already refused a PowerPoint and a file that is gone; here they
// went in and never went on air (audit DEZ-167). One still coming from another
// computer goes in: a culto is planned days ahead.
export function fileLine(m) {
    if (isPowerPoint(m)) return { note: presentationMeta(m), blocked: PPTX_HINT };
    if (m.syncing) return { note: "Baixando…", blocked: null };
    if (m.missing) return { note: "Arquivo não encontrado", blocked: `Arquivo não encontrado: ${m.title}. Localize o arquivo na Mídia antes de pôr na setlist.` };
    return { note: "", blocked: null };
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

const ADDRESS = /^(?:https?:\/\/|www\.|youtu\.be\/|(?:m\.)?youtube\.com\/)\S+$/i;
const MINUTES = /^(\d{1,3}(?:[.,]\d+)?)\s*(?:m|min|mins|minuto|minutos)$/i;
const NUMBER = /^(\d{1,3}(?:[.,]\d+)?)$/;
const CLOCK = /^(\d{1,2}):([0-5]\d)$/;
// A timer's length as it is written, "10 min" or "5:30", up to three hours ->
// seconds, 0 = not one. `bare`: a number alone is minutes too, "10" or "2,5"
// (the Timer form; in the quick field it searches the songs). The form read
// "10 min" as 5 minutes, without a word (audit DEZ-163).
export function timerSeconds(value, { bare = false } = {}) {
    const text = String(value ?? "").trim();
    const minutes = MINUTES.exec(text) || (bare ? NUMBER.exec(text) : null);
    const clock = CLOCK.exec(text);
    const seconds = minutes ? Math.round(Number(minutes[1].replace(",", ".")) * 60) : clock ? Number(clock[1]) * 60 + Number(clock[2]) : 0;
    return seconds <= 3 * 60 * 60 ? seconds : 0;
}
// The setlist's row for it.
export const timerRow = (seconds) => ({ type: "TIMER", title: `Timer ${seconds % 60 ? formatDuration(seconds) : `${seconds / 60} min`}`, duration: seconds });

// What the one field means. A song's own title wins over everything that
// could read otherwise ("Salmo 91" the song is a song, not the psalm) — two
// songs with that title open the list, which says whose each one is —; then
// a YouTube link (checked in the Mídia's dialog), a pasted lyric (several
// lines, a link among them or not: a new song, never a text item — there is
// no Texto livre, 09/11), a
// reference, a duration (a timer), and anything else searches the songs.
export function quickAddKind(value, songs = []) {
    const text = String(value ?? "").trim();
    if (!text) return { kind: "empty" };
    // A line that is only an address is not the lyric's: a message brings the
    // link under it. What is left says which (one line = the video's name).
    const sung = text.split(/\r?\n/).filter((l) => !ADDRESS.test(l.trim())).join("\n").trim();
    const url = videoLink(text);
    if (url && !sung.includes("\n")) return { kind: "youtube", url };
    if (/\r?\n/.test(text)) {
        const lyrics = sung || text.replace(/\r\n/g, "\n"); // addresses alone, none of a video
        const lines = lyrics.split("\n").map((l) => l.trim());
        const title = (lines.find((l) => l && !/^\[.*\]$/.test(l)) || "Nova música").slice(0, 80);
        return { kind: "lyrics", title, lyrics };
    }
    const same = titled(songs, text);
    if (same.length) return same.length > 1 ? { kind: "search", query: text } : { kind: "song", song: same[0] };
    if (referenceFrom(text)) return { kind: "bible", reference: text };
    const seconds = timerSeconds(text);
    if (seconds) return { kind: "timer", seconds };
    return { kind: "search", query: text };
}
