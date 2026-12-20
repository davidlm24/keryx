import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import Icon from "./Icon";
import { Btn } from "./kx";
import { cutsBand, cutsCount, cutsWhy } from "@/lib/console/videoCuts";

// "Achar os cortes da letra" in Marcar os tempos (owner 2026-12-16, mockup
// "Marcas sem IA", quadro D; D1 = C, D2 = B): only for a video of the
// computer, only when the operator presses it — pressing says the video
// carries the lyrics, so snapping to its cuts is always right. The main
// process reads them (electron/videoCuts.cjs, the installer's ffmpeg; the
// preview server runs the same module); the rules are
// src/lib/console/videoCuts.js. Kept apart from SyncView, which only wires
// the cuts to its keys, its markers and its marks.

const bridgeOf = () => (typeof window !== "undefined" ? window.keryxDesktop?.videoCuts : null);
const isYouTube = (url) => /youtu\.?be/.test(String(url || ""));
let FFMPEG = null; // asked once a page life: { ffmpeg }
const POLL_MS = 300;

// The reading of one video's cuts: { cuts, reading, crop, why, find, cancel }.
// `cuts` is null until read; a new file forgets them (and the band of the text).
export function useVideoCuts({ media, video, mediaOnly, slides, failed, duration }) {
    const bridge = useRef(bridgeOf()).current;
    const [ffmpeg, setFfmpeg] = useState(FFMPEG);
    const [cuts, setCuts] = useState(null);
    const [reading, setReading] = useState(null); // { pct } while ffmpeg reads
    const [error, setError] = useState("");
    const [crop, setCrop] = useState(null); // the band of the text read last, fractions
    const job = useRef(null); // { id, timer }
    useEffect(() => {
        if (!bridge || FFMPEG) return;
        let alive = true;
        bridge.call("status").then((r) => { FFMPEG = r?.data || { ffmpeg: false }; if (alive) setFfmpeg(FFMPEG); }, () => {});
        return () => { alive = false; };
    }, [bridge]);
    const stop = useCallback(() => {
        const j = job.current;
        job.current = null;
        if (!j) return;
        clearInterval(j.timer);
        bridge?.call("cancel", { id: j.id }).catch?.(() => {});
    }, [bridge]);
    // A new file: its own cuts.
    useEffect(() => { stop(); setCuts(null); setReading(null); setError(""); setCrop(null); }, [media, stop]);
    useEffect(() => stop, [stop]);
    const why = cutsWhy({ video, youtube: isYouTube(media), mediaOnly, slides, bridge: Boolean(bridge), ffmpeg: ffmpeg ? ffmpeg.ffmpeg : true, failed });
    const find = async (band = null) => {
        if (why || job.current) return;
        setError("");
        setReading({ pct: 0 });
        let r;
        try { r = await bridge.call("start", { url: media, crop: band, duration }); } catch (err) { r = { error: { message: err?.message || "Não foi possível ler os cortes." } }; }
        if (r?.error || !r?.data?.id) { setReading(null); setError(r?.error?.message || "Não foi possível ler os cortes."); return; }
        const id = r.data.id;
        const timer = setInterval(async () => {
            if (job.current?.id !== id) return;
            let p;
            try { p = await bridge.call("poll", { id }); } catch (err) { p = { error: { message: err?.message || "Não foi possível ler os cortes." } }; }
            if (job.current?.id !== id) return;
            if (p?.error) { stop(); setReading(null); setError(p.error.message); return; }
            const s = p.data;
            if (s.phase === "reading") { setReading({ pct: s.pct || 0 }); return; }
            clearInterval(timer);
            job.current = null;
            setReading(null);
            if (s.phase === "done") { setCuts(s.cuts || []); setCrop(band); }
            else if (s.phase === "failed") setError(s.error || "Não foi possível ler os cortes.");
        }, POLL_MS);
        job.current = { id, timer };
    };
    const cancel = () => { stop(); setReading(null); };
    return { cuts, reading, error, crop, why, find, cancel, clearError: () => setError("") };
}

