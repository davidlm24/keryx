import { test } from "node:test";
import assert from "node:assert/strict";
import { backgroundUse, broughtBack, bringable } from "./backgroundUse.js";
import { prefsAfterDelete } from "./bulkDelete.js";
import { backgroundList, visibleBackgrounds, categoriesOf, withBackgroundDefaults } from "./backgroundPrefs.js";

const CLIP = "http://127.0.0.1:7700/media/clipe.mp4";
const PIC = "http://127.0.0.1:7700/media/foto.webp";
const FACTORY = "http://127.0.0.1:7700/media/bundled/backgrounds/a.webp";
const spec = (value, kind = "video") => ({ kind, value });

test("who still shows a background, by name (DEZ-380)", () => {
    const say = (data, urls = [CLIP]) => { const u = backgroundUse(data); return [u.inUse(urls[0]), u.say(urls)]; };
    assert.deepEqual(say({}), [false, ""]);
    assert.deepEqual(say({ themes: [{ background: spec(CLIP) }, { background: spec(PIC, "image") }] }), [true, "1 tema usa este fundo: continua como está."]);
    assert.deepEqual(say({ themes: [{ background: spec(CLIP) }, { background: spec(CLIP) }], services: [{ background: spec(CLIP) }], templates: [{ background: spec(CLIP) }] }), [true, "2 temas, 1 culto e 1 modelo de culto usam este fundo: continuam como estão."]);
    assert.deepEqual(say({ themes: [{ background_image: PIC }], pieces: [{ background_image: PIC }, { background_video: CLIP }] }, [PIC]), [true, "1 tema e 1 aviso usam este fundo: continuam como estão."], "a theme from before backgrounds were one field");
    assert.deepEqual(say({ user: { default_background: spec(PIC, "image") } }, [PIC]), [true, "O papel de parede da igreja usa este fundo: continua como está."]);
    assert.deepEqual(say({ user: { idle_look: { bg: "media", media: spec(PIC, "image") } } }, [PIC]), [true, "A Tela ociosa usa este fundo: continua como está."]);
    // An Escola material picks its Fundo in the same library, and takes the look from here when it is sent.
    assert.deepEqual(say({ materials: [{ background_image: PIC }] }, [PIC]), [true, "1 material usa este fundo: continua como está."]);
    assert.deepEqual(say({ pieces: [{ background_image: PIC }], materials: [{ background_image: PIC }, { background_image: PIC }] }, [PIC]), [true, "1 aviso e 2 materiais usam este fundo: continuam como estão."]);
    // A screen's own drawing picks its Fundo in the same library (mark 13 = A).
    assert.deepEqual(say({ screens: [{ design: { background: { image: PIC } } }, { design: null }, { design: { background: { image: "", color: "#101014" } } }] }, [PIC]), [true, "1 tela usa este fundo: continua como está."]);
    assert.deepEqual(say({ screens: [{ design: { background: { image: PIC } } }, { design: { background: { image: PIC } } }], user: { default_background: spec(PIC, "image") } }, [PIC]), [true, "2 telas e o papel de parede da igreja usam este fundo: continuam como estão."]);
    assert.deepEqual(say({ screens: null }), [true, ""]);
    // Only on air (its theme was changed since): the look must stay, with nobody to name.
    assert.deepEqual(say({ lives: [null, { background: spec(CLIP) }] }), [true, ""]);
    assert.deepEqual(say({ lives: [{ defaultBackground: spec(CLIP) }] }), [true, ""]);
    const several = backgroundUse({ themes: [{ background: spec(CLIP) }, { background: spec(PIC, "image") }] });
    assert.equal(several.say([CLIP, PIC, "x"]), "2 temas usam algum deles: continuam como estão.");
    // A list that could not be read: nothing is lost by a guess.
    assert.deepEqual(say({ themes: null }), [true, ""]);
    assert.deepEqual(say({ user: null }), [true, ""], "the profile too: it has the papel de parede and the Tela ociosa");
});

test("the look of a background still in use stays when its file leaves the library (DEZ-380)", () => {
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
