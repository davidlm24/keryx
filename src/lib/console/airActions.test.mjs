import test from "node:test";
import assert from "node:assert/strict";
import { AIR_ACTIONS, airTip, airDoes, airShortcut, END_GOES, END_STAYS, endTip, coveredStep, stepArgs, alertCovered } from "./airActions.js";
import { applyOp, emptyState } from "../../../shared/live-state.mjs";
import { soundPlan } from "../soundPlan.js";
import { normalizePref } from "../outputPrefs.js";

const T0 = 1_000_000;
const run = (ops, state = emptyState(T0)) => ops.reduce((s, [op, args, now = T0]) => applyOp(s, op, args, now), state);
// Everything on air at once: lyrics, a picture, a video on the video channel,
// music, a timer, a Fundo, an overlay and the Aviso rápido.
const full = () => run([
    ["background.set", { kind: "color", value: "#101820" }],
    ["content.show", { title: "Hino", slides: [{ text: "um" }, { text: "dois" }] }],
    ["media.show", { kind: "image", url: "https://x/a.jpg" }, T0 + 1],
    ["video.show", { kind: "video", url: "keryx-media://v.mp4" }, T0 + 2],
    ["audio.show", { url: "keryx-media://m.mp3", title: "Ofertório" }, T0 + 3],
    ["communication.show", { item: { type: "announcement", text: "Bem-vindos" } }, T0 + 4],
    ["tool.show", { mode: "clock" }, T0 + 5],
    ["overlays.set", { overlays: [{ id: "1", type: "text", content: "x", enabled: true }] }, T0 + 6],
    ["alert.show", { message: "Carro com farol aceso", type: "message" }, T0 + 7],
]);
const has = (s, k) => (Array.isArray(s[k]) ? s[k].length > 0 : Boolean(s[k]));

test("the air the test builds has every layer", () => {
    const s = full();
    // A timer takes an aviso's place (and an aviso a timer's): the timer is the one on air here.
    for (const k of ["content", "media", "video", "audio", "tool", "background", "overlays", "alert"]) assert.ok(has(s, k), k);
    const notice = applyOp(s, "communication.show", { item: { type: "announcement", text: "Bem-vindos" } }, T0 + 9);
    assert.ok(notice.communication);
    assert.equal(applyOp(notice, "text.clear", {}, T0 + 10).communication, null, "Limpar takes an aviso too");
});

test("each command takes off what it says and leaves what it says (the live state's own ops)", () => {
    for (const [id, a] of Object.entries(AIR_ACTIONS)) {
        const before = full();
        const after = applyOp(before, a.op, a.args, T0 + 100);
        for (const k of a.takes) assert.equal(has(after, k), false, `${id} takes ${k}`);
        for (const k of a.keeps) assert.deepEqual(after[k], before[k], `${id} leaves ${k}`);
    }
});

test("Tela preta and Logo cover the screens; the item stays on air under them", () => {
    assert.equal(applyOp(full(), "screen.set", { mode: "black" }, T0 + 100).screen, "black");
    assert.equal(applyOp(full(), "screen.set", { mode: "logo" }, T0 + 100).screen, "logo");
});

// DEZ-390: sent before the culto over the Logo, "Carro com o farol aceso" was
// said to be on air, nobody saw it, and it came up over the first song. Over
// the Logo it shows now (owner 2026-12-27); under Tela preta it waits.
test("an Aviso rápido under Tela preta: whoever sent it hears that it waits; over the Logo it shows", () => {
    const sent = (mode) => run([["screen.set", { mode }], ["alert.show", { message: "Carro com farol aceso", type: "message" }, T0 + 1]]);
    assert.equal(alertCovered(sent("show")), null);
    assert.equal(alertCovered(null), null);
    assert.equal(alertCovered(sent("logo")), null);
    const black = alertCovered(sent("black"));
    assert.deepEqual([black.by, black.when, black.off], ["black", "quando a tela preta sair", "Tirar a tela preta"]);
    assert.equal(black.say, "As telas mostram a tela preta: o aviso aparece quando ela sair.");
});

