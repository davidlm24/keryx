// What each command that changes the screens takes off and what it leaves
// (vistoria de UX 2026-12-07: only Encerrar's question said it; a volunteer
// could not tell Tela preta from Limpar from Parar by their buttons). ONE
// source for the words — the Programa's pill and its menu, the player's
// Parar, Encerrar's question, the shortcut list and the Primeiros passos —
// and for the facts behind them, which airActions.test.mjs holds against
// shared/live-state.mjs (`op`, `takes`, `keeps`: the live state's own keys).
// Pure. Console only (never on the outputs' path).

import { slidesUnder } from "../../../shared/live-state.mjs";
import { prefState } from "../outputPrefs.js";

export const AIR_ACTIONS = {
    black: {
        label: "Tela preta", key: "black", op: "screen.set", args: { mode: "black" },
        takes: [], keeps: ["content", "media", "video", "audio", "tool", "communication", "background", "overlays", "alert"],
        does: "cobre as telas; o que está no ar e o som continuam por baixo",
        short: "cobre as telas; o que está no ar continua por baixo",
    },
    logo: {
        label: "Mostrar logo", key: "logo", op: "screen.set", args: { mode: "logo" },
        takes: [], keeps: ["content", "media", "video", "audio", "tool", "communication", "background", "overlays", "alert"],
        does: "cobre as telas com o logo; o que está no ar e o som continuam por baixo",
        short: "cobre as telas com o logo da igreja",
    },
    clear: {
        label: "Limpar texto", key: "clear", op: "text.clear", args: {},
        takes: ["content", "tool", "communication"], keeps: ["media", "video", "audio", "background", "overlays", "alert"],
        does: "tira a letra, o timer e o aviso; o fundo, a mídia e o som ficam",
        short: "tira a letra, o timer e o aviso; a mídia e o som ficam",
    },
    // The player's Parar: the layer it controls (media.clear, video.clear or audio.clear).
    stop: {
        label: "Parar", key: null, op: "media.clear", args: {},
        takes: ["media"], keeps: ["content", "tool", "communication", "background", "overlays", "alert"],
        does: "tira o vídeo ou o áudio e o som dele; a letra fica",
        short: "tira o vídeo ou o áudio do ar",
    },
    end: {
        label: "Encerrar a projeção", key: "end", op: "clear", args: {},
        takes: ["content", "media", "video", "audio", "tool", "communication"], keeps: ["overlays", "alert"],
        does: "tira texto, mídia, avisos e a música do player; fundo, logo no canto e sobreposições ficam",
        short: "tira tudo do ar na hora, música incluída",
    },
};

// A button's tooltip: "Tela preta · B · cobre as telas; …". `hint` is the
// key as the church's Teclas de uma letra say (keys.js keyHint), "" for none.
export function airTip(id, hint = "") {
    const a = AIR_ACTIONS[id];
    if (!a) return "";
    return [a.label, hint, a.does].filter(Boolean).join(" · ");
}

// The same for a menu item's tooltip (the label is the item's own).
export const airDoes = (id) => { const d = AIR_ACTIONS[id]?.does || ""; return d ? d[0].toUpperCase() + d.slice(1) : ""; };

// ←/→ and the clicker do not walk slides that something covers (UX-012,
// owner 2026-12-22, mark 32 = A): what the console and the phone say then,
// "" when the arrows walk. The live state refuses the step itself (walkable,
// shared/live-state.mjs); a click on a slide still changes it underneath.
// `projPref`: the Projeção's settings. What it does not receive (a clip only
// for the Vídeo screens) covers nothing the church reads there, and the arrows
// walk; stepArgs then tells the live state so.
const COVERS = { clock: "o relógio", stopwatch: "o cronômetro", timer: "o timer", freetext: "o texto", image: "a imagem", gif: "a imagem", video: "o vídeo", youtube: "o vídeo" };
export function coveredStep(live, projPref) {
    if (!slidesUnder(live)) return "";
    const seen = prefState("/Projection", live, projPref);
    if (seen.content) {
        if (!slidesUnder(seen)) return "";
        live = seen;
    }
    const over = live.tool ? COVERS[live.tool.mode] || "a ferramenta" : live.communication ? "o aviso" : live.media ? COVERS[live.media.kind] || "a mídia" : COVERS.video;
    return `${over[0].toUpperCase()}${over.slice(1)} está por cima. Tire ${over} para passar os slides.`;
}
// A verse of the chapter on air is only a move inside it (`onAir` of
// stageFromVerses) — unless something is over it there: it would change with
// nobody seeing, so it goes as any send and takes the screens (owner
// 2026-12-22, mark 31 = A). -> the passage the church reads now, or null.
export const passageSeen = (live, projPref) => (live?.content?.kind === "bible" && !coveredStep(live, projPref) ? live.content : null);
// The step's args once coveredStep let it go (`of`: the item it is of).
export const stepArgs = (live, of) => (slidesUnder(live) ? { ...(of ? { of } : {}), seen: true } : of ? { of } : undefined);

// Tela preta and the Logo cover an Aviso rápido too, and sending one takes
// neither off (DEZ-390): whoever sent it hears that it waits, and what to
// take off for it to be seen. null = it shows now.
//   -> { by: "black" | "logo", when, say, off }  `off`: the button that uncovers
const ALERT_WAITS = {
    black: { by: "black", when: "quando a tela preta sair", say: "As telas mostram a tela preta: o aviso aparece quando ela sair.", off: "Tirar a tela preta" },
    logo: { by: "logo", when: "quando o logo sair", say: "As telas mostram o logo: o aviso aparece quando ele sair.", off: "Tirar o logo" },
};
export const alertCovered = (live) => ALERT_WAITS[live?.screen] || null;

// Encerrar's question, in two sentences: what goes, what stays.
export const END_GOES = "Texto, mídia, avisos, timer e a música do player saem agora.";
export const END_STAYS = "O fundo, o logo no canto, as sobreposições, o Aviso rápido e um fundo musical ficam.";

// Encerrar's own tooltip: the button asks; what Esc does is the church's
// choice (User.esc_key: end | ask | off).
export function endTip(esc = "end") {
    const tail = esc === "ask" ? "Esc pergunta também" : esc === "off" ? "Esc não encerra" : "Esc encerra na hora, com Desfazer";
    return `${AIR_ACTIONS.end.label} (pergunta antes) · ${tail}`;
}

// The Primeiros passos' line on ending it all, by the same choice.
export function endStep(esc = "end") {
    const how = esc === "ask" ? "Esc pergunta antes de encerrar" : esc === "off" ? "Esc não encerra: use Encerrar, no Programa" : "Esc encerra na hora";
    return `${how}; Desfazer (Ctrl+Z) volta o que estava. ${END_STAYS}`;
}

// The shortcut list's line for a letter key.
export const airShortcut = (id) => { const a = AIR_ACTIONS[id]; return a ? `${a.label}: ${a.short}` : ""; };
