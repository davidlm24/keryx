import React, { createContext, useCallback, useContext, useEffect, useId, useRef, useState } from "react";
import { flushSync } from "react-dom";
import Icon from "./Icon";
import ScreenRenderer from "@/components/screen/ScreenRenderer";
import { tabStep, tabStop } from "@/lib/console/tablist";
import { SELECT_MANY, selectionCount } from "@/lib/console/multiSelect";
import { unsaved } from "@/lib/console/unsaved";
import { typedNumber, fieldText, leftNumber } from "@/lib/console/numberField";
import { PanelBoundary } from "@/lib/console/panelBoundary";
export { tabStop } from "@/lib/console/tablist";

// The kx- components of docs/design-system/components/bundle.css as React
// pieces: a module, its header, buttons, a field, a row, a monitor, a
// splitter. Visual rules live in the stylesheet; these only lay out markup.

// `bare`: no card (kx-panel-bare), the module sits on the console's ground
// (the Programa, the Prévia); with nothing for it, the header is left out.
// `fold`: the dock's (Dock.jsx; dock.js fitDock, owner 2026-10-16, Rodada
// F4) — the chevron right of the header's +; folded down a column the panel
// is its header, across a row a strip with its name standing (FoldStrip).
// Folded, the body stays mounted, hidden, so it comes back as it was.
// While editing the arrangement the dock hands the module's panel its edit
// header through DockEditCtx (Rodada R, owner 2026-10-29, R5): the panel's
// own header is the handle (DockEditHead), and a panel with none (`bare`
// or `noHead`: the Programa, the Prévia, the Bíblia's No ar) gets a 28 px
// one for the edit only (R5a = B).
export function Panel({ title, count, tip, lead, caption, actions, fold, bare = false, noHead = false, className = "", style, children, bodyStyle }) {
    // `tip`: the header's tooltip (the Setlist's culto name, Rodada O3).
    // `noHead`: the card without its header line — a window page whose
    // title and tools ride the win-bar (Rodada C).
    const edit = useContext(DockEditCtx);
    const own = !noHead && (!bare || title || caption || actions || lead || fold);
    const head = own || Boolean(edit);
    const strip = foldStrip(fold);
    // A screen reader's map of the console (C-28): each panel is a region
    // named by its title, and the title a heading to jump between panels.
    const headId = useId();
    const named = head && !strip && Boolean(caption || title || edit);
    return (
        <div className={`kx-panel ${bare ? "kx-panel-bare" : ""} ${fold?.on ? "is-collapsed" : ""} ${strip ? "kx-strip" : ""} ${className}`} style={style}
            role={named || (strip && fold.name) ? "region" : undefined} aria-labelledby={named ? headId : undefined} aria-label={strip ? fold.name || undefined : undefined}>
            {strip ? <FoldStrip fold={fold} /> : edit ? (
                <div className={`kx-panel-h is-dock-edit ${own ? "" : "is-dock-temp"}`} title={tip || undefined}>
                    <DockEditHead edit={edit} id={headId} count={count} actions={actions} />
                </div>
            ) : head && <div className="kx-panel-h" title={tip || undefined}>
                {lead}
                {caption ? <span className="kx-panel-cap" id={headId} role="heading" aria-level={2}>{caption}</span> : <span className="kx-section" id={title ? headId : undefined} role={title ? "heading" : undefined} aria-level={title ? 2 : undefined}>{title}{count ? <span className="kx-count"> · {count}</span> : null}</span>}
                {actions}
                <FoldBtn fold={fold} />
            </div>}
            {/* Only the module's outermost panel takes the edit header. */}
            <DockEditCtx.Provider value={null}>
                <div className="kx-panel-b" style={strip ? FOLDED_BODY : bodyStyle} inert={fold?.on ? "" : undefined}>{children}</div>
            </DockEditCtx.Provider>
        </div>
    );
}

// Editar painéis (Dock.jsx gives it, per module on screen): { name,
// grip(e) — null for the No ar strip, which never moves —, onMenu(e) —
// "Mover para…" —, onX — to the tray; null where the module cannot go
// there or its tab carries the × —, xTitle, extra — the Player's chip on
// the Programa's header }. Null outside the edit.
export const DockEditCtx = createContext(null);

