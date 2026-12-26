import test from "node:test";
import assert from "node:assert/strict";
import { normalizeGenerator } from "../../../shared/generators.mjs";
import { applyOp, emptyState, layerHidden } from "../../../shared/live-state.mjs";
import { EXTRA_KEYS, consoleThemes, themeSlots, themeInUseSeed, themeName, themeCopy, themeStyle, sameLook, themeBackgroundArgs, themeForKind, defaultTheme, isDefaultTheme, defaultChanges, isFactoryLook, followsTheme, withThemeDefaults, themeOver, themeOnAir, themeAirOps, themeTakesBack, themeUndoOps, themeFromAir, themeHasBackground, newThemeBackground, THEME_FONTS, FAMILY_SET } from "./themes.js";
import { songContent, passageContent } from "./content.js";
import { sizeCqw } from "../textSize.js";

test("themeStyle: classics defaulted, extras empty unless saved", () => {
    const t = { font_family: "serif", text_box: "band", transition: "slide", transition_ms: 300 };
    const s = themeStyle(t);
    assert.equal(s.font_family, "serif");
    assert.equal(s.font_size, "large");
    assert.equal(s.text_box, "band");
    assert.equal(s.transition, "slide");
    assert.equal(s.transition_ms, 300);
    assert.equal(s.text_nudge, "", "an absent extra clears the operator's value");
    assert.ok(sameLook(s, t));
    assert.ok(!sameLook({ ...s, font_family: "mono" }, t));
    assert.ok(sameLook({ ...s, text_color: "" }, t), "a classic falls back, not compares empty");
});

test("a free size (Rodada HF2): \"4.8\" is the factory large, and a theme's look compares by number", () => {
    assert.ok(isFactoryLook({ font_size: "4.8" }), "the number of large is still the factory look");
    assert.ok(followsTheme({ font_size: "4.8" }));
    assert.ok(!isFactoryLook({ font_size: "5" }));
    const t = { font_size: "4.8", font_weight: "bold", letter_spacing: 0.05, text_outline_px: 3, text_outline_color: "#112233" };
    const s = themeStyle(t);
    assert.ok(sameLook({ ...s, font_size: "large" }, t), "large and 4.8 draw the same");
    assert.ok(!sameLook({ ...s, font_size: "5.2" }, t));
    assert.ok(!sameLook({ ...s, font_weight: "" }, t), "the typography is part of the look");
    // The typography rides as extras: it fills what an item leaves empty.
    const out = withThemeDefaults("content.show", { title: "X", slides: [], style: {}, inherit: { look: true } }, { id: "t", ...t, font_style: "italic", line_height: 1.5 });
    assert.equal(out.style.font_size, "4.8");
    assert.equal(out.style.font_weight, "bold");
    assert.equal(out.style.font_style, "italic");
    assert.equal(out.style.line_height, 1.5);
    assert.equal(out.style.letter_spacing, 0.05);
    assert.equal(out.style.text_outline_px, 3);
    assert.equal(out.style.text_outline_color, "#112233");
    assert.equal(out.style.note, undefined, "the theme's comment never goes on air");
});

test("background args and the default theme", () => {
    assert.equal(themeBackgroundArgs({ name: "X" }), null);
    assert.deepEqual(themeBackgroundArgs({ name: "X", background_image: "u.png", background_dim: 0.3, background_fit: "" }),
        { kind: "image", value: "u.png", title: "X", dim: 0.3 });
    assert.deepEqual(themeBackgroundArgs({ name: "X", background_image: "u.png", background_blur: 4 }), { kind: "image", value: "u.png", title: "X", blur: 4 });
    // The new field wins over the old ones, any kind.
    assert.deepEqual(themeBackgroundArgs({ name: "V", background: { kind: "video", value: "keryx-media://v.mp4", dim: 0.2 }, background_image: "u.png" }), { kind: "video", value: "keryx-media://v.mp4", dim: 0.2, title: "V" });
    const themes = [{ id: "a" }, { id: "b", is_default: true }];
    assert.equal(defaultTheme(themes).id, "b");
    assert.equal(defaultTheme([{ id: "a" }]), null, "no theme marked: none (never the first by surprise)");
    assert.equal(defaultTheme([{ id: "x", is_default: true, updated_date: "2026-10-01" }, { id: "y", is_default: true, updated_date: "2026-10-09" }]).id, "y", "two marked: the newest");
    assert.ok(isDefaultTheme(themes, themes[1]) && !isDefaultTheme(themes, themes[0]));
    assert.equal(defaultTheme([]), null);
    assert.equal(THEME_FONTS.length, 8, "every shipped family is offered");
    assert.ok(FAMILY_SET.has("cursive") && FAMILY_SET.has("times"), "the old false 'não instalada' families included");
});

