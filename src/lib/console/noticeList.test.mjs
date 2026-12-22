// "Tocar todos" with an aviso that never ends (mark 18 of the December audit,
// owner's pick A): "Fica de fora, e a sequência ganha setas".
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { forSequence, sequenceNow, sequenceSay } from "./noticeList.js";
import { newNotice } from "./notice.js";
import { stageFromPieceList, stageOp } from "./stage.js";
import { prevAfterNoticeSave } from "./mediaPreview.js";
import { withTransitions } from "./transitions.js";
import { applyOp, emptyState } from "../../../shared/live-state.mjs";
import { applyBatch } from "../../../shared/live-batch.mjs";

const T = 1_000_000;
const piece = (id, more = {}) => ({ ...newNotice("announcement"), id, title: id, ...more });
const clock = { ...newNotice("timer"), id: "c", title: "Cronômetro" };
const four = ["Bem-vindos", "Culto de jovens", "Almoço", "Oferta"].map((t) => piece(t));
const send = (live, list) => { const [op, args] = stageOp(stageFromPieceList(list)); return applyOp(live, op, args, T); };
const go = (live, d) => applyBatch(applyOp, live, sequenceNow(live).step(d).map(([op, args]) => ({ op, args: withTransitions(op, args, { enter_transition: "fade", enter_transition_ms: 500 }) })), T + 1000);

test("an aviso with no duration, of any kind, stays out of the sequence", () => {
    const zero = piece("Zero", { duration: 0 });
    const st = stageFromPieceList([four[0], clock, four[1], zero, four[2], four[3]]);
    assert.deepEqual(st.args.playlist.map((p) => p.id), four.map((p) => p.id));
    assert.equal(st.title, "4 avisos em sequência");
    assert.deepEqual(forSequence([clock, zero]).list, []);
    assert.equal("left" in stageFromPieceList(four), false);
    // A cronômetro with an end of its own goes in.
    assert.equal(forSequence([{ ...clock, duration: 60 }]).left.length, 0);
});

test("it is said as the sequence goes on air, in the mockup's words", () => {
    const say = (left, list = four) => sequenceSay(stageFromPieceList([...list, ...left]));
    assert.equal(say([clock]), "Tocando 4 avisos. “Cronômetro” ficou de fora: não tem duração.");
    assert.equal(say([clock], four.slice(0, 1)), "Tocando 1 aviso. “Cronômetro” ficou de fora: não tem duração.");
    assert.equal(say([clock, piece("Zero", { duration: 0 })]), "Tocando 4 avisos. “Cronômetro” e “Zero” ficaram de fora: não têm duração.");
    assert.equal(say(["A", "B", "C", "D"].map((t) => piece(t, { duration: 0 }))), "Tocando 4 avisos. “A”, “B” e mais 2 ficaram de fora: não têm duração.");
    assert.equal(say([{ id: "x", type: "timer" }]), "Tocando 4 avisos. “Cronômetro” ficou de fora: não tem duração.", "one with no name goes by its kind");
    assert.equal(say([]), "");
    assert.equal(sequenceSay({ kind: "bible", args: {} }), "");
});

test("the arrows: only while a sequence is what the screens show, where it is and both ways", () => {
    let live = send(emptyState(T), four);
    const at = (doc) => { const s = sequenceNow(doc); return s && [s.title, s.pos]; };
    assert.deepEqual(at(live), ["Avisos", "1/4"]);
    live = go(live, 1);
    assert.deepEqual([at(live), live.communication.item.id, live.fade.ms], [["Avisos", "2/4"], "Culto de jovens", 500]);
    live = go(go(live, -1), -1);
    assert.deepEqual(at(live), ["Avisos", "4/4"], "round, as it plays");
    assert.deepEqual(at(go(live, 1)), ["Avisos", "1/4"]);
    assert.equal(live.communication.startedAt, T + 1000, "each from its start");
    assert.equal(live.history.length, 0, "a step is not something that left the air");
    // One aviso, one alone in its sequence, something else over it, a cover: none.
    assert.equal(sequenceNow(applyOp(emptyState(T), "communication.show", { item: four[0] }, T)), null);
    assert.equal(sequenceNow(send(emptyState(T), four.slice(0, 1))), null);
    assert.equal(sequenceNow(applyOp(live, "tool.show", { mode: "clock" }, T)), null);
    assert.equal(sequenceNow(applyOp(live, "screen.set", { mode: "black" }, T)), null);
    assert.equal(sequenceNow(applyOp(live, "video.show", { kind: "video", url: "keryx-media://v.mp4" }, T)), null);
    assert.equal(sequenceNow(null), null);
    // It moved on by itself while the hand was on its way: the press moves nothing.
    const seen = sequenceNow(live);
    const later = applyOp(live, "communication.advance", { fromIndex: 3 }, T + 2000);
    assert.equal(applyBatch(applyOp, later, seen.step(1).map(([op, args]) => ({ op, args })), T + 2100), later);
});

test("a long sequence goes back too", () => {
    const many = Array.from({ length: 30 }, (_, i) => piece(`p${i}`));
    assert.equal(go(send(emptyState(T), many), -1).communication.playlistIndex, 29);
});

test("one saved with no duration leaves the sequence waiting in the Prévia", () => {
    const st = stageFromPieceList([...four, clock]);
    const now = prevAfterNoticeSave(st, { ...four[2], duration: 0 });
    assert.deepEqual([now.args.playlist.length, now.title, now.id], [3, "3 avisos em sequência", st.id]);
    assert.equal(sequenceSay(now), "Tocando 3 avisos. “Almoço” e “Cronômetro” ficaram de fora: não têm duração.", "made again from the whole list, in its order");
    assert.equal(prevAfterNoticeSave(st, { ...four[2], text: "Almoço às 13h" }).args.playlist[2].text, "Almoço às 13h");
    // Given a duration while it waits there, it goes round with the others.
    const timed = prevAfterNoticeSave(now, { ...clock, duration: 60 });
    assert.deepEqual([timed.args.playlist.map((p) => p.id), timed.left, timed.id], [[four[0].id, four[1].id, four[3].id, "c"], ["Almoço"], st.id]);
    // The only one left: that aviso by itself, as saved (never an empty sequence, never its old words).
    const alone = prevAfterNoticeSave(stageFromPieceList([four[0], clock]), { ...four[0], text: "Novo", duration: 0 });
    assert.deepEqual([alone.args.playlist, alone.args.item.text], [undefined, "Novo"]);
});

test("the Programa's pill and the send use it", () => {
    const read = (f) => readFileSync(new URL(`../../components/console/${f}`, import.meta.url), "utf8");
    assert.match(read("CenterPanel.jsx"), /sequenceNow\(cur\)/);
    assert.match(read("useConsole.js"), /sequenceSay\(stage\)/);
    // "Avisos ‹ 2/4 ›" on a notebook too, whose pill hides an item's title.
    assert.match(read("console.css"), /max-width: 700px\) \{ \.console \.prog-pill \.prog-cap:not\(:has\(\+ \.pp-seq\)\) \.pp-title/);
});