// A panel's header while editing: the grip, the module's name (a click is
// Mover para…; dragged, it moves too), the count, the panel's own actions
// dimmed and inert (the header as it really is), then the ×.
export function DockEditHead({ edit, id, count, actions }) {
    return (
        <>
            {edit.grip && <span className="dock-grip" title={`Arraste ${edit.name} para outro lugar`} onPointerDown={edit.grip} aria-hidden="true"><Icon name="grip" /></span>}
            <button type="button" id={id} className="dock-edit-name kx-section" onPointerDown={edit.grip || undefined} onClick={edit.onMenu}
                title={edit.grip ? `Arraste ${edit.name} para outro lugar · clique para Mover para…` : `${edit.name} fica sempre embaixo · clique para tirar ou voltar`}>
                {edit.name}{edit.note ? <span className="kx-meta"> · {edit.note}</span> : null}{typeof count === "string" && count ? <span className="kx-count"> · {count}</span> : null}
            </button>
            {actions && <span className="dock-edit-acts" inert="">{actions}</span>}
            {edit.extra}
            {/* "Destacar em janela" (Painéis em janela, detach.js): only here,
                in Editar painéis; a panel already in a window comes back. */}
            {edit.detach && <button type="button" className="dock-x dock-detach" title={edit.detach.title} aria-label={edit.detach.away ? "Voltar ao console" : "Destacar em janela"} onClick={edit.detach.run}><Icon name={edit.detach.away ? "undo" : "external"} /></button>}
            {edit.onX && <button type="button" className="dock-x" title={edit.xTitle} aria-label={edit.xTitle} onClick={edit.onX}><Icon name="x" /></button>}
        </>
    );
}

// A body folded across a row (the strip): hidden over any display a panel
// gives its body inline. Folded down a column it stays, inert and fading out
// (console.css), so the panel closes over its content instead of emptying first.
const FOLDED_BODY = { display: "none" };

// Folded across a row: the panel is a strip (Panel, TabsPanel).
export const foldStrip = (fold) => Boolean(fold?.on && fold.dir === "row");

// A panel's fold chevron (Rodada F4): up while open, turned while folded.
// The last open panel of a split keeps it, inert, with the reason (a
// disabled button would hide its tooltip).
const FOLD_LAST = { col: "Um painel da coluna fica sempre aberto", row: "Um painel da linha fica sempre aberto" };
export function FoldBtn({ fold }) {
    if (!fold) return null;
    const stuck = !fold.on && !fold.can;
    return (
        <IconBtn name="chevron-up" small className={`kx-fold ${fold.on ? "is-folded" : ""} ${stuck ? "is-stuck" : ""}`}
            title={stuck ? FOLD_LAST[fold.dir] || FOLD_LAST.col : fold.on ? "Abrir" : "Dobrar"} aria-expanded={!fold.on} aria-disabled={stuck || undefined}
            onClick={stuck ? undefined : fold.onFold} />
    );
}

// A panel folded across a row (.kx-strip, dock.js FOLD_STRIP px wide): in
// its header's place, the chevron over the module's name standing up; a
// click anywhere on it opens the panel.
export function FoldStrip({ fold }) {
    return (
        <button type="button" className="kx-strip-b kx-t" onClick={fold.onFold} title="Abrir" aria-label={`Abrir ${fold.name || "o painel"}`} aria-expanded="false">
            <span className="kx-fold is-folded"><Icon name="chevron-up" /></span>
            <span className="kx-strip-name kx-section">{fold.name}</span>
        </button>
    );
}

export function Btn({ kind = "", small, on, className = "", children, ...rest }) {
    const cls = `kx-btn kx-t ${kind ? `kx-btn-${kind}` : ""} ${on ? "is-on" : ""} ${className}`;
    // Small buttons are still 24 px tall: the minimum pointer target (WCAG 2.2).
    // A button with on/off (on given) says so to screen readers.
    return <button type="button" className={cls} style={small ? { height: 24, padding: "0 6px" } : undefined} aria-pressed={typeof on === "boolean" ? on : undefined} {...rest}>{children}</button>;
}

// The window frame's bar (owner 2026-10-14, Rodada C: every floating page
// has the Configurações frame). The console provides the navigation through
// WinCtx — the Voltar chip (level 2 on: "← where it came from", as Esc),
// the (x) "Fechar · Esc" that closes the whole stack — and the page brings
// its own title, context (`sub`, muted) and actions (Salvar, Cancelar). There is no "← Console" any more: the
// first level's Esc and (x) just close. A double click on the bar's empty
// area gives the window its default size back (onResetSize, Rodada D3).
// The ⧉ "Destacar em janela" (Rodada F5, every page): the host gives
// onDetach when the page can move to a window of its own (nav.js
// detachSpec); a detached window gives none (`detached` instead).
// Lean bars (Rodada O, O7): the bar holds the title and what acts on the
// whole window (Desfazer/Refazer, Cancelar, Salvar, Destacar, the ×); a
// control that acts on the content goes in the page, so `tools` is only for
// what has no place there. Voltar is always the bar's first thing, before the
// title, on every page that has a level to go back to (owner 2026-10-22,
// "Bibliotecas" B1 = C: no border, the arrow and the words; it left the side
// menus, where Rodada O's O8 had put it).
export const WinCtx = createContext(null);
export function WinBar({ title, sub, tabs, tools, actions, detach }) {
    const w = useContext(WinCtx) || {};
    const onDetach = detach || w.onDetach;
    return (
        <div className="win-bar kx-win-bar" onDoubleClick={(e) => { if (e.target === e.currentTarget || e.target.classList?.contains("kx-win-gap")) w.onResetSize?.(); }}>
            <WinBack />
            {/* Where the focus lands when the page opens with the mouse, or
                has no control (C-12): inside the window, holding no keys. */}
            <span className="kx-section win-title kx-win-title" title={sub ? `${title} · ${sub}` : title} tabIndex={-1} data-live-keys="">{title}{sub ? <span className="kx-count"> · {sub}</span> : null}</span>
            {tabs && <WinTabs {...tabs} />}
            {tools && <span className="win-tools kx-win-tools">{tools}</span>}
            <span className="win-gap kx-win-gap" />
            {/* The console is in modo treino: this window still shows the real
                screens (owner 2026-12-22, mark 33 = A; Janela.jsx). */}
            {w.training && <b className="train-tag kx-warn" title={w.training}>TREINO</b>}
            {actions}
            {onDetach && <IconBtn name="external" title="Destacar em janela: esta página numa janela própria, para usar vendo outra tela" onClick={onDetach} />}
            {!w.systemFrame && <IconBtn name="x" title="Fechar · Esc" onClick={w.onCloseAll} />}
        </div>
    );
}