test("default theme: one transaction makes one theme the only default", () => {
    const themes = [{ id: "a", is_default: true }, { id: "b" }, { id: "c" }];
    assert.deepEqual(defaultChanges(themes, "b"), [{ id: "a", is_default: false }, { id: "b", is_default: true }]);
    assert.deepEqual(defaultChanges(themes, "a"), [], "already so: nothing to write");
    assert.deepEqual(defaultChanges(themes, null), [{ id: "a", is_default: false }], "none: the factory look");
});

test("default theme: who follows it", () => {
    assert.ok(isFactoryLook({}));
    assert.ok(isFactoryLook({ font_size: "large", font_family: "sans", text_effect: "shadow", text_color: "#ffffff" }));
    assert.ok(!isFactoryLook({ font_family: "serif" }));
    assert.ok(followsTheme({ font_family: "serif", style_mode: "theme" }), "asked to follow");
    assert.ok(!followsTheme({ style_mode: "own" }), "asked not to");
    assert.ok(followsTheme({}), "untouched song");
    assert.ok(!followsTheme({ text_color: "#ffcc00" }), "a song with its own look keeps it");
});

test("default theme: filled in at send time, only where the item asks", () => {
    const theme = { id: "t", font_family: "serif", font_size: "xlarge", text_box: "band", transition: "slide", transition_ms: 300, background_image: "bg.jpg", background_dim: 0.3 };
    const args = { title: "X", slides: [], style: { font_family: "sans", font_size: "large", text_effect: "shadow", text_color: "#ffffff" }, inherit: { look: true, background: true } };
    const out = withThemeDefaults("content.show", args, theme);
    assert.equal(out.inherit, undefined, "inherit never reaches the live state");
    assert.equal(out.style.font_family, "serif");
    assert.equal(out.style.font_size, "xlarge");
    assert.equal(out.style.text_box, "band");
    assert.equal(out.style.transition, "slide");
    // The theme's background goes to the Fundo layer when sent (args.fundo),
    // not inside the content: it stays after Esc.
    assert.equal(out.style.background_image, undefined);
    assert.deepEqual(out.fundo, { kind: "image", value: "bg.jpg", dim: 0.3, title: "Tema" });
    // An own look keeps itself; the theme's transition still fills the gap.
    const own = withThemeDefaults("content.show", { ...args, style: { font_family: "mono" }, inherit: { look: false, background: false } }, theme);
    assert.equal(own.style.font_family, "mono");
    assert.equal(own.style.transition, "slide");
    assert.equal(own.style.background_image, undefined);
    assert.equal(own.fundo, undefined, "an item with its own background keeps it");
    // A generated background in the theme comes too (it used to be lost).
    const gen = withThemeDefaults("content.show", args, { name: "Céu", background_generator: { id: "mist" } });
    assert.equal(gen.fundo.kind, "generator");
    assert.equal(gen.fundo.gen.id, "mist");
    // No default theme: just the item, without inherit.
    assert.deepEqual(withThemeDefaults("content.show", args, null), { title: "X", slides: [], style: args.style });
    // Other ops and items without inherit pass untouched.
    assert.equal(withThemeDefaults("content.update", args, theme), args);
    const plain = { style: {} };
    assert.equal(withThemeDefaults("content.show", plain, theme), plain);
});

// Rodada B 2026-10-14 ("Papel de parede × Tema", Aparência dissolved): the
// item's title over the slide is the theme's choice, stamped as style.title
// at send; Camadas' per-item choice (content.update) wins after the send.
test("the theme's item title is stamped at send; an old theme stamps nothing", () => {
    const args = { title: "X", slides: [], style: { font_family: "sans", font_size: "large", text_effect: "shadow", text_color: "#ffffff" }, inherit: { look: true, background: false } };
    assert.equal(withThemeDefaults("content.show", args, { id: "t", show_item_title: false }).style.title, "hide");
    assert.equal(withThemeDefaults("content.show", args, { id: "t", show_item_title: true }).style.title, "show");
    // A theme without the field (a backup from an older KERYX): nothing is
    // stamped and the renderer falls back to the legacy church pref.
    assert.equal(withThemeDefaults("content.show", args, { id: "t" }).style.title, undefined);
    // The title is no part of the text look: an item with its own look still
    // follows the theme's title…
    const own = withThemeDefaults("content.show", { ...args, style: { font_family: "mono" }, inherit: { look: false, background: false } }, { id: "t", show_item_title: false });
    assert.equal(own.style.title, "hide");
    // …but a style.title already set (a song's own theme, songTheme.js) wins.
    const set = withThemeDefaults("content.show", { ...args, style: { ...args.style, title: "show" } }, { id: "t", show_item_title: false });
    assert.equal(set.style.title, "show");
});

