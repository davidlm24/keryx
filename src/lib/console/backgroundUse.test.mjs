import { test } from "node:test";
import assert from "node:assert/strict";
import { backgroundUse, broughtBack, bringable, ON_AIR_USE } from "./backgroundUse.js";
import { prefsAfterDelete, UNREAD_USE } from "./bulkDelete.js";
import { backgroundList, visibleBackgrounds, categoriesOf, withBackgroundDefaults } from "./backgroundPrefs.js";

const CLIP = "http://127.0.0.1:7700/media/clipe.mp4";
const PIC = "http://127.0.0.1:7700/media/foto.webp";
const FACTORY = "http://127.0.0.1:7700/media/bundled/backgrounds/a.webp";
const spec = (value, kind = "video") => ({ kind, value });

test("who uses a background, each by its name (owner 2026-12-27)", () => {
    const by = (data, url = CLIP) => { const u = backgroundUse(data); assert.equal(u.inUse(url), u.by(url).length > 0); return u.by(url); };
    assert.deepEqual(by({}), []);
    assert.deepEqual(by({ themes: [{ name: "Noite", background: spec(CLIP) }, { name: "Dia", background: spec(PIC, "image") }, { background: spec(CLIP) }] }), ['Tema "Noite"', "Tema sem nome"]);
    assert.deepEqual(by({ services: [{ title: "Domingo", date: "2026-12-20", background: spec(CLIP) }, { service_type: "console", title: "Setlist", background: spec(CLIP) }], templates: [{ name: "Ceia", background: spec(CLIP) }] }), ['Culto "Domingo 20/12"', "Setlist", 'Modelo de culto "Ceia"']);
    assert.deepEqual(by({ themes: [{ name: "Antigo", background_image: PIC }], pieces: [{ title: "Almoço", background_image: PIC }, { title: "Outro", background_video: CLIP }] }, PIC), ['Tema "Antigo"', 'Aviso "Almoço"'], "a theme from before backgrounds were one field");
    assert.deepEqual(by({ user: { default_background: spec(PIC, "image"), idle_look: { bg: "media", media: spec(PIC, "image") } } }, PIC), ["Papel de parede da igreja", "Tela ociosa"]);
    // An Escola material and a screen's own drawing pick their Fundo in the same library.
    assert.deepEqual(by({ materials: [{ title: "Lição 3", background_image: PIC }] }, PIC), ['Material da Escola "Lição 3"']);
    assert.deepEqual(by({ screens: [{ screen_path: "/StageView", design: { background: { image: PIC } } }, { name: "TV do hall", screen_path: "/Projection", design: { background: { image: PIC } } }, { design: null }] }, PIC), ['Tela "Palco"', 'Tela "TV do hall"']);
    // On air only (its theme was changed since).
    assert.deepEqual(by({ lives: [null, { background: spec(CLIP) }] }), [ON_AIR_USE]);
    assert.deepEqual(by({ lives: [{ defaultBackground: spec(CLIP) }] }), [ON_AIR_USE]);
    assert.deepEqual(by({ services: [{ title: "Ceia", background: spec(CLIP) }], lives: [{ defaultBackground: spec(CLIP) }] }), ['Culto "Ceia"'], "the papel de parede is the culto's: said once");
    // A list that could not be read: nothing leaves by a guess.
    assert.deepEqual(by({ themes: null }), [UNREAD_USE]);
    assert.deepEqual(by({ user: null }), [UNREAD_USE], "the profile too: it has the papel de parede and the Tela ociosa");
    assert.deepEqual(by({ user: null, themes: [{ name: "Noite", background: spec(CLIP) }] }), ['Tema "Noite"']);
});

test("the look of a background taken while its file was leaving stays, hidden (DEZ-380)", () => {
    const pref = { id: "p1", source: CLIP, dim_pct: 60 };
    const [entry] = backgroundList({ videos: [{ id: "m1", url: CLIP, title: "Clipe" }], prefs: [pref] });
    const used = backgroundUse({ themes: [{ background: spec(CLIP) }] });
    const free = backgroundUse({ themes: [] });
    assert.deepEqual(prefsAfterDelete([entry], [{ id: "m1", file_url: CLIP }], used.inUse), { drop: [], hide: ["p1"] });
    assert.deepEqual(prefsAfterDelete([entry], [{ id: "m1", file_url: CLIP }], free.inUse), { drop: ["p1"], hide: [] });
    // Hidden, it still dresses the clip, and no gallery lists it (not even
    // a Mídia row on the same file).
    const hidden = { ...pref, hidden: true };
    assert.equal(withBackgroundDefaults("background.set", spec(CLIP), [hidden]).dim, 0.6);
    assert.deepEqual(visibleBackgrounds(backgroundList({ videos: [{ id: "m2", url: CLIP, title: "Clipe", origin: "media" }], prefs: [hidden] })), []);
    assert.deepEqual(categoriesOf(backgroundList({ videos: [{ id: "m2", url: CLIP, title: "Clipe", origin: "media" }], prefs: [{ ...hidden, category: "Páscoa" }] })), [], "nor does its category stay as a chip with nothing in it");
});

test("Trazer da Mídia: a background taken out can come back, and shows again (DEZ-380)", () => {
    const media = [{ id: "m2", type: "video", file_url: CLIP, title: "Clipe" }, { id: "m3", type: "video", file_url: "http://127.0.0.1:7700/media/outro.mp4" }, { id: "m4", type: "image", file_url: FACTORY }];
    const list = (prefs, own = []) => backgroundList({ bundled: [{ id: "a", url: FACTORY }], videos: [...own.map((m) => ({ id: m.id, url: m.file_url })), { id: "m2", url: CLIP, origin: "media" }], prefs });
    const out = list([{ id: "p1", source: CLIP, hidden: true }, { id: "p2", source: "bundled:a", hidden: true }]);
    assert.deepEqual(bringable(media, out, "video").map((m) => m.id), ["m2", "m3"]);
    assert.deepEqual(bringable(media, out, "image"), [], "a factory photo excluded for good does not come back this way");
    assert.equal(broughtBack(out, CLIP)?.pref.id, "p1", "its settings are shown again");
    assert.equal(broughtBack(list([{ id: "p1", source: CLIP }]), CLIP), null);
    assert.deepEqual(bringable(media, list([{ id: "p1", source: CLIP }]), "video").map((m) => m.id), ["m3"], "already here");
});
