// Ajuda › Primeiros passos (owner 2026-10-20, Rodada M0): the console in
// seven steps, for whoever takes the projection desk for the first time.
// Each step says where the thing is and may offer one button that opens it
// (`go`: an id the console's dialog maps to its own action). The keys follow
// the church's "Teclas de uma letra" (`hint`, keys.js keyHint): with the
// letters off, the step names the button instead of the letter. Esc and the
// double click are the church's choice too (`esc`, `dbl`: User.esc_key and
// double_click, as shortcutsFor takes them; DEZ-230).
//
// A step: { title, text, go?: { id, label } }.

import { endStep } from "./airActions.js";

export const FIRST_STEP_GOALS = ["outs", "planner", "search", "verify"];

export function firstSteps(hint = () => null, { esc = "end", dbl = "send" } = {}) {
    const key = (action, fallback) => {
        const k = hint(action);
        return k ? `${fallback} (${k})` : fallback;
    };
    return [
        {
            title: "Ligue as telas",
            text: "Com o projetor ligado, abra a Projeção em Saídas: o status das telas, no topo, à direita. Cada saída aberta mostra o que está no ar.",
            go: { id: "outs", label: "Abrir Saídas" },
        },
        {
            title: "Monte o culto",
            text: "Em Planejar o culto, ponha músicas, passagens, avisos e mídias na ordem e, com o botão direito na aba do culto, escolha Ativar o culto: a Setlist, à direita, passa a ser essa lista em todos os computadores. Para algo rápido, use o + da própria Setlist.",
            go: { id: "planner", label: "Planejar o culto" },
        },
        {
            title: "Prepare na Prévia",
            text: "Um clique num item da Setlist, da Biblioteca ou dos Slides o põe na Prévia. A Prévia é só sua: nada vai às telas ainda.",
        },
        {
            title: "Envie ao ar",
            text: (dbl === "prepare" ? "Enter ou o botão Enviar ao ar" : "Enter ou um duplo clique") + " envia o que está na Prévia. ← e → passam os slides no ar; ↑ e ↓ escolhem o próximo, em dourado (verde é o que está no ar).",
        },
        {
            title: "Busque qualquer coisa",
            text: `A busca do topo (${hint("search") || "Ctrl+F"}) acha músicas, mídias e passagens: digite "jo 3 16" e a Bíblia abre no versículo.`,
            go: { id: "search", label: "Abrir a busca" },
        },
        {
            title: "Se algo der errado",
            text: `${key("black", "Tela preta")}, ${key("logo", "Logo")} e ${key("clear", "Limpar")} ficam no Programa: a Tela preta e o Logo só cobrem as telas, o Limpar tira a letra. ${endStep(esc)}`,
        },
        {
            title: "Antes do culto",
            text: "Verificar tudo confere as telas, as mídias e as Bíblias. Para ensaiar sem mexer nas telas, use Culto › Treinar o culto.",
            go: { id: "verify", label: "Verificar tudo" },
        },
    ];
}
