import React, { useState } from "react";
import { dblSends, dblWord } from "./dblSend";
import { useDraft } from "./useDraft";
import { keryx } from "@/api/keryxClient";
import Icon from "./Icon";
import { Btn, IconBtn, Field, NumInput } from "./kx";
import { useConfirm, deleteQuestion } from "./ConfirmDialog";
import { stageFromTool } from "@/lib/console/stage";
import { clockOf } from "@/lib/console/notice";
import { cleanPreset, canKeep, presetOf, orderPresets } from "@/lib/console/alertPresets";
import { timerChoices, canKeepTimer, cleanMinutes, minutesLabel, ADJUST_STEPS } from "@/lib/console/timerPresets";
import { alertCovered } from "@/lib/console/airActions";
import { airedAt, toolTime } from "@shared/live-state.mjs";
import { useLiveNow } from "@/hooks/useLiveState";

// The quick controls that go to the screens without a library row: the
// Aviso rápido, the ready timers and the clocks (the tab Relógio). They live in the
// panel beside the Prévia (its tabs, 2026-10-13) and, where that panel is
// not on screen or does not show them, in the Biblioteca's Avisos tab.

const mmss = (s) => { s = Math.max(0, Math.round(s || 0)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };

// How long the aviso has been on the screens, on its own clock: the tick
// re-renders this line, not the panel.
function AlertSince({ since }) {
    const now = useLiveNow(1000);
    return <span className="kx-meta">{mmss((now - since) / 1000)}</span>;
}

// Aviso rápido: the field, Mostrar and the mensagens prontas (AlertPreset,
// src/lib/console/alertPresets.js): a click puts one in the field to
// complete it, a double click shows it at once (dblSend.js: not when the
// church has it only prepare); the star keeps what is in the field. The one
// control that bypasses the Prévia. The ONE box of the Aviso rápido in the
// console (2026-11-09, A3 = A): Ferramentas › Avisos and the menu's popover
// (Ferramentas › Aviso rápido…). 200 characters, as the phone and the
// mensagens prontas.
// alertLeft() -> the console's words for the open screens that leave the
// aviso out by their rule ("" none), told in this line so they are said once.
export function QuickAlert({ c, data, alertLeft, autoFocus = false }) {
    const [alertText, setAlertText, draft] = useDraft("alert");
    // Under Tela preta or the Logo nobody sees it yet: it says so, with the
    // button that uncovers the screens (DEZ-390).
    const show = (message) => c.callOp("alert.show", { message, type: "message" }).then(() => {
        const under = alertCovered(keryx.live.current() || c.cur);
        if (!under) return;
        const left = alertLeft?.();
        c.say(left ? `${under.say} ${left}.` : under.say, { label: under.off, run: () => { if ((keryx.live.current() || c.cur)?.screen === under.by) c.callOp("screen.set", { mode: "show" }).catch(() => {}); } });
    });
    const showAlert = () => {
        const text = alertText.trim();
        if (!text) return;
        show(text).then(() => draft.sent(alertText)).catch(() => {});
    };
    const presets = orderPresets(data.alertPresets);
    const kept = presetOf(alertText, presets);
    const keep = canKeep(alertText, presets);
    const keepAlert = () => {
        if (!keep.ok) { c.say(keep.why); return; }
        keryx.entities.AlertPreset.create({ message: cleanPreset(alertText) }).then(() => c.say("Mensagem salva.")).catch((err) => c.say(err?.message || "Não foi possível salvar a mensagem."));
    };
    const confirm = useConfirm();
    const dropPreset = async (p) => {
        if (!(await confirm(deleteQuestion("a mensagem", p.message)))) return;
        keryx.entities.AlertPreset.delete(p.id).catch((err) => c.say(err?.message || "Não foi possível excluir a mensagem."));
    };
    const sendPreset = (p) => show(p.message).catch(() => {});
    const alert = c.cur?.alert;
    return (
        <>
            <div className="qt-row">
                <Field icon={null} value={alertText} onChange={setAlertText} placeholder="Aviso para as telas" style={{ flex: 1 }} inputProps={{ spellCheck: true, maxLength: 200, autoFocus, "aria-label": "Aviso rápido" }} onKeyDown={(e) => { if (e.key === "Enter") showAlert(); }} />
                <Btn onClick={showAlert} title="Mostrar nas telas agora · Enter">Mostrar</Btn>
                <IconBtn name="star" on={Boolean(kept)} disabled={!kept && !alertText.trim()} title={kept ? "Esta mensagem já está salva" : "Salvar esta mensagem como pronta"} aria-label="Mensagem pronta" onClick={keepAlert} />
            </div>
            <div className="kx-presets" role="list" aria-label="Mensagens prontas">
                {!presets.length && <span className="kx-meta kx-presets-empty">Escreva um aviso e use a estrela para salvá-lo como mensagem pronta. Ex.: Chamar pessoa, Kids, Carro.</span>}
                {presets.map((p) => (
                    <span key={p.id} role="listitem" className={`kx-preset ${kept?.id === p.id ? "is-on" : ""}`}>
                        <button type="button" className="kx-t kx-preset-t" title={`${p.message}
Clique coloca no campo${dblWord(" · dois cliques mostram nas telas")}`} onClick={() => setAlertText(p.message)} onDoubleClick={!dblSends() ? undefined : () => sendPreset(p)}>{p.message}</button>
                        <button type="button" className="kx-t kx-preset-x" aria-label={`Excluir a mensagem: ${p.message}`} title="Excluir esta mensagem pronta…" onClick={() => dropPreset(p)}><Icon name="x" size={12} /></button>
                    </span>
                ))}
            </div>
            {alert && (
                <div className="kx-alert">
                    <Icon name="megaphone" className="kx-banner-i" />
                    <span className="kx-alert-t" title={alertCovered(c.cur)?.say}>{alert.message}</span>
                    <AlertSince since={airedAt(alert)} />
                    <Btn onClick={() => c.callOp("alert.clear").catch(() => {})}>Tirar</Btn>
                </div>
            )}
        </>
    );
}

// A timer on air: its time left, and −1/+1/+5 min (tool.adjust; refused
// while the screens are locked). Its time left counts on its own clock.
export function OnAirTimer({ c }) {
    const t = c.cur?.tool?.mode === "timer" ? c.cur.tool : null;
    const now = useLiveNow(1000, Boolean(t));
    if (!t) return null;
    return (
        <div className="kx-tool-pick kx-timer-air" role="group" aria-label="Timer no ar">
            <span className="kx-meta">No ar</span>
            <span className="kx-timer-left">{clockOf(toolTime(t, now))}</span>
            {ADJUST_STEPS.map(([ms, label]) => <Btn key={ms} small onClick={() => c.callOp("tool.adjust", { deltaMs: ms }).catch((err) => c.say(err?.message || "Não foi possível mudar o tempo."))} title={ms < 0 ? "Tira um minuto do timer no ar" : `Dá ${label.slice(1)} ao timer no ar`}>{label}</Btn>)}
            <Btn small onClick={() => c.callOp("tool.clear").catch(() => {})}>Tirar</Btn>
        </div>
    );
}

// Timers prontos (TimerPreset, src/lib/console/timerPresets.js): the five
// that always come and the church's own. A click prepares the timer, a
// double click sends it; the star keeps the minutes in the field.
export function ReadyTimers({ c, data, onPrepare, onGo, onPrepared }) {
    const [minutes, setMinutes] = useState(5);
    const timers = timerChoices(data.timerPresets);
    const keepTimer = canKeepTimer(minutes, data.timerPresets);
    const keepTimerNow = () => {
        if (!keepTimer.ok) { c.say(keepTimer.why); return; }
        keryx.entities.TimerPreset.create({ minutes: cleanMinutes(minutes) }).then(() => c.say(`${minutesLabel(cleanMinutes(minutes))} salvo.`)).catch((err) => c.say(err?.message || "Não foi possível salvar o tempo."));
    };
    const confirm = useConfirm();
    const dropTimer = async (t) => {
        if (!(await confirm(deleteQuestion("o tempo", minutesLabel(t.minutes))))) return;
        keryx.entities.TimerPreset.delete(t.id).catch((err) => c.say(err?.message || "Não foi possível excluir o tempo."));
    };
    const timerStage = (m) => stageFromTool("timer", { minutes: m });
    return (
        <>
            <div className="kx-timer-presets" role="group" aria-label="Timers prontos">
                {timers.map((t) => (
                    <span key={t.minutes} className={`kx-preset kx-timer-chip ${minutes === t.minutes ? "is-on" : ""}`}>
                        <button type="button" className="kx-t kx-preset-t" title={`${minutesLabel(t.minutes)} · clique põe na prévia${dblWord(" · dois cliques mostram nas telas")}`}
                            onClick={() => { setMinutes(t.minutes); onPrepare(timerStage(t.minutes)); }}
                            onDoubleClick={!dblSends() ? undefined : () => { setMinutes(t.minutes); onGo ? onGo(timerStage(t.minutes)) : onPrepare(timerStage(t.minutes)); }}>{minutesLabel(t.minutes)}</button>
                        {t.id && <button type="button" className="kx-t kx-preset-x" aria-label={`Excluir o tempo ${minutesLabel(t.minutes)}`} title="Excluir este tempo salvo…" onClick={() => dropTimer(t)}><Icon name="x" size={12} /></button>}
                    </span>
                ))}
            </div>
            <div className="kx-tool-pick">
                <span className="kx-meta">Minutos</span>
                <NumInput min={1} max={180} value={minutes} onChange={setMinutes} aria-label="Minutos" className="qt-min" />
                <IconBtn name="star" small disabled={!keepTimer.ok} title={keepTimer.ok ? "Salvar este tempo na lista" : keepTimer.why} onClick={keepTimerNow} />
                <Btn onClick={() => { onPrepare(timerStage(minutes)); onPrepared?.(); }}>Pôr na prévia</Btn>
            </div>
        </>
    );
}

// The tab Relógio (id ferramentas): Relógio and Cronômetro go to the Prévia at once; Timer opens
// the ready timers. There is no Texto livre any more (owner 2026-11-09): a
// text for the screens is an aviso, made in the editor of avisos.
export function ToolsPicker({ c, data, onPrepare, onGo }) {
    const [tool, setTool] = useState(null);
    const pickTool = (mode) => {
        if (mode === "clock" || mode === "stopwatch") { onPrepare(stageFromTool(mode)); setTool(null); return; }
        setTool(tool === mode ? null : mode);
    };
    return (
        <>
            <div className="kx-tools">
                {[["clock", "Relógio"], ["stopwatch", "Cronômetro"], ["timer", "Timer"]].map(([mode, label]) => (
                    <button type="button" key={mode} className={`kx-tool kx-t ${tool === mode || c.cur?.tool?.mode === mode ? "is-on" : ""}`} aria-pressed={c.cur?.tool?.mode === mode} aria-expanded={mode === "timer" ? tool === "timer" : undefined} onClick={() => pickTool(mode)}>
                        <Icon name="clock" />{label}
                    </button>
                ))}
            </div>
            <OnAirTimer c={c} />
            {tool === "timer" && <ReadyTimers c={c} data={data} onPrepare={onPrepare} onGo={onGo} onPrepared={() => setTool(null)} />}
        </>
    );
}
