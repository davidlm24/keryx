import { test } from "node:test";
import assert from "node:assert/strict";
import { airSince, airFor, airInPlayer, titleParts, airAnnouncement, refusedNow, pillState, onAirDoc, coverNow } from "./caption.js";
import { applyOp, emptyState } from "../../../shared/live-state.mjs";
import { shift } from "../../../electron/liveClock.cjs";

const song = { content: { title: "Hino", slides: [{ text: "a" }], index: 0, startedAt: 10_000 } };

test("how long the item has been on air", () => {
    assert.equal(airFor(song, 10_000 + 222_000), "3:42");
    assert.equal(airFor(song, 10_000), "0:00");
    assert.equal(airFor(song, 10_000 + 3_725_000), "1:02:05", "past the hour: h:mm:ss");
    assert.equal(airFor(song, 5_000), "0:00", "never negative");
});

test("a clip alone on the video channel is something on air (DEZ-287: the cards drew the sample song)", () => {
    const clip = applyOp(emptyState(1), "video.show", { kind: "youtube", url: "https://youtu.be/abcdefghijk", title: "Pedido" }, 1);
    assert.equal(onAirDoc(clip), clip);
    assert.equal(onAirDoc(emptyState(1)), null);
    assert.equal(onAirDoc(null), null);
    const text = applyOp(emptyState(1), "content.show", { title: "Hino", slides: ["um"] }, 1);
    assert.equal(onAirDoc(text), text);
});

test("a new item restarts the count; moving slides does not", () => {
    // content.startedAt is set when the item goes on air, not on slide changes.
    assert.equal(airSince({ content: { ...song.content, index: 3 } }), 10_000);
    assert.equal(airSince({ content: { ...song.content, startedAt: 99_000 } }), 99_000);
});

test("other layers count from when they went on air; nothing to count says nothing", () => {
    assert.equal(airSince({ media: { title: "Clipe", shownAt: 7_000 } }), 7_000);
    assert.equal(airSince({ communication: { item: { title: "Aviso" }, startedAt: 8_000 } }), 8_000);
    assert.equal(airSince({ video: { title: "V", shownAt: 4_000 }, content: song.content }), 4_000, "the video channel covers it");
    for (const doc of [null, {}, { screen: "black", content: song.content.content }, { screen: "logo" }, { tool: { mode: "timer", startedAt: 1 } }]) {
        assert.equal(airSince(doc), null);
        assert.equal(airFor(doc, 50_000), "");
    }
});

test("the computer's clock put right: the item is up for as long as it was (DEZ-316)", () => {
    // Up for 65 s when the clock moves; the live state goes with it (liveClock.cjs).
    const up = [["content.show", { title: "Hino", slides: ["um"] }], ["media.show", { kind: "image", url: "f.jpg" }], ["video.show", { kind: "video", url: "v.mp4" }], ["communication.show", { item: { id: "n1", type: "announcement", text: "Oi" } }]];
    for (const [op, args] of up) {
        for (const ms of [600_000, -600_000]) assert.equal(airFor(shift(applyOp(emptyState(10_000), op, args, 10_000), ms), 75_000 + ms), "1:05", `${op} ${ms}`);
    }
});

