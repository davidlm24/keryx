import { useDraftRecovery } from "./useDraftRecovery";
import { draftTouched } from "@/lib/console/draftRecovery";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { unsavedQuestion } from "@/lib/console/confirm";
import Icon from "./Icon";
import { Panel, Btn, IconBtn, Seg, NumBox, WinBar, useUnloadGuard, Empty } from "./kx";
import { lastInputWasKeyboard } from "./useDialogFocus";
import SyncTimeline, { useWaveform } from "./SyncTimeline";
import { DEFAULT_SPAN, SPANS, spanOf, clampFrom, fracOf, timeOf, followView, showTime, zoomTo, stepAfter, spanWord } from "@/lib/console/timelineView";
import { endGain, START_FADE_MS } from "@/lib/console/songEnd";
import { leadStart } from "@/lib/console/waveform";
import { useConfirm } from "./ConfirmDialog";
import { useWinCol } from "./winLayout";
import SyncMarks from "./SyncMarks";
import PlaybackPicker, { useMediaFromComputer } from "./PlaybackPicker";
import { useLibrary } from "./useConsoleData";
import { useContextMenu } from "./ContextMenu";
import { CfgGroup, CfgDisc, useCfgGroup } from "./settings/parts";
import { soundModeFor, songSoundWhy } from "@/lib/console/videoSound";
import { readSaved } from "@/lib/console/songRepeats";
import { FOLLOW_LABEL, FOLLOW_MODES, followModeOf, slideSeconds, SLIDE_SECONDS_RANGE } from "@/lib/console/lyricSync";
import { cutFor, cutSummary } from "@/lib/console/mediaEdit";
import { isVideoUrl } from "@/lib/console/content";
import { fmtTime, indexAt, nextUnmarked, nextToMark, nextSlideStart, firstUnmarkedSlide, pickRange, clampEnd, clampStart, snap, setMark, recordMark, distribute, markedCount, sameMarks, SPEEDS, SEEK_SECONDS, STEP, END_STEP } from "@/lib/console/lyricSync";
import { anchorIndex, anchorMarks, fmtDelta, marksGive } from "@/lib/console/lrcPick";
import { useVideoCuts, CutsButton, CutsNotes, CropBox } from "./VideoCuts";
import { snapToCut, snapWord, cutsInRange, cutsPlan, SNAP, CROP_START } from "@/lib/console/videoCuts";
import { syncKey, stepRow, heldByEmpty } from "@/lib/console/syncKeys";
import useKeepInView, { useFocusFollows } from "./useKeepInView";
import AlignDialog from "./AlignDialog";
import { runAlign, forgetDecoded } from "./marksAlignClient";
import { hearable, fileName, changedMarks, firstOwner, usedOwner, marksBefore, marksOwner, sameRun, touchAligned, shiftAligned, alignedFrom, nextToCheck, hasRep, saveWhy, alignBand, alignLine, offerWords, runWords, otherWhy } from "@/lib/console/marksAlign";
import { draftOf, draftRows, draftGroups, draftShape, slideStarts, lineTimes, repeatStarts, withStarts, takeLines, innerTimes, innerKeys, placeInner, insertSlide, removeSlide, partNo, partAt, isBlank, afterSlide, cutDraft, undoneDraft, swapDraft, swapEntry, draftSaved, spreadStarts, cutWaiting, againTimes, stopAfter } from "@/lib/console/slideDraft";
import { SlideBar, SlideField, SlideCut, TimeField } from "./SlideField";
import { RepeatChips, RepeatDialog } from "./SlideRepeat";
import KaraokePreview, { bringKaraoke } from "./KaraokePreview";
import { columnOf } from "@/lib/karaoke";
import { STYLES, AT_A_TIME, lineStep, lineStops, draftContent, litNow, recordedAt, linesRead, countLines, lineWhy, putLine, dragLine, recordLine, lineWord, markedWords, innerNames, styleNote, stopTimes } from "@/lib/console/slideLines";
import { setTimes, againRead, againWhy, putAgain, dragAgain, placeSlide, placeWhy, moveSlides, recordAgain, shareOut, firstChange, COUNTS, timesWord, barWord, REPEAT_TIP, repeatsWords, countBack, ordinal, repeatNote, repeatWhy } from "@/lib/console/slideRepeat";
import { menuItem } from "@/lib/console/menuLabels";
import { withText, hasText, lyricsOf, editText, splitText, splitWhy, joinText, joinWhy, addText, copyText, dropText, dropWhy, guessedStarts, guessWords, editWhy, dropQuestion, turnedWords, APART, EMPTY_WORDS } from "@/lib/console/slideText";
import { PARTS, BLANK_HERE, blankAt, leaveWhy, blankSpans, afterWords, blankWords, recWords, recHelp, recFrom, recFromWords, recFromHelp, goldPast, leftBand, endCuts, bandOf } from "@/lib/console/blankSlide";

const isMark = (v) => Number.isFinite(v);
const firstLine = (text) => String(text || "").split("\n").find((l) => l.trim()) || "";

