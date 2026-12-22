// The end of a song (owner 2026-11-12, mockup "Fim da música com fade",
// F1–F9): Marcar os tempos marks where, on its video or playback, the song
// is over (Song.end_at, the fade Song.end_fade); songContent puts it on the
// content as `ends: { url, at, fade }`. When the media playing that url
// reaches `at`, the console ends the song as a soft Esc: its sound fades
// over `fade`, the text leaves, the papel de parede comes in, and the
// Setlist's Autoplay sees an end (clear with `ended`, live-state.mjs).
// Pure; the console watches (useConsole). Console only.
import { livePosition, fadeGain } from "../../../shared/live-state.mjs";

const LAYERS = ["audio", "video", "media"];

// The layer playing the song's media, or null.
export function endLayer(live) {
    const url = live?.content?.ends?.url;
    if (!url) return null;
    return LAYERS.find((k) => live[k]?.url === url && live[k]?.playback) || null;
}

// Whether the song on air has reached its end now: its media playing (not
// paused) at or past the mark.
export function endDue(live, now) {
    const ends = live?.content?.ends;
    const layer = endLayer(live);
    if (!ends || !layer) return false;
    const p = live[layer].playback;
    if (p.paused) return false;
    return livePosition(p, now) >= ends.at;
}

// Whether the song's media is still before its Fim now (paused or not):
// the watcher ends the song only when it CROSSES the mark, so a song put
// back at or past it (Desfazer of that very end, a seek past the Fim)
// plays on, and seeking back before it arms the end again.
export function endBefore(live, now) {
    const ends = live?.content?.ends;
    const layer = endLayer(live);
    if (!ends || !layer) return false;
    return livePosition(live[layer].playback, now) < ends.at;
}

// A mark at `at` that a playback crossed by itself, read off its own anchor:
// it started (or was last put) before the mark and is past it now, playing.
// For a console that has just opened: the mark may have gone by while no
// page was looking (audit DEZ-356), and the part the church cut plays on.
export const crossedAway = (playback, at, now) => Boolean(playback && !playback.paused && playback.position < at && livePosition(playback, now) >= at);
export const endMissed = (live, now) => crossedAway(live?.[endLayer(live)]?.playback, live?.content?.ends?.at, now);

// What the watcher follows: this song and this Fim. A Fim moved while the
// song plays is another one, crossed only from before it (audit DEZ-273: moved
// behind the playhead, it ended the song at once). null = no Fim.
export const endKey = (live) => (live?.content?.ends ? `${live.content.startedAt}:${live.content.ends.at}` : null);

// The song's length on the player's bar (owner 2026-11-12: "o player deve
// respeitar essa marcação como final da música"): the Fim's mark when
// `item` is the song's media, else null. The bar reaches its end where the
// watcher ends the song; the fade is the exit after it.
export function endLength(live, item) {
    const ends = live?.content?.ends;
    const at = Number(ends?.at);
    return ends?.url && item?.url === ends.url && at > 0 ? at : null;
}

// The level of the song's sound at `t` (seconds) for a Fim at `end` with a
// `fade`: 1 before the Fim, down to 0 over the fade, 0 after (Marcar os
// tempos plays its preview to the Fim this way; owner 2026-11-12).
export function endGain(t, end, fade = 3) {
    if (!(t >= end)) return 1;
    const f = Math.max(0, Number(fade) || 0);
    return f > 0 ? fadeGain(1 - (t - end) / f) : 0;
}

// The clear that ends it: the sound's own fade (ms), and which song it is
// about (`startedAt`), so one sent meanwhile is never the one that goes.
export const endArgs = (live) => ({ ended: true, startedAt: live?.content?.startedAt, soundFade: Math.round((live?.content?.ends?.fade ?? 3) * 1000) });

export const END_SAY = "A música terminou no fim marcado.";

// The song's Início (owner 2026-11-28, mockup "Cortar o começo da música",
// C1–C3 A): songContent puts it on the content as `starts: { url, at }`
// (content.js songStart). The file is never re-encoded: the console sends
// the song's media from `at` with a short fade in, the player's bar counts
// from it (0:00 at the Início) and never seeks before it; the marks stay in
// the file's time. Console only, so the outputs' path stays as it was.
export const START_FADE_MS = 150;

// Where `item` (a layer's item) starts on the bar: the Início when it is the
// song's media, else 0.
export function startFrom(live, item) {
    const starts = live?.content?.starts;
    const at = Number(starts?.at);
    return starts?.url && item?.url === starts.url && at > 0 ? at : 0;
}

// What a show op of the song's media adds to start at the Início.
export function startArgs(starts, url) {
    const at = Number(starts?.at);
    return url && starts?.url === url && at > 0 ? { position: at, fadeIn: START_FADE_MS } : {};
}

// A player op that never seeks before the Início (⏮, −10, the drag, the
// phone): `from` in the file's time.
export function fromOp(op, from) {
    if (!op || !(from > 0) || op[0] !== "transport" || op[1]?.action !== "seek") return op;
    return [op[0], { ...op[1], time: Math.max(from, Number(op[1].time) || 0) }];
}
