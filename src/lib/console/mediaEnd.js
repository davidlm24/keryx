// The Início and the Fim of a Mídia file (owner 2026-12-05 then 2026-12-07:
// "cortar o final de um vídeo sem precisar sincronizar com uma letra", marked
// in the editor with the timeline — SyncView's `mediaOnly`, "Início e fim…"):
// a video or an audio file of the computer may carry where it starts on air
// (Media.start_at) and its own end (Media.end_at, the fade Media.end_fade).
// The Início rides the show op as `position` + `fadeIn` (stage.js
// stageFromMedia / stageAsBed), as the song's does. Wherever it plays — the
// projector's media layer, the video channel, the audio channel (a fundo
// musical included) — the console takes it off when it CROSSES its end,
// fading over its fade, and marks the end so the Setlist automática goes on.
// The song's own Fim (songEnd.js) wins over the file's: a song playing that
// url ends where the song says. Pure and console only: the live state and the
// outputs know nothing of it (the outputs' bundle stays as it was); the
// watcher is useMediaEnds.
import { livePosition, EXIT_FADE_MS } from "../../../shared/live-state.mjs";
import { listOf } from "../rowShape.js";
import { filesOfMedia } from "./mediaTakes.js";
import { songEnd, songStart } from "./content.js";
import { crossedAway } from "./songEnd.js";

export const DEFAULT_END_FADE = 3;
export const MAX_END_FADE = 10;
const LAYERS = ["media", "video", "audio"];
const YOUTUBE = /(?:youtube\.com|youtu\.be)\//i;

// The end a Media row marks, { at, fade } in seconds, or null: only a video
// or an audio file (never a YouTube link: its player keeps its own time).
export function rowEnd(row) {
    if (!row || (row.type !== "video" && row.type !== "audio")) return null;
    if (YOUTUBE.test(String(row.file_url || ""))) return null;
    const at = Number(row.end_at);
    if (row.end_at === null || row.end_at === "" || !(at > 0)) return null;
    const raw = row.end_fade;
    const f = Number(raw);
    const fade = raw === null || raw === undefined || raw === "" || !(f >= 0) ? DEFAULT_END_FADE : Math.min(MAX_END_FADE, f);
    return { at, fade };
}

// A lookup from a live item to its row's end: by the Media id the item
// carries, else by its url. null = the file plays to its end; undefined = no
// row knows it (deleted from the Mídia: createEndWatch keeps the last one).
// A song's playback (it carries no id) takes the song's own first, by the file
// and the song's title: its Fim still holds, at the same second, once its text
// left the screens (Limpar, a verse sent over it; audit DEZ-385).
export function endLookup(rows, songs = []) {
    const byId = new Map();
    const byUrl = new Map();
    const bySong = new Map();
    const files = new Map();
    for (const r of rows || []) {
        const end = rowEnd(r);
        if (r.id) byId.set(String(r.id), end);
        // Every file of the row: its versions share its one Fim (mediaTakes.js).
        const urls = filesOfMedia(r);
        for (const url of urls) {
            if (end || !byUrl.has(url)) byUrl.set(url, end);
            files.set(url, urls);
        }
    }
    for (const s of songs || []) {
        if (s?.audio_url) for (const url of files.get(s.audio_url) || [s.audio_url]) bySong.set(`${url}|${s.title || ""}`, songEnd(s));
    }
    return (item) => {
        if (!item || item.kind === "youtube" || item.kind === "image" || item.kind === "gif") return null;
        const own = item.id ? byId.get(String(item.id)) : bySong.get(`${item.url}|${item.title || ""}`);
        return own || (byUrl.get(item.url) ?? own);
    };
}

// Every layer playing a file with an end, as { layer, item, end, key }; the
// key changes with each new item (a list advancing included) and with its
// end, so each one ends once. `endOf` also gets the item's own part of the
// key. A song's own Fim on the same url leaves the file's alone.
export function layerEnds(live, endOf) {
    const out = [];
    if (!live || !endOf) return out;
    for (const layer of LAYERS) {
        const item = live[layer];
        if (!item?.url || !item.playback) continue;
        if (live.content?.ends?.url && live.content.ends.url === item.url) continue;
        const id = `${layer}:${item.url}:${item.shownAt || 0}`;
        const end = endOf(item, id);
        if (!end) continue;
        out.push({ layer, item, end, key: `${id}:${end.at}` });
    }
    return out;
}

// Before its end now (paused or not): what arms the watcher, so a file put
// back at or past its end (a seek past it, Desfazer) plays on.
export const beforeEnd = (e, now) => livePosition(e.item.playback, now) < e.end.at;

// At or past its end now, playing.
export const pastEnd = (e, now) => !e.item.playback.paused && livePosition(e.item.playback, now) >= e.end.at;

// The watcher: called with the live state, the lookup and the clock, it says
// which file ends now (an entry of layerEnds, once per item and end), or null.
// Only one that was seen before its end and CROSSES it: an end changed while
// the file plays starts again (audit DEZ-273: moved behind the playhead it
// took the video off the screens). A row that disappears keeps the end it
// had; an end taken off lets the file play on. Its first look (the page has
// just opened) also takes an end crossed while no console was there; not with
// `opening` false, a watch that takes over from another one (airWatch.js):
// what that one let play on plays on.
export function createEndWatch({ opening = true } = {}) {
    let first = opening;
    let known = new Map();
    let armed = new Set();
    let done = new Set();
    return (live, endOf, now) => {
        // Rebuilt each time from what is on air, so they stay small.
        const seen = new Map();
        const ends = layerEnds(live, (item, id) => {
            const row = endOf(item);
            const end = row === undefined ? known.get(id) : row;
            if (end) seen.set(id, end);
            return end;
        });
        known = seen;
        const keys = new Set(ends.map((e) => e.key));
        armed = new Set([...armed].filter((k) => keys.has(k)));
        done = new Set([...done].filter((k) => keys.has(k)));
        for (const e of ends) if (beforeEnd(e, now) || (first && crossedAway(e.item.playback, e.end.at, now))) armed.add(e.key);
        if (live) first = false;
        const due = ends.find((e) => !done.has(e.key) && armed.has(e.key) && pastEnd(e, now)) || null;
        if (due) done.add(due.key);
        return due;
    };
}

