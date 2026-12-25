import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { backFromBible, backLabel, backToVideo, entryTitle } from "./bibleBack.js";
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

// A passage sent over a video playing with sound: the send turns the video
// into sound first (videoSound.js videoLeaves), then puts the text on air.
const VIDEO = { kind: "video", url: "keryx-media://clipe.mp4", title: "Testemunho" };
const over = (at, title = "João 3:16") => [["media.toAudio", {}, at], ["content.show", passage(title), at + 4]];

test("a passage over a video with sound covered the video, not the song under it (DEZ-393)", () => {
    const s = run([["content.show", song], ["media.show", VIDEO, T0 + 100], ...over(T0 + 9000)]);
    const back = backFromBible(s);
    assert.equal(back.layer, "media");
    assert.equal(backLabel(back), "Testemunho");
    // Nothing under the video: the line shows all the same.
    assert.equal(backLabel(backFromBible(run([["media.show", VIDEO], ...over(T0 + 9000)]))), "Testemunho");
    // A second passage in a row still points at it.
    assert.equal(backLabel(backFromBible(applyOp(s, "content.show", passage("Romanos 8:28"), T0 + 60_000))), "Testemunho");
});

test("Voltar to that video: the picture back at the second it is, the passage off", () => {
    const s = run([["media.show", VIDEO], ...over(T0 + 9000)]);
    const back = run(backToVideo(s, backFromBible(s)).map(([op, args]) => [op, args, T0 + 20_000]), s);
    assert.equal(back.media.url, VIDEO.url);
    assert.equal(back.media.playback.position, 20, "never from the start again");
    assert.equal(back.audio, null);
    assert.equal(back.content, null);
    // Any other entry goes back on air by itself.
    const plain = run([["content.show", song], ["content.show", passage("João 3:16"), T0 + 20]]);
    assert.equal(backToVideo(plain, backFromBible(plain)), null);
});

test("the eye pressed long before the passage: what it covered is the song", () => {
    const s = run([["content.show", song], ["media.show", VIDEO, T0 + 100], ["media.toAudio", {}, T0 + 9000], ["content.show", passage("João 3:16"), T0 + 70_000]]);
    assert.equal(backFromBible(s).title, "Hino de exemplo");
    // The sound stopped, or another one playing: today's chain.
    const stopped = run([["content.show", song], ["media.show", VIDEO, T0 + 100], ...over(T0 + 9000), ["audio.clear", {}, T0 + 12_000]]);
    assert.equal(backFromBible(stopped).title, "Hino de exemplo");
});

// The audio channel keeps an item that played out (live.ended): there is no
// video to go back to any more, only its last frame.
test("the video's sound played out under the passage: what it covered is the song, or nothing", () => {
    const end = ["audio.ended", { url: VIDEO.url }, T0 + 90_000];
    const s = run([["content.show", song], ["media.show", VIDEO, T0 + 100], ...over(T0 + 9000), end]);
    assert.equal(backFromBible(s).title, "Hino de exemplo");
    assert.equal(backToVideo(s, backFromBible(s)), null);
    assert.equal(backFromBible(run([["media.show", VIDEO], ...over(T0 + 9000), end])), null);
    // Tocar starts it again: it plays, and it is there to go back to.
    const again = applyOp(s, "transport", { layer: "audio", action: "play", time: 0 }, T0 + 95_000);
    assert.equal(backLabel(backFromBible(again)), "Testemunho");
});

test("the label: one slide has no position; no title has a name", () => {
    assert.equal(backLabel({ layer: "content", title: "Aviso", data: { slides: [{ text: "a" }], index: 0 } }), "Aviso");
    assert.equal(backLabel({ layer: "media", data: {} }), "Item anterior");
    assert.equal(backLabel(null), "");
});

test("the history is listed with the app's words, never the live state's own", () => {
    for (const mode of ["clock", "stopwatch", "timer"]) {
        const s = run([["tool.show", { mode, durationMs: 60_000 }], ["content.show", song, T0 + 10]]);
        const entry = s.history[0];
        assert.equal(entry.layer, "tool");
        assert.equal(entry.title, mode, "what the live state keeps");
        assert.ok(!/clock|stopwatch|^timer$/.test(entryTitle(entry)), entryTitle(entry));
        assert.equal(backLabel(entry), entryTitle(entry), "Voltar ao anterior says the same");
    }
    assert.equal(entryTitle({ layer: "content", title: "Hino de exemplo", data: {} }), "Hino de exemplo");
    // Esteve no ar and the search's Recentes read it here.
    for (const f of ["TabsPanel.jsx", "Popovers.jsx"]) {
        const src = fs.readFileSync(new URL(`../../components/console/${f}`, import.meta.url), "utf8");
        assert.match(src, /title[:=][^\n]*entryTitle\(h\)/, f);
    }
});

test("the Bíblia's Voltar to a video is one change, never op by op", () => {
    const src = fs.readFileSync(new URL("../../components/console/BibleEnv.jsx", import.meta.url), "utf8");
    assert.match(src, /const ops = backToVideo\(c\.cur, back\);[\s\S]{0,260}await c\.liveOps\(ops\)/);
});