test("\"o som continua por baixo\": what the sound engine plays is the same under both", () => {
    const on = run([
        ["media.show", { kind: "video", url: "keryx-media://m.mp4" }],
        ["video.show", { kind: "video", url: "keryx-media://v.mp4" }],
        ["audio.show", { url: "keryx-media://a.mp3" }],
    ]);
    for (const id of ["black", "logo"]) {
        const plan = soundPlan(applyOp(on, AIR_ACTIONS[id].op, AIR_ACTIONS[id].args, T0 + 100), T0 + 100);
        for (const k of ["media", "video", "audio"]) assert.equal(plan[k]?.url, on[k].url, `${id}: ${k}`);
    }
});

test("Encerrar leaves a Fundo on the screens and a fundo musical playing; the cover goes", () => {
    const covered = applyOp(full(), "screen.set", { mode: "black" }, T0 + 50);
    const end = applyOp(covered, "clear", {}, T0 + 100);
    assert.ok(end.background, "the Fundo stays (or the papel de parede comes back)");
    assert.equal(end.screen, "show");
    const bed = run([["audio.show", { url: "keryx-media://b.mp3", bed: true }, T0 + 8]], full());
    assert.equal(applyOp(bed, "clear", {}, T0 + 100).audio?.bed, true);
});

test("Parar is the layer the player controls: the video channel and the audio channel too", () => {
    assert.equal(applyOp(full(), "video.clear", {}, T0 + 100).video, null);
    assert.equal(applyOp(full(), "audio.clear", {}, T0 + 100).audio, null);
    assert.ok(applyOp(full(), "video.clear", {}, T0 + 100).content, "the lyrics stay");
});

test("the words: a tooltip with the key, a menu's line, the shortcut list", () => {
    assert.equal(airTip("black", "B"), "Tela preta · B · cobre as telas; o que está no ar e o som continuam por baixo");
    assert.equal(airTip("clear", ""), "Limpar texto · tira a letra, o timer e o aviso; o fundo, a mídia e o som ficam");
    assert.equal(airTip("stop"), "Parar · tira o vídeo ou o áudio e o som dele; a letra fica");
    assert.equal(airTip("nope"), "");
    assert.equal(airDoes("logo"), "Cobre as telas com o logo; o que está no ar e o som continuam por baixo");
    assert.equal(airShortcut("black"), "Tela preta: cobre as telas; o que está no ar continua por baixo");
    assert.match(END_GOES, /saem agora/);
    assert.match(END_STAYS, /ficam/);
    assert.match(endTip(), /Esc encerra na hora, com Desfazer/);
    assert.match(endTip("ask"), /Esc pergunta também/);
    assert.match(endTip("off"), /Esc não encerra/);
    for (const a of Object.values(AIR_ACTIONS)) assert.ok(a.does.length <= 90, `${a.label}: a tooltip is one line`);
});