// The ops that end it, in order: a list goes on to its next item (as at the
// file's natural end), a single file leaves with its fade and `ended` (the
// audio channel's clear has none, so `audio.ended` marks it first). The sound
// falls over the whole fade marked (`soundFade`, up to 10 s as the song's
// Fim; audit DEZ-433); the screens' own `fade` is at most 3 s. Each names the
// item it ends (`shownAt`), so one sent meanwhile is never the one that goes.
export function endOps(e) {
    const soundFade = Math.round(e.end.fade * 1000);
    const fades = { fade: Math.min(EXIT_FADE_MS[1], soundFade), soundFade };
    const { layer, item } = e;
    const { shownAt } = item;
    if (layer === "media") return item.playlist ? [["media.advance", { fromIndex: item.playlistIndex, shownAt, ...fades }]] : [["media.clear", { ...fades, ended: true, shownAt }]];
    if (layer === "video") return [["video.clear", { ...fades, ended: true, shownAt }]];
    return item.playlist ? [["audio.advance", { fromIndex: item.playlistIndex, shownAt, soundFade }]] : [["audio.ended", { url: item.url, shownAt }], ["audio.clear", { soundFade, shownAt }]];
}

// The file's length on the player's bar: its end, when it has one.
export const endLengthOf = (item, endOf) => endOf?.(item)?.at || null;

// Seconds → "3:42,5" (tenths only when there are some).
export function endTimeText(sec) {
    const n = Number(sec);
    if (!(n >= 0)) return "";
    const t = Math.round(n * 10) / 10;
    const m = Math.floor(t / 60);
    const s = t - m * 60;
    const whole = Math.floor(s);
    const tenth = Math.round((s - whole) * 10);
    return `${m}:${String(whole).padStart(2, "0")}${tenth ? `,${tenth}` : ""}`;
}

// Where a Media row starts on air (seconds), or null: a video or an audio
// file, never a YouTube link, a time over 0 and a tenth before its end.
export function rowStart(row) {
    if (!row || (row.type !== "video" && row.type !== "audio")) return null;
    if (YOUTUBE.test(String(row.file_url || ""))) return null;
    const at = Number(row.start_at);
    if (row.start_at === null || row.start_at === undefined || row.start_at === "" || !(at > 0)) return null;
    const end = rowEnd(row);
    if (end && at >= end.at - 0.1) return null;
    return at;
}

// A lookup from a live item to where its row starts: by the Media id the
// item carries, never by its url (owner 2026-12-07: a song's playback is the
// same file and starts where the SONG says; by url the player's bar counted
// from the file's Início while the sound started at 0). An item under an id
// that is no row's is an Escola material: it plays its file's row as the Mídia
// does (materialFile.js), so its Início is that row's, found by the file. A
// song's playback (it carries no id) takes the song's own, by the file and the
// song's title as endLookup does: its Início still holds once its text left
// the screens (Limpar, a verse sent over it; audit DEZ-015).
export function startLookup(rows, songs = []) {
    const byId = new Map();
    const byUrl = new Map();
    const bySong = new Map();
    const files = new Map();
    for (const r of rows || []) {
        const at = rowStart(r) || 0;
        if (r.id) byId.set(String(r.id), at);
        const urls = filesOfMedia(r);
        for (const url of urls) {
            if (!byUrl.has(url)) byUrl.set(url, at);
            files.set(url, urls);
        }
    }
    for (const s of songs || []) {
        if (s?.audio_url) for (const url of files.get(s.audio_url) || [s.audio_url]) bySong.set(`${url}|${s.title || ""}`, songStart(s, listOf(s.slides))?.at || 0);
    }
    return (item) => {
        if (!item || item.kind === "youtube" || item.kind === "image" || item.kind === "gif") return 0;
        return (item.id ? byId.get(String(item.id)) ?? byUrl.get(item.url) : bySong.get(`${item.url}|${item.title || ""}`)) || 0;
    };
}

// The line under the Mídia's "Início e fim…" button.
export function trimSummary(row) {
    const start = rowStart(row);
    const end = rowEnd(row);
    if (start === null && !end) return "Toca o arquivo inteiro";
    const parts = [];
    if (start !== null) parts.push(`começa em ${endTimeText(start)}`);
    if (end) parts.push(`termina em ${endTimeText(end.at)}`, end.fade > 0 ? `fade ${String(end.fade).replace(".", ",")} s` : "corte");
    const text = parts.join(" · ");
    return text[0].toUpperCase() + text.slice(1);
}

// The row patch Aplicar gives back (SyncView's extra): only these fields.
export function trimPatch(extra) {
    const out = {};
    if (!extra) return out;
    if ("start_at" in extra) out.start_at = extra.start_at ?? null;
    if ("end_at" in extra) out.end_at = extra.end_at ?? null;
    if ("end_fade" in extra && extra.end_fade !== undefined) out.end_fade = extra.end_fade;
    return out;
}

// The toast when a file ends at its mark.
export const MEDIA_END_SAY = (title) => `${title ? `"${title}"` : "O arquivo"} terminou no ponto marcado.`;