// The Voltar chip ("← where it came from", as Esc), from the second level
// on, at the bar's left: no border (B1 = C), a tint on hover.
export function WinBack() {
    const w = useContext(WinCtx);
    if (!w?.back) return null;
    return (
        <button type="button" className="kx-btn kx-btn-back kx-t" onClick={w.onBack} title={`Voltar a ${w.back} · Esc`}>
            <Icon name="arrow-left" />{w.back}
        </button>
    );
}

// A library window's galleries, as tabs in its bar beside the title (owner
// 2026-10-22, "Bibliotecas" B3: the backgrounds' Temas · Imagens · Vídeos…,
// the Mídia's Todas · Vídeos · Imagens…). `options`: [[key, name]].
export function WinTabs({ label, options, value, onChange }) {
    const has = options.some(([k]) => k === value);
    return (
        <div className="kx-tabs kx-win-tabs" role="tablist" aria-label={label} onKeyDown={onTabsKey}>
            {options.map(([k, name], i) => <button type="button" key={k} role="tab" aria-selected={value === k} tabIndex={tabStop(i, value === k, has)} className={`kx-t ${value === k ? "is-on" : ""}`} onClick={() => onChange(k)}>{name}</button>)}
        </div>
    );
}

// A window's side menu (owner 2026-10-22, "Bibliotecas" B2 = A: "standard
// for all windows"): docked on the window's surface like Configurações' —
// no card, a thin rule on its right, one width everywhere — never a Panel.
// `head`: what goes above the list (Configurações' search); `children`: the
// listheads and Rows. Inside a page's `.win-body` it reaches the window's
// edges (bundle.css, Window).
export function WinNav({ label, head, className = "", children }) {
    return (
        <nav className={`kx-win-nav ${className}`} aria-label={label}>
            {head && <div className="kx-win-nav-h">{head}</div>}
            {children}
        </nav>
    );
}

// A page with unsaved changes says so to the whole window (unsaved.js), for
// what would close or restart KERYX under it.
export function useUnsaved(dirty) {
    useEffect(() => (dirty ? unsaved.hold() : undefined), [dirty]);
}

// A detached page (/Janela, Rodada F5) with unsaved changes holds its
// window: closing it asks first (beforeunload; on the desktop the main
// process asks, electron/closeGuard.cjs askLeave). In the console's window
// the page's own guard asks, so this does nothing there.
export function useUnloadGuard(dirty) {
    const w = useContext(WinCtx);
    useUnsaved(dirty);
    const on = Boolean(dirty && w?.detached);
    useEffect(() => {
        if (!on) return undefined;
        const guard = (e) => { e.preventDefault(); e.returnValue = ""; };
        window.addEventListener("beforeunload", guard);
        return () => window.removeEventListener("beforeunload", guard);
    }, [on]);
}

export function IconBtn({ name, title, small, on, className = "", ...rest }) {
    const size = small ? { height: 24, width: 24 } : undefined;
    // A toggle says whether it is on (as Btn does); a button whose `on` only
    // means its menu or popover is open says that with aria-expanded instead.
    const opens = rest["aria-expanded"] !== undefined || Boolean(rest["aria-haspopup"]);
    return (
        <button type="button" className={`kx-btn kx-btn-icon kx-t ${on ? "is-on" : ""} ${className}`} style={size} aria-label={title} title={title} aria-pressed={typeof on === "boolean" && !opens ? on : undefined} {...rest}>
            <Icon name={name} />
        </button>
    );
}

