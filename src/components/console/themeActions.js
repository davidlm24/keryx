import { keryx } from "@/api/keryxClient";
import { themeStyle, themeBackgroundArgs, themeName, themeForKind, themeCopy, themeAirOps, themeTakesBack, themeUndoOps } from "@/lib/console/themes";
import { getPrefs, updateUser } from "@/hooks/useUser";

// What clicking a theme does, shared by Camadas › Temas (ThemeStrip)
// and Camadas' Restaurar. No rendering here.

// A theme as a stage for the Prévia: example text in its look over its
// background (stage.theme: sending it applies the theme, useConsole.send).
const SAMPLE_TEXT = [{ text: "Grande é o Senhor\ne mui digno de louvor" }];
export const themeSampleStage = (theme) => ({
    kind: "text", id: `theme:${theme.id}`, title: themeName(theme, "") ? `Tema · ${themeName(theme)}` : "Tema", meta: "Exemplo do tema", slides: SAMPLE_TEXT, index: 0, theme,
    op: "content.show", args: { kind: "text", title: themeName(theme, ""), slides: SAMPLE_TEXT, style: themeStyle(theme), ...(themeBackgroundArgs(theme) ? { fundo: themeBackgroundArgs(theme) } : {}) },
});

// What is on air now, not when the caller was drawn: the library stays open
// while the phone or the Autoplay sends (DEZ-405).
const airNow = (c) => keryx.live.current() || c.cur;

// A click on a theme: with text on air, it dresses it at once
// (applyThemeOnAir); with nothing on air, an example goes to the Prévia so
// the look can be seen before it is used (owner's request 2026-10-13);
// Enviar ao ar then applies it. -> with text on air, its Desfazer (UX-009):
// the look, the Fundo and the theme in use of before, given the console as it
// is by then; null otherwise (locked or held too: refused, liveOps says why).
export function pickTheme(c, theme) {
    if (!theme) return null;
    const before = airNow(c);
    if (!before?.content) { c.setThemeId(theme.id); c.setPrev(themeSampleStage(theme)); return null; }
    const was = c.themeId;
    const applied = applyThemeOnAir(c, theme);
    if (!themeTakesBack(before, c.held)) return null;
    return async (now) => {
        const after = await applied;
        if (now.themeId === theme.id) now.setThemeId(was);
        const ops = themeUndoOps(before, after, airNow(now));
        if (ops.length) await now.liveOps(ops).catch(() => { /* liveOps said why */ });
    };
}

// A theme on what is on air, at once (Camadas' Restaurar, the menu's
// Aplicar no ar): its text look on the text on air (the item's title choice
// kept), its background on the Fundo — unless Camadas' padlock holds the
// Fundo. With nothing on air the theme still sets the Fundo, as in Holyrics.
// inUse: false for the Tema da Bíblia (its bar under the No ar screen),
// which dresses the passage on air but is not the songs' theme in use.
// Resolves to the state it left, null when nothing changed.
export async function applyThemeOnAir(c, theme, { inUse = true } = {}) {
    if (!theme) return null;
    if (inUse) c.setThemeId(theme.id);
    try {
        const ops = themeAirOps(airNow(c), theme);
        // One change: the words and what is under them (shared/live-batch.mjs).
        return ops.length ? await c.liveOps(ops) : null;
    } catch { return null; /* liveOps said why (the screens locked, say) */ }
}

// Tema da Bíblia… (the Bíblia's line over No ar, and Música › Bíblia in the
// menu bar): the Bíblia's own theme (User.bible_theme_id), chosen in the
// background library in theme mode; "O mesmo das músicas" is the theme in
// use (c.themeId), as stamp() sends it. The passage on air takes it at once
// (its look and its Fundo, padlock respected), never as the songs' theme in
// use. `getC` returns the console as it is after the picker closes;
// `touchAir` may refuse and say why (by default: only a passage on air,
// screens unlocked).
export async function chooseBibleTheme({ getC, pick, themes, touchAir = () => bibleAirOpen(getC()) }) {
    const prefs = getPrefs();
    const current = themeForKind(themes, "bible", prefs.bible_theme_id, getC().themeId);
    const r = await pick({ accept: "theme", value: prefs.bible_theme_id || current?.id || null, title: "Tema da Bíblia", allowNone: true, noneLabel: "O mesmo das músicas", useLabel: "Usar na Bíblia" });
    const id = r?.theme ? r.theme.id : r?.none ? "" : null;
    if (id === null) return;
    const c = getC();
    updateUser({ bible_theme_id: id }).then(() => c.say(id ? `Bíblia: tema ${themeName(r.theme)}.` : "Bíblia: o mesmo tema das músicas.")).catch(() => c.say("Não foi possível salvar o tema da Bíblia."));
    const theme = r?.theme || themeForKind(themes, "bible", "", c.themeId);
    if (theme && touchAir()) applyThemeOnAir(c, theme, { inUse: false });
}

function bibleAirOpen(c) {
    if (c.cur?.content?.kind !== "bible") return false;
    if (c.locked) { c.say("Telas travadas · a passagem no ar muda quando for enviada de novo."); return false; }
    return true;
}

// The song a theme can be saved for: the one on air, else the one in the
// Prévia; null when neither is a song.
export function songInHand(c, songs) {
    const id = c.cur?.content?.ref?.songId || c.prev?.args?.ref?.songId || null;
    return id ? (songs || []).find((s) => s.id === id) || null : null;
}

// Duplicar (owner 2026-11-17): the copy is saved at once (themeCopy); the
// toast's Editar opens it in the Editor de temas when the host gives `edit`.
export async function duplicateTheme(c, theme, edit = null) {
    try {
        const row = await keryx.entities.ProjectionTheme.create(themeCopy(theme));
        c.say(`Cópia de ${themeName(theme)} criada.`, row?.id && edit ? { label: "Editar", run: () => edit(row.id) } : null);
        return row;
    } catch (err) {
        c.say(err?.message || "Não foi possível duplicar o tema.");
        return null;
    }
}
