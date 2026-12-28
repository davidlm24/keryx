// The clip of the video channel over Projeção, Letras and Vídeo (audit
// 2026-12-21, DEZ-096/097/098/288): what each page draws for a live state.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { clipOver, clipLeaving, clipAlert, noClip } from "./clipOver.js";
import { normalizePref, prefState } from "./outputPrefs.js";
import { TEXT_KINDS } from "./contentKinds.js";
import { pageExitMs, screenExitMs, videoExitMs } from "./exitFade.js";
import { applyOp, emptyState, restoreState } from "../../shared/live-state.mjs";
import { shift } from "../../electron/liveClock.cjs";

const T0 = 1_000_000;
const run = (...ops) => ops.reduce((s, [op, args, now = T0]) => applyOp(s, op, args, now), emptyState(T0));
const CLIP = ["video.show", { kind: "video", url: "keryx-media://clipe.mp4", title: "Clipe" }];
const YT = ["video.show", { kind: "youtube", url: "https://youtu.be/abcdefghijk", title: "Pedido" }];
const row = (page, rule) => normalizePref({ screen_path: page, ...rule });
const over = (page, live, pref = null) => clipOver(prefState(page, live, pref));
const SEEN = { box: 1, clip: 1 };
const GONE = { box: 0, clip: 0 };
const src = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("the clip covers Projeção, Letras and Vídeo while nothing covers it", () => {
    const live = run(["content.show", { title: "Hino", slides: ["um"] }], CLIP);
    for (const page of ["/Projection", "/LyricProjection", "/VideoProjection"]) assert.deepEqual(over(page, live), SEEN, page);
    assert.deepEqual(over("/CommunicationProjection", live), GONE, "Avisos never draws it");
    assert.deepEqual(over("/Projection", run()), GONE, "no clip");
});

test("Tela preta covers the clip on every screen that draws it, a YouTube link too (DEZ-096)", () => {
    for (const clip of [CLIP, YT]) {
        const live = run(clip, ["screen.set", { mode: "black" }]);
        for (const page of ["/Projection", "/LyricProjection", "/VideoProjection"]) assert.deepEqual(over(page, live), { box: 1, clip: 0 }, `${page}: black, the clip unseen`);
        assert.ok(live.video, "it goes on under it");
        assert.deepEqual(over("/Projection", applyOp(live, "screen.set", { mode: "show" }, T0 + 1)), SEEN, "and comes back");
    }
});

test("the Logo covers it too, but not a screen of videos only, as ever", () => {
    const live = run(CLIP, ["screen.set", { mode: "logo" }]);
    assert.deepEqual(over("/Projection", live), GONE, "what is under it shows: the Logo");
    assert.deepEqual(over("/LyricProjection", live), GONE);
    assert.deepEqual(over("/VideoProjection", live), SEEN, "Vídeo never showed the console's Logo");
    assert.deepEqual(over("/VideoProjection", live, row("/VideoProjection", { content_rule: { kinds: ["video", "lyrics"] } })), GONE, "one that receives text does");
});

test("KERYX opens on Tela preta: a clip left in the saved state stays covered (DEZ-096)", () => {
    const saved = restoreState(JSON.parse(JSON.stringify(run(CLIP))), T0 + 5000);
    assert.equal(saved.screen, "black");
    assert.ok(saved.video, "the clip is still on the video channel, paused");
    assert.equal(over("/Projection", saved).clip, 0);
});

test("what the screen receives decides: a clip left out by the rule is not drawn (DEZ-098)", () => {
    const live = run(["content.show", { title: "Hino", slides: ["um"] }], CLIP);
    assert.deepEqual(over("/Projection", live, row("/Projection", { content_rule: { kinds: TEXT_KINDS } })), GONE);
    assert.deepEqual(over("/Projection", live, row("/Projection", { content_rule: { kinds: ["youtube"] } })), GONE, "a file is not YouTube");
    assert.deepEqual(over("/Projection", live, row("/Projection", { content_rule: { kinds: ["video"] } })), SEEN);
    assert.deepEqual(over("/Projection", live, row("/Projection", { hidden_kinds: ["media"] })), GONE, "the old Mostrar too");
    assert.deepEqual(over("/VideoProjection", live, row("/VideoProjection", { content_rule: { kinds: ["notice"] } })), GONE);
});

test("Letras: the clip covers it by the page's default, whatever Sem item da lista says", () => {
    const live = run(CLIP);
    assert.deepEqual(over("/LyricProjection", live), SEEN);
    const pref = row("/LyricProjection", { content_rule: { kinds: TEXT_KINDS, empty: "black" } });
    assert.deepEqual(over("/LyricProjection", live, pref), SEEN, "the rule's own black is for a screen with nothing");
    assert.deepEqual(over("/LyricProjection", applyOp(live, "screen.set", { mode: "black" }, T0 + 1), pref), { box: 1, clip: 0 });
    assert.equal(prefState("/LyricProjection", applyOp(live, "video.clear", {}, T0 + 1), pref).screen, "black", "the clip gone, the rule's black");
});

