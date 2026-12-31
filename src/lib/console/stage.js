// A "stage" is what the console prepares in the Prévia: one item (a song, a
// passage, a media file, a communication piece, a tool) as the live-state
// operation that would put it on air, plus what the console needs to show it
// (title, slides, a start index). Pure: no I/O, no React.
import { passageContent } from "./content.js";
import { songStage } from "./songStage.js";
import { syncedSongsForMedia } from "./videoSound.js";
import { noticeLabel } from "./notice.js";
import { forSequence } from "./noticeList.js";
import { noticeHere } from "./noticeFiles.js";
import { materialStage, materialMeta, materialProblem } from "./school.js";
import { materialFile } from "./materialFile.js";
import { passageOf, chapterOf, chapterOnAir, howOf, airPassage, slideWithVerse, rebuiltIndex, verseNear } from "./bibleVerses.js";
import { presentationStage, presentationBlock, pagesOf, playsInSequence } from "../presentation.js";
import { chunkText } from "./textBudget.js";
import { rowStart } from "./mediaEnd.js";
import { START_FADE_MS } from "./songEnd.js";
import { songForTake, takesOf, withTake } from "./mediaTakes.js";
import { mmss } from "./libraryRows.js";

// A Mídia file's own Início (Media.start_at, "Início e fim…", 2026-12-07):
// its show op starts there with a short fade in, as a song's (songEnd.js
// startArgs); the live state already takes `position`/`fadeIn`.
const fromStart = (media) => { const at = rowStart(media); return at === null ? {} : { position: at, fadeIn: START_FADE_MS }; };

const KIND_LABEL = { lyrics: "Música", bible: "Bíblia", text: "Texto", presentation: "Apresentação", media: "Mídia", piece: "Aviso", tool: "Ferramenta", video: "Vídeo", audio: "Áudio" };

// A song's media (Song.audio_url): a video goes to the video channel with
// the lyrics, a playback to the audio channel; "Só o som do vídeo" plays
// the video as the playback (`songMedia`, videoSound.js).
// A song whose playback has versions (mediaTakes.js) carries the key of the
// one that plays as `playKey`: the Palco gets that key and the chords in it
// (contentInKey); its slides and marks are the same in every version.
// A file that is not here never holds the lyrics back (songStage.js).
export const stageFromSong = (song, ref = {}, themes = []) => songStage(song, ref, themes);

export function stageFromPassage(passage, ref = {}) {
    const content = passageContent(passage, ref);
    return { kind: "bible", id: `passage:${passage.id || passage.reference}`, title: passage.reference || "", meta: passage.version || "", slides: content.slides, index: 0, op: "content.show", args: { ...content, kind: "bible" } };
}

// Verses of one chapter (bibleVerses.js): one verse is its whole chapter
// from there (only a move when that chapter is on air: `onAir` is the passage
// the church reads now, passageSeen in airActions.js); several are that
// passage. Null when nothing fits.
// pair: a second edition of the chapter ({ verses, version }, the Bíblia's
// "2ª versão"): each slide carries its text (bibleVerses.js). how: the
// verses per slide, for a chapter too; look: the church's display now
// (lookDefaults(…).bible), so a chapter on air shown otherwise is sent
// again. A range keeps its verses in its ref (nums), so the Bíblia's bar
// can rebuild it on air (stageRebuiltOnAir). fit: the Bíblia theme's
// measure ({ limit, split }, textBudget.js), how much a slide holds.
export function stageFromVerses({ verses, nums, how = "auto", version, book, chapter, onAir = null, pair = null, look = null, fit = null }) {
    if (nums.length > 1) return rangeStage({ verses, nums, how, version, book, chapter, pair, fit });
    if (!nums.length) return null;
    const ch = chapterOf({ verses, n: nums[0], how, version, book, chapter, pair, fit });
    if (!ch) return null;
    // The chapter on air, grouped as now: the slide holding that verse.
    if (chapterOnAir(onAir, { book, chapter, version, version2: ch.ref.version2, how, look, fit })) return { ...stageAirSlide(onAir, slideWithVerse(onAir.slides, nums[0]), ch.id), title: ch.title };
    return { ...stageFromPassage(ch.passage, ch.ref), id: ch.id, title: ch.title, index: ch.index };
}

