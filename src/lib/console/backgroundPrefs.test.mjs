import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
    sourceOf, backgroundList, visibleBackgrounds, backgroundActions, categoriesOf, backgroundDefaults, backgroundLook, bgInForce, withBackgroundDefaults, tileActions, savePref, followLook, themeOnScreen,
    CATEGORY_SUGGESTIONS, normalizeCategories, categoryList, managedCategories, addCategory, renameCategory, removeCategory, moveCategory, inCategory, joinQuestion,
} from "./backgroundPrefs.js";
import { focusesCancel } from "./confirm.js";
import { bundledBackgrounds, bundledBackgroundId } from "../backgrounds.js";
import { bgSpec, bgFields } from "./backgroundSpec.js";
import { themeBackgroundArgs, fundoSummary } from "./themes.js";
import { normalizePref, prefState } from "../outputPrefs.js";
import { applyOp, emptyState } from "../../../shared/live-state.mjs";

test("a bundled background has one key whatever serves it", () => {
    assert.equal(sourceOf("http://127.0.0.1:7700/media/bundled/backgrounds/1557672172-298e090bd0f1.webp"), "bundled:1557672172-298e090bd0f1");
    assert.equal(sourceOf("http://192.168.0.9:7700/media/bundled/backgrounds/1557672172-298e090bd0f1.webp"), "bundled:1557672172-298e090bd0f1");
    assert.equal(sourceOf("https://images.unsplash.com/photo-1557672172-298e090bd0f1?w=1920&q=80"), "bundled:1557672172-298e090bd0f1");
    assert.equal(sourceOf("http://127.0.0.1:7700/media/abc.png"), "http://127.0.0.1:7700/media/abc.png", "the church's images: the URL");
});

const bundled = [{ id: "a", url: "u/a", category: "Natureza" }, { id: "b", url: "u/b", category: "Abstrato" }, { id: "c", url: "u/c", category: "Natureza" }];
const images = [{ id: "m1", url: "http://h/media/m1.png", title: "Cruz" }];

test("the list: settings over the factory names and categories", () => {
    const prefs = [
        { source: "bundled:b", name: " Ondas ", category: "Cruz e igreja", dim_pct: 70, blur_px: 30, favorite: true },
        { source: "bundled:c", hidden: true, category: "  " },
        { source: "http://h/media/m1.png", dim_pct: -5 },
    ];
    const list = backgroundList({ bundled, images, prefs });
    assert.deepEqual(list.map((b) => [b.source, b.name, b.category]), [
        ["bundled:a", "Fundo 1", "Natureza"], ["bundled:b", "Ondas", "Cruz e igreja"], ["bundled:c", "Fundo 3", "Natureza"], ["http://h/media/m1.png", "Cruz", "Suas imagens"],
    ]);
    assert.equal(list[1].dim, 0.7);
    assert.equal(list[1].blur, 20, "kept in range");
    assert.equal(list[0].dim, null, "nothing set: the screen's own default");
    assert.equal(list[3].dim, 0);
    assert.deepEqual(visibleBackgrounds(list).map((b) => b.source), ["bundled:b", "bundled:a", "http://h/media/m1.png"], "favourites first, hidden gone");
    assert.deepEqual(visibleBackgrounds(list, { only: "Natureza" }).map((b) => b.source), ["bundled:a"]);
    assert.deepEqual(visibleBackgrounds(list, { except: "Suas imagens" }).map((b) => b.source), ["bundled:b", "bundled:a"]);
    assert.deepEqual(categoriesOf([...list, { category: "Páscoa" }, { category: "Batismo" }]), ["Natureza", "Cruz e igreja", "Batismo", "Páscoa", "Suas imagens"]);
});

test("a factory photo goes by its own name; the portrait left the set (audit C-44)", () => {
    const list = backgroundList({ bundled: [{ id: "a", url: "u/a", name: "Nebulosa" }, { id: "b", url: "u/b" }], prefs: [{ source: "bundled:1507003211169-0a1dd7228f2d", name: "Retrato" }] });
    assert.deepEqual(list.map((b) => b.name), ["Nebulosa", "Fundo 2"], "a settings row for a photo out of the set is skipped");
    const factory = bundledBackgrounds();
    assert.ok(!factory.some((b) => b.id.startsWith("1507003211169")));
    assert.ok(factory.every((b) => b.name && b.category), "every factory photo has a name and a category");
    assert.equal(new Set(factory.map((b) => b.name)).size, factory.length, "names tell them apart");
    assert.equal(bundledBackgroundId("https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=1920"), "1507003211169-0a1dd7228f2d", "an imported row keeps its file");
});

