import React, { useEffect, useMemo, useRef, useState } from "react";
import { unsavedQuestion } from "@/lib/console/confirm";
import { COPYING_SAY } from "@/lib/console/libraryRows";
import { usePrefs } from "@/hooks/useUser";
import { keryx } from "@/api/keryxClient";
import Icon from "./Icon";
import { Panel, Btn, IconBtn, Field, Seg, Row, Empty, WinBar, useUnloadGuard, NumInput } from "./kx";
import ScreenRenderer from "@/components/screen/ScreenRenderer";
import { NOTICE_TYPES, newNotice } from "@/lib/console/notice";
import { noticeFields, noticeRow, NOTICE_GROUPS, withClip, sequenceFile, unknownLengths, withLengths } from "@/lib/console/noticeDraft";
import { saveRow, changedFields, draftOver, movedQuestion, goneQuestion } from "@/lib/console/rowSave";
import { mediaLength } from "@/lib/mediaLength";
import { parseDuration, formatDuration } from "@/lib/songImport";
import BgChip from "./library/BgChip";
import { stageFromPiece } from "@/lib/console/stage";
import { prevAfterNoticeSave, noticeOnAir } from "@/lib/console/mediaPreview";
import { FontSelect } from "../editor/FontPicker";
import { useConfirm } from "./ConfirmDialog";
import { useRowFollow } from "./useRowFollow";
import { useFileCopies } from "./useFileCopies";
import { useDraftQuestion } from "./useDraftRecovery";
import { songRevision } from "@/lib/console/songRevision";
import { deleteSeveral } from "./bulkActions";
import { useWinCol } from "./winLayout";
import { CfgGroup } from "./settings/parts";
import { noticeTextSummary, noticeBackgroundSummary } from "@/lib/console/pageGroups";
import { SIZE_PRESETS } from "@/lib/textSize";

// The themes' names for the same sizes and effects ("Vazado" = hollow letters).
const SIZES = SIZE_PRESETS.slice(1).map(([k, name]) => [k, name]); // no PP
const EFFECTS = [["shadow", "Sombra"], ["double-shadow", "Sombra dupla"], ["glow", "Brilho"], ["outline", "Vazado"], ["3d", "3D"], ["neon", "Neon"], ["none", "Nenhum"]];
const LOGO = [["none", "Sem"], ["top-left", "Alto esq."], ["top-right", "Alto dir."], ["bottom-left", "Baixo esq."], ["bottom-right", "Baixo dir."]];

