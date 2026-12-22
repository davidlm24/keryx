// Versões de um playback, on screen (owner 2026-12-19, mockup "Mídia · soltar
// arquivos e versões", V1 = A and V4 = A): the list of a Media row's takes —
// the default's radio, the key, with or without backing vocals, Ouvir and a
// menu (Localizar…, Separar versão, Tirar da mídia…) — and "Adicionar
// versão…". The same list in the Mídia's side panel and in Editar vídeo.
// Every change is written at once, through the patches of mediaTakes.js (which
// keep Media.file_url the default's file), on the row read fresh. The join of
// rows that already exist is JoinTakesDialog, below.
import React, { useEffect, useRef, useState } from "react";
import { keryx } from "@/api/keryxClient";
import Icon from "./Icon";
import { Btn, IconBtn } from "./kx";
import { useConfirm } from "./ConfirmDialog";
import { useContextMenu } from "./ContextMenu";
import { useDialogFocus } from "./useDialogFocus";
import { uploadFile } from "@/lib/mediaImport";
import { locatedSay } from "@/lib/console/mediaLocate";
import { mmss } from "@/lib/console/libraryRows";
import {
    TAKE_KEYS, TAKE_VOCALS, takesOf, defaultTake, takeLabel, guessTake, canHaveTakes,
    addTake, setTake, setDefaultTake, removeTake, splitTake, joinRows, joinTakes, joinSongs, filesOfMedia,
} from "@/lib/console/mediaTakes";

// A file's length, read from the file itself (0 when it cannot be read).
export const lengthOf = (url) => new Promise((resolve) => {
    const el = document.createElement("video");
    let done = false;
    const end = (v) => { if (done) return; done = true; el.removeAttribute("src"); el.load(); resolve(v); };
    el.preload = "metadata";
    el.muted = true;
    el.onloadedmetadata = () => end(Number.isFinite(el.duration) && el.duration > 0 ? Math.round(el.duration) : 0);
    el.onerror = () => end(0);
    setTimeout(() => end(0), 8000);
    el.src = url;
});
// A video's still and codec are its file's: a new default's are made again
// (usePosterBackfill, useCodecBackfill).
const fileReset = (m, patch) => (m.type === "video" && patch.file_url ? { thumbnail_url: "", video_codec: null, video_bit_depth: null, video_chroma: null } : {});
const songsOn = async (url) => (url ? keryx.entities.Song.filter({ audio_url: url }) : []);
const repoint = (songs, audio_url) => Promise.all(songs.map((s) => keryx.entities.Song.update(s.id, { audio_url })));