// One timeline for both media and lyrics. The host owns the library
// records, the timeline owns timing, transport and preview preferences.
// Keys: Espaço marks the next slide (recording) or plays / pauses,
// Backspace undoes the last mark, ← / → go back / ahead 2 s, ↑ / ↓ the slide
// before / after, [ / ] speed (syncKeys.js: a focused control keeps its own).
// "Buscar marcas" (owner 2026-10-22, the mockup "Sincronizar · marcas do
// LRCLIB"; SyncMarks.jsx, src/lib/console/lrcPick.js), on the strip under the
// play controls (owner 2026-12-25; `markStrip`): the marks of the recording
// chosen in the list of LRCLIB come in dashed, in that recording's times
// (`sug`), and Salvar waits; Espaço while the playback plays sets the first
// of them where the singing starts and every other mark moves by the same
// amount (`done`, with Desfazer); Pular keeps them as they came. Any other
// change while they are dashed (a time typed, − / +, Aqui, a marker
// dragged, Gravar) makes them ordinary marks and moves only that slide.
// Line by line (owner 2026-11-10): the rows are the sung LINES (`lines`),
// the slides their groups (`groups`: each slide's first line and label);
// a slide comes in at its first marked line, so the split can change later.
// The gold row is always the one Espaço marks: a click on a row, ↑ ↓, its ✕
// or Backspace bring it back there.
// Slide em branco and Depois da letra (owner 2026-12-26; blankSlide.js): a slide
// with no words put in at the time playing now takes the lyrics off, the sound
// goes on. After the last slide the gold is on the list's last row, "Depois da
// letra": Espaço there takes the lyrics off and the music never stops (it marked the
// Fim, 2026-11-12: the Fim is only where the sound ends). A slide that repeats
// (Repete, same day; slideRepeat.js, SlideRepeat.jsx) keeps its number and its
// mark; the gold may be on one of its repetitions (`rep`), which Espaço marks
// between the slide and the next one. Estilo (request 4, same day; slideLines.js,
// KaraokePreview.jsx): in Karaokê with 1 or 2 lines at a time each line or pair
// inside a slide has a time too, between the slide's and the next one's; the gold may
// be on one of them (`rep.row`), and the picture draws the draft as the screens
// will. The video or playback can be chosen here too (PlaybackPicker, the
// computer's files entering the Mídia); Salvar takes it with the marks.
// The Início (owner 2026-11-28, mockup "Cortar o começo da música", C1–C3
// A): where the file starts playing on air (Song.start_at), a white flag
// with the part before it hatched; "Achar o som" puts it a little before the
// first sound. The page keeps the FILE's time (the marks never move); the
// raw value is kept and the one used is clamped (clampStart) to the first
// marked slide and the Fim at every render.
// `mediaOnly` (owner 2026-12-07: "a marcação deve ser uma das funções do
// editor de vídeos / música com o timeline"): a Mídia file with no song —
// "Início e fim…" opens this page on it, only the Início and the Fim with
// its fade; nothing of lyrics, marks or the playback picker. Salvar gives
// back { start_at, end_at, end_fade } (the host saves the Media row). A
// song with media and no slides gets the Início and Fim rows too.
export default function SyncView({ host, mediaOnly = false, title = "", artist = "", slides: slideRows = [], lines = null, groups = null, media: mediaIn = "", duration: songDuration = null, starts: initial = [], end: endIn = null, cameEnd: cameEndIn = undefined, endFade: endFadeIn = null, start: startIn = null, introMode: introIn = "", karaoke: karaokeIn = "", repeats: repeatsIn = null, lyrics = "", canInsert = false, onApply, onClose, escRef, active = true, say }) {
    const [sideBySide, setSideBySide] = useState(() => { try { return localStorage.getItem("keryx.sync.sideBySide") === "1"; } catch { return false; } });
    const [showDetails, setShowDetails] = useState(true);
    const col = useWinCol("mediaedit.side", { name: "Edição", def: 440, min: 340, max: 760, sign: -1 });
    const applyWord = "Salvar";
    const badTime = () => say?.("Esse tempo não foi entendido. Escreva m:ss, como 1:07.");
    const ask = useConfirm();
    // The lines and their slides as they are now: a part with no lyrics
    // inserted here (owner 2026-11-14) is a line of its own (`part`) and a
    // slide of its own, every mark staying where it was.
    // One draft (slideDraft.js, owner 2026-12-26): each slide with its text,
    // its time and, as distances from it, its lines' and its repetitions', which
    // go wherever the slide goes; the page shows and moves one time per slide.
    const savedDurations = host?.song?.follow_mode === "time" ? readSaved(host.song).slides?.map((slide) => slide.duration) : [];
    const opening = useRef(null);
    if (opening.current === null) opening.current = draftOf({ lines, groups, starts: initial, repeats: repeatsIn, seconds: savedDurations });
    if (canInsert && opening.current.length && !hasText(opening.current)) opening.current = withText(opening.current, lyrics);
    const [draft, setDraft] = useState(() => opening.current);
    const shape = useMemo(() => draftShape(draft), [draft]);
    const lineRows = useMemo(() => (lines ? draftRows(draft) : null), [shape]); // eslint-disable-line react-hooks/exhaustive-deps
    const groupsNow = useMemo(() => (groups ? draftGroups(draft) : null), [shape]); // eslint-disable-line react-hooks/exhaustive-deps
    const slides = lineRows || slideRows;
    const byLine = Boolean(lineRows);
    const partsIn = (lineRows || []).filter((r) => r.part).length;
    const n = slides.length;
    const [media, setMedia] = useState(mediaIn || "");
    const [picking, setPicking] = useState(false);
    const pickAnchor = useRef(null);
    const fileRef = useRef(null);
    const { media: libMedia } = useLibrary();
    const mediaFromComputer = useMediaFromComputer(libMedia, ask, say);
    const [finished, setFinished] = useState(false);
    const [picked, setPicked] = useState(() => new Set()); // the slides selected (row indexes)
    const rangeFrom = useRef(null);
    const menu = useContextMenu();
    // Lyrics that are one slide (owner 2026-11-11, option 1): split them
    // here, in 2 or 4 lines, before marking; Salvar takes the split along.
    const [split, setSplit] = useState(0);
    // The slides' words changed here (owner 2026-12-26, request 1; slideText.js):
    // from the first change on the page's slides ARE the lyrics, a stanza each,
    // with the parts put in and the split, and Salvar writes them whole.
    const [edited, setEdited] = useState(false);
    // The row open as a field: { k, text, was, add? } (`add`: a new slide after
    // `k`), or the one being cut in two: { k, at }.
    const [field, setField] = useState(null);
    const [cutting, setCutting] = useState(null);
    const [, openLetra] = useCfgGroup("mediaedit.letra");
    // One time per slide on the page (owner 2026-11-11), on its first line.
    const initialMarks = useRef(null);
    if (initialMarks.current === null) initialMarks.current = slideStarts(opening.current);
    const starts = useMemo(() => slideStarts(draft), [draft]);
    const setStarts = (next, of = draft) => setDraft(withStarts(of, next));
    // The song's Fim and its fade (owner 2026-11-12, F1–F5): where the sound
    // starts to come down and the song leaves the air; and its beginning
    // (I1: "" only the background, "title", "slide").
    const endStart = Number.isFinite(Number(endIn)) && endIn !== null && endIn !== "" ? Number(endIn) : null;
    const fadeStart = Number.isFinite(Number(endFadeIn)) && endFadeIn !== null && endFadeIn !== "" ? Number(endFadeIn) : 3;
    const [end, setEnd] = useState(endStart);
    // The Fim that came with the page or its file, not one set here; null once
    // Manter o Fim answered it (endCuts, blankSlide.js).
    const [cameEnd, setCameEnd] = useState(cameEndIn === undefined ? endStart : cameEndIn);
    const [endFade, setEndFade] = useState(fadeStart);
    const [intro, setIntro] = useState(introIn || "");
    // The song's Estilo ("" Slides; Song.karaoke), saved and undone with the marks.
    const [karaoke, setKaraoke] = useState(karaokeIn || "");
    const startFirst = Number.isFinite(Number(startIn)) && startIn !== null && startIn !== "" && Number(startIn) > 0 ? Number(startIn) : null;
    const [start, setStart] = useState(startFirst); // the Início as the operator put it
    // Undo entries carry the marks and the Fim together.
    const [undo, setUndo] = useState([]);
    const [sel, setSel] = useState(() => (lines && groups?.length ? firstUnmarkedSlide(groups.map((g) => g.first), initial, lines.length) : Math.max(0, nextUnmarked(initial))));
    const [rec, setRec] = useState(null); // the line Espaço marks next while recording (afterLine: Depois da letra)
    // What of the gold slide is chosen, or marked next: a repetition, { line, i } (0: the
    // 2nd time), or in Karaokê one of its lines, { line, row }; null: the slide itself.
    const [rep, setRep] = useState(null);
    const [counting, setCounting] = useState(null); // Repete › Outro…: the slide asked about
    const [speed, setSpeed] = useState(1);
    const [t, setT] = useState(0);
    const [playing, setPlaying] = useState(false);
    const [mediaDur, setMediaDur] = useState(null);
    const [failedUrl, setFailedUrl] = useState(null);
    const [find, setFind] = useState(false); // Buscar marcas: the list of recordings is open
    const [sug, setSug] = useState(null); // marks from the internet, dashed: { from, missing }
    const [done, setDone] = useState(null); // the tap that moved them: { delta, from, missing, before }
    // Marcas de outra gravação (owner 2026-12-16, mockup "Marcas sem IA",
    // A1 = B, B1 = B, C1 = A; marksAlign.js, audioAlign.js in a worker): the
    // gold band offers the adjustment after a file swap ({ phase: "offer",
    // ref }), runs it with its progress and Cancelar ({ phase: "run" }); the
    // result waits dashed (`aligned`), the orange ones "confira", until Usar
    // as marcas or Desfazer; a mark touched is ordinary from then on.
    const [align, setAlign] = useState(null);
    const [aligned, setAligned] = useState(null);
    const [alignDlg, setAlignDlg] = useState(false);
    const alignJob = useRef(null);
    // The file the marks belong to, which a swap offers to carry them from
    // (marksOwner, swapDraft): at first the one the page opened with, or the
    // song's own when it was linked here to another (host.marksOf).
    const [ownerAtOpen] = useState(() => firstOwner({ media: mediaIn || "", was: host?.marksOf, starts: initialMarks.current }));
    const [owner, setOwner] = useState(ownerAtOpen);
    const marksAreHere = () => setOwner({ url: media, kept: [] });
    const ctlRef = useRef(null); // the play controls
    const mediaRef = useRef(null);
    const video = isVideoUrl(media);
    const live = !media;
    // The live clock (no media): seconds at `at` (performance.now), running when at is set.
    const clk = useRef({ base: 0, at: null });
    const lastMark = Math.max(0, ...starts.filter(isMark));
    const duration = mediaDur || songDuration || (live ? Math.max(180, Math.ceil(lastMark + 30)) : null);
    const marked = markedCount(starts);
    // The Início used: never past the first marked slide nor the Fim.
    const inicio = live ? null : clampStart(starts, start, end, duration);
    const zero = inicio || 0;
    // Achar os cortes da letra (owner 2026-12-16, mockup "Marcas sem IA",
    // quadro D; VideoCuts.jsx, src/lib/console/videoCuts.js): the cuts of a
    // video that carries the lyrics, as ticks on the ruler; Espaço recording
    // and a marker dragged snap to them; "Usar os cortes" makes them the
    // marks, waiting dashed as the marks of another recording do (`aligned`
    // with door "cuts": the same band, Usar as marcas, Desfazer, Conferir a
    // próxima, the doubtful ones orange).
    const vc = useVideoCuts({ media, video, mediaOnly, slides: n, failed: Boolean(media) && failedUrl === media, duration });
    const cutsHere = vc.cuts ? cutsInRange(vc.cuts, { from: inicio, to: isMark(end) ? end : null }) : null;
    const [cutsOffer, setCutsOffer] = useState(false); // the band after a reading
    const [cropping, setCropping] = useState(null); // the band of the text being marked
    useEffect(() => { if (vc.cuts) setCutsOffer(true); }, [vc.cuts]);
    const [options, setOptions] = useState({});
    const secondsOf = (d) => d.map((s) => s.seconds);
    const slideDurations = secondsOf(draft);
    const secondsDirty = [draft, opening.current].some((d) => secondsOf(d).some((v) => v > 0)) && String(secondsOf(draft)) !== String(secondsOf(opening.current));
    const [durationIndex, setDurationIndex] = useState(0);
    const songOptions = { ...host?.song, ...options, audio_url: media, line_starts: starts };
    const markedSlides = starts.map((value) => ({ start: value }));
    const follow = followModeOf(songOptions, markedSlides);
    const each = slideSeconds(songOptions);
    // The repetitions count only while the song follows a file by its marks (a
    // song with no mark yet and no Avanço chosen will).
    const countsAgain = byLine && !live && ["", "marks"].includes(songOptions.follow_mode || "");
    const again = useMemo(() => againTimes(draft), [draft]);
    const optionsDirty = Object.keys(options).length > 0 || secondsDirty || karaoke !== (karaokeIn || "");
    const linesNow = useMemo(() => lineTimes(draft), [draft]);
    const sameTimes = sameMarks(linesNow, lineTimes(opening.current)) && JSON.stringify(repeatStarts(draft)) === JSON.stringify(repeatStarts(opening.current));
    const timesDirty = !sameTimes || split > 0 || partsIn > 0 || edited;
    const typing = Boolean(field && (field.add ? field.text.trim() : field.text !== field.was));
    const dirty = typing || optionsDirty || timesDirty || (media || "") !== (mediaIn || "") || end !== endStart || start !== startFirst || (end !== null && endFade !== fadeStart) || intro !== (introIn || "") || partsIn > 0;
    // Hosted, what the host changed counts too (the name, the lyric linked).
    const dirtyAll = dirty || Boolean(host?.dirty);
    // The marks of the lyric alone (not the cut): what a swap of the lyric would lose.
    const marksDirty = optionsDirty || !sameTimes || intro !== (introIn || "") || partsIn > 0 || split > 0 || edited || typing;
    const checkpoint = React.useMemo(() => ({
        draft, start, end, cameEnd, endFade, intro, karaoke, options, split, edited, field, media, owner, info: host?.infoDraft,
    }), [draft, start, end, cameEnd, endFade, intro, karaoke, options, split, edited, field, media, owner, host?.infoDraft]);
    const recovery = useDraftRecovery(host?.recoveryId, host?.stamp, draftTouched(dirty, host), checkpoint, (d) => {
        if (d.media && d.media !== media) {
            const row = libMedia.find((m) => m.file_url === d.media);
            if (!row || row.missing) { say?.("Localize o arquivo do rascunho na Mídia."); return false; }
            if (host.onPickFile?.(row) === false) return false;
        }
        marksTouched(MARKS_CHANGED);
        pause();
        setPlaying(false);
        setMedia(d.media);
        setMediaDur(null);
        setStart(d.start);
        setEnd(d.end);
        if (d.cameEnd !== undefined) setCameEnd(d.cameEnd);
        setEndFade(d.endFade);
        setIntro(d.intro);
        setKaraoke(d.karaoke || "");
        setOptions(d.options);
        setSplit(d.split);
        const kept = draftSaved(d, secondsOf(opening.current));
        const back = canInsert && !hasText(kept) ? withText(kept, lyrics) : kept;
        setEdited(Boolean(d.edited));
        setCutting(null);
        const open = d.field && back[d.field.k] ? d.field : null;
        setField(open);
        if (open) setSel(draftGroups(back)[open.k].first);
        setDraft(back);
        setOwner(d.owner || { url: ownerAtOpen.url, kept: slideStarts(back) });
        // What waited on the page, and its undo, were of the marks before.
        setAligned(null); setSug(null); setDone(null); setFinished(false); setUndo([]);
        if (d.info) host.restoreInfo?.(d.info);
    }, { hold: Boolean(sug || aligned) });
    if (host?.peek) host.peek.current = () => ({ start, end, endFade, cameEnd, dirty, marksDirty, clearDraft: recovery.clear });
    // Detached (/Janela), unsaved changes hold the window: closing it asks.
    useUnloadGuard(dirtyAll);
    const playingIdx = indexAt(starts, t);
    // Estilo (slideLines.js). `step`: how many lines light together when a line has a
    // time of its own; 0 in Slides, in Estrofe and Por tempo, where no mark counts.
    // `content`: the draft as it will go on air, the one the picture draws and the
    // "≈" of the lines are read from; `leads`: something says which line is sung.
    const step = byLine && follow !== "time" ? lineStep(karaoke) : 0;
    // What Salvar takes of the slides changed here. The parts inserted go each before the
    // sung line of the lyrics it now precedes (insertParts in songImport.js).
    const wordsNow = useMemo(() => (edited ? { lyrics: lyricsOf(draft) } : {
        ...(split > 0 ? { split } : {}),
        ...(partsIn > 0 ? { parts: (lineRows || []).flatMap((r, i) => (r.part ? [{ before: lineRows.slice(0, i).filter((x) => !x.part).length, label: r.label }] : [])) } : {}),
    }), [edited, edited && draft, split, partsIn, lineRows]); // eslint-disable-line react-hooks/exhaustive-deps
    // In Karaokê the song takes the length of its file (Salvar writes it): the lines of
    // its last slide share what is left of it, here and on air.
    const songLength = host?.song?.duration ?? songDuration;
    const fileLength = live || !mediaDur ? null : Math.round(mediaDur) === Math.round(songLength || 0) ? songLength : Math.round(mediaDur);
    const content = useMemo(() => {
        if (!karaoke || !byLine || !n) return null;
        const out = draftContent(draft, { ...host?.song, ...options, karaoke, audio_url: media, start_at: start, end_at: end, end_fade: endFade, intro_mode: intro, duration: fileLength ?? songLength }, wordsNow);
        return out.stage.karaoke ? out : null;
    }, [karaoke, byLine, n, draft, host?.song, options, media, start, end, endFade, intro, fileLength, songLength, wordsNow]);
    const leads = Boolean(content?.follow);
    useEffect(() => { if (karaoke) bringKaraoke(); }, [karaoke]); // its drawing, before the first slide
    const column = useMemo(() => (content ? columnOf(content, leads) : null), [content, leads]);
    // While the hand records, or marks wait dashed, no estimate is shown nor counted.
    const guessing = rec === null && !sug && !aligned;
    const lineReads = useMemo(() => linesRead(draft, step, guessing ? content?.stage.karaoke.at : null), [draft, step, content, guessing]);
    const lineCount = step ? countLines(draft, lineReads) : null;
    const styleSays = byLine && karaoke ? styleNote({ step: lineStep(karaoke), follow, guessed: lineCount?.guessed }) : "";
    const shownT = !leads ? null : rec !== null && follow !== "time" ? recordedAt(draft, content.slides, t) : t;
    // The slides as groups of lines: each one's first line and start (its
    // first marked line), and the slide playing now.
    const slideOf = (groupsNow || []).map((g, k) => {
        const end = k + 1 < groupsNow.length ? groupsNow[k + 1].first : n;
        let start = null;
        for (let i = g.first; i < end; i++) if (isMark(starts[i])) { start = starts[i]; break; }
        return { ...g, end, start };
    });
    // In Karaokê the slide the screens would be on, the ones by estimate too.
    const slideNow = !byLine ? -1 : !leads ? indexAt(slideOf.map((g) => g.start), t)
        : Math.max(shownT === null ? -1 : indexAt(content.slides.map((s) => s.start), shownT), content.introMode === "slide" && rec === null ? 0 : -1);
    const lit = column ? litNow(column, Math.max(0, slideNow), shownT, slideNow < 0) : null;
    const firsts = slideOf.map((g) => g.first);
    const slideAt = (i) => slideOf.findIndex((g) => i >= g.first && i < g.end);
    // Depois da letra (blankSlide.js): the last slide with no words, or none
    // yet (-1); its line, one past the last while there is none. Never in Por
    // tempo, where that slide has its seconds like the others.
    const hasAfter = byLine && follow !== "time" && !draft.every(isBlank);
    const afterK = hasAfter ? afterSlide(draft) : -1;
    const afterLine = afterK >= 0 ? firsts[afterK] : n;
    const afterAt = afterK >= 0 ? slideOf[afterK].start : null;
    // No such row any more (Por tempo): the gold and the recording leave it.
    useEffect(() => {
        if (hasAfter || !byLine || !n) return;
        setSel((v) => (v >= n ? firsts.at(-1) : v));
        setRec((v) => (v !== null && v >= n ? null : v));
    }, [hasAfter, byLine, n]); // eslint-disable-line react-hooks/exhaustive-deps
    const [wasAt] = useState(() => opening.current[afterSlide(opening.current)]?.at ?? null);
    // Why no slide can be put in here ("" when one can).
    const blankWhy = !canInsert ? APART : sug || aligned ? "Use ou desfaça as marcas tracejadas antes" : "";
    const afterWhy = afterK >= 0 ? "" : blankWhy;
    // The slides the page counts: Depois da letra is not one.
    const counted = afterK >= 0 ? slideOf.slice(0, afterK) : slideOf;
    const slidesMarked = counted.filter((g) => isMark(g.start)).length;
    // Why no slide's words can be changed now ("" when they can).
    const textWhy = editWhy({ apart: !canInsert || !hasText(draft), rec: rec !== null, dashed: Boolean(sug || aligned) }) || (align?.phase === "run" ? "Espere o ajuste das marcas terminar" : "");
    // The lyrics are one long slide: offer the split before marking.
    const sung = draft.filter((x) => !isBlank(x));
    const longLines = byLine && (!split || edited) && sung.length === 1 && sung[0].lines.length > 4 ? sung[0].lines.length : 0;
    // Where Espaço goes after line `i`: the next slide's first line (one
    // press per slide), Depois da letra after the last; slide by slide on the old page.
    const after = (marks, i) => {
        if (!byLine) return nextToMark(marks, i);
        const next = nextSlideStart(firsts, i);
        return next < 0 && hasAfter && canInsert && i < afterLine ? afterLine : next;
    };

    // The repetition the gold is on, null on the slide itself.
    const goldLine = rec !== null ? rec : sel;
    const repNow = countsAgain && rep?.line === goldLine && rep.i < (draft[slideAt(goldLine)]?.again.length ?? 0) ? rep.i : null;
    // Its line, in Karaokê: 0, the slide itself.
    const goldStops = step && draft[slideAt(goldLine)] ? lineStops(draft[slideAt(goldLine)], step) : [0];
    const rowNow = repNow === null && rep?.line === goldLine && goldStops.includes(rep.row) ? rep.row : 0;
    // Recording, the gold goes on from the slide of line `i`, its repetition `j` or
    // its line `row`: to its next line, its next repetition, else the next slide.
    // false: none left.
    const goAfter = (d, marks, i, j = null, row = 0) => {
        const stop = countsAgain || step ? stopAfter(d, slideAt(i), j, { karaoke: step ? karaoke : "", repeats: countsAgain, row }) : null;
        if (stop?.again !== undefined) { setRec(i); setRep({ line: i, i: stop.again }); return true; }
        if (stop?.row) { setRec(i); setRep({ line: i, row: stop.row }); return true; }
        const to = after(marks, i);
        setRep(null);
        setRec(to < 0 ? null : to);
        return to >= 0;
    };

    const now = useCallback(() => {
        if (live) { const c = clk.current; return c.at === null ? c.base : c.base + ((performance.now() - c.at) / 1000) * speed; }
        return mediaRef.current?.currentTime ?? 0;
    }, [live, speed]);
    const play = () => {
        if (live) { if (clk.current.at === null) clk.current = { base: clk.current.base, at: performance.now() }; setPlaying(true); }
        else mediaRef.current?.play().catch(() => {});
    };
    const pause = () => {
        if (live) { clk.current = { base: now(), at: null }; setPlaying(false); }
        else mediaRef.current?.pause();
    };
    const seek = (x) => {
        const v = Math.max(0, duration ? Math.min(duration, x) : x);
        if (live) clk.current = { base: v, at: clk.current.at === null ? null : performance.now() };
        else if (mediaRef.current) mediaRef.current.currentTime = v;
        setT(v);
    };
    const toSpeed = (v) => {
        if (live) clk.current = { base: now(), at: clk.current.at === null ? null : performance.now() };
        setSpeed(v);
    };
    useEffect(() => { if (mediaRef.current) mediaRef.current.playbackRate = speed; }, [speed, media]);
    // The time on screen follows the media (or the clock) while it plays.
    useEffect(() => {
        if (!playing) { setT(now()); return undefined; }
        let raf = 0;
        const step = () => { setT(now()); raf = requestAnimationFrame(step); };
        raf = requestAnimationFrame(step);
        // The media's own timeupdate too: a window the system holds in the
        // background stops requestAnimationFrame, and the Fim's fade and stop
        // (below) must still happen there.
        const el = live ? null : mediaRef.current;
        const tick = () => setT(now());
        el?.addEventListener("timeupdate", tick);
        return () => { cancelAnimationFrame(raf); el?.removeEventListener("timeupdate", tick); };
    }, [playing, now, live]);
    // Leaving the page stops the sound and the adjustment going (it kept a core
    // of the church's computer busy to the end, DEZ-128), and lets the decoded
    // files go. The toast's "Ajustar ao novo arquivo" may still be on screen:
    // it does nothing then.
    useEffect(() => () => { mediaRef.current?.pause(); alignJob.current?.cancel(); alignJob.current = null; adjustRef.current = null; forgetDecoded(); }, []);
    // The preview ends at the Fim with its fade (owner 2026-11-12: "nas
    // marcações também deve respeitar o fim marcado e terminar com o fade"),
    // as the console does on air: only once it CROSSES the Fim (seen before
    // it), so playing from past the Fim to move it still works; never while
    // recording marks.
    const endArmed = useRef(false);
    const rampUntil = useRef(0); // Ouvir o início's fade in runs until then
    useEffect(() => {
        const el = mediaRef.current;
        if (live || !el) return;
        const watching = playing && isMark(end) && rec === null;
        if (!watching || t < end) {
            endArmed.current = watching && t < end;
            if (el.volume !== 1 && performance.now() > rampUntil.current) el.volume = 1;
            return;
        }
        if (!endArmed.current) return;
        el.volume = Math.max(0, Math.min(1, endGain(t, end, endFade)));
        if (t >= end + endFade) {
            endArmed.current = false;
            el.pause();
            el.volume = 1;
            seek(end);
        }
    }, [t, playing, end, endFade, live, rec]); // eslint-disable-line react-hooks/exhaustive-deps

    // Every change of the marks can be undone (Backspace, Desfazer). Any
    // change ends the dashed marks (they are ordinary now) and the tap's note.
    const snapshot = (more = {}) => setUndo((u) => [...u.slice(-49), { draft, split, edited, karaoke, end, endFade, start, aligned, sug, owner, ...more }]);
    // A mark touched while the adjustment runs cancels it, and says why; the
    // offer goes too ("A faixa fica até você ajustar … ou mexer numa marca").
    const marksTouched = (why = "Ajuste cancelado: você mexeu numa marca. As marcas ficaram como você deixou.") => {
        if (align?.phase === "run") { alignJob.current?.cancel(); alignJob.current = null; say?.(why); }
        if (align) setAlign(null);
    };
    const MARKS_CHANGED = "Ajuste cancelado: as marcas mudaram.";
    const runNow = () => ({ starts, lineRows: shape, repeats: repeatStarts(draft), media }); // what an adjustment is for (sameRun)
    // The marks touched leave the dashed; the last one done, they are this file's.
    const settleAligned = (lines, reps = []) => { if (!aligned) return; const left = touchAligned(aligned, lines, reps); if (!left) marksAreHere(); setAligned(left); };
    // `next`: the slides' times, their lines going along; or a draft made anew.
    // `reps`: the repetitions touched; one left with no time waits for nothing.
    const changeTo = (d, reps = []) => { marksTouched(); snapshot(); setDraft(d); setSug(null); setDone(null); setFinished(false); settleAligned(changedMarks(starts, slideStarts(d)), [...reps, ...untimed(aligned, d)]); };
    const untimed = (a, d) => { const times = againTimes(d); return (a?.reps || []).filter(([line, i]) => !isMark(times[slideAt(line)]?.[i])); };
    const change = (next) => changeTo(withStarts(draft, next));
    // The Fim moves (undoable, as a mark): after the last slide, inside the file.
    const changeEnd = (v) => { snapshot(); setEnd(v === null ? null : clampEnd(stopTimes(draft, step), v, duration, inicio)); };
    // The Início moves the same way (undoable): before the first marked
    // slide and the Fim, inside the file; null (or 0) the file's start.
    const changeStart = (v) => { snapshot(); setStart(v === null ? null : clampStart(starts, v, end, duration)); };
    // The Fim's fine tuning: 0,1 s; Shift 1 s; Alt 0,01 s (the buttons and the flag's ← →).
    const endStep = (e) => (e?.shiftKey ? 1 : e?.altKey ? END_STEP : STEP);
    const onEndKey = (e) => {
        if (!isMark(end) || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
        e.preventDefault();
        e.stopPropagation();
        changeEnd(end + (e.key === "ArrowRight" ? 1 : -1) * endStep(e));
    };
    const onStartKey = (e) => {
        if (!isMark(inicio) || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
        e.preventDefault();
        e.stopPropagation();
        changeStart(inicio + (e.key === "ArrowRight" ? 1 : -1) * endStep(e));
    };
    // Achar o som (C2 A): the Início a little before the first sound of the
    // file (waveform.js leadSilence), or why it cannot.
    const waveRead = useWaveform(live ? "" : media);
    const lead = waveRead.state === "ready" ? leadStart(waveRead.wave.lead) : null;
    const findWhy = live ? "Sem vídeo ou playback" : waveRead.state === "reading" ? "Lendo o som do arquivo…" : waveRead.state === "failed" ? "Não deu para ler o som deste arquivo" : waveRead.state === "long" ? "Arquivo longo ou pesado demais para o KERYX procurar o som" : lead?.why || "";
    const findSound = () => {
        if (!lead || !isMark(lead.at)) return;
        const at = clampStart(starts, lead.at, end, duration);
        changeStart(at);
        if (isMark(at)) seek(at);
        say?.(isMark(at) ? `Início em ${fmtTime(at).replace(".", ",")}, um pouco antes do primeiro som.` : "O primeiro slide marcado vem antes do som: o Início fica no começo do arquivo.");
    };
    // Ouvir o início: from the Início with the short fade in it has on air.
    const hearStart = () => {
        if (!isMark(inicio)) return;
        const el = mediaRef.current;
        seek(inicio);
        if (el) {
            el.volume = 0;
            const t0 = performance.now();
            rampUntil.current = t0 + START_FADE_MS + 50;
            const up = () => { const k = Math.min(1, (performance.now() - t0) / START_FADE_MS); el.volume = k; if (k < 1) requestAnimationFrame(up); };
            requestAnimationFrame(up);
        }
        play();
    };
    // Ouvir o fim: the 4 s before it, then the fade, stopping by itself.
    const hearEnd = () => { if (!isMark(end)) return; seek(Math.max(0, end - 4)); play(); };
    // An open row is a slide's number: what puts slides in, takes them out or
    // starts a recording shuts it, or it would be over another slide.
    const shutRow = () => { setField(null); setCutting(null); };
    // Backspace / Desfazer: the marks before, and the gold row back on the
    // first one that changed (so Espaço marks it again).
    const undoLast = () => {
        if (!undo.length) return;
        const entry = undo[undo.length - 1];
        const recut = entry.split === split ? null : split;
        // The slide put in, or taken out, by what is undone (by its number among them).
        const inserted = entry.inserted === undefined ? null : partAt(draft, entry.inserted);
        const removed = entry.removed === undefined ? null : partAt(recut === null ? entry.draft : cutDraft(entry.draft, recut), entry.removed);
        const { text } = entry; // the slides' words changed (putText)
        const back = undoneDraft(entry.draft, draft, { recut, inserted, removed, text });
        const sungNow = countBack(draft, back);
        if (sungNow) say?.(sungNow);
        const before = slideStarts(back);
        const at = before.findIndex((v, i) => (isMark(v) ? v !== starts[i] : isMark(starts[i])));
        const was = recut === null && draftShape(back) === shape ? firstChange(draft, back, step) : null; // it may be a repetition, or a line
        // Only the Fim or the Início undone: an adjustment going goes on.
        if (!sameRun({ starts: before, lineRows: draftShape(back), repeats: repeatStarts(back), media }, runNow())) marksTouched(MARKS_CHANGED);
        setDraft(back);
        shutRow();
        setEdited(entry.edited);
        setKaraoke(entry.karaoke);
        setEnd(entry.end);
        if (entry.endFade !== undefined) setEndFade(entry.endFade);
        if (entry.start !== undefined) setStart(entry.start);
        if (draftShape(back) !== shape) setPicked(new Set());
        if (entry.aligned !== undefined) setAligned(cutWaiting(entry.aligned, recut));
        setSug(entry.sug || null); // dashed again, or not: as those marks were
        if (entry.owner) setOwner(entry.owner);
        setUndo((u) => u.slice(0, -1));
        // The gold back on the slide whose mark changed (its first line).
        const to = at >= 0 && byLine ? (firsts.filter((f) => f <= at).pop() ?? at) : at;
        if (inserted !== null || removed !== null) {
            // Back to its place; a recording goes on where it was.
            const line = draftGroups(inserted !== null ? draft : back)[inserted ?? removed].first;
            // Past the last slide only while Depois da letra has none yet.
            const past = inserted === back.length && (!hasAfter || afterSlide(back) >= 0);
            setSel(past ? draftGroups(back).at(-1).first : line);
            setRec((v) => (v === null ? null : inserted === null ? goldPast(v, line, n) : v > line ? v - 1 : v));
        } else if (text) {
            setSel(draftGroups(back)[Math.max(0, Math.min(text.was ? text.at : text.at - 1, back.length - 1))].first);
            setRec(null);
            setWalked((v) => v + 1);
        } else if (was && (was.again !== null || was.row)) {
            setSel(firsts[was.k]);
            if (rec !== null) setRec(firsts[was.k]);
        } else if (to >= 0) { setSel(to); if (rec !== null) setRec(to); }
        setRep(!was || text ? null : was.again !== null ? { line: firsts[was.k], i: was.again } : was.row ? { line: firsts[was.k], row: was.row } : null);
        setDone(null);
        setFinished(false);
    };
    // A click on a row (or its ✕): the gold row goes there.
    const pointAt = (i, j = null, row = 0) => { setSel(i); setRep(j !== null ? { line: i, i: j } : row ? { line: i, row } : null); if (rec !== null) setRec(i); };
    // Estilo and Por vez: a step of the undo; the gold goes back to the slide itself.
    const lastStyle = useRef(karaoke || "1");
    const changeStyle = (v) => { if (v === karaoke) return; snapshot(); if (v) lastStyle.current = v; setKaraoke(v); setRep((r) => (r?.row ? null : r)); };
    // From the gold: its line, its repetition, else the slide's entry (recFrom).
    const goldFrom = recFrom(draft[slideAt(sel)], { again: repNow, row: rowNow });
    const startRecording = () => { shutRow(); setSug(null); setDone(null); setFinished(false); if (goldFrom.again === null && !goldFrom.row) setRep(null); setRec(sel); if (!playing) play(); };

    // From the keyboard the focus goes to Tocar, not back to the button that
    // started it: there the next Espaço would press it again, not pause.
    const focusPlay = () => { if (lastInputWasKeyboard()) ctlRef.current?.querySelector(".sync-play")?.focus({ preventScroll: true }); };

    // Buscar marcas: a recording's marks, dashed until the first slide is set.
    // The list said that the marks of now leave (its foot): no question here.
    const takeRecording = (r) => {
        setFind(false);
        focusPlay();
        const taken = takeLines(draft, r.marks, r.again);
        const next = slideStarts(taken);
        changeTo(taken);
        marksAreHere();
        setRec(null);
        setSug({ from: [r.title, r.artist].filter(Boolean).join(" — "), missing: next.map((v, i) => (isMark(v) ? -1 : i)).filter((i) => i >= 0) });
        setSel(Math.max(0, anchorIndex(next)));
        if (playing) pause();
        seek(zero);
    };
    const anchorAt = (t) => {
        const i = anchorIndex(starts);
        if (i < 0) return;
        const { starts: next, delta } = anchorMarks(starts, i, t);
        const was = sug;
        change(next);
        setDone({ delta, from: was.from, missing: was.missing, before: draft });
        setSel(i);
    };
    const undoAnchor = () => {
        setDraft(undoneDraft(done.before, draft));
        setUndo((u) => u.slice(0, -1));
        setSug({ from: done.from, missing: done.missing });
        setDone(null);
    };
    const skipAnchor = () => setSug(null);
    // The gold stays where Espaço would mark next, for Gravar to go on from there: back
    // on a slide just finished, the next press moved it with all that is in it.
    const stopRecording = () => { if (rec !== null) setSel(rec); setRec(null); };
    // Espaço snaps to the nearest cut within half a second (Alt + Espaço:
    // exactly), never back onto or before an earlier slide's mark.
    const snapNow = (i, exact) => {
        const at = now();
        const s = !exact && cutsHere ? snapToCut(at, cutsHere) : null;
        const before = Math.max(-Infinity, ...starts.slice(0, i).filter(isMark));
        if (!s || s.t <= before) return at;
        if (Math.abs(s.delta) >= 0.05) flashTip(snapWord(s.delta), s.t);
        return s.t;
    };
    const tipTimer = useRef(0);
    const flashTip = (text, at) => {
        clearTimeout(tipTimer.current);
        setDragTip({ text, left: pct(at) });
        tipTimer.current = setTimeout(() => setDragTip(null), 1600);
    };
    useEffect(() => () => clearTimeout(tipTimer.current), []);
    const markNext = (exact = false) => {
        if (rec === null) return;
        setWalked((v) => v + 1); // the list follows the gold
        // After the last slide: the lyrics leave here, the music goes on.
        if (hasAfter && rec === afterLine) {
            const at = snapNow(rec, exact);
            const why = leaveWhy(draft, at, afterK, step);
            if (why) say?.(why); else takeOff(at);
            return;
        }
        if (rec >= n) return;
        setSel(rec);
        const k = slideAt(rec);
        if (repNow !== null) {
            const at = snap(now()); // never to a cut: only the slides are
            const next = recordAgain(draft, k, repNow, at, step);
            if (!next) { say?.(againWhy(draft, k, repNow, at, step)); return; }
            changeTo(next, [[rec, repNow]]);
            if (!goAfter(next, slideStarts(next), rec, repNow)) { focusPlay(); setFinished(true); }
            return;
        }
        if (rowNow) {
            const at = snap(now());
            const next = recordLine(draft, k, rowNow, at, step);
            if (!next) { say?.(lineWhy(draft, k, rowNow, at, step)); return; }
            changeTo(next);
            if (!goAfter(next, slideStarts(next), rec, null, rowNow)) { focusPlay(); setFinished(true); }
            return;
        }
        const next = recordMark(starts, rec, snapNow(rec, exact));
        change(next);
        // On to its lines, its repetitions, then the next slide; none left: the end, said, and the music goes on.
        if (!goAfter(draft, next, rec)) { focusPlay(); setFinished(true); }
    };
    // The lyrics leave the screens at `at` for good: Depois da letra takes the
    // time (a slide with no words at the end, made when there is none).
    const takeOff = (at) => {
        if (rec !== null) focusPlay();
        if (afterK >= 0) change(placeSlide(draft, afterLine, at)); else insertBlank(draft.length, PARTS[0], at);
        setSel(afterLine);
        setRec(null);
        setFinished(true);
    };
    // Slide em branco aqui: at the time playing now, at any point of the song
    // (blankAt). Por tempo has no clock: after the slide chosen.
    const blankHere = () => {
        if (follow === "time") {
            if ([chosenK, chosenK + 1].some((k) => draft[k] && isBlank(draft[k]))) say?.(BLANK_HERE); else insertPart(chosenK, PARTS[0]);
            return;
        }
        const at = now();
        const { say: why, set, insert } = blankAt(draft, at, { intro });
        if (why) { say?.(why); return; }
        if (set === afterK || insert === draft.length) { takeOff(at); return; }
        // Put in while a slide repeats, or with lines left in Karaokê: it is over there,
        // the gold goes past the blank.
        const past = (repNow !== null || rowNow > 0) && rec !== null ? goldRow + 1 : null;
        if (insert !== undefined) { insertBlank(insert, PARTS[0], at); if (insert === past) { setRep(null); setRec(firsts[insert] + 1); } return; }
        const next = setMark(starts, firsts[set], at);
        change(next);
        if (rec === null) setSel(firsts[set]);
        else if (rec === firsts[set] || set === past) goAfter(draft, next, firsts[set]);
    };
    const markHere = (i) => {
        const next = setMark(starts, i, now());
        change(next);
        setSel(i);
        if (rec !== null) { const to = after(next, i); if (to < 0) setRec(null); else setRec(to); }
    };
    const unmark = (i) => { change(setMark(starts, i, null)); pointAt(i); };
    // A slide row's edits act on its first line; ✕ clears the whole slide.
    const slideRange = (g) => Array.from({ length: g.end - g.first }, (_, k) => g.first + k);
    const clearSlide = (g) => { change(setMark(starts, g.first, null)); pointAt(g.first); };
    // Its time typed, or now (Aqui): stopped by what is around it, it says by what.
    const setSlide = (g, v) => { const why = placeWhy(draft, g.first, v); change(placeSlide(draft, g.first, v)); if (why) say?.(why); };
    // Repetition `i` of slide `k` at `v` (its chip's field, Aqui; null: ×), or refused.
    const setAgain = (k, i, v = now()) => {
        const why = v === null ? "" : againWhy(draft, k, i, v, step);
        if (why) { say?.(why); return; }
        const next = putAgain(draft, k, i, v);
        changeTo(next, [[firsts[k], i]]);
        pointAt(firsts[k], i);
        if (rec !== null && v !== null) goAfter(next, slideStarts(next), firsts[k], i);
    };
    // Line `row` of slide `k` at `v`, the same way.
    const setLine = (k, row, v = now()) => {
        const why = v === null ? "" : lineWhy(draft, k, row, v, step);
        if (why) { say?.(why); return; }
        const next = putLine(draft, k, row, v, step);
        changeTo(next);
        pointAt(firsts[k], null, row);
        if (rec !== null && v !== null) goAfter(next, slideStarts(next), firsts[k], null, row);
    };
    // A click on it: the gold there, the time on its mark, or on its "≈".
    const goToLine = (k, row, at) => {
        if (picked.size) setPicked(new Set());
        rangeFrom.current = k;
        pointAt(firsts[k], null, row);
        if (!isMark(at)) return;
        seek(at);
        if (!playing) setFrom((f) => showTime(f, span, at, duration));
    };
    // A click on its chip or its ring: the gold there, and it plays from it.
    const playAgain = (k, i, at, { start: go = true } = {}) => {
        if (picked.size) setPicked(new Set());
        rangeFrom.current = k;
        pointAt(firsts[k], i);
        if (!isMark(at)) return;
        seek(at);
        if (!playing) setFrom((f) => showTime(f, span, at, duration));
        if (go) play();
    };
    // Lyrics that are one slide, split here (0: one slide again): each new
    // slide comes in at the time of its own first line; so do the marks a
    // Desfazer on screen goes back to. The new ones may have none: the gold leaves
    // Depois da letra for the first slide, or Espaço would take the lyrics off.
    const splitBy = (k) => {
        // One that repeats changes the lyrics too: cut, its count is a note.
        if (edited || draft.some((s) => s.again.length)) { const next = cutDraft(draft, k); putText({ draft: next, at: 0, was: draft.length, now: next.length, turned: draft.find((s) => s.again.length)?.again.length + 1 || 0 }, 0); return; }
        splitLyrics(k);
    };
    const splitLyrics = (k) => { shutRow(); setRep(null); setSplit(k); if (k) { setRec(null); setSel((v) => (v >= afterLine ? 0 : v)); } setAligned((a) => (k ? null : cutWaiting(a, k))); setDone((d) => cutWaiting(d, k)); setDraft((d) => cutDraft(d, k)); };
    // The file on the page goes (another one comes in; "" = none): it stops,
    // and with it the adjustment going and the result waiting, which were for
    // it (swapDraft: the marks before it come back), and so does "Tudo
    // marcado", said of that file. -> what swapDraft says
    const leaveFile = (to, cut = null) => {
        alignJob.current?.cancel();
        alignJob.current = null;
        setAlign(null);
        const kept = swapDraft({ owner, draft, aligned, from: media, to, placing: Boolean(sug), rows: libMedia });
        setDraft(undoneDraft(kept.draft, draft));
        setAligned(null);
        setOwner(kept.owner);
        setUndo((u) => u.map((entry) => swapEntry(entry, { from: media, to, cut })));
        setFinished(false);
        setCropping(null);
        pause();
        setPlaying(false);
        setMediaDur(null);
        setT(0);
        return kept;
    };
    // The video or playback chosen here (a Mídia row, or a file the
    // computer brings into the Mídia); the marks stay, to check against it.
    const chooseMedia = (row) => {
        setPicking(false);
        if (!row?.file_url || row.file_url === media) return;
        if (host?.onPickFile?.(row) === false) return;
        const own = cutFor(row, host?.song);
        const cut = { start: own.start, end: own.end, endFade: own.endFade ?? 3 };
        const kept = leaveFile(row.file_url, cut);
        setStart(cut.start);
        setEnd(cut.end);
        setCameEnd(cut.end);
        setEndFade(cut.endFade);
        setMedia(row.file_url);
        setCutsOffer(false);
        // A1 = B: the marks were made against another file; when both can
        // be heard, the toast and the gold band offer to carry them over.
        if (kept.offer) {
            const ref = { url: kept.offer, name: fileName(kept.offer, libMedia) };
            setAlign({ phase: "offer", ref });
            say?.(`Marcas mantidas. Elas são de “${ref.name}”.`, { label: "Ajustar ao novo arquivo", run: () => adjustRef.current?.() });
        } else if (slideStarts(kept.draft).some(isMark)) say?.(kept.owner.url === row.file_url && !sug ? "Marcas mantidas. Elas são deste arquivo." : "Marcas mantidas. Confira os tempos com o novo arquivo.");
    };
    // The adjustment: the reference's marks carried to the file chosen now,
    // in a worker; the result waits dashed (A1 = B, quadro C). `from`: a draft
    // with the reference's marks, its slides' lines carried by the same map
    // (its repetitions too).
    const startAlign = ({ ref, from: marks, door }) => {
        if (!hearable(media, libMedia)) { say?.(otherWhy({ media, slides: n, rows: libMedia })); return; }
        alignJob.current?.cancel();
        const play = media;
        const run = runNow();
        setFinished(false);
        setAlign({ phase: "run", progress: 0, ref, door, play: fileName(play, libMedia) });
        const job = runAlign({ refUrl: ref.url, playUrl: play, starts: slideStarts(marks), inner: innerTimes(marks), onProgress: (p) => setAlign((a) => (a?.phase === "run" ? { ...a, progress: p } : a)) });
        alignJob.current = job;
        job.promise.then((res) => {
            if (alignJob.current !== job) return;
            alignJob.current = null;
            gotAlignRef.current?.(res, { ref, door, run, marks });
        }, (err) => {
            if (alignJob.current !== job) return;
            alignJob.current = null;
            setAlign(door === "swap" ? { phase: "offer", ref } : null);
            say?.(err?.long ? `“${fileName(err.unreadable, libMedia)}” é longo ou pesado demais para comparar. As marcas ficaram como estavam.` : err?.unreadable ? `Não deu para ler “${fileName(err.unreadable, libMedia)}”. As marcas ficaram como estavam.` : "Não deu para ajustar as marcas. Elas ficaram como estavam.");
        });
    };
    // The result arrives: the marks dashed in place, undoable as one step.
    const gotAlign = (res, { ref, door, run, marks }) => {
        if (!sameRun(run, runNow())) { setAlign(null); say?.(MARKS_CHANGED); return; }
        snapshot();
        const placed = undoneDraft(placeInner(marks, res.starts, res.inner), draft);
        const got = alignedFrom(res, { from: ref.name, url: ref.url, door, before: marksBefore(draft, aligned), now: starts, keys: innerKeys(marks) });
        setDraft(placed);
        setAligned(touchAligned(got, [], untimed(got, placed)) || got);
        setRep(null);
        setAlign(null);
        setSug(null); setDone(null); setFinished(false); setRec(null);
    };
    const gotAlignRef = useRef(null);
    gotAlignRef.current = gotAlign;
    const adjust = () => { if (align?.phase === "offer") startAlign({ ref: align.ref, from: draft, door: "swap" }); };
    const adjustRef = useRef(null);
    adjustRef.current = adjust;
    const cancelAlign = () => {
        alignJob.current?.cancel();
        alignJob.current = null;
        setAlign((a) => (a?.door === "swap" ? { phase: "offer", ref: a.ref } : null));
    };
    // Usar as marcas: every one ordinary; Desfazer: the marks before it.
    const useAligned = () => { setAligned(null); setOwner(usedOwner(aligned, { owner, media, starts })); };
    const undoAligned = () => { if (!aligned) return; marksTouched(MARKS_CHANGED); snapshot(); setDraft(undoneDraft(aligned.before, draft)); setAligned(null); if (aligned.door === "cuts") setCutsOffer(true); };
    const checkNext = () => {
        const next = nextToCheck(starts, aligned, t, (line, i) => again[slideAt(line)]?.[i]);
        if (!next) return;
        const k = rowOfLine(next.i);
        if (k >= 0) pointAt(allRows[k].i, next.rep ?? null); // Depois da letra is one of them
        viewFollows.current = true;
        seek(next.at);
        play();
    };
    // "De outra gravação da Mídia…" (B1 = B, the dialog of quadro B).
    const runOther = async ({ row, source, recording }) => {
        setAlignDlg(false);
        let marks = draft;
        if (source === "lrclib") {
            if (marked && !(await ask({ title: "Trocar as marcas?", text: `${marksGive(marked, innerNames(draft, step))} às de "${recording.title}", levadas ao playback. Desfazer volta atrás.`, ok: "Trocar" }))) return;
            marks = takeLines(draft, recording.marks, recording.again);
        }
        startAlign({ ref: { url: row.file_url, name: row.title || fileName(row.file_url, libMedia) }, from: marks, door: "other" });
    };
    const fromComputer = async (file) => { try { const row = await mediaFromComputer(file); if (row) chooseMedia(row); } catch (err) { say?.(err?.message || "Não foi possível enviar o arquivo."); } };
    const spread = async () => {
        if (!duration) return;
        // Up to the Fim when there is one (owner 2026-11-12, F4).
        // From the Início, when there is one (2026-11-28).
        // Up to where the lyrics leave, which stays (owner 2026-12-26).
        const until = Math.min(isMark(end) ? end : duration, isMark(afterAt) ? afterAt : Infinity);
        // One for each time a slide is sung (shareOut).
        const count = total + (countsAgain ? draft.slice(0, counted.length).reduce((sum, s) => sum + s.again.length, 0) : 0);
        if (markedNow && !(await ask({ title: "Distribuir os slides?", text: `${marksGive(markedNow, innerNames(draft, step))} a ${count} marcas espalhadas por ${fmtTime(Math.max(0, until - zero)).slice(0, -3)}. Desfazer volta atrás.`, ok: "Distribuir" }))) return;
        // A slide that repeats gets a share for each time (owner 2026-12-26).
        changeTo(byLine ? shareOut(draft, counted.length, until, { from: zero, after: isMark(afterAt) ? afterAt : null, repeats: countsAgain }) : spreadStarts(draft, distribute(n, until, zero)));
        marksAreHere();
    };

    // Usar os cortes: one mark per slide from the cuts (cutsPlan), waiting
    // dashed (`aligned`, door "cuts"); marks there were are asked first
    // (Desfazer brings them back, and the offer with them).
    const takeCuts = async () => {
        if (align?.phase === "run") { say?.("Espere o ajuste das marcas terminar, ou cancele."); return; }
        const count = total;
        const plan = cutsPlan(cutsHere, count, { left: zero, right: isMark(end) ? end : duration });
        if (plan.kind === "none") return;
        if (markedNow && !(await ask({ title: "Trocar as marcas?", text: `${marksGive(markedNow)} às dos cortes do vídeo. Desfazer volta atrás.`, ok: "Trocar" }))) return;
        const at = (k) => (byLine ? firsts[k] : k);
        const next = Array.from({ length: n }, () => null);
        plan.values.forEach((v, k) => { next[at(k)] = v; });
        // Where the lyrics leave stays, unless a slide comes in after it now.
        if (isMark(afterAt) && afterAt > Math.max(...plan.values.filter(isMark))) next[afterLine] = afterAt;
        snapshot();
        setStarts(next);
        setAligned({ from: "os cortes do vídeo", door: "cuts", dashed: plan.values.map((_, k) => at(k)), low: plan.values.flatMap((_, k) => (plan.low[k] ? [at(k)] : [])), match: true, before: marksBefore(draft, aligned) });
        setAlign(null);
        setSug(null);
        setDone(null);
        setFinished(false);
        setRec(null);
        setCutsOffer(false);
        pause();
        seek(zero);
    };
    const readCrop = () => { const band = cropping; setCropping(null); vc.find(band); };

    const leave = async (all = false) => {
        if (dirtyAll) {
            const a = await ask(unsavedQuestion(`"${host.sub || title}" tem mudanças não salvas.`));
            if (!a) return;
            // Salvar: what the bar's button does, then on where it was going.
            if (a === "save") {
                if (typing) { saveOpen(all); return; }
                if (!canApply) { say?.(sug ? "Marque o 1º slide com Espaço, ou Pular, antes de salvar." : aligned ? "Use ou desfaça as marcas tracejadas antes de salvar." : align?.phase === "run" ? "Espere o ajuste das marcas terminar, ou cancele." : host?.blocked || "Nada para salvar."); return; }
                await apply(all);
                return;
            }
        }
        recovery.clear();
        onClose(all);
    };
    const apply = async (all = false) => {
        if (!canApply) return;
        const repeats = repeatStarts(draft);
        const extra = {
            ...options, ...(secondsDirty || edited ? { durations: slideDurations } : {}),
            ...((media || "") !== (mediaIn || "") ? { audio_url: media } : {}), ...wordsNow,
            ...(end !== endStart || (end !== null && endFade !== fadeStart) ? { end_at: end, end_fade: endFade } : {}),
            ...(start !== startFirst ? { start_at: start } : {}),
            ...(intro !== (introIn || "") ? { intro_mode: intro } : {}),
            ...(karaoke !== (karaokeIn || "") ? { karaoke } : {}),
            ...(karaoke && follow === "marks" && fileLength ? { duration: fileLength } : {}),
            // The repetitions by their slide's own time, the ones with no slide out.
            ...(timesDirty && (repeats.length || repeatsIn?.length) ? { repeat_starts: repeats } : {}),
        };
        if (await onApply(timesDirty ? linesNow : initial, extra, { start, end, endFade, marksDirty }, all)) recovery.clear();
    };
    const waitWhy = saveWhy({ sug, aligned, align, blocked: host?.blocked });
    const canApply = dirtyAll && !waitWhy;
    const saveTip = waitWhy || "Salvar alterações · Ctrl+S";
    if (escRef) escRef.current = (mode) => {
        if (mode === "esc" && picking) setPicking(false);
        else if (mode === "esc" && find) setFind(false);
        else if (mode === "esc" && alignDlg) setAlignDlg(false);
        else if (mode === "esc" && counting !== null) setCounting(null);
        else if (mode === "esc" && (field || cutting)) closeOpen();
        else if (mode === "esc" && cropping) setCropping(null);
        else if (mode === "esc" && align?.phase === "run") cancelAlign();
        else if (mode === "esc" && picked.size) setPicked(new Set());
        else if (mode === "esc" && rec !== null) stopRecording();
        else return leave(mode === "all");
        return undefined;
    };

    // The page's keys, before the console's (← → move what is on air there).
    const saveButton = useRef(null);
    saveButton.current = active && canApply ? apply : null;
    useEffect(() => () => { saveButton.current = null; }, []);
    const keysRef = useRef(null);
    keysRef.current = (e) => {
        if (!active) return;
        // Hosted: Ctrl+S saves, from a field too.
        if (host && (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "s") {
            e.preventDefault(); e.stopPropagation();
            if (document.querySelector(".console .scrim:not(.win-scrim)") || e.repeat) return;
            // Commit the focused time field before reading the draft.
            if (e.target.matches?.("input")) e.target.blur();
            if (field || cutting) { saveOpen(); return; }
            requestAnimationFrame(() => saveButton.current?.());
            return;
        }
        if (document.querySelector(".console .scrim:not(.win-scrim)")) return;
        if (cutting && draft[cutting.k] && !e.ctrlKey && !e.altKey && !e.metaKey && ["ArrowUp", "ArrowDown", "Enter"].includes(e.key) && !(e.key === "Enter" && e.target.closest?.("button"))) {
            const most = draft[cutting.k].lines.length - 1;
            if (e.key === "Enter") cutHere(cutting.k, cutting.at); else setCutting({ ...cutting, at: Math.max(1, Math.min(most, cutting.at + (e.key === "ArrowUp" ? -1 : 1))) });
            e.preventDefault(); e.stopPropagation();
            return;
        }
        if (e.key === "F2" && !e.ctrlKey && !e.altKey && !e.shiftKey && !e.metaKey && !e.target.closest?.("input, textarea, select, .kx-pop")) {
            // A row open already keeps what was typed: the focus goes back to it.
            if (rowOpen) focusOpen();
            else if (byLine && rows.length) {
                const why = textWhy || barBlank;
                if (why) say?.(`${why}.`);
                else { setShowDetails(true); openLetra(true); editSlideAt(barK); }
            }
            e.preventDefault(); e.stopPropagation();
            return;
        }
        // What the control that has the focus answers itself stays its own
        // (syncKeys.js: a Seg's and a flag's arrows, a button's Espaço).
        const k = syncKey(e, { recording: rec !== null, marking: rec !== null || Boolean(sug) });
        if (!k) return;
        // With a row open (the focus on its buttons, or on the line that cuts)
        // Desfazer undoes no step: Dividir closes, the field takes the focus back.
        if (rowOpen && ["undo", "up", "down"].includes(k)) {
            if (cutting) closeOpen(); else focusOpen();
            e.preventDefault(); e.stopPropagation();
            return;
        }
        if (k === "space" || k === "exact") {
            if (rec !== null) markNext(k === "exact");
            else if (sug && playing) anchorAt(now());
            else if (playing) pause(); else play();
        }
        else if (k === "undo") undoLast(); // Ctrl+Z too, as everywhere in KERYX
        else if (k === "back") seek(now() - SEEK_SECONDS);
        else if (k === "forward") seek(now() + SEEK_SECONDS);
        else if (k === "slower") toSpeed(SPEEDS[Math.max(0, SPEEDS.indexOf(speed) - 1)]);
        else if (k === "faster") toSpeed(SPEEDS[Math.min(SPEEDS.length - 1, SPEEDS.indexOf(speed) + 1)]);
        else {
            // ↑ ↓: the gold to the slide before or after, as a click on its
            // row; while recording only the gold moves, never the music.
            const row = allRows[stepRow(goldRow, k, allRows.length)];
            if (!row) return;
            if (rec !== null) pointAt(row.i); else goToRow(row);
            setWalked((v) => v + 1);
        }
        e.preventDefault(); e.stopPropagation();
    };
    useEffect(() => {
        const onKey = (e) => keysRef.current(e);
        window.addEventListener("keydown", onKey, true);
        return () => window.removeEventListener("keydown", onKey, true);
    }, []);

    // The timeline (owner 2026-11-12, T1–T4; SyncTimeline.jsx): a window of
    // `span` seconds from `from`, 30 s at first, turning its page while it
    // plays unless the operator moved it; the ruler moves the time, the lane
    // holds the marks — a marker moves only after a real drag (4 px), a
    // click on one picks it and goes to its time.
    const laneRef = useRef(null);
    const [spanStep, setSpanStep] = useState(DEFAULT_SPAN);
    const span = spanOf(spanStep, duration);
    const [from, setFrom] = useState(0);
    const viewFollows = useRef(true);
    useEffect(() => {
        if (playing && viewFollows.current) setFrom((f) => followView(f, span, t, duration));
    }, [t, playing, span, duration]);
    useEffect(() => { setFrom((f) => clampFrom(f, span, duration)); }, [span, duration]);
    const timeAtX = (clientX) => {
        const r = laneRef.current?.getBoundingClientRect();
        if (!r || !span) return 0;
        const v = timeOf(Math.max(0, Math.min(1, (clientX - r.left) / r.width)), from, span);
        return duration ? Math.min(duration, v) : v;
    };
    const zoom = (dir, anchor = t) => {
        const next = stepAfter(spanStep, dir, duration);
        const nextSpan = spanOf(next, duration);
        setSpanStep(next);
        setFrom(zoomTo(from, span, nextSpan, anchor, duration));
    };
    const onWheel = ({ zoom: z, delta, at }) => {
        if (z) { zoom(delta > 0 ? 1 : -1, at); return; }
        viewFollows.current = false;
        setFrom((f) => clampFrom(f + Math.sign(delta) * span * 0.15, span, duration));
    };
    const seekFromRuler = (x) => { viewFollows.current = true; seek(timeAtX(x)); };
    const drag = useRef(null);
    const [dragTip, setDragTip] = useState(null); // { text, left } while several move
    const MOVE_PX = 4;
    const dragMarker = (i) => (e) => {
        e.stopPropagation();
        e.preventDefault();
        // Ctrl / Shift on a marker selects its slide, as on its row.
        const k = rowOfLine(i);
        if ((e.ctrlKey || e.metaKey || e.shiftKey) && k >= 0) { pickRow(k, e); return; }
        e.currentTarget.setPointerCapture?.(e.pointerId);
        const group = k >= 0 && picked.has(k) && picked.size > 1 ? pickedLines() : null;
        drag.current = { i, group, base: starts, draft, from: timeAtX(e.clientX), x: e.clientX, moved: false };
    };
    const moveMarker = (e) => {
        const d = drag.current;
        if (!d || d.end || d.start) return;
        if (!d.moved) {
            if (Math.abs(e.clientX - d.x) < MOVE_PX) return;
            d.moved = true;
            marksTouched();
            snapshot();
            setSug(null);
            setDone(null);
            settleAligned(d.group || [d.i]);
            setSel(d.i);
            setRep((r) => (r?.row ? null : r));
        }
        // A mark never goes before the Início (the Início never passes it).
        // Near a cut it snaps there (8 px, at most half a second; Alt: exactly).
        if (!d.group) {
            let v = Math.max(zero, timeAtX(e.clientX));
            const w = laneRef.current?.getBoundingClientRect().width || 0;
            const s = cutsHere && !e.altKey && w ? snapToCut(v, cutsHere, Math.min(SNAP, (8 / w) * span)) : null;
            if (s) v = s.t;
            const next = placeSlide(d.draft, d.i, v);
            // Its lines go with it: said while they are on the lane.
            const k = slideAt(d.i);
            const lines = lineReads[k]?.some((r) => r.row && isMark(r.at));
            setDragTip(s && Math.abs(next[d.i] - v) < STEP ? { text: "grudou no corte", left: pct(v) } : lines && isMark(next[d.i]) ? { text: `${movedWord(next[d.i] - d.base[d.i])} · slide ${k + 1} e suas linhas`, left: pct(next[d.i]) } : null);
            setStarts(next, d.draft);
            return;
        }
        const next = moveSlides(d.draft, d.group, timeAtX(e.clientX) - d.from);
        setStarts(next, d.draft);
        const moved = isMark(next[d.i]) && isMark(d.base[d.i]) ? next[d.i] - d.base[d.i] : 0;
        setDragTip({ text: `${movedWord(moved)} · ${d.group.length} slides`, left: pct(next[d.i]) });
    };
    const movedWord = (by) => `${by >= 0 ? "+" : "−"}${Math.abs(by).toFixed(1).replace(".", ",")} s`;
    const dropMarker = () => {
        const d = drag.current;
        drag.current = null;
        setDragTip(null);
        // A click, not a drag: the gold goes to it and the time to its mark.
        if (d && !d.end && !d.start && !d.moved) { pointAt(d.i); if (isMark(starts[d.i])) seek(starts[d.i]); }
    };
    // A repetition's ring (`i`) or a line's stroke (`row`): only it moves, between the
    // ones around it.
    const dragRing = (k, i, row = 0) => (e) => {
        e.stopPropagation();
        e.preventDefault();
        e.currentTarget.setPointerCapture?.(e.pointerId);
        drag.current = { ring: true, k, i, row, draft, x: e.clientX, moved: false };
    };
    const moveRing = (e) => {
        const d = drag.current;
        if (!d?.ring) return;
        if (!d.moved) {
            if (Math.abs(e.clientX - d.x) < MOVE_PX) return;
            d.moved = true;
            marksTouched();
            snapshot();
            setSug(null);
            setDone(null);
            if (!d.row) settleAligned([], [[firsts[d.k], d.i]]);
            pointAt(firsts[d.k], d.i, d.row);
        }
        if (d.row) {
            const next = dragLine(d.draft, d.k, d.row, timeAtX(e.clientX), step);
            const at = linesRead(next, step)[d.k].find((r) => r.row === d.row).at;
            setDraft(next);
            setDragTip({ text: `linha ${d.row + 1} · ${fmtTime(at)}`, left: pct(at) });
            return;
        }
        const next = dragAgain(d.draft, d.k, d.i, timeAtX(e.clientX), step);
        const at = againTimes(next)[d.k][d.i];
        setDraft(next);
        setDragTip({ text: `${ordinal(d.i)} · ${fmtTime(at)}`, left: pct(at) });
    };
    const dropRing = () => {
        const d = drag.current;
        drag.current = null;
        setDragTip(null);
        if (d?.row && !d.moved) goToLine(d.k, d.row, lineReads[d.k].find((r) => r.row === d.row)?.at);
        else if (d?.ring && !d.moved) playAgain(d.k, d.i, again[d.k][d.i], { start: false });
    };
    // The Início's flag: the same threshold; a click goes to it.
    const dragStart = (e) => {
        e.stopPropagation();
        e.preventDefault();
        e.currentTarget.setPointerCapture?.(e.pointerId);
        drag.current = { start: true, x: e.clientX, moved: false };
    };
    const moveStart = (e) => {
        const d = drag.current;
        if (!d?.start) return;
        if (!d.moved) { if (Math.abs(e.clientX - d.x) < MOVE_PX) return; d.moved = true; snapshot(); }
        setStart(clampStart(starts, timeAtX(e.clientX), end, duration));
    };
    const dropStart = () => {
        const d = drag.current;
        drag.current = null;
        if (d?.start && !d.moved && isMark(inicio)) seek(inicio);
    };
    // The Fim's flag: the same threshold; a click goes to it.
    const dragEnd = (e) => {
        e.stopPropagation();
        e.preventDefault();
        e.currentTarget.setPointerCapture?.(e.pointerId);
        drag.current = { end: true, x: e.clientX, moved: false };
    };
    const moveEnd = (e) => {
        const d = drag.current;
        if (!d?.end) return;
        if (!d.moved) { if (Math.abs(e.clientX - d.x) < MOVE_PX) return; d.moved = true; snapshot(); }
        setEnd(clampEnd(stopTimes(draft, step), timeAtX(e.clientX), duration, inicio));
    };
    const dropEnd = () => {
        const d = drag.current;
        drag.current = null;
        if (d?.end && !d.moved && isMark(end)) seek(end);
    };
    const pct = (x) => `${fracOf(x, from, span) * 100}%`;

    const lyric = byLine
        ? (slideNow >= 0 ? slides.slice(slideOf[slideNow].first, slideOf[slideNow].end).map((l) => l.text).join("\n") : "")
        : playingIdx >= 0 ? slides[playingIdx]?.text : "";
    const dashedSet = new Set(aligned?.dashed || []);
    const lowSet = new Set(aligned?.low || []);
    const slideStartLines = new Set(slideOf.map((g) => { for (let i = g.first; i < g.end; i++) if (isMark(starts[i])) return i; return -1; }));
    const sourceWord = live ? "Ao vivo · relógio, sem mídia" : mediaOnly ? (video ? "Vídeo" : "Áudio") : video ? "Vídeo" : "Playback";
    const anchor = sug ? anchorIndex(starts) : -1;
    // A slide the recording did not have, still unmarked: said under the list.
    // (not one with no words: no recording can have it).
    const missing = !(sug || done) ? [] : (byLine ? slideOf.map((g, k) => (isMark(g.start) ? -1 : k)).filter((k) => k >= 0) : (sug || done).missing.filter((i) => !isMark(starts[i])))
        .filter((k) => (byLine ? slides.slice(slideOf[k].first, slideOf[k].end).some((l) => l.text?.trim()) : slides[k]?.text?.trim()));
    // The rows: one per slide (its lines, one time) — slide by slide on the old page.
    const rows = byLine
        ? slideOf.map((g, k) => ({ k, i: g.first, g, text: slideRange(g).map((i) => slides[i]?.text || "").join("\n"), label: g.label, value: g.start }))
        : slides.map((s, i) => ({ k: i, i, g: null, text: s.text, label: s.label, value: starts[i] }));
    // Depois da letra is the last row, with no number (`g` null: no slide yet).
    if (afterK >= 0) rows.pop();
    const allRows = hasAfter ? [...rows, { k: rows.length, i: afterLine, g: slideOf[afterK] || null, text: "", label: slideOf[afterK]?.label, value: afterAt, last: true }] : rows;
    const pickable = allRows.filter((r) => r.i < n);
    const rowText = (k) => allRows[k]?.text || "";
    // Several slides at once (owner 2026-11-11): Ctrl adds one, Shift a
    // range, the right click "daqui até o fim"; a marker of one of them
    // dragged, or − / + on one, moves them all by the same amount (moveSlides).
    const rowOfLine = (i) => allRows.findIndex((r) => (r.g ? i >= r.g.first && i < r.g.end : r.i === i));
    const holderOf = (r) => (r.g ? slideRange(r.g).find((x) => isMark(starts[x])) ?? r.g.first : r.i);
    // The gold row: the slide marked next while recording, else the one
    // chosen. A plain click on a row, Enter on its name and ↑ ↓ put it there
    // (DEZ-220), the time on its mark; ↑ ↓ keep it in view, and the focus
    // with it when it is on a row's name.
    const goldRow = rowOfLine(rec !== null ? rec : sel);
    const onAfter = allRows[goldRow]?.last === true;
    const chosenK = Math.max(0, Math.min(goldRow < 0 ? 0 : goldRow, rows.length - 1)); // the slide chosen
    // The slide the bar over the list acts on: the gold one (Depois da letra: none,
    // and a new slide goes before it).
    const barK = onAfter ? rows.length - 1 : chosenK;
    const goToRow = ({ k, i, value }) => {
        if (picked.size) setPicked(new Set());
        rangeFrom.current = k;
        pointAt(i);
        if (!isMark(value)) return;
        seek(value);
        // While it plays the timeline turns its page by itself.
        if (!playing) setFrom((f) => showTime(f, span, value, duration));
    };
    const listRef = useRef(null);
    const [walked, setWalked] = useState(0);
    useKeepInView(listRef, rowNow ? ".sync-ln.is-prev" : ".sync-row:has(> .sync-slide[aria-pressed='true'])", [walked], { enabled: walked > 0 });
    useFocusFollows(listRef, ".sync-slide", ".sync-slide[aria-pressed='true']", [goldRow]);
    const pickedLines = () => [...picked].map((k) => allRows[k]).filter(Boolean).map(holderOf);
    // Shift takes from the row clicked last (a plain click counts: owner
    // 2026-12-19), else from the gold row, to this one (pickRange).
    const pickRow = (k, e) => {
        const gold = rowOfLine(sel);
        const r = pickRange(picked, rangeFrom.current, k, { shift: e.shiftKey, ctrl: e.ctrlKey || e.metaKey, from: gold >= 0 ? gold : null });
        rangeFrom.current = r.anchor;
        setPicked(r.picked);
    };
    const rowMenu = (e, { k, g, i, value, last }) => {
        e.preventDefault();
        const words = !last && g && !isBlank(draft[k]);
        const blankOff = blankWhy || (rec !== null ? textWhy : "");
        menu(e, { title: last ? "Depois da letra" : `Slide ${k + 1}`, items: [
            words && menuItem("editarSlide", { disabled: Boolean(textWhy), title: textWhy || undefined, onSelect: () => editSlideAt(k) }),
            words && { label: draft[k].lines.length > 2 ? "Dividir…" : "Dividir", icon: "split", disabled: Boolean(textWhy || splitWhy(draft, k)), title: textWhy || splitWhy(draft, k) || undefined, onSelect: () => splitSlideAt(k) },
            words && { label: "Juntar com o próximo", icon: "join", disabled: Boolean(textWhy || joinWhy(draft, k)), title: textWhy || joinWhy(draft, k) || undefined, onSelect: () => joinSlideAt(k) },
            words && menuItem("duplicar", { disabled: Boolean(textWhy), title: textWhy || undefined, onSelect: () => putText(copyText(draft, k), k + 1) }),
            words && { label: "Repete", icon: "repeat", disabled: Boolean(repeatOff(k)), title: repeatOff(k) || REPEAT_TIP, sub: repeatItems(k) },
            byLine && !last && "sep",
            byLine && !last && { label: "Novo slide depois", icon: "plus", disabled: Boolean(textWhy), title: textWhy || undefined, onSelect: () => newSlideAt(k) },
            byLine && !last && { label: "Slide em branco depois", icon: "plus", disabled: Boolean(blankWhy), title: blankWhy || "Um slide sem palavras: as telas mostram só o fundo e o som continua",
                sub: PARTS.map((p) => ({ label: p, onSelect: () => insertPart(k, p) })) },
            byLine && !last && "sep",
            !last && { label: "Selecionar daqui até o fim", icon: "listChecks", onSelect: () => { setPicked(new Set(pickable.filter((r) => r.k >= k).map((r) => r.k))); rangeFrom.current = k; } },
            { label: "Selecionar todos", icon: "listChecks", onSelect: () => setPicked(new Set(pickable.map((r) => r.k))) },
            picked.size > 0 && { label: "Limpar a seleção", icon: "x", onSelect: () => setPicked(new Set()) },
            "sep",
            { label: "Tirar a marca", icon: "x", disabled: !isMark(value), onSelect: () => (last ? clearAfter() : g ? clearSlide(g) : unmark(i)) },
            { label: "Tirar todas as marcações…", icon: "x", disabled: !marked, onSelect: clearAll },
            g && "sep",
            // One put in here goes as it came; one of the lyrics is a change of them.
            g && isBlank(draft[g === slideOf[afterK] ? afterK : k]) && (draft[g === slideOf[afterK] ? afterK : k].part && !edited
                ? { label: "Tirar o slide em branco", icon: "x", onSelect: () => takeBlank(slideOf.indexOf(g)) }
                : { label: "Tirar o slide em branco", icon: "x", disabled: Boolean(blankOff || textWhy), title: blankOff || textWhy || undefined, onSelect: () => putText(dropText(draft, slideOf.indexOf(g)), Math.max(0, slideOf.indexOf(g) - 1)) }),
            words && menuItem("excluir", { disabled: Boolean(textWhy || dropWhy(draft, k)), title: textWhy || dropWhy(draft, k) || undefined, onSelect: () => dropSlideAt(k) }),
        ].filter(Boolean) });
    };
    // ---------- The slides' words (owner 2026-12-26, request 1; slideText.js) ----------
    // `res`: { draft, at, was, now, turned }, one undo step; the gold on slide `to`.
    const putText = (res, to, note = "") => {
        const running = align?.phase === "run";
        if (running) cancelAlign();
        shutRow();
        snapshot({ text: { at: res.at, was: res.was, now: res.now } });
        setDraft(res.draft);
        setEdited(true);
        setSug(null); setDone(null); setFinished(false); setPicked(new Set()); setRep(null);
        setSel(draftGroups(res.draft)[Math.max(0, Math.min(to, res.draft.length - 1))].first);
        setWalked((v) => v + 1);
        const words = [note, turnedWords(res.turned), running && "O ajuste das marcas foi cancelado."].filter(Boolean).join(" ");
        if (words) say?.(words);
    };
    // From the keyboard the focus goes back to the gold slide.
    const toList = () => { if (lastInputWasKeyboard()) requestAnimationFrame(() => listRef.current?.querySelector(".sync-slide[aria-pressed='true']")?.focus({ preventScroll: true })); };
    const focusOpen = () => listRef.current?.querySelector(".sync-open :is(textarea, .sync-cutter)")?.focus();
    const closeOpen = () => { shutRow(); toList(); };
    const openOn = (k) => { setSel(firsts[k]); setRep(null); setPicked(new Set()); setCutting(null); setWalked((v) => v + 1); };
    const editSlideAt = (k) => {
        const why = textWhy || (isBlank(draft[k]) ? "Um slide em branco não tem letra" : "");
        if (why) { say?.(`${why}.`); return; }
        openOn(k);
        setField({ k, text: draft[k].body, was: draft[k].body });
    };
    const newSlideAt = (k) => { openOn(k); setField({ k, text: "", was: "", add: true }); };
    const splitSlideAt = (k) => {
        const count = draft[k].lines.length;
        if (count === 2) { cutHere(k, 1); return; }
        openOn(k);
        setField(null);
        setCutting({ k, at: Math.round(count / 2) });
    };
    // The second half is the gold one: with no time of its own it waits for Aqui there.
    const cutHere = (k, row) => { putText(splitText(draft, k, row), k + 1); toList(); };
    const joinSlideAt = (k) => putText(joinText(draft, k), k);
    const dropSlideAt = async (k) => {
        const slide = draft[k];
        if (!(await ask(dropQuestion(slide, k)))) return;
        const now = pageRef.current.draft;
        if (now[k]?.text !== slide.text) return;
        putText(dropText(now, k), Math.min(k, now.length - 2));
    };
    // Pronto: the field's words are the slide's. false: it stays open (nothing written).
    const keepField = () => {
        const { k, add, text } = field;
        const res = add ? addText(draft, k, text) : editText(draft, k, text);
        if (res.refused) { say?.(EMPTY_WORDS); return false; }
        setField(null);
        if (res.draft) {
            // Cut in it, the first half with no time is the one to mark.
            const waits = res.draft.slice(res.at, res.at + res.now).findIndex((s) => !isMark(s.at));
            putText(res, res.at + (res.now > 1 && waits > 0 ? waits : 0));
        }
        toList();
        return true;
    };
    const finishOpen = () => { if (field) return keepField(); setCutting(null); return true; };
    // Salvar with the row still open: its words first, then the page as it is by then.
    const saveOpen = (all = false) => {
        let ok = false;
        flushSync(() => { ok = finishOpen(); });
        if (ok) saveButton.current?.(all);
    };
    // A press outside the open row is Pronto (Dividir: Cancelar). A click on
    // another row, which may have another number by then, still goes to that slide.
    const pageRef = useRef(null);
    pageRef.current = { draft, finishOpen, focusOpen, emptied: () => Boolean(field && !field.add && editText(draft, field.k, field.text).refused), openK: (field || cutting)?.k, go: (k) => { const row = allRows[k]; if (row) goToRow(row); } };
    const rowOpen = Boolean(field || cutting);
    useEffect(() => {
        if (!rowOpen) return undefined;
        let inside = false;
        const own = (el) => Boolean(el instanceof Element && el.closest(".sync-open, .kx-pop, .ctx-menu, .dialog, .scrim:not(.win-scrim)"));
        const down = (e) => { inside = own(e.target); };
        const press = (e) => {
            if (inside || own(e.target) || !(e.target instanceof Element)) { inside = false; return; }
            const { openK, emptied, draft: was } = pageRef.current;
            // Emptied, it stays open for an answer: only listening goes on.
            if (emptied()) {
                if (!heldByEmpty(e.target)) return;
                e.preventDefault(); e.stopPropagation();
                pageRef.current.finishOpen(); // says why
                pageRef.current.focusOpen();
                return;
            }
            const row = e.target.closest(".sync-list [data-k]");
            const k = row ? Number(row.dataset.k) : null;
            flushSync(() => { pageRef.current.finishOpen(); });
            const more = pageRef.current.draft.length - was.length;
            if (k === null || !more) return;
            e.preventDefault(); e.stopPropagation();
            pageRef.current.go(k > openK ? k + more : k);
        };
        // A button that is off gets no click: the press there is outside too
        // (kept after the event, or the button it turns on would take the click).
        const up = (e) => {
            if (inside || own(e.target) || !(e.target instanceof Element) || !e.target.closest(":disabled")) return;
            setTimeout(() => { if (pageRef.current.openK !== undefined && !pageRef.current.finishOpen()) pageRef.current.focusOpen(); }, 0);
        };
        document.addEventListener("pointerdown", down, true);
        document.addEventListener("pointerup", up, true);
        document.addEventListener("click", press, true);
        document.addEventListener("contextmenu", press, true);
        return () => { document.removeEventListener("pointerdown", down, true); document.removeEventListener("pointerup", up, true); document.removeEventListener("click", press, true); document.removeEventListener("contextmenu", press, true); };
    }, [rowOpen]);
    const guesses = !byLine || follow !== "marks" || !guessing ? [] : leads ? draft.map((s, k) => (isMark(s.at) ? null : content.slides[k]?.start ?? null)) : guessedStarts(draft, { length: isMark(end) ? end + endFade : duration, from: zero, repeats: countsAgain, stop: isMark(end) ? end : undefined });
    // Repete (slideRepeat.js): how many times the slide is sung, in its rows as //5x.
    const repeatOff = (k) => repeatWhy({ after: onAfter && k === barK, blank: !draft[k] || isBlank(draft[k]), apart: !canInsert || !hasText(draft), rec: rec !== null, dashed: Boolean(sug || aligned), run: align?.phase === "run", open: rowOpen });
    const timesOf = (k) => (draft[k] ? draft[k].again.length + 1 : 1);
    const repeatAt = (k, times) => {
        setCounting(null);
        const res = setTimes(draft, k, times);
        if (res.draft) putText(res, k, repeatsWords(k, times, countsAgain));
    };
    const repeatItems = (k) => [...COUNTS.map((c) => ({ label: timesWord(c), checked: c === timesOf(k), onSelect: () => repeatAt(k, c) })), "sep",
        { label: "Outro…", checked: timesOf(k) > COUNTS.at(-1), onSelect: () => setCounting(k) }];
    const openRepeat = (k, at) => menu({ preventDefault() {}, stopPropagation() {}, currentTarget: at, clientX: 0, clientY: 0 }, { items: repeatItems(k) });
    const reads = countsAgain ? againRead(draft, { stop: isMark(end) ? end : undefined }) : [];
    // The repetition playing now, by its mark or its estimate.
    const airAgain = slideNow >= 0 && !sug ? (reads[slideNow] || []).findLastIndex((v) => isMark(v) && v <= t) : -1;
    const repLook = (k, i) => [k === slideNow && i === airAgain ? "is-air" : "", k === goldRow && i === repNow ? (rec !== null ? "is-next" : "is-sel") : "",
        isMark(again[k][i]) && (sug || hasRep(aligned?.reps, firsts[k], i)) ? "is-sug" : "", hasRep(aligned?.repsLow, firsts[k], i) ? "is-low" : ""].filter(Boolean).join(" ");
    const rings = countsAgain ? draft.flatMap((s, k) => (again[k].some(isMark) ? [{ key: firsts[k], from: s.at, items: again[k].flatMap((v, i) => (isMark(v) ? [{
        key: i, v, cls: repLook(k, i), label: ordinal(i), title: `Slide ${k + 1} · ${ordinal(i)} vez · ${fmtTime(v)}${hasRep(aligned?.repsLow, firsts[k], i) ? " · confira" : ""} · arraste para ajustar`,
        onPointerDown: dragRing(k, i), onPointerMove: moveRing, onPointerUp: dropRing,
    }] : [])) }] : [])) : [];
    // A line's stroke: thin and with no flag, less than a ring; one by estimate has none.
    const strokes = lineReads.flatMap((list, k) => list.filter((r) => r.row && isMark(r.at)).map(({ row, at }) => ({
        key: `${k}:${row}`, v: at, label: "", title: `Slide ${k + 1} · linha ${row + 1} · ${fmtTime(at)} · arraste para ajustar`,
        cls: `is-line ${slideNow === k && lit?.row === row && !sug ? "is-air" : ""} ${k === goldRow && row === rowNow ? "is-sel" : ""} ${sug || dashedSet.has(firsts[k]) ? "is-sug" : ""}`,
        onPointerDown: dragRing(k, null, row), onPointerMove: moveRing, onPointerUp: dropRing,
    })));
    const barBlank = onAfter ? "Escolha um slide da letra" : !rows.length || isBlank(draft[barK]) ? "Um slide em branco não tem letra" : "";
    const slideBar = byLine && rows.length > 0 && (
        <SlideBar name={onAfter ? "Depois da letra" : `Slide ${barK + 1}`} long={onAfter} acts={[
            { label: "Editar", icon: "edit", title: "Editar a letra deste slide · F2 ou dois cliques", why: textWhy || barBlank, run: () => editSlideAt(barK) },
            { label: "Dividir", icon: "split", title: "Dividir em dois slides: o primeiro fica com o tempo", why: textWhy || barBlank || splitWhy(draft, barK), run: () => splitSlideAt(barK) },
            { label: "Juntar", icon: "join", title: "Juntar com o próximo slide: fica o tempo deste", short: true, why: textWhy || barBlank || joinWhy(draft, barK), run: () => joinSlideAt(barK) },
            { label: "Novo slide", icon: "plus", title: onAfter ? "Escrever um slide no fim da letra" : "Escrever um slide depois deste", short: true, why: textWhy, run: () => newSlideAt(barK) },
            { label: barWord(onAfter ? 1 : timesOf(barK)), icon: "repeat", title: REPEAT_TIP, menu: true, on: !onAfter && timesOf(barK) > 1, why: repeatOff(barK), run: (e) => openRepeat(barK, e.currentTarget) },
        ]} />
    );
    const openFind = () => { stopRecording(); setFind(true); };
    // Buscar marcas ▾ (B1 = B): the two ways to marks ready-made, as a menu
    // under the button, and the slides spread evenly at its end.
    const whyOther = otherWhy({ media, slides: n, rows: libMedia }) || (align?.phase === "run" ? "Espere o ajuste terminar" : "");
    const openFindMenu = (e) => {
        const at = e.currentTarget;
        menu({ preventDefault() {}, stopPropagation() {}, currentTarget: at, clientX: 0, clientY: 0 }, { items: [
            { label: "Na internet (LRCLIB)…", icon: "globe", onSelect: openFind },
            { label: "De outra gravação da Mídia…", icon: "media", disabled: Boolean(whyOther), title: whyOther || "As marcas de outro vídeo ou áudio da Mídia, levadas a este arquivo pela harmonia", onSelect: () => { stopRecording(); setAlignDlg(true); } },
            "sep",
            { label: "Distribuir pelo tempo…", icon: "alignJustify", disabled: !duration, title: duration ? `Espalha as ${byLine ? "linhas" : "marcas"} igualmente pela duração da música · depois ajuste as que destoarem` : "Preencha a duração da música no editor", onSelect: spread },
        ] });
    };
    // Tirar todas as marcações (owner 2026-11-14): one undo step; the Fim stays.
    const clearAll = async () => {
        if (!marked) return;
        const inner = innerNames(draft, step);
        if (!(await ask({ title: "Tirar todas as marcações?", text: `${marked === 1 ? `O tempo marcado de "${title}" sai` : `Os ${marked} tempos marcados de "${title}" saem`}${inner ? `, com os ${inner}` : ""}.${isMark(end) ? " O Fim fica." : ""} Desfazer (Backspace) traz de volta.`, ok: "Tirar todas", danger: true }))) return;
        change(starts.map(() => null));
        setRec(null);
        setRep(null);
        setSel(firsts[0] ?? 0);
    };
    // A slide with no words put in before slide `k` of the draft (insertSlide),
    // with a time or none; every other mark, second and line where it was (DEZ-166).
    // With a time it is a mark made here, as Aqui's: the offer to adjust the
    // old file's marks goes. -> what to add to the caller's sentence.
    const insertBlank = (k, label, at = null) => {
        const line = firsts[k] ?? n;
        const running = at === null && align?.phase === "run";
        if (at !== null) marksTouched(); else if (running) cancelAlign();
        shutRow();
        const put = (d) => insertSlide(d, k, { label });
        const next = put(draft);
        snapshot({ inserted: partNo(next, k) });
        setDraft(at === null ? next : withStarts(next, setMark(slideStarts(next), line, at)));
        setAligned((a) => a && { ...shiftAligned(a, line), before: put(a.before) });
        setSug(null); setDone(null); setFinished(false); setPicked(new Set());
        setSel((v) => (at !== null && rec === null ? line : goldPast(v, line, n)));
        setRec((v) => goldPast(v, line, n));
        setRep((r) => (r && r.line >= line ? { ...r, line: r.line + 1 } : r));
        return running ? " O ajuste das marcas foi cancelado." : "";
    };
    // The right click's: after slide `k`, with no time yet.
    const insertPart = (k, label) => {
        if (!lineRows || blankWhy) return;
        const end = k + 1 === draft.length && hasAfter;
        const more = insertBlank(k + 1, label);
        say?.(`${end ? `${label} no fim: marque em “Depois da letra” onde a letra sai.` : `${label} depois do slide ${k + 1}${follow === "time" ? "." : ", sem tempo ainda: marque com Aqui."}`} ${applyWord} põe na letra.${more}`);
    };
    // One put in on the page, taken out again (no words are lost).
    const takeBlank = (k) => {
        const line = firsts[k];
        marksTouched(MARKS_CHANGED);
        shutRow();
        snapshot({ removed: partNo(draft, k) });
        setDraft(removeSlide(draft, k));
        setAligned((a) => { const left = touchAligned(a, [line]); return left && { ...shiftAligned(left, line, -1), before: removeSlide(left.before, k) }; });
        setSug(null); setDone(null); setFinished(false); setPicked(new Set());
        setSel((v) => (v > line ? v - 1 : v));
        setRec((v) => (v !== null && v > line ? v - 1 : v));
        setRep((r) => (r && r.line > line ? { ...r, line: r.line - 1 } : r));
    };
    // The ✕ of Depois da letra: the lyrics stay to the end again.
    const clearAfter = () => { if (draft[afterK]?.part) takeBlank(afterK); else clearSlide(slideOf[afterK]); };
    // Its Aqui, and a time typed there.
    const leaveHere = () => { const at = now(); const why = leaveWhy(draft, at, afterK, step); if (why) say?.(why); else takeOff(at); };
    const leaveAt = (v) => {
        if (v === null) { if (isMark(afterAt)) clearAfter(); return; }
        const why = leaveWhy(draft, v, afterK, step);
        if (why) say?.(why); else takeOff(v);
    };

    // The page opens at the Início (C3 A): the media there, the window around it.
    const opened = useRef(false);
    const onMeta = (e) => {
        const el = e.currentTarget;
        const d = Number.isFinite(el.duration) ? el.duration : null;
        setMediaDur(d);
        if (opened.current) return;
        opened.current = true;
        const at = clampStart(starts, start, end, d);
        if (isMark(at)) { el.currentTime = at; setT(at); viewFollows.current = true; setFrom(Math.max(0, at - 2)); }
    };

    // Karaokê with 1 or 2 lines at a time: the slide keeps its one row, each line or
    // pair in it with its own small time (owner 2026-12-26; one row per slide since
    // 2026-11-11), the gold one with the field and the buttons a slide's row has.
    const linesEl = ({ k, g, i, text, label, value }, { gold, onAir, dashed, low, nudge: move }) => {
        const words = String(text).split("\n");
        return (
            <>
                <button type="button" className="sync-slide" tabIndex={k === Math.max(0, goldRow) ? 0 : -1} aria-pressed={k === goldRow} aria-current={onAir ? "true" : undefined} aria-label={`Slide ${k + 1}${label ? ` · ${label}` : ""}`}>
                    <span className="n">{k + 1}</span>
                </button>
                <span className="sync-lns">
                    {label && <b className="sync-lab">[{label}]</b>}
                    {lineReads[k].map(({ row, size, at, guess, kept }) => {
                        const here = gold && repNow === null && row === rowNow;
                        const est = guess ?? (row ? null : guesses[k] ?? null);
                        const by = (d) => () => (row ? changeTo(dragLine(draft, k, row, at + d, step)) : move(d)());
                        return (
                            <span key={row} data-row={row} className={`sync-ln ${here ? "is-prev" : ""} ${onAir && lit?.row === row ? "is-air" : ""}`}>
                                <button type="button" className="sync-txt sync-lines" tabIndex={k === Math.max(0, goldRow) ? 0 : -1} aria-pressed={here}>{words.slice(row, row + size).map((l, x) => <span key={x}>{l}</span>)}</button>
                                {!row && low && lowTag}
                                {here ? <>
                                    <TimeField onBad={badTime} value={at} guess={isMark(est) ? guessWords(est) : ""} sug={Boolean(sug) || dashed} low={low} label={row ? `Tempo da ${row + 1}ª linha` : undefined}
                                        onCommit={(v) => (row ? setLine(k, row, v) : v === null ? clearSlide(g) : setSlide(g, v))} />
                                    <span className="sync-acts">
                                        <IconBtn small name="minus" title={`−${String(STEP).replace(".", ",")} s`} disabled={!isMark(at)} onClick={by(-STEP)} />
                                        <IconBtn small name="plus" title={`+${String(STEP).replace(".", ",")} s`} disabled={!isMark(at)} onClick={by(STEP)} />
                                        <Btn small title={row ? "Marcar esta linha no tempo de agora" : "Marcar este slide no tempo de agora"} onClick={() => (row ? setLine(k, row) : slideHere(g, i))}>Aqui</Btn>
                                        <IconBtn small name="x" title="Tirar a marca · o dourado volta para cá" disabled={!isMark(at) && !isMark(kept)} onClick={() => (row ? setLine(k, row, null) : clearSlide(g))} />
                                    </span>
                                </> : <span className={`sync-lnt ${isMark(at) && (sug || dashed) ? "is-sug" : ""}`} title={isMark(est) ? "Entra por estimativa" : undefined}>{row || !isMark(value) ? lineWord(at, est) : fmtTime(value)}</span>}
                            </span>
                        );
                    })}
                </span>
            </>
        );
    };
    // A slide's Aqui.
    const slideHere = (g, i) => { setSlide(g, now()); setSel(i); setRep(null); if (rec !== null) goAfter(draft, starts, i); };
    const lowTag = <span className="sync-check" title={aligned?.door === "cuts" ? "Uma troca duvidosa ou estimada: toque um pouco antes e confira" : "As gravações se parecem pouco aqui: toque um pouco antes e confira"}>confira</span>;

    // The intro setting shares the list with the slide it precedes.
    const introRow = (
        <>
                            {!live && n > 0 && !mediaOnly && follow === "marks" && (!isMark(rows[0]?.value) || rows[0].value > zero) && (
                                <div className="sync-row sync-intro" role="listitem" title="O que as telas mostram antes do 1º slide entrar">
                                    <span className="n">Intro</span>
                                    <span className="sync-txt sync-lines"><span>Antes do 1º slide{isMark(rows[0]?.value) ? ` · ${fmtTime(zero).slice(0, -3)}–${fmtTime(rows[0].value).slice(0, -3)}` : ""}</span></span>
                                    <Seg small label="Antes do 1º slide" value={intro || "blank"} onChange={(v) => setIntro(v === "blank" ? "" : v)}
                                        options={[["blank", "Só o fundo"], ["title", "Título"], ["slide", "1º slide"]]} />
                                </div>
                            )}
        </>
    );
    const rowsEl = (
        <>
                            {allRows.map((row) => {
                                const { k, i, g, text, label, value, last } = row;
                                const inside = (x) => (g ? x !== null && x >= g.first && x < g.end : x === i);
                                const holder = holderOf(row);
                                const dashed = dashedSet.has(holder);
                                const low = dashed && lowSet.has(holder);
                                const onAir = (g ? slideNow === k : i === playingIdx) && !sug;
                                const nudge = (d) => () => change(picked.has(k) && picked.size > 1 ? moveSlides(draft, pickedLines(), d) : placeSlide(draft, holder, value + d));
                                if (cutting && !last && k === cutting.k) return <SlideCut key={k} n={k + 1} lines={text.split("\n")} at={cutting.at} onAt={(to) => setCutting({ k, at: to })} onCut={(to) => cutHere(k, to)} onCancel={closeOpen} />;
                                const fieldEl = field && !last && k === field.k && <SlideField key={field.add ? "new" : k} n={field.add ? "" : k + 1} add={field.add} value={field.text} onChange={(v) => setField((f) => f && { ...f, text: v })} onDone={keepField} onCancel={closeOpen} onDrop={!field.add && !dropWhy(draft, k) ? () => dropSlideAt(k) : null} />;
                                if (fieldEl && !field.add) return fieldEl;
                                const gold = sug ? inside(anchor) : k === goldRow;
                                const lined = step > 0 && !last && Boolean(g) && lineReads[k]?.length > 1;
                                const rowEl = (
                                    <div key={last ? "after" : k} data-k={k} role="listitem" className={`sync-row ${last ? "is-last" : ""} ${lined ? "has-lines" : ""} ${onAir ? (lined ? "has-air" : "is-air") : ""} ${gold && (!lined || repNow !== null) ? "is-prev" : ""} ${inside(sel) || (lined && gold) ? "is-sel" : ""} ${picked.has(k) ? "is-marked" : ""} ${sug || dashed ? "is-sug" : ""} ${!last && timesOf(k) > 1 ? "has-again" : ""}`}
                                        // The row's own buttons and its chips: the click goes on to the console, which
                                        // takes the focus off them after the mouse (else Espaço pressed them again).
                                        onClick={(e) => { if (e.target.closest(".sync-acts, .sync-again")) return; if ((e.ctrlKey || e.metaKey || e.shiftKey) && i < n) { pickRow(k, e); return; } const ln = lined && e.target.closest("[data-row]"); if (ln) { const { row: x, at, guess } = lineReads[k].find((r) => r.row === Number(ln.dataset.row)); goToLine(k, x, at ?? (x ? guess : null)); } else goToRow(row); }}
                                        onDoubleClick={(e) => { if (g && !last && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.target.closest(".sync-time, .sync-acts, .sync-again")) editSlideAt(k); }}
                                        onContextMenu={(e) => rowMenu(e, row)} title={last ? undefined : text}>
                                        {lined ? linesEl(row, { gold, onAir, dashed, low, nudge }) : <>
                                        {/* The slide itself is the button (its click is the row's); the field and the actions stand beside it, not inside. */}
                                        <button type="button" className="sync-slide" tabIndex={k === Math.max(0, goldRow) ? 0 : -1} aria-pressed={k === goldRow} aria-current={onAir ? "true" : undefined}>
                                            {!last && <span className="n">{k + 1}</span>}
                                            <span className="sync-txt sync-lines">
                                                {last ? <b className="sync-lab">Depois da letra{label && label !== PARTS[0] ? ` · ${label}` : ""}</b> : label && <b className="sync-lab">[{label}]</b>}
                                                {last ? <span>{afterWords(value, { live })}</span> : text ? String(text).split("\n").map((l, x) => <span key={x}>{l}</span>) : <span className="sync-silent">em branco</span>}
                                            </span>
                                        </button>
                                        {low && lowTag}
                                        <TimeField onBad={badTime} value={value} guess={!last && isMark(guesses[k]) ? guessWords(guesses[k]) : ""} sug={Boolean(sug) || dashed} low={low} disabled={last && Boolean(afterWhy)} label={last ? "Tempo em que a letra sai" : undefined}
                                            onCommit={(v) => (last ? leaveAt(v) : g ? (v === null ? clearSlide(g) : setSlide(g, v)) : change(setMark(starts, i, v)))} />
                                        <span className="sync-acts">
                                            <IconBtn small name="minus" title={`−${String(STEP).replace(".", ",")} s`} disabled={!isMark(value)} onClick={nudge(-STEP)} />
                                            <IconBtn small name="plus" title={`+${String(STEP).replace(".", ",")} s`} disabled={!isMark(value)} onClick={nudge(STEP)} />
                                            <Btn small disabled={last && Boolean(afterWhy)} title={last ? afterWhy || "A letra sai das telas no tempo de agora; o som continua" : "Marcar este slide no tempo de agora"}
                                                onClick={() => { if (last) leaveHere(); else if (g) slideHere(g, i); else markHere(i); }}>Aqui</Btn>
                                            <IconBtn small name="x" title={last ? "A letra fica até o fim" : "Tirar a marca · o dourado volta para cá"} disabled={!isMark(value)} onClick={() => { if (last) clearAfter(); else if (g) clearSlide(g); else unmark(i); }} />
                                        </span>
                                        </>}
                                        {!last && timesOf(k) > 1 && <RepeatChips k={k} word={timesWord(timesOf(k))} why={repeatOff(k)} onMenu={(at) => openRepeat(k, at)} onBad={badTime}
                                            note={repeatNote({ live, counts: countsAgain, marked: again[k].some(isMark), lines: lined, n: timesOf(k) })}
                                            chips={countsAgain ? again[k].map((at, i) => ({ i, at, guess: isMark(at) || rec !== null ? null : reads[k]?.[i], cls: repLook(k, i) })) : []}
                                            onPlay={(i) => playAgain(k, i, again[k][i] ?? reads[k]?.[i])} onTime={(i, v) => setAgain(k, i, v)} />}
                                    </div>
                                );
                                return fieldEl ? [rowEl, fieldEl] : rowEl;
                            })}
        </>
    );
    const listNotes = (
        <>
                        {picked.size > 0 && <div className="listhead sync-picked" role="status"><span className="kx-meta">{picked.size} {picked.size === 1 ? "selecionado" : "selecionados"} · arraste uma marca deles ou use − / +: todos andam juntos · Esc limpa</span></div>}
                        {missing.length > 0 && <div className="listhead"><span className="kx-meta">{missing.length === 1 ? `${missing[0] + 1} · "${firstLine(byLine ? rowText(missing[0]) : slides[missing[0]]?.text)}" não está nessa gravação: marque com Aqui.` : `${missing.map((i) => i + 1).join(", ")} não estão nessa gravação: marque com Aqui.`}</span></div>}
        </>
    );
    // Editar vídeo's Corte (vistoria de UX 2026-12-07, V3 = A): each row is the
    // time, the button that marks it at the time playing now and Ouvir; − / +
    // and Achar o som wait under "Ajuste fino"; one line says when the sound
    // starts to come down and when it is gone (the Fim is where the fade
    // STARTS). The page's own panel (Marcar os tempos) keeps its rows.
    const secs = (v) => fmtTime(v).slice(0, -3);
    const hostCut = !live ? (
        <>
            <div className="sync-list sync-cut">
                <div className={`sync-row sync-start ${isMark(inicio) ? "is-set" : ""}`} title="De onde o arquivo começa no ar · o arquivo não muda">
                    <span className="n">Início</span>
                    <TimeField onBad={badTime} label="Início do arquivo" value={inicio} onCommit={(v) => changeStart(v)} />
                    <span className="sync-acts">
                        <Btn small kind="outline" onClick={() => changeStart(now())} title="Marca o Início no tempo que está tocando agora">Início aqui</Btn>
                        <Btn small data-listen="" disabled={!isMark(inicio)} onClick={hearStart} title="Tocar do Início, entrando como no ar"><Icon name="play" size={12} />Ouvir</Btn>
                        <IconBtn small name="x" title="Tirar o início · começa no começo do arquivo" disabled={!isMark(inicio)} onClick={() => changeStart(null)} />
                    </span>
                </div>
                <div className={`sync-row sync-end ${isMark(end) ? "is-set" : ""}`} title="Onde o som começa a descer; sai do ar quando o fade acaba">
                    <span className="n">Fim</span>
                    <TimeField onBad={badTime} label="Fim do arquivo" value={end} onCommit={(v) => changeEnd(v)} />
                    <span className="sync-acts">
                        <Btn small kind="outline" onClick={() => changeEnd(now())} title="Marca o Fim no tempo que está tocando agora">Fim aqui</Btn>
                        <Btn small data-listen="" disabled={!isMark(end)} onClick={hearEnd} title="Tocar os 4 s antes do fim e o fade, que para sozinho"><Icon name="play" size={12} />Ouvir</Btn>
                        <IconBtn small name="x" title="Tirar o fim · toca até o arquivo acabar" disabled={!isMark(end)} onClick={() => changeEnd(null)} />
                    </span>
                </div>
                <div className="sync-row sync-cutline">
                    <span className="sync-txt sync-cutline-t">{isMark(end) ? `O som começa a descer em ${secs(end)} e sai do ar em ${secs(end + endFade)}.` : "Sem fim marcado, o arquivo toca até acabar."}</span>
                    {isMark(end) && <><span className="kx-meta">Fade</span><NumBox label="Segundos do fade" value={endFade} min={0} max={10} step={0.1} unit="s" onChange={(v) => { snapshot(); setEndFade(Math.round(v * 10) / 10); }} /></>}
                </div>
            </div>
            <div className="cfg sync-fine">
                <CfgDisc title="Ajuste fino" summary="− e + de 0,1 s · Achar o som">
                    <div className="sync-list">
                        <div className="sync-row">
                            <span className="n">Início</span>
                            <span className="sync-acts">
                                <IconBtn small name="minus" title="−0,1 s · Shift 1 s · Alt 0,01 s" disabled={!isMark(inicio)} onClick={(e) => changeStart(inicio - endStep(e))} />
                                <IconBtn small name="plus" title="+0,1 s · Shift 1 s · Alt 0,01 s" onClick={(e) => changeStart(zero + endStep(e))} />
                                <Btn small disabled={Boolean(findWhy)} onClick={findSound} title={findWhy || "Põe o Início um pouco antes do primeiro som do arquivo"}>Achar o som</Btn>
                            </span>
                        </div>
                        <div className="sync-row">
                            <span className="n">Fim</span>
                            <span className="sync-acts">
                                <IconBtn small name="minus" title="−0,1 s · Shift 1 s · Alt 0,01 s" disabled={!isMark(end)} onClick={(e) => changeEnd(end - endStep(e))} />
                                <IconBtn small name="plus" title="+0,1 s · Shift 1 s · Alt 0,01 s" disabled={!isMark(end)} onClick={(e) => changeEnd(end + endStep(e))} />
                            </span>
                        </div>
                    </div>
                    <span className="kx-meta sync-endnote">Cada toque move 0,1 s (Shift 1 s, Alt 0,01 s). As bandeiras da linha do tempo também arrastam, e as setas ← → movem a bandeira em foco.</span>
                </CfgDisc>
            </div>
        </>
    ) : null;
    // The strip right under the play controls (owner 2026-12-25: gold in the
    // empty stage only, then grey inside the Letra group, he lost it): always
    // on screen while there are slides to mark — with the edição hidden, Lado
    // a lado or the group folded —, Buscar marcas gold while nothing is marked.
    const total = byLine ? counted.length : n;
    const markedNow = byLine ? slidesMarked : marked;
    const markStrip = n > 0 && !mediaOnly && (
        <div className="sync-strip">
            <Btn small kind={markedNow || rec !== null ? "outline" : "brand"} onClick={openFindMenu} aria-haspopup="menu" title="Marcas prontas: da internet (LRCLIB) ou de outra gravação da Mídia">Buscar marcas ▾</Btn>
            {rec === null
                ? <Btn small kind="outline" onClick={startRecording} title={recFromHelp({ after: onAfter, live, again: goldFrom.again, step, repeats: countsAgain && timesOf(chosenK) > 1 && goldStops.length < 2 })}>{recFromWords(byLine ? chosenK : Math.min(sel, n - 1), { after: onAfter, ...goldFrom })}</Btn>
                : <Btn small kind="brand" onClick={stopRecording} title="Parar de gravar · Esc">{recWords(byLine ? goldRow : rec, { after: onAfter, again: repNow, count: timesOf(goldRow), row: rowNow, rows: draft[goldRow]?.lines.length })}</Btn>}
            {byLine && <Btn small kind="outline" disabled={Boolean(blankWhy)} onClick={blankHere} title={blankWhy || "A letra sai das telas aqui: fica só o fundo, e o som continua"}>{follow === "time" ? `Slide em branco depois do ${chosenK + 1}` : "Slide em branco aqui"}</Btn>}
            <span className="kx-meta sync-count" role="status" title={markedNow > 0 && markedNow < total && follow === "marks" ? "Os demais entram por estimativa" : undefined}>{markedWords(markedNow, total, lineCount)}</span>
        </div>
    );
    const lyricEl = <div className="sync-lyric">{lyric ? lyric.split("\n").map((l, k) => <span key={k}>{l}</span>) : slideNow >= 0 ? null : <span className="kx-meta">{marked ? "Antes do primeiro slide marcado" : "Toque e marque com Espaço"}</span>}</div>;
    // One band at a time (blankSlide.js bandOf).
    const cutsWait = cutsOffer && !aligned && rec === null;
    const band = bandOf({ crop: Boolean(cropping), sug: Boolean(sug), aligned: Boolean(aligned), run: align?.phase === "run", cutsNow: Boolean(vc.reading || vc.error), swap: align?.phase === "offer",
        oneSlide: longLines > 0, cuts: Boolean(vc.cuts) && cutsWait, endOff: !live && rec === null && endCuts({ at: afterAt, end, was: { at: wasAt, end: cameEnd } }), left: finished, moved: Boolean(done), split: split > 0 && !edited });
    return (
        <>
            <WinBar title={host.title} sub={`${host.sub || title}${dirtyAll || split ? " · não salvo" : ""}`}
                actions={<>
                    <Btn small data-hold="" onClick={() => setShowDetails((v) => !v)} aria-expanded={showDetails}>{showDetails ? "Ocultar edição" : "Mostrar edição"}</Btn>
                    <Btn small onClick={() => leave()}>Cancelar</Btn>
                    <Btn small kind="brand" data-hold="" disabled={!canApply} onClick={() => apply()} title={saveTip}>{applyWord}</Btn>
                </>} />
            {recovery.banner}
            <div className="win-body sync">
                <div className="col center">
                    <Panel className="is-head-wrap" title={sourceWord} actions={<>
                        {/* How fast the media plays: the media's (Rodada O, O7). */}
                        {!mediaOnly && host.chooseMedia && <span className="pl-popwrap" ref={pickAnchor}>
                            <Btn small className={picking ? "is-on" : ""} disabled={align?.phase === "run"} onClick={() => setPicking(!picking)} title={align?.phase === "run" ? "Espere o ajuste das marcas terminar, ou cancele" : "O vídeo ou o playback para marcar: da Mídia, ou do computador"} aria-haspopup="dialog" aria-expanded={picking}>{media ? "Trocar…" : "Vídeo ou playback…"}</Btn>
                        </span>}
                        {host?.canUnlink && media && <Btn small onClick={() => { leaveFile(""); clk.current = { base: 0, at: null }; setMedia(""); }}>Desvincular mídia</Btn>}
                        {picking && <PlaybackPicker anchorRef={pickAnchor} media={libMedia} current={media} onPick={chooseMedia} onClose={() => setPicking(false)} onComputer={() => { setPicking(false); fileRef.current?.click(); }} />}
                        <input ref={fileRef} type="file" accept="video/*,audio/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; fromComputer(f); }} />
                        {video && n > 0 && !mediaOnly && <CutsButton vc={vc} found={cutsHere?.length} />}
                        {video && n > 0 && !mediaOnly && <Seg small label="Visualização" value={sideBySide ? "lado" : "sobre"} onChange={(v) => { const next = v === "lado"; setSideBySide(next); try { localStorage.setItem("keryx.sync.sideBySide", next ? "1" : "0"); } catch { /* preference is optional */ } }} options={[["sobre", "Sobrepostos"], ["lado", "Lado a lado"]]} />}
                        <span data-listen="" style={{ display: "contents" }}><Seg small label="Velocidade" value={String(speed)} onChange={(v) => toSpeed(Number(v))} options={SPEEDS.map((v) => [String(v), `${String(v).replace(".", ",")}×`, { title: `Tocar a ${String(v).replace(".", ",")}× · [ e ]` }])} /></span>
                    </>} bodyStyle={{ display: "flex", flexDirection: "column", gap: "var(--space-2)", padding: "var(--space-2)" }}>
                        {["crop", "cutsNow", "cuts"].includes(band) && <CutsNotes vc={vc} found={cutsHere?.length} count={total} offer={cutsWait}
                            onUse={takeCuts} onDismiss={() => setCutsOffer(false)}
                            cropping={Boolean(cropping)} onCrop={() => { setCropping(vc.crop || CROP_START); pause(); }} onCropRead={readCrop} onCropCancel={() => setCropping(null)} />}
                        {band === "sug" && (
                            <div className="sync-note is-ask" role="status">
                                <span className="sync-step" aria-hidden="true">1</span>
                                <span className="sync-note-t">
                                    <b>{playing ? <>Aperte <kbd>Espaço</kbd> quando começar o slide {byLine ? slideAt(anchor) + 1 : anchor + 1}</> : <>Toque o playback e aperte <kbd>Espaço</kbd> quando começar o slide {byLine ? slideAt(anchor) + 1 : anchor + 1}</>}</b>
                                    <span>As {marked} marcas vieram de "{sug.from}". Marcando o {(byLine ? slideAt(anchor) : anchor) + 1}º, todas andam juntas para o seu playback.</span>
                                </span>
                                <Btn small onClick={openFind}>Trocar a gravação…</Btn>
                                <Btn small onClick={skipAnchor} title="Usa os tempos como vieram, sem deslocar">Pular</Btn>
                            </div>
                        )}
                        {band === "swap" && (() => {
                            const w = offerWords(marked, align.ref.name);
                            return (
                                <div className="sync-note is-ask" role="status">
                                    <span className="sync-note-t"><b>{w.title}</b><span>{w.text}</span></span>
                                    <Btn small kind="brand" onClick={adjust}>Ajustar ao novo arquivo</Btn>
                                    <Btn small onClick={() => setAlign(null)}>Manter como estão</Btn>
                                </div>
                            );
                        })()}
                        {band === "run" && (() => {
                            const w = runWords(align.progress, align.ref.name, align.play, align.door);
                            return (
                                <div className="sync-note">
                                    <span className="sync-note-t">
                                        <b><span role="status">{w.title}</span> {w.pct}%</b><span>{w.text}</span>
                                        <span className="sync-bar" role="progressbar" aria-label="Ajuste das marcas" aria-valuemin={0} aria-valuemax={100} aria-valuenow={w.pct}><i style={{ width: `${w.pct}%` }} /></span>
                                    </span>
                                    <Btn small onClick={cancelAlign} title="Para o cálculo: as marcas ficam como estavam · Esc">Cancelar</Btn>
                                </div>
                            );
                        })()}
                        {band === "aligned" && (() => {
                            const b = alignBand(aligned, { play: fileName(media, libMedia) });
                            return b.tone === "warn" ? (
                                <div className="sync-note is-warn" role="alert">
                                    <Icon name="warn" className="sync-warn" />
                                    <span className="sync-note-t"><b>{b.title}</b><span>{b.text}</span></span>
                                    <Btn small kind="warn" onClick={undoAligned} title="Volta às marcas de antes · Ctrl+Z">Desfazer</Btn>
                                    <Btn small onClick={useAligned} title="As marcas viram marcas comuns, para você acertar uma a uma">Usar mesmo assim</Btn>
                                </div>
                            ) : (
                                <div className="sync-note is-ask" role="status">
                                    <span className="sync-note-t"><b>{b.title}</b><span>{b.text}</span></span>
                                    {(aligned.low.length > 0 || aligned.repsLow?.length > 0) && <Btn small onClick={checkNext} title="Toca a partir de 3 s antes da próxima marca laranja">Conferir a próxima</Btn>}
                                    <Btn small kind="brand" onClick={useAligned} title="As tracejadas viram marcas comuns e o Salvar liga">Usar as marcas</Btn>
                                    <Btn small onClick={undoAligned} title="Volta às marcas de antes do ajuste · Ctrl+Z">Desfazer</Btn>
                                </div>
                            );
                        })()}
                        {band === "oneSlide" && (
                            <div className="sync-note is-ask" role="status">
                                <span className="sync-note-t">
                                    <b>A letra é um slide só ({longLines} linhas)</b>
                                    <span>Divida antes de marcar: aí o Espaço marca o começo de cada slide. A divisão vai junto no {applyWord}.</span>
                                </span>
                                <Btn small onClick={() => splitBy(2)}>2 linhas</Btn>
                                <Btn small onClick={() => splitBy(4)}>4 linhas</Btn>
                            </div>
                        )}
                        {band === "split" && (
                            <div className="sync-note" role="status">
                                <Icon name="check" className="sync-ok" />
                                <span className="sync-note-t"><b>Dividida em {split} linhas por slide</b><span>No {applyWord}, a letra também se divide assim.</span></span>
                                <Btn small onClick={() => splitBy(0)}>Desfazer</Btn>
                            </div>
                        )}
                        {(band === "left" || band === "endOff") && (() => {
                            const b = leftBand({ at: afterAt, end, live, all: markedNow === total, cuts: band === "endOff" });
                            return (
                                <div className="sync-note is-ask" role="status">
                                    <span className="sync-note-t"><b>{b.title}</b><span>{b.text}</span></span>
                                    {b.endOff && <Btn small kind="outline" onClick={() => { changeEnd(null); setFinished(true); }} title="O som vai até o fim do arquivo">Tirar o Fim</Btn>}
                                    {band === "endOff" && <Btn small onClick={() => { setCameEnd(null); setFinished(false); }} title="O som sai no Fim, como está">Manter o Fim</Btn>}
                                    <Btn small kind="brand" disabled={!canApply} title={saveTip} onClick={() => apply()}>{applyWord}</Btn>
                                </div>
                            );
                        })()}
                        {band === "moved" && (
                            <div className="sync-note" role="status">
                                <Icon name="check" className="sync-ok" />
                                <span className="sync-note-t">
                                    <b>As {marked} marcas andaram {fmtDelta(done.delta)} para o seu playback</b>
                                    <span>Toque e confira. Um slide fora do lugar: − / +, Aqui ou arraste a marca; só ele muda.</span>
                                </span>
                                <Btn small onClick={undoAnchor}>Desfazer</Btn>
                            </div>
                        )}
                        {media && failedUrl === media && <span className="kx-warn" role="alert">Não foi possível reproduzir o arquivo. Confira a Mídia ou escolha outro arquivo.</span>}
                        <div className={`sync-stage ${video ? "is-video" : ""} ${video && n > 0 && !mediaOnly && sideBySide ? "is-side-by-side" : ""} ${cropping ? "is-cropping" : ""} ${rec !== null ? "is-rec" : ""}`}>
                            {video && <video ref={mediaRef} src={media} preload="auto" onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onLoadedMetadata={onMeta} onError={() => setFailedUrl(media)} />}
                            {!video && !live && <audio ref={mediaRef} src={media} preload="auto" onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onLoadedMetadata={onMeta} onError={() => setFailedUrl(media)} />}
                            {!video && <span className="sync-src"><Icon name={live ? "clock" : mediaOnly ? "volume" : "music"} />{live ? "Relógio ao vivo" : mediaOnly ? "Áudio" : "Playback"}</span>}
                            {mediaOnly
                                ? (!video && <div className="sync-lyric"><span>{title}</span></div>)
                                : sug
                                ? <div className="sync-lyric"><span className="kx-meta">Espere o canto começar com</span>{String(slides[anchor]?.text || "").split("\n").map((l, k) => <span key={k}>{l}</span>)}</div>
                                : video && sideBySide && !marked && n > 0 && !leads
                                    ? <div className="sync-lyric">
                                        <span className="kx-meta">{rec === null ? "Slide selecionado" : "Próximo slide · Espaço para marcar"}</span>
                                        {(rowText(byLine ? goldRow : rec ?? sel) || blankWords(live)).split("\n").map((line, i) => <span key={i}>{line}</span>)}
                                    </div>
                                : !marked && rec === null && !leads
                                    ? (
                                        <div className="sync-empty">
                                            <span className="kx-meta">Nenhum slide marcado ainda</span>
                                            <span>{byLine ? `Toque e aperte Espaço quando ${step ? `${step === 1 ? "cada linha" : "cada par de linhas"} começar` : "cada slide começar"}: o dourado pula sozinho para ${step === 1 ? "a próxima" : "o próximo"}. Ou busque as marcas da gravação original na internet.` : "Busque as marcas da gravação original na internet e acerte só o 1º slide, ou grave tocando e apertando Espaço."}</span>
                                        </div>
                                    )
                                    : lit && slideNow >= 0
                                        ? <KaraokePreview content={content} index={slideNow} t={shownT} goes={playing && leads} rate={speed} lit={lit.key} fallback={lyricEl} />
                                        : lyricEl}
                            {byLine
                                ? slideNow >= 0 && !sug && <span className="sync-now">{isBlank(draft[slideNow]) ? blankWords(live) : `Slide ${slideNow + 1}${slideOf[slideNow].label ? ` · ${slideOf[slideNow].label}` : ""}`}{slideRange(slideOf[slideNow]).some((x) => lowSet.has(x)) && <b className="sync-now-check"> · confira</b>}</span>
                                : playingIdx >= 0 && !sug && <span className="sync-now">Slide {playingIdx + 1}{slides[playingIdx]?.label ? ` · ${slides[playingIdx].label}` : ""}</span>}
                            {video && cropping && <CropBox videoRef={mediaRef} value={cropping} onChange={setCropping} />}
                        </div>
                        <div ref={ctlRef} className="sync-ctl" data-listen="">
                            <IconBtn name="skip-back" title={inicio ? "Voltar ao Início marcado" : "Voltar ao início"} onClick={() => seek(zero)} />
                            <button type="button" className="kx-btn kx-t sync-skip" onClick={() => seek(now() - SEEK_SECONDS)} title="Voltar 2 segundos · ←">−2</button>
                            <IconBtn name={playing ? "pause" : "play"} className="sync-play" title={playing ? "Pausar · Espaço" : "Tocar · Espaço"} onClick={() => (playing ? pause() : play())} />
                            <button type="button" className="kx-btn kx-t sync-skip" onClick={() => seek(now() + SEEK_SECONDS)} title="Avançar 2 segundos · →">+2</button>
                            <span className="kx-time sync-clock">{fmtTime(t)}<small> / {duration ? fmtTime(duration).slice(0, -3) : "--:--"}</small></span>
                            <span className="kx-spacer" />
                            {duration > 0 && <>
                                <IconBtn name="minus" title="Aproximar: menos segundos na tela · Ctrl + roda do mouse" disabled={span <= SPANS[0]} onClick={() => zoom(-1)} />
                                <span className="sync-span" title="Quanto da música está na tela">{spanWord(spanStep, duration)}</span>
                                <IconBtn name="plus" title="Afastar: mais segundos na tela · Ctrl + roda do mouse" disabled={span >= duration} onClick={() => zoom(1)} />
                                {span < duration && <Btn small onClick={() => { setSpanStep(Infinity); setFrom(0); }} title="Ver a música inteira na linha do tempo">Música inteira</Btn>}
                            </>}
                            <IconBtn name="help" title={mediaOnly
                                ? "Como usar: a régua de cima leva o tempo (clique ou arraste) · arraste a bandeira branca (Início) ou a vermelha (Fim) · Ctrl + roda aproxima · arraste a faixa de cima para ver outro trecho · Espaço toca · ← → andam 2 s"
                                : `Verde indica o slide que toca agora e dourado o escolhido: é ele que a barra da lista muda e, gravando, o próximo a marcar. Use a régua para navegar · arraste uma marca para ajustar (encaixa em ${String(STEP).replace(".", ",")} s), um clique nela vai ao tempo dela · Ctrl + roda aproxima · arraste a faixa de cima para ver outro trecho · Espaço marca (gravando) ou toca · depois do último slide, o Espaço tira a letra e o som continua · num slide que repete, o Espaço marca cada vez, a bolinha embaixo da marca${step ? ` · em Karaokê, o Espaço marca ${step === 1 ? "cada linha" : "cada par de linhas"}, o traço fino` : ""} · Backspace ou Ctrl+Z desfaz · ← → andam 2 s · ↑ ↓ escolhem o slide · [ ] mudam a velocidade. Com o playback tocando, a seta leva a música junto. No ar, para a letra voltar sem mexer no som: pause a letra automática no player e clique no último slide com letra`} />
                            <IconBtn name="undo" data-hold="" title="Desfazer a última mudança · Backspace ou Ctrl+Z" disabled={!undo.length} onClick={undoLast} />
                        </div>
                        {markStrip}
                        <SyncTimeline duration={duration} t={t} from={from} span={span} laneRef={laneRef} media={live ? "" : media} tip={dragTip}
                            blanks={blankSpans(draft, duration)} rings={rings}
                            markers={starts.flatMap((v, i) => (isMark(v) ? [{
                                key: i, v,
                                cls: `${byLine && !slideStartLines.has(i) ? "is-line" : ""} ${i === playingIdx && !sug ? "is-air" : ""} ${i === sel ? "is-sel" : ""} ${picked.has(rowOfLine(i)) ? "is-marked" : ""} ${sug || dashedSet.has(i) ? "is-sug" : ""} ${lowSet.has(i) ? "is-low" : ""} ${byLine && isBlank(draft[slideAt(i)]) ? "is-blank" : ""}`,
                                title: hasAfter && i === afterLine ? `Depois da letra · a letra sai em ${fmtTime(v)} · arraste para ajustar` : `Slide ${byLine ? slideAt(i) + 1 : i + 1} · ${fmtTime(v)}${lowSet.has(i) ? " · confira" : ""} · arraste para ajustar · Ctrl ou Shift seleciona vários`,
                                label: hasAfter && i === afterLine ? " " : byLine ? (slideStartLines.has(i) ? slideOf.findIndex((g) => i >= g.first && i < g.end) + 1 : "") : i + 1,
                                onPointerDown: dragMarker(i), onPointerMove: moveMarker, onPointerUp: dropMarker,
                            }] : [])).concat(step ? strokes : [])}
                            overviewMarks={starts.filter(isMark)} cuts={cutsHere || []}
                            end={live ? null : end} endFade={endFade} onEndDown={dragEnd} onEndMove={moveEnd} onEndUp={dropEnd} onEndKey={onEndKey}
                            start={inicio} onStartDown={dragStart} onStartMove={moveStart} onStartUp={dropStart} onStartKey={onStartKey}
                            onSeekStart={seekFromRuler} onSeekMove={seekFromRuler} onSeekEnd={() => {}}
                            onLaneClick={seekFromRuler} onCenter={(at) => { viewFollows.current = false; setFrom(clampFrom(at - span / 2, span, duration)); }} onWheel={onWheel} />
                        {rec !== null && <span className="kx-meta">{recHelp({ after: onAfter, live, again: repNow, row: rowNow })}</span>}
                        {sug && <span className="kx-meta">Tracejadas: as marcas da internet, ainda nos tempos da gravação original.</span>}
                        {aligned && <span className="kx-meta">{alignLine(aligned)}</span>}
                    </Panel>
                </div>
                {showDetails && col.split}
                <div className="col" style={showDetails ? col.style : { display: "none" }}>
                        <Panel noHead bodyStyle={{ display: "flex", flexDirection: "column", minHeight: 0 }}>
                            <div className="nv-scroll sync-host">
                                {host.info}
                                {!live && (
                                    <CfgGroup id="mediaedit.corte" defaultOpen={false} title={<><Icon name="scissors" size={12} />Corte</>} summary={cutSummary({ start: inicio, end, endFade }, (v) => fmtTime(v).slice(0, -3))}>
                                        {hostCut}
                                    </CfgGroup>
                                )}
                                {host.versions}
                                <CfgGroup id="mediaedit.letra" title="Letra" summary={mediaOnly ? "sem letra" : title} actions={host.letraHead}>
                                    {mediaOnly ? host.letraEmpty : <>
                                        {host.song && <div className="ed-syncstat">
                                            {soundModeFor(media) === "switch" && <div className="ed-adv">
                                                <span>No ar</span><Seg small label="Reprodução do vídeo" value={songSoundWhy(songOptions, markedSlides) ? "sound" : "video"} options={[["sound", "Só o som"], ["video", "Vídeo e letra"]]} onChange={(v) => setOptions((prev) => ({ ...prev, playback_mode: v }))} />
                                            </div>}
                                            <div className="ed-adv"><span>{FOLLOW_LABEL}</span><Seg small label="Avanço da letra" value={follow} options={FOLLOW_MODES} onChange={(v) => setOptions((prev) => ({ ...prev, follow_mode: v }))} /></div>
                                            {follow === "time" && <>
                                                <div className="ed-adv"><span>Cada slide</span><NumBox label="Segundos por slide" min={SLIDE_SECONDS_RANGE[0]} max={SLIDE_SECONDS_RANGE[1]} unit="s" value={each} onChange={(v) => setOptions((prev) => ({ ...prev, slide_seconds: v }))} /></div>
                                                {slideOf.length > 0 && <div className="ed-adv">
                                                    <select className="cfg-select" aria-label="Slide com duração própria" value={Math.min(durationIndex, slideOf.length - 1)} onChange={(e) => setDurationIndex(Number(e.target.value))}>{slideOf.map((g, i) => <option key={i} value={i}>Slide {i + 1}</option>)}</select>
                                                    <NumBox label="Duração deste slide" min={SLIDE_SECONDS_RANGE[0]} max={SLIDE_SECONDS_RANGE[1]} unit="s" value={slideDurations[durationIndex] || each} onChange={(v) => setDraft((d) => d.map((x, i) => (i === durationIndex ? { ...x, seconds: v === each ? null : v } : x)))} />
                                                </div>}
                                            </>}
                                            {byLine && n > 0 && <>
                                                <div className="ed-adv"><span>Estilo</span><Seg small label="Estilo da letra na tela" value={karaoke ? "karaoke" : "slides"} options={STYLES} onChange={(v) => changeStyle(v === "slides" ? "" : karaoke || lastStyle.current)} /></div>
                                                {karaoke && <div className="ed-adv"><span>Por vez</span><Seg small label="Linhas acesas por vez" value={karaoke} options={AT_A_TIME} onChange={changeStyle} /></div>}
                                                {styleSays && <span className="kx-meta sync-says">{styleSays}</span>}
                                            </>}
                                        </div>}
                        {!n && !mediaOnly && <Empty icon="list" title="Nenhum slide">{live ? "Escreva a letra no editor primeiro." : "Escreva a letra no editor para marcar os slides. O início e o fim já dá para marcar."}</Empty>}
                                        {slideBar}
                                        <div className="sync-list" ref={listRef} role="list" aria-label="Slides">
                                            {introRow}
                                            {rowsEl}
                                        </div>
                                        {listNotes}
                                    </>}
                                </CfgGroup>
                            </div>
                        </Panel>
                </div>
            </div>
            {alignDlg && <AlignDialog media={libMedia} current={media} was={marksOwner(owner, { media, starts })} playName={fileName(media, libMedia)} title={title} artist={artist} slides={slides} firsts={byLine ? firsts : null} repeats={byLine ? draft.map((s) => s.again.length) : null} total={total} marked={markedNow} onRun={runOther} onClose={() => setAlignDlg(false)} />}
            {counting !== null && <RepeatDialog value={timesOf(counting)} onUse={(v) => repeatAt(counting, v)} onClose={() => setCounting(null)} />}
            {find && <SyncMarks title={title} artist={artist} duration={mediaDur || songDuration || null} slides={slides} firsts={byLine ? firsts : null} repeats={byLine ? draft.map((s) => s.again.length) : null} marked={markedNow} inner={innerNames(draft, step)} onUse={takeRecording} onClose={() => setFind(false)} />}
        </>
    );
}
