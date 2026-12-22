import { PREF_OUTPUTS, prefState, ownsTheme, normalizePref, outputLook, ruleSummary, cornerOf } from "../outputPrefs.js";
import { sizeLabel } from "../textSize.js";
import { themeBackgroundArgs } from "./themeCore.js";
import { themeName } from "./themes.js";

// "Por que está assim?" (Editor da tela › Ajustes › Aparência; owner
// 2026-11-30, the audit's card = Trazer): where this screen's look comes
// from, now — its theme, its Fundo, the text's size, what it does with
// nothing on air, what it receives, its scale and margins. Read off the same
// prefState the screen draws, so it can never say what the screen does not.
// `live` the live state, `pref` normalized, `rule` its content rule,
// `themeInUse` the console's theme in use (an id).
export function explainLook({ page, live, pref, rule, themes = [], themeInUse = "" }) {
    const own = ownsTheme(page) && pref?.themeId ? (themes || []).find((t) => t.id === pref.themeId) || null : null;
    const state = prefState(page, live, pref, own);
    const content = state?.content || null;
    const inUse = themeInUse ? (themes || []).find((t) => t.id === themeInUse) || null : null;
    const onAir = Boolean(content || state?.media || state?.communication || state?.tool || state?.video);
    const scale = Math.round((pref?.scale || 1) * 100);

    const tema = own
        ? `${themeName(own)} · o tema desta tela`
        : content
            ? `o do item no ar${inUse ? ` (em uso no console: ${themeName(inUse)})` : ""}`
            : "nenhum agora: nada com texto no ar";
    // The Tela preta or the Logo, the console's or this screen's own Sem item
    // da lista, covers any Fundo (DEZ-114).
    const fundo = state?.screen === "black" ? "nenhum agora: a tela está preta"
        : state?.screen === "logo" ? "nenhum agora: a tela mostra o Logo"
        : own && themeBackgroundArgs(own)
        ? `o do tema ${themeName(own)}`
        : state?.background
            ? "o Fundo no ar (Camadas › Fundo)"
            : "nenhum: a Tela ociosa";
    // The screen's own theme is the whole look: a size it leaves empty is G.
    const size = content && (own || content.style?.font_size)
        ? `${sizeLabel(content.style.font_size)}, do tema${scale !== 100 ? ` · × ${scale}% nesta tela` : ""}`
        : scale !== 100 ? `escala de ${scale}% nesta tela` : "o do tema";
    const empty = { black: "a Tela preta", logo: "o Logo" }[rule?.empty];
    const idle = empty ? `${empty} (Ajustes › Conteúdo)` : live?.defaultBackground
        ? "o papel de parede (Configurações › Culto)"
        : "a Tela ociosa (Temas e fundos)";
    return [
        ["Tema", tema],
        ["Fundo", fundo],
        ["Tamanho do texto", size],
        [empty ? "Sem item da lista" : "Sem nada no ar", onAir ? `${idle} — quando nada ${empty ? "da lista " : ""}estiver no ar` : idle],
        ["Recebe", rule ? ruleSummary(rule) : "Tudo"],
        ["Margens", pref?.margin ? `${pref.margin}% em cada borda, nesta tela` : "nenhuma além das do tema"],
        ["Cantos", cornerOf(pref) ? `arredondados, ${cornerOf(pref)}% da altura, nesta tela` : "retos"],
    ];
}

// The screens that wear a theme as their own (OutputPref.theme_id: Letras,
// Vídeo, Avisos), by name: they follow the theme's row, so saving it changes
// them at once, whatever is on air (DEZ-115).
export const themeScreens = (id, rows) => (id ? (rows || []).filter((r) => PREF_OUTPUTS.includes(r?.screen_path) && ownsTheme(r.screen_path) && normalizePref(r).themeId === id).map((r) => outputLook(r.screen_path, r).name) : []);
const listed = (names) => (names.length > 1 ? `${names.slice(0, -1).join(", ")} e ${names[names.length - 1]}` : names[0]);
export const themeSavedSay = (names) => (names.length
    ? `Tema salvo. ${listed(names)} ${names.length > 1 ? "usam este tema e já mudaram" : "usa este tema e já mudou"}; no resto, o que está no ar não muda.`
    : "Tema salvo. O que já está no ar não muda; o próximo envio sai com ele.");
export const saveThemeTip = (names) => (names.length ? `Ctrl+S · ${listed(names)} ${names.length > 1 ? "usam este tema e mudam" : "usa este tema e muda"} ao salvar` : "Ctrl+S");
