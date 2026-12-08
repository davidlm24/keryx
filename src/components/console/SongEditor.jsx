import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { unsavedQuestion } from "@/lib/console/confirm";
import { keryx } from "@/api/keryxClient";
import { useLibrary } from "./useConsoleData";
import PlaybackPicker, { useMediaFromComputer } from "./PlaybackPicker";
import { useExportVideo } from "./ExportVideoDialog";
import Icon from "./Icon";
import { Panel, Btn, IconBtn, Field, Seg, NumBox, Empty, WinBar, useUnloadGuard } from "./kx";
import ScreenRenderer from "@/components/screen/ScreenRenderer";
import { frameState } from "@/lib/console/lyricVideo";
import { emptyState } from "@shared/live-state.mjs";
import { songContent, songStart, isVideoUrl } from "@/lib/console/content";
import { soundModeFor, songSoundWhy, soundModeValue } from "@/lib/console/videoSound";
import { applyWithFundo } from "@/lib/console/backgroundSpec";
import { parseChords, slidesFromLyrics, reflowLyrics, linesLimit, parseDuration, formatDuration, insertParts } from "@/lib/songImport";
import { fitMarks, startsFromLines, linesFromStarts, lineCount, FOLLOW_MODES, SLIDE_SECONDS_RANGE, followModeOf, slideSeconds, timedLength, remapMarks } from "@/lib/console/lyricSync";
import { chordLinesToInline, hasInlineChords, isChordLine, keyChords, transposeInline, transposeChords, transposeChord } from "@/lib/chords";
import { printSong } from "@/lib/printSong";
import { useConfirm } from "./ConfirmDialog";
import { deleteSeveral } from "./bulkActions";
import { slideFit, stanzaAt, slideSpan } from "@/lib/console/lyricFit";
import { timedSlides, slidesToSave } from "@/lib/console/slideEdit";
import { syncProps, linesMarkedOf } from "@/lib/console/songMarks";
import { styleMetrics } from "@/lib/console/fontMetrics";
import { sizeCqw } from "@/lib/textSize";
import { STEP_OPTIONS, songStep, stepValue } from "@/lib/console/songSize";
import { useContextMenu } from "./ContextMenu";
import LinesPicker from "./LinesPicker";
import { useWinCol } from "./winLayout";
import { CfgGroup } from "./settings/parts";

// How the lyrics are written: the tooltip of the "?" beside the chords (it was
// a fixed paragraph over the lyrics; owner 2026-12-08, I3 = A).
const LYRICS_HELP = "Como escrever: [G] dentro da linha é acorde · [Refrão] sozinho na linha é o nome da parte · // suave é uma anotação para os músicos (em itálico, nunca na projeção) · uma linha vazia separa estrofes. Cada tela mostra a cifra, o nome da parte e as anotações se estiverem ligados nela (Configurações › Telas e saídas); o Palco já vem com os três.";
import { songInfoSummary } from "@/lib/console/pageGroups";

const CATEGORIES = [["worship", "Adoração"], ["praise", "Louvor"], ["hymn", "Hino"], ["contemporary", "Contemporâneo"], ["other", "Outro"]];
// The slide previews' size, remembered on this computer.
const THUMBS = [["s", "P", { title: "Prévias pequenas" }], ["m", "M", { title: "Prévias médias" }], ["l", "G", { title: "Prévias grandes" }]];
const THUMBS_KEY = "keryx.console.editor.thumbs";
const readThumbs = () => { try { const v = localStorage.getItem(THUMBS_KEY); return ["s", "m", "l"].includes(v) ? v : "m"; } catch { return "m"; } };