// The aviso editor (canvas artboard "Editor de aviso"), a view inside the
// console: the kind, the texts and length, the look (size, font, colour,
// effect, position), the logo corner, the alert chime, the background
// (a bundled photo, a colour, an image, a video, audio, or a loop of files)
// and a live 16:9 preview drawn by ScreenRenderer, so it is the screen.
// Saving changes the library and, when this aviso is the one prepared, the
// Prévia (never the screens); "Pôr na prévia do console" prepares it.
export default function NoticeEditor({ c, noticeId, logoUrl, media, onClose, onSaved, escRef, active = true }) {
    // The columns a splitter resizes, kept per page on this computer (Rodada D3).
    const colAviso = useWinCol("notice.ajustes", { name: "Ajustes", def: 420, min: 340, max: 720 });
    const chimeOn = usePrefs().chime_on;
    const isNew = noticeId === "new";
    const [draft, setDraft] = useState(() => (isNew ? newNotice("countdown") : null));
    // The draft as it is now, for what ends later (a copy, Salvar): one more
    // file put in while a clip was being copied was lost (DEZ-164).
    const draftRef = useRef(draft);
    const change = (fn) => { draftRef.current = fn(draftRef.current); setDraft(draftRef.current); };
    const [saved, setSaved] = useState(() => (isNew ? null : undefined));
    // The fields the draft started from: what differs is what was changed here.
    const [was, setWas] = useState(draft);
    const [error, setError] = useState("");
    const [durText, setDurText] = useState(isNew ? formatDuration(300) : "");
    const [startedAt, setStartedAt] = useState(() => keryx.live.now());
    const [pick, setPick] = useState(null); // "video" | "audio" | "files"
    const ask = useConfirm();
    const [busy, setBusy] = useState(false);
    // One save at a time: a held Ctrl+S or a double click created a new
    // aviso twice before the page swapped "new" for its id.
    const saving = useRef(false);
    const now = useRef(c);
    now.current = c;
    const fileRef = useRef(null);
    const fileKind = useRef(null);

    const adopt = (row) => { const d = noticeFields(row); setSaved(row); setWas(d); change(() => d); setDurText(formatDuration(d.duration) || "0:00"); };
    useEffect(() => {
        if (isNew) return undefined;
        let alive = true;
        keryx.entities.CommunicationVideo.get(noticeId)
            .then((row) => { if (alive) adopt(row); })
            .catch((err) => { if (alive) setError(err?.message || "Aviso não encontrado."); });
        return () => { alive = false; };
    }, [noticeId, isNew]); // eslint-disable-line react-hooks/exhaustive-deps

    const dirty = useMemo(() => Boolean(draft && was) && changedFields(was, draft).length > 0, [draft, was]);
    useRowFollow("CommunicationVideo", !dirty && !busy ? saved : null, adopt);
    const copies = useFileCopies(c.say);
    // Detached (/Janela), unsaved changes hold the window: closing it asks.
    useUnloadGuard(dirty || copies.copying);
    const set = (patch) => change((d) => ({ ...d, ...patch }));
    // Kept on this computer while it is being written (DEZ-361).
    const name = (draft?.text || "").trim() || "Novo aviso";
    const kept = useMemo(() => ({ was, draft }), [was, draft]);
    const stamp = useMemo(() => (saved ? songRevision(was) : "new"), [saved, was]);
    const forget = useDraftQuestion(draft && `notice:${saved?.id || "new"}`, stamp, dirty, kept, (d) => {
        setWas(d.was);
        change(() => d.draft);
        setDurText(formatDuration(d.draft.duration) || "0:00");
    }, { ask, active, what: saved ? `O aviso "${name}"` : "O novo aviso", older: "O aviso mudou depois." });
    // The Sequência's clips with no length of their own (an aviso saved until
    // 0.2.38 has 5 s for every file of the computer): read from the file, shown
    // in the preview and written with the next Salvar (DEZ-157).
    const [lengths, setLengths] = useState({});
    const measured = useRef(new Set());
    useEffect(() => {
        for (const url of unknownLengths(draft?.files)) {
            if (measured.current.has(url)) continue;
            measured.current.add(url);
            mediaLength(url).then((s) => setLengths((l) => ({ ...l, [url]: s })));
        }
    }, [draft?.files]);
    const finish = (d) => noticeRow({ ...d, files: withLengths(d.files, lengths) });
    // The preview restarts when the timing changes (kind, length, files).
    useEffect(() => { setStartedAt(keryx.live.now()); }, [draft?.type, draft?.duration, draft?.files?.length]);

    const chooseType = (type) => {
        const fresh = newNotice(type);
        const untouched = !draft.text || NOTICE_TYPES.some(([t]) => newNotice(t).text === draft.text);
        set({ type, ...(untouched ? { text: fresh.text, title: fresh.text, subtext: fresh.subtext, duration: fresh.duration } : {}), ...(type === "attention" ? { sound_alert: true } : {}) });
        if (untouched) setDurText(formatDuration(fresh.duration) || "0:00");
    };
    // -> the row as saved, or null (the operator said no, or a file did not come).
    const write = async () => {
        if (!(await copies.settle("o aviso é salvo"))) return null;
        const rows = keryx.entities.CommunicationVideo;
        const sent = draftRef.current;
        const row = !saved ? await rows.create(finish(sent)) : await saveRow({
            was, draft: sent, fields: noticeFields, groups: NOTICE_GROUPS, finish,
            read: () => rows.get(saved.id),
            update: (patch) => rows.update(saved.id, patch),
            create: (all) => rows.create(all),
            overwrite: () => ask(movedQuestion("O aviso", saved.title || "Aviso")),
            recreate: () => ask(goneQuestion("O aviso", saved.title || "Aviso", "Na setlist ele não volta sozinho.")),
        });
        if (!row) return null;
        const now = noticeFields(row);
        setSaved(row);
        setWas(now);
        // What was typed while it was being saved stays, not saved yet.
        change((d) => draftOver(sent, d, now, NOTICE_GROUPS));
        if (draftRef.current.duration !== sent.duration) setDurText(formatDuration(draftRef.current.duration) || "0:00");
        return row;
    };
    const save = async () => {
        if (saving.current) return false;
        saving.current = true;
        setBusy(true);
        try {
            const had = saved?.id;
            const row = await write();
            if (!row) { saving.current = false; setBusy(false); return false; }
            // The Prévia held the old text, and Enter projected it (DEZ-373);
            // the screens keep it until it is sent again (a new send would
            // start its count over), said so.
            const { prev, cur } = now.current;
            const next = prevAfterNoticeSave(prev, row, { draft: isNew, was: had });
            if (next !== prev) c.setPrev(next);
            forget();
            c.say(noticeOnAir(cur, had || "rascunho") ? "Aviso salvo. Nas telas continua o anterior: envie de novo para trocar." : "Aviso salvo em Ferramentas › Avisos.");
            onSaved?.(row);
            saving.current = false;
            setBusy(false);
            return true;
        } catch (err) { c.say(err?.message || "Não foi possível salvar."); }
        saving.current = false;
        setBusy(false);
        return false;
    };
    const remove = async () => {
        // The draft has no id of its own: the row's is `saved`'s (HEUR-005).
        const gone = await deleteSeveral({ confirm: ask, say: c.say, entity: "CommunicationVideo", kind: "notice", rows: [{ ...draft, id: saved?.id || noticeId }] });
        if (gone.length) { forget(); onClose(); }
    };
    // Leaving with changes asks (Rodada C: the one guard, through the
    // Excluir question's own dialog; Esc answers "continuar").
    const leave = async (all = false) => {
        if (dirty || copies.running()) {
            const a = await ask(unsavedQuestion(copies.running() ? `Um arquivo do aviso "${name}" ainda está sendo copiado.` : `O aviso "${name}" tem mudanças não salvas.`));
            if (!a || (a === "save" && !(await save()))) return;
        }
        forget();
        onClose(all);
    };
    const toPrev = () => { c.setPrev(stageFromPiece({ ...(saved || {}), ...finish(draft), id: saved?.id || "rascunho" })); c.say("Aviso na Prévia do console. Nada mudou nas telas."); };

    const addFile = (file) => change((d) => ({ ...d, files: [...(d.files || []), sequenceFile(file)] }));
    const fromComputer = (kind) => {
        fileKind.current = kind;
        if (!fileRef.current) return;
        fileRef.current.accept = kind === "audio" ? "audio/*" : kind === "video" ? "video/*" : "image/*,video/*";
        fileRef.current.click();
    };
    const fileChosen = (file) => {
        const kind = fileKind.current;
        const had = draftRef.current.files;
        copies.copy(file, async (url) => {
            if (kind === "video") change((d) => withClip(d, url, had));
            else if (kind === "audio") set({ background_audio: url });
            else {
                const type = file.type.startsWith("video/") ? "video" : "image";
                addFile({ url, type, duration: type === "video" ? await mediaLength(url) : 0 });
            }
            setPick((p) => (p === kind ? null : p));
        }, kind);
    };

    // Esc comes routed from the console (keys.js ESC_ORDER "window", so
    // whatever is open over the editor closes first, and a field's Esc
    // already blurred): close a picker, then leave (asking if there are
    // changes); the (x) leaves the whole window the same way. Ctrl+S saves
    // — the editor's own key; it defers to a dialog over the editor (its
    // own scrim does not count) and sleeps while another page covers this.
    if (escRef) escRef.current = (mode) => { if (mode === "esc" && pick) { setPick(null); return undefined; } return leave(mode === "all"); };
    const keysRef = useRef(null);
    keysRef.current = (e) => {
        if (!((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") || !active) return;
        if (document.querySelector(".console .scrim:not(.win-scrim)")) return;
        e.preventDefault(); e.stopPropagation();
        if (e.repeat || busy) return;
        if (draft) save();
    };
    useEffect(() => {
        const onKey = (e) => keysRef.current(e);
        window.addEventListener("keydown", onKey, true);
        return () => window.removeEventListener("keydown", onKey, true);
    }, []);

    if (error) return <><WinBar title="Aviso" /><div className="win-body"><div className="col center"><Panel noHead><Empty icon="warn" title="Não foi possível abrir">{error}</Empty><div className="pl-pad"><Btn onClick={() => onClose()}>Fechar</Btn></div></Panel></div></div></>;
    if (!draft) return <><WinBar title="Aviso" /><div className="win-body"><div className="col center"><Panel noHead><Empty title="Abrindo…" /></Panel></div></div></>;

    const timed = draft.type === "countdown" || draft.type === "timer";
    const videos = media.filter((m) => m.type === "video" && !/youtu/.test(m.file_url || "") && !m.missing);
    const audios = media.filter((m) => m.type === "audio" && !m.missing);
    const pictures = media.filter((m) => (m.type === "image" || m.type === "gif" || (m.type === "video" && !/youtu/.test(m.file_url || ""))) && !m.missing);
    const nameOf = (url) => media.find((m) => m.file_url === url)?.title || decodeURIComponent(String(url).split("/").pop() || "arquivo");
    const pickList = pick === "video" ? videos : pick === "audio" ? audios : pick === "files" ? pictures : [];
    const choose = (m) => {
        if (pick === "video") set({ background_video: m.file_url, files: [] });
        else if (pick === "audio") set({ background_audio: m.file_url });
        else addFile({ url: m.file_url, type: m.type === "video" ? "video" : "image", duration: m.duration });
        setPick(null);
    };
    const preview = { screen: "show", communication: { item: { ...draft, files: withLengths(draft.files, lengths) }, playlist: null, playlistIndex: 0, startedAt } };

    return (
        <>
            <WinBar title="Aviso" sub={`${isNew ? "Novo aviso" : draft.title}${dirty ? " · não salvo" : ""}`} actions={<>
                {!isNew && <Btn small onClick={remove}>Excluir…</Btn>}
                <Btn small onClick={() => leave()}>Cancelar</Btn>
                <Btn small kind="brand" disabled={busy} onClick={save} title="Ctrl+S">{busy ? "Salvando…" : "Salvar aviso"}</Btn>
            </>} />
            <div className="win-body">
            <div className="col nv-l" style={colAviso.style}>
                <Panel noHead bodyStyle={{ display: "flex", flexDirection: "column" }}>
                    <input ref={fileRef} type="file" hidden onChange={(e) => { fileChosen(e.target.files?.[0]); e.target.value = ""; }} />
                    <div className="nv-scroll">
                        <CfgGroup id="notice.tipo" title="Tipo" fold={false}>
                        {NOTICE_TYPES.map(([t, icon, label]) => <Row key={t} single icon={icon} title={label} className={draft.type === t ? "is-selected" : ""} onClick={() => chooseType(t)} />)}
                        <div className="frm nv-frm">
                            <span className="k">Título</span><Field label="Título" icon={null} value={draft.text || ""} onChange={(v) => set({ text: v })} placeholder={timed ? "Ex.: O culto começa em" : "Ex.: Bem-vindos"} inputProps={{ spellCheck: true }} />
                            <span className="k">Texto</span><textarea className="ed-text nv-sub" rows={2} value={draft.subtext || ""} onChange={(e) => set({ subtext: e.target.value })} placeholder="Linha de apoio (opcional)" aria-label="Texto" />
                            <span className="k">Duração</span>
                            <span className="nv-inline">
                                <input className="pl-input pl-dur" value={durText} aria-label="Duração" placeholder="m:ss" onChange={(e) => { setDurText(e.target.value); const s = parseDuration(e.target.value); if (s !== null) set({ duration: s }); }} onBlur={() => setDurText(formatDuration(draft.duration) || "0:00")} />
                                <span className="kx-meta">{draft.type === "countdown" ? "conta até zero" : draft.type === "timer" ? "0:00 = sem limite" : "tempo na tela em Tocar todos"}</span>
                            </span>
                            <span className="k">Canto do logo</span>
                            <Seg small label="Canto do logo" value={draft.show_logo === false ? "none" : draft.logo_position || "top-left"} onChange={(v) => set(v === "none" ? { show_logo: false } : { show_logo: true, logo_position: v })} options={LOGO} />
                            <span className="k">Som de alerta</span>
                            <span className="nv-inline">
                                <button type="button" role="switch" aria-checked={Boolean(draft.sound_alert)} aria-label="Som de alerta" className={`sw2 kx-switch kx-t ${draft.sound_alert ? "is-on" : ""}`} onClick={() => set({ sound_alert: !draft.sound_alert })} />
                                <span className={draft.sound_alert && !chimeOn ? "kx-warn" : "kx-meta"}>{draft.sound_alert ? (chimeOn ? "Toca um sino curto quando o aviso entra" : "O sino está desligado em Configurações › Telas e saídas") : "Sem som"}</span>
                            </span>
                        </div>
                        </CfgGroup>

                        <CfgGroup id="notice.texto" title="Texto na tela" summary={noticeTextSummary(draft, SIZES, EFFECTS)}>
                        <div className="frm nv-frm">
                            <span className="k">Tamanho</span><Seg small label="Tamanho" value={draft.font_size || "large"} onChange={(v) => set({ font_size: v })} options={SIZES} />
                            <span className="k">Fonte</span>
                            {/* KERYX's fonts and the church's (Rodada HF1;
                                new ones are brought in the Editor de temas). */}
                            <FontSelect value={draft.font_family || "sans"} onChange={(v) => set({ font_family: v })} />
                            <span className="k">Cor</span>
                            <span className="nv-inline">
                                <input type="color" className="ed-color" value={draft.text_color || "#ffffff"} onChange={(e) => set({ text_color: e.target.value })} aria-label="Cor do texto" />
                                {draft.text_color_2
                                    ? <><input type="color" className="ed-color" value={draft.text_color_2} onChange={(e) => set({ text_color_2: e.target.value })} aria-label="Segunda cor" /><Btn small onClick={() => set({ text_color_2: "" })}>Sem degradê</Btn></>
                                    : <Btn small onClick={() => set({ text_color_2: "#f5b83d" })}>Degradê</Btn>}
                            </span>
                            <span className="k">Efeito</span>
                            <select className="pl-input" value={draft.text_effect || "shadow"} onChange={(e) => set({ text_effect: e.target.value })} aria-label="Efeito do texto">
                                {EFFECTS.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
                            </select>
                            <span className="k">Alinhar</span><Seg small label="Alinhar" value={draft.text_position_h || "center"} onChange={(v) => set({ text_position_h: v })} options={[["left", "Esq."], ["center", "Centro"], ["right", "Dir."]]} />
                            <span className="k">Posição</span><Seg small label="Posição" value={draft.text_position_v || "middle"} onChange={(v) => set({ text_position_v: v })} options={[["top", "Alto"], ["middle", "Meio"], ["bottom", "Baixo"]]} />
                        </div>
                        </CfgGroup>

                        <CfgGroup id="notice.fundo" title="Fundo" summary={noticeBackgroundSummary(draft)}>
                        <div className="nv-pad">
                            {/* A picture or a colour from the library (its Comunicação
                                category among the others); the clip, the audio and
                                the sequence have their own pickers below. */}
                            <div className="nv-inline">
                                <BgChip accept={["image", "color"]} title="Fundo do aviso" empty="nenhum"
                                    value={draft.background_image ? { kind: "image", value: draft.background_image } : /^#[0-9a-f]{6}$/i.test(draft.background_color || "") ? { kind: "color", value: draft.background_color } : null}
                                    noneLabel={draft.background_image || draft.background_color ? "Sem fundo" : undefined}
                                    onPick={(spec) => set(spec?.kind === "image" ? { background_image: spec.value, background_color: "" } : spec?.kind === "color" ? { background_color: spec.value, background_image: "" } : { background_image: "", background_color: "" })} />
                            </div>
                            <div className="nv-media">
                                <Btn small on={pick === "video"} onClick={() => setPick(pick === "video" ? null : "video")}><Icon name="film" />Vídeo de fundo</Btn>
                                <Btn small on={pick === "audio"} onClick={() => setPick(pick === "audio" ? null : "audio")}><Icon name="volume" />Áudio de fundo</Btn>
                                <Btn small on={pick === "files"} onClick={() => setPick(pick === "files" ? null : "files")}><Icon name="layers" />Sequência</Btn>
                            </div>
                            {draft.background_video && <div className="nv-chip"><Icon name="film" /><span>{nameOf(draft.background_video)}</span><IconBtn name="x" small title="Tirar o vídeo" onClick={() => set({ background_video: "" })} /></div>}
                            {draft.background_audio && <div className="nv-chip"><Icon name="volume" /><span>{nameOf(draft.background_audio)}</span><IconBtn name="x" small title="Tirar o áudio" onClick={() => set({ background_audio: "" })} /></div>}
                            {(draft.files || []).map((f, i) => (
                                <div key={`${f.url}${i}`} className="nv-chip">
                                    <Icon name={f.type === "video" ? "film" : "image"} /><span>{i + 1}. {nameOf(f.url)}</span>
                                    {f.type !== "video" && <NumInput type="text" inputMode="numeric" className="pl-input nv-secs" min={1} value={f.duration || 5} aria-label="Segundos" title="Segundos na tela" onChange={(n) => set({ files: draft.files.map((x, k) => (k === i ? { ...x, duration: n } : x)) })} />}
                                    <IconBtn name="x" small title="Tirar da sequência" onClick={() => set({ files: draft.files.filter((_, k) => k !== i) })} />
                                </div>
                            ))}
                            {/* On its way in, as in the Mídia (owner 2026-12-27): the file takes this place when the copy ends. */}
                            {copies.rows.filter((r) => r.tag === "files").map((r) => (
                                <div key={`c${r.key}`} className="nv-chip is-copying" role="status">
                                    <Icon name={r.type.startsWith("video/") ? "film" : "image"} /><span title={r.name}>{r.name}</span><span className="nv-chip-s">{COPYING_SAY}</span>
                                </div>
                            ))}
                            {pick && (
                                <div className="nv-pick">
                                    <div className="listhead"><span className="kx-section">{pick === "video" ? "Vídeo de fundo" : pick === "audio" ? "Áudio de fundo" : "Adicionar à sequência"}</span><span style={{ flex: 1 }} /><Btn small onClick={() => fromComputer(pick)}><Icon name="folder" />Do computador…</Btn></div>
                                    {!pickList.length && <div className="listhead"><span className="kx-meta">Nada na Mídia ainda · use Do computador…</span></div>}
                                    {pickList.slice(0, 40).map((m) => <Row key={m.id} single icon={m.type === "audio" ? "volume" : m.type === "video" ? "film" : "image"} title={m.title} onClick={() => choose(m)} />)}
                                </div>
                            )}
                        </div>
                        </CfgGroup>
                    </div>
                </Panel>
            </div>
            {colAviso.split}
            <div className="col center">
                <Panel title={<>Prévia do aviso <span className="kx-count">· Simulação local · 16:9</span></>} bodyStyle={{ display: "flex", flexDirection: "column" }}>
                    <div className="nv-stage">
                        <div className="nv-screen"><ScreenRenderer state={preview} logoUrl={logoUrl} preview motion audio={false} /></div>
                    </div>
                    <div className="listhead nv-note">
                        <span className="kx-meta">Salvar guarda o aviso em Ferramentas › Avisos. Envie ao ar pelo console.</span>
                        <span style={{ flex: 1 }} />
                        <Btn kind="outline" onClick={toPrev}>Pôr na prévia do console</Btn>
                    </div>
                </Panel>
            </div>
            </div>
        </>
    );
}
