// The Prévia holds a finished stage (stage.js), not the row it came from: a
// file that arrives, a new Início, a lyric corrected on another computer
// would only reach it when picked again. These say when it is built again
// from the rows as they are now, always with the version of the playback the
// item picked (stage.takeId, mediaTakes.js). Pure, tested; Console.jsx runs it.
import { stageFromMaterial, stageFromMedia, stageFromSong, stageFromPiece, stageFromPieceList } from "./stage.js";
import { materialFile, rowOfAddress } from "./materialFile.js";
import { mediaOfFile, songForTake, takesOf, withTake } from "./mediaTakes.js";
import { songsForPlayback } from "./videoSound.js";
import { slideOnAirAfterEdit } from "./slideEdit.js";
import { withItsSound } from "./songBack.js";
import { playbackCameBack } from "./songStage.js";
import { isLocalMedia } from "./cultoFiles.js";
import { presentationBlock } from "../presentation.js";

// A prepared media row is live data: once sync has delivered its file (or a
// PDF's pages are ready), rebuild the preview from the current row.
export const mediaPreviewReady = (stage, row, blocked = false) => Boolean(
    row && (stage?.blocked || stage?.missing) && !row.missing && !row.syncing && !blocked,
);

const holds = (row, takeId) => !takeId || takesOf(row).some((t) => t.id === takeId);
const SONG = "song:";

// What the console does with the Prévia now that the rows changed: null
// (nothing), or { stage, ready, lyric }. ready: it was waiting for its file,
// or would go without its playback, and the file is here now; lyric: a
// song's title or words are others. Neither = a silent change (its file, its
// Início, its marks).
// `materialMedia`: where an Escola material finds its file (useLibrary).
export function refreshedPreview(prev, { songs = [], media = [], themes = [], pieces = [], materials = [], materialMedia = media } = {}) {
    if (!prev || prev.airSlide || prev.theme) return null;
    if (prev.back) return backAgain(prev, { songs, media });
    if (prev.kind === "piece") return pieceAgain(prev, pieces);
    if (String(prev.id || "").startsWith("material:")) return materialAgain(prev, { materials, media: materialMedia });
    return String(prev.id || "").startsWith(SONG) ? songAgain(prev, { songs, media, themes }) : mediaAgain(prev, { songs, media, themes });
}

// An Escola material with a file: found again (Localizar…), or the same file
// at another address (its link downloaded). A material edited is not followed:
// the list still catching up would undo the one just saved.
function materialAgain(prev, { materials, media }) {
    const row = materials.find((m) => prev.id === `material:${m.id}`);
    const built = row && (prev.missing || prev.args?.url) ? stageFromMaterial(row, media) : null;
    if (!built?.args.url || built.missing) return null;
    // Only a file seen on the disk is back: not one no list knows (yet).
    if (prev.missing && isLocalMedia(built.args.url) && materialFile(row, media).missing !== false) return null;
    const stage = prev.args.ref ? { ...built, args: { ...built.args, ref: prev.args.ref } } : built;
    if (prev.missing) return { stage, ready: true, lyric: false };
    if (built.args.url === prev.args.url || rowOfAddress(prev.args.url, media)?.file_url !== built.args.url) return null;
    return { stage, ready: false, lyric: false };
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
    // length are the backfills' (a rebuild for each would never end). One
    // with several lyrics now would open its question by itself: left alone.
    if (stage.versions || stage.op !== prev.op || ["url", "position", "title"].every((k) => (stage.args[k] ?? null) === (prev.args[k] ?? null))) return null;
    return { stage, ready: false, lyric: false };
}

// What a song's stage draws and plays, or why it plays nothing (songStage.js).
const songKey = (s) => JSON.stringify([s.title, s.slides, s.video || null, s.playback || null, s.playbackKind || null, s.noPlayback?.why || null, { ...s.args, ref: null }]);
const wordsOf = (s) => JSON.stringify([s.title, (s.slides || []).map((x) => x?.text || "")]);
const atSameWords = (prev, stage) => ({ ...stage, index: slideOnAirAfterEdit(prev.slides, prev.index, stage.slides) });

function songAgain(prev, { songs, media, themes }) {
    const song = songs.find((x) => prev.id === SONG + x.id);
    // `stopped`: the item Esc took off, kept as it was on air (lastOnAir.js).
    // A list still catching up with a song saved here has the older one.
    if (!song || prev.stopped !== undefined || String(song.updated_date || "") < String(prev.stamp || "")) return null;
    const file = prev.takeId ? mediaOfFile(media, song.audio_url) : null;
    if (prev.takeId && !holds(file, prev.takeId)) return null;
    const stage = stageFromSong(file ? songForTake(song, file, prev.takeId) : song, prev.args?.ref || {}, themes);
    const ready = playbackCameBack(prev, stage, songs, media);
    // Its playback only looks back: nobody has seen the file here yet (KERYX opening).
    if (prev.noPlayback && !ready && isLocalMedia(stage.playback || stage.video)) return null;
    if (!ready && songKey(stage) === songKey(prev)) return null;
    return { stage: atSameWords(prev, stage), ready, lyric: wordsOf(stage) !== wordsOf(prev) };
}

// A song brought back (songBack.js) stays as it was on air: only its playback,
// not here when it was picked, is still waited for.
function backAgain(prev, { songs, media }) {
    const stage = withItsSound(prev, { songs, media });
    return playbackCameBack(prev, stage, songs, media) ? { stage, ready: true, lyric: false } : null;
}