// A number with − and + (Rodada HF2: the theme's size, line and letter
// spacing, outline): `− [4,8] + %`, 24 px tall (the mockup's order). The field takes a typed
// number (a comma counts as the decimal point) and commits it on Enter or
// when it loses the focus, clamped to [min, max] and rounded to `step`;
// ↑/↓ and the buttons step (Shift ×10). `value` "" or null shows `empty`
// (the value that draws when nothing is set) and onChange gets numbers only.
const decimals = (step) => (String(step).split(".")[1] || "").length;
export function NumBox({ value, onChange, min, max, step = 1, unit = "", label, empty = min, className = "", disabled = false }) {
    const shown = value === "" || value == null || !Number.isFinite(Number(value)) ? Number(empty) : Number(value);
    const fmt = (n) => n.toFixed(decimals(step)).replace(".", ",");
    const [text, setText] = useState(null); // what is typed, while typing
    const fit = (n) => Math.min(max, Math.max(min, Math.round(n / step) * step));
    const commit = (n) => { const v = Number(fit(n).toFixed(decimals(step))); if (v !== shown || value === "" || value == null) onChange(v); };
    const bump = (dir, e) => commit(shown + dir * step * (e?.shiftKey ? 10 : 1));
    const typed = () => {
        if (text === null) return;
        const n = Number(text.trim().replace(",", "."));
        setText(null);
        if (text.trim() !== "" && Number.isFinite(n)) commit(n);
    };
    const onKeyDown = (e) => {
        if (e.key === "ArrowUp" || e.key === "ArrowDown") { e.preventDefault(); setText(null); bump(e.key === "ArrowUp" ? 1 : -1, e); }
        else if (e.key === "Enter") { e.preventDefault(); typed(); }
        else if (e.key === "Escape" && text !== null) { e.preventDefault(); e.stopPropagation(); setText(null); }
    };
    return (
        <span className={`kx-num ${disabled ? "is-disabled" : ""} ${className}`}>
            <button type="button" className="kx-t" tabIndex={-1} aria-label={`Diminuir ${label}`} title="Diminuir · Shift: ×10" disabled={disabled || shown <= min} onClick={(e) => bump(-1, e)}><Icon name="minus" size={12} /></button>
            <input type="text" inputMode="decimal" role="spinbutton" aria-label={label} aria-valuemin={min} aria-valuemax={max} aria-valuenow={shown} aria-valuetext={`${fmt(shown)}${unit ? ` ${unit}` : ""}`}
                value={text ?? fmt(shown)} disabled={disabled} size={Math.max(3, fmt(max).length)}
                onChange={(e) => setText(e.target.value)} onBlur={typed} onKeyDown={onKeyDown} onFocus={(e) => e.target.select()} />
            <button type="button" className="kx-t" tabIndex={-1} aria-label={`Aumentar ${label}`} title="Aumentar · Shift: ×10" disabled={disabled || shown >= max} onClick={(e) => bump(1, e)}><Icon name="plus" size={12} /></button>
            {unit && <span className="kx-num-u" aria-hidden="true">{unit}</span>}
        </span>
    );
}

// The number being typed in a NumBox counts now: for what is done without
// leaving the field (Ctrl+S; a press on a canvas, which keeps the focus where
// it is), that would go on with the number from before. `keep`: the field
// has the focus again after (Ctrl+S: without it the next ↑ moved the element).
export function settleNumBox({ keep = false } = {}) {
    const el = document.activeElement;
    if (!el?.closest?.(".kx-num")) return;
    flushSync(() => el.blur());
    if (keep) el.focus({ preventScroll: true });
}

// A plain number field (no − and +) that can be emptied to type another
// number (src/lib/console/numberField.js, DEZ-435). onChange gets numbers
// only, within [min, max], as they are typed; left empty, the one it had.
export function NumInput({ value, onChange, min, max, type = "number", ...rest }) {
    const [typed, setTyped] = useState(null);
    const onType = (e) => {
        const n = typedNumber(e.target.value, min, max);
        setTyped({ text: e.target.value, of: n ?? value, before: typed && typed.of === value ? typed.before : value });
        if (n !== null && n !== value) onChange(n);
    };
    const onLeave = () => { const n = leftNumber(typed, value); setTyped(null); if (n !== null) onChange(n); };
    return <input type={type} min={min} max={max} value={fieldText(typed, value)} onChange={onType} onBlur={onLeave} {...rest} />;
}

// The id of the visible label of the form row a control sits in
// (settings/parts.jsx FormRow): a Field or Seg with no name of its own is
// named by it (C-29).
export const RowLabel = createContext(null);

// A radio group: the arrows move the choice when it has the keyboard focus
// (the console leaves arrows to radio groups, keys.js); label names it.
// A tab list's keys (src/lib/console/tablist.js, the ARIA tabs pattern):
// put it on the role="tablist" element; ←/→ (Home/End) move the focus to
// the next tab and choose it — a keyboard click (detail 0), so the console
// leaves the focus there.
export function onTabsKey(e) {
    const list = e.currentTarget;
    const tabs = [...list.querySelectorAll("[role='tab']")].filter((t) => !t.disabled && t.closest("[role='tablist']") === list);
    const next = tabStep(tabs.indexOf(e.target.closest?.("[role='tab']")), tabs.length, e.key);
    if (next === null) return;
    e.preventDefault();
    tabs[next].focus();
    if (tabs[next].getAttribute("aria-selected") !== "true") tabs[next].click();
}