test("text placement rides as extras: the theme fills, the item wins", () => {
    const theme = { id: "t", text_align: "left", text_position: "bottom", text_max_width: 60 };
    assert.equal(themeStyle(theme).text_align, "left");
    assert.equal(themeStyle(theme).text_position, "bottom");
    assert.equal(themeStyle({}).text_align, "", "an unmoved theme writes nothing");
    const args = { style: { font_family: "sans", font_size: "large", text_effect: "shadow", text_color: "#ffffff" }, inherit: { look: true, background: false } };
    // The item left the placement empty: the theme's lands.
    const out = withThemeDefaults("content.show", args, theme);
    assert.equal(out.style.text_align, "left");
    assert.equal(out.style.text_position, "bottom");
    assert.equal(out.style.text_max_width, 60);
    // The item placed its text (Camadas, a song's own look): it survives.
    const own = withThemeDefaults("content.show", { ...args, style: { ...args.style, text_align: "right", text_position: "top" } }, theme);
    assert.equal(own.style.text_align, "right");
    assert.equal(own.style.text_position, "top");
    // sameLook sees a moved box as a change.
    assert.ok(sameLook({ ...themeStyle(theme) }, theme));
    assert.ok(!sameLook({ ...themeStyle(theme), text_position: "top" }, theme));
});

test("a theme with a generated background sets the Fundo as a generator", () => {
    const gen = { id: "mist", speed: 0.3, colors: ["#000000", "#ffffff"] };
    assert.deepEqual(themeBackgroundArgs({ name: "Céu", background_generator: gen, background_dim: 0.2 }), { kind: "generator", value: "mist", gen: normalizeGenerator(gen), title: "Céu", dim: 0.2 });
    assert.deepEqual(themeBackgroundArgs({ name: "Céu", background_generator: gen, background_image: "u.png" }).kind, "image", "a picture wins");
    assert.equal(themeBackgroundArgs({ name: "X", background_generator: {} }), null);
});

test("the Bíblia has its own theme; songs keep the default one", () => {
    const themes = [{ id: "letras", is_default: true }, { id: "biblia" }];
    assert.equal(themeForKind(themes, "lyrics", "biblia").id, "letras", "songs: the default theme");
    assert.equal(themeForKind(themes, "bible", "biblia").id, "biblia");
    assert.equal(themeForKind(themes, "bible", "").id, "letras", "none chosen: the same as the songs");
    assert.equal(themeForKind(themes, "bible", "none"), null, "the factory look");
    assert.equal(themeForKind(themes, "bible", "apagado").id, "letras", "a deleted theme falls back");
    assert.equal(themeForKind([], "bible", "biblia"), null);
});

test("a default theme per kind: Música, Bíblia, Texto, Timer", () => {
    const themes = [{ id: "musica", is_default: true }, { id: "biblia" }, { id: "texto" }, { id: "timer", font_family: "mono", text_color: "#ffcc00", background: { kind: "color", value: "#101820" } }];
    const ids = { bible: "biblia", text: "texto", tool: "timer" };
    assert.equal(themeForKind(themes, "lyrics", ids).id, "musica");
    assert.equal(themeForKind(themes, "bible", ids).id, "biblia");
    assert.equal(themeForKind(themes, "text", ids).id, "texto");
    assert.equal(themeForKind(themes, "tool", ids).id, "timer");
    assert.equal(themeForKind(themes, "text", {}).id, "musica", "unset: the same as Música");
    assert.equal(themeForKind(themes, "tool", { tool: "none" }), null, "the factory look");
    assert.equal(themeForKind(themes, "bible", "biblia").id, "biblia", "the Bíblia's id alone still works");
    // A timer with no look of its own takes the theme's font, colour and background.
    const tool = withThemeDefaults("tool.show", { mode: "timer", durationMs: 60000 }, themes[3]);
    assert.deepEqual(tool.style, { font_family: "mono", text_color: "#ffcc00" });
    assert.equal(tool.fundo.value, "#101820");
    const own = { mode: "clock", style: { text_color: "#ffffff" } };
    assert.equal(withThemeDefaults("tool.show", own, themes[3]), own, "its own look stays");
});

