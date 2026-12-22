import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { dblSends } from "./dblSend";
import { createPortal } from "react-dom";
import { tileUrl } from "@/lib/mediaPoster";
import { libMediaKinds } from "@/lib/console/panelTabs";
import { keryx } from "@/api/keryxClient";
import Icon from "./Icon";
import { Row, Btn, IconBtn, Field, Empty, SelBar, RowMark } from "./kx";
import { PanelBoundary } from "@/lib/console/panelBoundary";
import { useMultiSelect } from "./useMultiSelect";
import { pickedOf, selectionCount } from "@/lib/console/multiSelect";
import { deleteSeveral } from "./bulkActions";
import { keyHint } from "@/lib/console/keys";
import { useContextMenu } from "./ContextMenu";
import { useConfirm } from "./ConfirmDialog";
import AddMenu from "./AddMenu";
import { useImportSongs, SONG_FILE, SONG_ACCEPT } from "./importSongs";
import { usePackages } from "./packages";
import { usePendingMedia } from "@/hooks/usePendingMedia";
import { songRow, mmss, mediaIcon, copyingRows } from "@/lib/console/libraryRows";
import CodecMark from "@/components/console/CodecMark";
import { isYouTubeRow, jobMeta, jobFraction } from "@/lib/youtubeLinks";
import { downloadToMedia, useYouTubeJobs } from "@/hooks/useYouTubeJobs";
import { findSongs, findMedia, findCopies } from "@/lib/console/rowSearch";
import { walkList, enterAgain } from "@/lib/console/listWalk";
import { importMediaFiles, importSummary, pickRepeats } from "@/lib/mediaImport";
import { useExportVideo } from "./ExportVideoDialog";
import { editsInWindow } from "@/lib/console/mediaEdit";
import { syncedSongsForMedia, playbackSummary } from "@/lib/console/videoSound";
import { takesCount, takesTip } from "@/lib/console/mediaTakes";
import PagesMeta, { PagesBar, RowBar } from "./PagesMeta";
import { useCopyingFiles } from "@/hooks/useCopyingFiles";
import { stageFromSong, stageFromMedia, stageFromAudioList, liveStageId, stageAsBed } from "@/lib/console/stage";
import { TabRow } from "./TabsPanel";
import { menuItem } from "@/lib/console/menuLabels";
import { MISSING_SAY } from "@/lib/console/sendBlock";
import { stageDragProps as dragProps } from "./dragGhost";
import { canGroup, foldersOf, folderOpen, visibleRows, folderCount } from "@/lib/console/libraryFolders";

// The picture a media row shows on hover: an image itself, a video's still
// (Media.thumbnail_url, src/lib/mediaPosterCapture.js) or a PDF's first page
// (src/lib/pdfPagesCapture.js); nothing else has one.
// A picture shows its small copy (tileUrl, owner 2026-10-23), the file until it is made.
const peekOf = (m) => (m.missing ? "" : m.type === "image" || m.type === "gif" ? tileUrl(m) : m.posterSyncing ? "" : m.type === "video" || m.type === "pdf" ? m.thumbnail_url || "" : "");
const PEEK_DELAY_MS = 350;
const PEEK_HANDOVER_MS = 120;
const PEEK_W = 240;

// Hovering a row of Imagens or Vídeos shows its picture beside the
// Biblioteca, so the rows stay one line. The card never takes the mouse.
// The first one waits a moment; once one shows, the next row's takes its
// place at once (as tooltips do, POL-05), and leaving the rows hides it.
function usePeek() {
    const [peek, setPeek] = useState(null);
    const timer = useRef(0);
    const shown = useRef(false);
    const hide = useCallback(() => { clearTimeout(timer.current); shown.current = false; setPeek(null); }, []);
    useEffect(() => {
        if (!peek) return undefined;
        const off = () => hide();
        window.addEventListener("mousedown", off, true);
        window.addEventListener("wheel", off, true);
        window.addEventListener("dragstart", off, true);
        window.addEventListener("keydown", off, true);
        return () => {
            window.removeEventListener("mousedown", off, true);
            window.removeEventListener("wheel", off, true);
            window.removeEventListener("dragstart", off, true);
            window.removeEventListener("keydown", off, true);
        };
    }, [peek, hide]);
    useEffect(() => () => clearTimeout(timer.current), []);
    // The same function at every render: MediaRow asks for it as a prop.
    const rowProps = useCallback((m) => {
        const src = peekOf(m);
        if (!src) return {};
        return {
            onMouseEnter: (e) => {
                const row = e.currentTarget.getBoundingClientRect();
                const panel = (e.currentTarget.closest(".kx-panel") || e.currentTarget).getBoundingClientRect();
                clearTimeout(timer.current);
                const show = () => { shown.current = true; setPeek({ src, row, panel }); };
                if (shown.current) show();
                else timer.current = setTimeout(show, PEEK_DELAY_MS);
            },
            onMouseLeave: () => {
                clearTimeout(timer.current);
                if (shown.current) timer.current = setTimeout(hide, PEEK_HANDOVER_MS);
            },
        };
    }, [hide]);
    return { peek, rowProps };
}