export function Seg({ value, options, onChange, mode, className = "", small, label }) {
    const onKeyDown = (e) => {
        const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
        if (!step) return;
        const enabled = options.filter(([, , extra]) => !extra?.disabled);
        const at = enabled.findIndex(([v]) => v === value);
        const next = enabled[(at + step + enabled.length) % enabled.length];
        if (!next) return;
        e.preventDefault();
        onChange(next[0]);
        const box = e.currentTarget;
        setTimeout(() => box.querySelector('[aria-checked="true"]')?.focus(), 50);
    };
    const rowLabel = useContext(RowLabel);
    const hasValue = options.some(([v]) => v === value);
    return (
        <div className={`kx-seg ${mode ? "kx-seg-mode" : ""} ${small ? "is-small" : ""} ${className}`} role="radiogroup" aria-label={label} aria-labelledby={label ? undefined : rowLabel || undefined} onKeyDown={onKeyDown}>
            {options.map(([v, label, extra], i) => (
                <button type="button" key={v} className={`kx-t ${value === v ? "is-on" : ""}`} data-mode={v} role="radio" aria-checked={value === v} tabIndex={value === v || (!hasValue && i === 0) ? 0 : -1} onClick={() => onChange(v)} {...(extra || {})}>
                    {label}
                </button>
            ))}
        </div>
    );
}

// `label`: the field's name when a visible label sits beside it (C-29);
// `id`: for a <label htmlFor> that names it instead. Neither: the
// placeholder names it (a search box, whose hint is its name).
export function Field({ icon = "search", value, onChange, placeholder, label, id, onKeyDown, kbd, inputRef, inputProps, ...rest }) {
    const rowLabel = useContext(RowLabel);
    const byRow = !id && !label && rowLabel;
    return (
        <div className="kx-field kx-t" {...rest}>
            {icon && <Icon name={icon} />}
            <input ref={inputRef} id={id} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={id || byRow ? undefined : label || placeholder} aria-labelledby={byRow || undefined} onKeyDown={onKeyDown} spellCheck={false} {...inputProps} />
            {kbd && <kbd>{kbd}</kbd>}
        </div>
    );
}

// A list row: a glyph, a title and one grey line, time on the right, actions
// on hover. Click, Enter and Space on the row all prepare (onClick); a
// double click sends to air (onDoubleClick), as in Holyrics. `onKey` sees
// the row's other keys first (Alt+↑/↓ moves a Setlist row, C-16); `lead`
// goes before the glyph (the planner's grip); `expanded`: the row opens
// details under it (aria-expanded); `tip`: the title's tooltip when it
// should say more than the title (a song's artist).
// A row with actions of its own (`actions`, or `item` in a list where only
// some rows have them) is a list item, never a button that holds buttons
// (C-27): named by its title, its meta, time and state as its description,
// its actions sibling buttons named by what they act on; its list is
// role="list". Without actions it stays one button. Either way it takes
// the focus, and Enter or Space prepare it.
export const rowKeyDown = (onClick, onKey) => (e) => {
    onKey?.(e);
    if (e.defaultPrevented) return;
    // A modified Enter is the console's (Ctrl+Enter sends the Prévia): it
    // never also toggles or prepares the focused row (A11Y-009).
    if ((e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) && (e.key === "Enter" || e.key === " ")) return;
    if ((e.key === "Enter" || e.key === " ") && e.target === e.currentTarget && onClick) { e.preventDefault(); onClick(e); }
};
export function Row({ icon, lead, title, tip, meta, metaClass = "", time, state = "", actions, item, onClick, onDoubleClick, onContextMenu, onMouseEnter, onMouseLeave, onKey, expanded, dragProps, single, className = "", current, children }) {
    const id = useId();
    const listItem = Boolean(item || actions);
    const cls = `${state} ${className}`;
    const words = stateWords(cls, useContext(TrainingContext));
    const hasMeta = meta != null && meta !== "";
    const described = listItem ? [hasMeta && `${id}m`, time != null && `${id}t`, words && `${id}s`].filter(Boolean).join(" ") : "";
    return (
        <div className={`kx-row kx-t ${state} ${single ? "kx-row-1" : ""} ${className}`} onClick={onClick} onDoubleClick={onDoubleClick} onContextMenu={onContextMenu} onMouseEnter={onMouseEnter} onMouseLeave={onMouseLeave}
            role={listItem ? "listitem" : "button"} tabIndex={0} aria-labelledby={listItem ? `${id}n` : undefined} aria-describedby={described || undefined}
            aria-current={current || (isAir(cls) ? "true" : undefined)} aria-expanded={expanded}
            onKeyDown={rowKeyDown(onClick, onKey)} {...dragProps}>
            {lead}
            {icon && <span className="kx-glyph"><Icon name={icon} /></span>}
            <div className="kx-row-main">
                <div className="kx-row-title" id={`${id}n`} title={tip || (typeof title === "string" ? title : undefined)}>{title}</div>
                {hasMeta && <div className={`kx-row-meta ${metaClass}`} id={`${id}m`}>{meta}</div>}
            </div>
            {children}
            <StateTag cls={cls} />
            {time != null && <span className="kx-row-time kx-hide-on-hover" id={`${id}t`}>{time}</span>}
            {words && <span className="kx-sr" id={`${id}s`}>, {words}</span>}
            {actions && <span className="kx-row-acts">{actions}</span>}
            {actions && onContextMenu && (
                <IconBtn name="more" className="kx-row-more" aria-haspopup="menu"
                    title={typeof title === "string" ? `Ações de ${title}` : "Ações do item"} onClick={(event) => {
                        event.stopPropagation();
                        onContextMenu(event);
                    }} />
            )}
        </div>
    );
}