function rangeStage({ verses, nums, how, version, book, chapter, pair, fit = null }) {
    const p = passageOf({ verses, nums, how, version, book, chapter, pair, fit });
    if (!p) return null;
    const version2 = p.slides.some((s) => s.pair) ? pair.version : null;
    return stageFromPassage({ reference: p.reference, text: p.text, slides: p.slides, version }, { book, chapter, version, ...(version2 ? { version2 } : {}), how: howOf(how), nums: [...nums].sort((a, b) => a - b) });
}

// The passage on air rebuilt with the Bíblia bar's settings now (owner
// 2026-10-22: they reach the screens at once): its chapter read again
// (`verses`, in `version`, with `pair`), grouped by `how`, the verse on air
// still on screen. Null when the content on air is not one the Bíblia can
// rebuild (airPassage) or its verses are not in that edition.
export function stageRebuiltOnAir(onAir, { verses, version, how, pair = null, fit = null }) {
    const t = airPassage(onAir);
    if (!t || !verses?.length) return null;
    const verse = verseNear(verses, t.verse);
    const at = { verses, how, version, book: t.book, chapter: t.chapter, pair, fit };
    const st = t.nums ? rangeStage({ ...at, nums: t.nums }) : stageFromVerses({ ...at, nums: [verse] });
    return st ? { ...st, index: rebuiltIndex(onAir, st.slides, verse) } : null;
}

// fit: the Texto theme's measure ({ limit, split }, textBudget.js): with
// "Quando não cabe › Dividir em mais slides" a text longer than a slide
// holds becomes several (owner 2026-10-29, F3 = A); else one, shrunk to fit.
export function stageFromText(title, text, fit = null) {
    // With no look of its own: the Texto theme dresses it when sent (themes.js).
    const parts = fit?.split && String(text || "").length > fit.limit ? chunkText(text, fit.limit) : [];
    const slides = parts.length > 1 ? parts.map((t) => ({ text: t })) : [{ text }];
    return { kind: "text", id: `text:${title}`, title, meta: "Texto", slides, index: 0, op: "content.show", args: { kind: "text", title, slides, inherit: { look: true, background: true } } };
}

// A Media row: videos and images go to the main projector's media layer; a
// video can be sent to the video screens instead (toVideo). An audio file
// goes to the audio channel: it plays under whatever the screens show. A PDF
// with its pages is a presentation (src/lib/presentation.js): its pages are
// the slides. A PDF still being prepared, or a PowerPoint, shows in the
// Prévia but cannot go on air (`blocked` says why).
// `takeId`: the version of the row a Setlist item picked (ServiceItem.take_id,
// mediaTakes.js; none = its default): that take's file plays, under the row's
// one lyric, cut and name; the stage keeps it, so the Prévia built again
// (mediaPreview.js) never swaps it for the default.
export function stageFromMedia(row, { toVideo = false, songs = [], themes = [], ref = {}, takeId = "" } = {}) {
    const media = withTake(row, takeId);
    const picked = takeId && takesOf(row).some((t) => t.id === takeId) ? { takeId } : {};
    if (!toVideo && !media.missing && !media.syncing && ["video", "audio"].includes(media.type) && media.file_url) {
        const linked = syncedSongsForMedia(row, songs).map((song) => songForTake(song, row, takeId));
        const lyric = (song) => { const s = stageFromSong(song, { ...ref, mediaId: media.id }, themes); return { ...s, duration: s.duration || media.duration || 0 }; };
        if (linked.length === 1) return lyric(linked[0]);
        if (linked.length > 1) return { kind: "media", id: `media:${media.id}`, title: media.title || "", meta: "Várias letras sincronizadas", slides: [], index: 0, op: "media.show", args: { id: media.id, kind: media.type, ref }, versions: linked.map(lyric), blocked: "Escolha a versão da letra para este arquivo." };
    }
    if (media.type === "pdf" && pagesOf(media).length) return presentationStage(media);
    const kind = media.type === "video" && media.file_url?.includes("youtu") ? "youtube" : media.type;
    const item = { kind, url: media.file_url, title: media.title || "", duration: media.duration || undefined, id: media.id, poster: media.thumbnail_url || undefined, ...fromStart(media) };
    if (kind === "audio") return { kind: "audio", id: `media:${media.id}`, title: media.title || "", meta: "Áudio", slides: [], index: 0, op: "audio.show", args: item, ...picked, missing: Boolean(media.missing) };
    const blocked = presentationBlock(media);
    return { kind: toVideo ? "video" : "media", id: `media:${media.id}`, title: media.title || "", meta: KIND_LABEL[kind] || media.type, slides: [], index: 0, op: toVideo ? "video.show" : "media.show", args: item, ...picked, missing: Boolean(media.missing), ...(blocked ? { blocked } : {}) };
}