const NEW_SONG = { title: "", artist: "", lyrics: "", duration: null, category: "worship", audio_url: "", playback_mode: "", background_image: "", theme_id: "", part_themes: {}, slides: [], font_size: "", font_family: "sans", text_effect: "shadow", text_color: "#ffffff", bpm: null, song_key: "", chords: "", musician_notes: "", ccli_number: "", is_favorite: false, follow_mode: "", slide_seconds: null, start_at: null, end_at: null, end_fade: null, intro_mode: "" };
const unCR = (t) => String(t ?? "").replace(/\r\n?/g, "\n");
const mmss = (s) => { s = Math.max(0, Math.floor(s || 0)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };

// The song editor (canvas artboard 16), inside the console: song data and
// style on the left, the lyrics in the middle, the live slide split and the
// song's video or playback with lyric timing on the right. Nothing here
// changes what is on air. Opening a song keeps its saved slides; editing the
// lyrics (or the split) redoes them, keeping timings by position.
export default function SongEditor({ c, songId, draft = null, themes = [], onClose, onSaved, escRef, active = true, onSync = null, autoSync = false }) {
    // The columns a splitter resizes, kept per page on this computer (Rodada D3).
    const colLetra = useWinCol("song.letra", { name: "Letra", def: 560, min: 340, max: 900 });
    const [song, setSong] = useState(null);
    const [error, setError] = useState("");
    const [split, setSplit] = useState(0); // lines per slide, 0 = Estrofe
    const [showChords, setShowChords] = useState(false); // the thumbs as the Palco reads them
    const [thumbs, setThumbsState] = useState(readThumbs);
    const setThumbs = (v) => { setThumbsState(v); try { localStorage.setItem(THUMBS_KEY, v); } catch { /* not remembered */ } };
    const [resplit, setResplit] = useState(false);
    const [durationText, setDurationText] = useState("");
    const [sel, setSel] = useState(0);
    const [cifraOpen, setCifraOpen] = useState(false);
    const [cifraText, setCifraText] = useState("");
    // The old separate Cifra block (C-19): shown only while the song has text
    // there, and kept on screen while it is being edited (emptied included).
    const [cifraKept, setCifraKept] = useState(false);
    // The marks are the sung LINES' times (Song.line_starts, owner
    // 2026-11-10): the slides take their first marked line (startsFromLines),
    // so changing the split never loses them.
    const [lineStarts, setLineStarts] = useState([]);
    // Por tempo (Rodada P7): each slide's own time, its exception (null:
    // the song's). Read from a song saved Por tempo only — another mode's
    // durations are the gaps between its marks, not exceptions.
    const [secs, setSecs] = useState([]);
    const [busy, setBusy] = useState("");
    // One save at a time: a held Ctrl+S or a double click created a new
    // song twice before the page swapped "new" for its id.
    const saving = useRef(false);
    const [dirty, setDirty] = useState(false);
    // Detached (/Janela), unsaved changes hold the window: closing it asks.
    useUnloadGuard(dirty);
    const ask = useConfirm();
    // Two tabs in the bar (owner 2026-11-30, the audit's editor card =
    // Trazer; it had 47 controls on one screen and a third column that did not
    // fit 1366): Letra (the song's data folded over the lyrics, beside the
    // slides) and Som e tempos (the media, Avançar sozinha, the marks). One
    // draft: both stay mounted, so the media keeps telling its length.
    const bodyRef = useRef(null);
    const [narrow, setNarrow] = useState(false);
    const [tab, setTab] = useState("letra");
    useEffect(() => {
        const el = bodyRef.current;
        if (!el || typeof ResizeObserver === "undefined") return undefined;
        const ro = new ResizeObserver(([entry]) => setNarrow(entry.contentRect.width < 900));
        ro.observe(el);
        return () => ro.disconnect();
    }, [Boolean(song)]); // the body only exists once the song loaded
    const mediaRef = useRef(null);
    const fileRef = useRef(null);
    // Vídeo ou playback… (owner 2026-11-10): the Mídia's videos and audios
    // first (PlaybackPicker), the computer last.
    const { media: libMedia } = useLibrary();
    // Exportar vídeo com a letra (owner 2026-11-11): the draft as it is now.
    const exportVideo = useExportVideo({ themeInUse: c.themeId, say: c.say });
    const [picking, setPicking] = useState(false);
    const pickAnchor = useRef(null);
    const lyricsRef = useRef(null);
    // The latest openSync, for a toast made before the media changed.
    const openSyncRef = useRef(null);

    useEffect(() => {
        let alive = true;
        setCifraKept(false);
        if (songId === "new") {
            // A lyric pasted in Planejar o culto's quick add comes in as the draft.
            setSong({ ...NEW_SONG, ...(draft ? { title: String(draft.title || ""), lyrics: unCR(draft.lyrics || "") } : {}) });
            if (draft?.lyrics) setDirty(true);
            setResplit(true);
            setDurationText("");
            return undefined;
        }
        keryx.entities.Song.get(songId).then((row) => {
            if (!alive) return;
            setSong({ ...NEW_SONG, ...row, lyrics: unCR(row.lyrics) });
            setSplit(linesLimit(row.lines_per_slide));
            setDurationText(formatDuration(row.duration));
            setLineStarts(Array.isArray(row.line_starts) && row.line_starts.length ? row.line_starts.map((v) => (Number.isFinite(v) ? v : null)) : linesFromStarts(row.slides || [], (row.slides || []).map((x) => (Number.isFinite(x.start) ? x.start : null))));
            setSecs(row.follow_mode === "time" ? (row.slides || []).map((s) => (s.duration > 0 ? s.duration : null)) : []);
            setResplit(!(row.slides || []).length);
        }).catch((err) => { if (alive) setError(err?.message || "Música não encontrada."); });
        return () => { alive = false; };
    }, [songId]); // eslint-disable-line react-hooks/exhaustive-deps -- the draft is read once, when the new song opens

    // The lyrics as they are now (a Desfazer made renders ago reads them here).
    const lyricsNow = useRef("");
    lyricsNow.current = song?.lyrics || "";
    // Every change of the lyrics carries the marks with their lines (owner
    // 2026-11-14: typing, the chips, Duplicar estrofe, 2/4 linhas, Desfazer;
    // remapMarks in lyricSync.js), so no other slide's time moves.
    const set = (patch) => {
        if (patch && "lyrics" in patch) {
            const before = lyricsNow.current;
            const after = patch.lyrics || "";
            if (after !== before) setLineStarts((ls) => remapMarks(before, after, ls));
            lyricsNow.current = after;
        }
        setSong((s) => ({ ...s, ...patch }));
        setDirty(true);
    };
    // One kind of line break, so every offset (the cursor, slideSpan) means
    // the same place in the text.
    const setLyrics = (lyrics) => { set({ lyrics: unCR(lyrics) }); setResplit(true); };

    // The slides the song will have: its saved ones until the lyrics or the
    // split change, then the live split of the lyrics (each with its chorded
    // twin, saved for the screens that show chords).
    // Por tempo, the marks stay (Pelas marcas again finds them) and the
    // durations are the exceptions alone.
    const baseSlides = useMemo(() => (!song ? [] : resplit ? slidesFromLyrics(song.lyrics, { lines: split, chorded: true }) : (song.slides || [])), [song, resplit, split]);
    const starts = useMemo(() => startsFromLines(baseSlides, lineStarts), [baseSlides, lineStarts]);
    const slides = useMemo(() => {
        if (!song) return [];
        // The same as "Editar este slide…" in the console (slideEdit.js).
        return timedSlides(baseSlides, starts, { followMode: song.follow_mode, secs, total: mediaRef.current?.duration || song.duration || null });
    }, [song, baseSlides, starts, secs]);

    // 2/4 linhas / Outro rewrite the lyrics as the slides read (owner
    // 2026-11-10, reversing the "never a rewrite" of 2026-10-14): the text
    // gets a blank line every N sung lines (reflowLyrics). While the text is
    // still what the last pick wrote, another pick starts from the text
    // before it (so typing 1 then 12 in Outro, or 2 then 4, never stacks)
    // and Estrofe gives it back; once edited by hand, the text is the new
    // start. The toast has Desfazer. The marks stay on their lines (set →
    // remapMarks); Por tempo's per-slide exceptions are by slide index, so
    // when the count changes they are cleared.
    const reflowBase = useRef(null);
    const pickSplit = (n) => {
        const lines = linesLimit(n);
        if (lines === split && resplit) return;
        const now = song.lyrics || "";
        const base = reflowBase.current?.to === now ? reflowBase.current : null;
        const source = base ? base.from : now;
        const next = lines > 0 ? reflowLyrics(source, lines) : source;
        const count = slidesFromLyrics(next, { lines }).length;
        const was = split;
        setSplit(lines); setResplit(true); setDirty(true);
        if (next !== now) {
            reflowBase.current = next === source ? null : { from: source, to: next };
            set({ lyrics: next });
        }
        // The marks belong to the lines (2026-11-10): a new split keeps them.
        if (count !== slides.length) setSecs([]);
        if (next !== now) {
            c.say(lines > 0 ? `Letra dividida em blocos de ${lines} ${lines === 1 ? "linha" : "linhas"}.` : "A letra voltou às estrofes de antes.", {
                label: "Desfazer", run: () => { set({ lyrics: now }); setSplit(was); reflowBase.current = base; },
            });
        }
    };
    // Chords at the cursor: "[]" with the caret inside, or one chord of the key.
    const insertChord = (chord = "") => {
        const el = lyricsRef.current;
        const text = song.lyrics || "";
        const a = el ? el.selectionStart : text.length;
        const b = el ? el.selectionEnd : a;
        const token = `[${chord}]`;
        setLyrics(text.slice(0, a) + token + text.slice(b));
        const p = a + (chord ? token.length : 1);
        setTimeout(() => { if (el) { el.focus(); el.setSelectionRange(p, p); } }, 0);
    };
    // Anotação (owner 2026-11-26): "// " on a row of its own above the
    // cursor's row (on an empty row, that row), the cursor after it — a note
    // for the musicians, only on the Palco.
    const insertNote = () => {
        const el = lyricsRef.current;
        const text = song.lyrics || "";
        const a = el ? el.selectionStart : text.length;
        const start = text.lastIndexOf("\n", a - 1) + 1;
        const endAt = text.indexOf("\n", start);
        const row = text.slice(start, endAt < 0 ? text.length : endAt);
        const empty = !row.trim();
        setLyrics(empty ? text.slice(0, start) + "// " + text.slice(start + row.length) : `${text.slice(0, start)}// \n${text.slice(start)}`);
        const p = start + 3;
        setTimeout(() => { if (el) { el.focus(); el.setSelectionRange(p, p); } }, 0);
    };
    // Tom − / +: the whole song a semitone down or up (the chords in the
    // lyrics, the old chords block and the key).
    const transpose = (steps) => {
        const lyrics = transposeInline(song.lyrics || "", steps);
        const chords = transposeChords(song.chords || "", steps);
        const key = song.song_key ? transposeChord(song.song_key.trim(), steps) : "";
        if (lyrics === (song.lyrics || "") && chords === (song.chords || "") && !key) { c.say("Sem acordes para transpor: escreva-os na letra, [G]Deus é fiel."); return; }
        set({ lyrics, chords, song_key: key });
        setResplit(true);
    };

    // One rendered state, every thumbnail points at its slide (frameState:
    // without the intro a song that follows its marks is sent with, which
    // drew the background alone on every thumbnail).
    const doc = useMemo(() => {
        if (!song || !slides.length) return null;
        // Stamped like a send: the default theme dresses it when it follows.
        const t = keryx.live.now();
        try { return applyWithFundo(emptyState(t), "content.show", c.stamp("content.show", { ...songContent({ ...song, slides }, {}, themes), kind: "lyrics" }), t); } catch { return null; }
    }, [song, slides, themes, c.stamp]); // eslint-disable-line react-hooks/exhaustive-deps

    // A part with no lyrics (Ministração) goes alone between blank lines:
    // it is a slide of its own (songImport.js isNoLyrics).
    const addMarker = (label, alone = false) => {
        const el = lyricsRef.current;
        const text = song.lyrics || "";
        const at = el ? el.selectionStart : text.length;
        const before = text.slice(0, at).replace(/\s*$/, "");
        const insert = `${before ? "\n\n" : ""}[${label}]\n${alone ? "\n" : ""}`;
        setLyrics(before + insert + text.slice(at).replace(/^\s*/, ""));
        setTimeout(() => { if (el) { const p = (before + insert).length; el.focus(); el.setSelectionRange(p, p); } }, 0);
    };
    // Dividir aqui: a blank line at the cursor, so the stanza becomes two slides.
    const splitHere = () => {
        const el = lyricsRef.current;
        const text = song.lyrics || "";
        const at = el ? el.selectionStart : text.length;
        const before = text.slice(0, at).replace(/\s*$/, "");
        const after = text.slice(at).replace(/^\s*/, "");
        if (!before || !after) { c.say("Ponha o cursor no meio de uma estrofe para dividir."); return; }
        setLyrics(before + "\n\n" + after);
        setTimeout(() => { if (el) { const p = before.length + 2; el.focus(); el.setSelectionRange(p, p); } }, 0);
    };
    // Duplicar estrofe: the stanza under the cursor (or at `at`, a slide's
    // place in the lyrics), again right after it.
    const duplicateStanza = (at) => {
        const el = lyricsRef.current;
        const text = song.lyrics || "";
        const [a, b] = stanzaAt(text, at ?? (el ? el.selectionStart : text.length));
        const stanza = text.slice(a, b);
        if (!stanza.trim()) { c.say("Ponha o cursor numa estrofe para duplicar."); return; }
        setLyrics(text.slice(0, b) + "\n\n" + stanza + text.slice(b));
        setTimeout(() => { if (el) { const p = b + 2; el.focus(); el.setSelectionRange(p, p + stanza.length); } }, 0);
        c.say("Estrofe duplicada logo abaixo.");
    };
    // A slide's right-click menu: it acts on the slide's own lines in the
    // lyrics (slideSpan). Editing only: nothing here touches the screens.
    const menu = useContextMenu();
    const slideMenu = (e, i) => {
        const text = song.lyrics || "";
        const span = slideSpan(text, slides, i);
        const rows = span ? text.slice(span[0], span[1]).split("\n") : [];
        const showInLyrics = () => {
            const el = lyricsRef.current;
            if (!el || !span) return;
            setTimeout(() => { el.focus(); el.setSelectionRange(span[0], span[1]); }, 0);
        };
        // Cut at the line break after the first half: the blank line goes
        // there, never in the middle of a line.
        const splitInTwo = () => {
            const at = span[0] + rows.slice(0, Math.ceil(rows.length / 2)).join("\n").length;
            if (text[at] !== "\n") return;
            setLyrics(text.slice(0, at) + "\n\n" + text.slice(at + 1));
            c.say("Slide dividido em dois.");
        };
        menu(e, { title: slides[i]?.label || `Slide ${i + 1}`, items: [
            { label: "Mostrar na letra", icon: "text", disabled: !span, onSelect: showInLyrics },
            { label: "Duplicar estrofe", icon: "plus", disabled: !span, onSelect: () => duplicateStanza(span[0]) },
            { label: "Dividir em dois", icon: "minus", disabled: !span || rows.length < 2, onSelect: splitInTwo },
        ] });
    };
    // Importing a cifra replaces the lyrics: with lyrics already there, ask.
    const confirmCifraReplace = async () => {
        if (!String(song?.lyrics || "").trim()) return true;
        return ask({ title: "Trocar a letra pela cifra?", text: "A letra que está no editor será substituída pelo texto importado. Os outros dados da música ficam como estão.", ok: "Trocar a letra", danger: true });
    };
    const importCifra = async () => {
        const raw = cifraText.trim();
        if (!raw) return;
        if (!(await confirmCifraReplace())) return;
        const sections = parseChords(raw);
        const lyrics = sections.map((s) => (s.section && !/^Parte \d+$/.test(s.section) ? `[${s.section}]\n${s.text}` : s.text)).join("\n\n");
        set({ chords: raw, lyrics });
        setResplit(true);
        setCifraOpen(false);
        setCifraText("");
        c.say(`${sections.length} ${sections.length === 1 ? "estrofe importada" : "estrofes importadas"} da cifra.`);
    };
    // Cifra-over-letra -> inline [G]Deus é [D]fiel: the chords land in the
    // lyrics (the screens with Cifra on show them); the legacy chords block empties.
    const importCifraInline = async () => {
        const raw = cifraText.trim();
        if (!raw) return;
        const inline = chordLinesToInline(raw);
        if (!hasInlineChords(inline)) { c.say("Nenhum acorde sobre a letra encontrado; use Só a letra."); return; }
        if (!(await confirmCifraReplace())) return;
        set({ lyrics: inline, chords: "" });
        setResplit(true);
        setCifraOpen(false);
        setCifraText("");
        c.say("Letra montada com a cifra nas linhas · os acordes aparecem nas telas com cifra ligada.");
    };
    // The legacy chords block merged into the lyrics as inline chords; the
    // block empties and goes, so the chords live in one place (C-19).
    const chordsToInline = () => {
        const raw = (song.chords || "").trim();
        if (!raw) return;
        if (hasInlineChords(song.lyrics || "")) { c.say("A letra já tem acordes ([G]) · apague a cifra separada se ela sobrou."); return; }
        const hasLyricLines = raw.split("\n").some((l) => l.trim() && !isChordLine(l));
        if (!hasLyricLines) { c.say("Essa cifra só tem acordes; escreva a letra e use colchetes: [G]Deus é fiel."); return; }
        set({ lyrics: unCR(chordLinesToInline(raw)), chords: "" });
        setResplit(true);
        setCifraKept(false);
        c.say("Letra refeita com os acordes nas linhas · confira e salve.");
    };
    const showCifra = cifraKept || Boolean((song?.chords || "").trim());
    // The song's video or playback is a Mídia row (owner 2026-11-10): one
    // chosen there, or a file from the computer that enters the Mídia first
    // (a repeat asks "Já está na Mídia"; Pular uses the one already there).
    // The marks stay (owner 2026-11-12: mark against the sung version, then
    // swap in the final playback); the toast leads to Marcar os tempos to
    // check them against the new file.
    const chooseMedia = (row) => {
        setPicking(false);
        if (!row?.file_url || row.file_url === song.audio_url) return;
        set({ audio_url: row.file_url });
        if (lineStarts.some((x) => Number.isFinite(x))) c.say("Trocado · as marcas ficam: confira com o novo arquivo", { label: "Marcar os tempos", run: () => openSyncRef.current?.() });
    };
    const mediaFromComputer = useMediaFromComputer(libMedia, ask, c.say);
    const fromComputer = async (file) => {
        if (!file) return;
        setBusy("audio_url");
        try { const row = await mediaFromComputer(file); if (row) chooseMedia(row); } catch (err) { c.say(err?.message || "Não foi possível enviar o arquivo."); } finally { setBusy(""); }
    };

    // Lyric timing (Rodada D4): the marks are made in Sincronizar, a page of
    // the window pushed from here ("← Editor de música"); Aplicar brings them
    // back to this draft, Salvar keeps them. The same marks follow the video,
    // the playback or — no media — the live clock on air (content.follow).
    // Música › Marcar os tempos da música (the menu bar): the editor opens
    // with Marcar os tempos on top of it, once the song is read.
    const didAutoSync = useRef(false);
    useEffect(() => {
        if (!autoSync || didAutoSync.current || !song || (!slides.length && !media)) return;
        didAutoSync.current = true;
        openSync();
    });
    // The page's props are songMarks.js's (one rule with Editar vídeo): every
    // sung line, the slides as groups of them, the Início, the Fim and the
    // introduction, edited there too.
    const openSync = () => onSync?.({
        ...syncProps({
            title: song.title, artist: song.artist, slides, lineStarts, lyrics: song.lyrics || "", media,
            duration: mediaRef.current?.duration || parseDuration(durationText) || song.duration || null,
            start: song.start_at ?? null, end: song.end_at ?? null, endFade: song.end_fade ?? null, introMode: song.intro_mode || "",
        }),
        // Aplicar brings the marks, and the video or playback chosen there.
        onApply: (next, extra) => {
            // Parts with no lyrics inserted there (owner 2026-11-14): into the
            // lyrics, the marks already one per line of the new text.
            if (extra?.parts?.length) {
                const lyrics = insertParts(lyricsNow.current, extra.parts);
                lyricsNow.current = lyrics;
                set({ lyrics });
                setResplit(true);
            }
            setLineStarts(next);
            if (extra?.audio_url !== undefined && extra.audio_url !== song.audio_url) set({ audio_url: extra.audio_url });
            // The page split one-slide lyrics before marking (option 1): the
            // editor takes the same split (2/4 linhas rewrite the text).
            if (extra?.split > 0) pickSplit(extra.split);
            if (extra && "end_at" in extra) set({ end_at: extra.end_at, end_fade: extra.end_fade });
            if (extra && "start_at" in extra) set({ start_at: extra.start_at });
            if (extra && "intro_mode" in extra) set({ intro_mode: extra.intro_mode });
            setDirty(true);
        },
    });
    openSyncRef.current = openSync;

    const save = useCallback(async () => {
        if (!song.title.trim()) { c.say("Dê um título à música."); return false; }
        if (!song.lyrics.trim()) { c.say("A letra está vazia."); return false; }
        if (saving.current) return false;
        saving.current = true;
        setBusy("save");
        const data = {
            ...song,
            title: song.title.trim(),
            duration: parseDuration(durationText) ?? song.duration ?? null,
            bpm: song.bpm ? Number(song.bpm) || null : null,
            lines_per_slide: Number(split),
            // Each slide keeps its chorded twin (the lyrics' [G] chords) for
            // the screens that show chords; before, saving lost them.
            line_starts: linesMarkedOf(lineStarts, slides),
            slides: slidesToSave(slides),
        };
        for (const k of ["id", "created_date", "updated_date", "created_by_id"]) delete data[k];
        let ok = false;
        try {
            const row = songId === "new" ? await keryx.entities.Song.create(data) : await keryx.entities.Song.update(songId, data);
            setDirty(false);
            c.say(songId === "new" ? `${data.title} criada.` : "Música salva.");
            onSaved?.(row);
            ok = true;
        } catch (err) { c.say(err?.message || "Não foi possível salvar."); }
        saving.current = false;
        setBusy("");
        return ok;
    }, [song, slides, lineStarts, durationText, songId, split, c, onSaved]);

    const remove = async () => {
        // The same question as the Biblioteca's: it says which Setlists use
        // the song and takes those items out with it (audit 2026-11-28, HEUR-005).
        const gone = await deleteSeveral({ confirm: ask, say: c.say, entity: "Song", kind: "song", rows: [{ ...song, id: songId }] });
        if (gone.length) onClose();
    };
    // Leaving with changes asks (Rodada C: the one guard; Esc answers
    // "continuar").
    const close = useCallback(async (all = false) => {
        if (dirty) {
            const a = await ask(unsavedQuestion(`"${song?.title || "Nova música"}" tem mudanças não salvas.`));
            if (!a || (a === "save" && !(await save()))) return;
        }
        onClose(all);
    }, [dirty, ask, song?.title, onClose, save]);

    // Esc comes routed from the console (keys.js ESC_ORDER "window", so
    // whatever is open over the editor closes first, and a field's Esc
    // already blurred): close the Cifra panel, then leave (asking if
    // unsaved); the (x) leaves the whole window the same way. Ctrl+S saves
    // — the editor's own key; it defers to a dialog over the editor (its
    // own scrim does not count) and sleeps while another page covers this.
    if (escRef) escRef.current = (mode) => { if (mode === "esc" && picking) setPicking(false); else if (mode === "esc" && cifraOpen) setCifraOpen(false); else close(mode === "all"); };
    useEffect(() => {
        const onKey = (e) => {
            if (!((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") || !active) return;
            if (document.querySelector(".console .scrim:not(.win-scrim)")) return;
            e.preventDefault(); e.stopPropagation();
            if (e.repeat || busy) return;
            if (song) save();
        };
        window.addEventListener("keydown", onKey, true);
        return () => window.removeEventListener("keydown", onKey, true);
    }, [save, song, active, busy]);

    if (error) return <><WinBar title="Editor de música" /><div className="win-body"><div className="col center"><Panel noHead><Empty icon="warn" title="Não foi possível abrir">{error}</Empty><div style={{ padding: "var(--space-2)" }}><Btn onClick={() => onClose()}>Fechar</Btn></div></Panel></div></div></>;
    if (!song) return <><WinBar title="Editor de música" /><div className="win-body"><div className="col center"><Panel noHead><Empty title="Abrindo…" /></Panel></div></div></>;

    const media = song.audio_url;
    const video = isVideoUrl(media);
    // "Só o som do vídeo" (videoSound.js): the switch for a video file, a
    // hint for a YouTube link (it never plays hidden).
    const soundMode = soundModeFor(media);
    const marked = starts.filter((x) => Number.isFinite(x)).length;
    // Only the sound, by the switch or by itself when the lyrics follow the
    // marks (owner 2026-11-12); the draft's marks count, so marking flips it.
    const draftSlides = starts.map((start) => ({ start }));
    const draftSong = { ...song, line_starts: lineStarts };
    const soundWhy = soundMode === "switch" ? songSoundWhy(draftSong, draftSlides) : null;
    const soundOnly = Boolean(soundWhy);
    const linesTotal = lineCount(slides);
    const linesMarked = fitMarks(lineStarts, linesTotal).filter((x) => Number.isFinite(x)).length;
    // The lyrics changed their line count since the marks: they may be off.
    const linesMoved = linesMarked > 0 && lineStarts.length > 0 && lineStarts.length !== linesTotal;
    // Tirar todas as marcações (owner 2026-11-14): asks; the toast has Desfazer.
    const clearMarks = async () => {
        if (!(await ask({ title: "Tirar todas as marcações?", text: `Os tempos de ${marked} ${marked === 1 ? "slide saem" : "slides saem"} desta música. O Fim fica.`, ok: "Tirar todas", danger: true }))) return;
        const was = lineStarts;
        setLineStarts([]);
        setDirty(true);
        c.say("Marcações tiradas.", { label: "Desfazer", run: () => { setLineStarts(was); setDirty(true); } });
    };
    // Avançar sozinha (Rodada P7): Não, Pelas marcas or Por tempo.
    const advance = followModeOf(song, starts.map((start) => ({ start })));
    const each = slideSeconds(song);
    const at = Math.min(sel, Math.max(0, slides.length - 1));
    const setSec = (i, n) => { setSecs((list) => { const out = fitMarks(list, slides.length); out[i] = n; return out; }); setDirty(true); };
    const exceptions = slides.flatMap((s, i) => (s.duration > 0 ? [`${s.label ? s.label : `Slide ${i + 1}`} ${s.duration} s`] : []));
    // The song's own commands ride on its data's heading (Rodada O, O7: the
    // bar keeps Cancelar and Salvar, apart — audit C-40).
    const songActs = <>
        <IconBtn name="star" small on={song.is_favorite} title={song.is_favorite ? "Tirar dos favoritos" : "Favoritar"} aria-label="Favorita" onClick={() => set({ is_favorite: !song.is_favorite })} />
        {songId !== "new" && <Btn small onClick={remove} title="Excluir esta música · pergunta antes">Excluir…</Btn>}
        <Btn small onClick={() => printSong({ ...song, duration: parseDuration(durationText) }, slides)} disabled={!slides.length}>Imprimir…</Btn>
    </>;
    const tabs = { label: "Partes do editor de música", options: [["letra", "Letra"], ["som", "Som e tempos"]], value: tab, onChange: setTab };
    // The tab not shown stays mounted (the media's length, the lyrics' caret).
    const shown = (t) => (tab === t ? undefined : { display: "none" });

    return (
        <>
            <WinBar title="Editor de música" sub={`${songId === "new" ? "Nova música" : song.title || "Música"}${dirty ? " · não salvo" : ""}`} tabs={tabs}
                actions={<>
                    <Btn small onClick={() => close()}>Cancelar</Btn>
                    <Btn small kind="brand" disabled={busy === "save"} onClick={save} title="Salvar · Ctrl+S">{busy === "save" ? "Salvando…" : "Salvar"}</Btn>
                </>} />
            <div className="win-body" ref={bodyRef}>
            {/* Letra: the song's data (folding) over the lyrics, the slides beside. */}
            <div className="col song-ed-l" style={{ ...(narrow ? { flex: 1, minWidth: 0 } : colLetra.style), ...shown("letra") }}>
                <Panel title={<>Letra <span className="kx-count">· uma linha vazia separa estrofes</span></>} actions={<LinesPicker value={split} onChange={pickSplit} titles={{ stanza: "Uma estrofe por slide · a letra volta às estrofes de antes, se não foi editada depois" }} />} bodyStyle={{ display: "flex", flexDirection: "column", overflow: "auto" }}>
                    {/* One fold over the lyrics (owner 2026-12-08, mockup "Auditoria de
                        layout 08/12", I3 = A: three stacked folds, two rows of chips and
                        a fixed paragraph left 170 px of lyrics on a notebook): the
                        song's data, its notes and its size, each a plain heading
                        inside. Open on a new song; a song that exists opens on its lyrics. */}
                    <CfgGroup id="song.info" title="Dados, notas e tamanho" summary={songInfoSummary(song, songStep(song))} actions={songActs} defaultOpen={songId === "new"}>
                    <CfgGroup id="song.dados" title="Dados da música" fold={false}>
                    <div className="frm">
                        <span className="k">Título</span><Field label="Título" icon={null} value={song.title} onChange={(v) => set({ title: v })} placeholder="Título da música" />
                        <span className="k">Artista</span><Field label="Artista" icon={null} value={song.artist || ""} onChange={(v) => set({ artist: v })} placeholder="Artista ou ministério" />
                        <span className="k">Categoria</span>
                        <select className="cfg-select" value={song.category || "worship"} onChange={(e) => set({ category: e.target.value })} aria-label="Categoria">{CATEGORIES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
                        <span className="k">Duração</span><Field label="Duração" icon={null} value={durationText} onChange={(v) => { setDurationText(v); setDirty(true); }} placeholder="m:ss" />
                        <span className="k">BPM</span><Field label="BPM" icon={null} value={song.bpm ?? ""} onChange={(v) => set({ bpm: v.replace(/\D/g, "").slice(0, 3) })} placeholder="ex.: 72" />
                        <span className="k">Tom</span>
                        <div className="ed-key">
                            <Field icon={null} label="Tom" value={song.song_key || ""} onChange={(v) => set({ song_key: v.slice(0, 8) })} placeholder="ex.: E, Am" />
                            <IconBtn name="minus" small title="Transpor meio tom abaixo · os acordes da letra, a cifra e o tom" onClick={() => transpose(-1)} />
                            <IconBtn name="plus" small title="Transpor meio tom acima · os acordes da letra, a cifra e o tom" onClick={() => transpose(1)} />
                        </div>
                        <span className="k">CCLI</span><Field label="CCLI" icon={null} value={song.ccli_number || ""} onChange={(v) => set({ ccli_number: v.slice(0, 20) })} placeholder="número da licença" />
                    </div>
                    </CfgGroup>
                    <CfgGroup id="song.notas" title="Notas para os músicos" fold={false}>
                    <div className="ed-pad"><textarea className="ed-text" style={{ height: 56 }} value={song.musician_notes || ""} onChange={(e) => set({ musician_notes: e.target.value })} aria-label="Notas para os músicos" placeholder="Intro, dinâmica, finais…" /></div>
                    </CfgGroup>
                    {/* The chords live in the Letra ([G]); this old separate block only
                        shows while a song still has one, to be put in the letra (C-19). */}
                    {showCifra && (
                        <CfgGroup id="song.cifra" title="Cifra separada" fold={false} actions={<Btn small onClick={chordsToInline} title="Põe os acordes desta cifra dentro da letra ([G]Deus é fiel), sobre as sílabas; a cifra separada some">Colocar na letra</Btn>}>
                            <div className="ed-pad"><textarea className="ed-text ed-mono" style={{ height: 96 }} value={song.chords || ""} onChange={(e) => { setCifraKept(true); set({ chords: e.target.value }); }} aria-label="Cifra separada" /></div>
                        </CfgGroup>
                    )}
                    {/* No theme of its own (owner 2026-11-09, mockup "Identificar, Mídia e
                        tema da música", board 3): a song goes on air with the theme in
                        use, else the standard one. Only its size is its own: a step
                        from the theme's (Rodada P, P8-2 = B), and beside it the size it
                        goes on air with (the stamped preview). */}
                    <CfgGroup id="song.tamanho" title="Tamanho na tela" fold={false}>
                    <div className="frm">
                        <span className="k">Tamanho</span>
                        <span className="nv-inline">
                            <Seg small label="Tamanho em relação ao tema" value={String(songStep(song))} onChange={(v) => set({ font_size: stepValue(v) })} options={STEP_OPTIONS} />
                            {doc?.content?.style?.font_size && <span className="kx-meta" title="O tamanho com que a letra vai ao ar, em % da largura da tela">{String(sizeCqw(doc.content.style.font_size)).replace(".", ",")} %</span>}
                        </span>
                    </div>
                    <div className="ed-pad"><span className="kx-meta">A letra vai ao ar com o tema em uso (o que se escolhe em Temas) ou, sem nenhum, com o tema padrão de Configurações › Temas e fundos › Temas padrão.</span></div>
                    </CfgGroup>
                    </CfgGroup>
                    {/* The parts, one click each; then the chords of the song's key, with
                        what is used less under Mais and the syntax behind the "?" (as in
                        Editar vídeo: never a fixed paragraph). */}
                    <div className="ed-tools">
                        <Btn small kind="outline" onClick={() => addMarker("Verso")}>[Verso]</Btn>
                        <Btn small kind="outline" onClick={() => addMarker("Refrão")}>[Refrão]</Btn>
                        <Btn small kind="outline" onClick={() => addMarker("Ponte")}>[Ponte]</Btn>
                        <Btn small kind="outline" onClick={() => addMarker("Instrumental", true)} title="Um slide sem letra: as telas mostram só o fundo">[Instrumental]</Btn>
                        <Btn small kind="outline" onClick={() => addMarker("Ministração", true)} title="Um slide sem letra: as telas mostram só o fundo (uma ministração, um solo)">[Ministração]</Btn>
                        <Btn small kind="outline" onClick={() => addMarker("Final")}>[Final]</Btn>
                        <span style={{ flex: 1 }} />
                        <span className="kx-meta">{slides.length} {slides.length === 1 ? "slide" : "slides"}</span>
                    </div>
                    <div className="ed-tools ed-chords">
                        <Btn small onClick={() => insertChord()} title="Põe [ ] no cursor: escreva o acorde dentro, antes da sílaba em que ele entra">Acorde</Btn>
                        <Btn small onClick={insertNote} title="Põe // numa linha acima do cursor: uma anotação para os músicos (suave, 2x…), em itálico só no Palco">Anotação</Btn>
                        {keyChords(song.song_key).map((ch) => <Btn key={ch} small kind="outline" className="ed-chip" onClick={() => insertChord(ch)} title={`Põe [${ch}] no cursor`}>{ch}</Btn>)}
                        {!keyChords(song.song_key).length && <span className="kx-meta">Preencha o Tom para ter os acordes dele aqui.</span>}
                        <span style={{ flex: 1 }} />
                        <Btn small on={cifraOpen} aria-haspopup="menu" title="Dividir aqui, Duplicar estrofe, Importar cifra" onClick={(e) => menu(e, { title: "Mais", items: [
                            { label: "Dividir aqui", icon: "rows", title: "Uma linha vazia no cursor: a estrofe vira dois slides", onSelect: splitHere },
                            { label: "Duplicar estrofe", icon: "copy", title: "Repete a estrofe onde está o cursor, logo abaixo", onSelect: () => duplicateStanza() },
                            "sep",
                            { label: cifraOpen ? "Fechar a cifra para importar" : "Importar cifra…", icon: "music", title: "Colar uma cifra ou ChordPro: a letra é montada a partir dela", onSelect: () => setCifraOpen((o) => !o) },
                        ] })}>Mais<Icon name="chevron-down" size={12} /></Btn>
                        <IconBtn name="help" small title={LYRICS_HELP} aria-label="Como escrever a letra" />
                    </div>
                    {cifraOpen && (
                        <div className="ed-pad ed-cifra">
                            <textarea className="ed-text ed-mono" style={{ height: 120 }} value={cifraText} onChange={(e) => setCifraText(e.target.value)} placeholder="Cole a cifra (acordes sobre a letra) ou ChordPro" aria-label="Cifra para importar" autoFocus />
                            <div style={{ display: "flex", gap: "var(--space-1)", justifyContent: "flex-end" }}><Btn small onClick={() => setCifraOpen(false)}>Cancelar</Btn><Btn small disabled={!cifraText.trim()} onClick={importCifra} title="Monta só a letra; a cifra fica separada, para pôr na letra depois">Só a letra</Btn><Btn small kind="brand" disabled={!cifraText.trim()} onClick={importCifraInline} title="Os acordes entram na própria letra, entre colchetes, sobre as sílabas">Montar com cifra na letra</Btn></div>
                        </div>
                    )}
                    <div className="ed-lyrics"><textarea ref={lyricsRef} className="ed-text" value={song.lyrics || ""} onChange={(e) => setLyrics(e.target.value)} aria-label="Letra" placeholder={"[Verso 1]\nPrimeira linha\nsegunda linha\n\n[Refrão]\n…"} spellCheck={false} /></div>
                </Panel>
            </div>
            {tab === "letra" && (narrow ? <div className="kx-gap" /> : colLetra.split)}
            <div className="col center song-ed-r" style={shown("letra")}>
                <Panel title={<>Slides <span className="kx-count">· {resplit ? "divisão ao vivo" : "slides salvos · editar a letra refaz"}</span></>} style={{ flex: 1, minHeight: 0 }} actions={<><Btn small on={showChords} onClick={() => setShowChords((v) => !v)} title="Mostra nos slides abaixo a cifra e o nome da parte, como o Palco os mostra (só aqui; as telas seguem os ajustes de cada uma)">Cifra e partes</Btn><Seg small label="Tamanho das prévias" value={thumbs} onChange={setThumbs} options={THUMBS} /></>} bodyStyle={{ overflow: "auto" }}>
                    {!slides.length && <Empty icon="list" title="Nenhum slide">Escreva a letra; cada estrofe vira um slide.</Empty>}
                    <div className={"ed-thumbs is-" + thumbs}>
                        {doc && slides.map((s, i) => {
                            // The look the song goes on air with (its theme's
                            // size and font, stamped in doc), the font measured.
                            const sent = { ...doc.content.style, ...(doc.content.slides?.[i]?.style || {}) };
                            const fit = slideFit(s.text, sent.font_size, styleMetrics(sent));
                            const fitTitle = fit.wraps.length
                                ? (fit.wraps.length === 1 ? "A linha " + fit.wraps[0] + " é longa" : "As linhas " + fit.wraps.join(", ") + " são longas") + " para este tamanho de letra (cabem uns " + fit.limit + " caracteres por linha; a mais longa tem " + fit.longest + "): a fonte deste slide diminui para cada linha caber numa linha da tela"
                                : fit.lines + (fit.lines === 1 ? " linha, " : " linhas, ") + fit.chars + " caracteres · cabe na tela";
                            return (
                            <button type="button" key={i} className={`ed-th kx-t ${i === sel ? "is-sel" : ""}`} onClick={() => setSel(i)} onContextMenu={(e) => slideMenu(e, i)} title={s.label || `Slide ${i + 1}`}>
                                <ScreenRenderer state={{ ...doc, content: { ...frameState(doc, i).content, ...(showChords ? { show: { chords: true, labels: true } } : {}) } }} preview />
                                <span className="n">{i + 1}{advance === "time" ? (s.duration > 0 ? ` · ${s.duration} s` : "") : Number.isFinite(starts[i]) ? ` · ${mmss(starts[i])}` : ""}</span>
                                {s.label && (i === 0 || slides[i - 1].label !== s.label) && <span className="lab">{s.label}</span>}
                                <span className={"fit" + (fit.wraps.length ? " is-warn" : "")} title={fitTitle}>{fit.lines} l · {fit.chars} c{fit.wraps.length ? " · fonte menor" : ""}</span>
                            </button>
                            );
                        })}
                    </div>
                </Panel>
            </div>
            {/* Som e tempos: the media, Avançar sozinha and the marks, the whole width. */}
            <div className="col center song-ed-r song-ed-som" style={shown("som")}>
                <Panel className="ed-video" title="Vídeo e tempos" style={{ flex: 1, minHeight: 0 }} actions={<>
                    {onSync && <Btn small kind="outline" disabled={!slides.length && !media} onClick={openSync} title="Marcar onde cada slide entra: com o vídeo, o playback ou, sem mídia, um relógio (para os músicos ao vivo)">Marcar os tempos</Btn>}
                    {(() => { const draft = { ...song, slides, line_starts: lineStarts, duration: parseDuration(durationText) || song.duration }; const why = exportVideo.block(draft); return <Btn small disabled={Boolean(why)} onClick={() => exportVideo.open(draft)} title={why || "Um MP4 com a letra nos tempos marcados e o som do playback"}>Exportar vídeo…</Btn>; })()}
                    <span className="pl-popwrap" ref={pickAnchor}>
                        <Btn small className={picking ? "is-on" : ""} disabled={busy === "audio_url"} onClick={() => setPicking(!picking)} title="Um vídeo ou um playback da Mídia, ou do computador" aria-haspopup="dialog" aria-expanded={picking}>{busy === "audio_url" ? "Enviando…" : media ? "Trocar…" : "Vídeo ou playback…"}</Btn>
                    </span>
                    {picking && <PlaybackPicker anchorRef={pickAnchor} media={libMedia} current={media} onPick={chooseMedia} onClose={() => setPicking(false)} onComputer={() => { setPicking(false); fileRef.current?.click(); }} />}
                    {media && <Btn small onClick={() => set({ audio_url: "" })} title="As marcas ficam: sem mídia, a letra segue o relógio ao vivo">Tirar</Btn>}
                </>} bodyStyle={{ display: "flex", flexDirection: media ? "row" : "column", flexWrap: media ? "wrap" : "nowrap", alignContent: "flex-start", gap: "var(--space-2)", padding: "0 var(--space-2) var(--space-2)", overflow: "auto" }}>
                    <input ref={fileRef} type="file" accept="video/*,audio/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; fromComputer(f); }} />
                    {!media && <Empty icon="film" title="Sem vídeo nem playback">Um vídeo vai para as telas de vídeo junto com a letra; um playback toca no canal de áudio. Sem mídia, a letra pode seguir a banda: pelas marcas (Marcar os tempos) ou por tempo, e no ar o Iniciar do player começa.</Empty>}
                    {media && (
                        <div className="ed-media">{video
                            ? <video ref={mediaRef} src={media} controls preload="metadata" />
                            : <audio ref={mediaRef} src={media} controls preload="metadata" />}
                            <span className="kx-meta">{soundOnly ? "Vídeo · só o som, no canal de áudio" : video ? "Vídeo · vai às telas de vídeo" : "Playback · toca no canal de áudio"}</span>
                            {/* Where it starts and ends on air (Marcar os tempos' Início and Fim), whenever there is media. */}
                            {(() => {
                                const from = songStart(song, draftSlides)?.at;
                                const end = Number(song.end_at) > 0 ? Number(song.end_at) : null;
                                if (!from && !end) return null;
                                return <span className="ed-endline">{[from ? `Começa em ${mmss(from)}` : "", end ? `Termina em ${mmss(end)} · fade ${String(song.end_fade ?? 3).replace(".", ",")} s` : ""].filter(Boolean).join(" · ")}</span>;
                            })()}
                        </div>
                    )}
                    <div className="ed-syncstat">
                        {soundMode === "switch" && <>
                            <div className="ed-adv">
                                <span className="k">Nas telas</span>
                                <button type="button" role="switch" aria-checked={soundOnly} aria-label="Só o som do vídeo" className={`sw2 kx-switch kx-t ${soundOnly ? "is-on" : ""}`} onClick={() => set({ playback_mode: soundModeValue(draftSong, !soundOnly, draftSlides) })} />
                                <span>Só o som do vídeo</span>
                            </div>
                            {soundWhy === "marks" && <span className="ed-soundwhy"><Icon name="clock" size={14} />Ligado sozinho: a letra tem tempos marcados</span>}
                            <span className="kx-meta">{soundOnly ? `As telas mostram a letra; o som do vídeo toca por baixo.${soundWhy === "marks" ? " Desligue para mostrar o vídeo mesmo assim." : ""}` : "O vídeo vai às telas de vídeo junto com a letra."}</span>
                        </>}
                        {soundMode === "youtube" && <span className="kx-meta">Um link do YouTube não toca escondido: para mostrar a letra com o som dele, use Baixar para a Mídia e escolha aqui o arquivo baixado.</span>}
                        <div className="ed-adv">
                            <span className="k">Avançar sozinha</span>
                            <Seg small label="Avançar sozinha" value={advance} onChange={(m) => set({ follow_mode: m })} options={FOLLOW_MODES} />
                        </div>
                        {advance === "time" && <>
                            <div className="ed-adv">
                                <span className="k">Cada slide</span>
                                <NumBox label="Segundos de cada slide" value={each} min={SLIDE_SECONDS_RANGE[0]} max={SLIDE_SECONDS_RANGE[1]} unit="s" onChange={(n) => set({ slide_seconds: n })} />
                                <span className="kx-meta">{mmss(timedLength(slides, each))} no total</span>
                            </div>
                            {slides.length > 0 && (
                                <div className="ed-adv">
                                    <select className="cfg-select ed-slidepick" value={at} onChange={(e) => setSel(Number(e.target.value))} aria-label="Slide com tempo próprio">
                                        {slides.map((sl, i) => <option key={i} value={i}>{`${i + 1} · ${sl.label || `Slide ${i + 1}`}`}</option>)}
                                    </select>
                                    <NumBox label={`Segundos do slide ${at + 1}`} value={slides[at]?.duration > 0 ? slides[at].duration : each} min={SLIDE_SECONDS_RANGE[0]} max={SLIDE_SECONDS_RANGE[1]} unit="s" onChange={(n) => setSec(at, n === each ? null : n)} />
                                    {slides[at]?.duration > 0 && <Btn small onClick={() => setSec(at, null)} title={`Volta aos ${each} s da música`}>Igual aos outros</Btn>}
                                </div>
                            )}
                            <span className="kx-meta">{exceptions.length ? `Exceções: ${exceptions.join(" · ")}` : "Sem exceções: escolha um slide para dar a ele um tempo seu."}</span>
                            <span className="kx-meta">No ar: Iniciar letra por tempo no player, quando a banda começar. ← → continuam valendo, e o tempo segue do slide escolhido.</span>
                        </>}
                        {advance === "marks" && <>
                            <span className={`ed-syncn ${marked ? "is-on" : ""}`}><Icon name={media ? "music" : "clock"} />{marked}/{slides.length} slides marcados
                                {linesMarked > 0 && <Btn small onClick={clearMarks} title="Tira o tempo de todos os slides (o Fim fica)"><Icon name="x" size={12} />Tirar todas as marcações…</Btn>}</span>
                            <span className="kx-meta">{!marked ? "Sem marcas: use Marcar os tempos"
                                : !media ? "No ar: Iniciar letra automática no player, na introdução."
                                : video ? "No ar, a letra segue o vídeo." : "No ar, a letra segue o playback."}</span>
                            {linesMoved && <span className="kx-meta kx-warn">A letra mudou de linhas: confira as marcas em Marcar os tempos</span>}
                            {/* A finer split made slides with no time (owner 2026-11-11): on air they come in at an estimate. */}
                            {marked > 0 && marked < slides.length && !linesMoved && (
                                <span className="kx-meta kx-warn ed-unmarked">{slides.length - marked} {slides.length - marked === 1 ? "slide sem tempo marcado · no ar, entra por estimativa" : "slides sem tempo marcado · no ar, entram por estimativa"}
                                    {onSync && <Btn small onClick={openSync}>Marcar os tempos</Btn>}</span>
                            )}
                        </>}
                        {advance === "off" && <span className="kx-meta">{marked ? "A letra não avança sozinha; as marcas ficam guardadas." : "A letra não avança sozinha: as setas mudam o slide."}</span>}
                    </div>
                </Panel>
            </div>
            </div>
            {exportVideo.dialog}
        </>
    );
}