test("Camadas › Temas presets: pinned themes, else default + recent", () => {
    const t = (id, extra = {}) => ({ id, name: id, ...extra });
    const many = [t("a"), t("b", { is_default: true }), t("c", { pinned: true }), t("d", { pinned: true }), t("e", { updated_date: "2026-10-12" }), t("f", { updated_date: "2026-10-13" })];
    assert.deepEqual(consoleThemes(many).map((x) => x.id), ["c", "d"], "pinned only, in list order");
    const none = many.map(({ pinned: _p, ...x }) => x);
    assert.deepEqual(consoleThemes(none).map((x) => x.id), ["b", "f", "e", "a", "c", "d"], "default first, then the most recent");
    assert.deepEqual(consoleThemes(none, 2).map((x) => x.id), ["b", "f"], "capped at max");
    assert.deepEqual(consoleThemes([]), []);
    assert.equal(consoleThemes(Array.from({ length: 12 }, (_, i) => t("t" + i))).length, 9, "the panel's 9 slots");
});

test("the theme in use is Música's theme; Bíblia, Texto and Timer follow it unless the church chose theirs", () => {
    const themes = [{ id: "padrao", is_default: true }, { id: "vinho" }, { id: "biblia" }];
    assert.equal(themeForKind(themes, "lyrics", {}, "vinho").id, "vinho", "it wins over the default");
    assert.equal(themeForKind(themes, "lyrics", {}, null).id, "padrao", "none in use: the default");
    assert.equal(themeForKind(themes, "lyrics", {}, "apagado").id, "padrao", "a deleted one is passed over");
    for (const kind of ["bible", "text", "tool"]) {
        assert.equal(themeForKind(themes, kind, {}, "vinho").id, "vinho", `${kind}: the clicked theme`);
        assert.equal(themeForKind(themes, kind, { [kind]: "apagado" }, "vinho").id, "vinho", `${kind}: a deleted one falls back to Música's`);
        assert.equal(themeForKind(themes, kind, { [kind]: "none" }, "vinho"), null, `${kind}: the factory look stays`);
    }
    assert.equal(themeForKind(themes, "bible", { bible: "biblia" }, "vinho").id, "biblia", "the church's Bíblia theme stays");
    assert.equal(themeForKind(themes, "bible", {}, null).id, "padrao", "nothing chosen: the default");
});

test("the theme in use: a culto with a theme of its own replaces it; one with none leaves it (review 2026-10-14)", () => {
    assert.equal(themeInUseSeed("vinho"), "vinho");
    assert.equal(themeInUseSeed(""), undefined, "a culto without a theme: the clicked one stays");
    assert.equal(themeInUseSeed(null), undefined);
    assert.equal(themeInUseSeed(), undefined);
});

test("the theme in use: when KERYX opens, the last click wins over the culto's theme", () => {
    assert.equal(themeInUseSeed("vinho", { reopening: true, inUse: "azul" }), undefined, "the theme clicked before closing stays");
    assert.equal(themeInUseSeed("vinho", { reopening: true, inUse: null }), "vinho", "nothing clicked yet on this computer: the culto's");
    assert.equal(themeInUseSeed("vinho", { reopening: false, inUse: "azul" }), "vinho", "a culto chosen afterwards (or its theme changed): the culto's");
    assert.equal(themeInUseSeed("", { reopening: true, inUse: null }), undefined);
});

test("an unnamed theme has no name (no date made up)", () => {
    assert.equal(themeName({ name: "Vinho" }), "Vinho");
    assert.equal(themeName({ name: "  " }), "Tema sem nome");
    assert.equal(themeName({ name: "" }, ""), "", "a caption passes \"\": no caption");
    assert.equal(themeName(null), "Tema sem nome");
});

