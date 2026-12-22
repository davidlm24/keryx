// Lyrics over a video's sound (owner 2026-11-01, the vistoria of 31/10,
// mark M3 = B): a church's worship videos with no lyrics in them, the
// lyrics on the screens and only the video's sound under them. Two doors:
//   1. the song's own switch, "Só o som do vídeo" (`Song.playback_mode`
//      "sound"): its video is sent as its playback, the audio channel
//      playing a video file for its sound (`songMedia`, stageFromSong).
//      A song whose lyrics follow the video's marks is sound only by
//      itself (owner 2026-11-12: marking the times already says the lyrics
//      are what the screens show); "video" keeps the clip on the screens
//      anyway, "" follows the marks;
//   2. the gesture: with a video with sound playing on the projector, a
//      text sent over it (a song with no media of its own, a passage, a
//      text) does what the player's eye does first — `media.toAudio`, the
//      same element, no gap, the picture fading as "Ao tirar do ar" — so
//      the text never hides the video and silences it (`soundStays`).
//      Desfazer brings the video back at the second it is (`audio.toMedia`)
//      and takes the text off (`undoSoundStays`).
// Pure; the console runs it (useConsole's send), never the live state.
// Console only: not in the outputs' path.
import { cutFor, cutPatch } from "./mediaEdit.js";
import { heard } from "../../../shared/live-state.mjs";
import { isVideoUrl } from "./content.js";
import { followModeOf } from "./lyricSync.js";
import { isYouTubeUrl } from "../../utils/youtube.js";
import { clipOver } from "../clipOver.js";
import { prefState } from "../outputPrefs.js";
import { filesOfMedia, defaultTake, takesOf } from "./mediaTakes.js";
import { listOf } from "../rowShape.js";

// What the song editor offers for its media: "switch" (a video file: the
// switch "Só o som do vídeo"), "youtube" (a YouTube link never plays
// hidden: Baixar para a Mídia first) or null (a playback, or nothing).
export function soundModeFor(url) {
    if (!url) return null;
    if (isYouTubeUrl(url)) return "youtube";
    return isVideoUrl(url) ? "switch" : null;
}

// Whether the song's lyrics follow its marks (Avançar sozinha "Pelas
// marcas" with at least one time marked, on a slide or a line). `slides`:
// the editor's draft, else the song's saved ones.
const isMark = (v) => Number.isFinite(v);
export function syncedToMarks(song, slides = song?.slides) {
    if (followModeOf(song, slides) !== "marks") return false;
    return listOf(slides).some((s) => isMark(s?.start)) || listOf(song?.line_starts).some(isMark);
}

// The songs of each file, read once per list (audit PERF-001: the lists ask
// for every row at every render, and each walked the whole library). A list
// that changed is another array (listCache.js, useConsoleData.js), never the
// same one written in place.
const byFile = new WeakMap(); // songs -> Map(audio_url -> its songs)
function songsByFile(songs) {
    let files = byFile.get(songs);
    if (!files) {
        files = new Map();
        for (const song of songs) {
            const url = song?.audio_url;
            if (!url) continue;
            if (files.has(url)) files.get(url).push(song);
            else files.set(url, [song]);
        }
        byFile.set(songs, files);
    }
    return files;
}

// The file may be used by more than one song. Returning every match lets the
// caller ask for a choice instead of silently playing a different lyric.
// A row with versions (mediaTakes.js): a song on any of its files is its lyric.
export function syncedSongsForMedia(media, songs = []) {
    if (!media?.file_url || !["video", "audio"].includes(media.type)) return [];
    const files = songsByFile(songs);
    const found = filesOfMedia(media).map((url) => files.get(url)).filter(Boolean);
    if (found.length < 2) return found.length ? [...found[0]] : [];
    const own = new Set(found.flat());
    return songs.filter((song) => own.has(song));
}

// Read the file cut on both routes, including libraries made before the
// timeline wrote the cut to both records. Never mutate the query cache.
// A song on a row with versions (owner 2026-12-19) plays the row's DEFAULT
// one wherever it is sent from — its file is the row's `file_url`, so the
// song's `audio_url` reads as that — and carries its key as `playKey`
// (stageFromSong transposes the Palco's chords by it). A Setlist item that
// picked another version swaps both again (songForTake).
export function songsForPlayback(songs, files) {
    const byUrl = new Map();
    for (const file of files) for (const url of filesOfMedia(file)) if (!byUrl.has(url)) byUrl.set(url, file);
    return songs.map((song) => {
        if (!song.audio_url || isYouTubeUrl(song.audio_url)) return song;
        const file = byUrl.get(song.audio_url);
        if (!file) return song;
        const patch = cutPatch(song, cutFor(file, song));
        const take = takesOf(file).length ? defaultTake(file) : null;
        const versions = take ? { ...(song.audio_url !== file.file_url ? { audio_url: file.file_url } : {}), ...(take.key ? { playKey: take.key } : {}) } : {};
        if (file.missing === undefined && !Object.keys(patch).length && !Object.keys(versions).length) return song;
        return { ...song, ...patch, ...versions, ...(file.missing !== undefined ? { mediaMissing: Boolean(file.missing), mediaSyncing: Boolean(file.syncing) } : {}) };
    });
}

