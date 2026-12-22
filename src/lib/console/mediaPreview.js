// The Prévia holds a finished stage (stage.js), not the row it came from: a
// file that arrives, a new Início, a lyric corrected on another computer
// would only reach it when picked again. These say when it is built again
// from the rows as they are now, always with the version of the playback the
// item picked (stage.takeId, mediaTakes.js). Pure, tested; Console.jsx runs it.
import { stageFromMedia, stageFromSong } from "./stage.js";
import { mediaOfFile, songForTake, takesOf, withTake } from "./mediaTakes.js";
import { songsForPlayback } from "./videoSound.js";
import { slideOnAirAfterEdit } from "./slideEdit.js";
import { presentationBlock } from "../presentation.js";

// A prepared media row is live data: once sync has delivered its file (or a
// PDF's pages are ready), rebuild the preview from the current row.
export const mediaPreviewReady = (stage, row, blocked = false) => Boolean(
    row && (stage?.blocked || stage?.missing) && !row.missing && !row.syncing && !blocked,
);

const holds = (row, takeId) => !takeId || takesOf(row).some((t) => t.id === takeId);
const SONG = "song:";

// What the console does with the Prévia now that the rows changed: null
// (nothing), or { stage, ready, lyric }. ready: it was waiting for its file
// and can go now; lyric: a song's title or words are others. Neither = a
// silent change (its file, its Início, its marks).
export function refreshedPreview(prev, { songs = [], media = [], themes = [] } = {}) {
    if (!prev || prev.airSlide || prev.theme) return null;
    return String(prev.id || "").startsWith(SONG) ? songAgain(prev, { songs, media, themes }) : mediaAgain(prev, { songs, media, themes });
}

function mediaAgain(prev, { songs, media, themes }) {
    const row = prev.args?.id ? media.find((m) => m.id === prev.args.id) : null;
    // The version it was built with is gone from the row: never another in its place.
    if (!row || !holds(row, prev.takeId)) return null;
    const now = withTake(row, prev.takeId);
    const waiting = Boolean(prev.blocked || prev.missing);
    if (waiting && !mediaPreviewReady(prev, now, presentationBlock(now))) return null;
    if (!waiting && prev.id !== `media:${row.id}`) return null;
    const built = stageFromMedia(row, { songs, themes, takeId: prev.takeId || "", toVideo: prev.op === "video.show" });
    const stage = prev.args.ref ? { ...built, args: { ...built.args, ref: { ...(built.args.ref || {}), ...prev.args.ref } } } : built;
    if (waiting) return { stage, ready: true, lyric: false };
    // Ready already: only what it plays and its name. The still and the
    // length are the backfills' (a rebuild for each would never end).
    if (stage.op !== prev.op || ["url", "position", "title"].every((k) => (stage.args[k] ?? null) === (prev.args[k] ?? null))) return null;
    return { stage, ready: false, lyric: false };
}

// What a song's stage draws and plays; not whether its file is here.
const songKey = (s) => JSON.stringify([s.title, s.slides, s.video || null, s.playback || null, s.playbackKind || null, { ...s.args, ref: null }]);
const wordsOf = (s) => JSON.stringify([s.title, (s.slides || []).map((x) => x?.text || "")]);
const atSameWords = (prev, stage) => ({ ...stage, index: slideOnAirAfterEdit(prev.slides, prev.index, stage.slides) });

function songAgain(prev, { songs, media, themes }) {
    const song = songs.find((x) => prev.id === SONG + x.id);
    // `stopped`: the item Esc took off, kept as it was on air (lastOnAir.js).
    if (!song || prev.stopped !== undefined) return null;
    const file = prev.takeId ? mediaOfFile(media, song.audio_url) : null;
    if (prev.takeId && !holds(file, prev.takeId)) return null;
    const stage = stageFromSong(file ? songForTake(song, file, prev.takeId) : song, prev.args?.ref || {}, themes);
    const ready = Boolean(prev.missing && !stage.missing);
    if (!ready && songKey(stage) === songKey(prev)) return null;
    return { stage: atSameWords(prev, stage), ready, lyric: wordsOf(stage) !== wordsOf(prev) };
}

// A song just saved here (`row` as the store has it: it names one file of its
// Mídia row). It plays the version asked for while the row still holds it,
// else the default, with the file's cut and key (songsForPlayback) — never
// the raw row, whose follow, Início and Fim named the default's file while
// another version played.
function savedStage(row, { media, themes, ref, take }) {
    const song = songsForPlayback([row], media)[0];
    const file = mediaOfFile(media, song.audio_url);
    const picked = file ? take(file) : null;
    return stageFromSong(picked ? songForTake(song, file, picked) : song, ref || {}, themes);
}

// The Prévia's song saved again, on the same words.
export function songSavedPreview(prev, row, { media = [], themes = [] } = {}) {
    return atSameWords(prev, savedStage(row, { media, themes, ref: prev.args?.ref, take: (file) => (holds(file, prev.takeId) ? prev.takeId : "") }));
}

// The song on air saved again: the version playing now, whichever the item
// had picked (the live state keeps only its file).
export function songSavedOnAir(live, row, { media = [], themes = [] } = {}) {
    const c = live.content;
    const urls = [c.follow?.url, c.ends?.url, c.starts?.url, live.audio?.url, live.video?.url, live.media?.url].filter(Boolean);
    const take = (file) => { const takes = takesOf(file); return urls.map((u) => takes.find((t) => t.file_url === u)?.id).find(Boolean) || ""; };
    return savedStage(row, { media, themes, ref: c.ref, take });
}