// The bug of the review 2026-10-14: with a theme in use, a song went out
// over the Fundo do culto. The whole send chain: content.js builds the
// item, the stamp fills the theme in use (themeForKind + withThemeDefaults),
// fundoOps puts its background on the Fundo before the text, and Esc gives
// the Fundo do culto back.
test("the theme in use puts its background on the Fundo with the content; Esc gives the Fundo do culto back", async () => {
    const { songContent, passageContent } = await import("./content.js");
    const { fundoOps, applyWithFundo } = await import("./backgroundSpec.js");
    const { emptyState, applyOp } = await import("../../../shared/live-state.mjs");
    const vinho = { id: "vinho", name: "Vinho", font_family: "serif", background: { kind: "color", value: "#aa2222" } };
    const themes = [{ id: "padrao", is_default: true, name: "Padrão" }, vinho];
    const stamp = (op, args) => withThemeDefaults(op, args, themeForKind(themes, args.kind, {}, "vinho"));
    const culto = { kind: "color", value: "#224466", title: "Fundo do culto" };
    let live = applyOp(applyOp(emptyState(0), "background.default", { background: culto }, 0), "background.set", culto, 0);

    const song = { id: "s", title: "Graça", lyrics: "Linha um\nLinha dois" };
    const own = { ...song, id: "o", style_mode: "own", font_family: "mono" };
    const passage = { reference: "Jo 3:16", text: "Porque Deus amou o mundo" };
    const text = { kind: "text", title: "Oração", slides: [{ text: "Oremos" }], inherit: { look: true, background: true } };
    for (const [what, args] of [["a song", { ...songContent(song, {}, themes), kind: "lyrics" }], ["a song with its own look", { ...songContent(own, {}, themes), kind: "lyrics" }], ["a passage", { ...passageContent(passage), kind: "bible" }], ["a text", text]]) {
        const ops = fundoOps("content.show", stamp("content.show", args), live);
        assert.deepEqual(ops.map(([o]) => o), ["background.set", "content.show"], `${what}: the Fundo first`);
        assert.equal(ops[0][1].value, "#aa2222", `${what}: the theme's background`);
        const on = applyWithFundo(live, "content.show", stamp("content.show", args), 1);
        assert.equal(on.background.value, "#aa2222", `${what}: on the screen`);
        assert.equal(applyOp(on, "clear", {}, 2).background.value, "#224466", `${what}: Esc, the Fundo do culto`);
    }

    // A song's own background is not read any more (owner 2026-11-09): the theme's goes.
    const pic = { ...song, background: { kind: "image", value: "keryx-media://mar.webp" } };
    const ops = fundoOps("content.show", stamp("content.show", { ...songContent(pic, {}, themes), kind: "lyrics" }), live);
    assert.equal(ops[0][1].value, "#aa2222");

    // The Fundo's padlock holds it.
    live = applyOp(live, "layers.lock", { layer: "background", locked: true }, 3);
    assert.deepEqual(fundoOps("content.show", stamp("content.show", { ...songContent(song, {}, themes), kind: "lyrics" }), live).map(([o]) => o), ["content.show"]);
});

test("a theme is saved with a background (owner 2026-10-14)", () => {
    assert.equal(themeHasBackground({ name: "Sem" }), false);
    assert.equal(themeHasBackground(null), false);
    assert.equal(themeHasBackground({ background: { kind: "color", value: "#000000" } }), true, "a colour from the library counts");
    assert.equal(themeHasBackground({ background: { kind: "color", value: "preto" } }), false, "not a background");
    assert.equal(themeHasBackground({ background_image: "u.png" }), true, "the old picture field");
    assert.equal(themeHasBackground({ background_generator: { id: "aurora" } }), true, "the old generated field");
    // Salvar como novo: the Fundo on air, else the theme in use's, else ask.
    const onAir = { kind: "image", value: "keryx-media://a.jpg", title: "Fundo do culto", dim: 0.3 };
    const inUse = { name: "Domingo", background: { kind: "video", value: "keryx-media://v.mp4" } };
    assert.deepEqual(newThemeBackground(onAir, inUse), { kind: "image", value: "keryx-media://a.jpg", dim: 0.3 }, "the Fundo on air goes with it, its title left behind");
    assert.deepEqual(newThemeBackground(null, inUse), { kind: "video", value: "keryx-media://v.mp4" });
    assert.equal(newThemeBackground(null, { name: "Antigo" }), null, "nothing at hand: ask the library");
    assert.equal(newThemeBackground(null, null), null);
});

test("a theme's comment: trimmed, at most 500 characters, empty when absent", async () => {
    const { themeNote } = await import("./themes.js");
    assert.equal(themeNote({ note: "  Para o culto jovem  " }), "Para o culto jovem");
    assert.equal(themeNote({}), "");
    assert.equal(themeNote({ note: 3 }), "");
    assert.equal(themeNote({ note: "x".repeat(600) }).length, 500);
});

