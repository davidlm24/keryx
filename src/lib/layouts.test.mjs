import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { applyOp, emptyState } from "../../shared/live-state.mjs";
import { stageLines } from "./activity.js";
import { stageFromMaterial, stageFromTool, stageOp } from "./console/stage.js";
import { sendOps } from "./console/sendChain.js";
import { restoreArgs } from "./console/restore.js";
import { streamCaption } from "./streamCaption.js";
import { clockOf } from "./console/notice.js";
import {
    ELEMENT_TYPES, TEXT_TYPES, LOOK_TYPES, ELEMENT_GROUPS, FACTORY_LAYOUTS, normalizeElement, normalizeLayout, newElement, newLayout, duplicateLayout,
    findLayout, layoutChoices, layoutContext, videoOnAir, elementVisible, elementText, elementItems, noItemsText, elementHasContent, elementState, slidePage, layoutHasTimer, seedLayoutId, NEXT_SHOWS, PALCO_PARTS, oneLine, elementLabel, grownRect, alertDock, reorderElement, moveElement, formatSpan, FONTS,
} from "./layouts.js";
import { upgradeDesign, DESIGN_V, WHEN_IDS, coversDrawing } from "./layouts.js";
import { prefState } from "./outputPrefs.js";
import { shift } from "../../electron/liveClock.cjs";
import { WHEN, whenLabel, ghostReason, snapRect, resizeRect, moveRect } from "./layoutEditor.js";

const T0 = Date.UTC(2026, 9, 12, 19, 30, 0);

test("the Palco's waiting line only with the screen empty; what is on air in its place (2026-11-30)", () => {
    const palco = FACTORY_LAYOUTS.find((l) => l.id === "factory:palco");
    const waiting = palco.elements.find((e) => e.props?.text === "Aguardando projeção");
    const air = palco.elements.find((e) => e.type === "air_title");
    const ctx = (live) => layoutContext({ live, now: T0 });
    const empty = emptyState(T0);
    const picture = applyOp(empty, "media.show", { kind: "image", url: "keryx-media://a.jpg", title: "Boletim" }, T0);
    const black = applyOp(empty, "screen.set", { mode: "black" }, T0);
    assert.equal(elementVisible(waiting, ctx(empty)), true);
    assert.equal(elementVisible(waiting, ctx(picture)), false, "a picture on air is not 'aguardando'");
    assert.equal(elementVisible(waiting, ctx(black)), false);
    assert.equal(elementText(air, ctx(picture)), "Boletim");
    assert.equal(elementText(air, ctx(black)), "Tela preta");
    assert.equal(elementText(air, ctx(empty)), "", "nothing to say with the screen empty");
    // A Palco design saved before (v 2) gets the rule; one saved after is left alone.
    const saved = { elements: [{ id: "palco_strip", type: "band", x: 0, y: 0, w: 100, h: 10 }, { ...waiting, when: "idle" }] };
    const up = upgradeDesign("/StageView", saved, 2);
    assert.equal(up.elements.find((e) => e.id === waiting.id).when, "blank");
    assert.ok(up.elements.some((e) => e.id === air.id));
    assert.equal(upgradeDesign("/StageView", saved, DESIGN_V), saved);
    assert.equal(up.elements.some((e) => e.when === "video"), false, "v 2's video is not brought back");
});
test("the Palco with a timer, a clock, a stopwatch or a text on air and no lyrics: it big, the time under it (DEZ-290)", () => {
    const palco = FACTORY_LAYOUTS.find((l) => l.id === "factory:palco").elements;
    const tool = (args, live = emptyState(T0)) => applyOp(live, "tool.show", args, T0);
    const drawn = (live, elements = palco) => {
        const ctx = layoutContext({ live, now: T0 + 1000, elements, teacher: true });
        return Object.fromEntries(elements.filter((e) => elementState(e, ctx, { elements }) === "shown").map((e) => [e.id, elementText(e, ctx)]));
    };
    const timer = drawn(tool({ mode: "timer", durationMs: 273_000 }));
    assert.deepEqual(Object.keys(timer), ["palco_timer", "palco_now"], "before, nothing at all: a black screen");
    assert.equal(timer.palco_timer, "4:32", "the projector's 04:32, one digit less");
    assert.match(timer.palco_now, /^\d\d:\d\d$/);
    const now = palco.find((e) => e.id === "palco_now");
    assert.deepEqual([now.label, now.inline], ["Agora", true]);
    assert.equal(drawn(tool({ mode: "timer", durationMs: 3_726_000 })).palco_timer, "1:02:05");
    assert.equal(drawn(tool({ mode: "timer", durationMs: 1000 })).palco_timer, "0:00");
    for (const ms of [272_400, 272_600, 599_500, 754_000, 3_600_000, 36_061_000]) assert.equal(`${drawn(tool({ mode: "timer", durationMs: ms + 1000 })).palco_timer}`, clockOf(ms).replace(/^0/, ""), `${ms}: the second the projector shows`);
    assert.equal(drawn(tool({ mode: "stopwatch" })).palco_timer, "0:01");
    assert.match(drawn(tool({ mode: "clock" })).palco_timer, /^\d\d:\d\d:\d\d$/);
    assert.equal(drawn(tool({ mode: "freetext", text: "Silêncio" })).palco_timer, "Silêncio");
    // The Relógio on air is the time already: once (owner 2026-12-27).
    assert.deepEqual(Object.keys(drawn(tool({ mode: "clock" }))), ["palco_timer"]);
    for (const args of [{ mode: "stopwatch" }, { mode: "freetext", text: "Silêncio" }]) assert.ok("palco_now" in drawn(tool(args)), args.mode);
    assert.deepEqual(Object.keys(drawn(tool({ mode: "clock" }), palco.filter((e) => e.id !== "palco_timer"))), ["palco_now"], "a design without the big one keeps its own");
    // With a song under it the band keeps the lyrics, whole.
    const over = drawn(tool({ mode: "timer", durationMs: 273_000 }, song()));
    assert.ok("palco_current" in over && !("palco_timer" in over) && !("palco_now" in over));
    assert.deepEqual(Object.keys(over), Object.keys(drawn(song())));
    // Sent over a video of the Mídia or a clip, which goes on as sound
    // (videoSound.js), the timer has the screen: no video, no bands.
    for (const op of ["media.show", "video.show"]) {
        const film = applyOp(emptyState(T0), op, { kind: "video", id: "v", url: "keryx-media://v.mp4", title: "Clipe" }, T0);
        const stage = stageFromTool("timer", { seconds: 273 });
        const [tool1, args] = stageOp(stage);
        const live = sendOps(stage, { op: tool1, args, live: film, now: T0 }).reduce((l, s) => applyOp(l, s.op, s.args, T0), film);
        assert.deepEqual([live.audio?.url, Object.keys(drawn(live))], ["keryx-media://v.mp4", ["palco_timer", "palco_now"]], op);
    }
    // Any other design's timer reads as it did.
    assert.equal(elementText(normalizeElement({ type: "timer" }), layoutContext({ live: tool({ mode: "timer", durationMs: 273_000 }), now: T0 + 1000 })), "00:04:32");
});