test("the church's categories: a stored list, the suggestions until it edits one", () => {
    assert.equal(normalizeCategories(null), null);
    assert.equal(normalizeCategories("Natureza"), null);
    assert.deepEqual(normalizeCategories(["  Páscoa ", "páscoa", "", 7, "Suas imagens", "Santa  Ceia"]), ["Páscoa", "Santa Ceia"], "trimmed, once each, never the church's own images");
    assert.deepEqual(normalizeCategories([]), [], "all deleted is a list too");
    assert.deepEqual(categoryList(null), CATEGORY_SUGGESTIONS);
    assert.deepEqual(categoryList(["Batismo", "Natureza"]), ["Batismo", "Natureza"]);

    const entries = [{ category: "Natureza" }, { category: "Batismo" }, { category: "Páscoa" }, { category: "Suas imagens" }];
    assert.deepEqual(categoriesOf(entries, ["Páscoa", "Natureza", "Ceia"]), ["Páscoa", "Natureza", "Batismo", "Suas imagens"], "the church's order, then names in use outside it; empty ones not as chips");
    assert.deepEqual(managedCategories(["Páscoa", "Ceia"], entries), ["Páscoa", "Ceia", "Batismo", "Natureza"], "Configurações lists the empty ones and the strays");
});

test("create, rename, delete and reorder a category", () => {
    const list = ["Adoração", "Natureza", "Outros"];
    assert.deepEqual(addCategory(list, "  Páscoa "), { list: ["Adoração", "Natureza", "Outros", "Páscoa"], name: "Páscoa" });
    assert.ok(addCategory(list, "natureza").error, "no twin, whatever the case");
    assert.ok(addCategory(list, "   ").error);
    assert.ok(addCategory(list, "Seus vídeos").error);

    assert.deepEqual(renameCategory(list, "Natureza", "Paisagens"), { list: ["Adoração", "Paisagens", "Outros"], name: "Paisagens" });
    assert.deepEqual(renameCategory(list, "Natureza", "natureza").list, ["Adoração", "natureza", "Outros"], "a change of case is a rename");
    assert.ok(renameCategory(list, "Natureza", "Suas imagens").error, "the church's own images are not a category");
    assert.ok(renameCategory(list, "Outros", "Diversos").error, "Outros keeps its name");
    assert.deepEqual(renameCategory(list, "Batismo", "Batismos").list, ["Adoração", "Natureza", "Outros", "Batismos"], "a name in use outside the list joins it");

    assert.deepEqual(removeCategory(list, "Natureza").list, ["Adoração", "Outros"]);
    assert.ok(removeCategory(list, "Outros").error);

    assert.deepEqual(moveCategory(list, "Natureza", -1), ["Natureza", "Adoração", "Outros"]);
    assert.deepEqual(moveCategory(list, "Outros", 1), list, "at the end: the same");
    assert.deepEqual(moveCategory(list, "Nenhuma", 1), list);
});

test("a rename onto another category's name joins the two, after a question (DEZ-445)", () => {
    const list = ["Adoração", "Natureza", "Outros"];
    assert.deepEqual(renameCategory(list, "Natureza", " adoração "), { list: ["Adoração", "Outros"], name: "Adoração", joins: "Adoração" }, "with the name that is there");
    assert.deepEqual(renameCategory(list, "Natureza", "Outros").list, ["Adoração", "Outros"]);
    assert.equal(renameCategory(list, "Natureza", "natureza").joins, undefined, "a change of case is not a join");
    assert.ok(renameCategory(list, "Outros", "Adoração").error, "Outros never goes");

    const q = joinQuestion("Natureza", "Adoração", 12, ["fundo", "fundos"]);
    assert.equal(q.title, 'Juntar "Natureza" com "Adoração"?');
    assert.match(q.text, /12 fundos vão de "Natureza" para ela, e "Natureza" sai da lista\. Não dá para desfazer\./);
    assert.equal(focusesCancel(q), true);
    assert.match(joinQuestion("A", "B", 1, ["arquivo", "arquivos"], "Sai do GERAR.").text, /1 arquivo vai .* Sai do GERAR\.$/);
    assert.match(joinQuestion("A", "B", 0, ["arquivo", "arquivos"]).text, /"A" está vazia/);
});

