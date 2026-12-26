import React, { useEffect, useMemo, useRef, useState } from "react";
import { unsavedQuestion } from "@/lib/console/confirm";
import { keryx } from "@/api/keryxClient";
import Icon from "./Icon";
import { Panel, Btn, WinBar, Empty, useUnloadGuard } from "./kx";
import SyncView from "./SyncView";
import SongPickDialog from "./SongPickDialog";
import { CfgGroup } from "./settings/parts";
import { useConfirm } from "./ConfirmDialog";
import { useContextMenu } from "./ContextMenu";
import { usePrefs } from "@/hooks/useUser";
import { labelOf } from "@/lib/console/menuLabels";
import { downloadToMedia } from "@/hooks/useYouTubeJobs";
import { mediaCategoryOf, managedMediaCategories } from "@/lib/console/mediaCategories";
import { mediaInfoPatch, cleanSourceUrl, TITLE_MAX, DESCRIPTION_MAX } from "@/lib/console/mediaInfo";
import { songsUsing } from "@/lib/console/songPick";
import { syncInputFor, marksRevision } from "@/lib/console/songMarks";
import { overLyricsWords } from "@/lib/console/slideText";
import TakesList from "./MediaTakes";
import { canHaveTakes, takesSummary, filesOfMedia } from "@/lib/console/mediaTakes";
import { songRevision, saveSongOver } from "@/lib/console/songRevision";
import { changedFields } from "@/lib/console/rowSave";
import { cutsHere, editorTitle, savedWord, linkedSong, cutFor, cutPatch, mediaRevision, mediaChanges, fileQuestion, timelineStamp } from "@/lib/console/mediaEdit";

