import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Seg } from "./kx";
import { useDialogFocus } from "./useDialogFocus";
import { useThemes, useLibrary } from "./useConsoleData";
import { useStamp } from "./useConsole";
import { songContent, songStart } from "@/lib/console/content";
import { readSaved } from "@/lib/console/songRepeats";
import { applyWithFundo } from "@/lib/console/backgroundSpec";
import { emptyState } from "@shared/live-state.mjs";
import { exportBlock, videoLength, videoEnd, jobLine, jobRuns, jobToResume, jobNews } from "@/lib/console/lyricVideo";
import { themeName } from "@/lib/console/themes";

// "Exportar vídeo com a letra…" (owner 2026-11-11, mockup approved): the
// song's slides with the theme chosen (the one in use by default), timed by
// its marks, with its playback's sound, into an MP4 saved where the church
// says (electron/lyricVideo.cjs does it). useExportVideo gives the menus
// their `open(song)` and the dialog to draw; `block(song)` says why the
// command is off (exportBlock).
const bridgeOf = () => (typeof window !== "undefined" ? window.keryxDesktop?.lyricVideo : null);

// The jobs a dialog of this window is showing, which say their own end.
const showing = new Set();
function useJobNews(bridge, id, setJob) {
    useEffect(() => {
        if (!bridge || !id) return undefined;
        showing.add(id);
        const off = bridge.onJob((j) => { if (j.id === id) setJob(j); });
        return () => { showing.delete(id); off(); };
    }, [bridge, id, setJob]);
}

// The console only (DEZ-362): main goes on with an export when the console's
// page loads again, or the window that asked for it closes. It says so once,
// with its Cancelar, and how each one no dialog here shows ended.
//   -> running(): one is being made (the update's countdown waits for it)
export function useExportWatch(say) {
    const bridge = useRef(bridgeOf()).current;
    const job = useRef(null);
    useEffect(() => {
        if (!bridge) return undefined;
        const off = bridge.onJob((j) => {
            if (jobRuns(j)) { job.current = j; return; }
            if (job.current?.id === j.id) job.current = null;
            if (!showing.has(j.id)) say(jobNews(j));
        });
        bridge.call("list").then((r) => {
            const j = jobToResume(r?.data);
            if (!j || showing.has(j.id)) return;
            job.current = j;
            say(jobNews(j), { label: "Cancelar", run: () => bridge.call("cancel", { id: j.id }).catch(() => {}) });
        }).catch(() => {});
        return off;
    }, [bridge, say]);
    return useCallback(() => jobRuns(job.current), []);
}

export function useExportVideo({ themeInUse = null, say } = {}) {
    const [song, setSong] = useState(null);
    const [running, setRunning] = useState(null);
    const [ffmpeg, setFfmpeg] = useState(null);
    const { media } = useLibrary();
    const bridge = useRef(bridgeOf()).current;
    useEffect(() => {
        if (!bridge) return;
        bridge.call("status").then((r) => setFfmpeg(r?.data ? Boolean(r.data.ffmpeg) : null)).catch(() => {});
    }, [bridge]);
    const block = (s) => exportBlock(s, { desktop: Boolean(bridge), ffmpeg, media });
    const open = (s) => {
        const why = block(s);
        if (why) { say?.(why); return; }
        // One at a time: the one already being made shows instead.
        bridge.call("list").then((r) => { const j = jobToResume(r?.data); if (j) setRunning(j); else setSong(s); }).catch(() => setSong(s));
    };
    const dialog = running ? <RunningVideoDialog first={running} onClose={() => setRunning(null)} /> : song ? <ExportVideoDialog song={song} themeInUse={themeInUse} media={media} say={say} onClose={() => setSong(null)} /> : null;
    return { open, dialog, block };
}

function JobBar({ job }) {
    return (
        <div className="vidx-job" role="status">
            <div className="vidx-bar"><i style={{ width: `${job.phase === "done" ? 100 : job.pct || 0}%` }} /></div>
            <span className={`kx-meta ${job.phase === "failed" ? "kx-warn" : ""}`}>{jobLine(job)}</span>
        </div>
    );
}

// An export started before this page loaded, or in another window: how far it
// is, and its Cancelar. Esc closes it and the export goes on (useExportWatch).
function RunningVideoDialog({ first, onClose }) {
    const [job, setJob] = useState(first);
    const boxRef = useRef(null);
    const outRef = useRef(null);
    useDialogFocus(boxRef, true, { onEsc: onClose });
    useEffect(() => { outRef.current?.focus(); }, []);
    const bridge = useRef(bridgeOf()).current;
    useJobNews(bridge, job.id, setJob);
    // It may have ended while this was opening.
    useEffect(() => { bridge?.call("list").then((r) => { const j = (r?.data || []).find((x) => x.id === first.id); if (j) setJob(j); }).catch(() => {}); }, [bridge, first.id]);
    const runs = jobRuns(job);
    return (
        <>
            <div className="scrim is-dim confirm-scrim" onClick={onClose} />
            <div ref={boxRef} className="dialog confirm-dialog vidx" role="dialog" aria-modal="true" aria-label="Exportar vídeo com a letra"
                onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); onClose(); } }}>
                <div className="kx-section" style={{ color: "var(--fg-1)" }}>Exportar vídeo com a letra</div>
                <span className="kx-meta">{job.title}{runs ? " · já está sendo feito, um vídeo de cada vez" : ""}</span>
                <JobBar job={job} />
                <div style={{ display: "flex", gap: "var(--space-2)", justifyContent: "flex-end" }}>
                    <button ref={outRef} type="button" className="kx-btn kx-t" onClick={() => (runs ? bridge.call("cancel", { id: job.id }).catch(() => {}) : onClose())}>{runs ? "Cancelar" : "Fechar"}</button>
                </div>
            </div>
        </>
    );
}

