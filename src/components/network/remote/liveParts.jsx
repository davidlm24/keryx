import React, { useState } from "react";
import Icon from "@/components/console/Icon";
import { useLiveNow } from "@/hooks/useLiveState";
import { ADJUST_STEPS, BUILTIN_MINUTES, minutesLabel } from "@/lib/console/timerPresets";
import { allowed, canRun, followInfo, setlistStrip, slideInfo, slideRows, timerInfo } from "@/lib/network/remoteView";
import { nextCommand } from "@/lib/network/remoteTabs";
import { Cmd, Sheet } from "./parts";

// The pieces of Apresentar (the Setlist strip, the letra automática, a timer
// on air) and the sheets of Mais › Enviar (Slides, Aviso, Timer). The slide
// arrows, Encerrar and the player are the dock's (ControlDock.jsx).

// Apresentar's strip (owner's vistoria 2026-11-07, P1 = A): Item anterior
// and Próximo item in SETLIST order, as the console's Setlist footer, sent
// at once. picked: an item chosen in the Setlist under a video on air (P2),
// which takes the gold side as "Enviar ao ar · título".
export function SetlistStrip({ live, state, caps, c, picked = null, onSent }) {
    if (!canRun(caps, "sendNext")) return null;
    const s = setlistStrip(state);
    const go = nextCommand(state, live);
    return (
        <div className="rm-pair rm-sstrip">
            {s.hasPrev && (
                <Cmd c={c} k="prevItem" action="sendItem" args={{ itemId: s.prev?.id || "" }} className="is-two" disabled={!s.prev || !s.prev.ok} title={s.prev ? `${s.prevWord}: ${s.prev.title}` : "Nada antes na setlist"}>
                    <small><Icon name="chevron-left" size={14} />{s.prevWord}</small><b>{s.prev ? s.prev.title : "Nada antes"}</b>
                </Cmd>
            )}
            {picked
                ? (
                    <Cmd c={c} k="sendItem" action="sendItem" args={{ itemId: picked.id }} className="is-go is-two" then={onSent} title={`Enviar ao ar: ${picked.title}`}>
                        <small>Enviar ao ar</small><b>{picked.title}</b>
                    </Cmd>
                )
                : (
                    <Cmd c={c} k="sendNext" action={go.action} args={go.args} className="is-go is-two" disabled={go.off} title={s.next ? `Próximo item: ${s.next.title}` : "Nada depois na setlist"}>
                        <small>Próximo item<Icon name="chevron-right" size={14} /></small><b>{s.next ? s.next.title : "Nada depois na setlist"}</b>
                    </Cmd>
                )}
        </div>
    );
}

// Mais › Enviar: Slides, Aviso and Timer, each opening its sheet.
// slides: the Slides launcher too (Mais has none since N6: No ar has the
// slides); top: the first heading of its page.
export function SendLaunchers({ live, state, caps, c, slides = true, top = false }) {
    const [sheet, setSheet] = useState(null);
    const content = live?.content || null;
    const s = slideInfo(content);
    const can = (a) => canRun(caps, a);
    const withSlides = slides && can("goto");
    if (!withSlides && !can("alert") && !can("tool") && !can("stageCue")) return null;
    return (
        <>
            <h2 className={`rm-sec ${top ? "is-top" : ""}`}>Enviar</h2>
            <div className={[withSlides, can("alert"), can("tool"), can("stageCue")].filter(Boolean).length >= 3 ? "rm-trio" : "rm-pair"}>
                {withSlides && <button type="button" className="rm-b" disabled={!s.has || s.count < 2 || !allowed("goto", {}, c.flags)} onClick={() => setSheet("slides")}><Icon name="list" size={22} />Slides</button>}
                {can("alert") && <button type="button" className="rm-b" disabled={!allowed("alert", {}, c.flags) && !live?.alert} onClick={() => setSheet("alert")}><Icon name="bell" size={22} />Aviso rápido</button>}
                {can("tool") && <button type="button" className="rm-b" disabled={!allowed("tool", {}, c.flags)} onClick={() => setSheet("timer")}><Icon name="clock" size={22} />Timer</button>}
                {can("stageCue") && <button type="button" className="rm-b" onClick={() => setSheet("stage")}><Icon name="edit" size={22} />Palco</button>}
            </div>
            {sheet === "slides" && <SlidesSheet content={content} c={c} onClose={() => setSheet(null)} />}
            {sheet === "alert" && <AlertSheet live={live} state={state} c={c} onClose={() => setSheet(null)} />}
            {sheet === "timer" && <TimerSheet state={state} c={c} onClose={() => setSheet(null)} />}
            {sheet === "stage" && <StageSheet live={live} c={c} onClose={() => setSheet(null)} />}
        </>
    );
}

// Letra automática: the song on air follows its video, its playback or the
// live clock; start, pause, resume.
export function FollowCard({ content, caps, c }) {
    const f = followInfo(content);
    if (!f || !caps.has("follow")) return null;
    const word = { start: "Iniciar", pause: "Pausar", resume: "Retomar" }[f.action] || "";
    return (
        <section className="rm-card rm-inline" aria-label="Letra automática">
            <span className="rm-inline-t"><span className="rm-k">Letra automática</span><b>{f.label}</b></span>
            {f.action && <Cmd c={c} action="follow" args={{ do: f.action }} className="is-sm">{word}</Cmd>}
        </section>
    );
}