test("a Palco saved before gets the timer when it is read (DEZ-290)", () => {
    const palco = FACTORY_LAYOUTS.find((l) => l.id === "factory:palco").elements;
    const ids = (d) => d.elements.map((e) => e.id);
    const before = { elements: palco.filter((e) => !["palco_timer", "palco_now"].includes(e.id)) };
    assert.deepEqual(ids(upgradeDesign("/StageView", before, 3)).slice(-2), ["palco_timer", "palco_now"]);
    assert.equal(upgradeDesign("/StageView", before, DESIGN_V), before, "taken out and saved: it stays out");
    assert.equal(upgradeDesign("/PastorView", before, 3), before);
    // One that already shows the timer somewhere is left alone: an element of
    // its own, or the congregation's screen in it.
    for (const own of [{ type: "timer" }, { type: "monitor" }, { type: "screen" }]) {
        const d = { elements: [...before.elements, normalizeElement({ id: "meu", ...own })] };
        assert.equal(upgradeDesign("/StageView", d, 3), d, own.type);
    }
    // What the operator chose since the last upgrade is not chosen again.
    const waiting = { elements: before.elements.map((e) => (e.when === "blank" ? { ...e, when: "idle" } : e)) };
    assert.equal(upgradeDesign("/StageView", waiting, 3).elements.find((e) => e.id === "f_text_20_56").when, "idle");
});

test("a public screen's own drawing shows an activity as the class sees it; the Palco and the Pastor, the answer (DEZ-343)", () => {
    const lesson = (slides) => applyOp(emptyState(T0), "content.show", { kind: "text", title: "Aula", ref: { materialId: "m1" }, slides, stage: { notes: "Falar baixo", musician_notes: "Falar baixo", slide_notes: ["Ler Atos 9", ""] } }, T0);
    const reveal = (live) => applyOp(live, "content.reveal", {}, T0);
    const at = (live, teacher) => layoutContext({ live, now: T0, ...(teacher === undefined ? {} : { teacher }) });
    const lines = (ctx) => stageLines(ctx.current?.activity, ctx.step);
    const quiz = lesson([{ text: "Quem negou Jesus?", activity: { kind: "choice", options: ["João", "Pedro"], correct: 1 } }, { text: "Porque Deus amou", activity: { kind: "blanks", blanks: [1] } }]);
    assert.deepEqual(lines(at(quiz)), ["A) João", "B) Pedro"], "nobody answered yet");
    assert.deepEqual(lines(at(reveal(quiz))), ["A) João", "✓ B) Pedro"]);
    assert.deepEqual(lines(at(quiz, true)), ["A) João", "✓ B) Pedro"]);
    const tf = lesson([{ text: "Choveu 7 dias.", activity: { kind: "truefalse", correct: 1 } }]);
    assert.deepEqual(lines(at(tf)), []);
    assert.deepEqual(lines(at(reveal(tf))), ["Resposta: Falso"]);
    assert.deepEqual(lines(at(tf, true)), ["Resposta: Falso"]);
    // The words: Letra atual and Próximo slide, each at its own slide's step.
    const next = { type: "next", props: { show: "both" } };
    assert.equal(elementText(next, at(quiz)), "Porque ____ amou");
    assert.equal(elementText(next, at(quiz, true)), "Porque Deus amou");
    const words = applyOp(quiz, "content.goTo", { index: 1 }, T0);
    assert.equal(at(words).current.text, "Porque ____ amou");
    assert.equal(at(reveal(words)).current.text, "Porque Deus amou");
    assert.equal(at(words, true).current.text, "Porque Deus amou");
    // The teacher's notes are promised to the console and the Palco alone.
    const notes = { type: "notes", props: {} };
    assert.equal(elementText(notes, at(quiz)), "");
    assert.equal(elementText(notes, at(quiz, true)), "Falar baixo\nLer Atos 9");
    // The Projeção and the Monitor inside a drawing get the live state as it is.
    assert.equal(at(words).live, words);
    // A song is the same everywhere, its notes included.
    assert.deepEqual(at(song()), { ...at(song(), true), step: 0 });
});
test("Tela preta and the Logo cover a public screen's whole drawing, and the eye takes its text; the Palco keeps both", () => {
    for (const screen of ["black", "logo"]) {
        const live = applyOp(song(), "screen.set", { mode: screen }, T0);
        assert.equal(coversDrawing(live), true, screen);
        assert.equal(coversDrawing(live, { teacher: true }), false, "the musicians go on reading");
        assert.equal(coversDrawing(live, { ghost: true }), false, "the editor's canvas stays in sight");
    }
    assert.equal(coversDrawing(song()), false);
    assert.equal(coversDrawing(null), false);
    // A screen that only receives avisos is never covered (prefState).
    const covered = applyOp(song(), "screen.set", { mode: "black" }, T0);
    assert.equal(coversDrawing(prefState("/CommunicationProjection", covered, null)), false);
    assert.equal(coversDrawing(prefState("/LyricProjection", covered, null)), true);
    // Camadas' eye on Texto principal.
    const eye = applyOp(song(), "layers.hide", { layer: "content" }, T0);
    const says = (type, opts) => elementText(normalizeElement({ type }), layoutContext({ live: eye, now: T0, ...opts }));
    assert.equal(says("title"), "", "the church sees no text");
    assert.equal(says("title", { teacher: true }).split("\n")[0], song().content.title);
    assert.equal(layoutContext({ live: eye, now: T0 }).current, null);
});

