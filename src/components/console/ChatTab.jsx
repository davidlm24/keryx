import React, { useRef, useState } from "react";
import Icon from "./Icon";
import { Btn, Empty } from "./kx";
import { chatHead, isOperator, operatorChat, PEDIDO_MAX, isGerar } from "@/lib/console/pedidos";
import { keryx } from "@/api/keryxClient";
import { replyBack, replyLine, REFUSED } from "@/lib/console/gerarBack";
import { UNLINKED, NONE_NEAR, NONE_HELP } from "@/lib/console/gerarCulto";
import { pushToGerar } from "@/hooks/useGerar";
import { useGerarChat, useBackSoon } from "@/hooks/useGerarChat";
import { useLiveNow } from "@/hooks/useLiveState";
import { MenuButton } from "./Menu";
import { useDraft } from "./useDraft";
import { emptyFieldStep } from "@/lib/console/teamPane";
import { HELD_STEP_MS } from "@/lib/console/liveKeys";
import { usePinnedList, useMessageTools, TrashBtn, YouTubeCard } from "./PedidosTab";

// The Chat tab of Pedidos e chat, under the Setlist (TeamPane.jsx, owner
// 2026-12-26), and of Ferramentas when checked there: the conversation with the team
// of ONE culto of the GERAR (owner 2026-12-22, mockup "Mesa e KERYX", quadro
// 5): the strip says which, KERYX chooses it (gerarCulto.js) and Trocar,
// there only with another one near, changes it until that one is over. The
// operator's bubbles on the right, the team's on the left, "who · hh:mm" over
// each, the composer fixed at the bottom (Enter sends); every text is
// rendered as plain text. What the operator writes is a ServiceMessage of
// side "operator" made through the store (onWrite), then queued for the
// strip's culto (gerarOutbox.cjs).
//
// While the modo Equipe exists the phones of the Wi-Fi are here too: their
// messages have no culto and always show, a message from the GERAR then wears
// its badge, and a phone that wrote today keeps the field on with no culto,
// no connection or no internet, a line saying where the message goes.
// After Enviar, by the mouse too, the cursor is back in the field; while the
// field is empty ← → PageUp PageDown move the slide on air (emptyFieldStep).
// `novos`: the cultos Trocar has something new in (usePedidos.js). `ask`: how
// many times the pane was asked for (usePinnedList).
export default function ChatTab({ c, data, messages, onPrepare, onWrite, novos = [], onSettings, ask }) {
    const now = useLiveNow(30000);
    const chat = useGerarChat(messages, now || Date.now());
    const { view, choose } = chat;
    useBackSoon(chat);
    const rows = view.rows;
    const listRef = usePinnedList(rows.length, { ask, place: view.culto?.id });
    const tools = useMessageTools(c, data);
    const [text, setText, draft] = useDraft("chat");
    const [busy, setBusy] = useState(false);
    const field = useRef(null);
    const steppedAt = useRef(-Infinity);
    const onKey = (e) => {
        if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); return; }
        const step = emptyFieldStep(e, text);
        if (!step) return;
        e.preventDefault();
        // A held key moves a slide each HELD_STEP_MS, as anywhere in the console.
        const at = performance.now();
        if (e.repeat && at - steppedAt.current < HELD_STEP_MS) return;
        steppedAt.current = at;
        c.moveSlide?.(step);
    };
    const send = async () => {
        const fields = operatorChat(text);
        if (!fields || busy || !view.canSend) return;
        const { target } = view;
        setBusy(true);
        try {
            const row = await onWrite(target ? { ...fields, gerar_event: target } : fields);
            draft.sent(text);
            if (target) {
                pushToGerar(replyBack(row, target, globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`), c.say)
                    .then((queued) => (queued || !row?.id ? null : keryx.entities.ServiceMessage.update(row.id, { gerar_status: REFUSED }))).catch(() => {});
            }
        } catch (err) { c.say(err?.message || "Não foi possível enviar."); } finally { setBusy(false); }
    };
    const connect = onSettings && <Btn kind="outline" onClick={() => onSettings("conexoes")}>Ligar ao GERAR…</Btn>;
    return (
        <div className="ped-view">
            {view.culto && <Destino view={view} novos={novos} onChoose={choose} />}
            {!rows.length
                ? <Nothing view={view} connect={connect} />
                : (
                    <div className="ped-list ped-chatlist" ref={listRef} role="log" aria-label="Chat com a equipe">
                        {rows.map((r) => {
                            const op = isOperator(r);
                            return (
                                <div key={r.id} className={`ped-msg ${op ? "is-op" : ""}`}>
                                    <span className="ped-row">
                                        <span className="ped-h">{chatHead(r)}{view.mixed && isGerar(r) && <span className="ped-badge is-kind" title="Veio do GERAR">GERAR</span>}</span>
                                        <span className="ped-x"><TrashBtn r={r} onRemove={tools.remove} /></span>
                                    </span>
                                    {r.text && !(r.link && r.text === "Vídeo do YouTube") && <span className="ped-t">{r.text}</span>}
                                    {(() => { const line = replyLine(r); return line ? <span className={`ped-up is-${line.tone}`}>{line.tone !== "refused" && <Icon name={line.tone === "ok" ? "check" : "clock"} size={12} />}{line.words}</span> : null; })()}
                                    <YouTubeCard r={r} onPrepare={onPrepare} onSave={tools.saveLink} />
                                </div>
                            );
                        })}
                    </div>
                )}
            {view.line && <p className={`ped-dest-off ${view.line.tone === "quiet" ? "is-quiet" : ""}`} role="status">{view.line.words}</p>}
            {/* Not connected and no phone to answer: nowhere to write. */}
            {view.link === "off" && !view.phones ? rows.length > 0 && <span className="ped-dest-foot">{connect}</span> : (
                <form className="ped-compose" onSubmit={(e) => { e.preventDefault(); field.current?.focus(); send(); }}>
                    <input ref={field} className="kx-input" value={text} onChange={(e) => setText(e.target.value)} maxLength={PEDIDO_MAX.chat} disabled={!view.canWrite} placeholder="Escreva uma mensagem…" aria-label="Mensagem para a equipe" spellCheck
                        onKeyDown={onKey} />
                    <Btn kind="brand" type="submit" disabled={!text.trim() || busy || !view.canSend} title="Enviar · Enter" aria-label="Enviar"><Icon name="send" /></Btn>
                </form>
            )}
        </div>
    );
}

// The strip: the culto that gets the message.
function Destino({ view, novos, onChoose }) {
    const { culto, near, when } = view;
    const title = novos.length ? "Mandar para outro culto · há mensagem nova" : "Mandar para outro culto";
    return (
        <div className="ped-dest">
            <span className="ped-dest-t"><b title={culto.title}>{culto.title || "Culto sem nome"}</b><small>GERAR · {when}</small></span>
            {near.length > 1 && (
                <MenuButton label="Mandar para o culto"
                    trigger={(open, toggle) => (
                        <Btn small className={open ? "is-on" : ""} onClick={toggle} aria-haspopup="menu" aria-expanded={open} title={title}>
                            Trocar{novos.length > 0 && <span className="kx-tc-dot" aria-hidden="true" />}<Icon name="chevron-down" size={14} />
                        </Btn>
                    )}
                    items={near.map((n) => ({
                        label: n.culto.title || "Culto sem nome", meta: n.when, checked: n.culto.id === culto.id,
                        dot: novos.includes(n.culto.id) ? "mensagem nova" : undefined, onSelect: () => onChoose(n.culto.id),
                    }))} />
            )}
        </div>
    );
}

// No message on screen: why, and what to do.
function Nothing({ view, connect }) {
    if (view.link === "load") return <div className="kx-empty" />;
    if (view.link === "off") return <Empty icon="link" title={UNLINKED}>Com a conexão, o chat da equipe aparece aqui.{connect && <span className="ped-dest-act">{connect}</span>}</Empty>;
    if (view.link === "none") return <Empty icon="clock" title={NONE_NEAR}>{NONE_HELP}</Empty>;
    if (view.link === "wait") return view.offline
        ? <Empty icon="clock" title="Sem internet">O culto do GERAR aparece aqui quando a conexão voltar.</Empty>
        : <Empty icon="clock" title="Procurando o culto no GERAR…" />;
    return <Empty icon="chat" title="Nenhuma mensagem">O que a equipe escrever no GERAR aparece aqui.</Empty>;
}