// A timer on air: its time, −1 / +1 / +5 min.
export function TimerCard({ live, caps, c }) {
    const now = useLiveNow(1000, Boolean(live?.tool));
    const t = timerInfo(live, now);
    if (!t) return null;
    return (
        <section className="rm-card rm-timer" aria-label={t.mode === "timer" ? "Timer no ar" : "Cronômetro no ar"}>
            <span className="rm-timer-n">{t.text}</span>
            {t.adjust && caps.has("timer") && ADJUST_STEPS.map(([ms, word]) => (
                <Cmd key={ms} c={c} k={`t${ms}`} action="timerAdjust" args={{ deltaMs: ms }} className="is-sm" label={word}>{word.replace(" min", "")}</Cmd>
            ))}
        </section>
    );
}

// Ir para o slide: a tap sends it (the content is already on air).
export function SlidesSheet({ content, c, onClose }) {
    const rows = slideRows(content);
    return (
        <Sheet title="Ir para o slide" onClose={onClose}>
            <div className="rm-list">
                {rows.map((r) => (
                    <Cmd key={r.i} c={c} k="goto" action="goto" args={{ index: r.i }} className={`rm-item ${r.air ? "is-sel" : ""}`} then={onClose}>
                        <span className="rm-item-t"><b>{r.i + 1} · {r.title}</b>{r.sub && <small>{r.sub}</small>}</span>
                        {r.air && <span className="rm-tag is-air">no ar</span>}
                    </Cmd>
                ))}
            </div>
        </Sheet>
    );
}

// Aviso rápido: the text (or one of the avisos prontos), as it will look,
// then Mostrar na tela; Tirar o aviso rápido while one is on.
export function AlertSheet({ live, state, c, onClose }) {
    const presets = state?.alerts || [];
    const [text, setText] = useState(live?.alert?.message || "");
    const preset = presets.find((p) => p.message === text) || null;
    const args = preset ? { presetId: preset.id } : { message: text.trim() };
    return (
        <Sheet title="Aviso rápido" onClose={onClose}>
            <label className="rm-field">
                <input value={text} onChange={(e) => setText(e.target.value)} maxLength={200} placeholder="O que aparece na tela" aria-label="Texto do aviso" enterKeyHint="send" />
            </label>
            {presets.length > 0 && (
                <div className="rm-chips is-wrap">
                    {presets.map((p) => <button key={p.id} type="button" className="rm-chip" aria-pressed={p.message === text} onClick={() => setText(p.message)}>{p.message}</button>)}
                </div>
            )}
            {text.trim() && <><p className="rm-hint">Assim aparece na tela{live?.screen === "logo" ? " quando o logo sair" : live?.screen === "black" ? " quando a tela preta sair" : ""}:</p><div className="rm-alert-prev" aria-hidden="true"><div className="rm-alert-band">{text.trim()}</div></div></>}
            <div className="rm-pair">
                <Cmd c={c} action="alert" args={args} className="is-go" disabled={!text.trim()} then={onClose}>Mostrar na tela</Cmd>
                {live?.alert
                    ? <Cmd c={c} action="alertClear" then={onClose}>Tirar o aviso rápido</Cmd>
                    : <button type="button" className="rm-b" onClick={onClose}>Cancelar</button>}
            </div>
        </Sheet>
    );
}

// Mensagem ao palco (2026-11-30): a note only the Palco and the Pastor show,
// with an optional countdown; Tirar while one is there.
const CUE_MINUTES = [0, 2, 5, 10, 15];
export function StageSheet({ live, c, onClose }) {
    const [text, setText] = useState("");
    const [minutes, setMinutes] = useState(0);
    const cue = live?.stage;
    return (
        <Sheet title="Mensagem ao palco" onClose={onClose}>
            <label className="rm-field">
                <input value={text} onChange={(e) => setText(e.target.value)} maxLength={80} placeholder="Só o Palco, o Pastor e o Púlpito veem" aria-label="Mensagem ao palco" enterKeyHint="send" />
            </label>
            <div className="rm-chips is-wrap" role="group" aria-label="Contar o tempo">
                {CUE_MINUTES.map((m) => <button key={m} type="button" className="rm-chip" aria-pressed={minutes === m} onClick={() => setMinutes(m)}>{m ? `${m} min` : "Sem tempo"}</button>)}
            </div>
            {cue && <p className="rm-hint">No palco agora: {cue.text}</p>}
            <div className="rm-pair">
                <Cmd c={c} action="stageCue" args={{ text: text.trim(), ...(minutes ? { minutes } : {}) }} className="is-go" disabled={!text.trim()} then={onClose}>Enviar ao palco</Cmd>
                {cue
                    ? <Cmd c={c} action="stageClear" then={onClose}>Tirar do palco</Cmd>
                    : <button type="button" className="rm-b" onClick={onClose}>Cancelar</button>}
            </div>
        </Sheet>
    );
}

// Timer: the timers prontos (5…60 min and the church's), the clock and the
// stopwatch. A tap puts it on air.
export function TimerSheet({ state, c, onClose }) {
    const timers = state?.timers?.length ? state.timers : BUILTIN_MINUTES.map((m) => ({ id: `min-${m}`, minutes: m }));
    return (
        <Sheet title="Timer" onClose={onClose}>
            <div className="rm-chips is-wrap">
                {timers.map((t) => (
                    <Cmd key={t.id} c={c} k="tool" action="tool" args={{ mode: "timer", minutes: t.minutes }} className="rm-chip" then={onClose}>{minutesLabel(t.minutes)}</Cmd>
                ))}
            </div>
            <div className="rm-pair">
                <Cmd c={c} k="tool" action="tool" args={{ mode: "clock" }} then={onClose}><Icon name="clock" size={18} />Relógio</Cmd>
                <Cmd c={c} k="tool" action="tool" args={{ mode: "stopwatch" }} then={onClose}>Cronômetro</Cmd>
            </div>
            <button type="button" className="rm-b is-sm" onClick={onClose}>Cancelar</button>
        </Sheet>
    );
}
