import test from "node:test";
import assert from "node:assert/strict";
import { AIR_ACTIONS, airTip, airDoes, airShortcut, END_GOES, END_STAYS, endTip, movedUnder, alertCovered } from "./airActions.js";
import { applyOp, emptyState } from "../../../shared/live-state.mjs";
import { soundPlan } from "../soundPlan.js";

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
// said to be on air, nobody saw it, and it came up over the first song.
test("an Aviso rápido under Tela preta or the Logo: whoever sent it hears that it waits", () => {
    const sent = (mode) => run([["screen.set", { mode }], ["alert.show", { message: "Carro com farol aceso", type: "message" }, T0 + 1]]);
    assert.equal(alertCovered(sent("show")), null);
    assert.equal(alertCovered(null), null);
    const logo = alertCovered(sent("logo"));
    assert.deepEqual([logo.by, logo.when, logo.off], ["logo", "quando o logo sair", "Tirar o logo"]);
    assert.equal(logo.say, "As telas mostram o logo: o aviso aparece quando ele sair.");
    assert.equal(alertCovered(sent("black")).say, "As telas mostram a tela preta: o aviso aparece quando ela sair.");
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

// UX-012: with a video over the song the arrows still walk it, and the song
// came back two slides ahead with nothing said. What the arrows do under a
// video is the owner's to change; here the console says it.
test("a slide moved under something says so, by what covers it", () => {
    const song = ["content.show", { kind: "lyrics", slides: [{ text: "um" }, { text: "dois" }] }];
    const step = (before, op = "content.next") => movedUnder(before, applyOp(before, op, {}, T0 + 20));
    const said = (...ops) => step(run([song, ...ops]));
    assert.equal(said(), "", "on the screens: nothing to say");
    assert.equal(said(["media.show", { kind: "video", url: "keryx-media://v.mp4" }]), "O slide mudou por baixo: o vídeo está por cima.");
    assert.equal(said(["media.show", { kind: "youtube", url: "https://youtu.be/x" }]), "O slide mudou por baixo: o vídeo está por cima.");
    assert.equal(said(["media.show", { kind: "image", url: "keryx-media://a.png" }]), "O slide mudou por baixo: a imagem está por cima.");
    assert.equal(said(["tool.show", { mode: "timer", durationMs: 60000 }]), "O slide mudou por baixo: o timer está por cima.");
    assert.equal(said(["tool.show", { mode: "clock" }]), "O slide mudou por baixo: o relógio está por cima.");
    assert.equal(said(["communication.show", { playlist: [{ type: "announcement", text: "Almoço" }] }]), "O slide mudou por baixo: o aviso está por cima.");
    // Tela preta and Logo are the operator's own cover: nothing to say.
    assert.equal(said(["screen.set", { mode: "black" }]), "");
    // The video channel (a song with its own clip) does not cover the lyrics.
    assert.equal(said(["video.show", { kind: "video", url: "keryx-media://v.mp4" }]), "");
    // One sent there after the song does (a YouTube link always goes there).
    assert.equal(said(["video.show", { kind: "youtube", url: "https://youtu.be/x" }, T0 + 5]), "O slide mudou por baixo: o vídeo está por cima.");
    // Or already there when these lyrics were sent: it goes on over them (underClipSay).
    assert.equal(step(run([["video.show", { kind: "youtube", url: "https://youtu.be/x" }, T0 - 5], song])), "O slide mudou por baixo: o vídeo está por cima.");
    // At the last slide, or the first, nothing moved: nothing is said.
    const video = ["media.show", { kind: "video", url: "keryx-media://v.mp4" }];
    assert.equal(step(run([song, video]), "content.prev"), "", "← on the first slide");
    assert.equal(step(run([song, ["content.goTo", { index: 1 }], video])), "", "→ on the last slide");
    assert.notEqual(step(run([song, ["content.goTo", { index: 1 }], video]), "content.prev"), "");
    assert.equal(movedUnder(null, null), "");
    // Another item went on air before the step got there: it moved nothing (content.next's `of`).
    const before = run([song, ["content.goTo", { index: 1 }], video]);
    const other = applyOp(applyOp(before, ...song, T0 + 30), ...video, T0 + 31);
    const after = applyOp(other, "content.next", { of: before.content.startedAt }, T0 + 40);
    assert.equal(after, other, "the step was for the item before");
    assert.equal(movedUnder(before, after), "", "the other item's slide is not this one moved");
});