function MediaPeek({ peek }) {
    if (!peek) return null;
    const { row, panel } = peek;
    const h = Math.round(PEEK_W * 9 / 16);
    const gap = 8;
    // Beside the panel, on the side with room; level with the row.
    const right = panel.right + gap + PEEK_W <= window.innerWidth - gap;
    const left = right ? panel.right + gap : Math.max(gap, panel.left - gap - PEEK_W);
    const top = Math.min(Math.max(gap, row.top + row.height / 2 - h / 2), window.innerHeight - h - gap);
    return (
        <div className="media-peek" style={{ left, top, width: PEEK_W }} aria-hidden="true">
            <img src={peek.src} alt="" />
        </div>
    );
}

const MEDIA_LABEL = { video: "Vídeo", image: "Imagem", gif: "GIF", pdf: "Apresentação", powerpoint: "Apresentação", audio: "Áudio" };

// The library: Letras, Imagens, Vídeos and Avisos — the tabs the operator
// keeps (the (+) in the Biblioteca's header, Console.jsx and panelTabs.js;
// `tabs` is what shows). A click prepares the item in the Prévia; a
// double click sends it to air (onGo). The Avisos tab also holds the Aviso
// rápido and the Ferramentas where the panel beside the Prévia does not
// (`elsewhere`: what that panel shows now).
// dupIds: the songs that look repeated (shared/syncDuplicates.mjs), on a
// computer that syncs: "parece repetida" in the row, "Ver as repetidas…"
// in its menu (onDuplicates, Configurações › Sincronização).
// A song's row (Rodada G1, libraryRows.js): no glyph, the title on one
// line, under it the artist, the key and the length as songLine says
// (the header's (+) › Mostrar o artista / o tom / a duração) — and its
// flags as badges that the hover buttons replace.
// Folders (Rodada R, owner 2026-10-29, R4a = B / R4b = B; libraryFolders.js):
// `folders` = { group, open, onGroup, onOpen, categories } — the tabs grouped
// (layout.libGroup), each folder open or closed (layout.libFoldersOpen) and
// the church's Mídia categories. A search shows the flat list.
// A folder's header: a click, Enter or Space opens or closes it. It is never
// marked, never prepared; the rows under it are the list's rows as always.
function FolderHead({ folder, tab, open, onToggle }) {
    return (
        <div role="listitem" className="lib-folder-li">
            <button type="button" className="lib-folder kx-t" aria-expanded={open} title={folder.name} onClick={onToggle}>
                <span className="lib-folder-chev"><Icon name={open ? "chevron-down" : "chevron-right"} size={14} /></span>
                <span className="lib-folder-i"><Icon name="folder" size={14} /></span>
                <span className="lib-folder-n">{folder.name}</span>
                <span className="lib-folder-c kx-meta">{folderCount(tab, folder.rows.length)}</span>
            </button>
        </div>
    );
}

// The rows are drawn again only when something they show changed (React.memo,
// audit PERF-001: a slide, a volume step or a toast drew the whole library
// again, slides and all). So every prop is a row of the data, a word or a
// yes/no, and what a row does is asked of `acts` (a ref the Biblioteca writes
// at each render) as it is done, never of the render the row was drawn in.
const SongRow = React.memo(function SongRow(props) { return <RowGuard {...props} row={props.s}><SongBody {...props} /></RowGuard>; });
const MediaRow = React.memo(function MediaRow(props) { return <RowGuard {...props} row={props.m}><MediaBody {...props} /></RowGuard>; });

// A row whose data cannot be drawn is a plain one, its name and its right
// click (Excluir…), and the others stay as they are (DEZ-262, panelBoundary.js).
function RowGuard({ row, acts, className, state, marked, children }) {
    const title = typeof row.title === "string" && row.title ? row.title : "sem título";
    return (
        <PanelBoundary name={`a linha “${title}” (${row.id})`} resetOn={[row]}
            fallback={() => <Row className={className} title={title} state={`${state} ${marked ? "is-marked" : ""}`} item onClick={(e) => acts.current.click(row, e)} onContextMenu={(e) => acts.current.menu(row, e)} />}>
            {children}
        </PanelBoundary>
    );
}