test("the pill's title only when the player does not name what is on air (Rodada F1, pick A)", () => {
    const pb = { paused: false, position: 0, at: 0 };
    const clip = { kind: "video", url: "v", title: "Abertura", playback: pb, shownAt: 1 };
    const music = { kind: "audio", url: "a", title: "Hino 42", playback: pb, shownAt: 2 };
    // In the player: the title is there already.
    assert.equal(airInPlayer({ video: clip }), true, "a video-channel clip");
    assert.equal(airInPlayer({ video: clip, content: song.content }), true, "the clip covers the lyrics");
    assert.equal(airInPlayer({ media: clip }), true, "a video on the projector");
    assert.equal(airInPlayer({ media: { ...clip, kind: "youtube" } }), true, "a YouTube link");
    assert.equal(airInPlayer({ media: music }), true, "an audio file on the projector");
    assert.equal(airInPlayer({ audio: music }), true, "music with nothing on the screens");
    assert.equal(airInPlayer({ audio: { ...clip, kind: "video" } }), true, "a video playing as sound only");
    // Not in the player: the pill says what it is.
    assert.equal(airInPlayer({ content: song.content }), false, "lyrics, a passage, text");
    assert.equal(airInPlayer({ content: song.content, audio: music }), false, "lyrics over their playback");
    assert.equal(airInPlayer({ media: { kind: "image", url: "i", title: "Batismo" } }), false, "a picture");
    assert.equal(airInPlayer({ media: { kind: "presentation", url: "p", title: "Missões" } }), false, "a presentation");
    assert.equal(airInPlayer({ tool: { mode: "timer" }, audio: music }), false, "a timer over music");
    assert.equal(airInPlayer({ communication: { item: { title: "Aviso" } } }), false, "an aviso");
    assert.equal(airInPlayer({ screen: "black", video: clip }), false, "Tela preta");
    assert.equal(airInPlayer({ screen: "logo", audio: music }), false, "Logo");
    assert.equal(airInPlayer({}), false, "nothing: \"Nada no ar\"");
    assert.equal(airInPlayer(null), false);
});

test("titleParts: the end of a long title stays whole (C-17)", () => {
    assert.deepEqual(titleParts("Canção de exemplo · Manhã"), { head: "Canção de exemplo ·", tail: "Manhã" });
    assert.deepEqual(titleParts("Grande é o Senhor - ao vivo"), { head: "Grande é o Senhor -", tail: "ao vivo" });
    assert.deepEqual(titleParts("Porque Ele vive para sempre"), { head: "Porque Ele vive para", tail: "sempre" });
    assert.deepEqual(titleParts("Hino curto"), { head: "Hino curto", tail: "" });
    assert.deepEqual(titleParts("Umapalavrasóquenãotemespaço"), { head: "Umapalavrasóquenãotemespaço", tail: "" });
    assert.deepEqual(titleParts("Salmo 23 · Versão contemporânea longa"), { head: "Salmo 23 · Versão contemporânea longa", tail: "" });
    assert.deepEqual(titleParts(""), { head: "", tail: "" });
    assert.deepEqual(titleParts(null), { head: "", tail: "" });
});

test("what a screen reader hears when the air changes (C-25)", () => {
    const hino = { content: { title: "Hino", slides: [{ text: "a" }, { text: "b" }, { text: "c" }], index: 0, startedAt: 1 } };
    assert.equal(airAnnouncement(hino), "No ar: Hino · 1/3");
    assert.equal(airAnnouncement({ content: { ...hino.content, index: 2 } }), "No ar: Hino · 3/3", "each slide is a change");
    assert.equal(airAnnouncement({ content: { ...hino.content, startedAt: 99 } }), "No ar: Hino · 1/3", "time is never in the words");
    assert.equal(airAnnouncement({ screen: "black", content: hino.content }), "No ar: Tela preta");
    assert.equal(airAnnouncement(null), "Nada no ar");
    assert.equal(airAnnouncement({}), "Nada no ar");
});

test("refusedNow: the pill says the YouTube refusal until anything else happens", () => {
    const yt = { kind: "youtube", url: "https://youtu.be/aBcDeFgHiJk", title: "Clipe" };
    const on = applyOp(emptyState(1), "media.show", yt, 10);
    const off = applyOp(on, "media.clear", { refused: 150, url: yt.url }, 20);
    assert.equal(refusedNow(off), "YouTube recusou o vídeo");
    assert.equal(refusedNow(applyOp(off, "screen.set", { mode: "black" }, 30)), null, "something else happened since");
    assert.equal(refusedNow(applyOp(on, "media.clear", {}, 20)), null, "Parar");
    assert.equal(refusedNow(null), null);
    // A file that did not open (FUNC-003): not YouTube's doing.
    const file = { kind: "video", url: "keryx-media://t.avi", title: "Testemunho" };
    const gone = applyOp(applyOp(emptyState(1), "media.show", file, 10), "media.clear", { refused: 4, url: file.url }, 20);
    assert.equal(refusedNow(gone), "O arquivo não abriu");
    assert.deepEqual([pillState({ doc: gone }).state, pillState({ doc: gone }).word], ["warn", "Não abriu"]);
    // A list of audios went on to its next one: it plays, and the pill says no more.
    const songs = [{ kind: "audio", url: "keryx-media://a.mp3" }, { kind: "audio", url: "keryx-media://b.mp3" }];
    const list = (at, from) => applyOp(from || applyOp(emptyState(1), "audio.playlist", { items: songs }, 10), "audio.advance", { fromIndex: from ? 1 : 0, refused: 4 }, at);
    assert.equal(refusedNow(list(20)), null);
    assert.equal(pillState({ doc: list(20) }).word, "No ar");
    assert.equal(refusedNow(list(30, list(20))), "O arquivo não abriu", "the last of the list: nothing plays");
});

