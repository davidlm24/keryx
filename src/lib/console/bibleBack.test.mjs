import test from "node:test";
import assert from "node:assert/strict";
import { backFromBible, backLabel } from "./bibleBack.js";
import { restoreArgs } from "./restore.js";
import { applyOp, emptyState } from "../../../shared/live-state.mjs";

const T0 = 1_000_000;
const run = (ops, state = emptyState(T0)) => ops.reduce((s, [op, args, now = T0]) => applyOp(s, op, args, now), state);
const song = { kind: "lyrics", title: "Hino de exemplo", slides: [{ text: "um" }, { text: "dois" }, { text: "três" }] };
const passage = (title) => ({ kind: "bible", title, slides: [{ text: "Porque Deus amou o mundo" }] });

test("a passage sent over a song: the song, at the slide it stopped on", () => {
    const s = run([["content.show", song], ["content.goTo", { index: 1 }, T0 + 10], ["content.show", passage("João 3:16"), T0 + 20]]);
    const back = backFromBible(s);
    assert.equal(back.title, "Hino de exemplo");
    assert.equal(backLabel(back), "Hino de exemplo · 2/3");
    // Voltar puts it back where it was.
    const [op, args] = restoreArgs(back);
    const again = applyOp(s, op, args, T0 + 30);
    assert.equal(again.content.title, "Hino de exemplo");
    assert.equal(again.content.index, 1);
    assert.equal(backFromBible(again), null, "the song is on air: no line");
});

test("a second passage keeps pointing at the song, not at the first passage", () => {
    const s = run([["content.show", song], ["content.show", passage("João 3:16"), T0 + 20], ["content.show", passage("Romanos 8:28"), T0 + 40]]);
    assert.equal(backFromBible(s)?.title, "Hino de exemplo");
    // Moving the verse on air changes nothing.
    assert.equal(backFromBible(applyOp(s, "content.goTo", { index: 0 }, T0 + 50))?.title, "Hino de exemplo");
});

test("no line when the passage covered nothing", () => {
    assert.equal(backFromBible(run([["content.show", passage("João 3:16")]])), null, "the air was empty");
    const afterEsc = run([["content.show", song], ["clear", {}, T0 + 10], ["content.show", passage("João 3:16"), T0 + 20]]);
    assert.equal(backFromBible(afterEsc), null, "Esc came in between: the song was ended, not covered");
    assert.equal(backFromBible(run([["content.show", song]])), null, "a song on air is not a passage");
    assert.equal(backFromBible(null), null);
});

test("a video or a picture under the passage counts too; a timer over it hides the line", () => {
    const s = run([["media.show", { kind: "image", url: "https://x/a.jpg", title: "Foto do retiro" }], ["content.show", passage("João 3:16"), T0 + 20]]);
    assert.equal(backLabel(backFromBible(s)), "Foto do retiro");
    const timer = applyOp(run([["content.show", song], ["content.show", passage("João 3:16"), T0 + 20]]), "tool.show", { mode: "clock" }, T0 + 30);
    assert.equal(backFromBible(timer), null, "the passage is not what the screens show");
});

test("the label: one slide has no position; no title has a name", () => {
    assert.equal(backLabel({ layer: "content", title: "Aviso", data: { slides: [{ text: "a" }], index: 0 } }), "Aviso");
    assert.equal(backLabel({ layer: "media", data: {} }), "Item anterior");
    assert.equal(backLabel(null), "");
});
