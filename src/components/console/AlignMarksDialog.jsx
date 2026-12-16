import React, { useEffect, useMemo, useRef, useState } from "react";
import Icon from "./Icon";
import { Btn, Seg } from "./kx";
import { useDialogFocus } from "./useDialogFocus";
import { pedidoMediaKind } from "@/lib/console/pedidos";
import { mediaIcon } from "@/lib/console/libraryRows";
import { rankRecordings, fmtLength } from "@/lib/console/lrcPick";
import { mediaCategoryOf } from "@/lib/console/mediaCategories";

// Marcar os tempos › Buscar marcas › "De outra gravação da Mídia…" (owner
// 2026-12-16, mockup "Marcas sem IA", quadro B, B1 B): the recording whose
// marks are right (the reference, a video or an audio of the computer in
// the Mídia) and where its marks come from — the marks the song has now
// (made against that recording before the file was swapped), or a LRCLIB
// recording of the reference's length. The page then carries them onto its
// own file by the harmony (audioAlign.js). The file of this song, a YouTube
// link (it cannot be heard without downloading) and a missing file are
// listed, dimmed, with the reason. The chosen row is ringed in white (a
// gallery's choice); Windows order: the action, then Cancelar.
const KINDS = [["all", "Vídeos e áudios"], ["video", "Vídeos"], ["audio", "Áudios"]];
const fold = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

// Why a Mídia row cannot be the reference ("" when it can).
export function refBlock(m, current) {
    const k = pedidoMediaKind(m);
    if (!k) return "não é vídeo nem áudio";
    if (k === "youtube") return "link do YouTube · baixe para a Mídia";
    if (m.file_url && m.file_url === current) return "é o arquivo desta música";
    if (m.missing) return "arquivo não encontrado";
    return "";
}