test("the Editor de temas' group summaries are one pt-BR line each", async () => {
    const m = await import("./themes.js");
    assert.equal(m.boxSummary({ text_box: "band", text_box_opacity: 0.55 }), "Faixa · 55 %");
    assert.equal(m.boxSummary({}), "Sem caixa");
    assert.equal(m.placeSummary({}), "Meio · 100 %");
    assert.equal(m.placeSummary({ text_align: "left", text_justify: "justify" }), "Meio · 100 %");
    assert.equal(m.placeSummary({ text_align: "left", text_position: "bottom", text_max_width: 80 }), "Baixo · 80 %");
    assert.equal(m.placeSummary({ text_margin: 12 }), "Meio · 100 % · margem 12 %", "the theme's Margem (M = A)");
    assert.equal(m.placeSummary({ text_margin: 8 }), "Meio · 100 %", "the factory 8 says nothing");
    assert.equal(m.placeSummary({ overflow: "split" }), "Meio · 100 % · divide", "Quando não cabe › Dividir");
    assert.equal(m.placeSummary({ text_box: "band", text_max_width: 60 }), "Meio · 100 %");
    assert.equal(m.fundoSummary({}), "Falta escolher");
    // 0 % is a choice, not "nothing chosen" (DEZ-117).
    assert.equal(m.boxSummary({ text_box: "block", text_box_opacity: 0 }), "Bloco · 0 %");
    assert.equal(m.boxSummary({ text_box: "band", text_box_opacity: "" }), "Faixa · 55 %");
    assert.deepEqual([0, "", null, undefined, "0.3"].map((v) => m.boxOpacity({ text_box_opacity: v })), [0, 0.55, 0.55, 0.55, 0.3]);
    assert.equal(m.transitionSummary({}), "Padrão · Esmaecer 400 ms");
    assert.equal(m.transitionSummary({ transition: "slide", transition_ms: 500 }), "Deslizar · 500 ms");
    assert.equal(m.transitionSummary({ transition: "cut" }), "Corte");
});

test("Ver de novo: a song's words leave first, unless the theme cuts or this computer asks for less motion", async () => {
    const m = await import("./themes.js");
    assert.equal(m.demoExitMs({ transition: "focus", transition_ms: 900 }, "lyrics", false), 1050);
    assert.equal(m.demoExitMs({ transition: "focus", transition_ms: 120 }, "lyrics", false), 450, "past the 300 ms of a rapid change");
    assert.equal(m.demoExitMs({}, "lyrics", false), 550, "Padrão is Esmaecer");
    assert.equal(m.demoExitMs({ transition: "cut" }, "lyrics", false), 0);
    assert.equal(m.demoExitMs({ transition: "focus" }, "lyrics", true), 0, "an empty screen for a second, with nothing leaving");
    assert.equal(m.demoExitMs({ transition: "focus" }, "bible", false), 0);
});

test("the text bar's keys (Rodada P, P8-1) are part of the look and fill like the other extras", () => {
    const t = { id: "t", text_decoration: "underline", text_justify: "justify", text_case: "capitalize" };
    const s = themeStyle(t);
    assert.ok(sameLook(s, t));
    assert.ok(!sameLook({ ...s, text_decoration: "" }, t), "underline is part of the look");
    assert.ok(!sameLook({ ...s, text_justify: "" }, t), "justify is part of the look");
    assert.ok(!sameLook({ ...s, text_case: "upper" }, t));
    const out = withThemeDefaults("content.show", { style: {}, inherit: { look: true } }, t);
    assert.equal(out.style.text_decoration, "underline");
    assert.equal(out.style.text_justify, "justify");
    assert.equal(out.style.text_case, "capitalize");
    assert.equal(withThemeDefaults("content.show", { style: { text_case: "upper" }, inherit: { look: true } }, t).style.text_case, "upper", "the item's own wins");
    assert.ok(isFactoryLook({ text_decoration: "underline" }), "a song or passage row has no such keys: the factory check reads the classics");
});

// Duplicar (owner 2026-11-17): the same look and background in a new row.
test("themeCopy: a new row, the same look, never the padrão", () => {
    const t = { id: "t1", created_date: "x", updated_date: "y", created_by: "z", name: "Culto da noite", is_default: true, pinned: true, font_size: "5.2", text_color: "#ffcc00", background: { kind: "color", value: "#000000" }, note: "domingo" };
    const copy = themeCopy(t);
    assert.equal(copy.id, undefined);
    assert.equal(copy.created_date, undefined);
    assert.equal(copy.updated_date, undefined);
    assert.equal(copy.created_by, undefined);
    assert.equal(copy.name, "Culto da noite (cópia)");
    assert.equal(copy.is_default, false);
    assert.equal(copy.pinned, true);
    assert.deepEqual([copy.font_size, copy.text_color, copy.note], ["5.2", "#ffcc00", "domingo"]);
    assert.deepEqual(copy.background, t.background);
    // An unnamed theme stays unnamed; one not pinned is not pinned.
    const plain = themeCopy({ id: "t2", name: "  " });
    assert.equal(plain.name, "");
    assert.equal(plain.pinned, false);
});