test("a picture material's notes reach the Palco's Notas, and no public drawing (DEZ-340)", () => {
    const stage = stageFromMaterial({ id: "m1", type: "image", title: "Viagens de Paulo", image_url: "keryx-media://mapa.jpg", description: " Mostrar Antioquia " });
    assert.equal(stage.notes, "Mostrar Antioquia");
    const map = applyOp(emptyState(T0), stage.op, stage.args, T0);
    assert.equal(map.media.notes, "Mostrar Antioquia");
    const notes = FACTORY_LAYOUTS.find((l) => l.id === "factory:palco").elements.find((e) => e.type === "notes");
    const said = (live, opts) => { const ctx = layoutContext({ live, now: T0, ...opts }); return elementVisible(notes, ctx) ? elementText(notes, ctx) : null; };
    assert.equal(said(map, { teacher: true }), "Mostrar Antioquia");
    assert.equal(said(map), null);
    // Over a lesson or a song: the picture's own; with none, the one under it as before.
    const over = applyOp(song(), stage.op, stage.args, T0);
    assert.equal(said(over, { teacher: true }), "Mostrar Antioquia");
    assert.equal(said(over), "Intro 2x");
    const photo = applyOp(song(), "media.show", { kind: "image", url: "keryx-media://f.jpg" }, T0);
    assert.equal("notes" in photo.media, false);
    assert.equal(said(photo, { teacher: true }), "Intro 2x");
    // Put back from the history, and to the sound channel and back.
    assert.equal(restoreArgs({ layer: "media", data: map.media })[1].notes, "Mostrar Antioquia");
    const clip = stageFromMaterial({ id: "m2", type: "video", title: "Filme", video_url: "keryx-media://f.mp4", description: "Parar aos 2 min" });
    const eye = applyOp(applyOp(applyOp(emptyState(T0), clip.op, clip.args, T0), "media.toAudio", {}, T0), "audio.toMedia", {}, T0);
    assert.equal(eye.media.notes, "Parar aos 2 min");
    // A clip that takes the Palco whole: nothing written over it.
    const palco = FACTORY_LAYOUTS.find((l) => l.id === "factory:palco").elements;
    assert.equal(said(eye, { teacher: true, elements: palco }), "");
    assert.equal(said(eye, { teacher: true }), "Parar aos 2 min", "with the Palco's Vídeo switched off");
    assert.equal(streamCaption(map), null);
});
const song = (now = T0) => applyOp(emptyState(now), "content.show", {
    kind: "lyrics", title: "Grande é o Senhor", artist: "Adhemar", slides: [{ text: "Grande é o Senhor" }, { text: "e mui digno" }],
    stage: { song_key: "G", bpm: 72, chords: "G D Em C", musician_notes: "Intro 2x" },
}, now);

test("element types: every text type exists and the factory layouts are valid", () => {
    for (const id of TEXT_TYPES) assert.ok(ELEMENT_TYPES.some((t) => t.id === id), id);
    // Every type sits in one of the picker's groups.
    const groups = new Set(ELEMENT_GROUPS.map(([k]) => k));
    for (const t of ELEMENT_TYPES) assert.ok(groups.has(t.group), `${t.id} has a group`);
    // The text-look fields belong only to the elements that draw text:
    // Projeção, monitor, logo, imagem and progresso take none.
    for (const id of ["screen", "monitor", "progress", "logo", "image"]) assert.ok(!LOOK_TYPES.has(id), id);
    for (const id of [...TEXT_TYPES, "current", "chords", "next_items"]) assert.ok(LOOK_TYPES.has(id), id);
    assert.equal(FACTORY_LAYOUTS.length, 4);
    for (const l of FACTORY_LAYOUTS) {
        assert.ok(l.factory && l.id.startsWith("factory:"));
        assert.ok(l.elements.length >= (l.id === "factory:tela" ? 1 : 3));
        for (const e of l.elements) assert.ok(e.x + e.w <= 100 && e.y + e.h <= 100, `${l.id} ${e.type} fits`);
    }
});

test("normalizeElement: defaults from the type, clamps, unknown types dropped", () => {
    assert.equal(normalizeElement({ type: "nope" }), null);
    const e = normalizeElement({ type: "clock", x: 95, y: -4, w: 300, h: 1, size: 99, color: "red", when: "later", props: { seconds: "yes" } });
    assert.equal(e.w, 100); assert.equal(e.x, 0); assert.equal(e.y, 0); assert.equal(e.h, 2);
    assert.equal(e.size, 30); assert.equal(e.color, ""); assert.equal(e.when, "always");
    assert.equal(e.props.seconds, false);
    assert.ok(e.id.startsWith("el_"));
    const k = normalizeElement({ type: "song_key" });
    assert.equal(k.label, "Tom"); assert.equal(k.box, true); assert.equal(k.weight, "bold");
    const n = normalizeElement({ type: "next_items", props: { count: 99 } });
    assert.equal(n.props.count, 10);
});

test("hidden and opacity (Rodada C d2): kept, clamped, defaulted", () => {
    const d = normalizeElement({ type: "clock" });
    assert.equal(d.hidden, false); assert.equal(d.opacity, 1);
    const e = normalizeElement({ type: "clock", hidden: true, opacity: 0.4 });
    assert.equal(e.hidden, true); assert.equal(e.opacity, 0.4);
    assert.equal(normalizeElement({ type: "clock", opacity: 0 }).opacity, 0.1, "never invisible by opacity: the eye hides");
    assert.equal(normalizeElement({ type: "clock", opacity: 7 }).opacity, 1);
    // An old design round-trips untouched.
    assert.equal(normalizeElement({ type: "clock", hidden: "sim" }).hidden, false);
});

test("moveElement: dragged to a place in the stack; FONTS = the themes' eight", () => {
    const els = ["clock", "date", "text"].map((t) => normalizeElement({ type: t, id: `e_${t}` }));
    assert.deepEqual(moveElement(els, "e_clock", 2).map((e) => e.id), ["e_date", "e_text", "e_clock"]);
    assert.deepEqual(moveElement(els, "e_text", 0).map((e) => e.id), ["e_text", "e_clock", "e_date"]);
    assert.equal(moveElement(els, "e_date", 1), els, "same spot: untouched");
    assert.equal(moveElement(els, "nope", 0), els);
    assert.deepEqual(moveElement(els, "e_clock", 99).map((e) => e.id), ["e_date", "e_text", "e_clock"], "clamped to the end");
    assert.equal(FONTS.length, 8, "the same families every theme offers");
    for (const [id] of FONTS) assert.ok(normalizeElement({ type: "text", font: id }).font === id);
});

test("newElement lands centred on the spot, inside the canvas", () => {
    const e = newElement("title", { x: 98, y: 2 });
    assert.equal(e.x + e.w, 100); assert.equal(e.y, 0);
    assert.equal(newElement("zzz"), null);
});

test("normalizeLayout and duplicateLayout", () => {
    const l = normalizeLayout({ id: "r1", name: "  Palco banda  ", category: "x", elements: [{ type: "clock" }, { type: "bad" }], background: { color: "#ABCDEF", dim: 2 } });
    assert.equal(l.name, "Palco banda"); assert.equal(l.category, "palco"); assert.equal(l.elements.length, 1);
    assert.equal(l.background.color, "#abcdef"); assert.equal(l.background.dim, 0.95); assert.equal(l.background.song_image, true);
    const d = duplicateLayout(l);
    assert.equal(d.id, ""); assert.equal(d.name, "Palco banda (cópia)"); assert.notEqual(d.elements[0].id, l.elements[0].id);
    assert.equal(newLayout("pastor").category, "pastor");
});

test("findLayout and layoutChoices", () => {
    const rows = [{ id: "r2", name: "Zeta", category: "pastor", elements: [] }, { id: "r1", name: "Alfa", category: "palco", elements: [] }];
    assert.equal(findLayout("", rows), null);
    assert.equal(findLayout("factory:palco", rows).factory, true);
    assert.equal(findLayout("r2", rows).name, "Zeta");
    assert.equal(findLayout("gone", rows), null);
    assert.deepEqual(layoutChoices(rows).map((c) => c.id), ["", "factory:palco", "factory:pastor", "factory:projecao", "factory:tela", "r1", "r2"]);
});

