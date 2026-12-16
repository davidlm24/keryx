import React from "react";
import Icon from "./Icon";
import { useOutputLooks } from "@/hooks/useOutputPref";
import OUTPUT_NAMES from "@shared/outputNames.json";

// "Simular numa janela ▾" (owner 2026-12-16, "uma janela só", menu com as
// saídas): the outputs by the church's names; choosing one opens that
// output's own page in a window with the training's air (the console's
// openSimulation, src/api/trainingLive.js), one window per output. The
// Saídas popover, Configurações › Telas e saídas and the training banner.
export default function SimulateMenu({ onPick, small = false }) {
    const look = useOutputLooks();
    const pick = (e) => {
        const path = e.target.value;
        e.target.value = "";
        if (path) onPick(path);
    };
    return (
        <span className={`kx-btn kx-btn-outline kx-t sim-pick ${small ? "is-small" : ""}`} title="Abre a saída escolhida numa janela com o ar do treino">
            Simular numa janela<Icon name="chevron-down" size={12} />
            <select value="" onChange={pick} aria-label="Simular numa janela: escolha a saída">
                <option value="" disabled>Escolha a saída…</option>
                {Object.keys(OUTPUT_NAMES).map((key) => <option key={key} value={key}>{look(key).name || OUTPUT_NAMES[key]}</option>)}
            </select>
        </span>
    );
}
