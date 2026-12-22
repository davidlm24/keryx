import { test } from "node:test";
import assert from "node:assert/strict";
import { explainLook, themeScreens, themeSavedSay, saveThemeTip } from "./lookExplain.js";
import { normalizePref, ruleOf } from "../outputPrefs.js";
import { applyOp, emptyState } from "../../../shared/live-state.mjs";

const themes = [
    { id: "t1", name: "Culto de domingo", background: { kind: "color", value: "#112233" } },
    { id: "t2", name: "Palco escuro" },
];
const T0 = 1_000_000;
const song = applyOp(emptyState(T0), "content.show", { kind: "lyrics", title: "Hino", slides: [{ text: "a" }], style: { font_size: "large" } }, T0);
const row = (r) => Object.fromEntries(r);

test("the main projector follows the console: the item's theme, the theme in use named", () => {
    const pref = normalizePref(null);
    const r = row(explainLook({ page: "/Projection", live: song, pref, rule: ruleOf(pref, "/Projection"), themes, themeInUse: "t1" }));
    assert.equal(r.Tema, "o do item no ar (em uso no console: Culto de domingo)");
    assert.equal(r["Tamanho do texto"], "G, do tema");
    assert.equal(r["Sem nada no ar"], "a Tela ociosa (Temas e fundos) — quando nada estiver no ar");
    assert.equal(r.Margens, "nenhuma além das do tema");
});

test("a screen with a theme of its own says so, with its scale and margins", () => {
    const pref = normalizePref({ screen_path: "/LyricProjection", theme_id: "t1", text_scale: 125, margin_pct: 5 });
    const r = row(explainLook({ page: "/LyricProjection", live: song, pref, rule: ruleOf(pref, "/LyricProjection"), themes }));
    assert.equal(r.Tema, "Culto de domingo · o tema desta tela");
    assert.equal(r.Fundo, "o do tema Culto de domingo");
    assert.equal(r["Tamanho do texto"], "G, do tema · × 125% nesta tela", "a theme with no size of its own is the factory G, never the size on air");
    assert.equal(r.Margens, "5% em cada borda, nesta tela");
    assert.equal(r.Cantos, "retos");
    const round = normalizePref({ screen_path: "/LyricProjection", options: { corner_radius: 8 } });
    assert.equal(row(explainLook({ page: "/LyricProjection", live: song, pref: round, rule: ruleOf(round, "/LyricProjection"), themes })).Cantos, "arredondados, 8% da altura, nesta tela");
});

test("with nothing on air: the papel de parede when there is one", () => {
    const wall = { ...emptyState(T0), defaultBackground: { kind: "color", value: "#000000" } };
    const pref = normalizePref(null);
    const r = row(explainLook({ page: "/Projection", live: wall, pref, rule: ruleOf(pref, "/Projection"), themes }));
    assert.equal(r.Tema, "nenhum agora: nada com texto no ar");
    assert.equal(r["Sem nada no ar"], "o papel de parede (Configurações › Culto)");
});

test("a clip alone on the video channel is something on air (DEZ-287)", () => {
    const pref = normalizePref(null);
    const clip = applyOp(emptyState(T0), "video.show", { kind: "youtube", url: "https://youtu.be/abcdefghijk", title: "Pedido" }, T0);
    const r = row(explainLook({ page: "/Projection", live: clip, pref, rule: ruleOf(pref, "/Projection"), themes }));
    assert.match(r["Sem nada no ar"], /quando nada estiver no ar$/);
});

test("Sem item da lista › Tela preta or Logo: that is what the screen shows, not the papel de parede (DEZ-114)", () => {
    const wall = { ...emptyState(T0), defaultBackground: { kind: "color", value: "#000000" }, background: { kind: "color", value: "#000000" } };
    const at = (empty, live) => {
        const pref = normalizePref({ screen_path: "/LyricProjection", content_rule: { kinds: ["lyrics"], top: { alert: true, logo: true }, empty } });
        return row(explainLook({ page: "/LyricProjection", live, pref, rule: ruleOf(pref, "/LyricProjection"), themes }));
    };
    const black = at("black", wall);
    assert.equal(black["Sem item da lista"], "a Tela preta (Ajustes › Conteúdo)");
    assert.equal(black["Sem nada no ar"], undefined);
    assert.equal(black.Fundo, "nenhum agora: a tela está preta");
    const logo = at("logo", wall);
    assert.equal(logo["Sem item da lista"], "o Logo (Ajustes › Conteúdo)");
    assert.equal(logo.Fundo, "nenhum agora: a tela mostra o Logo");
    const singing = at("black", { ...song, background: wall.background });
    assert.equal(singing["Sem item da lista"], "a Tela preta (Ajustes › Conteúdo) — quando nada da lista estiver no ar");
    assert.equal(singing.Fundo, "o Fundo no ar (Camadas › Fundo)");
    assert.equal(at("wall", wall)["Sem nada no ar"], "o papel de parede (Configurações › Culto)");
});

test("saving a theme names the screens that wear it as their own: they change at once (DEZ-115)", () => {
    const rows = [
        { screen_path: "/LyricProjection", theme_id: "t1" },
        { screen_path: "/VideoProjection", theme_id: "t1", name: "TV do hall" },
        { screen_path: "/CommunicationProjection", theme_id: "t2" },
        { screen_path: "/Projection", theme_id: "t1" },
        { screen_path: "/StageView", theme_id: "t1" },
        { screen_path: "/StreamView", theme_id: "t1" },
    ];
    assert.deepEqual(themeScreens("t1", rows), ["Letras", "TV do hall"], "never the main Projeção, the Palco or the Transmissão");
    assert.deepEqual(themeScreens(null, rows), []);
    assert.equal(themeSavedSay([]), "Tema salvo. O que já está no ar não muda; o próximo envio sai com ele.");
    assert.equal(themeSavedSay(["Letras"]), "Tema salvo. Letras usa este tema e já mudou; no resto, o que está no ar não muda.");
    assert.equal(themeSavedSay(["Letras", "TV do hall"]), "Tema salvo. Letras e TV do hall usam este tema e já mudaram; no resto, o que está no ar não muda.");
    assert.equal(saveThemeTip([]), "Ctrl+S");
    assert.equal(saveThemeTip(["Letras", "Vídeo", "Avisos"]), "Ctrl+S · Letras, Vídeo e Avisos usam este tema e mudam ao salvar");
});
