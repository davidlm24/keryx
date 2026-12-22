import React, { useEffect, useMemo, useRef, useState } from "react";
import Icon from "./Icon";
import { Btn, Field, Seg } from "./kx";
import { useDialogFocus } from "./useDialogFocus";
import { refRows } from "@/lib/console/marksAlign";
import { rankRecordings, fmtLength } from "@/lib/console/lrcPick";

// Marcar os tempos › Buscar marcas ▾ › "De outra gravação da Mídia…"
// (owner 2026-12-16, mockup "Marcas sem IA", quadro B, B1 = B): two
// questions — which recording has the marks (the reference: a video or an
// audio of the computer in the Mídia; the song's own file and a YouTube link
// off, with why) and where its marks come from: the marks the song has now
// (marked against that recording before the file was swapped), or a
// recording on LRCLIB of the reference's length (±3 s, the most slides
// found). Chosen from the start: the current marks when there are some,
// else LRCLIB. Nothing changes until the page's Usar: the dialog closes and
// the page's gold band runs it. Windows order: the action, then Cancelar.
const TABS = [["all", "Vídeos e áudios"], ["video", "Vídeos"], ["audio", "Áudios"]];

export default function AlignDialog({ media = [], current = "", was = "", playName = "", title = "", artist = "", slides = [], firsts = null, total = 0, marked = 0, onRun, onClose }) {
    const bridge = useRef(window.keryxDesktop?.lyrics || null);
    const boxRef = useRef(null);
    useDialogFocus(boxRef, true);
    const [tab, setTab] = useState("all");
    const [query, setQuery] = useState("");
    const rows = refRows(media, { current, tab, query, prefer: title });
    // At first: the file the song had when the page opened (the marks were
    // made against it) when it was swapped here, else one named like the song.
    const [refId, setRefId] = useState(() => {
        const usable = refRows(media, { current, prefer: title }).filter((r) => !r.off);
        return (usable.find((r) => was && r.row.file_url === was) || usable[0])?.id || null;
    });
    const ref = refRows(media, { current }).find((r) => r.id === refId && !r.off) || null;
    const [source, setSource] = useState(marked ? "current" : "lrclib");
    // LRCLIB: asked once, ranked against the reference's length.
    const [lrc, setLrc] = useState({ state: "idle" });
    const ask = async () => {
        setLrc({ state: "loading" });
        try {
            if (!bridge.current) throw new Error("A busca na internet funciona no KERYX do computador.");
            const res = await bridge.current.call("recordings", (artist ? `${title} – ${artist}` : title).trim());
            if (res?.error) throw new Error(res.error.status === 0 || res.error.status >= 500 ? "Sem internet agora" : res.error.message);
            setLrc({ state: "ready", results: res.data?.results || [] });
        } catch (err) {
            setLrc({ state: "error", message: navigator.onLine === false ? "Sem internet agora" : err.message || "Sem internet agora" });
        }
    };
    useEffect(() => { if (source === "lrclib" && lrc.state === "idle") ask(); }, [source]); // eslint-disable-line react-hooks/exhaustive-deps
    const duration = ref?.row?.duration > 0 ? ref.row.duration : null;
    const at = (firsts || []).join(); // the page makes the list anew on every render
    const ranked = useMemo(() => (lrc.state === "ready" ? rankRecordings(lrc.results, { slides, firsts, duration }).filter((r) => r.usable && !r.few).slice(0, 4) : []), [lrc, slides, at, duration]); // eslint-disable-line react-hooks/exhaustive-deps
    const fits = (r) => r.length !== "other";
    const [recId, setRecId] = useState(null);
    const rec = ranked.find((r) => r.id === recId && fits(r)) || ranked.find(fits) || null;
    const ready = Boolean(ref) && (source === "current" ? marked > 0 : Boolean(rec));
    const run = () => { if (ready) onRun({ row: ref.row, source, recording: source === "lrclib" ? rec : null }); };

    const lrcLine = lrc.state === "loading" ? "Buscando no LRCLIB…"
        : lrc.state === "error" ? lrc.message
        : lrc.state === "ready" && !ranked.length ? "Nenhuma gravação com tempo para esta letra no LRCLIB."
        : duration ? `Uma gravação de ${fmtLength(duration)}, o tamanho de “${ref.title}”.` : "Uma gravação do tamanho da referência.";
    return (
        <>
            <div className="scrim is-dim confirm-scrim" onClick={onClose} />
            <div ref={boxRef} className="dialog confirm-dialog import-dialog sync-marks align-dialog" role="dialog" aria-modal="true" aria-label="Trazer marcas de outra gravação">
                <div className="sm-head">
                    <span className="sm-h">Trazer marcas de outra gravação</span>
                    <span className="kx-meta">As marcas de uma gravação passam para “{playName}” pela harmonia, mesmo com outra introdução ou um refrão a menos.</span>
                </div>
                <div className="sm-body">
                    <span className="al-lab">A gravação com as marcas</span>
                    <div className="al-find">
                        <Seg small label="Tipo de arquivo" value={tab} onChange={setTab} options={TABS} />
                        <Field value={query} onChange={setQuery} placeholder="Buscar na Mídia…" label="Buscar na Mídia" />
                    </div>
                    <div className="sm-list al-files" role="radiogroup" aria-label="Gravações da Mídia">
                        {rows.length ? rows.map((r) => (
                            <button key={r.id} type="button" role="radio" aria-checked={r.id === ref?.id} disabled={Boolean(r.off)}
                                className={`sm-row al-file ${r.id === ref?.id ? "is-pick" : ""}`} onClick={() => setRefId(r.id)}>
                                <Icon name={r.icon} size={16} />
                                <span className="sm-ttl"><b>{r.title}</b></span>
                                <span className="sm-dur">{r.off || r.sub}</span>
                            </button>
                        )) : <span className="kx-meta">{query.trim() ? `Nenhum vídeo ou áudio com "${query.trim()}" na Mídia.` : "Nenhum vídeo ou áudio na Mídia."}</span>}
                    </div>
                    <span className="al-lab">As marcas dessa gravação</span>
                    <div className="al-src" role="radiogroup" aria-label="De onde vêm as marcas">
                        <button type="button" role="radio" aria-checked={source === "current"} disabled={!marked}
                            className={`sm-row al-opt ${source === "current" ? "is-pick" : ""}`} onClick={() => setSource("current")}>
                            <span className="sm-radio" aria-hidden="true" />
                            <span className="sm-main">
                                <b>As marcas atuais</b>
                                <span className="kx-meta">{marked ? `${marked} de ${total} slides. Use quando você marcou contra ${ref ? `“${ref.title}”` : "essa gravação"} antes de trocar o arquivo.` : "A música ainda não tem marcas."}</span>
                            </span>
                        </button>
                        <button type="button" role="radio" aria-checked={source === "lrclib"} disabled={lrc.state === "error"}
                            className={`sm-row al-opt ${source === "lrclib" ? "is-pick" : ""}`} onClick={() => setSource("lrclib")}>
                            <span className="sm-radio" aria-hidden="true" />
                            <span className="sm-main">
                                <b>Do LRCLIB</b>
                                <span className="kx-meta">{lrcLine}</span>
                            </span>
                        </button>
                        {source === "lrclib" && ranked.length > 0 && (
                            <div className="sm-list al-recs" role="radiogroup" aria-label="Gravações do LRCLIB">
                                {ranked.map((r) => (
                                    <button key={r.id} type="button" role="radio" aria-checked={r.id === rec?.id} disabled={!fits(r)}
                                        className={`sm-row al-file ${r.id === rec?.id ? "is-pick" : ""}`} onClick={() => setRecId(r.id)}>
                                        <Icon name="globe" size={16} />
                                        <span className="sm-ttl"><b>{[r.title, r.artist].filter(Boolean).join(" · ")}</b></span>
                                        <span className="sm-dur">{fits(r) ? `${fmtLength(r.duration)} · ${r.matched} de ${r.total} slides` : `${fmtLength(r.duration)} · outro tamanho`}</span>
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>
                </div>
                <div className="im-foot">
                    <span className="kx-meta sm-src">Alguns segundos. Nada muda até você usar.</span>
                    <Btn kind="brand" disabled={!ready} onClick={run}>Trazer marcas</Btn>
                    <Btn onClick={onClose}>Cancelar</Btn>
                </div>
            </div>
        </>
    );
}
