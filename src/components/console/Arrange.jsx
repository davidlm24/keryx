import React from "react";
import Icon from "./Icon";

export function EditBanner({ onRestore, onDone, children = null }) {
    const [help, setHelp] = React.useState(false);
    return (
        <div className="kx-banner is-edit arr-banner" role="status">
            <div className="arr-body">
                <button type="button" className="kx-btn kx-t" aria-expanded={help} onClick={() => setHelp(!help)} title="Como organizar os painéis">
                    <Icon name="help" />Como organizar
                </button>
                {children}
                {help && <span className="arr-help">Arraste o título até uma borda para dividir o espaço ou até o centro para criar uma aba. Clique no nome para mover pelo menu. Use ⧉ para destacar e × para guardar na bandeja. Esc conclui.</span>}
            </div>
            <div className="arr-out">
                <button type="button" className="kx-btn kx-t" onClick={onRestore} title="Restaurar posições: volta os módulos e os tamanhos ao padrão">Restaurar</button>
                <button type="button" className="kx-btn kx-banner-main kx-t" onClick={onDone}>Concluir</button>
            </div>
        </div>
    );
}