export default function ExportVideoDialog({ song, themeInUse, media, say, onClose }) {
    const themes = useThemes() || [];
    const [themeId, setThemeId] = useState(themeInUse || "");
    const [fade, setFade] = useState("soft");
    const [job, setJob] = useState(null);
    const { stamp } = useStamp(themeId || null);
    const boxRef = useRef(null);
    // While the video is made nothing closes it: Esc stops here all the same (DEZ-400).
    const busy = jobRuns(job);
    const done = job?.phase === "done";
    useDialogFocus(boxRef, true, { onEsc: () => { if (!busy) onClose(); } });
    // The focus starts on Salvar…; while it works Salvar… is off, and it goes
    // to the button that still does something (Cancelar, then Fechar).
    const goRef = useRef(null);
    const outRef = useRef(null);
    useEffect(() => { const t = setTimeout(() => (busy || done ? outRef : goRef).current?.focus(), 0); return () => clearTimeout(t); }, [busy, done]);
    const bridge = useRef(bridgeOf()).current;
    // Its progress (keryx:lyricVideo), this dialog's job only.
    useJobNews(bridge, job?.id, setJob);
    const total = videoLength(song, media);
    const saved = useMemo(() => readSaved(song).slides || [], [song]);
    const slides = saved.length;
    const marked = saved.filter((s) => Number.isFinite(s?.start)).length;
    const save = async () => {
        const t = Date.now();
        const args = { ...songContent(song, {}, themes), kind: "lyrics" };
        const doc = applyWithFundo(emptyState(t), "content.show", stamp("content.show", args), t);
        try {
            const r = await bridge.call("start", { title: song.title, doc, total, fade: fade === "soft" ? 0.4 : 0, audioUrl: song.audio_url, end: videoEnd(song), start: songStart(song)?.at ?? null });
            if (r?.error) { say?.(r.error.message); return; }
            if (r?.data?.canceled) return;
            setJob({ id: r.data.id, phase: "frames", pct: 0 });
        } catch (err) { say?.(err?.message || "Não foi possível fazer o vídeo."); }
    };
    const cancel = () => (busy ? bridge.call("cancel", { id: job.id }) : onClose());
    useEffect(() => { if (done) say?.(jobNews(job)); }, [done]); // eslint-disable-line react-hooks/exhaustive-deps
    return (
        <>
            <div className="scrim is-dim confirm-scrim" onClick={() => { if (!busy) onClose(); }} />
            <div ref={boxRef} className="dialog confirm-dialog vidx" role="dialog" aria-modal="true" aria-label="Exportar vídeo com a letra"
                onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); if (!busy) onClose(); } }}>
                <div className="kx-section" style={{ color: "var(--fg-1)" }}>Exportar vídeo com a letra</div>
                <span className="kx-meta">{song.title || "Música"} · {marked}/{slides} slides marcados · 1080p com o som do playback</span>
                <label className="vidx-row">
                    <span>Tema</span>
                    <select className="pl-pick" value={themeId} disabled={busy} onChange={(e) => setThemeId(e.target.value)} aria-label="Tema do vídeo">
                        <option value="">O padrão</option>
                        {themes.map((t) => <option key={t.id} value={t.id}>{themeName(t) || "Tema sem nome"}{t.id === themeInUse ? " (em uso)" : ""}</option>)}
                    </select>
                </label>
                <div className="vidx-row">
                    <span>Transição</span>
                    <Seg small label="Transição entre slides" value={fade} onChange={setFade} options={[["soft", "Suave"], ["cut", "Corte"]]} />
                </div>
                <p className="vidx-warn">O vídeo já tem a letra: use-o como vídeo, não como o vídeo desta música.</p>
                {job && <JobBar job={job} />}
                <div style={{ display: "flex", gap: "var(--space-2)", justifyContent: "flex-end" }}>
                    {!done && <button ref={goRef} type="button" className="kx-btn kx-btn-brand kx-t" disabled={busy || !bridge} onClick={save}>Salvar…</button>}
                    <button ref={outRef} type="button" className="kx-btn kx-t" onClick={done ? onClose : cancel}>{done ? "Fechar" : "Cancelar"}</button>
                </div>
            </div>
        </>
    );
}