test("the computer's clock put right: how long the item is up, and a clip sent after it (DEZ-317)", () => {
    // 65 s in, the clock goes back 10 min; the live state's times with it.
    const back = shift(song(), -600_000);
    const now = T0 + 65_000 - 600_000;
    assert.equal(layoutContext({ live: back, now }).elapsed, 65);
    const clip = applyOp(back, "video.show", { kind: "youtube", url: "https://youtu.be/abc", title: "Clipe" }, now);
    assert.equal(videoOnAir(clip)?.title, "Clipe", "it covers the song that went up before it");
});

test("layoutContext reads the live state", () => {
    const ctx = layoutContext({ live: song(), now: T0 + 65_000, upcoming: [{ id: "a" }], hasService: true });
    assert.equal(ctx.current.text, "Grande é o Senhor"); assert.equal(ctx.next.text, "e mui digno");
    assert.equal(ctx.elapsed, 65); assert.equal(ctx.running, null);
    assert.equal(ctx.song.song_key, "G"); assert.equal(ctx.caption.title, "Grande é o Senhor"); assert.equal(ctx.caption.pos, "1/2");
    const empty = layoutContext({ live: null, now: T0 });
    assert.equal(empty.content, null); assert.deepEqual(empty.slides, []); assert.equal(empty.caption.title, "");
});

test("elementVisible follows the rule", () => {
    const on = layoutContext({ live: song(), now: T0 });
    const off = layoutContext({ live: emptyState(T0), now: T0 });
    const tool = layoutContext({ live: applyOp(emptyState(T0), "tool.show", { mode: "timer", durationMs: 180_000 }, T0), now: T0 });
    const v = (when, ctx) => elementVisible({ when }, ctx);
    assert.ok(v("always", off) && v("always", on));
    assert.ok(v("content", on) && !v("content", off));
    assert.ok(v("tool", tool) && !v("tool", on));
    assert.ok(v("idle", off) && !v("idle", on) && !v("idle", tool));
});

test("elementText: each text type, and nothing to say is an empty string", () => {
    const ctx = layoutContext({ live: song(), now: T0 + 65_000, church: { name: "Comunidade", city: "Gerar" } });
    const txt = (type, props = {}, label) => elementText(normalizeElement({ type, props, label }), ctx);
    assert.match(txt("clock"), /^\d\d:\d\d$/);
    assert.match(txt("clock", { seconds: true }), /^\d\d:\d\d:\d\d$/);
    assert.match(txt("date"), /de outubro/);
    assert.equal(txt("title"), "Grande é o Senhor\nAdhemar");
    assert.equal(txt("title", { artist: false }), "Grande é o Senhor");
    assert.equal(txt("next"), "e mui digno");
    assert.equal(txt("song_key"), "G"); assert.equal(txt("bpm"), "72"); assert.equal(txt("song_time"), "1:05");
    assert.equal(txt("notes"), "Intro 2x");
    assert.equal(txt("church"), "Comunidade · Gerar");
    assert.equal(txt("air_title"), "Grande é o Senhor · 1/2");
    assert.equal(txt("air_for"), "1:05");
    assert.equal(txt("service_time"), "");
    assert.equal(txt("timer"), "");
    assert.equal(txt("text", { text: "Olá" }), "Olá");
    assert.equal(elementText(normalizeElement({ type: "monitor" }), ctx), undefined);
    const idle = layoutContext({ live: emptyState(T0), now: T0 });
    assert.equal(elementText(normalizeElement({ type: "title" }), idle), "");
    assert.equal(elementText(normalizeElement({ type: "air_title" }), idle), "");
});

test("elementText: the tool on air", () => {
    const at = (live) => layoutContext({ live, now: T0 + 1000 });
    const timer = applyOp(emptyState(T0), "tool.show", { mode: "timer", durationMs: 180_000 }, T0);
    assert.equal(elementText(normalizeElement({ type: "timer" }), at(timer)), "00:02:59");
    const free = applyOp(emptyState(T0), "tool.show", { mode: "freetext", text: "Silêncio" }, T0);
    assert.equal(elementText(normalizeElement({ type: "timer" }), at(free)), "Silêncio");
    const withSession = applyOp(emptyState(T0), "session.start", {}, T0);
    assert.equal(elementText(normalizeElement({ type: "service_time" }), layoutContext({ live: withSession, now: T0 + 3_725_000 })), "1:02:05");
});

test("elementItems", () => {
    const ctx = layoutContext({ live: null, now: T0, upcoming: [1, 2, 3, 4] });
    assert.deepEqual(elementItems(normalizeElement({ type: "next_items", props: { count: 2 } }), ctx), [1, 2]);
    assert.deepEqual(elementItems(normalizeElement({ type: "next_items", props: { count: 0 } }), ctx), [1]);
});

test("nothing to list: the end of the Setlist, an empty one, or one not known yet (DEZ-235)", () => {
    const says = (hasService) => noItemsText(layoutContext({ live: null, now: T0, hasService }));
    assert.equal(says(true), "Fim da setlist.");
    assert.equal(says(false), "A Setlist está vazia.");
    // No culto active and nothing sent: the console's shared Setlist, not known here.
    assert.equal(says(null), "A lista aparece quando o primeiro item for ao ar.");
    // Still being read, maybe with an item on air: no sentence that may be false.
    assert.equal(noItemsText(layoutContext({ live: null, now: T0 })), "");
});

test("snapRect: edges, centre and other elements", () => {
    const r = { x: 0.8, y: 44.5, w: 20, h: 10 };
    const { rect, guides } = snapRect(r, []);
    assert.equal(rect.x, 0); assert.equal(rect.y, 45, "the centre snaps to 50");
    assert.deepEqual(guides.map((g) => g.axis), ["x", "y"]);
    const near = snapRect({ x: 30.5, y: 10, w: 10, h: 10 }, [{ x: 40.1, y: 30, w: 10, h: 10 }]);
    assert.equal(near.rect.x + near.rect.w, 40.1, "the right edge meets the other's left edge");
    assert.equal(snapRect({ x: 20, y: 20, w: 10, h: 10 }, []).guides.length, 0);
    const rs = snapRect({ x: 10, y: 10, w: 39.5, h: 10 }, [], { resize: "e" });
    assert.equal(rs.rect.w, 40, "resizing snaps the dragged edge to the centre");
    assert.equal(rs.rect.x, 10);
});

test("resizeRect and moveRect keep the element inside and never too small", () => {
    assert.deepEqual(resizeRect({ x: 10, y: 10, w: 20, h: 20 }, "se", 5, -3), { x: 10, y: 10, w: 25, h: 17 });
    assert.deepEqual(resizeRect({ x: 10, y: 10, w: 20, h: 20 }, "nw", -20, 50), { x: 0, y: 28, w: 30, h: 2 });
    assert.deepEqual(resizeRect({ x: 90, y: 0, w: 10, h: 10 }, "e", 40, 0), { x: 90, y: 0, w: 10, h: 10 });
    assert.deepEqual(moveRect({ x: 90, y: 90, w: 20, h: 20 }, 50, 50), { x: 80, y: 80, w: 20, h: 20 });
});