function SongBody({ s, acts, state, marked, picking, className, playback, duplicate, syncing, showArtist, showKey, showLength, dbl, canEdit, canAdd }) {
    const r = songRow(s, { duplicate, syncing, showArtist, showKey, showLength, tagged: Boolean(state) });
    const meta = [playbackSummary(s), r.meta].filter(Boolean).join(" · ");
    return (
        <Row
            className={`${className} ${meta ? "" : "lib-line"}`}
            title={s.title}
            tip={[r.tip, playbackSummary(s), playback].filter(Boolean).join(" · ")}
            meta={meta}
            state={`${state} ${marked ? "is-marked" : ""}`}
            lead={picking ? <RowMark /> : null}
            onClick={(e) => acts.current.click(s, e)}
            onDoubleClick={dbl ? () => acts.current.go(s) : undefined}
            onContextMenu={(e) => acts.current.menu(s, e)}
            dragProps={dragProps(() => acts.current.stage(s), s.duration ? mmss(s.duration) : "", () => acts.current.many(s))}
            actions={<>
                <IconBtn name="star" small on={s.is_favorite} title={s.is_favorite ? "Tirar dos favoritos" : "Favoritar"} aria-label={`Favorita: ${s.title}`} onClick={(e) => { e.stopPropagation(); acts.current.fav(s); }} />
                {canEdit && <Btn onClick={(e) => { e.stopPropagation(); acts.current.edit(s); }} title="Abrir no editor de música" aria-label={`Editar ${s.title}`}><span className="kx-act-i"><Icon name="edit" /></span><span className="kx-act-l">Editar</span></Btn>}
                {canAdd && <Btn onClick={(e) => { e.stopPropagation(); acts.current.add(s); }} title="Adicionar à setlist" aria-label={`Adicionar ${s.title} à setlist`}><span className="kx-act-i"><Icon name="plus" /></span><span className="kx-act-l">Adicionar</span></Btn>}
            </>}
        >
            {r.badges.length > 0 && <span className="lib-badges">{r.badges.map((b) => <span key={b.id} className={`lib-badge ${b.warn ? "is-warn" : ""}`} title={b.label} aria-label={b.label} role="img"><Icon name={b.icon} size={12} /></span>)}</span>}
        </Row>
    );
}

// `songs`: the library (the lyrics that use the file); `job`: its download.
function MediaBody({ m, songs, job, acts, state, marked, picking, className, dbl, canEdit, canAdd, peekProps }) {
    const linked = syncedSongsForMedia(m, songs);
    const jobLine = jobMeta(job);
    return (
        <Row
            className={className}
            icon={mediaIcon(m)}
            title={m.title}
            tip={takesTip(m) ? `${m.title} · ${takesTip(m)}` : undefined}
            meta={jobLine ? jobLine : m.syncing ? `${MEDIA_LABEL[m.type] || m.type} · Baixando…` : m.missing ? MISSING_SAY : m.type === "pdf" || m.type === "powerpoint" ? <PagesMeta row={m} kind={m.type === "pdf" ? "PDF" : "PowerPoint"} /> : <>{[MEDIA_LABEL[m.type] || m.type, m.duration && mmss(m.duration), takesCount(m), linked.length === 1 ? `${playbackSummary(linked[0])} · ${linked[0].title || "Sem título"}` : linked.length > 1 ? `${linked.length} letras sincronizadas` : ""].filter(Boolean).join(" · ")}{m.type === "video" && <> <CodecMark row={m} /></>}</>}
            metaClass={job?.phase === "failed" || (!jobLine && m.missing && !m.syncing) ? "kx-warn" : ""}
            state={`${state} ${marked ? "is-marked" : ""}`}
            lead={picking ? <RowMark /> : null}
            onClick={(e) => acts.current.click(m, e)}
            onDoubleClick={dbl ? () => acts.current.go(m) : undefined}
            onContextMenu={(e) => acts.current.menu(m, e)}
            dragProps={dragProps(() => acts.current.stage(m), m.duration ? mmss(m.duration) : "", () => acts.current.many(m))}
            {...peekProps(m)}
            item
            actions={(m.type === "video" || canAdd || canEdit) && <>
                {m.type === "video" && <Btn onClick={(e) => { e.stopPropagation(); acts.current.toVideo(m); }} title="Pôr na prévia para as telas de vídeo" aria-label={`${m.title}: pôr na prévia para as telas de vídeo`}><span className="kx-act-i"><Icon name="tv" /></span><span className="kx-act-l">Telas de vídeo</span></Btn>}
                {canAdd && <Btn onClick={(e) => { e.stopPropagation(); acts.current.add(m); }} title="Adicionar à setlist" aria-label={`Adicionar ${m.title} à setlist`}><span className="kx-act-i"><Icon name="plus" /></span><span className="kx-act-l">Adicionar</span></Btn>}
                {canEdit && <Btn onClick={(e) => { e.stopPropagation(); acts.current.edit(m); }} title="Editar: o nome, o corte e a letra" aria-label={`Editar ${m.title}`}><span className="kx-act-i"><Icon name="edit" /></span><span className="kx-act-l">Editar</span></Btn>}
            </>}
        >{m.type === "pdf" && <PagesBar id={m.id} />}{jobFraction(job) != null && <RowBar value={jobFraction(job)} />}</Row>
    );
}