// The live states in words (C-26): a slide, verse or row shows the eye
// what it is by its background (on air gold, the Prévia green: colour
// only, owner 2026-10-16) and tells a screen reader by these words and
// aria-current. `cls`: the element's classes.
export const TrainingContext = createContext(false);
export const isAir = (cls = "") => /(^|\s)is-air(\s|$)/.test(cls);
export function stateWords(cls = "", training = false) {
    const words = [];
    if (isAir(cls)) words.push(training ? "em treino" : "no ar");
    if (/(^|\s)is-prev(\s|$)/.test(cls)) words.push("na prévia");
    if (/(^|\s)is-marked(\s|$)/.test(cls)) words.push("selecionado");
    return words.join(", ");
}

// Selecting several (src/lib/console/multiSelect.js, useMultiSelect): the
// header button that turns "Selecionar vários" on (M2 = A; in the console's
// Biblioteca and Setlist it shows only while on, owner 2026-10-28, I3 = A:
// a Ctrl/Shift + click or the row menu starts it), the box a row or
// a tile shows while it is on, and the bar with the count and what to do
// with the marked items (the × clears, as Esc does).
export function SelectManyBtn({ on, onToggle }) {
    return <IconBtn name={SELECT_MANY.icon} small on={on} title={on ? `${SELECT_MANY.label} · Esc desliga` : SELECT_MANY.label} onClick={() => onToggle(!on)} />;
}
// Who sings, on a Setlist or planner row of an item that came from a pedido
// (Rodada Q, S13 = A; ServiceItem.requested_by): a gold tag, always whole
// (owner 2026-10-28: the title gives way, never the name). Nothing for an
// item without one.
export function SingerTag({ name }) {
    if (!name) return null;
    return <span className="rund-who" title={`Quem canta: ${name}`}><Icon name="user" /><span>{name}</span></span>;
}

// The version of its playback a Setlist item picked, when it is not the
// default (owner 2026-12-19, V3 = A; mediaTakes.js itemTakes): "A · sem back".
export function TakeTag({ label }) {
    if (!label) return null;
    return <span className="rund-who rund-take" title={`Versão do playback: ${label} · não é a padrão`}><span>{label}</span></span>;
}

export function RowMark() {
    return <span className="kx-pick" aria-hidden="true"><Icon name="check" size={12} /></span>;
}
// "Selecionar todos" (the two check marks, as the Bíblia's; owner 2026-10-22,
// Rodada P6) sits beside "Limpar a seleção" once something is marked, while
// "Selecionar vários" stays in the header: `onAll` (useMultiSelect's `all`),
// off once every item is marked (`total`).
export function SelBar({ count, total = null, feminine = false, onAll = null, onClear, children }) {
    if (!count) return null;
    return (
        <div className="kx-selbar" role="toolbar" aria-label="Itens selecionados">
            {/* Narrow, only the number shows (bundle.css' container query); the
                words stay in the tooltip and for screen readers. */}
            <span className="kx-selbar-n" aria-live="polite" title={selectionCount(count, { feminine })}>
                <span className="kx-selbar-full">{selectionCount(count, { feminine })}</span>
                <span className="kx-selbar-short" aria-hidden="true">{count}</span>
            </span>
            <span className="kx-selbar-acts">
                {children}
                {onAll && <IconBtn name="checks" small title="Selecionar todos · Ctrl+A" disabled={total !== null && count >= total} onClick={onAll} />}
                <IconBtn name="x" small title="Limpar a seleção · Esc" onClick={onClear} />
            </span>
        </div>
    );
}
// Inside a button named by its content: the state words after its own
// text, said but not shown.
// The state as a word the eye reads (vistoria de UX 2026-12-07, V1 = A: on
// the rows "no ar" and "na prévia" were colour only): a small tag at the end
// of a row or a slide. On air wins when a row is both. The screen reader has
// its own words (SrState, the row's description), so this one is hidden
// from it.
const isPrev = (cls = "") => /(^|\s)is-prev(\s|$)/.test(cls);
export function StateTag({ cls }) {
    const training = useContext(TrainingContext);
    const air = isAir(cls);
    if (!air && !isPrev(cls)) return null;
    return <span className={`kx-state ${air ? "is-air" : "is-prev"}`} aria-hidden="true">{air ? (training ? "Treino" : "No ar") : "Prévia"}</span>;
}

export function SrState({ cls }) {
    const words = stateWords(cls, useContext(TrainingContext));
    return words ? <span className="kx-sr">, {words}. </span> : null;
}