// What the screens do with a row's takes. Each reads the row again first, so
// two quick changes never write over each other. -> the row as saved, or null.
export function useTakeActions({ say }) {
    const confirm = useConfirm();
    const run = async (work) => { try { return await work(); } catch (err) { say(err?.message || "Não foi possível."); return null; } };
    const fresh = (m) => keryx.entities.Media.get(m.id);
    const write = (m, patch) => keryx.entities.Media.update(m.id, { ...patch, ...fileReset(m, patch) });
    return {
        add: (m, file) => run(async () => {
            const { file_url } = await uploadFile(file);
            const duration = await lengthOf(file_url);
            const row = await fresh(m);
            // The row's own file, when this is its second: its name, else the lyric's key.
            let first = {};
            if (!takesOf(row).length) {
                first = guessTake(row.title);
                if (!first.key) first = { ...first, key: (await songsOn(row.file_url)).find((s) => s.song_key)?.song_key || "" };
            }
            const take = { file_url, duration, ...guessTake(file.name) };
            const patch = addTake(row, take, first);
            if (!patch) { say("Esse arquivo já é uma versão desta mídia."); return null; }
            const saved = await write(row, patch);
            say(`Versão adicionada${takeLabel(take) ? `: ${takeLabel(take)}` : ""}. Confira o tom e o back vocal.`);
            return saved;
        }),
        change: (m, takeId, change) => run(async () => { const row = await fresh(m); return write(row, setTake(row, takeId, change)); }),
        makeDefault: (m, takeId) => run(async () => {
            const row = await fresh(m);
            const saved = await write(row, setDefaultTake(row, takeId));
            say(`Versão padrão: ${takeLabel(defaultTake(saved)) || "trocada"}. Toca em todo lugar, menos no item da Setlist que escolheu outra.`);
            return saved;
        }),
        // Localizar…: another file in the take's place; whatever named the old one follows.
        locate: (m, takeId, file) => run(async () => {
            const { file_url } = await uploadFile(file);
            const duration = await lengthOf(file_url);
            const row = await fresh(m);
            const t = takesOf(row).find((x) => x.id === takeId);
            if (!t) return null;
            const patch = setTake(row, takeId, { file_url, duration: duration || t.duration });
            const { row: saved, moved } = await keryx.entities.Media.relocate(row.id, { ...patch, ...fileReset(row, patch) }, { from: t.file_url, to: file_url });
            say(locatedSay(row.title, moved));
            return saved;
        }),
        // Tirar da mídia…: the take leaves the row (its file stays in the folder).
        remove: (m, takeId) => run(async () => {
            const t = takesOf(m).find((x) => x.id === takeId);
            if (!t) return null;
            if (!(await confirm({ title: "Tirar esta versão?", text: `${takeLabel(t) ? `"${takeLabel(t)}"` : "A versão"} sai de "${m.title || "Arquivo"}". O arquivo continua na pasta de mídia do computador.`, ok: "Tirar" }))) return null;
            const row = await fresh(m);
            const patch = removeTake(row, takeId);
            const saved = await write(row, patch);
            await repoint(await songsOn(t.file_url), patch.file_url || row.file_url);
            say("Versão tirada.");
            return saved;
        }),
        // Separar versão: the take is a Media row of its own again.
        split: (m, takeId) => run(async () => {
            const row = await fresh(m);
            const t = takesOf(row).find((x) => x.id === takeId);
            const plan = splitTake(row, takeId);
            if (!t || !plan) return null;
            const made = await keryx.entities.Media.create(plan.row);
            const saved = await write(row, plan.patch);
            await repoint(await songsOn(t.file_url), plan.patch.file_url || row.file_url);
            // The Setlist items that picked it go on playing its file.
            const items = (await keryx.entities.ServiceItem.filter({ contentId: row.id })).filter((it) => it.take_id === takeId);
            await Promise.all(items.map((it) => keryx.entities.ServiceItem.update(it.id, { contentId: made.id, take_id: "" })));
            say(`"${made.title}" voltou a ser uma mídia própria.`);
            return saved;
        }),
        // Juntar como versões… (the dialog below gives the main row and each file's marks).
        join: (rows, mainId, marks) => run(async () => {
            const list = await Promise.all(rows.map(fresh));
            const plan = joinTakes(list, mainId, marks);
            if (!plan) return null;
            const main = list.find((r) => String(r.id) === String(mainId));
            const songs = (await Promise.all([...new Set(list.flatMap(filesOfMedia))].map(songsOn))).flat();
            const { keep, lose } = joinSongs(list, mainId, songs);
            // A file whose length was never read gets it now.
            const takes = await Promise.all((plan.patch.takes || []).map(async (t) => (t.duration ? t : { ...t, duration: await lengthOf(t.file_url) })));
            const saved = await write(main, { ...plan.patch, takes });
            await repoint(lose, "");
            for (const id of plan.remove) {
                const items = await keryx.entities.ServiceItem.filter({ contentId: id });
                await Promise.all(items.map((it) => keryx.entities.ServiceItem.update(it.id, { contentId: main.id, take_id: plan.moves[id][it.take_id || ""] || plan.moves[id][""] })));
                await keryx.entities.Media.delete(id);
            }
            // A lyric that came with another file: its Setlist items go on playing that file.
            for (const s of keep.filter((x) => x.audio_url !== main.file_url)) {
                const takeId = takesOf(saved).find((t) => t.file_url === s.audio_url)?.id;
                if (!takeId) continue;
                const items = (await keryx.entities.ServiceItem.filter({ contentId: s.id })).filter((it) => String(it.type).toUpperCase() === "SONG" && !it.take_id);
                await Promise.all(items.map((it) => keryx.entities.ServiceItem.update(it.id, { take_id: takeId })));
            }
            say(`${takesOf(saved).length} versões em "${saved.title || "Arquivo"}". Separar versão desfaz.`);
            return saved;
        }),
    };
}

