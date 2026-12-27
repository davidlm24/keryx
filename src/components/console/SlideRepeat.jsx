import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Btn, IconBtn, NumBox } from "./kx";
import { TimeField } from "./SlideField";
import { focusedElement, lastInputWasKeyboard, useDialogFocus } from "./useDialogFocus";
import { chipWord, ordinal, MOST_TIMES } from "@/lib/console/slideRepeat";

// Marcar os tempos › Repete (owner 2026-12-26, request 5; slideRepeat.js has the
// rules, SyncView.jsx the page): the chips under a slide sung several times, one
// per time after the 1st, and the question "Quantas vezes?".

// One time: its ordinal plays from there; its time opens as a field with Aqui and ×
// beside it, inside the chip: over the page they took the clicks meant for the
// chips and the slide under them. `chip`: { i, at, guess, cls }.
function RepeatChip({ chip: { i, at, guess, cls }, onPlay, onTime, onBad }) {
    const [open, setOpen] = useState(false);
    // Opened and closed from the keyboard, the focus is on its time again; with
    // the mouse in it nothing keeps the focus: the live keys are free.
    const time = useRef(null);
    const byKeys = useRef(false);
    useLayoutEffect(() => {
        if (open || !byKeys.current) return;
        byKeys.current = false;
        if (lastInputWasKeyboard() && !focusedElement()) time.current?.focus({ preventScroll: true });
    }, [open]);
    const marked = Number.isFinite(at);
    const name = `${ordinal(i)} vez`;
    // Pressed with the mouse, they leave the focus in the field: leaving it closes them.
    const act = (run) => ({ onMouseDown: (e) => e.preventDefault(), onClick: () => { setOpen(false); run(); } });
    return (
        <span className={`sync-chip ${marked ? "" : "is-off"} ${cls}`} onBlur={(e) => { if (!open || e.currentTarget.contains(e.relatedTarget)) return; if (e.relatedTarget) byKeys.current = false; setOpen(false); }}>
            <button type="button" className="sync-chip-o" onClick={() => onPlay(i)} title={marked || Number.isFinite(guess) ? `Tocar da ${name}` : `${name} · sem tempo`}>{ordinal(i)}</button>
            {open
                ? <TimeField value={at} autoFocus onBad={onBad} label={`Tempo da ${name}`} onCommit={(v) => onTime(i, v)} />
                : <button ref={time} type="button" className="sync-chip-t" onClick={() => { byKeys.current = lastInputWasKeyboard(); setOpen(true); }} title={`${!marked && Number.isFinite(guess) ? "Entra por estimativa · " : ""}Escrever, marcar aqui ou tirar o tempo da ${name}`}>{chipWord(at, guess)}</button>}
            {open && <span className="sync-chip-acts">
                <Btn small title={`Marcar a ${name} no tempo de agora`} {...act(() => onTime(i))}>Aqui</Btn>
                <IconBtn small name="x" title={`Tirar o tempo da ${name}`} disabled={!marked} {...act(() => onTime(i, null))} />
            </span>}
        </span>
    );
}

// `word`: "5x", the same menu as the bar's. `note`: why nothing counts.
export function RepeatChips({ k, word, why = "", onMenu, chips = [], note = "", onPlay, onTime, onBad }) {
    return (
        <div className="sync-again" role="group" aria-label={`Repetições do slide ${k + 1}`}>
            <button type="button" className="sync-chip-n" disabled={Boolean(why)} title={why || "Mudar quantas vezes"} aria-haspopup="menu" onClick={(e) => onMenu(e.currentTarget)}>{word}</button>
            {chips.map((chip) => <RepeatChip key={chip.i} chip={chip} onPlay={onPlay} onTime={onTime} onBad={onBad} />)}
            {note && <span className="sync-again-note">{note}</span>}
        </div>
    );
}

// Outro…: 2 to 99. Enter uses it; Esc is the page's (escRef), as the scrim's Cancelar.
export function RepeatDialog({ value, onUse, onClose }) {
    const box = useRef(null);
    const n = useRef(Math.max(2, value));
    const [shown, setShown] = useState(n.current);
    useDialogFocus(box, true);
    // Its number, ready to be typed over: after the menu that opened it gave the focus back.
    useEffect(() => { const t = setTimeout(() => box.current?.querySelector("input")?.focus(), 0); return () => clearTimeout(t); }, []);
    return (
        <>
            <div className="scrim is-dim confirm-scrim" onClick={onClose} />
            <div ref={box} className="dialog confirm-dialog" role="dialog" aria-modal="true" aria-label="Quantas vezes?"
                onKeyDown={(e) => { if (e.key !== "Enter" || e.target.tagName !== "INPUT") return; e.preventDefault(); onUse(n.current); }}>
                <div className="kx-section" style={{ color: "var(--fg-1)" }}>Quantas vezes?</div>
                <div><NumBox label="Quantas vezes" value={shown} min={2} max={MOST_TIMES} unit="x" onChange={(v) => { n.current = v; setShown(v); }} /></div>
                <div style={{ display: "flex", gap: "var(--space-2)", justifyContent: "flex-end" }}>
                    <Btn kind="brand" onClick={() => onUse(n.current)}>Usar</Btn>
                    <Btn onClick={onClose}>Cancelar</Btn>
                </div>
            </div>
        </>
    );
}