// Treat a legacy item as the song in the console, including its Autoplay
// watcher. Multiple matches stay as media until the operator picks one.
export function playbackItems(items, media, songs) {
    const byId = new Map(media.map((file) => [file.id, file]));
    return items.map((item) => {
        if (!["VIDEO", "AUDIO"].includes(item.type)) return item;
        const versions = syncedSongsForMedia(byId.get(item.contentId), songs);
        if (versions.length !== 1) return item;
        const [song] = versions;
        return { ...item, type: "SONG", title: song.title || item.title, contentId: song.id };
    });
}

// The same playback summary appears on both sides of the link.
export function playbackSummary(song) {
    if (!song?.audio_url) return "";
    if (song.mediaSyncing) return "Baixando arquivo…";
    if (song.mediaMissing) return "Arquivo indisponível";
    const { video, playbackKind } = songMedia(song);
    const mode = video ? "Vídeo e letra" : playbackKind === "video" ? "Só o som" : "Áudio e letra";
    const slides = listOf(song.slides);
    const marks = slides.filter((slide) => isMark(slide?.start)).length;
    const advance = followModeOf(song);
    const status = advance === "time" ? "Por tempo" : advance === "off" ? "Manual"
        : marks === slides.length && marks ? "Sincronizada" : `${marks}/${slides.length} marcados`;
    return [mode, status].join(" · ");
}

// Whether a song's video plays only as sound, and why: "switch" (the
// church chose it), "marks" (by itself: the lyrics follow the marks), or
// null (the video goes to the screens). Only a video file (never YouTube).
export function songSoundWhy(song, slides) {
    const url = song?.audio_url || "";
    if (!isVideoUrl(url) || isYouTubeUrl(url)) return null;
    const mode = song.playback_mode;
    if (mode === "sound") return "switch";
    if (mode === "video") return null;
    return syncedToMarks(song, slides) ? "marks" : null;
}

// The playback_mode the editor's switch writes: "" while the switch says
// what the song would do by itself (so a song marked later follows its
// marks), else "sound" or "video".
export function soundModeValue(song, on, slides) {
    const byItself = songSoundWhy({ ...song, playback_mode: "" }, slides) === "marks";
    return on === byItself ? "" : on ? "sound" : "video";
}

// Where a song's media goes when it is sent: `video` (the video channel,
// with the lyrics) or `playback` (the audio channel), and `playbackKind`
// "video" when the playback is a video played for its sound.
export function songMedia(song) {
    const url = song?.audio_url || "";
    const sound = Boolean(songSoundWhy(song));
    return {
        video: isVideoUrl(url) && !sound ? url : null,
        playback: url && (!isVideoUrl(url) || sound) ? url : null,
        ...(sound ? { playbackKind: "video" } : {}),
    };
}

// Whether sending `stage` (as `op`) over `live` must first turn the video on
// the projector into sound only: a text (content.show) with no sound of its
// own — a stage with a playback or a video of its own silences the one
// playing, as always (live-state's hush) — over a video file (not YouTube,
// which cannot play hidden) that is playing and can be heard. A clip on the
// video channel is not this: it covers the screens over any text
// (TabletVideoReceiver), and the console says so (underClipSay). A song
// whose own playback is not here (`noPlayback`, songStage.js) is not one with
// no sound of its own: it silences the video as it would have.
export function soundStays(op, stage, live) {
    if (op !== "content.show" || !stage || stage.playback || stage.video || stage.noPlayback) return false;
    const media = live?.media;
    return Boolean(media && media.kind === "video" && heard(media) && !media.playback?.paused);
}

// What the console says when `op` put something on air under a clip of the
// video channel (audit 2026-12-21, DEZ-099: the send succeeded, the Palco had
// the verse and the church kept seeing the clip): the clip stays until it is
// stopped or ends. `after`: the live state once it went; `projPref`: the
// Projeção's settings (a clip it does not receive covers nothing there). ""
// when nothing is covered, or the item brought the clip itself.
const SHOWS = ["content.show", "tool.show", "communication.show", "media.show", "media.playlist"];
export function underClipSay(op, stage, after, projPref) {
    if (!SHOWS.includes(op) || stage?.video || !clipOver(prefState("/Projection", after, projPref)).clip) return "";
    const name = after.video.title ? ` “${after.video.title}”` : "";
    return `O vídeo${name} continua por cima nas telas. Pare o vídeo para mostrar o que você enviou.`;
}

// Desfazer of the gesture, on the live state now: the video back on the
// screens if the audio channel still plays it (`url`), and the text sent
// with it off if it is still the one on air (`startedAt`, its content's).
// Video first, so the screen never shows what is under both.
export function undoSoundStays(live, { url, startedAt }) {
    const ops = [];
    if (live?.audio?.kind === "video" && live.audio.url === url) ops.push(["audio.toMedia", {}]);
    if (live?.content && live.content.startedAt === startedAt) ops.push(["content.clear", {}]);
    return ops;
}