// "Tocar como fundo musical" (owner 2026-12-01): a video or an audio file of
// the computer played for its sound alone, no picture on air, marked `bed` so
// Esc leaves it playing (shared/live-state.mjs clear). null for a YouTube link
// (it never plays hidden) or anything that is not a video or an audio.
export function stageAsBed(row, takeId = "") {
    const media = row ? withTake(row, takeId) : row;
    if (!media || !["audio", "video"].includes(media.type) || String(media.file_url || "").includes("youtu")) return null;
    const args = { kind: media.type, url: media.file_url, title: media.title || "", duration: media.duration || undefined, id: media.id, bed: true, ...fromStart(media) };
    return { kind: "audio", id: `bed:${media.id}`, title: media.title || "", meta: "Fundo musical", slides: [], index: 0, op: "audio.show", args, missing: Boolean(media.missing) };
}

// Several audio files played one after the other (music before the service,
// during the offering): the player's Anterior / Próximo move through them.
export function stageFromAudioList(list) {
    const items = list.map((m) => ({ kind: "audio", url: m.file_url, title: m.title || "", id: m.id, duration: m.duration || undefined }));
    return { kind: "audio", id: `audios:${list.map((m) => m.id).join(",")}`, title: `${list.length} áudios em sequência`, meta: "Áudio", slides: [], index: 0, op: "audio.playlist", args: { items, index: 0 } };
}

// Pictures and videos shown one after the other on the projector (images
// for their duration, videos to the end); the projector moves on by itself.
// PDFs and PowerPoints are left out (playsInSequence): a PDF goes on air by
// itself, page by page.
export function stageFromMediaList(all) {
    const list = all.filter(playsInSequence);
    const items = list.map((m) => ({ kind: m.type === "video" && m.file_url?.includes("youtu") ? "youtube" : m.type, url: m.file_url, title: m.title || "", id: m.id, duration: m.duration || undefined, poster: m.thumbnail_url || undefined }));
    return { kind: "media", id: `medias:${list.map((m) => m.id).join(",")}`, title: `${list.length} mídias em sequência`, meta: "Mídia", slides: [], index: 0, op: "media.playlist", args: { items, index: 0 }, missing: list.some((m) => m.missing) };
}

// title: the name the link goes by (a pedido's), else "Vídeo do YouTube".
export function stageFromYouTube(url, title = "") {
    const name = String(title || "").trim() || "Vídeo do YouTube";
    return { kind: "video", id: `yt:${url}`, title: name, meta: "YouTube", slides: [], index: 0, op: "video.show", args: { kind: "youtube", url, title: name } };
}