const same = (a, b) => String(a) === String(b);
const mmss = (s) => { s = Math.max(0, Math.round(s || 0)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
const bytes = (n) => (n >= 1e9 ? `${(n / 1e9).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} GB` : n >= 1e6 ? `${Math.round(n / 1e6)} MB` : n > 0 ? `${Math.max(1, Math.round(n / 1e3))} KB` : "");
const infoOf = (row) => ({ title: row.title || "", description: row.description || "", source_url: row.source_url || "", category: mediaCategoryOf(row) });
// What Salvar writes on the Media row for the Informações, or {}.
const infoPatch = (row, info) => ({ ...(mediaInfoPatch(row, info) || {}), ...(info.category && info.category !== mediaCategoryOf(row) ? { category: info.category } : {}) });

// Editar vídeo / Editar áudio (owner 2026-12-07, mockup "Editar vídeo · uma
// janela só", E1–E4 = A): the ONE window for a video or an audio of the
// Mídia, what its right click's Editar opens from the Biblioteca, the Mídia,
// the Setlist and Planejar o culto. The timeline on the left (SyncView,
// hosted); on the right three groups — Informações (name, category,
// description, the link it came from), Corte (Início, Fim, fade) and Letra
// (none: "o vídeo toca como está"; or a song of the Biblioteca whose slides
// are marked right here). ONE Salvar (Ctrl+S) writes the file's information
// and cut and, with a lyric, its marks on the song (songMarks.js marksPatch),
// the same cut (E3: a video has one Início and Fim; the song follows them,
// so its Fim takes the lyrics off too) and the file as that song's video or
// playback. Linking, swapping or taking a lyric off is part of the draft:
// nothing is written before Salvar. A YouTube link gets only its information
// (it is not cut nor synced until it is downloaded).
export default function MediaEditor({ c, id, songId = null, media = [], songs = [], onClose, escRef, active = true, onSongSaved = null, onOpenSong = null, onFront = null, askText = null }) {
    const row = media.find((m) => same(m.id, id)) || null;
    if (!row) return <Gone onClose={onClose} escRef={escRef} />;
    const common = { c, row, media, onClose, escRef, active };
    return cutsHere(row)
        ? <FileEditor key={row.id} {...common} songs={songs} wanted={songId} onSongSaved={onSongSaved} onOpenSong={onOpenSong} onFront={onFront} />
        : <LinkEditor key={row.id} {...common} askText={askText} />;
}

function Gone({ onClose, escRef }) {
    if (escRef) escRef.current = (mode) => onClose(mode === "all");
    return (
        <>
            <WinBar title="Editar vídeo" />
            <div className="win-body"><Panel noHead><Empty icon="media" title="Arquivo não encontrado">Ele saiu da Mídia.</Empty></Panel></div>
        </>
    );
}

// Informações: the same fields as the Mídia's side panel, as a draft here
// (Salvar keeps them).
function InfoGroup({ row, info, setInfo, cats, fromSong = false }) {
    const set = (k) => (e) => { const v = e.target.value; setInfo((d) => ({ ...d, [k]: v })); };
    const bad = Boolean(info.source_url.trim()) && cleanSourceUrl(info.source_url) === null;
    const kind = row.type === "audio" ? "Áudio" : /youtu\.?be/.test(String(row.file_url || "")) ? "YouTube" : "Vídeo";
    return (
        <CfgGroup id={fromSong ? "sync.file.info" : "mediaedit.info"} defaultOpen={!fromSong} title="Informações" summary={[info.title.trim() || row.title, info.category].filter(Boolean).join(" · ")}>
            <div className="me-info">
                <label className="k" htmlFor={`me-t-${row.id}`}>Nome</label>
                <input id={`me-t-${row.id}`} className="kx-input" value={info.title} maxLength={TITLE_MAX} onChange={set("title")} />
                <label className="k" htmlFor={`me-c-${row.id}`}>Categoria</label>
                <select id={`me-c-${row.id}`} className="pl-pick" value={info.category} onChange={set("category")}>
                    {!cats.includes(info.category) && <option value={info.category}>{info.category}</option>}
                    {cats.map((k) => <option key={k} value={k}>{k}</option>)}
                </select>
                <span className="k">Arquivo</span>
                <span className="me-file">{[kind, row.duration > 0 && mmss(row.duration), bytes(row.size)].filter(Boolean).join(" · ")}</span>
                <label className="k" htmlFor={`me-d-${row.id}`}>Descrição</label>
                <textarea id={`me-d-${row.id}`} className="kx-input" rows={2} value={info.description} maxLength={DESCRIPTION_MAX} placeholder="Uma observação: quem, quando, para quê. A busca da Mídia acha por estas palavras." onChange={set("description")} />
                {Boolean(row.source_url) && cutsHere(row) && (
                    <>
                        <label className="k" htmlFor={`me-s-${row.id}`}>Link de origem</label>
                        <input id={`me-s-${row.id}`} className={`kx-input ${bad ? "is-bad" : ""}`} value={info.source_url} placeholder="https://youtu.be/…" spellCheck={false} onChange={set("source_url")} aria-invalid={bad || undefined} />
                        {bad && <span className="kx-meta kx-warn me-wide">Não é um link (comece com https://). O link fica como estava.</span>}
                    </>
                )}
            </div>
        </CfgGroup>
    );
}

function FileEditor({ c, row: initialRow, media, songs, wanted, onClose, escRef, active, onSongSaved, onOpenSong, onFront }) {
    const ask = useConfirm();
    const menu = useContextMenu();
    const storedCats = usePrefs().media_categories;
    const cats = useMemo(() => managedMediaCategories(storedCats, media), [storedCats, media]);
    const [row, setRow] = useState(initialRow);
    // The file the page opened on: Trocar… changes `row`, never this one.
    const [openedOn, setOpenedOn] = useState(initialRow.file_url);
    const what = row.type === "audio" ? "áudio" : "vídeo";
    const [info, setInfo] = useState(() => infoOf(row));
    const [linkId, setLinkId] = useState(() => linkedSong(row, songs, wanted)?.id ?? null);
    // The songs that stop using the file at Salvar (Tirar a letra, Trocar a letra…).
    const [removed, setRemoved] = useState(() => new Set());
    // The cut the page opened with (the file's; a lyric's own when the file had none).
    const [cut0, setCut0] = useState(() => { const { adopted: _a, ...cut } = cutFor(row, linkedSong(row, songs, wanted)); return cut; });
    const fromSong = useRef(Boolean(wanted)).current;
    const [rev, setRev] = useState(0);
    const [picking, setPicking] = useState(false);
    const peek = useRef(null); // the page's state now (SyncView fills it)
    const inner = useRef(null);
    const saving = useRef(false);
    const song = linkId ? songs.find((s) => same(s.id, linkId)) || null : null;
    const using = songsUsing(row, songs).filter((s) => !removed.has(String(s.id)));
    const others = using.filter((s) => !same(s.id, linkId));

    // The page's input for the lyric linked, as it was when it was linked
    // (or read again): the song changing elsewhere never moves a draft.
    const input = useMemo(
        () => (song ? { props: syncInputFor(song, { duration: row.duration || null, media: row.file_url }), song, seen: songRevision(song), rev: marksRevision(song) } : null),
        [linkId, rev, Boolean(song)], // eslint-disable-line react-hooks/exhaustive-deps
    );
    // The row as the Mídia has it now, and every file of it: a lyric on any of
    // its versions already uses this media (mediaTakes.js).
    const liveRow = media.find((m) => same(m.id, row.id)) || row;
    const files = filesOfMedia(liveRow);
    const linkDirty = Boolean(song && !files.includes(song.audio_url)) || removed.size > 0;
    const hostDirty = Object.keys(infoPatch(row, info)).length > 0 || linkDirty || Object.keys(cutPatch(row, cut0)).length > 0;
    const pageNow = () => peek.current?.() || {};
    // Versões (mediaTakes.js): the list works on the row as the Mídia has it now
    // and saves at once, as in the Mídia's side panel. Which file is the row's
    // (a new default, the default located or taken out) changes only with
    // nothing unsaved here, and then the page opens on that file.
    const fileGuard = () => (pageNow().dirty || hostDirty ? "Salve ou descarte as mudanças antes de trocar o arquivo desta mídia." : "");
    const fileMoved = (next) => {
        setRow(next);
        setOpenedOn(next.file_url);
        setInfo(infoOf(next));
        const { adopted: _a, ...cut } = cutFor(next, song);
        setCut0(cut);
        setRev((r) => r + 1);
    };

    // The song saved elsewhere (the Editor de música opened from here, another
    // computer) while nothing here changed: read it again. Sent on air is not
    // changed: the page (and the media playing in it) stays as it is.
    const songRev = useMemo(() => songRevision(song), [song]);
    useEffect(() => {
        if (!input || songRev === input.seen || pageNow().dirty || hostDirty) return;
        const { adopted: _a, ...cut } = cutFor(row, song);
        setCut0(cut);
        setRev((r) => r + 1);
    }, [songRev, active]); // eslint-disable-line react-hooks/exhaustive-deps

    // Another lyric in the window (or none). The cut made here stays, still
    // as set here (`cameEnd`, SyncView); a file
    // with no cut takes the one the song had.
    const swapTo = async (nextId, keepOld = false) => {
        const now = pageNow();
        if (song && now.marksDirty && !(await ask({ title: "Trocar a letra?", text: `As marcas de "${song.title || "Música"}" mudadas aqui ainda não foram salvas e se perdem.`, ok: "Trocar", danger: true }))) return;
        let cut = peek.current ? { start: now.start ?? null, end: now.end ?? null, endFade: now.endFade ?? null, cameEnd: now.cameEnd } : cut0;
        const next = nextId ? songs.find((s) => same(s.id, nextId)) || null : null;
        if (next && cut.start === null && cut.end === null) {
            const had = cutFor({ ...row, start_at: null, end_at: null, end_fade: null }, next);
            if (had.adopted) { cut = { start: had.start, end: had.end, endFade: had.endFade }; c.say(`O Início e o Fim de "${next.title || "Música"}" vieram junto.`); }
        }
        now.clearDraft?.();
        setCut0(cut);
        setRemoved((prev) => {
            const out = new Set(prev);
            if (nextId) out.delete(String(nextId));
            if (linkId && !keepOld && !same(linkId, nextId)) out.add(String(linkId));
            return out;
        });
        setLinkId(nextId || null);
        setRev((r) => r + 1);
        onFront?.(nextId || null);
    };
    const pick = async (s) => {
        setPicking(false);
        if (!s || same(s.id, linkId)) return;
        const uses = files.includes(s.audio_url) && !removed.has(String(s.id));
        if (!uses && s.audio_url && !(await ask({ title: `Trocar o vídeo ou playback de "${s.title || "Música"}"?`, text: `Ela passa a usar "${row.title || "este arquivo"}". As marcas ficam, para você conferir.`, ok: "Trocar" }))) return;
        swapTo(s.id, uses);
    };
    const openInEditor = () => {
        if (pageNow().dirty || hostDirty) { c.say("Salve ou descarte as mudanças antes de abrir o Editor de música."); return; }
        onOpenSong?.(linkId);
    };
    const letraMenu = (e) => menu(e, { title: song.title || "Música", items: [
        ...others.map((s) => ({ label: s.title || "Sem título", icon: "music", title: "Também usa este arquivo: ver a letra dela", onSelect: () => swapTo(s.id, true) })),
        others.length > 0 && "sep",
        { label: "Trocar a letra…", icon: "music", title: "Outra música no lugar desta: esta deixa de usar o arquivo", onSelect: () => setPicking(true) },
        { label: `Tirar a letra deste ${what}`, icon: "x", title: "A música deixa de usar este arquivo; as marcas ficam nela", onSelect: () => swapTo(others[0]?.id || null) },
        onOpenSong && "sep",
        onOpenSong && { label: "Abrir no Editor de música", icon: "edit", onSelect: openInEditor },
    ].filter(Boolean) });

    // Salvar: the file first, then the songs that left, then the lyric linked.
    const save = async (marks, extra, cut, all = false) => {
        if (saving.current) return;
        saving.current = true;
        try {
            // Each row read again: the file renamed or a song deleted elsewhere
            // no longer refuses the save (mediaEdit.js mediaChanges).
            let agreed = false;
            const changesOver = (fresh) => mediaChanges({
                row, info: infoPatch(row, info), cut, marks, extra, others,
                removed: [...removed].filter((sid) => !same(sid, linkId)),
                linked: fresh && { opened: input.song, fresh },
                read: { media: (mid) => keryx.entities.Media.get(mid), song: (sid) => keryx.entities.Song.get(sid) },
                overwrite: async (file, clash) => agreed || (agreed = await ask(fileQuestion(file, clash))),
            });
            const saved = await saveSongOver({
                opened: input?.rev,
                rev: marksRevision,
                read: async () => (song ? keryx.entities.Song.get(song.id) : null),
                overwrite: (fresh) => ask({ title: "A música mudou em outro lugar", text: extra?.lyrics !== undefined && fresh.lyrics !== input.song.lyrics ? overLyricsWords(fresh.title) : `"${fresh.title || "Música"}" foi salva em outra janela ou computador depois que você abriu esta. Salvar as marcas daqui por cima?`, ok: "Salvar por cima", danger: true }),
                changes: changesOver,
                write: (rows) => keryx.entities.Media.saveTimeline(rows),
            });
            if (!saved) return;
            const current = saved.find((entry) => entry.entity === "Song" && same(entry.data.id, linkId));
            if (current) onSongSaved?.(current.data);
            c.say(savedWord(row));
            onClose(all);
            return true;
        } catch (err) { c.say(err?.message || "Não foi possível salvar."); }
        finally { saving.current = false; }
    };

    // Esc closes the lyric picker first; the rest is the page's.
    if (escRef) escRef.current = (mode) => { if (mode === "esc" && picking) { setPicking(false); return undefined; } return inner.current?.(mode); };

    const infoDraft = useMemo(() => ({ info, was: mediaRevision(row) }), [info, row]);
    const host = {
        recoveryId: `timeline:media:${initialRow.id}:${linkId || ""}`,
        stamp: timelineStamp(openedOn, input?.rev),
        infoDraft,
        // The row as the draft saw it comes back too: Salvar asks when the
        // same field was changed elsewhere since (fileOver).
        restoreInfo: (d) => { setInfo(d.info); setRow((r) => ({ ...r, ...d.was })); },
        title: song ? labelOf("marcarTempos") : editorTitle(row),
        song,
        // Linked here to this file, its marks are still of the one it had.
        marksOf: song && !files.includes(song.audio_url) ? song.audio_url || "" : "",
        chooseMedia: Boolean(song),
        onPickFile: (next) => {
            if (Object.keys(infoPatch(row, info)).length || removed.size || Object.keys(cutPatch(row, pageNow())).length) {
                c.say("Salve ou descarte as alterações do arquivo antes de trocá-lo.");
                return false;
            }
            setRow(next);
            setInfo(infoOf(next));
            setCut0(cutFor(next, song));
            return true;
        },
        sub: info.title.trim() || row.title || "Arquivo",
        dirty: hostDirty,
        peek,
        info: <InfoGroup fromSong={fromSong} row={row} info={info} setInfo={setInfo} cats={cats} />,
        versions: canHaveTakes(liveRow) && !fromSong ? (
            <CfgGroup id="mediaedit.versoes" defaultOpen={false} title="Versões" summary={takesSummary(liveRow)}>
                <div className="me-takes"><TakesList m={liveRow} say={c.say} guard={fileGuard} onFile={fileMoved} /></div>
            </CfgGroup>
        ) : null,
        letraHead: song ? <Btn small kind="outline" onClick={letraMenu} aria-haspopup="menu" title="A letra que anda com este arquivo · trocar, tirar ou abrir no editor">{song.title || "Sem título"}<Icon name="chevron-down" size={12} /></Btn> : null,
        letraEmpty: (
            <div className="me-empty">
                <span className="kx-meta">Sem letra: o {what} toca como está. Ligue uma música da Biblioteca para a letra andar sozinha no tempo deste arquivo.</span>
                <div><Btn small kind="outline" onClick={() => setPicking(true)}><Icon name="music" />{labelOf("marcarTempos")} com uma letra…</Btn></div>
            </div>
        ),
    };
    const props = input ? { ...input.props, start: cut0.start, end: cut0.end, endFade: cut0.endFade, cameEnd: cut0.cameEnd } : { mediaOnly: true, title: row.title || "Arquivo", media: row.file_url, duration: row.duration || null, start: cut0.start, end: cut0.end, endFade: cut0.endFade, cameEnd: cut0.cameEnd };
    return (
        <>
            <SyncView key={`${linkId || "none"}:${rev}`} host={host} {...props} onApply={save} onClose={onClose} escRef={inner} active={active && !picking} say={c.say} />
            {picking && <SongPickDialog media={row} songs={songs.filter((s) => !same(s.id, linkId))} onPick={pick} onClose={() => setPicking(false)}
                hint={`${row.title || "Este arquivo"} · escolha a música; a letra dela passa a andar no tempo deste arquivo.`} />}
        </>
    );
}

// A YouTube link: only its information. Cutting and syncing need the file.
function LinkEditor({ c, row, media, onClose, escRef, active, askText }) {
    const ask = useConfirm();
    const storedCats = usePrefs().media_categories;
    const cats = useMemo(() => managedMediaCategories(storedCats, media), [storedCats, media]);
    // What was changed here is against the row as it was then, never the
    // list's: a name changed on another computer meanwhile read as an edit of
    // this page, and Salvar put the old one back.
    const [was, setWas] = useState(row);
    const [info, setInfo] = useState(() => infoOf(row));
    const patch = infoPatch(was, info);
    const dirty = Object.keys(patch).length > 0;
    const saving = useRef(false);
    useEffect(() => {
        if (!dirty && changedFields(mediaRevision(was), mediaRevision(row)).length) { setWas(row); setInfo(infoOf(row)); }
    }, [row]); // eslint-disable-line react-hooks/exhaustive-deps
    useUnloadGuard(dirty);
    const leave = async (all = false) => {
        if (dirty) {
            const a = await ask(unsavedQuestion(`"${row.title || "Arquivo"}" tem mudanças não salvas.`));
            if (!a) return;
            if (a === "save") { await save(all); return; }
        }
        onClose(all);
    };
    const save = async (all = false) => {
        if (!dirty || saving.current) return;
        saving.current = true;
        try {
            let agreed = false;
            const saved = await saveSongOver({
                read: async () => null,
                changes: () => mediaChanges({
                    row: was, info: patch, cut: cutFor(was),
                    read: { media: (mid) => keryx.entities.Media.get(mid) },
                    overwrite: async (file, clash) => agreed || (agreed = await ask(fileQuestion(file, clash))),
                }),
                write: (rows) => keryx.entities.Media.saveTimeline(rows),
            });
            if (!saved) return;
            c.say(savedWord(row));
            onClose(all);
        } catch (err) { c.say(err?.message || "Não foi possível salvar."); }
        finally { saving.current = false; }
    };
    if (escRef) escRef.current = (mode) => leave(mode === "all");
    const keys = useRef(null);
    keys.current = (e) => {
        if (!active || !(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== "s") return;
        e.preventDefault(); e.stopPropagation();
        save();
    };
    useEffect(() => {
        const onKey = (e) => keys.current(e);
        window.addEventListener("keydown", onKey, true);
        return () => window.removeEventListener("keydown", onKey, true);
    }, []);
    return (
        <>
            <WinBar title={editorTitle(row)} sub={`${info.title.trim() || row.title || "Link"}${dirty ? " · não salvo" : ""}`}
                actions={<>
                    <Btn small onClick={() => leave()}>Cancelar</Btn>
                    <Btn small kind="brand" disabled={!dirty} onClick={() => save()} title="Grava o nome e as informações · Ctrl+S">Salvar</Btn>
                </>} />
            <div className="win-body me-link">
                <Panel noHead bodyStyle={{ display: "flex", flexDirection: "column", minHeight: 0 }}>
                    <div className="nv-scroll sync-host">
                        <InfoGroup row={row} info={info} setInfo={setInfo} cats={cats} />
                        <CfgGroup id="mediaedit.link" title="Cortar e marcar os tempos" fold={false}>
                            <div className="me-empty">
                                <span className="kx-meta">Este vídeo toca pelo YouTube. Baixe para a Mídia para cortar o início e o fim ou marcar os tempos com uma letra.</span>
                                <div><Btn small kind="outline" onClick={() => downloadToMedia(row, { askText, say: c.say })}><Icon name="download" />Baixar para a Mídia</Btn></div>
                            </div>
                        </CfgGroup>
                    </div>
                </Panel>
            </div>
        </>
    );
}