test("reorderElement", () => {
    const els = [{ id: "a" }, { id: "b" }, { id: "c" }];
    assert.deepEqual(reorderElement(els, "a", 1).map((e) => e.id), ["b", "a", "c"]);
    assert.equal(reorderElement(els, "a", -1), els);
    assert.equal(reorderElement(els, "zz", 1), els);
});

test("formatSpan", () => {
    assert.equal(formatSpan(5), "0:05"); assert.equal(formatSpan(3600), "1:00:00");
});

test("elementState tells the editor's three ghosts apart (Rodada G2)", () => {
    const on = layoutContext({ live: song(), now: T0 });
    const off = layoutContext({ live: emptyState(T0), now: T0 });
    const tool = layoutContext({ live: applyOp(emptyState(T0), "tool.show", { mode: "timer", durationMs: 180_000 }, T0), now: T0 });
    const st = (props, ctx) => elementState(normalizeElement(props), ctx);
    // The Palco's big Hora and "Aguardando projeção": ghosts by their rule
    // with a song on air, drawn with nothing on air.
    const palco = FACTORY_LAYOUTS.find((l) => l.id === "factory:palco");
    const idle = palco.elements.filter((e) => e.when === "idle" || e.when === "blank");
    assert.equal(idle.length, 3, "the Hora, Aguardando projeção and what is on air in its place");
    for (const e of idle) { assert.equal(elementState(e, on), "rule"); assert.equal(elementState(e, off), e.type === "air_title" ? "empty" : "shown"); assert.equal(elementState(e, tool), "rule"); }
    // The eye wins over everything.
    assert.equal(st({ type: "clock", hidden: true }, off), "off");
    assert.equal(st({ type: "clock", when: "idle", hidden: true }, on), "off");
    // No data: a Cifra with nothing on air, a timer element with no tool.
    assert.equal(st({ type: "chords" }, off), "rule", "the Cifra appears only with something on air");
    assert.equal(st({ type: "chords", when: "always" }, off), "empty");
    assert.equal(st({ type: "chords" }, on), "shown");
    assert.equal(st({ type: "timer", when: "always" }, on), "empty");
    assert.equal(st({ type: "timer" }, tool), "shown");
    assert.equal(st({ type: "timer" }, on), "rule");
    assert.equal(st({ type: "logo" }, off), "empty");
    assert.equal(elementState(normalizeElement({ type: "logo" }), off, { logoUrl: "x" }), "shown");
    // The list's chip: the Aparece select's words, none for Sempre.
    assert.equal(whenLabel("always"), "");
    assert.equal(whenLabel("idle"), "Sem letra nem timer");
    assert.equal(whenLabel("blank"), "Com a tela vazia");
    assert.equal(whenLabel("tool"), "Com relógio ou timer no ar");
    assert.equal(whenLabel("tool_only"), "Com relógio ou timer, sem letra");
    for (const id of WHEN_IDS) assert.ok(id === "always" || whenLabel(id), id);
    assert.equal(WHEN.length, WHEN_IDS.length);
    assert.equal(whenLabel("content"), "Com algo no ar");
    // The tooltip says the cause and the way out.
    const hora = idle.find((e) => e.type === "clock");
    assert.equal(ghostReason(hora, "rule"), "Fora deste estado: aparece só sem letra nem timer. Um clique no contorno mostra a tela em “Sem nada no ar”, ou troque Aparece para Sempre.");
    assert.match(ghostReason({ when: "tool" }, "rule"), /com relógio ou timer no ar\. Um clique no contorno mostra a tela em “Timer”/);
    assert.match(ghostReason({ when: "content" }, "rule"), /mostra a tela em “Exemplo \(letra\)”/);
    assert.match(ghostReason(hora, "off"), /olho/);
    assert.match(ghostReason(hora, "empty"), /Sem nada para mostrar/);
    assert.equal(ghostReason(hora, "shown"), "");
});

test("elementHasContent: empty elements draw nothing", () => {
    const on = layoutContext({ live: song(), now: T0 });
    const off = layoutContext({ live: emptyState(T0), now: T0 });
    const has = (type, ctx, props = {}, extra) => elementHasContent(normalizeElement({ type, props }), ctx, extra);
    assert.ok(has("chords", on) && !has("chords", off));
    assert.ok(has("progress", on) && !has("progress", off));
    assert.ok(has("current", on) && !has("current", off));
    assert.ok(has("title", on) && !has("title", off));
    assert.ok(has("logo", off, {}, { logoUrl: "x" }) && !has("logo", off));
    assert.ok(has("image", off, { url: "http://x" }) && !has("image", off));
    assert.ok(has("next_items", off) && has("monitor", off));
    // A presentation's next page has no text, but its picture draws (Rodada F3).
    const pres = layoutContext({ live: applyOp(emptyState(T0), "content.show", { kind: "presentation", title: "Missões", slides: [{ image_url: "keryx-media://p1.jpg", label: "Página 1" }, { image_url: "keryx-media://p2.jpg", label: "Página 2" }] }, T0), now: T0 });
    assert.ok(has("next", pres) && has("current", pres));
    assert.equal(slidePage(pres.next), "keryx-media://p2.jpg");
    assert.equal(slidePage(on.current), "", "a song's slide is text");
});

test("each screen starts in the Editor from its page as it draws itself (Rodada E3)", () => {
    assert.equal(seedLayoutId("/StageView"), "factory:palco");
    assert.equal(seedLayoutId("/PastorView"), "factory:pastor");
    assert.equal(seedLayoutId("/Projection"), "factory:projecao");
    // Letras, Vídeo and Comunicação: their view full screen, no clock or
    // timer their views never show.
    for (const path of ["/LyricProjection", "/VideoProjection", "/CommunicationProjection"]) {
        const seed = findLayout(seedLayoutId(path));
        assert.deepEqual(seed.elements.map((e) => [e.type, e.x, e.y, e.w, e.h]), [["screen", 0, 0, 100, 100]], path);
        assert.ok(!layoutHasTimer(seed));
    }
});

test("layoutHasTimer and the screen element", () => {
    assert.ok(layoutHasTimer(findLayout("factory:projecao")));
    assert.ok(!layoutHasTimer(findLayout("factory:pastor")));
    assert.ok(!layoutHasTimer(findLayout("factory:palco")), "over a song the Palco's is not drawn: a Projeção put there keeps the timer");
    assert.ok(elementHasContent(normalizeElement({ type: "screen" }), layoutContext({ live: null, now: T0 })));
});

test("a design counts time only with a clock, the date, a timer or a span", async () => {
    const { layoutCountsTime } = await import("./layouts.js");
    assert.equal(layoutCountsTime({ elements: [{ type: "lyrics" }, { type: "title" }] }), false);
    for (const type of ["clock", "date", "timer", "service_time", "air_for", "song_time"]) assert.equal(layoutCountsTime({ elements: [{ type: "lyrics" }, { type }] }), true, type);
    assert.equal(layoutCountsTime(null), false);
});