test("pillState: the Programa's pill says its state in a word (owner 2026-11-30, quadro 4 = B)", () => {
    const two = { short: "2 telas", text: "em 2 telas", warn: false, filtered: false };
    const none = { short: "nenhuma tela", text: "em nenhuma tela", warn: true, filtered: false };
    const hino = applyOp(emptyState(1), "content.show", { title: "Hino", slides: [{ text: "a" }, { text: "b" }] }, 10);

    const air = pillState({ doc: hino, where: two });
    assert.deepEqual([air.state, air.word, air.title, air.pos], ["air", "No ar", "Hino", "1/2"]);

    const noScreen = pillState({ doc: hino, where: none });
    assert.deepEqual([noScreen.state, noScreen.word, noScreen.title], ["warn", "Nenhuma tela", "Hino"], "never a green No ar with no screen showing");
    assert.equal(noScreen.saysWhere, false, "the count would repeat the word");
    assert.equal(air.saysWhere, true);
    const partial = pillState({ doc: hino, where: { short: "1 de 2 telas", warn: true, filtered: true } });
    assert.deepEqual([partial.state, partial.word], ["warn", "No ar"], "a screen leaving it out: amber, the count says how many");

    const idle = pillState({ doc: emptyState(1), where: none });
    assert.deepEqual([idle.state, idle.word, idle.title, idle.pos], ["idle", "Nada no ar", "", ""], "nothing on air never warns");

    const locked = pillState({ doc: hino, locked: true, where: two });
    assert.deepEqual([locked.state, locked.word, locked.title], ["rh", "Travado", "Hino"]);

    const black = pillState({ doc: applyOp(hino, "screen.set", { mode: "black" }, 20), where: none });
    assert.deepEqual([black.state, black.word, black.title, black.pos], ["cov", "Tela preta", "Hino", ""], "covered: the item under it, no amber");
    const logo = pillState({ doc: applyOp(emptyState(1), "screen.set", { mode: "logo" }, 20), where: two });
    assert.deepEqual([logo.word, logo.title], ["Logo", ""]);

    const down = pillState({ doc: hino, projectorDown: true, where: two });
    assert.deepEqual([down.state, down.word], ["warn", "Projetor fechado"]);

    const yt = { kind: "youtube", url: "https://youtu.be/aBcDeFgHiJk", title: "Clipe" };
    const refused = pillState({ doc: applyOp(applyOp(emptyState(1), "media.show", yt, 10), "media.clear", { refused: 150, url: yt.url }, 20), where: two });
    assert.deepEqual([refused.state, refused.word, refused.title], ["warn", "YouTube recusou", ""]);

    const clip = pillState({ doc: applyOp(emptyState(1), "media.show", { kind: "video", url: "keryx-media://a.mp4", title: "Clipe" }, 10), where: two });
    assert.deepEqual([clip.state, clip.word, clip.title, clip.inPlayer], ["air", "No ar", "", true], "the player names it (Rodada F1)");
    assert.equal(clip.said, "no ar · no player");
});