export default function AlignMarksDialog({ media = [], current = "", marked = 0, total = 0, title = "", artist = "", slides = [], onUse, onClose }) {
    const boxRef = useRef(null);
    useDialogFocus(boxRef, true);
    const bridge = useRef(window.keryxDesktop?.lyrics || null);
    const [kind, setKind] = useState("all");
    const [find, setFind] = useState("");
    const [pickId, setPickId] = useState(null);
    const [source, setSource] = useState(marked > 0 ? "now" : "lrclib");
    const [lr, setLr] = useState(null); // { loading } | { error } | { results }
    const [lrPick, setLrPick] = useState(0);

    const rows = useMemo(() => {
        const want = fold(find);
        // The files named like the song first (the original is usually one of them).
        const song = fold(title);
        const near = (m) => (song && fold(m.title).includes(song) ? 0 : 1);
        return media.filter((m) => {
            const k = pedidoMediaKind(m);
            if (!k) return false;
            if (kind === "audio" ? k !== "audio" : kind === "video" ? k === "audio" : false) return false;
            return !want || fold(m.title).includes(want);
        }).sort((a, b) => near(a) - near(b)).slice(0, 60);
    }, [media, kind, find, title]);
    const chosen = media.find((m) => m.id === pickId && !refBlock(m, current)) || null;

    // The LRCLIB recordings, once a reference is chosen with "Do LRCLIB";
    // ranked against the reference's length.
    const query = artist ? `${title} – ${artist}` : title;
    useEffect(() => {
        if (source !== "lrclib" || lr) return;
        if (!bridge.current) { setLr({ error: "A busca na internet funciona no KERYX do computador." }); return; }
        if (!query.trim()) { setLr({ error: "A música não tem título para buscar." }); return; }
        setLr({ loading: true });
        bridge.current.call("recordings", query.trim()).then((res) => {
            if (res?.error) setLr({ error: res.error.message || "O LRCLIB não respondeu." });
            else setLr({ results: res?.data?.results || [] });
        }, () => setLr({ error: "Sem internet agora." }));
    }, [source, lr, query]);
    const ranked = useMemo(() => (lr?.results ? rankRecordings(lr.results, { slides, duration: chosen?.duration > 0 ? chosen.duration : null }).filter((r) => r.usable && !r.few).slice(0, 4) : []), [lr, slides, chosen]);
    useEffect(() => setLrPick(0), [chosen?.id]);
    const recording = source === "lrclib" ? ranked[lrPick] || null : null;

    const ready = Boolean(chosen) && (source === "now" ? marked > 0 : Boolean(recording));
    const use = () => { if (ready) onUse({ ref: chosen, recording }); };

    return (
        <>
            <div className="scrim is-dim confirm-scrim" onClick={onClose} />
            <div ref={boxRef} className="dialog confirm-dialog import-dialog sync-marks align-marks" role="dialog" aria-modal="true" aria-label="Trazer marcas de outra gravação">
                <div className="sm-head">
                    <span className="sm-h">Trazer marcas de outra gravação</span>
                    <span className="kx-meta">As marcas de uma gravação passam para o arquivo desta música pela harmonia, mesmo com outra introdução ou um refrão a menos.</span>
                </div>
                <div className="sm-body">
                    <span className="am-lab">A gravação com as marcas</span>
                    <div className="am-filter">
                        <Seg small label="Tipo de arquivo" value={kind} onChange={setKind} options={KINDS} />
                        <input className="kx-input" type="search" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Buscar na Mídia…" aria-label="Buscar na Mídia" maxLength={60} autoComplete="off" spellCheck={false} />
                    </div>
                    <div className="am-list" role="radiogroup" aria-label="Gravações da Mídia">
                        {rows.length ? rows.map((m) => {
                            const why = refBlock(m, current);
                            const on = m.id === pickId && !why;
                            return (
                                <button key={m.id} type="button" role="radio" aria-checked={on} disabled={Boolean(why)} className={`am-row ${on ? "is-picked" : ""}`}
                                    onClick={() => setPickId(m.id)} onDoubleClick={() => { setPickId(m.id); if (!why && (source === "now" ? marked > 0 : recording)) onUse({ ref: m, recording }); }}>
                                    <Icon name={mediaIcon(m)} size={16} />
                                    <span className="am-t">{m.title || "Sem título"}</span>
                                    <span className="am-d">{why || [fmtLength(m.duration), mediaCategoryOf(m)].filter(Boolean).join(" · ")}</span>
                                </button>
                            );
                        }) : <p className="kx-meta am-none">Nenhum vídeo ou áudio{find.trim() ? ` com "${find.trim()}"` : ""} na Mídia.</p>}
                    </div>
                    <span className="am-lab">As marcas dessa gravação</span>
                    <div className="am-srcs" role="radiogroup" aria-label="De onde vêm as marcas">
                        <button type="button" role="radio" aria-checked={source === "now"} disabled={!marked} className={`am-src ${source === "now" ? "is-picked" : ""}`} onClick={() => setSource("now")}>
                            <span className="am-radio" aria-hidden="true" />
                            <span className="am-st"><b>As marcas atuais</b>
                                <span>{marked ? `${marked} de ${total} slides marcados. Use quando você marcou contra essa gravação antes de trocar o arquivo.` : "Nenhum slide marcado ainda."}</span></span>
                        </button>
                        <button type="button" role="radio" aria-checked={source === "lrclib"} className={`am-src ${source === "lrclib" ? "is-picked" : ""}`} onClick={() => setSource("lrclib")}>
                            <span className="am-radio" aria-hidden="true" />
                            <span className="am-st"><b>Do LRCLIB</b>
                                <span>{chosen?.duration > 0 ? `Uma gravação de ${fmtLength(chosen.duration)}, o tamanho de “${chosen.title}”.` : "Uma gravação do mesmo tamanho da escolhida acima."}</span></span>
                        </button>
                        {source === "lrclib" && (
                            <div className="am-lr" role="radiogroup" aria-label="Gravações do LRCLIB">
                                {lr?.loading && <span className="kx-meta"><Icon name="refresh" size={12} /> Buscando no LRCLIB…</span>}
                                {lr?.error && <span className="kx-meta">{lr.error} <Btn small onClick={() => setLr(null)}>Tentar de novo</Btn></span>}
                                {lr?.results && !ranked.length && <span className="kx-meta">Nenhuma gravação com tempos de "{query}" no LRCLIB.</span>}
                                {!chosen && ranked.length > 0 && <span className="kx-meta">Escolha a gravação acima para ver qual tem o mesmo tamanho.</span>}
                                {chosen && ranked.map((r, i) => (
                                    <button key={r.id} type="button" role="radio" aria-checked={i === lrPick} className={`am-row is-lr ${i === lrPick ? "is-picked" : ""}`} onClick={() => setLrPick(i)}>
                                        <span className="am-t">{[r.title, r.artist].filter(Boolean).join(" — ")}</span>
                                        <span className="am-d">{[fmtLength(r.duration), r.length === "other" ? "outro tamanho" : "", `${r.matched} de ${r.total} slides`].filter(Boolean).join(" · ")}</span>
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>
                </div>
                <div className="im-foot">
                    <span className="kx-meta sm-src">Alguns segundos. Nada muda até você usar.</span>
                    <Btn kind="brand" onClick={use} disabled={!ready} title={!chosen ? "Escolha a gravação com as marcas" : !ready ? "Escolha de onde vêm as marcas" : undefined}>Trazer marcas</Btn>
                    <Btn onClick={onClose}>Cancelar</Btn>
                </div>
            </div>
        </>
    );
}