// A CommunicationVideo row (src/lib/console/notice.js): countdown, timer,
// attention, announcement, image + text. `from`: the row it was made of, when
// something of it is gone and stays out (noticeFiles.js).
export function stageFromPiece(piece) {
    const { item, missing } = noticeHere(piece);
    return { kind: "piece", id: `piece:${piece.id}`, title: piece.title || piece.text || "", meta: noticeLabel(piece.type), slides: [], index: 0, op: "communication.show", args: { item }, ...(piece.gone ? { from: [piece] } : {}), ...(missing ? { missing } : {}) };
}

// Every aviso one after the other ("Tocar todos"), on a loop: each for its
// duration. One with none stays out (`left`: their names, noticeList.js), and
// so does one whose picture is gone; `from`: the whole list, when anything of
// it stayed out, so what comes back is in it again (mediaPreview.js).
export function stageFromPieceList(all) {
    const { list: ends, left } = forSequence(all);
    const here = ends.map(noticeHere).filter((n) => !n.missing).map((n) => n.item);
    const list = here.length ? here : ends;
    return { kind: "piece", id: `pieces:${list.map((p) => p.id).join(",")}`, title: `${list.length} avisos em sequência`, meta: "Avisos", slides: [], index: 0, op: "communication.show", args: { playlist: list, index: 0 }, ...(left.length ? { left } : {}), ...(left.length || all.some((p) => p.gone) ? { from: all } : {}), ...(ends.length && !here.length ? { missing: true } : {}) };
}

// A timer's name, the same in its Setlist row (plannerAdd.js timerRow), in the
// Prévia and on air: "Timer 10 min", "Timer 5:30".
export const timerTitle = (seconds) => `Timer ${seconds % 60 ? mmss(seconds) : `${seconds / 60} min`}`;
// `seconds`: a Setlist timer's own length, which need not be whole minutes
// (DEZ-432, DEZ-163: "Timer 1:30" counted from 2:00).
// `bell`: it rings as it ends, the Escola's Timer de discussão alone (owner
// 2026-12-27, DEZ-350); the count before a culto ends in silence.
export function stageFromTool(mode, { text = "", minutes = 5, seconds = minutes * 60, bell = false } = {}) {
    const titles = { clock: "Relógio", stopwatch: "Cronômetro", timer: timerTitle(seconds), freetext: "Texto livre" };
    const args = { mode, text };
    if (mode === "timer") args.durationMs = seconds * 1000;
    if (bell) args.bell = true;
    return { kind: "tool", id: `tool:${mode}:${text}:${seconds / 60}`, title: titles[mode], meta: "Ferramenta", slides: mode === "freetext" ? [{ text }] : [], index: 0, op: "tool.show", args };
}

// An Escola bíblica material (BibleMaterial, src/lib/console/school.js):
// slides, text and the activities as slides (a quiz question carries its
// options and answer, revealed on the same slide: content.reveal), video and
// image through the media layer. The teacher's notes ride along for the
// console and the stage screen (content.stage.notes, and each question's in
// content.stage.slide_notes; a video's or a picture's on the media item,
// DEZ-340), never the projector. `media`: the rows its file is looked up in
// (materialFile.js); one that is gone is refused, one still coming goes when
// it is here (its address waits, sendBlock).
export function stageFromMaterial(m, media = []) {
    const notes = String(m.description || "").trim();
    const meta = materialMeta(m);
    if (m.type === "video" || m.type === "image") {
        const file = materialFile(m, media);
        if (!file) return { ...stageFromText(m.title || "Material", m.title || ""), id: `material:${m.id}`, meta, notes, missing: true };
        const s = stageFromMedia(file);
        const args = notes ? { ...s.args, notes } : s.args;
        const blocked = materialProblem(m, args, s.op);
        return { ...s, args, id: `material:${m.id}`, meta, notes, missing: Boolean(file.missing && !file.syncing), ...(blocked ? { blocked } : {}) };
    }
    const { slides, slideNotes } = materialStage(m);
    const style = { text_color: m.text_color || "", background_image: m.background_image || "", background_color: m.background_image ? "" : (m.background_color || "") };
    // The Texto theme fills what the material leaves at the factory look.
    const ownBg = Boolean(m.background_image || m.background_color);
    const args = { kind: "text", ref: { materialId: m.id }, title: m.title || "", slides: slides.length ? slides : [{ text: m.title || "" }], style, stage: notes || slideNotes.length ? { notes, musician_notes: notes, material: m.title || "", ...(slideNotes.length ? { slide_notes: slideNotes } : {}) } : {}, inherit: { look: !m.text_color || m.text_color.toLowerCase() === "#ffffff", background: !ownBg } };
    // Too long for the live state: refused before the Fundo goes out, the Prévia says why.
    const blocked = materialProblem(m, args);
    return { kind: "text", lesson: true, id: `material:${m.id}`, title: m.title || "", meta, slides: args.slides, index: 0, op: "content.show", args, notes, slideNotes, ...(blocked ? { blocked } : {}) };
}