test("what the lists' row on air says while the church does not see it (coverNow)", () => {
    const hino = applyOp(emptyState(1), "content.show", { kind: "lyrics", title: "Hino", slides: [{ text: "Um" }], index: 0 }, 10);
    const hidden = applyOp(hino, "layers.hide", { layer: "content" }, 20);
    const under = (doc, mode) => applyOp(doc, "screen.set", { mode }, 30);
    assert.equal(coverNow(null), null);
    assert.equal(coverNow(hino), null);
    assert.equal(coverNow(hidden).word, "Texto oculto");
    assert.equal(coverNow(under(hidden, "black")).word, "coberto · Tela preta", "the cover comes first");
    assert.equal(coverNow(under(hino, "logo")).word, "coberto · Logo");
    // A picture over it: the church sees that.
    assert.equal(coverNow(applyOp(hidden, "media.show", { title: "Foto", kind: "image", url: "keryx-media://a.jpg" }, 40)), null);
});

// Camadas' eye closed on Texto principal (owner 2026-12-22, mark 7 = A): the
// church sees the Fundo alone, so no caption says the slide is on air.
test("the text hidden in Camadas is said: the pill and a screen reader (297)", () => {
    const two = { short: "2 telas", warn: false };
    const hino = applyOp(emptyState(1), "content.show", { kind: "lyrics", title: "Hino", slides: [{ text: "Um" }, { text: "Dois" }], index: 0 }, 10);
    const hidden = applyOp(hino, "layers.hide", { layer: "content" }, 20);
    const st = pillState({ doc: hidden, where: two });
    assert.deepEqual([st.state, st.word, st.title, st.pos, st.idle], ["cov", "Texto oculto", "Hino", "1/2", false], "the look of Tela preta, and the slide the arrows still move");
    assert.equal(st.said, "texto oculto · hino");
    assert.equal(airAnnouncement(hidden), "Texto oculto: Hino · 1/2");
    assert.equal(pillState({ doc: hidden, where: { short: "nenhuma tela", warn: true } }).word, "Texto oculto", "as Tela preta: no amber for what shows nothing");
    // An output that leaves songs out by its rule: the pill said "No ar" again, in orange, over a screen with no text.
    const left = pillState({ doc: hidden, where: { short: "1 de 2 telas", warn: true, filtered: true } });
    assert.deepEqual([left.state, left.word], ["cov", "Texto oculto"]);
    // What already outranks Tela preta outranks it too.
    assert.equal(pillState({ doc: hidden, locked: true, where: two }).word, "Travado");
    assert.equal(pillState({ doc: hidden, training: true }).word, "Treino");
    assert.equal(pillState({ doc: applyOp(hidden, "screen.set", { mode: "black" }, 30), where: two }).word, "Tela preta");
    // Anything over the text is what the church sees; the next send shows the text again.
    const clip = applyOp(hidden, "video.show", { kind: "video", url: "keryx-media://a.mp4", title: "Clipe" }, 30);
    assert.deepEqual([pillState({ doc: clip, where: two }).word, airAnnouncement(clip)], ["No ar", "No ar: Clipe"]);
    assert.equal(pillState({ doc: applyOp(hidden, "tool.show", { mode: "clock" }, 30), where: two }).word, "No ar");
    assert.equal(pillState({ doc: applyOp(hidden, "layers.hide", { layer: "background" }, 30), where: two }).word, "Texto oculto");
    const again = applyOp(hidden, "content.show", { kind: "lyrics", title: "Outro", slides: [{ text: "Um" }], index: 0 }, 30);
    assert.equal(pillState({ doc: again, where: two }).word, "No ar");
});

// O modo treino (quadro 1 = C): the pill says Treino, never a count of screens.
test("pillState: in training the word is Treino and no screens are counted", () => {
    const doc = { screen: "show", content: { kind: "lyrics", title: "Hino", index: 0, slides: [{ text: "Um" }, { text: "Dois" }] } };
    const st = pillState({ doc, training: true, where: { short: "nenhuma tela", warn: true } });
    assert.equal(st.word, "Treino");
    assert.equal(st.state, "warn");
    assert.equal(st.title, "Hino");
    assert.equal(st.saysWhere, false);
    assert.equal(pillState({ doc: { screen: "show" }, training: true }).word, "Treino", "with nothing on the copy too");
});