test("themeSlots: the themes the Temas panel shows and one empty slot, until the nine are taken (F1 = A)", () => {
    const t = (id, extra) => ({ id, name: id, ...extra });
    // No theme yet: only the slot that makes one.
    assert.deepEqual(themeSlots([]), [null]);
    // One theme: the theme and one "+", never the eight dashed slots of before.
    assert.deepEqual(themeSlots([t("a", { is_default: true })]).map((x) => x && x.id), ["a", null]);
    // Eight pinned: the eight and the "+"; nine: the nine, no room for it.
    const pinned = (n) => Array.from({ length: n }, (_, i) => t(`p${i}`, { pinned: true }));
    assert.equal(themeSlots(pinned(8)).length, 9);
    assert.equal(themeSlots(pinned(8))[8], null);
    assert.deepEqual(themeSlots(pinned(9)).map((x) => x.id), pinned(9).map((x) => x.id));
    assert.equal(themeSlots(pinned(12)).length, 9);
    // The same themes consoleThemes picks, in its order.
    assert.deepEqual(themeSlots(pinned(3)).slice(0, 3), consoleThemes(pinned(3)));
});

test("a theme from a newer KERYX dresses a song whatever its new values are (DEZ-267)", () => {
    for (const key of EXTRA_KEYS) {
        const theme = { id: "t", font_size: "large", text_color: "#ffeecc", [key]: "novidade" };
        const { fundo, ...args } = withThemeDefaults("content.show", { title: "X", slides: [{ text: "a" }], style: {}, inherit: { look: true, extras: true } }, theme);
        assert.equal(fundo, undefined);
        const { style } = applyOp(emptyState(1), "content.show", args, 1).content;
        assert.equal(style.text_color, "#ffeecc", key);
    }
});

// An item sent as useStamp sends it, on air.
const sent = (args, themes, ids = {}, inUse = null, live = emptyState(1)) => {
    const { fundo, ...content } = withThemeDefaults("content.show", args, themeForKind(themes, args.kind, ids, inUse));
    return applyOp(fundo ? applyOp(live, "background.set", fundo, 1) : live, "content.show", content, 1);
};
const after = (live, ops) => ops.reduce((s, [op, args]) => applyOp(s, op, args, 2), live);
const NAVY = { id: "navy", font_family: "serif", font_size: "large", background: { kind: "color", value: "#001122" } };
const BIG = { id: "big", font_family: "mono", font_size: "5.8", text_box: "band", background: { kind: "color", value: "#330000" } };

test("a theme put on the air keeps the song's own size step, and the stepped song is not 'different' (DEZ-109)", () => {
    for (const [font_size, step] of [["small", -2], ["", 0], ["xxlarge", 2]]) {
        const song = { kind: "lyrics", ...songContent({ id: "s", title: "Santo", lyrics: "Santo", font_size }) };
        const live = sent(song, [NAVY, BIG], {}, "navy");
        const on = live.content;
        assert.ok(sameLook(on.style, themeOver(NAVY, on)), `step ${step}: as its theme leaves it`);
        const now = after(live, themeAirOps(live, BIG)).content;
        const again = sent(song, [NAVY, BIG], {}, "big").content;
        assert.equal(now.style.font_size, again.style.font_size, `step ${step}: the size the song goes out with over the new theme`);
        assert.ok(sameLook(now.style, themeOver(BIG, now)));
        // Salvar como novo: the theme gets the size before the step, or the song would take it twice.
        assert.equal(sizeCqw(themeFromAir(BIG, now).font_size), 5.8);
        assert.equal(themeFromAir(BIG, now).font_family, "mono");
    }
    assert.equal(themeOver(null, { stage: { size_step: 2 } }), null);
});

test("the theme on air is the one its kind goes out with: an untouched item is never 'different' (DEZ-110)", () => {
    const themes = [NAVY, BIG];
    const ids = { bible: "big", text: "" };
    const passage = { kind: "bible", ...passageContent({ reference: "João 3:16", text: "Porque Deus" }) };
    const text = { kind: "text", title: "Aviso", slides: [{ text: "Oi" }], inherit: { look: true, background: true } };
    const song = { kind: "lyrics", ...songContent({ id: "s", title: "Santo", lyrics: "Santo" }) };
    for (const [args, id, own] of [[passage, "big", true], [text, "navy", false], [song, "navy", false]]) {
        const { content } = sent(args, themes, ids, "navy");
        const on = themeOnAir(themes, content, ids, "navy");
        assert.deepEqual([on.theme.id, on.own], [id, own], args.kind);
        assert.ok(sameLook(content.style, themeOver(on.theme, content)), args.kind);
    }
    assert.deepEqual(themeOnAir(themes, { kind: "bible" }, { bible: "none" }, "navy"), { theme: null, own: false }, "the factory look: nothing to go back to");
    assert.deepEqual(themeOnAir(themes, { kind: "bible" }, { bible: "gone" }, "navy"), { theme: NAVY, own: false }, "a deleted one falls back to the songs'");
    assert.deepEqual(themeOnAir(themes, { kind: "presentation", style: {} }, ids, "big"), { theme: null, own: false }, "a PDF wears no theme");
    assert.equal(themeOnAir(themes, null, ids, "navy").theme.id, "navy", "nothing on air: the theme in use");
});

