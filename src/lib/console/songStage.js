// A song as a stage (stage.js stageFromSong), apart so node --test can check
// what a send of it carries. Pure.
//
// The lyrics never wait for the playback (audit 2026-12-21, DEZ-131): a song
// whose video or playback is not on this computer — its file is gone, or the
// sync has not brought it yet — goes on air as a song with no media: every
// slide, no url to refuse or to play, the marks on the live clock. The stage
// says so in `noPlayback` ({ why, word }) and the console repeats it
// (noPlaybackSay). A Media row whose own file is missing is still refused:
// there the file IS the item.
import { songContent } from "./content.js";
import { songMedia } from "./videoSound.js";
import { contentInKey, mediaOfFile, takesOf } from "./mediaTakes.js";

// Whether the song's file can play here: the row's state, as the lists have
// it (songsForPlayback, songForTake). Not looked at yet counts as here.
export const playbackGone = (song) => Boolean(song?.audio_url && (song.mediaMissing || song.mediaSyncing));

// `stamp`: when that row was saved (mediaPreview.js: a list still catching up
// with a song saved here never puts the older lyric back). `duration`: the
// song's own, for the Setlist item made of it (DEZ-430); never in `args`,
// content.show does not know it. `takeId`: the version of its playback the
// item picked, here or not: no other takes its place (in the ref too: a song
// brought back plays the same one, songBack.js).
export function songStage(row, ref = {}, themes = []) {
    const gone = playbackGone(row) ? { why: row.mediaSyncing ? "syncing" : "missing", word: songMedia(row).video ? "vídeo" : "playback" } : null;
    const song = gone ? { ...row, audio_url: "" } : row;
    const { takeId: _was, ...own } = ref;
    const content = contentInKey(songContent(song, song.take ? { ...own, takeId: song.take } : own, themes), song.playKey);
    return { kind: "lyrics", id: `song:${song.id}`, title: song.title || "", meta: [song.artist, content.stage.song_key, song.bpm && `${song.bpm} bpm`].filter(Boolean).join(" · "), slides: content.slides, index: 0, op: "content.show", args: { ...content, kind: "lyrics" }, duration: Number(song.duration) || 0, ...songMedia(song), ...(song.take ? { takeId: song.take } : {}), ...(song.updated_date ? { stamp: song.updated_date } : {}), ...(gone ? { noPlayback: gone } : {}) };
}

// What the lists know of a file: its Media row's (or that version's) state,
// else a song's on it ({ missing, syncing }); null while nobody looked at it.
export function fileKnown(url, songs = [], media = []) {
    const m = mediaOfFile(media, url);
    const f = m && (m.file_url === url ? m : takesOf(m).find((t) => t.file_url === url));
    const s = f ? { mediaMissing: f.missing, mediaSyncing: f.syncing } : songs.find((x) => url && x.audio_url === url);
    return s?.mediaMissing === undefined ? null : { missing: Boolean(s.mediaMissing), syncing: Boolean(s.mediaSyncing) };
}

// A song row just saved (raw, as the store answers) with what the lists know
// of its file: an edit never gives the Prévia, or the air, back a file that
// is not here.
export function withFileState(row, songs, media) {
    const k = row?.audio_url ? fileKnown(row.audio_url, songs, media) : null;
    return k ? { ...row, mediaMissing: k.missing, mediaSyncing: k.syncing } : row;
}

// Whether `stage`, the prepared song built again, has its playback back: a
// file seen on this computer — not one nobody looked at yet (KERYX opening),
// nor a song that no longer has one.
export function playbackCameBack(was, stage, songs, media) {
    if (!was?.noPlayback || stage?.id !== was.id || stage.noPlayback) return false;
    const url = stage.playback || stage.video;
    return Boolean(url) && fileKnown(url, songs, media)?.missing === false;
}

// The orange line over the Prévia while such a song is there (owner
// 2026-12-22, mark 33 = A), or "".
export const noPlaybackLine = (stage) => (stage?.noPlayback ? `Vai ao ar sem o ${stage.noPlayback.word}` : "");

// What the console says of such a stage, as it is prepared and once sent ("":
// nothing is missing, or `was` — the Prévia before — is the same song and it
// was said already: walking its slides says nothing).
export function noPlaybackSay(stage, { sent = false, was = null } = {}) {
    if (!stage?.noPlayback || (was?.noPlayback && was.id === stage.id)) return "";
    const { why, word } = stage.noPlayback;
    return `“${stage.title || "Sem título"}” ${sent ? "foi" : "vai"} ao ar sem o ${word}: ${why === "syncing" ? "o arquivo ainda está baixando da sincronização" : "o arquivo não está neste computador"}.`;
}