// What the console says of a Prévia that was waiting and can go now (`ready`).
export const readySay = (prev, stage) => (prev?.noPlayback ? `O ${prev.noPlayback.word} de “${stage.title}” chegou e está pronto na Prévia.` : `${stage.title || "Arquivo"} chegou e está pronto na Prévia.`);

// An aviso (CommunicationVideo) rides whole in its stage, so one corrected
// in its editor went on air with the old text (DEZ-373). The Prévia with
// `row` in its place: the aviso itself, still the Setlist's item it was; its
// entry in Tocar todos (saved with no duration it leaves it: noticeList.js);
// `draft`: a new one put there before it had a row (NoticeEditor.jsx). Any
// other Prévia: the same object.
export function prevAfterNoticeSave(prev, row, { draft = false, was = row?.id } = {}) {
    if (!prev || !row?.id) return prev;
    if (prev.id === `piece:${row.id}` || prev.id === `piece:${was}` || (draft && prev.id === "piece:rascunho")) {
        const stage = stageFromPiece(row);
        return { ...stage, args: { ...prev.args, ...stage.args } };
    }
    const list = prev.kind === "piece" && prev.args?.playlist ? prev.from || prev.args.playlist : null;
    if (!list?.some((p) => p.id === row.id)) return prev;
    return listAgain(prev, list.map((p) => (p.id === row.id ? row : p)), row);
}
// Tocar todos with these rows in place of its own: the same item of the
// Prévia, at the aviso it was on. Nobody left to go round: `saved`, the one
// that changed, alone as it is now.
function listAgain(prev, rows, saved) {
    const { playlist: was, index = 0 } = prev.args;
    const stage = stageFromPieceList(rows);
    const { playlist } = stage.args;
    if (!playlist.length) return stageFromPiece(saved);
    const at = Math.max(0, playlist.findIndex((p) => p.id === was[index]?.id));
    return { ...stage, id: prev.id, meta: prev.meta, args: { ...prev.args, playlist, index: at } };
}

// The same from the list, when another computer saved it: only a row newer
// than the copy (one saved here is in the Prévia before the list is read again).
// And its files as the list knows them now: one gone, or back (noticeFiles.js).
function pieceAgain(prev, pieces) {
    const had = prev.from || prev.args?.playlist || [prev.args?.item];
    const rows = had.map((p) => {
        const row = p && pieces.find((x) => x.id === p.id);
        if (!row) return p;
        if (String(row.updated_date || "") > String(p.updated_date || "")) return row;
        const older = String(row.updated_date || "") < String(p.updated_date || "");
        if (older || String(row.gone || "") === String(p.gone || "")) return p;
        const { gone: _was, ...copy } = p;
        return row.gone ? { ...copy, gone: row.gone } : copy;
    });
    if (rows.every((r, i) => r === had[i])) return null;
    const list = prev.args?.playlist;
    const one = list ? null : stageFromPiece(rows[0]);
    const stage = one ? { ...one, args: { ...prev.args, ...one.args } } : listAgain(prev, rows, rows.find((r, i) => r !== had[i] && list.some((p) => p.id === r.id)));
    return { stage, ready: Boolean(prev.missing && !stage.missing), lyric: false };
}

// Is that aviso on the screens (alone, or in the sequence playing)?
export const noticeOnAir = (live, id) => Boolean(live?.communication && [live.communication.item, ...(live.communication.playlist || [])].some((p) => p?.id === id));

// Editar vídeo and Marcar os tempos save the cut on the file and on the song
// at once, and the lists are read again a moment later: with the old cut still
// in them, a Fim moved while the song was on air went back to where it was.
// `row`: the file as the store has it now (null: the list as it is).
export const withCutOf = (media, row) => (row ? media.map((m) => (m.id === row.id ? { ...m, start_at: row.start_at, end_at: row.end_at, end_fade: row.end_fade } : m)) : media);

// A song just saved here (`row` as the store has it: it names one file of its
// Mídia row). It plays the version asked for while the row still holds it,
// else the default, with the file's cut and key (songsForPlayback) — never
// the raw row, whose follow, Início and Fim named the default's file while
// another version played.
function savedStage(row, { media, themes, ref, take, alone = false }) {
    const song = songsForPlayback([row], media)[0];
    const file = mediaOfFile(media, song.audio_url);
    const picked = file ? take(file) : null;
    const plays = picked ? songForTake(song, file, picked) : song;
    return stageFromSong(alone ? { ...plays, mediaMissing: true } : plays, ref || {}, themes);
}

// The Prévia's song saved again, on the same words (one brought back still is).
export function songSavedPreview(prev, row, { media = [], themes = [] } = {}) {
    const stage = atSameWords(prev, savedStage(row, { media, themes, ref: prev.args?.ref, take: (file) => (holds(file, prev.takeId) ? prev.takeId : "") }));
    return prev.back ? { ...stage, back: true } : stage;
}

// The song on air saved again: the version playing now, whichever the item
// had picked (the live state keeps only its file).
export function songSavedOnAir(live, row, { media = [], themes = [] } = {}) {
    const c = live.content;
    const urls = [c.follow?.url, c.ends?.url, c.starts?.url, live.audio?.url, live.video?.url, live.media?.url].filter(Boolean);
    const take = (file) => { const takes = takesOf(file); return urls.map((u) => takes.find((t) => t.file_url === u)?.id).find(Boolean) || ""; };
    const stage = savedStage(row, { media, themes, ref: c.ref, take });
    // Sent without its playback (songStage.js), its letra automática runs on
    // the live clock: a file that arrived since is not playing, and would stop it.
    const url = stage.playback || stage.video;
    return url && c.follow && !c.follow.url && !urls.includes(url) ? savedStage(row, { media, themes, ref: c.ref, take, alone: true }) : stage;
}