test("a rename or a delete moves the factory photos with no settings too", () => {
    const list = backgroundList({ bundled, images, prefs: [{ source: "bundled:b", category: "Natureza" }] });
    assert.deepEqual(inCategory(list, "Natureza").map((b) => b.source), ["bundled:a", "bundled:b", "bundled:c"]);
    assert.deepEqual(inCategory(list, "Natureza").map((b) => Boolean(b.pref)), [false, true, false], "two of them get their first BackgroundPref");
});

test("a background is listed once, however many times Mídia holds it", () => {
    const file = "http://127.0.0.1:7700/media/bundled/backgrounds/a.webp";
    const list = backgroundList({
        bundled,
        images: [
            { id: "m1", url: file, title: "Fundo · luz" },
            { id: "m2", url: "https://images.unsplash.com/photo-b?w=1920", title: "Ondas" },
            { id: "m3", url: "http://h/media/x.png", title: "Cruz" },
            { id: "m4", url: "http://h/media/x.png", title: "Cruz (cópia)" },
        ],
        videos: [{ id: "v1", url: "http://h/media/v.mp4" }, { id: "v2", url: "http://h/media/v.mp4" }],
    });
    const sources = list.map((b) => b.source);
    assert.equal(new Set(sources).size, sources.length, "no source twice");
    assert.deepEqual(sources, ["bundled:a", "bundled:b", "bundled:c", "http://h/media/x.png", "http://h/media/v.mp4"]);
    assert.equal(list[0].category, "Natureza", "the factory entry wins");
    assert.equal(list[3].name, "Cruz");
});

test("every background can leave the library, each by its origin (owner 2026-10-16; for good since 2026-10-23)", () => {
    const list = backgroundList({
        bundled,
        images: [{ id: "m1", url: "http://h/media/own.png" }, { id: "m2", url: "http://h/media/midia.png", origin: "media" }],
        prefs: [{ source: "bundled:b", hidden: true }, { source: "http://h/media/midia.png", hidden: true }],
    });
    const by = (s) => list.find((b) => b.source === s);
    assert.deepEqual(list.map((b) => b.origin), ["keryx", "keryx", "keryx", "own", "media"]);
    assert.equal(by("http://h/media/own.png").mediaId, "m1");
    assert.deepEqual(backgroundActions(by("bundled:a")), ["exclude"], "a factory photo is excluded, never its file");
    assert.deepEqual(backgroundActions(by("bundled:b")), [], "excluded: for good, no Restaurar (owner 2026-10-23)");
    assert.deepEqual(backgroundActions(by("http://h/media/own.png")), ["delete"]);
    assert.deepEqual(backgroundActions(by("http://h/media/midia.png")), [], "an old Oculto Mídia picture is never listed: nothing to offer");
    assert.deepEqual(backgroundActions(null), []);
    assert.deepEqual(visibleBackgrounds(list).map((b) => b.source), ["bundled:a", "bundled:c", "http://h/media/own.png"], "the excluded ones are not offered");
});

test("an item's background brings its dim and blur, unless the item has its own", () => {
    const prefs = [{ source: "bundled:a", dim_pct: 60, blur_px: 4 }, { source: "bundled:b", blur_px: 8 }];
    const url = "http://127.0.0.1:7700/media/bundled/backgrounds/a.webp";
    assert.deepEqual(backgroundDefaults(prefs, url), { dim: 0.6, blur: 4 });
    assert.deepEqual(backgroundDefaults(prefs, "x.png"), { dim: null, blur: null });
    const show = (style) => withBackgroundDefaults("content.show", { title: "Hino", style }, prefs).style;
    assert.deepEqual(show({ background_image: url }), { background_image: url, background_dim: 0.6, background_blur: 4 });
    assert.deepEqual(show({ background_image: url, background_dim: 0.2 }), { background_image: url, background_dim: 0.2, background_blur: 4 }, "the item's own wins");
    assert.deepEqual(show({ background_image: "http://127.0.0.1:7700/media/bundled/backgrounds/b.webp" }).background_dim, undefined, "only what was set");
    const media = { kind: "image", url };
    assert.equal(withBackgroundDefaults("media.show", media, prefs), media);
    const plain = { style: { font_size: "large" } };
    assert.equal(withBackgroundDefaults("content.show", plain, prefs), plain, "no background: untouched");
});