// One polite live region, always mounted and empty until something is said
// (C-25): a region that appears with its text already in it is often
// skipped by NVDA and Narrator. `say(text)` writes into it; what is said
// in the same moment is said together, and the same words twice are said
// twice (the region empties first).
export function useLiveRegion() {
    const [text, setText] = useState("");
    const queue = useRef([]);
    const timer = useRef(null);
    const say = useCallback((msg) => {
        if (!msg) return;
        if (!queue.current.includes(msg)) queue.current.push(msg);
        clearTimeout(timer.current);
        setText("");
        timer.current = setTimeout(() => { setText(queue.current.join(". ")); queue.current = []; }, 150);
    }, []);
    useEffect(() => () => clearTimeout(timer.current), []);
    const region = <div className="kx-sr" role="status" aria-live="polite" aria-atomic="true">{text}</div>;
    return [region, say];
}

// A monitor: caption line (state word first) and the screen, 16:9. `cap`
// ({ word, title, pos, size: "live" | "next" }) gives the caption its own
// hierarchy (the live column); `caption` is the plain one-line form.
// `noCap`: no caption row (the Programa's caption is its panel's header).
// `now` freezes the screen at that time (a still frame); without one it
// keeps its own clock (ScreenRenderer).
export function Monitor({ state, caption, cap, noCap = false, live, now, logoUrl, right, motion = false, className = "", style, dropProps, children }) {
    return (
        <div className={`kx-mon ${state ? `is-${state}` : ""} ${className}`} style={style} {...dropProps}>
            {noCap ? null : cap ? (
                <div className={`kx-mon-cap is-cap is-${cap.size}`}>
                    <span className="kx-live-cap">{cap.word}</span>
                    <span className={`kx-mon-t ${cap.size === "live" ? "kx-live-title" : "kx-next-title"}`} title={cap.title || undefined}>{cap.title}</span>
                    {cap.pos && <span className="kx-meta">{cap.pos}</span>}
                    {right}
                </div>
            ) : (
                <div className="kx-mon-cap"><span className="kx-section">{caption}</span>{right}</div>
            )}
            <div className="kx-mon-screen">
                {live && <PanelGuard name="um monitor" resetOn={[live]}><ScreenRenderer state={live} now={now} logoUrl={logoUrl} preview motion={motion} /></PanelGuard>}
                {children}
            </div>
        </div>
    );
}

// A splitter between two modules. Drag changes `size` by the mouse delta
// (sign: +1 when dragging right/down grows the module, -1 otherwise).
// `label`: shown on the splitter (the size in %, while editing the
// arrangement); a click makes it a field and Enter gives `onPercent` the number.
// `name`: what it resizes ("Largura · Biblioteca", C-62); `value` with
// `min`/`max` and `valueText`: what a screen reader says (the dock, the %
// of its split; a window column, its pixels between its limits).
// `onPick`: told when the splitter is pressed or takes the focus (the dock's
// split being edited, Rodada P4-2).
export function Split({ horizontal, size, onSize, onReset, sign = 1, clamp, label = null, onPercent, name, value, min, max, valueText, onPick }) {
    const drag = useRef(null);
    const [typing, setTyping] = useState(null);
    useEffect(() => {
        // One size per frame (the last one), and `data-resizing` on <html> while
        // the hand holds the splitter: the dock does not ease then (useDockEase).
        let frame = 0;
        let last = null;
        const flush = () => { frame = 0; if (last !== null) { const v = last; last = null; onSize(v); } };
        const move = (e) => {
            if (!drag.current) return;
            const delta = horizontal ? e.clientY - drag.current.y : e.clientX - drag.current.x;
            last = clamp(drag.current.size + sign * delta);
            if (!frame) frame = requestAnimationFrame(flush);
        };
        const end = () => { delete document.documentElement.dataset.resizing; };
        const up = () => {
            if (!drag.current) return;
            drag.current = null;
            document.body.style.cursor = "";
            if (frame) { cancelAnimationFrame(frame); flush(); }
            end();
        };
        window.addEventListener("mousemove", move);
        window.addEventListener("mouseup", up);
        return () => {
            window.removeEventListener("mousemove", move);
            window.removeEventListener("mouseup", up);
            if (frame) cancelAnimationFrame(frame);
        };
    }, [horizontal, onSize, sign, clamp]);
    // Unmounted mid-drag (the splitter's module left): the flag must not stay.
    useEffect(() => () => {
        if (drag.current) { drag.current = null; document.body.style.cursor = ""; delete document.documentElement.dataset.resizing; }
    }, []);
    // From the keyboard (Tab to it): the arrows resize in 16 px steps, Enter
    // or Home restores. The arrows stop here (keys.js leaves a focused
    // separator alone), so nothing moves on air while resizing.
    const onKeyDown = (e) => {
        const grow = horizontal ? { ArrowDown: 1, ArrowUp: -1 } : { ArrowRight: 1, ArrowLeft: -1 };
        if (grow[e.key]) { e.preventDefault(); e.stopPropagation(); onSize(clamp(size + sign * grow[e.key] * 16)); }
        else if (e.key === "Enter" || e.key === "Home") { e.preventDefault(); e.stopPropagation(); onReset?.(); }
    };
    return (
        <div
            className={`kx-split ${horizontal ? "kx-split-h" : ""} ${drag.current ? "is-dragging" : ""}`}
            role="separator"
            aria-orientation={horizontal ? "horizontal" : "vertical"}
            aria-valuenow={Math.round(value ?? size)}
            aria-valuemin={min}
            aria-valuemax={max}
            aria-valuetext={valueText}
            aria-label={name || (horizontal ? "Altura do painel" : "Largura do painel")}
            aria-description={onReset ? "Setas ajustam, Enter restaura" : "Setas ajustam"}
            tabIndex={0}
            title={onReset ? "Arraste para redimensionar · duplo clique restaura" : "Arraste para redimensionar"}
            onFocus={onPick}
            onMouseDown={(e) => { onPick?.(); if (e.target.closest?.(".kx-split-pct")) return; e.preventDefault(); drag.current = { x: e.clientX, y: e.clientY, size }; document.documentElement.dataset.resizing = ""; document.body.style.cursor = horizontal ? "row-resize" : "col-resize"; }}
            onDoubleClick={(e) => { if (!e.target.closest?.(".kx-split-pct")) onReset?.(); }}
            onKeyDown={onKeyDown}
        >
            {label !== null && typing === null && (
                <button type="button" className="kx-split-pct kx-t" title="O tamanho em % do espaço · clique para digitar" tabIndex={-1}
                    onMouseDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); setTyping(String(parseInt(label, 10) || "")); }}>{label}</button>
            )}
            {label !== null && typing !== null && (
                <input className="kx-split-pct kx-split-pct-in" type="number" min={1} max={99} value={typing} autoFocus aria-label="Tamanho em %"
                    onMouseDown={(e) => e.stopPropagation()} onChange={(e) => setTyping(e.target.value)} onBlur={() => setTyping(null)}
                    onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter") { e.preventDefault(); onPercent?.(Number(typing)); setTyping(null); } else if (e.key === "Escape") { e.preventDefault(); setTyping(null); } }} />
            )}
        </div>
    );
}

