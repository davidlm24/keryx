import React, { useEffect, useRef } from "react";
import Icon from "./Icon";
import { Btn } from "./kx";
import { EMPTY_WORDS, becomes, countSlides } from "@/lib/console/slideText";

// Marcar os tempos › the slides changed in the list (owner 2026-12-26, request
// 1; slideText.js has the rules, SyncView.jsx the page): the bar over the list
// and what a row becomes while its slide is edited or cut in two.

// The bar: the gold slide's name and its actions, [{ label, icon, title, run, short? }]
// (`why`: off, with the reason in the tooltip). In a narrow column the name
// goes first, then the words of the `short` ones; the glyph and the tooltip stay.
export function SlideBar({ name, acts }) {
    return (
        <div className="sync-lbar" role="toolbar" aria-label={`Letra · ${name}`}>
            <div className="sync-lbar-in">
                <b className="sync-lbar-n">{name}</b>
                {acts.map(({ label, icon, title, why, run, short }) => (
                    <Btn key={label} small className={short ? "is-short" : ""} disabled={Boolean(why)} title={why || title} onClick={run}>
                        <Icon name={icon} size={14} /><span>{label}</span>
                    </Btn>
                ))}
            </div>
        </div>
    );
}

// The slide's rows as they are in the lyrics. Every key typed is text; Ctrl +
// Enter is Pronto, Esc Cancelar (the page also keeps it on a press outside).
export function SlideField({ n, value, add = false, onChange, onDone, onCancel, onDrop = null }) {
    const area = useRef(null);
    useEffect(() => {
        const el = area.current;
        if (!el) return;
        el.focus({ preventScroll: true });
        el.setSelectionRange(el.value.length, el.value.length);
    }, []);
    const empty = !countSlides(value);
    return (
        <div role="listitem" className="sync-row sync-open">
            <span className="n">{n}</span>
            <div className="sync-open-in">
                <textarea ref={area} className="kx-input sync-ta" value={value} rows={Math.max(2, value.split("\n").length)} spellCheck={false}
                    aria-label={add ? "A letra do slide novo" : `A letra do slide ${n}`} placeholder={add ? "A letra do slide novo" : undefined}
                    onChange={(e) => onChange(e.target.value)}
                    onKeyDown={(e) => {
                        const done = e.key === "Enter" && (e.ctrlKey || e.metaKey);
                        if (!done && e.key !== "Escape") return;
                        e.preventDefault(); e.stopPropagation();
                        if (done) onDone(); else onCancel();
                    }} />
                <div className="sync-open-f">
                    <span className={`kx-meta ${empty && !add ? "is-warn" : ""}`} role="status">{empty ? (add ? "" : EMPTY_WORDS) : becomes(countSlides(value))}</span>
                    {empty && onDrop && <Btn small onClick={onDrop}>Excluir slide…</Btn>}
                    <Btn small onClick={onCancel} title="Esc">Cancelar</Btn>
                    <Btn small kind="brand" disabled={empty} onClick={onDone} title="Ctrl+Enter">Pronto</Btn>
                </div>
            </div>
        </div>
    );
}

// Dividir a slide of three lines or more: the line that cuts it follows the
// pointer, and a click cuts there; ↑ ↓ and Enter do the same (the page's keys).
export function SlideCut({ n, lines, at, onAt, onCut, onCancel }) {
    const box = useRef(null);
    useEffect(() => { box.current?.focus({ preventScroll: true }); }, []);
    const near = (e, i) => {
        const r = e.currentTarget.getBoundingClientRect();
        return Math.max(1, Math.min(lines.length - 1, i + (e.clientY > r.top + r.height / 2 ? 1 : 0)));
    };
    return (
        <div role="listitem" className="sync-row sync-open">
            <span className="n">{n}</span>
            <div className="sync-open-in">
                <div ref={box} className="sync-cutter" tabIndex={0} role="slider" aria-orientation="vertical" aria-label="Onde dividir o slide" aria-valuemin={1} aria-valuemax={lines.length - 1} aria-valuenow={at} aria-valuetext={`antes de “${lines[at]}”`}>
                    {lines.map((line, i) => (
                        <span key={i} className={i === at ? "is-cut" : ""} onPointerMove={(e) => { const to = near(e, i); if (to !== at) onAt(to); }} onClick={(e) => onCut(near(e, i))}>{line}</span>
                    ))}
                </div>
                <div className="sync-open-f">
                    <span className="kx-meta" />
                    <Btn small onClick={onCancel} title="Esc">Cancelar</Btn>
                    <Btn small kind="brand" onClick={() => onCut(at)} title="Enter">Dividir aqui</Btn>
                </div>
            </div>
        </div>
    );
}