const NONE = [];
const NO_OPEN = {};
// The Biblioteca is songs and media only (owner 2026-11-09): the avisos and
// the Aviso rápido live in Painel › Avisos (AvisosTab.jsx).
export default function Library({ c, data, tab, setTab, tabs, onPrepare, onGo, onAddSong, onLyricsWeb, onEditSong, onEditMedia = null, onAddStage = null, onOpenMedia, dupIds = null, onDuplicates, songLine = {}, picking, setPicking, askText = null, addSlot = null, folders: fold = null }) {
    // A Mídia row the Setlist takes (never a PowerPoint: it cannot go on air).
    const canAdd = (m) => Boolean(onAddStage) && !m.missing && !m.syncing && m.type !== "powerpoint";
    const [q, setQ] = useState("");
    const [favOnly, setFavOnly] = useState(false);
    const { peek, rowProps } = usePeek();
    const acts = useRef(null); // what the rows do (SongRow, MediaRow)
    // The list follows a moment behind the field: typing never waits for it.
    const late = useDeferredValue(q);
    const ql = late.trim();
    const airId = liveStageId(c.cur);
    const prevId = c.prev?.id;
    const state = (id) => (id === airId ? "is-air" : id === prevId ? "is-prev" : "");

    // The playbacks the sync has not brought yet (a song row says "baixando").
    const pending = usePendingMedia();
    // Baixar para a Mídia: each row shows its own download (2026-10-27: only
    // the Mídia did, and whoever did not look there thought it had failed).
    const ytJobs = useYouTubeJobs();
    // The files this window is copying into the Mídia (a row each, Rodada H).
    const copying = useCopyingFiles();

    // "+ › Do computador": song files (cifra, ChordPro, texto, JSON exportado).
    const importSongFiles = useImportSongs();
    // The KERYX package (packages.js): "Exportar…" asks how (with the
    // files, a .keryx, or for songs only the lyrics, the JSON of always);
    // "+ › Abrir pacote do KERYX…" shows what one brings before it comes in.
    const { exportItems, openPackage } = usePackages();
    const menu = useContextMenu();
    // "Excluir…" in the menus asks first (ConfirmDialog.jsx).
    const confirm = useConfirm();
    // A song as an MP4 with its lyrics (owner 2026-11-11).
    const exportVideo = useExportVideo({ themeInUse: c.themeId, say: c.say });
    // A video or an audio: "Marcar os tempos com uma letra…" (owner 2026-11-10).
    const toggleFav = (s) => keryx.entities.Song.update(s.id, { is_favorite: !s.is_favorite }).catch((err) => c.say(err?.message || "Não foi possível."));
    // "+ › Do computador" in Mídia: videos, audio, images, PDF, PowerPoint.
    const importMedia = async (files) => {
        // What is already in the Mídia asks first (mediaRepeats.js).
        const { list, skipped } = await pickRepeats(files, data.media, confirm);
        if (!list.length) { if (skipped) c.say(importSummary({}, "", skipped)); return; }
        c.say(`Copiando ${list.length} ${list.length === 1 ? "arquivo" : "arquivos"}…`);
        c.say(importSummary(await importMediaFiles(list), " à Mídia", skipped));
    };
    // The media tabs (Imagens, Vídeos, and Áudios and Apresentações when the
    // (+) shows them): which Media types each lists (panelTabs.js).
    const shownIds = (tabs || []).map((t) => t.id);
    const mediaKinds = libMediaKinds(tab, shownIds);

    // What the tab on screen lists, after its search (and ☆), in order.
    const songsFor = (text) => findSongs(favOnly ? data.songs.filter((s) => s.is_favorite) : data.songs, text);
    const mediaFor = (text) => findMedia(data.media.filter((m) => mediaKinds.includes(m.type)), text);
    const songsShown = useMemo(() => (tab === "letras" ? songsFor(ql) : NONE), [tab, data.songs, favOnly, ql]); // eslint-disable-line react-hooks/exhaustive-deps
    const mediaKindsKey = (mediaKinds || []).join();
    const mediaShown = useMemo(() => (mediaKinds ? mediaFor(ql) : NONE), [mediaKindsKey, data.media, ql]); // eslint-disable-line react-hooks/exhaustive-deps
    const listRows = tab === "letras" ? songsShown : mediaKinds ? mediaShown : NONE;
    const allRows = tab === "letras" ? data.songs : mediaKinds ? data.media : NONE;

    // Folders: the tab's own mode, never while searching (no result hidden).
    const groupable = canGroup(tab) && Boolean(fold?.onGroup);
    const grouped = groupable && fold?.group?.[tab] === true;
    const openMap = fold?.open?.[tab] || NO_OPEN;
    const folders = useMemo(() => (grouped && !ql ? foldersOf(tab, listRows, fold?.categories) : null), [grouped, ql, tab, listRows, fold?.categories]);
    const toggleFolder = (f) => fold?.onOpen?.(tab, f.key, !folderOpen(openMap, f, folders.length));
    // The rows, in folders or not: `draw` makes one row.
    const listOf = (rows, draw) => (!folders ? rows.map(draw) : folders.map((f) => {
        const open = folderOpen(openMap, f, folders.length);
        return (
            <React.Fragment key={f.key}>
                <FolderHead folder={f} tab={tab} open={open} onToggle={() => toggleFolder(f)} />
                {open && f.rows.map(draw)}
            </React.Fragment>
        );
    }));
    const inFolder = folders ? "in-folder" : "";

    // Selecting several (multiSelect.js, owner 2026-10-21): Ctrl/Shift +
    // click and the row menu's "Selecionar vários" mark; a plain click still
    // prepares (M1 = A). The header's button shows only while it is on
    // (owner 2026-10-28, I3 = A: autoPick). One tab at a time: changing tab
    // clears it.
    // The order is what is on screen: rows in closed folders are out, so a
    // Shift range and Selecionar todos take only what the operator sees.
    const order = useMemo(() => (folders ? visibleRows(folders, openMap) : listRows).map((r) => r.id), [folders, openMap, listRows]);
    const existing = useMemo(() => allRows.map((r) => r.id), [allRows]);
    const ms = useMultiSelect({ order, existing, mode: "air", picking, onPicking: setPicking, autoPick: true });
    const clearSel = ms.clear;
    useEffect(() => { clearSel(); }, [tab, clearSel]);
    const picked = pickedOf(ms.sel, listRows);
    // Excluir, for one row or the marked ones (bulkActions.js: one question,
    // the setlists that use them warned and their items taken out).
    const removeRows = (rows) => {
        const spec = tab === "letras" ? { entity: "Song", kind: "song" }
            : { entity: "Media", kind: "media", nameOf: (m) => m.title || "sem título", text: rows.length === 1 ? "O arquivo continua na pasta de mídia do computador." : "Os arquivos continuam na pasta de mídia do computador." };
        return deleteSeveral({ confirm, say: c.say, rows, ...spec }).catch((err) => c.say(err?.message || "Não foi possível excluir."));
    };
    // The right click on a marked row, with several marked: it acts on all.
    const rowMenu = (id, single) => (e) => {
        if (picked.length > 1 && ms.has(id)) {
            menu(e, { title: selectionCount(picked.length, { feminine: tab === "letras" }), items: [
                menuItem("exportar", { label: `Exportar ${picked.length}…`, onSelect: () => exportRows(picked) }),
                menuItem("excluir", { label: `Excluir ${picked.length}…`, kbd: keyHint("delete"), onSelect: () => removeRows(picked) }),
                { label: "Limpar a seleção", icon: "x", onSelect: ms.clear },
            ] });
            return;
        }
        single(e);
    };
    const listBox = useRef(null);
    const listKeys = ms.keysFor(listBox, (e) => ms.keyDown(e, { onDelete: () => removeRows(picked) }));
    const exportRows = (rows) => exportItems(tab === "letras" ? "songs" : "media", rows);
    const openItem = menuItem("abrirPacote", { onClick: () => openPackage() });
    const stageOfRow = tab === "letras" ? (s) => stageFromSong(s, {}, data.themes) : (m) => stageFromMedia(m, { songs: data.songs, themes: data.themes });
    // The right click of one row.
    const songMenu = (s) => rowMenu(s.id, (e) => menu(e, { title: s.title, items: [
        menuItem("porNaPrevia", { onSelect: () => onPrepare(stageOfRow(s)) }),
        onAddSong && menuItem("adicionarSetlist", { onSelect: () => onAddSong(s) }),
        onEditSong && menuItem("editar", { label: "Editar letra", onSelect: () => onEditSong(s.id) }),
        onEditSong && { label: "Sincronizar", icon: "clock", onSelect: () => onEditSong(s.id, { sync: true }) },
        menuItem("exportarVideo", { title: exportVideo.block(s) || undefined, onSelect: () => exportVideo.open(s) }),
        menuItem(s.is_favorite ? "tirarDosFavoritos" : "favoritar", { onSelect: () => toggleFav(s) }),
        dupIds?.has(s.id) && onDuplicates && { label: "Ver as repetidas…", icon: "copy", onSelect: onDuplicates },
        menuItem("selecionarVarios", { onSelect: () => ms.pickFrom(s.id) }),
        menuItem("exportar", { onSelect: () => exportRows([s]) }),
        menuItem("excluir", { onSelect: () => removeRows([s]) }),
        onGo && menuItem("enviarAoAr", { air: true, onSelect: () => onGo(stageOfRow(s)) }),
    ] }));
    const mediaMenu = (m) => rowMenu(m.id, (e) => menu(e, { title: m.title, items: [
        menuItem("porNaPrevia", { onSelect: () => onPrepare(stageOfRow(m)) }),
        m.type === "video" && { label: "Pôr na prévia para as telas de vídeo", icon: "tv", onSelect: () => onPrepare(stageFromMedia(m, { toVideo: true })) },
        // Só o som, and Esc leaves it playing (owner 2026-12-01).
        onGo && !m.missing && !m.syncing && stageAsBed(m) && menuItem("fundoMusical", { onSelect: () => onGo(stageAsBed(m)) }),
        canAdd(m) && menuItem("adicionarSetlist", { onSelect: () => onAddStage(stageOfRow(m)) }),
        // On a file that is gone, with it chosen: Localizar… is there.
        onOpenMedia && { label: "Abrir a Mídia", icon: "media", onSelect: () => onOpenMedia(m.missing ? `select:${m.id}` : null) },
        // A video or an audio: Editar vídeo, its one window (name, cut, lyric;
        // owner 2026-12-07). A picture or a PDF: the Mídia with it chosen.
        onEditMedia && editsInWindow(m) ? menuItem("editar", { onSelect: () => onEditMedia(m.id) })
            : onOpenMedia && menuItem("editar", { onSelect: () => onOpenMedia(`select:${m.id}`) }),
        isYouTubeRow(m) && menuItem("baixarParaMidia", { onSelect: () => downloadToMedia(m, { askText, say: c.say }) }),
        menuItem("selecionarVarios", { onSelect: () => ms.pickFrom(m.id) }),
        menuItem("exportar", { onSelect: () => exportRows([m]) }),
        menuItem("excluir", { onSelect: () => removeRows([m]) }),
        onGo && menuItem("enviarAoAr", { air: true, onSelect: () => onGo(stageOfRow(m)) }),
    ] }));
    // The search and the list from the keyboard (listWalk.js, mark 14 = A).
    const search = useRef(null);
    const entered = useRef(null); // the row the key before this one prepared
    const looking = useRef(false); // in the list by ↓ from the search, no Enter yet
    // The rows on screen, and the folders' headers among them.
    const walkable = () => [...(listBox.current?.querySelectorAll(".kx-row:not(.is-copying), .lib-folder") || [])];
    const walk = (e, at, rows) => {
        const to = walkList(e, at, rows.length, { looking: looking.current });
        if (to === null) return;
        e.preventDefault();
        e.stopPropagation();
        looking.current = to >= 0 && (at < 0 || looking.current);
        (to < 0 ? search.current : rows[to])?.focus();
    };
    const firstOf = (text) => (tab === "letras" ? songsFor(text) : mediaKinds ? mediaFor(text) : NONE)[0];
    const searchKey = (e) => {
        if (e.key !== "Enter") { walk(e, -1, walkable()); return; }
        // What is typed now: the list follows a moment behind. It is only
        // prepared; the focus leaves the field, so the next Enter sends it.
        const row = q.trim() && !e.repeat && !e.nativeEvent.isComposing && !e.ctrlKey && !e.shiftKey && !e.altKey && !e.metaKey ? firstOf(q) : null;
        if (!row) return;
        e.preventDefault();
        e.stopPropagation();
        e.currentTarget.blur();
        if (listBox.current) listBox.current.scrollTop = 0;
        onPrepare(stageOfRow(row)); // the marks of a selection stay
    };
    // A row in focus (Tab, ↓), never one of its buttons (but for Esc).
    const listWalk = (e) => {
        const rows = walkable();
        const at = rows.indexOf(e.key === "Escape" ? e.target.closest(".kx-row, .lib-folder") : e.target);
        if (at >= 0) walk(e, at, rows);
        if (!e.defaultPrevented) listKeys(e);
    };
    const inPrev = (row) => Boolean(prevId) && (prevId === stageOfRow(row)?.id || (tab !== "letras" && syncedSongsForMedia(row, data.songs).some((s) => prevId === `song:${s.id}`)));
    // What the rows do, always this render's (they keep only the ref).
    acts.current = {
        stage: stageOfRow,
        // A selection click marks (and prepares nothing); a plain one clears
        // what was marked and prepares, as always.
        click: (row, e) => {
            looking.current = false;
            if (ms.click(row.id, e) || e?.repeat) return;
            const sends = enterAgain(e, { id: row.id, last: entered.current, inPrev: inPrev(row) });
            entered.current = e?.type === "keydown" && !sends ? row.id : null;
            if (sends && onGo) onGo(c.prev); else onPrepare(stageOfRow(row));
        },
        go: (row) => { if (!ms.picking) onGo(stageOfRow(row)); },
        menu: (row, e) => (tab === "letras" ? songMenu : mediaMenu)(row)(e),
        // Dragging a marked row with others marked takes them all (Rodada O2).
        many: (row) => (picked.length > 1 && ms.has(row.id) ? picked.map(stageOfRow) : null),
        fav: toggleFav,
        edit: (row) => (tab === "letras" ? onEditSong : onEditMedia)(row.id),
        add: (row) => (tab === "letras" ? onAddSong(row) : onAddStage(stageOfRow(row))),
        toVideo: (m) => onPrepare(stageFromMedia(m, { toVideo: true })),
    };
    const dbl = Boolean(onGo) && dblSends();
    // The file each song names, for its tooltip.
    const mediaTitles = useMemo(() => new Map([...data.media].reverse().map((m) => [m.file_url, m.title])), [data.media]);
    const addItems = tab === "letras"
        ? [
            menuItem("novaMusica", { onClick: () => onEditSong?.("new") }),
            menuItem("doComputador", { accept: SONG_ACCEPT, onFiles: importSongFiles }),
            { label: "Uma pasta inteira…", icon: "folder", accept: SONG_ACCEPT, directory: true, onFiles: (files) => importSongFiles(files.filter((f) => SONG_FILE.test(f.name))) },
            { label: "Na internet…", icon: "external", onClick: () => onLyricsWeb?.() },
            openItem,
            menuItem("exportar", { label: "Exportar todas…", disabled: !data.songs.length, onClick: () => exportItems("songs", data.songs) }),
        ]
        : tab === "imagens"
            ? [
                menuItem("doComputador", { accept: shownIds.includes("apresentacoes") ? "image/*,.gif" : "image/*,.gif,.pdf,.ppt,.pptx", onFiles: importMedia }),
                openItem,
            ]
        : tab === "audios"
            ? [
                menuItem("doComputador", { accept: "audio/*", onFiles: importMedia }),
                { label: "Uma pasta inteira…", icon: "folder", accept: "audio/*", directory: true, onFiles: (files) => importMedia(files.filter((f) => f.type.startsWith("audio/") || /\.(mp3|wav|m4a|aac|ogg|flac|wma)$/i.test(f.name))) },
                openItem,
            ]
        : tab === "apresentacoes"
            ? [
                menuItem("doComputador", { accept: ".pdf,.ppt,.pptx", onFiles: importMedia }),
                openItem,
            ]
        : tab === "videos"
            ? [
                menuItem("doComputador", { accept: shownIds.includes("audios") ? "video/*" : "video/*,audio/*", onFiles: importMedia }),
                menuItem("youtube", { onClick: () => onOpenMedia?.("youtube") }),
                openItem,
            ]
            : [openItem];

    return (
        <>
            {/* The + lives in the panel's header, with every module's (owner
                2026-10-28, I2 = A): the header's slot, a portal. */}
            {addSlot && createPortal(<AddMenu small title={tab === "letras" ? "Adicionar letra" : "Adicionar mídia"} items={addItems} />, addSlot)}
            <TabRow tabs={tabs} active={tab} onPick={setTab} />

            <div className="searchrow">
                <Field inputRef={search} value={q} onChange={setQ} placeholder="Buscar…" onKeyDown={searchKey} inputProps={{ onFocus: () => { looking.current = false; } }} />
                {tab === "letras" && <IconBtn name="star" on={favOnly} title={favOnly ? "Mostrar todas" : "Só favoritas"} aria-label="Só favoritas" onClick={() => setFavOnly((f) => !f)} />}
                {groupable && <IconBtn name="folder" on={grouped} className={grouped && ql ? "is-dim" : ""} title={grouped ? (ql ? "Em pastas · a busca mostra a lista inteira" : "Mostrar sem pastas") : "Agrupar em pastas"} aria-label="Agrupar em pastas" onClick={() => fold.onGroup(tab, !grouped)} />}
            </div>

            {tab === "letras" && (() => {
                const songs = songsShown;
                return (
                    <div ref={listBox} className="kx-acts-list lib-list" role="list" style={{ overflow: "auto", flex: 1 }} onKeyDown={listWalk}>
                        {!songs.length && data.loaded?.songs !== false && <Empty icon="music" title={ql ? `Nenhuma letra com "${late}"` : "Nenhuma letra"}>{ql ? "Busque por título, artista ou trecho." : "Importe pelo + ou comece uma letra."}
                            <span className="lib-empty-actions">
                                {onEditSong && !ql && <Btn small kind="outline" onClick={() => onEditSong("new")}>Nova letra</Btn>}
                                {onLyricsWeb && <Btn small onClick={() => onLyricsWeb()}>Buscar na internet</Btn>}
                            </span></Empty>}
                        {listOf(songs, (s) => (
                            <SongRow key={s.id} s={s} acts={acts} className={inFolder} state={state(`song:${s.id}`)} marked={ms.has(s.id)} picking={ms.picking}
                                playback={(s.audio_url && mediaTitles.get(s.audio_url)) || ""} duplicate={Boolean(dupIds?.has(s.id))} syncing={Boolean(s.audio_url && pending.has(s.audio_url))}
                                showArtist={songLine.artist === true} showKey={songLine.key !== false} showLength={songLine.length !== false}
                                dbl={dbl} canEdit={Boolean(onEditSong)} canAdd={Boolean(onAddSong)} />
                        ))}
                    </div>
                );
            })()}

            {mediaKinds && (() => {
                const media = mediaShown;
                // A file being copied is a row "Copiando o arquivo…" until its
                // Media row arrives and takes its place.
                const copies = copyingRows(findCopies(copying, ql), data.media, { kinds: mediaKinds });
                const audios = media.filter((m) => m.type === "audio" && !m.missing);
                const mediaRow = (m) => {
                    const linked = syncedSongsForMedia(m, data.songs);
                    const songAir = linked.some((song) => airId === `song:${song.id}`);
                    const songPrev = linked.some((song) => prevId === `song:${song.id}`);
                    return (
                        <MediaRow key={m.id} m={m} songs={data.songs} job={ytJobs.get(m.id)} acts={acts} className={inFolder}
                            state={songAir || c.cur?.audio?.id === m.id ? "is-air" : state(`media:${m.id}`) || (songPrev ? "is-prev" : "")}
                            marked={ms.has(m.id)} picking={ms.picking} dbl={dbl} canEdit={Boolean(onEditMedia) && editsInWindow(m)} canAdd={canAdd(m)} peekProps={rowProps} />
                    );
                };
                return (
                    <>
                        <div className="listhead"><span className="kx-section">Arquivos <span className="kx-count">· {media.length}</span></span></div>
                        {audios.length > 1 && (
                            <div className="listhead"><span className="kx-section">Áudios <span className="kx-count">· {audios.length}</span></span><span style={{ flex: 1 }} /><Btn small onClick={() => onPrepare(stageFromAudioList(audios))} title="Preparar uma sequência no canal de áudio, sem as letras">Só áudio · todos</Btn></div>
                        )}
                        <div ref={listBox} className="kx-acts-list lib-list" role="list" style={{ overflow: "auto", flex: 1 }} onKeyDown={listWalk}>
                            {copies.map((p) => <Row key={p.key} className="is-copying" icon={mediaIcon(p)} title={p.title} meta={[p.type === "pdf" ? "PDF" : MEDIA_LABEL[p.type], p.meta].filter(Boolean).join(" · ")} item><RowBar /></Row>)}
                            {!media.length && !copies.length && data.loaded?.media !== false && <Empty icon={{ imagens: "image", audios: "volume", apresentacoes: "presentation" }[tab] || "film"} title={ql ? `Nada com "${late}"` : { imagens: "Nenhuma imagem", audios: "Nenhum áudio", apresentacoes: "Nenhuma apresentação" }[tab] || "Nenhum vídeo"}>{ql ? "Tente outro nome." : "Adicione arquivos pelo +."}
                                {onOpenMedia && <span className="lib-empty-actions"><Btn small onClick={() => onOpenMedia()}>Abrir Mídia</Btn></span>}</Empty>}
                            {listOf(media, mediaRow)}
                        </div>
                    </>
                );
            })()}

            <SelBar count={picked.length} total={order.length} onAll={ms.all} feminine={tab === "letras"} onClear={ms.clear}>
                <Btn small onClick={() => exportRows(picked)} title="Exportar num pacote do KERYX, com os arquivos que usam">Exportar…</Btn>
                <Btn small onClick={() => removeRows(picked)} title={`Excluir · ${keyHint("delete")}`}>Excluir…</Btn>
            </SelBar>
            {mediaKinds && <MediaPeek peek={peek} />}
            {exportVideo.dialog}
        </>
    );
}