export function Empty({ icon, title, children }) {
    return (
        <div className="kx-empty">
            {icon && <span className="kx-glyph"><Icon name={icon} /></span>}
            {title && <span className="kx-empty-t">{title}</span>}
            {children && <span>{children}</span>}
        </div>
    );
}

// What a place of the console shows after an error while drawing (owner
// 2026-12-22, audit of December, mark 2 = A): the error stays there, the rest
// of the console and the screens go on. `frame(body)`: what stays around it
// (a dock module's panel with its name, a page's bar); a monitor has none.
// panelBoundary.js has the rules.
export function PanelGuard({ name, resetOn, onFail, frame, children }) {
    const failed = (retry) => {
        const body = (
            <div className="kx-empty panel-fail" role="alert" onDoubleClick={(e) => e.stopPropagation()}>
                <span className="kx-empty-t">Este painel falhou</span>
                <span>O resto do console e as telas continuam.</span>
                <Btn small kind="outline" onClick={retry}>Tentar de novo</Btn>
            </div>
        );
        return frame ? frame(body) : body;
    };
    return <PanelBoundary name={name} resetOn={resetOn} onFail={onFail} fallback={failed}>{children}</PanelBoundary>;
}

// One item of a menu (Menu.jsx MenuList draws them; a few popovers that
// are not menus still use it as a row button). `checked` (on/off, given
// as a boolean) says its state (C-26): inside a role="menu" (the item given
// a menu role) as a menuitemcheckbox with aria-checked, in a plain popover
// list as a pressed button.
export function MenuItem({ icon, checked, kbd, className = "", children, ...rest }) {
    const toggle = typeof checked === "boolean";
    const inMenu = /^menuitem/.test(rest.role || "");
    const state = !toggle ? {} : inMenu ? { role: "menuitemcheckbox", "aria-checked": checked } : { "aria-pressed": checked };
    return (
        <button type="button" className={`kx-menu-item kx-t ${checked ? "is-checked" : ""} ${className}`} {...rest} {...state}>
            <span className="kx-glyph">{icon ? <Icon name={icon} /> : checked ? <Icon name="check" /> : null}</span>
            {children}
            {kbd && <span className="kx-kbd">{kbd}</span>}
        </button>
    );
}

// Reports its content's natural height (a ResizeObserver), for a module the
// console sizes to what it holds (Camadas: its list, or its list and the
// settings a pencil opened; dock.js `locked`). The content's own height,
// never the box it sits in, so the size it causes does not feed back.
export function Measure({ onHeight, children }) {
    const ref = useRef(null);
    const cb = useRef(onHeight);
    cb.current = onHeight;
    useEffect(() => {
        const el = ref.current;
        if (!el || typeof ResizeObserver === "undefined") return undefined;
        const report = () => cb.current?.(Math.ceil(el.offsetHeight));
        report();
        const ro = new ResizeObserver(report);
        ro.observe(el);
        return () => { ro.disconnect(); };
    }, []);
    return <div ref={ref} className="kx-measure">{children}</div>;
}