test("an aviso and the idle wallpaper bring their background's dim and blur too", () => {
    const prefs = [{ source: "bundled:a", dim_pct: 60, blur_px: 4 }];
    const url = "http://127.0.0.1:7700/media/bundled/backgrounds/a.webp";
    const piece = (extra) => ({ id: "p", title: "Aviso", background_image: url, ...extra });
    const one = withBackgroundDefaults("communication.show", { item: piece() }, prefs).item;
    assert.deepEqual([one.background_dim, one.background_blur], [0.6, 4]);
    assert.equal(withBackgroundDefaults("communication.show", { item: piece({ background_dim: 0.1 }) }, prefs).item.background_dim, 0.1, "the aviso's own wins");
    const seq = withBackgroundDefaults("communication.show", { playlist: [piece(), { id: "q", background_color: "#000" }], index: 0 }, prefs);
    assert.equal(seq.playlist[0].background_dim, 0.6);
    assert.equal(seq.playlist[1].background_dim, undefined, "a colour: nothing to add");
    const none = { item: { id: "p", background_color: "#112233" } };
    assert.equal(withBackgroundDefaults("communication.show", none, prefs), none, "no picture: untouched");
    assert.deepEqual(withBackgroundDefaults("idle.set", { mode: "background", url }, prefs), { mode: "background", url, dim: 0.6, blur: 4 });
    assert.deepEqual(withBackgroundDefaults("idle.set", { mode: "background", url: "x.png" }, prefs), { mode: "background", url: "x.png", dim: null, blur: null }, "no pref: clears the old wallpaper's look");
    const given = { mode: "background", url, dim: 0.2 };
    assert.equal(withBackgroundDefaults("idle.set", given, prefs), given, "an explicit look is kept");
    const mode = { mode: "black" };
    assert.equal(withBackgroundDefaults("idle.set", mode, prefs), mode, "a mode change alone: untouched");
});

test("a background's whole look: dim, blur, fit and position, filled into the Fundo", () => {
    const url = "keryx-media://bundled/backgrounds/1557672172-298e090bd0f1.webp";
    const prefs = [{ source: "bundled:1557672172-298e090bd0f1", dim_pct: 70, blur_px: 6, fit: "contain", position: "top" }];
    assert.deepEqual(backgroundLook(prefs, url), { dim: 0.7, blur: 6, fit: "contain", position: "top" });
    assert.deepEqual(backgroundLook([{ source: "x.png", fit: "stretch" }], "x.png"), { dim: null, blur: null, fit: null, position: null });
    const set = withBackgroundDefaults("background.set", { kind: "image", value: url }, prefs);
    assert.deepEqual([set.dim, set.blur, set.fit, set.position], [0.7, 6, "contain", "top"]);
    const own = withBackgroundDefaults("background.set", { kind: "image", value: url, fit: "cover", dim: 0.2 }, prefs);
    assert.deepEqual([own.dim, own.fit, own.position], [0.2, "cover", "top"], "what the call brings stays");
    const gen = { kind: "generator", value: "fluid" };
    assert.equal(withBackgroundDefaults("background.set", gen, prefs), gen);
});

test("the papel de parede Esc puts back carries its own look (0.2.18)", () => {
    const url = "keryx-media://bundled/backgrounds/1557672172-298e090bd0f1.webp";
    // Escurecer 0 % in the library: an explicit 0, not "padrão".
    const prefs = [{ source: "bundled:1557672172-298e090bd0f1", dim_pct: 0 }];
    const def = withBackgroundDefaults("background.default", { background: { kind: "image", value: url } }, prefs);
    assert.equal(def.background.dim, 0, "the same 0 the Fundo on screen got");
    assert.equal(withBackgroundDefaults("background.set", { kind: "image", value: url }, prefs).dim, 0);
    const none = { background: null };
    assert.equal(withBackgroundDefaults("background.default", none, prefs), none);
    const color = { background: { kind: "color", value: "#000000" } };
    assert.equal(withBackgroundDefaults("background.default", color, prefs), color);
});

test("a theme's Fundo in the Editor is what goes on air: its own choice, else the picture's, else the factory's (DEZ-108)", () => {
    const prefs = [{ source: "x.png", dim_pct: 0, blur_px: 6, fit: "contain", position: "top" }];
    const theme = (bg) => bgFields({ kind: "image", value: "x.png", ...bg });
    const onAir = (bg) => applyOp(emptyState(1), "background.set", withBackgroundDefaults("background.set", themeBackgroundArgs(theme(bg)), prefs), 1).background;
    for (const bg of [{}, { dim: 0.3 }, { blur: 0, fit: "cover", position: "center" }]) {
        const { dim, blur, fit, position } = onAir(bg);
        assert.deepEqual(bgInForce(bgSpec(theme(bg)), prefs), { dim, blur, fit, position });
    }
    assert.deepEqual(bgInForce({ kind: "image", value: "y.png" }, prefs), { dim: 0.45, blur: 0, fit: "cover", position: "center" }, "nothing set anywhere: as the screens draw it");
    assert.equal(bgInForce({ kind: "video", value: "v.mp4" }, prefs).dim, 0);
    assert.equal(fundoSummary(theme({}), prefs), "Imagem", "Escurecer 0 % from the library");
    assert.equal(fundoSummary(theme({ dim: 0.3 }), prefs), "Imagem · escurecer 30 %");
    assert.equal(fundoSummary(bgFields({ kind: "image", value: "y.png" }), prefs), "Imagem · escurecer 45 %");
});