test("a theme dresses what is on air by now, never with the item before's choices (DEZ-405)", () => {
    const style = { ...themeStyle(NAVY), ref_line: "none", pair: "stack" };
    const live = applyOp(emptyState(1), "content.show", { kind: "bible", title: "João 3:16", slides: [{ text: "Porque Deus" }], style }, 1);
    const [[op, args], fundo] = themeAirOps(live, BIG);
    assert.equal(op, "content.update");
    assert.deepEqual([args.style.ref_line, args.style.pair, args.style.font_family], ["none", "stack", "mono"]);
    assert.deepEqual(fundo, ["background.set", themeBackgroundArgs(BIG)]);
    const held = applyOp(live, "layers.lock", { layer: "background", locked: true }, 1);
    assert.deepEqual(themeAirOps(held, BIG).map(([o]) => o), ["content.update"], "the Fundo's padlock holds");
    assert.deepEqual(themeAirOps(emptyState(1), BIG).map(([o]) => o), ["background.set"], "nothing on air: the Fundo alone");
});

test("Desfazer of a theme clicked: the look and the Fundo that were there, never over another item (UX-009)", () => {
    const song = { kind: "lyrics", ...songContent({ id: "s", title: "Santo", lyrics: "Santo", font_size: "small" }) };
    const before = sent(song, [NAVY, BIG], {}, "navy");
    const now = after(before, themeAirOps(before, BIG));
    assert.notDeepEqual([now.content.style, now.background], [before.content.style, before.background]);
    const undone = after(now, themeUndoOps(before, now, now));
    assert.deepEqual(undone.content.style, before.content.style);
    assert.deepEqual(undone.background, before.background);

    const bare = { ...before, background: null };
    assert.equal(after(now, themeUndoOps(bare, now, now)).background, null, "no Fundo before: none again");
    const held = applyOp(now, "layers.lock", { layer: "background", locked: true }, 3);
    assert.deepEqual(themeUndoOps(before, now, held).map(([o]) => o), ["content.update"], "the padlock holds the Fundo");
    const papel = applyOp(now, "background.set", { kind: "color", value: "#ffffff" }, 3);
    assert.deepEqual(themeUndoOps(before, now, papel).map(([o]) => o), ["content.update"], "a Fundo chosen since stays");
    const next = applyOp(now, "content.show", { kind: "lyrics", title: "Outra", slides: [{ text: "a" }] }, 9);
    assert.deepEqual(themeUndoOps(before, now, next), [], "another item on air");
    assert.deepEqual(themeUndoOps(before, null, before), [], "refused: nothing to undo");
});

test("Desfazer of a theme hides again the Fundo the eye had hidden; it is not offered with the telas travadas (UX-009)", () => {
    const song = { kind: "lyrics", ...songContent({ id: "s", title: "Santo", lyrics: "Santo" }) };
    const before = applyOp(sent(song, [NAVY, BIG], {}, "navy"), "layers.hide", { layer: "background" }, 2);
    const now = after(before, themeAirOps(before, BIG));
    assert.equal(layerHidden(now, "background"), false, "a new Fundo shows");
    const undone = after(now, themeUndoOps(before, now, now));
    assert.deepEqual([undone.background, layerHidden(undone, "background")], [before.background, true]);
    // The same background in both themes: only the eye had changed.
    const twin = { ...BIG, background: NAVY.background };
    const same = after(before, themeAirOps(before, twin));
    assert.equal(layerHidden(after(same, themeUndoOps(before, same, same)), "background"), true);
    // Shown before: shown after.
    const shown = applyOp(before, "layers.show", { layer: "background" }, 2);
    const put = after(shown, themeAirOps(shown, BIG));
    assert.equal(layerHidden(after(put, themeUndoOps(shown, put, put)), "background"), false);

    assert.equal(themeTakesBack(before), true);
    assert.equal(themeTakesBack({ ...before, locked: true }), false);
    assert.equal(themeTakesBack(before, "Treino"), false, "a detached window while the console trains");
    assert.equal(themeTakesBack(emptyState(0)), false);
    assert.equal(themeTakesBack(null), false);
});
