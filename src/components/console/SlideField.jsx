import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import Icon from "./Icon";
import { lastInputWasKeyboard } from "./useDialogFocus";
import { Btn } from "./kx";
import { EMPTY_WORDS, becomes, countSlides } from "@/lib/console/slideText";
import { openInView } from "@/lib/console/keepInView";
import { fmtTime, parseTime } from "@/lib/console/lyricSync";

const isMark = (v) => Number.isFinite(v);

// A time typed in the slide's row (m:ss.cc); Enter or leaving the field
// keeps it, Esc puts back what was there, empty clears the mark; one that is
// not a time is told (onBad) and what was there comes back (DEZ-223).
// `autoFocus`: open only while it is written (a repetition's, SlideRepeat.jsx).
// `guess`: where a slide with no time comes in on air ("≈ 0:31.4", grey).
export function TimeField({ value, guess = "", onCommit, onBad, sug = false, low = false, disabled = false, label = "Tempo do slide", autoFocus = false }) {
    const [text, setText] = useState(null);
    const cancelled = useRef(false);
    const byKeys = useRef(false); // reached with Tab: Enter and Esc leave it on its slide's row
    const field = useRef(null);
    useLayoutEffect(() => { if (autoFocus) { field.current?.focus({ preventScroll: true }); field.current?.select(); } }, []); // eslint-disable-line react-hooks/exhaustive-deps
    const shown = text ?? (isMark(value) ? fmtTime(value) : "");
    const commit = () => {
        if (cancelled.current) { cancelled.current = false; setText(null); return; }
        if (text === null) return;
        const v = parseTime(text);
        setText(null);
        if (v !== undefined) onCommit(v);
        else onBad?.();
    };
    const bad = text !== null && parseTime(text) === undefined;
    return (
        <input ref={field} disabled={disabled} aria-invalid={bad || undefined} className={`sync-time ${bad ? "is-bad" : ""} ${sug && isMark(value) ? "is-sug" : ""} ${low && isMark(value) ? "is-low" : ""}`} value={shown} placeholder={guess || "—"} title={guess && !isMark(value) ? "Entra por estimativa · Aqui marca" : undefined} aria-label={`${label} (m:ss.cc)`} spellCheck={false}
            onClick={(e) => e.stopPropagation()} onChange={(e) => setText(e.target.value)} onFocus={() => { byKeys.current = !autoFocus && lastInputWasKeyboard(); }} onBlur={commit}
            onKeyDown={(e) => {
                if (e.key !== "Enter" && e.key !== "Escape") return;
                e.preventDefault();
                e.stopPropagation();
                cancelled.current = e.key === "Escape";
                const row = byKeys.current ? e.currentTarget.closest(".sync-ln, .sync-row")?.querySelector("button:is(.sync-slide, .sync-txt)") : null;
                e.currentTarget.blur();
                row?.focus({ preventScroll: true });
            }} />
    );
}

// Marcar os tempos › the slides changed in the list (owner 2026-12-26, request
// 1; slideText.js has the rules, SyncView.jsx the page): the bar over the list
// and what a row becomes while its slide is edited or cut in two.

// The bar: the gold slide's name and its actions, [{ label, icon, title, run, short? }]
// (`why`: off, with the reason in the tooltip; `menu`: it opens one, `on`: it has
// something set). In a narrow column the name
// goes first, then the words of the `short` ones; the glyph and the tooltip
// stay. A `long` name is never cut: a short one that is off gives its word before.
export function SlideBar({ name, long = false, acts }) {
    return (
        <div className={`sync-lbar ${long ? "is-long" : ""}`} role="toolbar" aria-label={`Letra · ${name}`}>
            <div className="sync-lbar-in">
                <b className="sync-lbar-n">{name}</b>
                {acts.map(({ label, icon, title, why, run, short, menu, on }) => (
                    <Btn key={icon} small className={short ? "is-short" : on ? "is-on" : ""} aria-haspopup={menu ? "menu" : undefined} disabled={Boolean(why)} title={why || title} onClick={run}>
                        <Icon name={icon} size={14} /><span>{label}</span>
                    </Btn>
                ))}
            </div>
        </div>
    );
}

// The open row stays whole in the list's view, under the bar, when it opens (the
// bar acts on a slide the list may have scrolled away from) and as it grows.
function useOpenInView(area = null) {
    const ref = useRef(null);
    useLayoutEffect(() => {
        const row = ref.current;
        const box = row?.closest(".sync-host");
        if (!box) return undefined;
        const show = () => {
            const top = box.getBoundingClientRect().top - box.scrollTop;
            const over = parseFloat(getComputedStyle(box).scrollPaddingTop) || 0;
            const r = row.getBoundingClientRect();
            const el = area?.current;
            const line = el ? el.value.slice(0, el.selectionStart).split("\n").length - 1 : 0;
            const caret = el ? { start: el.getBoundingClientRect().top - top + line * (parseFloat(getComputedStyle(el).lineHeight) || 20) } : null;
            const to = openInView({ scroll: box.scrollTop + over, size: box.clientHeight - over }, { start: r.top - top, end: r.bottom - top }, { caret });
            if (to !== null) box.scrollTop = Math.max(0, to - over);
        };
        show();
        const grows = new ResizeObserver(show);
        grows.observe(row);
        // Its group may be opening too (F2 with it folded).
        const t = setTimeout(show, 240);
        return () => { grows.disconnect(); clearTimeout(t); };
    }, [area]);
    return ref;
}

// The slide's rows as they are in the lyrics. Every key typed is text; Ctrl +
// Enter is Pronto, Esc Cancelar (the page also keeps it on a press outside).
export function SlideField({ n, value, add = false, onChange, onDone, onCancel, onDrop = null }) {
    const area = useRef(null);
    useLayoutEffect(() => {
        const el = area.current;
        if (!el) return;
        el.focus({ preventScroll: true });
        el.setSelectionRange(el.value.length, el.value.length);
    }, []);
    const row = useOpenInView(area);
    const empty = !countSlides(value);
    return (
        <div ref={row} role="listitem" className="sync-row sync-open">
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
    const row = useOpenInView();
    const near = (e, i) => {
        const r = e.currentTarget.getBoundingClientRect();
        return Math.max(1, Math.min(lines.length - 1, i + (e.clientY > r.top + r.height / 2 ? 1 : 0)));
    };
    return (
        <div ref={row} role="listitem" className="sync-row sync-open">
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
