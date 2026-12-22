// The files a culto depends on, in one list for both checks before the
// service — Pronto para o culto (readiness.js) and Verificar tudo
// (VerifyView.jsx) —, so they cannot disagree (audit 2026-12-21, DEZ-151):
// each Setlist item with the file it really plays, the version it picked
// included (ServiceItem.take_id), and whether that file can play. Pure.
import { mediaOfFile, withTake } from "./mediaTakes.js";
import { isYouTubeUrl } from "../../utils/youtube.js";
import { linkNote } from "../youtubeLinks.js";
import { presentationBlock, isPowerPoint } from "../presentation.js";

const MEDIA_TYPES = new Set(["VIDEO", "AUDIO", "IMAGE", "PDF", "POWERPOINT"]);
const TYPE = (it) => String(it?.type || "").toUpperCase();

// A file of this computer's media folder, in either form its address has: the
// store's (keryx-media://) and the pages' (http://127.0.0.1:7700/media/, which
// is what a row read by a window carries: testing only the first form is what
// kept the probe of the old playbacks from ever running, DEZ-135). The files
// that ship with KERYX (bundled/) are always here.
export const isLocalMedia = (url) => /^(?:keryx-media:\/\/|https?:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?\/media\/)(?!bundled\/)./i.test(String(url || ""));

// The disk's answer about files the sync was bringing when it was asked
// (`pending`): one not there then is still coming until the disk is asked
// again, even once it left the waiting list — the question that finds it here
// is on its way, and for that moment it is not gone (the papel de parede
// would give way and come back, a song would say its file is missing).
export function askedWhile(info, pending) {
    if (!info || !pending?.size) return info;
    return Object.fromEntries(Object.entries(info).map(([url, i]) => [url, i && !i.exists && pending.has(url) ? { ...i, coming: true } : i]));
}
// Every file still coming: the waiting list's, and those (askedWhile).
export function comingFiles(info, pending) {
    const more = Object.keys(info || {}).filter((url) => info[url]?.coming && !pending.has(url));
    return more.length ? new Set([...pending, ...more]) : pending;
}

// What a file is, for the lists: "missing" (gone), "syncing" (coming),
// "refused" (a link YouTube does not play here), "blocked" (a PowerPoint, a
// PDF whose pages are not ready), "online" (needs the internet), "unknown" (a
// local file nobody looked at yet: neither here nor gone) or "here".
export function fileState(row) {
    if (row?.syncing) return "syncing";
    if (row?.missing) return "missing";
    if (linkNote(row)) return "refused";
    if (presentationBlock(row)) return "blocked";
    if (/^https?:/i.test(row?.file_url || "") && !/^https?:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?\//i.test(row.file_url)) return "online";
    return row?.missing === undefined && !row?.id ? "unknown" : "here";
}

// Why a file that is here will not play, in few words ("" otherwise).
export const blockWord = (row) => linkNote(row) || (isPowerPoint(row) ? "PowerPoint: salve como PDF" : presentationBlock(row) ? "PDF: as páginas ainda estão sendo preparadas" : "");

// The Setlist's files: its media items and its songs' playbacks.
// -> [{ title, what, row, state, mediaId, songId }]; a media item whose row
// is not in the Mídia comes with row null and state "gone".
export function setlistFiles(items, { media = [], songs = [] } = {}) {
    const byId = new Map(media.map((m) => [m.id, m]));
    const songOf = new Map(songs.map((s) => [s.id, s]));
    const out = [];
    for (const it of items || []) {
        if (it.enabled === false || !it.contentId) continue;
        const type = TYPE(it);
        if (MEDIA_TYPES.has(type)) {
            const m = byId.get(it.contentId);
            const row = m ? withTake(m, it.take_id || "") : null;
            out.push({ title: it.title || row?.title || "Mídia", what: "Arquivo", row, state: row ? fileState(row) : "gone", mediaId: it.contentId, songId: null });
        } else if (type === "SONG") {
            const song = songOf.get(it.contentId);
            if (!song?.audio_url) continue;
            const m = mediaOfFile(media, song.audio_url);
            // A song from the old system names a file with no row in the
            // Mídia: its own probe says whether it is here (useLibrary).
            const row = m ? withTake(m, it.take_id || "") : { file_url: song.audio_url, ...(isYouTubeUrl(song.audio_url) ? { type: "video" } : {}), ...(song.mediaMissing === undefined ? {} : { missing: song.mediaMissing, syncing: song.mediaSyncing }) };
            out.push({ title: it.title || song.title || "Música", what: "Playback", row, state: fileState(row), mediaId: m?.id || null, songId: song.id });
        }
    }
    return out;
}

// The Setlist items whose song, aviso, material or file is no longer in KERYX
// (deleted, here or on another computer, with a modelo still naming it): they
// looked normal everywhere and only failed on the send (DEZ-372). `read`:
// which lists were really read ({ songs, pieces, materials, media }: useLibrary);
// one that was not never makes an item gone. A passage is not judged here (no
// list of them; Verificar tudo reads each one).
const LIST = { SONG: "songs", ANNOUNCEMENT: "pieces", MATERIAL: "materials" };
export function goneItems(items, { read = {}, ...lists } = {}) {
    return (items || []).filter((it) => {
        const key = MEDIA_TYPES.has(TYPE(it)) ? "media" : LIST[TYPE(it)];
        return Boolean(key && it.contentId && read[key]) && !(lists[key] || []).some((r) => r.id === it.contentId);
    });
}
// The Setlist's items with those marked `lost`: Próximo item and the Autoplay
// walk past them (setlist.js neighbours, autoplay.js nextPlayable) instead of
// stopping there every time (DEZ-406). The same list when there is none.
export function markLost(items, lists) {
    const gone = new Set(goneItems(items, lists));
    return gone.size ? items.map((it) => (gone.has(it) ? { ...it, lost: true } : it)) : items;
}
// The ones walked past from one item to the next (`toId` null: to the end).
export function lostBetween(items, fromId, toId) {
    const at = items.findIndex((it) => it.id === fromId);
    const to = items.findIndex((it) => it.id === toId);
    return items.slice(at + 1, to < 0 ? items.length : to).filter((it) => it.lost && it.enabled !== false);
}
// The orange second line of a Setlist row ("" = its usual one): the item is
// gone (owner 2026-12-22, mark 33 = A), or its link does not play here.
export const itemWarn = (item, row) => (item?.lost ? "Não existe mais no KERYX" : linkNote(row) ? "não toca pelo YouTube · Baixar para a Mídia" : "");
const named = (it) => `“${it.title || "Sem título"}”`;
// Said when such an item is prepared or sent, and after a modelo or another
// culto brings some into a Setlist ("" with none).
export const goneSay = (item) => `${named(item)} não existe mais no KERYX: troque ou tire o item da setlist.`;
export function goneNote(items) {
    if (!items.length) return "";
    const names = items.map(named);
    const list = names.length > 1 ? `${names.slice(0, -1).join(", ")} e ${names.at(-1)}` : names[0];
    return ` ${list} ${names.length > 1 ? "não existem mais no KERYX: troque ou tire os itens." : "não existe mais no KERYX: troque ou tire o item."}`;
}