test("a clip that leaves fades out over the rule's own black or Logo; the console's cover hides it at once", () => {
    const live = run(["content.show", { title: "Hino", slides: ["um"] }], CLIP);
    const gone = applyOp(live, "clear", { fade: 500 }, T0 + 1);
    const at = (page, st, pref = null) => clipLeaving(prefState(page, st, pref), st, { from: prefState(page, live, pref) })?.title ?? null;
    for (const empty of ["wall", "black", "logo"]) {
        assert.equal(at("/Projection", gone, row("/Projection", { content_rule: { kinds: ["video"], empty } })), "Clipe", `Sem item da lista: ${empty}`);
    }
    const black = applyOp(gone, "screen.set", { mode: "black" }, T0 + 2);
    assert.equal(at("/Projection", black), null, "Tela preta while it fades");
    assert.equal(at("/Projection", applyOp(gone, "screen.set", { mode: "logo" }, T0 + 2)), null);
    assert.equal(at("/VideoProjection", applyOp(gone, "screen.set", { mode: "logo" }, T0 + 2)), "Clipe", "Vídeo never takes the console's Logo");
    assert.equal(clipLeaving(prefState("/Projection", gone, null), gone, null), null, "no ghost");
});

test("what was under the clip never shows when it leaves: nobody saw it there", () => {
    const wall = ["background.set", { kind: "image", value: "keryx-media://parede.jpg" }];
    const exit = (page, live, next, pref) => pageExitMs(prefState(page, live, pref), prefState(page, next, pref));
    for (const clip of [CLIP, YT]) {
        // Letras, whose Sem item da lista is the Tela preta or the Logo: the papel de parede
        // that the clip covered came up whole and faded to black.
        const live = run(wall, clip);
        const off = applyOp(live, "video.clear", { fade: 500 }, T0 + 1);
        for (const empty of ["black", "logo"]) {
            const pref = row("/LyricProjection", { content_rule: { kinds: TEXT_KINDS, empty } });
            assert.equal(exit("/LyricProjection", live, off, pref), 0, empty);
        }
        // Projeção: Esc took the clip and the words it covered.
        const song = run(wall, ["content.show", { title: "Hino", slides: ["um"] }], clip);
        assert.equal(exit("/Projection", song, applyOp(song, "clear", { fade: 500 }, T0 + 1)), 0);
        // Under the Tela preta the clip was not seen: the black is what fades off.
        const black = applyOp(song, "screen.set", { mode: "black" }, T0 + 1);
        assert.equal(exit("/Projection", black, applyOp(black, "screen.set", { mode: "show", fade: 300 }, T0 + 2)), 300);
    }
    assert.equal(videoExitMs(run(CLIP), applyOp(run(CLIP), "video.clear", { fade: 500 }, T0 + 1)), 500, "the clip itself still fades");
    const text = run(wall, ["content.show", { title: "Hino", slides: ["um"] }]);
    assert.equal(exit("/Projection", text, applyOp(text, "clear", { fade: 500 }, T0 + 1)), 500, "no clip: the words fade");
    // A preview draws the clip itself, so there the whole picture fades.
    const alone = run(wall, ["content.show", { title: "Hino", slides: ["um"] }], CLIP);
    assert.equal(screenExitMs(alone, applyOp(alone, "clear", { fade: 500 }, T0 + 1)), 500);
    assert.match(src("components/screen/ScreenRenderer.jsx"), /useExitGhost\(state, state\?\.rev, preview \? screenExitMs : pageExitMs,/);
});

test("the Palco and the Pastor draw no clip over their page: the words it did not cover still fade", () => {
    const live = run(["content.show", { title: "Hino", slides: ["um"] }], CLIP);
    const esc = applyOp(live, "clear", { fade: 500 }, T0 + 1);
    for (const page of ["/StageView", "/PastorView"]) {
        assert.equal(pageExitMs(noClip(prefState(page, live, null)), noClip(prefState(page, esc, null))), 500, page);
    }
    assert.equal(noClip(esc), esc, "no clip: the same view");
    assert.equal(noClip(null), null);
    // Both pages, their own drawing and the old Conteúdo choice alike, take their view from here.
    assert.match(src("components/screen/OutputScreen.jsx"), /export function instantLyricsState\(view\) \{\r?\n {4}const state = noClip\(view\);/);
    for (const file of ["StageView", "PastorView"]) {
        assert.match(src(`pages/${file}.jsx`), /screenState=\{instantLyricsState\(live\)\}/, file);
        assert.doesNotMatch(src(`pages/${file}.jsx`), /TabletVideoReceiver/, file);
    }
});

test("the Aviso rápido goes over the clip, in the screen's look, never over Tela preta (DEZ-097)", () => {
    const live = run(CLIP, ["alert.show", { message: "Carro com farol aceso" }, T0 + 100]);
    const at = (page, st, pref = null) => { const s = prefState(page, st, pref); return clipAlert(s, s.video); };
    for (const page of ["/Projection", "/LyricProjection", "/VideoProjection"]) assert.equal(at(page, live)?.message, "Carro com farol aceso", page);
    assert.equal(at("/Projection", live, row("/Projection", { options: { alert_position: "bottom" } })).look.position, "bottom");
    assert.equal(at("/Projection", live, row("/Projection", { hidden_kinds: ["alert"] })), null, "this screen leaves it out");
    assert.equal(at("/Projection", applyOp(live, "screen.set", { mode: "black" }, T0 + 200)), null, "the renderer draws none over Tela preta either");
    assert.equal(at("/Projection", applyOp(live, "screen.set", { mode: "logo" }, T0 + 200))?.message, "Carro com farol aceso", "over the Logo it stays");
    assert.equal(clipAlert(prefState("/Projection", live, null), null), null, "no clip: the renderer draws it");
});

test("an Aviso rápido already up when the clip comes in does not enter again", () => {
    const live = run(["alert.show", { message: "Oi", look: { style: "pill" } }], [...CLIP, T0 + 100]);
    const s = prefState("/Projection", live, null);
    assert.equal(clipAlert(s, s.video).look.entrance, "none");
    assert.equal(clipAlert(s, s.video).look.style, "pill", "the look stays");
    const back = applyOp(shift(run(["alert.show", { message: "Oi" }]), -600_000), CLIP[0], CLIP[1], T0 - 500_000);
    assert.equal(clipAlert(back, back.video).look.entrance, "none", "nor with the computer's clock put back in between");
});

test("the clip rides in each page's view, so the Multiview and the cards draw it (DEZ-287)", () => {
    const live = run(["content.show", { title: "Hino", slides: ["um"] }], CLIP);
    assert.equal(prefState("/Projection", live, null).video.title, "Clipe");
    assert.equal(prefState("/LyricProjection", live, null).video.title, "Clipe", "Letras too: the page is covered by it");
    assert.equal(prefState("/CommunicationProjection", live, null).video, null);
    // A still preview draws its poster over what is under it; the Programa and the moving tile play it.
    const renderer = src("components/screen/ScreenRenderer.jsx");
    assert.match(renderer, /\{preview && state\.video && /);
    // A song's clip goes on air with its still; a slide of the air in the
    // Prévia is that slide, never the clip over it.
    assert.match(src("lib/console/sendChain.js"), /"video\.show", args: \{[^}]*poster: stillOf\(stage\.video\)/);
    assert.match(src("lib/console/previewDoc.js"), /applyOp\(\{ \.\.\.cur, locked: false, video: null \}, "content\.goTo"/);
    // The clip covers a drawing of the screen's own whole, as on the page.
    for (const file of ["components/console/MultiView.jsx", "components/console/settings/OutputPreview.jsx"]) assert.match(src(file), /clipOver\(/, file);
});

// The pages: one component draws the clip, with the Aviso rápido over it.
test("every page draws the clip with TabletVideoReceiver, from its own view and settings", () => {
    const receiver = src("components/projection/TabletVideoReceiver.jsx");
    assert.match(receiver, /<AlertLayer alert=/);
    assert.match(receiver, /prefState\(page, live, pref\)/);
    for (const [file, page] of [["Projection", "/Projection"], ["LyricProjection", "/LyricProjection"], ["VideoProjection", "/VideoProjection"]]) {
        assert.match(src(`pages/${file}.jsx`), new RegExp(`<TabletVideoReceiver page="${page}" live=\\{live\\} pref=`), file);
    }
    for (const file of readdirSync(new URL("../pages", import.meta.url)).filter((f) => f.endsWith(".jsx"))) {
        assert.doesNotMatch(src(`pages/${file}`), /<LiveVideo item=\{(video|live\.video)\}/, `${file} draws the clip on its own`);
    }
});

test("the clip's name goes over it only on the Vídeo screen, when asked (V = A; DEZ-288)", () => {
    for (const file of ["Projection", "LyricProjection"]) assert.doesNotMatch(src(`pages/${file}.jsx`), /titled/, file);
    assert.match(src("pages/VideoProjection.jsx"), /titled=\{videoTitleOn\(prefs\.pref\)\}/);
    assert.equal((src("components/projection/TabletVideoReceiver.jsx").match(/\.title/g) || []).length, 2, "one helper, behind `titled`");
});
