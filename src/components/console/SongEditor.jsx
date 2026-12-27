import { useDraftRecovery } from "./useDraftRecovery";
import React, { memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { unsavedQuestion } from "@/lib/console/confirm";
import { keryx } from "@/api/keryxClient";
import { useLibrary } from "./useConsoleData";
import SyncView from "./SyncView";
import { cutFor, cutPatch, timelineFile, sharedCutChanges, fileOver, fileQuestion, timelineStamp } from "@/lib/console/mediaEdit";
import { orGone, goneQuestion } from "@/lib/console/rowSave";
import { useExportVideo } from "./ExportVideoDialog";
import Icon from "./Icon";
import { Panel, Btn, IconBtn, Field, Seg, Empty, WinBar, useUnloadGuard } from "./kx";
import ScreenRenderer from "@/components/screen/ScreenRenderer";
import { thumbFrames } from "@/lib/console/songThumbs";
import { emptyState } from "@shared/live-state.mjs";
import { songContent } from "@/lib/console/content";
import { soundModeFor } from "@/lib/console/videoSound";
import { applyWithFundo } from "@/lib/console/backgroundSpec";
import { parseChords, slidesFromLyrics, linesLimit, parseDuration, formatDuration, sungLines, noteRows, noteRowsSay } from "@/lib/songImport";
import { durationEdit, DURATION_HINT } from "@/lib/console/durationEdit";
import { startsFromLines, followModeOf } from "@/lib/console/lyricSync";
import { songToEdit, draftToEdit, openMarks, carryMarks, followLyrics, lostWords, pickLines, undoPick } from "@/lib/console/songDraft";
import { turnedWords } from "@/lib/console/slideText";
import { hasInlineChords, transposeInline, transposeChords, transposeKey, readKey } from "@/lib/chords";
import { keyChords } from "@/lib/cifra";
import { parseSongText } from "@/lib/songFormats/text";
import { printSong } from "@/lib/printSong";
import { useConfirm } from "./ConfirmDialog";
import { deleteSeveral } from "./bulkActions";
import { slideFit, stanzaAt, slideSpan } from "@/lib/console/lyricFit";
import { timedSlides, slidesToSave } from "@/lib/console/slideEdit";
import { syncProps, linesMarkedOf, marksPatch } from "@/lib/console/songMarks";
import { songRevision, songWrite, saveSongOver } from "@/lib/console/songRevision";
import { styleMetrics } from "@/lib/console/fontMetrics";
import { sizeCqw } from "@/lib/textSize";
import { STEP_OPTIONS, songStep, stepValue } from "@/lib/console/songSize";
import { useContextMenu } from "./ContextMenu";
import { labelOf, menuItem } from "@/lib/console/menuLabels";
import LinesPicker from "./LinesPicker";
import { useWinCol } from "./winLayout";
import { CfgGroup } from "./settings/parts";

// How the lyrics are written: the tooltip of the "?" beside the chords (it was
// a fixed paragraph over the lyrics; owner 2026-12-08, I3 = A).
const LYRICS_HELP = "Como escrever: [G] dentro da linha é acorde · [Refrão] sozinho na linha é o nome da parte · // suave é uma anotação para os músicos (em itálico, nunca na projeção) · //Santo é o Senhor//, aberta e fechada, é cantada e vai ao ar sem os sinais · uma linha vazia separa estrofes. Cada tela mostra a cifra, o nome da parte e as anotações se estiverem ligados nela (Configurações › Telas e saídas); o Palco já vem com os três.";
import { songInfoSummary, unmarkedSay } from "@/lib/console/pageGroups";
import { mediaOfFile, filesOfMedia } from "@/lib/console/mediaTakes";

const CATEGORIES = [["worship", "Adoração"], ["praise", "Louvor"], ["hymn", "Hino"], ["contemporary", "Contemporâneo"], ["other", "Outro"]];
// The slide previews' size, remembered on this computer.
const THUMBS = [["s", "P", { title: "Prévias pequenas" }], ["m", "M", { title: "Prévias médias" }], ["l", "G", { title: "Prévias grandes" }]];
const THUMBS_KEY = "keryx.console.editor.thumbs";
const readThumbs = () => { try { const v = localStorage.getItem(THUMBS_KEY); return ["s", "m", "l"].includes(v) ? v : "m"; } catch { return "m"; } };


const NEW_SONG = { title: "", artist: "", lyrics: "", duration: null, category: "worship", audio_url: "", playback_mode: "", background_image: "", theme_id: "", part_themes: {}, slides: [], font_size: "", font_family: "sans", text_effect: "shadow", text_color: "#ffffff", bpm: null, song_key: "", chords: "", musician_notes: "", ccli_number: "", is_favorite: false, follow_mode: "", slide_seconds: null, start_at: null, end_at: null, end_fade: null, intro_mode: "", karaoke: "", repeat_starts: [] };
const unCR = (t) => String(t ?? "").replace(/\r\n?/g, "\n");
const mmss = (s) => { s = Math.max(0, Math.floor(s || 0)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };

// One slide as the screens draw it: drawn again only when what it shows
// changes (thumbFrames keeps the frame), so a letter typed redraws its slide.
const SlideThumb = memo(function SlideThumb({ frame, i, sel, label, heading, note, fit, warn, fitTitle, onPick, onMenu }) {
    return (
        <button type="button" className={`ed-th kx-t ${sel ? "is-sel" : ""}`} aria-current={sel ? "true" : undefined} onClick={() => onPick(i)} onContextMenu={(e) => onMenu(e, i)} title={label || `Slide ${i + 1}`}>
            <ScreenRenderer state={frame} preview />
            <span className="n">{i + 1}{note}</span>
            {heading && <span className="lab">{label}</span>}
            <span className={"fit" + (warn ? " is-warn" : "")} title={fitTitle}>{fit}</span>
        </button>
    );
});

// The song editor (canvas artboard 16), inside the console: song data and
// style on the left, the lyrics in the middle, the live slide split and the
// song's video or playback with lyric timing on the right. Nothing here
// changes what is on air. Opening a song keeps its saved slides; editing the
// lyrics (or the split) redoes them, keeping timings by position.
export default function SongEditor({ c, songId, draft = null, themes = [], onClose, onSaved, escRef, active = true, onFileSync = null, autoSync = false, onTimeline = null }) {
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
    // so changing the split never loses them. Por tempo (Rodada P7), a slide's
    // own seconds go the same way, on its first line. This is the baseline,
    // as the song was opened, and where its lines are now (songDraft.js):
    // the marks are read from it.
    const [base, setBase] = useState(null);
    const [busy, setBusy] = useState("");
    // One save at a time: a held Ctrl+S or a double click created a new
    // song twice before the page swapped "new" for its id.
    const saving = useRef(false);
    const [dirty, setDirty] = useState(false);
    // The song as it was opened (or last saved here): what Salvar compares
    // with the row read again (songRevision.js), and its star.
    const [opened, setOpened] = useState(null);
    // Detached (/Janela), unsaved changes hold the window: closing it asks.
    useUnloadGuard(dirty);
    const recovery = useDraftRecovery(song && !draft ? `song:${songId}` : null, opened?.rev, dirty,
        { opened, song, split, marks: base, durationText, resplit, cifraKept }, (d, { stamp }) => {
            // The revision it was made on stays: when the song changed since,
            // Salvar asks before writing over it.
            setOpened((now) => d.opened || (now && { ...now, rev: stamp }));
            const { song: row, marks, resplit: again } = draftToEdit(d);
            setSong(row);
            setSplit(d.split);
            setBase(marks);
            setDurationText(d.durationText);
            setResplit(again);
            setCifraKept(d.cifraKept);
            setDirty(true);
        }, { older: "a música mudou depois" });
    const ask = useConfirm();
    const bodyRef = useRef(null);
    const [narrow, setNarrow] = useState(false);
    const [timeline, setTimeline] = useState(autoSync);
    // Opened on the timeline: leaving it leaves the page. `autoSync` itself
    // follows the timeline while it is open (onTimeline: Destacar opens the
    // window on it), so what it was at first is kept.
    const [onlyTimeline] = useState(autoSync);
    const timelineEsc = useRef(null);
    const detachingNow = useRef(false);
    const pickedFile = useRef(null);
    useEffect(() => {
        const el = bodyRef.current;
        if (!el || typeof ResizeObserver === "undefined") return undefined;
        const ro = new ResizeObserver(([entry]) => setNarrow(entry.contentRect.width < 900));
        ro.observe(el);
        return () => ro.disconnect();
    }, [Boolean(song), timeline]); // the body only exists once the song loaded

    // Vídeo ou playback… (owner 2026-11-10): the Mídia's videos and audios
    // first (PlaybackPicker), the computer last.
    const { media: libMedia, rawSongs: librarySongs } = useLibrary();
    const revision = active && !dirty && !timeline ? librarySongs.find((s) => s.id === songId)?.updated_date : null;
    // Exportar vídeo com a letra (owner 2026-11-11): the draft as it is now.
    const exportVideo = useExportVideo({ themeInUse: c.themeId, say: c.say });

    const lyricsRef = useRef(null);
    useEffect(() => {
        let alive = true;
        if (!active || (songId === "new" && song) || (songId === song?.id && (dirty || !revision || revision === song.updated_date))) return undefined;
        setCifraKept(false);
        if (songId === "new") {
            // A lyric pasted in Planejar o culto's quick add comes in as the draft.
            setSong({ ...NEW_SONG, ...(draft ? { title: String(draft.title || ""), lyrics: unCR(draft.lyrics || "") } : {}) });
            if (draft?.lyrics) setDirty(true);
            setBase(openMarks({}));
            setResplit(true);
            setDurationText("");
            return undefined;
        }
        keryx.entities.Song.get(songId).then((saved) => {
            if (!alive) return;
            const { song: row, marks, resplit: again } = songToEdit(saved);
            setOpened({ rev: songRevision(saved), starred: Boolean(saved.is_favorite) });
            setSong({ ...NEW_SONG, ...row, title: row.title || "", lyrics: unCR(row.lyrics) });
            setSplit(linesLimit(row.lines_per_slide));
            setDurationText(formatDuration(row.duration));
            setBase(marks);
            setResplit(again);
        }).catch((err) => { if (alive) setError(err?.message || "Música não encontrada."); });
        return () => { alive = false; };
    }, [songId, active, revision]); // eslint-disable-line react-hooks/exhaustive-deps -- refresh a clean draft after the linked timeline saves

    // The lyrics as they are now (a Desfazer made renders ago reads them here).
    const lyricsNow = useRef("");
    lyricsNow.current = song?.lyrics || "";
    const openedNow = useRef("");
    openedNow.current = opened?.rev || "";
    // Every change of the lyrics carries the marks with their lines (owner
    // 2026-11-14: typing, the chips, Duplicar estrofe, 2/4 linhas, Desfazer;
    // followLyrics in songDraft.js), so no other slide's time moves.
    const set = (patch) => {
        if (patch && "lyrics" in patch) {
            const lyrics = patch.lyrics || "";
            lyricsNow.current = lyrics;
            setBase((b) => b && followLyrics(b, lyrics));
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
    // durations are the exceptions alone. Saved slides that do not read the
    // lyrics line for line keep their own marks until the letter is split.
    const carried = useMemo(() => carryMarks(base, song?.lyrics, split), [base, song?.lyrics, split]);
    const { starts: lineStarts, secs } = !resplit && base?.rows ? base.rows : carried;
    useEffect(() => {
        if (!resplit || !base?.lost) return;
        c.say(lostWords(base.lost));
        setBase((b) => ({ ...b, lost: 0 }));
    }, [resplit, base]); // eslint-disable-line react-hooks/exhaustive-deps -- said once
    const baseSlides = useMemo(() => (!song ? [] : resplit ? slidesFromLyrics(song.lyrics, { lines: split, chorded: true }) : (song.slides || [])), [song, resplit, split]);
    const starts = useMemo(() => startsFromLines(baseSlides, lineStarts), [baseSlides, lineStarts]);
    const slides = useMemo(() => {
        if (!song) return [];
        // The same as "Editar este slide…" in the console (slideEdit.js).
        return timedSlides(baseSlides, starts, { followMode: song.follow_mode, secs: startsFromLines(baseSlides, secs), total: mediaOfFile(libMedia, song.audio_url)?.duration || song.duration || null });
    }, [song, baseSlides, starts, secs, libMedia]);

    // 2/4 linhas / Outro rewrite the lyrics as the slides read (owner
    // 2026-11-10, reversing the "never a rewrite" of 2026-10-14): the text
    // gets a blank line every N sung lines (reflowLyrics). While the text is
    // still what the last pick wrote, another pick starts from the text
    // before it (so typing 1 then 12 in Outro, or 2 then 4, never stacks)
    // and Estrofe gives it back; once edited by hand, the text is the new
    // start. The toast has Desfazer, which gives back all there was — unless
    // the text was edited since. The marks and a slide's own seconds stay on
    // their lines (pickLines, undoPick: songDraft.js).
    const reflowBase = useRef(null);
    const pickSplit = (n) => {
        const before = { lyrics: song.lyrics || "", split, resplit, reflow: reflowBase.current };
        const after = pickLines(before, n);
        if (!after) return;
        const rev = openedNow.current;
        const put = (s) => {
            if (s.lyrics !== lyricsNow.current) set({ lyrics: s.lyrics });
            setSplit(s.split); setResplit(s.resplit); setDirty(true);
            reflowBase.current = s.reflow;
        };
        put(after);
        if (after.lyrics !== before.lyrics) {
            c.say([after.split > 0 ? `Letra dividida em blocos de ${after.split} ${after.split === 1 ? "linha" : "linhas"}.` : "A letra voltou às estrofes de antes.", ...after.turned.map(turnedWords)].join(" "), {
                label: "Desfazer", run: () => {
                    const back = undoPick(before, after, lyricsNow.current);
                    // Saved meanwhile, the saved slides are the new ones: split again.
                    if (back) put({ ...back, resplit: back.resplit || openedNow.current !== rev }); else c.say("A letra mudou depois da divisão: ela fica como está.");
                },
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
    // lyrics, the old chords block and the key, which says how they are
    // spelled). A Tom that is not a key stays, and the toast says so.
    const transpose = (steps) => {
        const tom = String(song.song_key || "").trim();
        const lyrics = transposeInline(song.lyrics || "", steps, tom);
        const chords = transposeChords(song.chords || "", steps, tom);
        const key = transposeKey(tom, steps);
        if (lyrics === (song.lyrics || "") && chords === (song.chords || "") && !readKey(tom)) { c.say("Sem acordes para transpor: escreva-os na letra, [G]Deus é fiel."); return; }
        set({ lyrics, chords, song_key: key });
        setResplit(true);
        if (tom && key === tom) c.say(`O Tom “${tom}” não mudou: escreva como G, Am ou Sol.`);
    };

    // One rendered state, every thumbnail points at its slide (thumbFrames:
    // without the intro a song that follows its marks is sent with, which
    // drew the background alone on every thumbnail). The previews come after
    // the letter: what is typed shows at once, they follow (PERF-017).
    const late = useDeferredValue(useMemo(() => ({ song, slides, starts }), [song, slides, starts]));
    const [openedAt] = useState(() => keryx.live.now()); // a preview's time stands still
    const doc = useMemo(() => {
        if (!late.song || !late.slides.length) return null;
        // Stamped like a send: the default theme dresses it when it follows.
        try { return applyWithFundo(emptyState(openedAt), "content.show", c.stamp("content.show", { ...songContent({ ...late.song, slides: late.slides }, {}, themes), kind: "lyrics" }), openedAt); } catch { return null; }
    }, [late, themes, c.stamp, openedAt]); // eslint-disable-line react-hooks/exhaustive-deps
    const drawn = useRef([]);
    const frames = useMemo(() => (drawn.current = thumbFrames(doc, showChords, drawn.current)), [doc, showChords]);
    const slideMenuNow = useRef(null);
    const thumbMenu = useCallback((e, i) => slideMenuNow.current?.(e, i), []);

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
    slideMenuNow.current = slideMenu;
    // Importing a cifra replaces the lyrics: with lyrics already there, ask.
    const confirmCifraReplace = async () => {
        if (!String(song?.lyrics || "").trim()) return true;
        return ask({ title: "Trocar a letra pela cifra?", text: "A letra que está no editor será substituída pelo texto importado. Os outros dados da música ficam como estão.", ok: "Trocar a letra", danger: true });
    };
    // What an import made notes for the musicians, at the end of its toast.
    const saidNotes = (lyrics) => { const said = noteRowsSay(noteRows(lyrics)); return said && ` · ${said}`; };
    // The cifra as KERYX writes lyrics: the parts under [Name], the chords
    // inline (songFormats/text.js). The text goes whole, never trimmed first:
    // the spaces before the first chord are its column. A "Tom: G" above it
    // fills an empty Tom.
    const readCifra = (raw) => {
        const got = parseSongText(raw, { title: song.title, artist: song.artist });
        return { lyrics: got.lyrics, tom: got.song_key && !String(song.song_key || "").trim() ? { song_key: got.song_key } : {} };
    };
    const importCifra = async () => {
        if (!cifraText.trim()) return;
        const sections = parseChords(cifraText, { title: song.title, artist: song.artist });
        // Only chords, or its heading alone: the lyrics here stay.
        if (!sections.length) { c.say("Nenhuma letra encontrada."); return; }
        if (!(await confirmCifraReplace())) return;
        const lyrics = sections.map((s) => [s.section && `[${s.section}]`, s.text].filter(Boolean).join("\n")).join("\n\n");
        set({ chords: cifraText.replace(/^(?:[^\S\n]*\n)+/, "").trimEnd(), lyrics, ...readCifra(cifraText).tom });
        setResplit(true);
        setCifraOpen(false);
        setCifraText("");
        c.say(`${sections.length} ${sections.length === 1 ? "estrofe importada" : "estrofes importadas"} da cifra${saidNotes(lyrics)}.`);
    };
    // Cifra-over-letra -> inline [G]Deus é [D]fiel: the chords land in the
    // lyrics (the screens with Cifra on show them); the legacy chords block empties.
    const importCifraInline = async () => {
        if (!cifraText.trim()) return;
        const { lyrics: inline, tom } = readCifra(cifraText);
        if (!hasInlineChords(inline)) { c.say("Nenhum acorde sobre a letra encontrado; use Só a letra."); return; }
        if (!(await confirmCifraReplace())) return;
        set({ lyrics: inline, chords: "", ...tom });
        setResplit(true);
        setCifraOpen(false);
        setCifraText("");
        c.say(`Letra montada com a cifra nas linhas · os acordes aparecem nas telas com cifra ligada${saidNotes(inline)}.`);
    };
    // The legacy chords block merged into the lyrics as inline chords; the
    // block empties and goes, so the chords live in one place (C-19).
    const chordsToInline = () => {
        const raw = song.chords || "";
        if (!raw.trim()) return;
        if (hasInlineChords(song.lyrics || "")) { c.say("A letra já tem acordes ([G]) · apague a cifra separada se ela sobrou."); return; }
        const { lyrics, tom } = readCifra(raw);
        if (!sungLines(lyrics).some((l) => l.text)) { c.say("Essa cifra só tem acordes; escreva a letra e use colchetes: [G]Deus é fiel."); return; }
        set({ lyrics, chords: "", ...tom });
        setResplit(true);
        setCifraKept(false);
        c.say("Letra refeita com os acordes nas linhas · confira e salve.");
    };
    const showCifra = cifraKept || Boolean((song?.chords || "").trim());
    // `fileChanges`: the rows saved with it (the timeline's file and cut) and the
    // cut as the song takes it, made when the song is read again; null = no.
    const save = useCallback(async (patch = {}, fileChanges = null) => {
        if (!song.title.trim()) { c.say("Dê um título à música."); return false; }
        if (!song.lyrics.trim()) { c.say("A letra está vazia."); return false; }
        const length = durationEdit(durationText, song.duration);
        if (length.bad) { c.say(DURATION_HINT); return false; }
        if (saving.current) return false;
        saving.current = true;
        setBusy("save");
        const data = {
            ...song,
            title: song.title.trim(),
            // Emptied: its video's or playback's own length, else none.
            duration: length.value ?? (mediaOfFile(libMedia, patch.audio_url ?? song.audio_url)?.duration || null),
            bpm: song.bpm ? Number(song.bpm) || null : null,
            lines_per_slide: Number(split),
            // Each slide keeps its chorded twin (the lyrics' [G] chords) for
            // the screens that show chords; before, saving lost them.
            line_starts: linesMarkedOf(lineStarts, slides),
            slides: slidesToSave(slides),
            ...patch,
        };
        const isNew = songId === "new";
        let ok = false;
        try {
            // The song sent on air meanwhile (its play count) saves without a
            // word; one changed elsewhere asks (songRevision.js).
            const saved = await saveSongOver({
                opened: opened?.rev,
                read: async () => (isNew ? null : keryx.entities.Song.get(songId)),
                overwrite: (fresh) => ask({ title: "A música mudou em outro lugar", text: `"${fresh.title || "Música"}" foi salva em outra janela ou computador depois que você abriu esta. Salvar o que está aqui por cima?`, ok: "Salvar por cima", danger: true }),
                recreate: isNew ? null : () => ask(goneQuestion("A música", data.title, "Na setlist ela não volta sozinha.")),
                changes: async (fresh) => {
                    const file = fileChanges ? await fileChanges() : { rows: [] };
                    return file && [...file.rows, { entity: "Song", id: fresh ? songId : null, stamp: fresh?.updated_date, patch: songWrite({ ...data, ...file.patch }, fresh ? opened?.starred : undefined) }];
                },
                write: (rows) => keryx.entities.Media.saveTimeline(rows),
            });
            if (saved) {
                // This song is the last row sent: the file's other songs come
                // before it (the first one's row was taken for this one's).
                const row = saved[saved.length - 1].data;
                setOpened({ rev: songRevision(row), starred: Boolean(row.is_favorite) });
                setSong((previous) => ({ ...previous, ...row }));
                setDurationText(formatDuration(row.duration));
                recovery.clear();
                setDirty(false);
                c.say(isNew ? `${data.title} criada.` : "Música salva.");
                onSaved?.(row);
                ok = true;
            }
        } catch (err) { c.say(err?.message || "Não foi possível salvar."); }
        saving.current = false;
        setBusy("");
        return ok;
    }, [song, slides, lineStarts, durationText, songId, split, c, onSaved, recovery.clear, opened, ask, libMedia]);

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
        recovery.clear();
        onClose(all);
    }, [recovery.clear, dirty, ask, song?.title, onClose, save]);

    // Esc comes routed from the console (keys.js ESC_ORDER "window", so
    // whatever is open over the editor closes first, and a field's Esc
    // already blurred): close the Cifra panel, then leave (asking if
    // unsaved); the (x) leaves the whole window the same way. Ctrl+S saves
    // — the editor's own key; it defers to a dialog over the editor (its
    // own scrim does not count) and sleeps while another page covers this.
    if (escRef) escRef.current = (mode) => { if (mode === "esc" && cifraOpen) { setCifraOpen(false); return undefined; } return close(mode === "all"); };
    useEffect(() => {
        const onKey = (e) => {
            if (!((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") || !active || timeline) return;
            if (document.querySelector(".console .scrim:not(.win-scrim)")) return;
            e.preventDefault(); e.stopPropagation();
            if (e.repeat || busy) return;
            if (song) save();
        };
        window.addEventListener("keydown", onKey, true);
        return () => window.removeEventListener("keydown", onKey, true);
    }, [save, song, active, busy, timeline]);

    if (error) return <><WinBar title="Editor de música" /><div className="win-body"><div className="col center"><Panel noHead><Empty icon="warn" title="Não foi possível abrir">{error}</Empty><div style={{ padding: "var(--space-2)" }}><Btn onClick={() => onClose()}>Fechar</Btn></div></Panel></div></div></>;
    if (!song) return <><WinBar title="Editor de música" /><div className="win-body"><div className="col center"><Panel noHead><Empty title="Abrindo…" /></Panel></div></div></>;

    const media = song.audio_url || "";
    // The Mídia row of the song's file: any of its versions (mediaTakes.js).
    const file = mediaOfFile(libMedia, media);
    const draftSong = { ...song, slides: slidesToSave(slides), line_starts: lineStarts, lines_per_slide: split };
    const advance = followModeOf(draftSong, slides);
    const unmarked = unmarkedSay(starts, advance);
    const openSync = () => {
        if (file && !dirty && onFileSync && soundModeFor(media) !== "youtube") onFileSync(file, songId);
        else { pickedFile.current = file; setTimeline(true); onTimeline?.(true); }
    };
    if (timeline) {
        const input = syncProps({ title: song.title, artist: song.artist, slides, lineStarts, lyrics: song.lyrics, media,
            duration: file?.duration || parseDuration(durationText) || song.duration, introMode: song.intro_mode, karaoke: song.karaoke, repeats: song.repeat_starts });
        const cut = cutFor(file, song);
        // The file as the timeline opened on it (opened from the editor or on
        // it): what Salvar compares with the row read again.
        pickedFile.current ??= file;
        // Leaving the timeline goes back to the editor, except when the page
        // goes with it — the ×, Destacar, a page that opened on it: the
        // question counted the editor's changes too, so their draft goes as
        // well (DEZ-142: it was offered back after a Descartar).
        const leave = (all) => {
            if (!onlyTimeline && !all && !detachingNow.current) { setTimeline(false); onTimeline?.(false); return; }
            recovery.clear();
            onClose(all);
        };
        if (escRef) escRef.current = async (mode) => {
            detachingNow.current = mode === "detach";
            try { await timelineEsc.current?.(mode); } finally { detachingNow.current = false; }
        };
        const apply = async (marks, extra, nextCut, all) => {
            const url = extra.audio_url ?? media;
            const source = pickedFile.current?.file_url === url ? pickedFile.current : mediaOfFile(libMedia, url);
            const patch = marksPatch(draftSong, marks, extra, { total: source?.duration });
            // The file is read again (renamed elsewhere, it refused every
            // Salvar: DEZ-278), and the other songs on it: one just sent on
            // air would refuse the whole save by its play count.
            let agreed = false;
            const fileChanges = async () => {
                const now = source && await orGone(keryx.entities.Media.get(source.id));
                if (!now) return { rows: [], patch: cutPatch(song, nextCut) };
                const over = fileOver(source, now, {}, nextCut, { timed: true });
                if (over.clash && !agreed && !(agreed = await ask(fileQuestion(now, over.clash)))) return null;
                const cutToo = { patch: cutPatch(song, over.cut) };
                if (!Object.keys(over.patch).length) return { ...cutToo, rows: [] };
                const files = filesOfMedia(now);
                const others = librarySongs.filter((s) => files.includes(s.audio_url) && s.id !== songId);
                const read = (await Promise.all(others.map((s) => orGone(keryx.entities.Song.get(s.id))))).filter(Boolean);
                return { ...cutToo, rows: [timelineFile(now, over.patch), ...sharedCutChanges(read, over.cut)] };
            };
            if (!(await save(patch, fileChanges))) return false;
            onClose(all);
            return true;
        };
        return <SyncView {...input} start={cut.start} end={cut.end} endFade={cut.endFade}
            host={{ recoveryId: `timeline:song:${songId}`, stamp: timelineStamp(media, opened?.rev, song.lyrics, split, cut), title: labelOf("marcarTempos"), sub: song.title, song: draftSong, chooseMedia: true, canUnlink: true, dirty, onPickFile: (row) => { pickedFile.current = row; } }}
            onApply={apply} onClose={leave} escRef={timelineEsc} active={active} say={c.say} />;
    }
    // The song's own commands ride on its data's heading (Rodada O, O7: the
    // bar keeps Cancelar and Salvar, apart — audit C-40).
    const songActs = <>
        <IconBtn name="star" small on={song.is_favorite} title={song.is_favorite ? "Tirar dos favoritos" : "Favoritar"} aria-label="Favorita" onClick={() => set({ is_favorite: !song.is_favorite })} />
        <Btn small aria-haspopup="menu" onClick={(event) => menu(event, { title: song.title || "Música", items: [
            { label: "Imprimir…", disabled: !slides.length, onSelect: () => printSong({ ...song, duration: parseDuration(durationText) }, slides) },
            menuItem("exportarVideo", { disabled: Boolean(exportVideo.block(draftSong)), title: exportVideo.block(draftSong), onSelect: () => exportVideo.open(draftSong) }),
            songId !== "new" && "sep",
            songId !== "new" && menuItem("excluir", { label: "Excluir música…", onSelect: remove }),
        ].filter(Boolean) })}>Música<Icon name="chevron-down" size={12} /></Btn>
    </>;
    return (
        <>
            <WinBar title="Editor de música" sub={`${songId === "new" ? "Nova música" : song.title || "Música"}${dirty ? " · não salvo" : ""}`}
                actions={<>
                    <Btn small kind="outline" disabled={!slides.length && !media} onClick={openSync}>{labelOf("marcarTempos")}</Btn>
                    <Btn small onClick={() => close()}>Cancelar</Btn>
                    <Btn small kind="brand" disabled={busy === "save"} onClick={() => save()} title="Salvar · Ctrl+S">{busy === "save" ? "Salvando…" : "Salvar"}</Btn>
                </>} />
            {recovery.banner}
            <div className="win-body" ref={bodyRef}>
            {/* Letra: the song's data (folding) over the lyrics, the slides beside. */}
            <div className="col song-ed-l" style={narrow ? { flex: 1, minWidth: 0 } : colLetra.style}>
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
                        <Btn small kind="outline" onClick={() => addMarker("Estrofe")}>[Estrofe]</Btn>
                        <Btn small kind="outline" onClick={() => addMarker("Refrão")}>[Refrão]</Btn>
                        <Btn small kind="outline" onClick={() => addMarker("Ponte")}>[Ponte]</Btn>
                        <Btn small kind="outline" onClick={() => addMarker("Instrumental", true)} title="Um slide em branco: as telas mostram só o fundo">[Instrumental]</Btn>
                        <Btn small kind="outline" onClick={() => addMarker("Ministração", true)} title="Um slide em branco: as telas mostram só o fundo (uma ministração, um solo)">[Ministração]</Btn>
                        <Btn small kind="outline" onClick={() => addMarker("Final")}>[Final]</Btn>
                        <span style={{ flex: 1 }} />
                        <span className="kx-meta">{slides.length} {slides.length === 1 ? "slide" : "slides"}</span>
                    </div>
                    <div className="ed-tools ed-chords">
                        <Btn small onClick={() => insertChord()} title="Insira o acorde antes da sílaba. Defina o tom nos dados da música para ver sugestões.">Acorde</Btn>
                        <Btn small onClick={insertNote} title="Põe // numa linha acima do cursor: uma anotação para os músicos (suave, 2x…), em itálico só no Palco">Anotação</Btn>
                        {keyChords(song.song_key).map((ch) => <Btn key={ch} small kind="outline" className="ed-chip" onClick={() => insertChord(ch)} title={`Põe [${ch}] no cursor`}>{ch}</Btn>)}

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
                    <div className="ed-lyrics"><textarea ref={lyricsRef} className="ed-text" value={song.lyrics || ""} onChange={(e) => setLyrics(e.target.value)} aria-label="Letra" placeholder={"[Estrofe 1]\nPrimeira linha\nsegunda linha\n\n[Refrão]\n…"} spellCheck={false} /></div>
                </Panel>
            </div>
            {narrow ? <div className="kx-gap" /> : colLetra.split}
            <div className="col center song-ed-r">
                <Panel title={<>Slides <span className="kx-count">· {resplit ? "divisão ao vivo" : "slides salvos · editar a letra refaz"}</span></>} style={{ flex: 1, minHeight: 0 }} actions={<><Btn small on={showChords} onClick={() => setShowChords((v) => !v)} title="Mostra nos slides abaixo a cifra e o nome da parte, como o Palco os mostra (só aqui; as telas seguem os ajustes de cada uma)">Cifra e partes</Btn><Seg small label="Tamanho das prévias" value={thumbs} onChange={setThumbs} options={THUMBS} /></>} bodyStyle={{ overflow: "auto" }}>
                    {!slides.length && <Empty icon="list" title="Nenhum slide">Escreva a letra; cada estrofe vira um slide.</Empty>}
                    {unmarked && <div className="listhead"><span className="kx-section">Marcas</span><span className="kx-count kx-warn" title={`Eles entram num tempo estimado: use ${labelOf("marcarTempos")}`}>&nbsp;· {unmarked}</span></div>}
                    <div className={"ed-thumbs is-" + thumbs}>
                        {doc && late.slides.map((s, i) => {
                            // The look the song goes on air with (its theme's
                            // size and font, stamped in doc), the font measured.
                            const sent = { ...doc.content.style, ...(doc.content.slides?.[i]?.style || {}) };
                            const fit = slideFit(s.text, sent.font_size, styleMetrics(sent));
                            const fitTitle = fit.wraps.length
                                ? (fit.wraps.length === 1 ? "A linha " + fit.wraps[0] + " é longa" : "As linhas " + fit.wraps.join(", ") + " são longas") + " para este tamanho de letra (cabem uns " + fit.limit + " caracteres por linha; a mais longa tem " + fit.longest + "): a fonte deste slide diminui para cada linha caber numa linha da tela"
                                : fit.lines + (fit.lines === 1 ? " linha, " : " linhas, ") + fit.chars + " caracteres · cabe na tela";
                            return (
                                <SlideThumb key={i} frame={frames[i]} i={i} sel={i === sel} label={s.label || ""} heading={Boolean(s.label) && (i === 0 || late.slides[i - 1].label !== s.label)}
                                    note={advance === "time" ? (s.duration > 0 ? ` · ${s.duration} s` : "") : Number.isFinite(late.starts[i]) ? ` · ${mmss(late.starts[i])}` : ""}
                                    fit={`${fit.lines} l · ${fit.chars} c${fit.wraps.length ? " · fonte menor" : ""}`} warn={fit.wraps.length > 0} fitTitle={fitTitle} onPick={setSel} onMenu={thumbMenu} />
                            );
                        })}
                    </div>
                </Panel>
            </div>
            </div>
            {exportVideo.dialog}
        </>
    );
}
