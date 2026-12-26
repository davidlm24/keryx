import React from "react";
import { IconBtn, PanelGuard } from "./kx";
import { TabRow } from "./TabsPanel";
import PedidosTab from "./PedidosTab";
import ChatTab from "./ChatTab";
import { openPedidos } from "@/lib/console/pedidos";

// Pedidos e chat (owner 2026-12-26, request 6; mockup "KERYX · sete pedidos",
// page 3): the pane the top bar's balloon opens under the Setlist
// (SetlistColumn.jsx). One header row: the two tabs — Pedidos with how many
// are still open, a gold dot on the one with news —, the + (Novo pedido…) and
// the ×. The tabs are the same ones Ferramentas can show. A panel, never a
// popup: Esc in one of its fields leaves the field, anywhere else it ends the
// projection, as ever; it closes with the × or the balloon. An error in a
// pedido stays here (its own guard): the Setlist goes on. In the Bíblia it is
// under the Texto, with no Setlist in sight: `drags` false, the cards stay put.
export default function TeamPane({ c, data, messages, tab, onTab, noting, onNoting, onClose, unread = {}, ask, resetOn, style, drags = true, onPrepare, onAddSong, onAddMedia, onAddStage, onLyricsSearch, onWrite, onSettings }) {
    const tabs = [
        { id: "pedidos", name: "Pedidos", count: openPedidos(messages || []), dot: unread.pedidos ? "novos" : undefined },
        { id: "chat", name: "Chat", dot: unread.chat ? "mensagem nova" : undefined },
    ];
    return (
        <section className="kx-panel team-pane" aria-label="Pedidos e chat" data-team-tab={tab} style={style}>
            <div className="kx-panel-h">
                <TabRow tabs={tabs} active={tab} onPick={onTab} label="Pedidos e chat" />
                <span className="kx-section" />
                <IconBtn name="plus" small title="Novo pedido…" aria-pressed={noting} on={noting} onClick={() => onNoting(!noting)} />
                <IconBtn name="x" small title="Fechar" aria-label="Fechar Pedidos e chat" onClick={onClose} />
            </div>
            <div className="kx-panel-b">
                <PanelGuard key={tab} name="Pedidos e chat" resetOn={resetOn}>
                    {tab === "chat"
                        ? <ChatTab ask={ask} c={c} data={data} messages={messages} onPrepare={onPrepare} onWrite={onWrite} novos={unread.cultos} onSettings={onSettings} />
                        : <PedidosTab ask={ask} c={c} data={data} messages={messages} onPrepare={onPrepare} onAddSong={onAddSong} onAddMedia={onAddMedia} onAddStage={onAddStage} onLyricsSearch={onLyricsSearch} onWrite={onWrite} noting={noting} setNoting={onNoting} drags={drags} />}
                </PanelGuard>
            </div>
        </section>
    );
}
