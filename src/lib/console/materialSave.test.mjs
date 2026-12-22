import test from "node:test";
import assert from "node:assert/strict";
import { applyOp, emptyState } from "../../../shared/live-state.mjs";
import { keptSlides, materialSavedOnAir } from "./materialSave.js";
import { stageFromMaterial } from "./stage.js";
import { withThemeDefaults } from "./themes.js";

const T0 = Date.UTC(2026, 11, 22, 10, 0, 0);
const q = (question, correct = 0, more = {}) => ({ question, options: ["Pedro", "João", "Tiago"], correct, ...more });
const quiz = (questions, more = {}) => ({ id: "m1", type: "quiz", title: "Atos", description: "Falar baixo", quiz_questions: questions, ...more });
const Q = ["Quem negou Jesus?", "Quem foi a Roma?", "Quem escreveu o Apocalipse?", "Quem morreu primeiro?"];
const stamp = (op, args) => withThemeDefaults(op, args, null);
const onAir = (m, index, reveal = 0) => {
    const s = stageFromMaterial(m);
    let live = applyOp(emptyState(T0), s.op, { ...stamp(s.op, s.args), index }, T0);
    for (let i = 0; i < reveal; i++) live = applyOp(live, "content.reveal", {}, T0);
    return live;
};
const saved = (live, m, opts) => { const r = materialSavedOnAir(live, m, { stamp, ...opts }); return { ...r, live: r.ops.reduce((s, [op, args]) => applyOp(s, op, args, T0 + 1000), live) }; };

test("an answer corrected on air: the same question, still revealed, with the right one lit (DEZ-344)", () => {
    const live = onAir(quiz(Q.map((t) => q(t))), 2, 1);
    assert.deepEqual(live.content.revealed, { 2: { step: 1, at: T0 } });
    const r = saved(live, quiz(Q.map((t, i) => q(t, i === 2 ? 1 : 0)), { title: "Atos 1", description: "Falar alto" }));
    assert.equal(r.index, 2);
    assert.equal(r.live.content.index, 2);
    assert.equal(r.live.content.slides[2].activity.correct, 1);
    assert.deepEqual(r.live.content.revealed, { 2: { step: 1, at: T0 } });
    assert.equal(r.live.content.title, "Atos 1");
    assert.equal(r.live.content.stage.notes, "Falar alto");
    assert.deepEqual(r.live.content.style, live.content.style, "the look on air is left as it is");
    assert.equal(r.live.content.startedAt, live.content.startedAt, "nothing begins again");
});

test("a question put before it: the one on air stays, and none opens already revealed", () => {
    const live = onAir(quiz(Q.map((t) => q(t))), 1, 1);
    const more = saved(live, quiz([q(Q[0]), q("Quem batizou o eunuco?"), q(Q[1]), q(Q[2])]));
    assert.equal(more.live.content.index, 2);
    assert.deepEqual(more.live.content.revealed, { 2: { step: 1, at: T0 } });
    // Its words mended: still that question.
    const mended = saved(live, quiz([q("Outra pergunta sobre Barnabé"), q("Quem foi preso a Roma?"), q(Q[2])]));
    assert.equal(mended.live.content.index, 1);
    assert.deepEqual(Object.keys(mended.live.content.revealed), ["1"]);
    // Taken out: what came after it takes the place, hidden.
    const gone = saved(live, quiz([q(Q[0]), q(Q[2]), q(Q[3])]));
    assert.equal(gone.live.content.index, 1);
    assert.deepEqual(gone.live.content.revealed, {});
    const last = saved(onAir(quiz(Q.map((t) => q(t))), 3), quiz([q(Q[0])]));
    assert.equal(last.live.content.index, 0);
    // The same words as another kind of activity: nothing of it was revealed.
    const kind = saved(live, { ...quiz([]), type: "truefalse", quiz_questions: Q.map((t) => ({ question: t, correct: 1 })) });
    assert.equal(kind.live.content.index, 1);
    assert.deepEqual(kind.live.content.revealed, {});
});