test("an output is drawn again every second only while something on it counts (PERF-009)", async () => {
    const { layoutTicks } = await import("./layouts.js");
    const song = (follow) => ({ content: { kind: "lyrics", slides: [], follow } });
    const plain = { elements: [{ type: "screen" }, { type: "title" }] }, dots = { elements: [{ type: "current" }, { type: "progress" }] };
    assert.equal(layoutTicks(plain, song(null), null), false, "a song on a design with no time in it");
    assert.equal(layoutTicks({ elements: [{ type: "clock" }] }, null, null), true);
    assert.equal(layoutTicks(plain, song(null), { text: "Termine", at: 1 }), true, "a Mensagem ao palco counts down");
    // The dots fill only while the lyrics follow a time.
    assert.equal(layoutTicks(dots, song(null), null), false);
    assert.equal(layoutTicks(dots, song({ source: "video" }), null), true);
    assert.equal(layoutTicks(dots, song({ source: "video", paused: true }), null), false);
    assert.equal(layoutTicks(plain, song({ source: "video" }), null), false);
    const renderer = readFileSync(new URL("../components/screen/LayoutRenderer.jsx", import.meta.url), "utf8");
    assert.match(renderer, /useLiveNow\(1000, givenNow === undefined && layoutTicks\(layout, live, stage\)\)/);
    assert.doesNotMatch(renderer, /<ScreenRenderer [^>]*now=\{ctx\.now\}/, "a clock that stands still would hold the screen's own timers");
    // The public pages keep no clock of their own: what counts on them ticks by itself (ScreenRenderer, LayoutRenderer).
    for (const page of ["Projection", "LyricProjection", "VideoProjection", "CommunicationProjection"]) {
        assert.doesNotMatch(readFileSync(new URL(`../pages/${page}.jsx`, import.meta.url), "utf8"), /useLiveNow|now=\{/, page);
    }
});

// ---- One drawing per screen: the Palco's factory design (owner 2026-11-12) ----

test("factory:palco: two bands, the chips inline, only notes and the Cifra in a box, stable ids", () => {
    const palco = FACTORY_LAYOUTS.find((l) => l.id === "factory:palco");
    const ids = palco.elements.map((e) => e.id);
    assert.equal(new Set(ids).size, ids.length, "unique ids");
    const bands = palco.elements.filter((e) => e.type === "band");
    assert.equal(bands.length, 2);
    assert.ok(bands.some((b) => b.y === 0 && b.w === 100), "the strip on top");
    assert.ok(bands.some((b) => b.y + b.h >= 99.5 && b.w === 100), "the bar at the bottom");
    assert.deepEqual(palco.elements.filter((e) => e.box).map((e) => e.type).sort(), ["chords", "notes"]);
    for (const id of ["palco_title", "palco_key", "palco_bpm", "palco_next"]) assert.equal(palco.elements.find((e) => e.id === id).inline, true, id);
    assert.equal(palco.elements.find((e) => e.id === "palco_current").grow, true);
    // Every switch names ids that exist.
    for (const list of Object.values(PALCO_PARTS)) for (const id of list) assert.ok(ids.includes(id), id);
});

test("normalizeElement: inline, grow and the Próximo's show default off/both; an old save reads the same", () => {
    const old = normalizeElement({ type: "next", x: 3, y: 86, w: 80, h: 10, box: true });
    assert.equal(old.inline, false); assert.equal(old.grow, false); assert.equal(old.props.show, "both");
    assert.equal(normalizeElement({ type: "next", props: { show: "nope" } }).props.show, "both");
    assert.equal(normalizeElement({ type: "next", props: { show: "page" } }).props.show, "page");
    assert.deepEqual(NEXT_SHOWS.map(([k]) => k), ["both", "text", "page"]);
});

test("the introduction: no slide on air, slide 1 next, the part says Introdução", () => {
    const live = song();
    const ctx = layoutContext({ live: { ...live, content: { ...live.content, intro: true } }, now: T0 });
    assert.equal(ctx.intro, true);
    assert.equal(ctx.current.label, "Introdução");
    assert.equal(ctx.next.text, "Grande é o Senhor");
    assert.equal(elementText(normalizeElement({ type: "part" }), ctx), "Introdução");
});

test("part, next inline and its show, notes with the slide's own note", () => {
    const live = applyOp(emptyState(T0), "content.show", {
        kind: "lyrics", title: "X", slides: [{ text: "a", label: "Refrão" }, { text: "b\nc" }],
        stage: { musician_notes: "Intro 2x", slide_notes: ["só violão"] },
    }, T0);
    const ctx = layoutContext({ live, now: T0 });
    assert.equal(elementText(normalizeElement({ type: "part" }), ctx), "Refrão");
    assert.equal(elementText(normalizeElement({ type: "next", inline: true }), ctx), "b / c");
    assert.equal(elementText(normalizeElement({ type: "next" }), ctx), "b\nc");
    assert.equal(elementText(normalizeElement({ type: "next", props: { show: "page" } }), ctx), "");
    assert.equal(elementText(normalizeElement({ type: "notes" }), ctx), "Intro 2x\nsó violão");
    assert.equal(oneLine(" a \n\n b "), "a / b");
});

test("a blank slide: the Palco's Próximo says the part's name, and so do the slide and its chip (owner 2026-12-26)", () => {
    const live = applyOp(emptyState(T0), "content.show", { kind: "lyrics", title: "Canção", slides: [{ text: "a\nb", label: "Refrão" }, { text: "", label: "Instrumental" }, { text: "c" }] }, T0);
    const next = normalizeElement({ type: "next", inline: true, props: { show: "text" } });
    const before = layoutContext({ live, now: T0 });
    assert.equal(elementText(next, before), "Instrumental");
    assert.equal(elementHasContent(next, before), true, "the bar is drawn");
    assert.equal(elementText(normalizeElement({ type: "next", props: { show: "page" } }), before), "");
    const on = layoutContext({ live: applyOp(live, "content.goTo", { index: 1 }, T0 + 1), now: T0 + 1 });
    assert.equal(elementText(normalizeElement({ type: "part" }), on), "Instrumental");
    assert.equal(elementText(next, on), "c");
    // A song that begins with one: in the introduction it is the Próximo.
    const begins = applyOp(emptyState(T0), "content.show", { kind: "lyrics", title: "Canção", slides: [{ text: "", label: "Introdução" }, { text: "a" }], introMode: "blank" }, T0);
    assert.equal(elementText(next, layoutContext({ live: begins, now: T0 })), "Introdução");
});

test("a presentation: the part counts pages, the labels change, Próximo shows the page or not", () => {
    const live = applyOp(emptyState(T0), "content.show", { kind: "presentation", title: "Slides", slides: [{ image_url: "/p1.png" }, { image_url: "/p2.png" }] }, T0);
    const ctx = layoutContext({ live, now: T0 });
    assert.equal(elementText(normalizeElement({ type: "part" }), ctx), "1/2");
    assert.equal(elementLabel(normalizeElement({ type: "part" }), ctx), "Página");
    assert.equal(elementLabel(normalizeElement({ type: "song_time" }), ctx), "No ar");
    assert.equal(elementLabel(normalizeElement({ type: "song_time", label: "Meu" }), ctx), "Meu");
    assert.equal(elementHasContent(normalizeElement({ type: "next", props: { show: "text" } }), ctx), false);
    assert.equal(elementHasContent(normalizeElement({ type: "next", props: { show: "page" } }), ctx), true);
});

test("a band is drawn only while it carries something shown", () => {
    const band = normalizeElement({ id: "b", type: "band", x: 0, y: 88, w: 100, h: 12 });
    const next = normalizeElement({ id: "n", type: "next", x: 3, y: 89, w: 80, h: 10 });
    const elements = [band, next];
    const on = layoutContext({ live: song(), now: T0 });
    const last = layoutContext({ live: applyOp(song(), "content.goTo", { index: 1 }, T0), now: T0 });
    assert.equal(elementState(band, on, { elements }), "shown");
    assert.equal(elementState(band, last, { elements }), "empty", "no next slide: the bar goes");
    assert.equal(elementState(band, on, { elements: [band, { ...next, hidden: true }] }), "empty");
});

test("grownRect: the lyrics take the room of neighbours not drawn, never past one drawn", () => {
    const cur = normalizeElement({ id: "c", type: "current", x: 3, y: 18, w: 61, h: 69, grow: true });
    const chords = normalizeElement({ id: "k", type: "chords", x: 66, y: 18, w: 31, h: 69 });
    const shown = (ids) => (o) => ids.includes(o.id);
    assert.deepEqual(grownRect(cur, [cur, chords], shown(["c", "k"])), { x: 3, y: 18, w: 61, h: 69 });
    assert.deepEqual(grownRect(cur, [cur, chords], shown(["c"])), { x: 3, y: 18, w: 94, h: 69 }, "up to the chords' far edge");
    const notes = normalizeElement({ id: "n", type: "notes", x: 3, y: 11.5, w: 94, h: 6 });
    assert.deepEqual(grownRect(cur, [cur, notes], shown(["c"])), { x: 3, y: 11.5, w: 61, h: 75.5 }, "up over the notes");
    assert.deepEqual(grownRect({ ...cur, grow: false }, [cur, chords], shown(["c"])), { x: 3, y: 18, w: 61, h: 69 });
});

test("grownRect: never into a drawn neighbour beyond an empty one (the Palco's strip, owner 2026-11-12)", () => {
    const cur = normalizeElement({ id: "c", type: "current", x: 3, y: 18, w: 61, h: 69, grow: true });
    const notes = normalizeElement({ id: "n", type: "notes", x: 3, y: 11.5, w: 94, h: 6 });
    const title = normalizeElement({ id: "t", type: "title", x: 3, y: 1, w: 40, h: 8 });
    const strip = normalizeElement({ id: "s", type: "band", x: 0, y: 0, w: 100, h: 10 });
    const shown = (ids) => (o) => ids.includes(o.id);
    // The notes empty, the title drawn above them: up to the notes, never 8,5 %.
    assert.deepEqual(grownRect(cur, [strip, title, notes, cur], shown(["c", "t", "s"])), { x: 3, y: 11.5, w: 61, h: 75.5 });
    // An empty element inside a drawn band: the band stops it where it is.
    const far = normalizeElement({ id: "n2", type: "notes", x: 3, y: 2, w: 94, h: 6 });
    assert.deepEqual(grownRect(cur, [strip, far, cur], shown(["c", "s"])), { x: 3, y: 18, w: 61, h: 69 });
    // The whole Palco on air with no notes, no chords, no next page: inside its bands.
    const palco = FACTORY_LAYOUTS.find((l) => l.id === "factory:palco");
    const pc = palco.elements.find((e) => e.id === "palco_current");
    const off = new Set(["palco_notes", "palco_chords", "palco_next_page"]);
    const r = grownRect(pc, palco.elements, (o) => !off.has(o.id));
    const top = palco.elements.find((e) => e.id === "palco_strip"), bar = palco.elements.find((e) => e.id === "palco_bar");
    assert.ok(r.y >= top.y + top.h, `top ${r.y} under the strip`);
    assert.ok(r.y + r.h <= bar.y, `bottom ${r.y + r.h} over the bar`);
    assert.ok(r.x + r.w > pc.x + pc.w, "still takes the chords' room");
});

test("alertDock: the Aviso rápido sits beside the band on its side and the nearest elements make room", () => {
    const palco = FACTORY_LAYOUTS.find((l) => l.id === "factory:palco");
    const all = () => true;
    const low = alertDock(palco.elements, "bottom", all);
    assert.equal(low.top, 0); assert.ok(low.bottom >= 10 && low.bottom <= 12);
    assert.ok(low.cut.includes("palco_current"));
    const high = alertDock(palco.elements, "top", all);
    assert.equal(high.bottom, 0); assert.equal(high.top, 10);
    assert.deepEqual(alertDock([normalizeElement({ type: "current" })], "top"), { top: 0, bottom: 0, cut: [] }, "no band: the whole screen");
});

test("factory:pastor: a strip, the monitor 16:9, the next items, stable ids", () => {
    const pastor = FACTORY_LAYOUTS.find((l) => l.id === "factory:pastor");
    const ids = pastor.elements.map((e) => e.id);
    assert.equal(new Set(ids).size, ids.length);
    assert.ok(pastor.elements.some((e) => e.type === "band" && e.y === 0 && e.w === 100));
    assert.ok(pastor.elements.every((e) => !e.box), "no cards");
    const mon = pastor.elements.find((e) => e.id === "pastor_monitor");
    assert.equal(mon.w, mon.h, "on a 16:9 screen, equal % keep the monitor 16:9");
    assert.deepEqual(mon.props, { chords: false, labels: false, annotations: false, video: false });
});

test("progress: the context carries how far the slide is through its time; the Palco's bar is a line (2026-11-14)", () => {
    const marked = { title: "Canção", slides: [{ text: "um", start: 8 }, { text: "dois", start: 20 }, { text: "três", start: 50 }], follow: { source: "clock" } };
    let live = applyOp(emptyState(T0), "content.show", marked, T0);
    assert.equal(layoutContext({ live, now: T0 }).progress, null, "the clock has not started: nothing says");
    live = applyOp(live, "content.follow", { action: "start" }, T0);
    live = applyOp(live, "content.goTo", { index: 0, auto: true }, T0 + 8_000);
    const p = layoutContext({ live, now: T0 + 14_000 }).progress;
    assert.ok(p && p.frac > 0 && p.frac < 1 && p.left === 6, "slide 1 runs 8 to 20: 6 s left at 14 s");
    const palco = FACTORY_LAYOUTS.find((l) => l.id === "factory:palco").elements.find((e) => e.type === "progress");
    assert.equal(palco.props.line, true);
    assert.equal(normalizeElement({ type: "progress" }).props.line, false, "the Pastor's and old designs keep the row");
});

test("a video on air takes the lyrics' place on the Palco (owner 2026-11-15, V1–V3 = A)", () => {
    const palco = FACTORY_LAYOUTS.find((l) => l.id === "factory:palco");
    const vid = palco.elements.find((e) => e.id === "palco_video");
    assert.equal(vid.type, "screen");
    assert.equal(vid.when, "video");
    const song = { title: "Canção", slides: [{ text: "um" }, { text: "dois" }], stage: { song_key: "G", chords: "G D" } };
    let live = applyOp(emptyState(T0), "content.show", song, T0);
    live = applyOp(live, "media.show", { kind: "youtube", url: "https://youtu.be/abc", title: "Santo" }, T0);
    const upcoming = [{ id: "a", title: "Avisos da semana", type: "ANNOUNCEMENT" }];
    const ctx = layoutContext({ live, now: T0 + 84_000, upcoming, elements: palco.elements });
    assert.ok(ctx.videoTakes);
    assert.equal(elementText(palco.elements.find((e) => e.id === "palco_title"), ctx), "Santo");
    assert.equal(elementText(palco.elements.find((e) => e.id === "palco_next"), ctx), "Avisos da semana", "the Setlist's next item");
    assert.equal(elementText(palco.elements.find((e) => e.id === "palco_song_time"), ctx), "1:24");
    assert.equal(elementLabel(palco.elements.find((e) => e.id === "palco_song_time"), ctx), "No vídeo");
    const state = (id) => elementState(palco.elements.find((e) => e.id === id), ctx, { elements: palco.elements });
    assert.equal(state("palco_video"), "shown");
    assert.notEqual(state("palco_current"), "shown", "the lyrics give way");
    assert.notEqual(state("palco_chords"), "shown");
    assert.notEqual(state("palco_key"), "shown");
    assert.equal(state("palco_strip"), "shown");
    // Without a video element (switched off, or another drawing): as before.
    const off = palco.elements.map((e) => (e.id === "palco_video" ? { ...e, hidden: true } : e));
    const before = layoutContext({ live, now: T0, upcoming, elements: off });
    assert.ok(!before.videoTakes && before.video);
    assert.equal(before.content.title, "Canção");
    // An image over the lyrics is not a video.
    const img = applyOp(applyOp(emptyState(T0), "content.show", song, T0), "media.show", { kind: "image", url: "keryx-media://a.jpg" }, T0);
    assert.equal(videoOnAir(img), null);
    // Only a video, no lyrics: the idle clock gives way too.
    const only = applyOp(emptyState(T0), "media.show", { kind: "video", url: "keryx-media://v.mp4" }, T0);
    const octx = layoutContext({ live: only, now: T0, upcoming, elements: palco.elements });
    const idle = palco.elements.find((e) => e.when === "idle");
    assert.equal(elementState(idle, octx, { elements: palco.elements }), "rule");
    assert.equal(octx.song.title, "Vídeo");
    // The video channel (a YouTube link from the console, owner 2026-11-16):
    // alone, it is the video on air.
    const yt = applyOp(emptyState(T0), "video.show", { kind: "youtube", url: "https://youtu.be/abc", title: "Lyric video" }, T0);
    assert.equal(videoOnAir(yt)?.title, "Lyric video");
    // Sent after the song on air: it takes the lyrics' place.
    const sung = applyOp(emptyState(T0), "content.show", song, T0);
    const over = applyOp(sung, "video.show", { kind: "youtube", url: "https://youtu.be/abc" }, T0 + 5000);
    assert.equal(videoOnAir(over)?.url, "https://youtu.be/abc");
    // A song sent with its own clip (the clip first, then the lyrics): the lyrics stay.
    const clip = applyOp(applyOp(emptyState(T0), "video.show", { kind: "video", url: "keryx-media://clip.mp4" }, T0), "content.show", song, T0);
    assert.equal(videoOnAir(clip), null);
    // Something covering the projector (Tela preta, a timer): no video.
    assert.equal(videoOnAir(applyOp(yt, "screen.set", { mode: "black" }, T0)), null);
});

test("a Faixa's and a Caixa's fill, corners and border (owner 2026-12-16, E6 = A)", async () => {
    const { fillLook, FILL_CLEAR } = await import("./layouts.js");
    const band = normalizeElement({ type: "band" });
    assert.equal(band.fill, "");
    assert.equal(band.fill_clear, "");
    assert.equal(band.corners, "");
    assert.equal(band.border, true);
    // Nothing chosen: the stylesheet's, as before.
    assert.equal(fillLook(band), null);
    // A colour of before stays solid; a new one takes the Faixa's transparency.
    assert.equal(fillLook({ ...band, color: "#112233" }).background, "color-mix(in srgb, #112233 100%, transparent)");
    assert.equal(fillLook({ ...band, fill: "#112233" }).background, `color-mix(in srgb, #112233 ${Math.round((1 - FILL_CLEAR.band) * 100)}%, transparent)`);
    assert.equal(fillLook({ ...band, fill_clear: 0.5 }).background, "color-mix(in srgb, var(--bg-1) 50%, transparent)");
    const tom = normalizeElement({ type: "song_key" });
    assert.equal(tom.box, true);
    assert.equal(fillLook(tom), null);
    assert.deepEqual(fillLook({ ...tom, corners: "none", border: false }), { borderRadius: "0", boxShadow: "none" });
    assert.equal(fillLook({ ...tom, fill: "#ff0000" }).background, "color-mix(in srgb, #ff0000 85%, transparent)");
    // No box: nothing to fill.
    assert.equal(fillLook({ ...tom, box: false, fill: "#ff0000" }), null);
    // Checked on the way in.
    const odd = normalizeElement({ type: "song_key", fill: "red", fill_clear: 3, corners: "xl", border: "no" });
    assert.deepEqual([odd.fill, odd.fill_clear, odd.corners, odd.border], ["", 0.9, "", true]);
});

test("a picture's fit, the lyrics' and the monitor's annotations are kept (E6 = A)", () => {
    assert.equal(normalizeElement({ type: "image" }).props.fit, "cover");
    assert.equal(normalizeElement({ type: "image", props: { fit: "contain" } }).props.fit, "contain");
    assert.equal(normalizeElement({ type: "image", props: { fit: "stretch" } }).props.fit, "cover");
    assert.equal(normalizeElement({ type: "current" }).props.annotations, true);
    assert.equal(normalizeElement({ type: "current", props: { annotations: false } }).props.annotations, false);
    const mon = normalizeElement({ type: "monitor", props: { annotations: true, video: true } });
    assert.deepEqual(mon.props, { chords: false, labels: false, annotations: true, video: true });
});