const keyOptions = (key) => [...(key && !TAKE_KEYS.includes(key) ? [key] : []), ...TAKE_KEYS];

// The list. `m`: the row as the lists have it (each take with its file's
// state); `guard()`: a reason not to change which file is the row's now
// (Editar vídeo with unsaved changes), else ""; `onFile(row)`: the row's file
// changed (a new default, the default located or taken out).
export default function TakesList({ m, say, guard = null, onFile = null }) {
    const act = useTakeActions({ say });
    const menu = useContextMenu();
    const addRef = useRef(null);
    const locRef = useRef(null);
    const locating = useRef(null);
    const audio = useRef(null);
    const [playing, setPlaying] = useState(null);
    const [busy, setBusy] = useState(false);
    const takes = takesOf(m);
    const def = defaultTake(m);
    const accept = m.type === "video" ? "video/*" : "audio/*,video/*";
    useEffect(() => () => { audio.current?.pause(); }, []);
    useEffect(() => { audio.current?.pause(); setPlaying(null); }, [m.id]);
    if (!canHaveTakes(m)) return null;

    const refused = () => { const why = guard?.(); if (why) say(why); return Boolean(why); };
    // A change of the row's own file goes back to the host.
    const moved = (saved) => { if (saved && saved.file_url !== m.file_url) onFile?.(saved); };
    const hear = (t) => {
        const el = audio.current;
        if (!el) return;
        if (playing === t.id) { el.pause(); setPlaying(null); return; }
        el.src = t.file_url;
        el.play().then(() => setPlaying(t.id)).catch(() => { setPlaying(null); say("Não foi possível tocar este arquivo."); });
    };
    const add = async (file) => { if (!file) return; setBusy(true); await act.add(m, file); setBusy(false); };
    const located = async (file) => {
        const takeId = locating.current;
        locating.current = null;
        if (!file || !takeId) return;
        setBusy(true);
        moved(await act.locate(m, takeId, file));
        setBusy(false);
    };
    const more = (t) => (e) => {
        const isDef = def && t.id === def.id;
        const r = e.currentTarget.getBoundingClientRect();
        menu({ clientX: r.left, clientY: r.bottom, preventDefault() {}, stopPropagation() {} }, { title: takeLabel(t) || "Versão", items: [
            { label: "Localizar…", icon: "folder", title: "Outro arquivo no lugar deste", onSelect: () => { if (isDef && refused()) return; locating.current = t.id; locRef.current?.click(); } },
            { label: "Separar versão", icon: "external", title: "Volta a ser uma mídia própria, com a sua linha", onSelect: async () => { if (isDef && refused()) return; moved(await act.split(m, t.id)); } },
            "sep",
            { label: "Tirar da mídia…", icon: "x", title: "A versão sai desta mídia; o arquivo continua na pasta", onSelect: async () => { if (isDef && refused()) return; moved(await act.remove(m, t.id)); } },
        ] });
    };
    return (
        <div className="tk">
            <audio ref={audio} hidden onEnded={() => setPlaying(null)} />
            <input ref={addRef} type="file" hidden accept={accept} onChange={(e) => { add(e.target.files?.[0]); e.target.value = ""; }} />
            <input ref={locRef} type="file" hidden accept={accept} onChange={(e) => { located(e.target.files?.[0]); e.target.value = ""; }} />
            {takes.length > 1 && (
                <div className="tk-list" role="radiogroup" aria-label="Versão padrão">
                    {takes.map((t) => {
                        const isDef = def && t.id === def.id;
                        const gone = t.missing && !t.syncing;
                        const name = takeLabel(t) || "sem tom";
                        return (
                            <div key={t.id} className={`tk-row ${isDef ? "is-def" : ""} ${gone ? "is-warn" : ""}`}>
                                <button type="button" role="radio" aria-checked={isDef} className="tk-radio" title={isDef ? "A versão padrão: toca quando ninguém escolhe outra" : "Tornar a versão padrão"} aria-label={`Versão padrão: ${name}`}
                                    onClick={async () => { if (isDef || refused()) return; moved(await act.makeDefault(m, t.id)); }}><i aria-hidden="true" /></button>
                                <select className="pl-pick tk-key" value={t.key} aria-label={`Tom da versão ${name}`} title="Tom" onChange={(e) => act.change(m, t.id, { key: e.target.value })}>
                                    <option value="">Tom</option>
                                    {keyOptions(t.key).map((k) => <option key={k} value={k}>{k}</option>)}
                                </select>
                                <select className="pl-pick tk-vocal" value={t.vocal} aria-label={`Back vocal da versão ${name}`} title="Back vocal" onChange={(e) => act.change(m, t.id, { vocal: e.target.value })}>
                                    {TAKE_VOCALS.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
                                </select>
                                {(gone || t.syncing) && <span className={`tk-len kx-meta ${gone ? "kx-warn" : ""}`} title={gone ? "Arquivo não encontrado: use Localizar…, no menu" : undefined}>{t.syncing ? "baixando…" : "faltando"}</span>}
                                <IconBtn small name={playing === t.id ? "pause" : "play"} title={playing === t.id ? "Pausar" : `Ouvir ${name}${t.duration ? ` · ${mmss(t.duration)}` : ""}`} disabled={Boolean(t.missing)} onClick={() => hear(t)} />
                                <IconBtn small name="more" title={`Mais ações: ${name}`} aria-haspopup="menu" onClick={more(t)} />
                            </div>
                        );
                    })}
                </div>
            )}
            <div className="tk-add">
                <Btn small kind="outline" disabled={busy} onClick={() => addRef.current?.click()} title="Outro tom, ou sem back vocal, do mesmo playback: fica nesta mídia, sem outra linha na lista"><Icon name="plus" />{busy ? "Copiando o arquivo…" : "Adicionar versão…"}</Btn>
            </div>
        </div>
    );
}

// Juntar como versões… (V4 = A): the marked rows become takes of ONE row. The
// dialog shows it all before it happens: which row stays (its name, cut and
// lyric are the ones that count), each file's key and vocals, and the lyrics
// that will be left with no playback.
export function JoinTakesDialog({ rows, songs = [], say, onDone, onClose }) {
    const act = useTakeActions({ say });
    const boxRef = useRef(null);
    useDialogFocus(boxRef, true, { onEsc: onClose });
    // The main row at first: the one with a lyric (its marks are the ones that count), else the first marked.
    const [mainId, setMainId] = useState(() => (rows.find((r) => songs.some((s) => filesOfMedia(r).includes(s.audio_url))) || rows[0])?.id);
    const [marks, setMarks] = useState({});
    const [busy, setBusy] = useState(false);
    const list = joinRows(rows, mainId);
    // A file whose name says no key takes its lyric's.
    const songKey = (x) => songs.find((s) => s.audio_url === x.file_url && s.song_key)?.song_key || "";
    const markOf = (x) => ({ key: x.key || songKey(x), vocal: x.vocal, ...(marks[x.file_url] || {}) });
    const setMark = (x, change) => setMarks((prev) => ({ ...prev, [x.file_url]: { ...markOf(x), ...change } }));
    // `songs` are the lists' (a lyric on any file of a row reads as that row's).
    const main = rows.find((r) => r.id === mainId);
    const mainHas = songs.some((s) => filesOfMedia(main).includes(s.audio_url));
    const losing = mainHas ? rows.filter((r) => r !== main).flatMap((r) => songs.filter((s) => filesOfMedia(r).includes(s.audio_url)).map((s) => ({ row: r, song: s }))) : [];
    const go = async () => {
        setBusy(true);
        const all = Object.fromEntries(list.map((x) => [x.file_url, markOf(x)]));
        const saved = await act.join(rows, mainId, all);
        setBusy(false);
        if (saved) onDone(saved);
    };
    return (
        <>
            <div className="scrim is-dim confirm-scrim" onClick={onClose} />
            <div ref={boxRef} className="dialog confirm-dialog tk-join" role="dialog" aria-modal="true" aria-label="Juntar como versões"
                onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); onClose(); } }}>
                <div className="kx-section" style={{ color: "var(--fg-1)" }}>Juntar como versões</div>
                <span className="kx-meta">{list.length === 2 ? "Os dois arquivos viram" : `Os ${list.length} arquivos viram`} versões de uma mídia só. A principal dá o nome, o corte e a letra; as outras deixam de ser linhas. Nenhum arquivo é apagado.</span>
                <div className="tk-join-list" role="radiogroup" aria-label="A principal">
                    {list.map((x, i) => {
                        const isMain = x.rowId === mainId;
                        const mark = markOf(x);
                        // One radio a ROW: a row that already has versions lists each of its files.
                        const firstOfRow = i === 0 || list[i - 1].rowId !== x.rowId;
                        return (
                            <div key={x.file_url} className={`tk-row ${isMain && x.file_url === main.file_url ? "is-def" : ""}`}>
                                {firstOfRow
                                    ? <button type="button" role="radio" aria-checked={isMain} className="tk-radio" title={isMain ? "A principal: o nome, o corte e a letra dela valem para todas" : "Tornar a principal"} aria-label={`Principal: ${x.title}`} onClick={() => setMainId(x.rowId)}><i aria-hidden="true" /></button>
                                    : <span className="tk-radio" aria-hidden="true" />}
                                <span className="tk-name" title={x.title}>{x.title}{isMain && x.file_url === main.file_url && <span className="kx-meta"> · principal · padrão</span>}</span>
                                <select className="pl-pick tk-key" value={mark.key} aria-label={`Tom de ${x.title}`} title="Tom" onChange={(e) => setMark(x, { key: e.target.value })}>
                                    <option value="">Tom</option>
                                    {keyOptions(mark.key).map((k) => <option key={k} value={k}>{k}</option>)}
                                </select>
                                <select className="pl-pick tk-vocal" value={mark.vocal} aria-label={`Back vocal de ${x.title}`} title="Back vocal" onChange={(e) => setMark(x, { vocal: e.target.value })}>
                                    {TAKE_VOCALS.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
                                </select>
                            </div>
                        );
                    })}
                </div>
                {losing.map(({ row, song }) => (
                    <p key={song.id} className="tk-join-warn kx-warn" role="note"><Icon name="warn" />"{row.title}" tem outra letra ligada ({song.title || "Sem título"}). Depois de juntar, vale a letra da principal; a outra música fica sem playback.</p>
                ))}
                <div style={{ display: "flex", gap: "var(--space-2)", justifyContent: "flex-end" }}>
                    <Btn kind="brand" disabled={busy} onClick={go}>{busy ? "Juntando…" : "Juntar"}</Btn>
                    <Btn onClick={onClose}>Cancelar</Btn>
                </div>
            </div>
        </>
    );
}