// The header's door (D2 = B): the button until read, then "18 cortes".
export function CutsButton({ vc }) {
    if (vc.cuts) return <span className="kx-meta sync-cuts-n" title="Os cortes da imagem: os triângulos na régua. Gravando, o Espaço gruda no mais próximo (Alt + Espaço marca exato)">{cutsCount(vc.cuts.length)}</span>;
    return <Btn small disabled={Boolean(vc.why) || Boolean(vc.reading)} onClick={() => vc.find()} title={vc.why || "Para um vídeo que já traz a letra: acha onde a imagem muda, para as marcas grudarem ali"}><Icon name="scissors" size={12} />Achar os cortes da letra</Btn>;
}

// The bands over the stage: reading (with Cancelar), what was found (Usar os
// cortes, Marcar a faixa do texto…, Dispensar), the band of the text being
// marked, and the marks used (tracejadas until Usar as marcas or Desfazer).
export function CutsNotes({ vc, count, offer, onUse, onDismiss, cropping, onCrop, onCropRead, onCropCancel, result, onCheckNext, onKeep, onUndo }) {
    if (vc.reading) {
        return (
            <div className="sync-note" role="status">
                <span className="sync-note-t">
                    <b>Lendo os cortes do vídeo… {vc.reading.pct}%</b>
                    <span>{vc.crop || cropping ? "Só na faixa do texto." : "A imagem toda: cada troca de imagem de repente é um corte."}</span>
                    <span className="sync-bar" aria-hidden="true"><i style={{ width: `${vc.reading.pct}%` }} /></span>
                </span>
                <Btn small onClick={vc.cancel}>Cancelar</Btn>
            </div>
        );
    }
    if (vc.error) {
        return (
            <div className="sync-note is-warn" role="alert">
                <Icon name="warn" className="sync-warn" />
                <span className="sync-note-t"><b>Os cortes não foram lidos</b><span>{vc.error}</span></span>
                <Btn small onClick={vc.clearError}>Fechar</Btn>
            </div>
        );
    }
    if (cropping) {
        return (
            <div className="sync-note is-ask" role="status">
                <span className="sync-note-t">
                    <b>Marque a faixa do texto</b>
                    <span>Arraste o retângulo e os cantos até cobrir onde a letra aparece. Os cortes são lidos de novo só ali.</span>
                </span>
                <Btn small kind="brand" onClick={onCropRead}>Ler os cortes nesta faixa</Btn>
                <Btn small onClick={onCropCancel}>Cancelar</Btn>
            </div>
        );
    }
    if (result) {
        const { dashed, lows } = result;
        return (
            <div className="sync-note is-ask" role="status">
                <span className="sync-note-t">
                    <b>{dashed} {dashed === 1 ? "marca" : "marcas"} dos cortes do vídeo{lows ? ` · ${lows} para conferir` : ""}</b>
                    <span>{lows ? "Tracejadas até você usar. As laranja são as trocas duvidosas ou estimadas: toque um pouco antes e confira." : "Tracejadas até você usar. Toque e confira; mexer numa marca muda só ela."}</span>
                </span>
                {lows > 0 && <Btn small onClick={onCheckNext}>Conferir a próxima</Btn>}
                <Btn small kind="brand" onClick={onKeep}>Usar as marcas</Btn>
                <Btn small onClick={onUndo}>Desfazer</Btn>
            </div>
        );
    }
    if (!vc.cuts || !offer) return null;
    const band = cutsBand(vc.cuts.length, count, { cropped: Boolean(vc.crop) });
    return (
        <div className={`sync-note ${band.warn ? "is-warn" : "is-ask"}`} role="status">
            {band.warn && <Icon name="warn" className="sync-warn" />}
            <span className="sync-note-t"><b>{band.title}</b><span>{band.text}</span></span>
            {band.use && <Btn small kind={band.warn ? "" : "brand"} onClick={onUse}>{band.use}</Btn>}
            {band.crop && <Btn small onClick={onCrop}>{vc.crop ? "Mudar a faixa do texto…" : "Marcar a faixa do texto…"}</Btn>}
            <Btn small onClick={onDismiss}>Dispensar</Btn>
        </div>
    );
}

