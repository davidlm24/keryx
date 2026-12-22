import React, { useRef, useState } from "react";
import { Btn, Field, Row } from "./kx";
import { useDialogFocus } from "./useDialogFocus";
import { songPick, songMediaNote } from "@/lib/console/songPick";

// The song a video or an audio of the Mídia is synced with (owner 2026-11-10;
// since 2026-12-07 asked by Editar vídeo's "Marcar os tempos com uma letra…" and
// "Trocar a letra…", MediaEditor.jsx): the songs already using the file
// first, then every song with a search. The host decides what choosing does.
export default function SongPickDialog({ media, songs, onPick, onClose, heading = "Marcar os tempos com uma letra", hint = "" }) {
    const [q, setQ] = useState("");
    const boxRef = useRef(null);
    const inputRef = useRef(null);
    useDialogFocus(boxRef, true, { onEsc: onClose });
    const { using, others } = songPick(media, songs, q);
    const first = using[0] || others[0] || null;
    const row = (s) => <Row key={s.id} single icon="music" title={s.title || "Sem título"} meta={songMediaNote(s, media) || s.artist || undefined} onClick={() => onPick(s)} />;
    return (
        <>
            <div className="scrim is-dim confirm-scrim" onClick={onClose} />
            <div ref={boxRef} className="dialog confirm-dialog songpick" role="dialog" aria-modal="true" aria-label={heading}
                onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); onClose(); } }}>
                <div className="kx-section" style={{ color: "var(--fg-1)" }}>{heading}</div>
                <span className="kx-meta">{hint || `${media.title || "Este arquivo"} · escolha a música.`}</span>
                <Field icon="search" inputRef={inputRef} value={q} onChange={setQ} placeholder="Buscar música…" inputProps={{ autoFocus: true, "aria-label": "Buscar música" }}
                    onKeyDown={(e) => { if (e.key === "Enter" && first) { e.preventDefault(); onPick(first); } }} />
                <div className="songpick-list">
                    {using.length > 0 && <div className="listhead"><span className="kx-section">Usam este arquivo</span></div>}
                    {using.map(row)}
                    {others.length > 0 && <div className="listhead"><span className="kx-section">{using.length ? "Todas as músicas" : "Músicas"}</span></div>}
                    {others.map(row)}
                    {!using.length && !others.length && <p className="kx-meta songpick-none">{q.trim() ? `Nenhuma música com "${q.trim()}".` : "Nenhuma música nas Letras ainda."}</p>}
                </div>
                <div style={{ display: "flex", gap: "var(--space-2)", justifyContent: "flex-end" }}>
                    <Btn onClick={onClose}>Cancelar</Btn>
                </div>
            </div>
        </>
    );
}