test("a screen with a theme of its own draws its picture as the Editor shows it and the Projeção wears it", () => {
    const url = "http://127.0.0.1:7700/media/foto.jpg";
    const prefs = [{ source: "outra.png", dim_pct: 80 }, { source: url, dim_pct: 0, blur_px: 6, fit: "contain", position: "top" }];
    const pref = normalizePref({ screen_path: "/LyricProjection", theme_id: "t1" });
    const live = applyOp(emptyState(1), "content.show", { title: "Hino", slides: ["um"] }, 1);
    const screen = (theme, list = prefs) => prefState("/LyricProjection", live, pref, themeOnScreen(theme, list)).background;
    const old = { id: "t1", name: "Azul", background_image: url, background_dim: 0.2 };
    for (const theme of [...[{}, { dim: 0.3 }, { blur: 0, fit: "cover", position: "center" }].map((bg) => ({ id: "t1", name: "Azul", ...bgFields({ kind: "image", value: url, ...bg }) })), { id: "t1", name: "Azul", ...bgFields({ kind: "video", value: url }) }, old]) {
        assert.deepEqual(screen(theme), withBackgroundDefaults("background.set", themeBackgroundArgs(theme), prefs), JSON.stringify(theme));
    }
    // Nothing set in the library, a colour, a generated one, no theme: as they were.
    const plain = { id: "t1", name: "Azul", ...bgFields({ kind: "image", value: url }) };
    assert.deepEqual(screen(plain, [{ source: url, category: "Natureza", dim_pct: null, blur_px: null, fit: "", position: "" }]), themeBackgroundArgs(plain));
    for (const theme of [{ ...plain, ...bgFields({ kind: "color", value: "#112233" }) }, { id: "t1", name: "Sem fundo" }, null]) assert.equal(themeOnScreen(theme, prefs), theme);
    // The outputs read that row by its key, on the KERYX computer and on a TV alike, and the console's stills go by the same rule.
    const src = (f) => readFileSync(new URL(f, import.meta.url), "utf8");
    assert.match(src("../../hooks/useOutputPref.js"), /withPictureLook\(/);
    assert.match(src("../../components/console/settings/OutputPreview.jsx"), /themeOnScreen\(/);
    assert.match(src("../../components/editor/ScreenEditor.jsx"), /themeOnScreen\(/);
});

test("a theme's Sem desfoque, Cobrir and Centro are choices: they win over the picture's (DEZ-434)", () => {
    const prefs = [{ source: "x.png", dim_pct: 60, blur_px: 8, fit: "contain", position: "top" }];
    const saved = bgFields({ kind: "image", value: "x.png", dim: 0, blur: 0, fit: "cover", position: "center" });
    const set = withBackgroundDefaults("background.set", themeBackgroundArgs(saved), prefs);
    assert.deepEqual([set.dim, set.blur, set.fit, set.position], [0, 0, "cover", "center"]);
    // The Editor de temas writes each one: `undefined` dropped the choice.
    const editor = readFileSync(new URL("../../components/editor/ThemeEditor.jsx", import.meta.url), "utf8");
    assert.doesNotMatch(editor, /setBg\(\{[^}]*undefined/);
});

test("the library opened to manage has no Usar: nothing waits for the answer (DEZ-181)", () => {
    const b = { origin: "keryx", pref: null };
    assert.deepEqual(tileActions(b), ["use", "exclude"]);
    assert.deepEqual(tileActions(b, { manage: true }), ["exclude"]);
});

test("a background whose file is gone stays in the library, to be found again (mark 33, DEZ-371)", () => {
    const list = backgroundList({
        images: [{ id: "m1", url: "http://h/media/montanhas.jpg", title: "Montanhas", thumb: "http://h/media/t.webp", missing: true }, { id: "m2", url: "http://h/media/mar.jpg", title: "Mar", missing: false }],
        videos: [{ id: "v1", url: "http://h/media/v.mp4", title: "Nuvens", missing: true }],
    });
    assert.deepEqual(list.map((b) => [b.name, Boolean(b.missing), b.mediaId]), [["Montanhas", true, "m1"], ["Mar", false, "m2"], ["Nuvens", true, "v1"]]);
    assert.deepEqual(tileActions(list[0]), ["locate", "delete"], "never Usar: it would go on the screens black");
    assert.deepEqual(tileActions(list[1]), ["use", "delete"]);
    // The console's list keeps it (useBackgrounds dropped it without a word).
    const hook = readFileSync(new URL("../../components/console/useConsoleData.js", import.meta.url), "utf8");
    assert.doesNotMatch(hook, /m\.file_url && \(!m\.missing/);
    assert.match(hook, /missing: Boolean\(m\.missing && !m\.syncing\)/);
});

// The store's BackgroundPref: a row that is not there is a 404.
const prefStore = () => {
    const rows = new Map();
    let n = 0;
    return {
        rows,
        create: async (row) => { const id = `p${++n}`; rows.set(id, { id, ...row }); return rows.get(id); },
        update: async (id, patch) => { if (!rows.has(id)) throw Object.assign(new Error("Registro não encontrado."), { status: 404 }); rows.set(id, { ...rows.get(id), ...patch }); return rows.get(id); },
    };
};

test("a background brought back after its settings row was deleted gets a new row (DEZ-448)", async () => {
    const store = prefStore();
    const creating = new Map();
    const b = { source: "foto.jpg", pref: null };
    await savePref(store, creating, b, { dim: 0.3 });
    store.rows.clear();
    await Promise.all([savePref(store, creating, b, { dim: 0.4 }), savePref(store, creating, b, { blur: 6 })]);
    assert.deepEqual([...store.rows.values()], [{ id: "p2", source: "foto.jpg", dim: 0.4, blur: 6 }], "one new row, both changes in it");
});

test("two saves racing make one row; a failed create is tried again", async () => {
    const store = prefStore();
    const creating = new Map();
    const b = { source: "foto.jpg", pref: null };
    await Promise.all([savePref(store, creating, b, { dim: 0.3 }), savePref(store, creating, b, { blur: 4 })]);
    assert.equal(store.rows.size, 1);
    const create = store.create;
    store.create = async () => { throw new Error("cheio"); };
    const other = { source: "outra.jpg", pref: null };
    await assert.rejects(savePref(store, creating, other, { dim: 0.3 }), /cheio/);
    store.create = create;
    await savePref(store, creating, other, { dim: 0.3 });
    assert.equal(store.rows.size, 2);
});

test("a change of a picture's settings touches only that setting on the Fundo (DEZ-281)", () => {
    const url = "keryx-media://monte.jpg";
    const prefs = (row) => backgroundLook(row ? [{ source: sourceOf(url), ...row }] : [], url);
    // A theme that shows it whole, blurred and lighter than the picture's own.
    const onAir = { kind: "image", value: url, dim: 0.2, blur: 6, fit: "contain" };
    assert.deepEqual(followLook(onAir, prefs({ dim_pct: 30 }), prefs({ dim_pct: 40 })), { ...onAir, dim: 0.4 }, "only the Escurecer changed");
    assert.equal(followLook(onAir, prefs({ dim_pct: 30, favorite: false }), prefs({ dim_pct: 30, favorite: true })), null, "a favourite is no look");
    // Back to padrão, the screens use their own default again: only for it.
    assert.deepEqual(followLook({ ...onAir, dim: 0.4 }, prefs({ dim_pct: 40 }), prefs({ dim_pct: null })), { kind: "image", value: url, blur: 6, fit: "contain" });
    // Its row gone from the library: only what the row said goes.
    assert.deepEqual(followLook({ ...onAir, dim: 0.4 }, prefs({ dim_pct: 40 }), prefs(null)), { kind: "image", value: url, blur: 6, fit: "contain" });
    assert.equal(followLook({ ...onAir, dim: 0.4 }, prefs({ dim_pct: 30 }), prefs({ dim_pct: 40 })), null, "already so");
    assert.equal(followLook({ kind: "color", value: "#000000" }, prefs(null), prefs({ dim_pct: 40 })), null, "a colour has no settings");
    assert.equal(followLook(null, prefs(null), prefs({ dim_pct: 40 })), null);
});