// The band of the text (D1 = C): a rectangle over the picture of the video
// (its content box, letterbox left out), moved by its body and resized by its
// corners; fractions of the frame, the lower third at first.
export const CROP_START = { x: 0.1, y: 0.58, w: 0.8, h: 0.28 };
const MIN = 0.06;
const clamp01 = (v) => Math.max(0, Math.min(1, v));

export function CropBox({ videoRef, value, onChange }) {
    const [box, setBox] = useState(null); // the picture's box inside the stage, px
    const drag = useRef(null);
    useLayoutEffect(() => {
        const el = videoRef.current;
        const stage = el?.parentElement;
        if (!el || !stage) return undefined;
        const measure = () => {
            const s = stage.getBoundingClientRect();
            const r = el.getBoundingClientRect();
            const vw = el.videoWidth || 16, vh = el.videoHeight || 9;
            const k = Math.min(r.width / vw, r.height / vh);
            const w = vw * k, h = vh * k;
            setBox({ left: r.left - s.left + (r.width - w) / 2, top: r.top - s.top + (r.height - h) / 2, width: w, height: h });
        };
        measure();
        const ro = new ResizeObserver(measure);
        ro.observe(el);
        el.addEventListener("loadedmetadata", measure);
        return () => { ro.disconnect(); el.removeEventListener("loadedmetadata", measure); };
    }, [videoRef]);
    if (!box) return null;
    const down = (part) => (e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        e.stopPropagation();
        e.currentTarget.setPointerCapture?.(e.pointerId);
        drag.current = { part, x: e.clientX, y: e.clientY, from: value };
    };
    const move = (e) => {
        const d = drag.current;
        if (!d) return;
        const dx = (e.clientX - d.x) / box.width, dy = (e.clientY - d.y) / box.height;
        const f = d.from;
        let { x, y, w, h } = f;
        if (d.part === "move") { x = clamp01(Math.min(1 - w, f.x + dx)); y = clamp01(Math.min(1 - h, f.y + dy)); }
        else {
            const right = f.x + f.w, bottom = f.y + f.h;
            if (d.part.includes("w")) { x = clamp01(Math.min(right - MIN, f.x + dx)); w = right - x; }
            if (d.part.includes("e")) { w = Math.max(MIN, Math.min(1 - f.x, f.w + dx)); }
            if (d.part.includes("n")) { y = clamp01(Math.min(bottom - MIN, f.y + dy)); h = bottom - y; }
            if (d.part.includes("s")) { h = Math.max(MIN, Math.min(1 - f.y, f.h + dy)); }
        }
        onChange({ x, y, w, h });
    };
    const up = () => { drag.current = null; };
    // The keyboard: arrows move it 1 % (Shift 5 %).
    const key = (e) => {
        const step = e.shiftKey ? 0.05 : 0.01;
        const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
        if (!d) return;
        e.preventDefault();
        e.stopPropagation();
        onChange({ ...value, x: clamp01(Math.min(1 - value.w, value.x + d[0])), y: clamp01(Math.min(1 - value.h, value.y + d[1])) });
    };
    const pct = (v) => `${v * 100}%`;
    return (
        <div className="sync-crop-area" style={{ left: box.left, top: box.top, width: box.width, height: box.height }}>
            <div className="sync-crop" role="group" tabIndex={0} aria-label="Faixa do texto · setas movem, Shift 5 %" onKeyDown={key}
                style={{ left: pct(value.x), top: pct(value.y), width: pct(value.w), height: pct(value.h) }}
                onPointerDown={down("move")} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
                <span className="sync-crop-l">Faixa do texto</span>
                {["nw", "ne", "sw", "se"].map((c) => <i key={c} className={`sync-crop-h is-${c}`} onPointerDown={down(c)} onPointerMove={move} onPointerUp={up} onPointerCancel={up} />)}
            </div>
        </div>
    );
}
