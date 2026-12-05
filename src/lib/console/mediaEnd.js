// "Termina em" for a Mídia file (owner 2026-12-05: "cortar o final de um
// vídeo sem precisar sincronizar com uma letra"): a video or an audio file of
// the computer may carry its own end (Media.end_at, the fade Media.end_fade).
// Wherever it plays — the projector's media layer, the video channel, the
// audio channel (a fundo musical included) — the console takes it off when
// it CROSSES that point, fading over its fade, and marks the end so the
// Setlist automática goes on. The song's own Fim (songEnd.js) wins over the
// file's: a song playing that url ends where the song says.
// Pure and console only: the live state and the outputs know nothing of it
// (the outputs' bundle stays as it was); the watcher is useMediaEnds.
import { livePosition } from "../../../shared/live-state.mjs";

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
// carries, else by its url.
export function endLookup(rows) {
    const byId = new Map();
    const byUrl = new Map();
    for (const r of rows || []) {
        const end = rowEnd(r);
        if (!end) continue;
        if (r.id) byId.set(String(r.id), end);
        if (r.file_url) byUrl.set(r.file_url, end);
    }
    return (item) => {
        if (!item || item.kind === "youtube" || item.kind === "image" || item.kind === "gif") return null;
        return (item.id && byId.get(String(item.id))) || (item.url && byUrl.get(item.url)) || null;
    };
}

// Every layer playing a file with an end, as { layer, item, end, key }; the
// key changes with each new item (a list advancing included), so each one
// ends once. A song's own Fim on the same url leaves the file's alone.
export function layerEnds(live, endOf) {
    const out = [];
    if (!live || !endOf) return out;
    for (const layer of LAYERS) {
        const item = live[layer];
        if (!item?.url || !item.playback) continue;
        if (live.content?.ends?.url && live.content.ends.url === item.url) continue;
        const end = endOf(item);
        if (!end) continue;
        out.push({ layer, item, end, key: `${layer}:${item.url}:${item.shownAt || 0}` });
    }
    return out;
}

// Before its end now (paused or not): what arms the watcher, so a file put
// back at or past its end (a seek past it, Desfazer) plays on.
export const beforeEnd = (e, now) => livePosition(e.item.playback, now) < e.end.at;

// At or past its end now, playing.
export const pastEnd = (e, now) => !e.item.playback.paused && livePosition(e.item.playback, now) >= e.end.at;

// The ops that end it, in order: a list goes on to its next item (as at the
// file's natural end), a single file leaves with its fade and `ended` (the
// audio channel's clear has none, so `audio.ended` marks it first).
export function endOps(e) {
    const fade = Math.round(e.end.fade * 1000);
    const { layer, item } = e;
    if (layer === "media") return item.playlist ? [["media.advance", { fromIndex: item.playlistIndex, fade }]] : [["media.clear", { fade, ended: true }]];
    if (layer === "video") return [["video.clear", { fade, ended: true }]];
    return item.playlist ? [["audio.advance", { fromIndex: item.playlistIndex }]] : [["audio.ended", { url: item.url }], ["audio.clear", { fade }]];
}

// The file's length on the player's bar: its end, when it has one.
export const endLengthOf = (item, endOf) => endOf?.(item)?.at || null;

// "3:42.5" / "3:42" / "222.5" / "222,5" → seconds; "" → null; anything else NaN.
export function parseEndTime(text) {
    const s = String(text ?? "").trim().replace(",", ".");
    if (!s) return null;
    const m = /^(?:(\d+):)?(\d+(?:\.\d+)?)$/.exec(s);
    if (!m) return NaN;
    const min = m[1] ? Number(m[1]) : 0;
    const sec = Number(m[2]);
    if (m[1] && sec >= 60) return NaN;
    return Math.round((min * 60 + sec) * 100) / 100;
}

// Seconds → "3:42.5" (tenths only when there are some).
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

// The row patch for an end typed in, or why it is refused (pt-BR).
export function endPatch(row, text, length = null) {
    const at = parseEndTime(text);
    if (at === null) return { patch: { end_at: null } };
    if (Number.isNaN(at)) return { why: "Escreva o tempo como 3:42 ou 3:42,5." };
    if (!(at > 0)) return { why: "O fim precisa ser depois do começo." };
    const len = Number(length) || Number(row?.duration) || 0;
    if (len > 0 && at >= len) return { why: `O arquivo tem ${endTimeText(len)}: escolha um tempo antes disso.` };
    return { patch: { end_at: at } };
}

export const END_FADES = [0, 1, 2, 3, 5];
export const fadeWord = (f) => (Number(f) > 0 ? `${String(f).replace(".", ",")} s` : "Corte");

// Where this Media row is playing on air now (seconds), for "Aqui": the
// first layer whose item is it (by id, else by url); null when it is not on air.
export function airPosition(live, row, now) {
    if (!live || !row) return null;
    for (const layer of LAYERS) {
        const item = live[layer];
        if (!item?.playback) continue;
        if ((item.id && String(item.id) === String(row.id)) || (item.url && item.url === row.file_url)) return Math.round(livePosition(item.playback, now) * 10) / 10;
    }
    return null;
}

// The toast when a file ends at its mark.
export const MEDIA_END_SAY = (title) => `${title ? `"${title}"` : "O arquivo"} terminou no ponto marcado.`;
