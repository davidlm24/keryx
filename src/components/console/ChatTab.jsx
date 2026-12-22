import React, { useState } from "react";
import Icon from "./Icon";
import { Btn, Empty } from "./kx";
import { chatOf, chatHead, isOperator, operatorChat, PEDIDO_MAX, isGerar } from "@/lib/console/pedidos";
import { keryx } from "@/api/keryxClient";
import { replyTarget, replyBack, replyLine, REFUSED } from "@/lib/console/gerarBack";
import { useGerar, pushToGerar } from "@/hooks/useGerar";
import { useDraft } from "./useDraft";
import { usePinnedList, useMessageTools, TrashBtn, YouTubeCard } from "./PedidosTab";

// The Chat tab of the panel beside the Prévia (Rodada Q; S12 = B, the
// owner's mockup "Pedidos x chat, o operador também escreve…"): the culto's
// messages only (the pedidos are their own tab), as a conversation both
// ways — the operator's on the right in gold, the Equipe's on the left,
// "who · hh:mm" over each — and the composer fixed at the bottom (Enter
// sends). What the operator writes is a ServiceMessage of side "operator"
// written through the store (onWrite), never a network action: the phones
// read it with their next `requests`, labelled "Operador". Every text is
// rendered as plain text.
export default function ChatTab({ c, data, messages, onPrepare, onWrite }) {
    const rows = chatOf(messages || []);
    const listRef = usePinnedList(rows.length);
    const tools = useMessageTools(c, data);
    const gerar = useGerar().status;
    const [text, setText, draft] = useDraft("chat");
    const [busy, setBusy] = useState(false);
    const send = async () => {
        const fields = operatorChat(text);
        if (!fields || busy) return;
        // D7 = A: also to the GERAR's culto of its last message here.
        const target = replyTarget(rows, gerar);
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
    return (
        <div className="ped-view">
            {!rows.length
                ? <Empty icon="chat" title="Nenhuma mensagem">O que a equipe escrever pelo celular, com o código da Equipe, aparece aqui. O que você responder vai para os celulares.</Empty>
                : (
                    <div className="ped-list ped-chatlist" ref={listRef} role="log" aria-label="Chat com a equipe">
                        {rows.map((r) => {
                            const op = isOperator(r);
                            return (
                                <div key={r.id} className={`ped-msg ${op ? "is-op" : ""}`}>
                                    <span className="ped-row">
                                        <span className="ped-h">{chatHead(r)}{isGerar(r) && <span className="ped-badge is-kind" title="Veio do GERAR">GERAR</span>}</span>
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
            <form className="ped-compose" onSubmit={(e) => { e.preventDefault(); send(); }}>
                <input className="kx-input" value={text} onChange={(e) => setText(e.target.value)} maxLength={PEDIDO_MAX.chat} placeholder="Escreva uma mensagem…" aria-label="Mensagem para a equipe" spellCheck
                    onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }} />
                <Btn kind="brand" type="submit" disabled={!text.trim() || busy} title="Enviar · Enter" aria-label="Enviar"><Icon name="send" /></Btn>
            </form>
        </div>
    );
}
