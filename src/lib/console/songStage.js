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
import { contentInKey } from "./mediaTakes.js";

// Whether the song's file can play here: the row's state, as the lists have
// it (songsForPlayback, songForTake). Not looked at yet counts as here.
export const playbackGone = (song) => Boolean(song?.audio_url && (song.mediaMissing || song.mediaSyncing));

export function songStage(row, ref = {}, themes = []) {
    const gone = playbackGone(row) ? { why: row.mediaSyncing ? "syncing" : "missing", word: songMedia(row).video ? "vídeo" : "playback" } : null;
    const song = gone ? { ...row, audio_url: "" } : row;
    const content = contentInKey(songContent(song, ref, themes), song.playKey);
    return { kind: "lyrics", id: `song:${song.id}`, title: song.title || "", meta: [song.artist, content.stage.song_key, song.bpm && `${song.bpm} bpm`].filter(Boolean).join(" · "), slides: content.slides, index: 0, op: "content.show", args: { ...content, kind: "lyrics" }, ...songMedia(song), ...(gone ? { noPlayback: gone } : {}) };
}

// What the console says of such a stage, as it is prepared and once sent ("":
// nothing is missing).
export function noPlaybackSay(stage, { sent = false } = {}) {
    if (!stage?.noPlayback) return "";
    const { why, word } = stage.noPlayback;
    return `“${stage.title || "Sem título"}” ${sent ? "foi" : "vai"} ao ar sem o ${word}: ${why === "syncing" ? "o arquivo ainda está baixando da sincronização" : "o arquivo não está neste computador"}.`;
}