test("a new question that only begins like an old one opens hidden, and the screens do not jump to it", () => {
    const [negou, roma, nasceu] = [q("Quem negou Jesus?"), q("Quem foi a Roma?"), q("Onde nasceu Paulo?", 0, { options: ["Tarso", "Roma"] })];
    const corinto = q("Quem foi a Corinto?", 0, { options: ["Apolo", "Tito"] });
    // The second was revealed; the third is on air when the second is taken
    // out and another one written at the end.
    let live = onAir(quiz([negou, roma, nasceu]), 1, 1);
    live = applyOp(live, "content.goTo", { index: 2 }, T0);
    const other = saved(live, quiz([negou, nasceu, corinto]));
    assert.equal(other.live.content.index, 1, "still Onde nasceu Paulo?");
    assert.deepEqual(other.live.content.revealed, {}, "the new one is not answered yet");
    // The one on air taken out: what came after it, never the look-alike.
    assert.equal(saved(onAir(quiz([negou, roma, nasceu]), 1, 1), quiz([negou, nasceu, corinto])).live.content.index, 1);
    // Another question in its place: hidden. The same one mended: as it was.
    const swapped = saved(onAir(quiz([negou, roma, nasceu]), 1, 1), quiz([negou, corinto, nasceu]));
    assert.equal(swapped.live.content.index, 1);
    assert.deepEqual(swapped.live.content.revealed, {});
    const mended = saved(onAir(quiz([negou, roma, nasceu]), 1, 1), quiz([negou, q("Quem foi preso a Roma?", 0, { options: ["Pedro", "João", "Tiago Maior"] }), nasceu]));
    assert.deepEqual(mended.live.content.revealed, { 1: { step: 1, at: T0 } });
    // A question that looks like the one on air, put right before it.
    const before = saved(onAir(quiz([negou, roma]), 1, 1), quiz([negou, corinto, q("Quem foi preso a Roma?")]));
    assert.equal(before.live.content.index, 2);
    assert.deepEqual(before.live.content.revealed, { 2: { step: 1, at: T0 } });
});

test("only that material, on air as slides; its colours follow when they changed", () => {
    const live = onAir(quiz(Q.map((t) => q(t))), 1);
    assert.equal(materialSavedOnAir(live, quiz([], { id: "m2" }), { stamp }), null);
    assert.equal(materialSavedOnAir(emptyState(T0), quiz([]), { stamp }), null);
    assert.equal(materialSavedOnAir(live, { id: "m1", type: "image", title: "Mapa", image_url: "keryx-media://m.jpg" }, { stamp }), null, "a picture now: it is sent by hand");
    // Nothing the live state would refuse, nor a title in place of the lesson.
    assert.equal(materialSavedOnAir(live, { id: "m1", type: "video", title: "Mapa", video_url: "" }, { stamp }), null, "no file yet");
    assert.equal(materialSavedOnAir(live, quiz(Q.map((t) => q(t, 0, { explain: "a".repeat(501) }))), { stamp }), null, "too long: the Prévia says why");
    const red = saved(live, quiz(Q.map((t) => q(t)), { text_color: "#ff0000", background_color: "#102030" }), { restyled: true });
    assert.equal(red.live.content.style.text_color, "#ff0000");
    assert.equal(red.live.content.style.background_color, "#102030");
    assert.equal(red.live.content.index, 1);
    const photo = quiz(Q.map((t) => q(t)), { background_image: "keryx-media://f.jpg" });
    const pic = saved(live, photo, { restyled: true });
    assert.deepEqual(pic.ops.map(([op]) => op), ["background.set", "content.update"], "its picture is the Fundo's, as when it is sent");
    assert.equal(pic.live.background.url || pic.live.background.value, "keryx-media://f.jpg");
    // The Fundo's padlock holds.
    const held = materialSavedOnAir({ ...live, lockedLayers: ["background"] }, photo, { stamp, restyled: true });
    assert.deepEqual(held.ops.map(([op]) => op), ["content.update"]);
});

test("which slide is which after an edit", () => {
    const s = (...texts) => texts.map((text) => ({ text }));
    assert.deepEqual(keptSlides(s("Santo", "Digno", "Santo"), s("Santo", "Santo", "Digno")), [0, 2, 1], "the second copy is the second");
    assert.deepEqual(keptSlides(s("Deus amou o mundo", "Leia Atos 9"), s("Leia Atos 10", "Deus amou o mundo inteiro")), [1, 0]);
    assert.deepEqual(keptSlides(s("Um"), s("Dois", "Um")), [-1, 0]);
    assert.deepEqual(keptSlides([{ text: "", image_url: "a" }, { text: "", image_url: "b" }], [{ text: "", image_url: "b" }, { text: "" }]), [1, -1]);
    assert.deepEqual(keptSlides(null, s("Um")), [-1]);
});