// A history entry (live.history[i]) back as a stage, for "Voltar ao anterior"
// (restore.js historyStage, what the lists call). The Fundo it was over, when
// it was not the papel de parede (entry.background, live-batch.mjs), goes back
// with it as a send's does (fundoOps: the padlock holds). `back`: a song in it
// gets its video or playback from the lists (songBack.js).
export function stageFromHistory(entry, restoreArgs, startOf) {
    const [op, restored] = restoreArgs(entry, startOf);
    const args = entry.background && (op === "content.show" || op === "tool.show") ? { ...restored, fundo: { ...entry.background } } : restored;
    const slides = entry.layer === "content" ? entry.data.slides : [];
    const kind = entry.layer === "content" ? entry.data.kind : entry.layer === "communication" ? "piece" : entry.layer;
    return { kind, id: `history:${entry.at}`, title: entry.title, meta: "Esteve no ar", slides, index: entry.layer === "content" ? entry.data.index : 0, op, args, ...(entry.layer === "content" ? { back: true } : {}) };
}

// Another slide of what is on air, prepared in the Prévia: sending it only
// moves the live slide (content.goTo), so the song is not restarted.
// `airAt`: the startedAt of the item it belongs to. Once something else is on
// air it is stale: Enter would have moved the NEW song to that slide number
// (audit 2026-11-26, UX-001), so the console drops it (airSlideStale in
// lastOnAir.js).
export function stageAirSlide(content, index, id) {
    return { kind: content.kind, id, title: content.title, meta: "Slide no ar", slides: content.slides, index, op: "content.goTo", args: {}, airSlide: true, airAt: content.startedAt ?? null };
}


// The operation that puts a stage on air, starting at its chosen slide.
export function stageOp(stage) {
    if (!stage) return null;
    if (stage.op === "content.goTo") return ["content.goTo", { index: stage.index, ...(stage.airAt ? { of: stage.airAt } : {}) }];
    const args = stage.slides.length ? { ...stage.args, index: stage.index } : stage.args;
    return [stage.op, args];
}

// The same stage at another slide (the console's selection in the Prévia).
export const stageAt = (stage, index) => ({ ...stage, index: Math.max(0, Math.min(stage.slides.length - 1, index)) });

// Which stage a live document is showing, so lists can mark "no ar".
export function liveStageId(state) {
    if (!state) return null;
    if (state.tool) return `tool:${state.tool.mode}`;
    if (state.communication) return state.communication.item?.id ? `piece:${state.communication.item.id}` : "piece";
    if (state.media) return state.media.id ? `media:${state.media.id}` : `media:${state.media.url}`;
    if (state.content) {
        const r = state.content.ref || {};
        if (r.songId) return `song:${r.songId}`;
        if (r.materialId) return `material:${r.materialId}`;
        if (r.passageId) return `passage:${r.passageId}`;
        // A presentation is its Media row, as in the Mídia's lists.
        if (r.mediaId) return `media:${r.mediaId}`;
        return `${state.content.kind}:${state.content.title}`;
    }
    return null;
}

export const kindLabel = (kind) => KIND_LABEL[kind] || kind;
