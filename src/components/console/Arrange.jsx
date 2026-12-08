import React from "react";
import Icon from "./Icon";

// Ver › Editar painéis: the banner under the top bar while editing, never
// over a monitor. It stays in the flow — a mode, not an alert: floating it
// would cover the panel headers you drag (A4 = A, 2026-11-14, mockup
// "Avisos flutuantes"; the state alerts are the top bar's, TopBar.jsx). Where
// the modules go is the dock's (Dock.jsx, src/lib/console/dock.js);
// `children`: the tray and the compact controls (Tamanhos, Divisão as a
// menu, No ar, Travar, Painéis). One tighter line where it fits (32 px;
// the hint only in the title's tooltip); what does not fit wraps inside
// `.arr-body`, and Restaurar and Concluir — the way out — stay at the right
// end of the first line (owner 2026-12-08, mockup "Auditoria de layout 08/12"
// round 2, J3 = A: at 1240 px Concluir fell alone to a second line).
export function EditBanner({ onRestore, onDone, children = null }) {
    return (
        <div className="kx-banner is-edit arr-banner" role="status">
            <Icon name="panels" className="kx-banner-i" />
            <div className="arr-body">
                <span className="kx-alert-title" title="Arraste um painel pelo título: na borda de outro divide, no meio vira aba, na Bandeja sai do console. Clique no nome: Mover para…; ⧉ destaca numa janela própria; × tira para a bandeja. Esc conclui.">Editando os painéis</span>
                {children}
            </div>
            <div className="arr-out">
                <button type="button" className="kx-btn kx-t" onClick={onRestore} title="Restaurar posições: volta os módulos e os tamanhos ao padrão">Restaurar</button>
                <button type="button" className="kx-btn kx-banner-main kx-t" onClick={onDone}>Concluir</button>
            </div>
        </div>
    );
}