// UX-012 (owner 2026-12-22, mark 32 = A): with something over the slides the
// arrows stop, and this is what the console and the phone say. The live state
// refuses the step itself (walkable), so what is said and what holds agree.
test("the arrows under something: what is over the slides, and what to take off", () => {
    const song = ["content.show", { kind: "lyrics", slides: [{ text: "um" }, { text: "dois" }] }];
    const refused = (s) => { try { applyOp(s, "content.next", {}, T0 + 20); return false; } catch { return true; } };
    const said = (...ops) => { const s = run(ops); const say = coveredStep(s); assert.equal(Boolean(say), refused(s), JSON.stringify(ops)); return say; };
    const over = (...op) => said(song, op);
    assert.equal(over("communication.show", { playlist: [{ type: "announcement", text: "Almoço" }] }), "O aviso está por cima. Tire o aviso para passar os slides.");
    assert.equal(over("media.show", { kind: "video", url: "keryx-media://v.mp4" }), "O vídeo está por cima. Tire o vídeo para passar os slides.");
    assert.equal(over("media.show", { kind: "youtube", url: "https://youtu.be/x" }), "O vídeo está por cima. Tire o vídeo para passar os slides.");
    assert.equal(over("media.show", { kind: "image", url: "keryx-media://a.png" }), "A imagem está por cima. Tire a imagem para passar os slides.");
    assert.equal(over("tool.show", { mode: "timer", durationMs: 60000 }), "O timer está por cima. Tire o timer para passar os slides.");
    assert.equal(over("tool.show", { mode: "clock" }), "O relógio está por cima. Tire o relógio para passar os slides.");
    assert.equal(over("tool.show", { mode: "stopwatch" }), "O cronômetro está por cima. Tire o cronômetro para passar os slides.");
    // A YouTube link always goes to the video channel, sent after the song or already there.
    assert.equal(over("video.show", { kind: "youtube", url: "https://youtu.be/x" }, T0 + 5), "O vídeo está por cima. Tire o vídeo para passar os slides.");
    assert.equal(said(["video.show", { kind: "youtube", url: "https://youtu.be/x" }, T0 - 5], song), "O vídeo está por cima. Tire o vídeo para passar os slides.");
    // Nothing over them: the song alone, with its own clip, under Tela preta or the Logo.
    assert.equal(said(song), "");
    assert.equal(over("video.show", { kind: "video", url: "keryx-media://v.mp4" }), "");
    for (const mode of ["black", "logo"]) assert.equal(over("screen.set", { mode }), "");
    assert.equal(coveredStep(null), "");
    assert.equal(coveredStep(run([["tool.show", { mode: "clock" }]])), "", "no slides under it");
});

// The premise of the refusal is that nobody sees the slides: with the Projeção
// set to leave the videos to the Vídeo screens, the church reads the song there
// while a clip plays, and the arrows are the band's.
test("what the Projeção does not receive covers no slide there: the arrows walk", () => {
    const pref = (kinds) => normalizePref({ screen_path: "/Projection", content_rule: { kinds, top: { alert: true, logo: true }, empty: "wall" } });
    const song = ["content.show", { kind: "lyrics", slides: [{ text: "um" }, { text: "dois" }, { text: "três" }] }];
    const clip = run([song, ["video.show", { kind: "youtube", url: "https://youtu.be/x" }, T0 + 5]]);
    const letters = pref(["lyrics", "bible", "text"]);
    assert.equal(coveredStep(clip, letters), "");
    assert.equal(coveredStep(clip, pref(["lyrics", "youtube"])), "O vídeo está por cima. Tire o vídeo para passar os slides.");
    assert.equal(coveredStep(clip, normalizePref(null)), "O vídeo está por cima. Tire o vídeo para passar os slides.", "no settings: it receives all");
    // The step goes with what tells the live state so, there and back.
    const args = stepArgs(clip, clip.content.startedAt);
    const two = applyOp(clip, "content.next", args, T0 + 20);
    assert.equal(two.content.index, 1);
    assert.equal(applyOp(two, "content.prev", args, T0 + 21).content.index, 0);
    // An aviso the Projeção does receive, over a clip it does not: the aviso is said.
    const both = applyOp(clip, "communication.show", { playlist: [{ type: "announcement", text: "Almoço" }] }, T0 + 9);
    assert.equal(coveredStep(both, pref(["lyrics", "notice"])), "O aviso está por cima. Tire o aviso para passar os slides.");
    // No lyrics on the Projeção (they are on another screen): what is over them there.
    assert.equal(coveredStep(clip, pref(["youtube"])), "O vídeo está por cima. Tire o vídeo para passar os slides.");
    // Nothing over it: the args are what they always were.
    assert.deepEqual([stepArgs(run([song]), T0), stepArgs(run([song]))], [{ of: T0 }, undefined]);
});
