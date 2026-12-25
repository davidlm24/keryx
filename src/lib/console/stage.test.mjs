import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { applyOp, currentSlide, emptyState, mainLayer } from "../../../shared/live-state.mjs";
import { applyBatch } from "../../../shared/live-batch.mjs";
import { passageSeen } from "./airActions.js";
import { sendOps } from "./sendChain.js";
import { withLookDefaults, lookDefaults } from "./lookDefaults.js";
import { restoreArgs } from "./restore.js";
import {
    stageOp, stageAt, stageAirSlide, stageFromSong, stageFromVerses, stageRebuiltOnAir, stageFromMedia, stageFromMediaList, stageAsBed, stageFromHistory, stageFromTool, stageFromPiece, liveStageId,
} from "./stage.js";

// What a stage puts on air, through the live state's own rules (DEZ-254).
const T0 = 1_000_000;
const send = (stage, live = emptyState(T0), now = T0) => { const [op, args] = stageOp(stage); return applyOp(live, op, args, now); };
const song = { id: "s1", title: "Grande é o Senhor", lyrics: "Primeira\n\nSegunda\n\nTerceira" };

test("the slide chosen in the Prévia is the one that goes out", () => {
    const stage = stageAt(stageFromSong(song), 2);
    assert.deepEqual([stageOp(stage)[0], stageOp(stage)[1].index], ["content.show", 2]);
    assert.equal(currentSlide(send(stage).content).text, "Terceira");
    assert.equal(stageAt(stage, 9).index, 2, "never past the last");
    assert.equal(stageOp(null), null);
    // Something with no slides carries no slide number.
    assert.equal("index" in stageOp(stageFromTool("timer", { minutes: 5 }))[1], false);
});

test("another slide of what is on air only moves it, and only that item", () => {
    const live = send(stageFromSong(song));
    const stage = stageAirSlide(live.content, 1, "song:s1");
    assert.deepEqual(stageOp(stage), ["content.goTo", { index: 1, of: T0 }]);
    const moved = send(stage, live, T0 + 5000);
    assert.deepEqual([moved.content.index, moved.content.startedAt], [1, T0], "the song does not start over");
    // Another song went on air meanwhile (UX-001).
    const other = send(stageFromSong({ ...song, id: "s2", title: "Outra" }), live, T0 + 1000);
    assert.equal(send(stage, other, T0 + 5000), other);
});

const verses = Array.from({ length: 20 }, (_, i) => ({ number: i + 1, text: `Texto do verso ${i + 1}` }));
const john = { verses, book: "João", chapter: 3, version: "NVI", how: "1" };
const LOOK = { ref_line: "full", pair: "side" };
const chapterOn = (nums, more = {}) => send(stageFromVerses({ ...john, nums, ...more }));

test("a verse goes out as its chapter; the next one of the chapter on air is only a move", () => {
    const live = chapterOn([16]);
    assert.equal(live.content.slides.length, 20, "the arrows walk the chapter");
    assert.match(currentSlide(live.content).text, /^16 /);
    const next = stageFromVerses({ ...john, nums: [18], onAir: live.content });
    assert.deepEqual(stageOp(next), ["content.goTo", { index: 17, of: T0 }]);
    assert.equal(next.title, "João 3:18");
    // Anything the screen would show otherwise is sent again: another edition, grouping, second edition or reference line.
    for (const [what, change] of Object.entries({
        version: { version: "ARA" }, how: { how: "2" }, chapter: { chapter: 4 },
        pair: { pair: { verses, version: "ARA" } }, look: { look: { ...LOOK, ref_line: "none" } }, fit: { fit: { limit: 90, split: true } },
    })) {
        const stage = stageFromVerses({ ...john, nums: [18], onAir: live.content, ...change });
        assert.equal(stage.op, "content.show", what);
        assert.ok(stage.slides[stage.index].text.startsWith("18 "), `${what}: on the verse asked for`);
    }
    assert.equal(stageFromVerses({ ...john, nums: [18], onAir: live.content, look: LOOK }).op, "content.goTo", "the same look");
    assert.equal(stageFromVerses({ ...john, nums: [18], onAir: send(stageFromSong(song)).content }).op, "content.show", "a song on air");
});

// DEZ-099, mark 31 = A: João 3 on air, a testemunho over it, verse 16 asked
// for: only the chapter moved, under the video, and the church went on seeing it.
test("a verse of the chapter on air takes the screens from what is over it, and only moves when nothing is", () => {
    const on = chapterOn([1]);
    const asked = (live) => stageFromVerses({ ...john, nums: [16], onAir: passageSeen(live, null) });
    assert.equal(asked(on).op, "content.goTo");
    assert.equal(asked(applyOp(on, "screen.set", { mode: "black" }, T0 + 5)).op, "content.goTo", "Tela preta: goes out as before");
    const over = { "media.show": { kind: "video", url: "keryx-media://t.mp4" }, "video.show": { kind: "video", url: "keryx-media://t.mp4" }, "tool.show": { mode: "timer", durationMs: 60_000 }, "communication.show": { item: { type: "announcement", text: "Almoço" } } };
    for (const [op, args] of Object.entries(over)) {
        const live = applyOp(on, op, args, T0 + 1000);
        const stage = asked(live);
        const [sent, a] = stageOp(stage);
        const now = applyBatch(applyOp, live, sendOps(stage, { op: sent, args: a, live, now: T0 + 9000 }), T0 + 9000);
        assert.deepEqual([mainLayer(now), now.video, passageSeen(now, null) === now.content], ["content", null, true], op);
        assert.match(currentSlide(now.content).text, /^16 /, op);
        assert.equal(Boolean(now.audio), op === "media.show" || op === "video.show", `${op}: the video plays on as sound`);
    }
    assert.equal(passageSeen(send(stageFromSong(song)), null), null, "not a passage");
    assert.equal(passageSeen(null, null), null);
    // Every door asks it that way.
    for (const f of ["../../components/console/BibleEnv.jsx", "../../pages/Console.jsx", "./remoteRunner.js"]) assert.match(readFileSync(new URL(f, import.meta.url), "utf8"), /passageSeen\(/, f);
});

test("several verses are that passage; none, or one the edition leaves out, is nothing", () => {
    const stage = stageFromVerses({ ...john, nums: [18, 16, 17], onAir: chapterOn([16]).content });
    assert.equal(stage.op, "content.show");
    assert.deepEqual(stage.slides.map((s) => s.label), ["v. 16", "v. 17", "v. 18"]);
    assert.deepEqual(stage.args.ref.nums, [16, 17, 18], "kept, so the bar rebuilds it on air");
    assert.equal(stageFromVerses({ ...john, nums: [] }), null);
    assert.equal(stageFromVerses({ ...john, nums: [40] }), null);
});

test("the passage on air rebuilt keeps its verse on the screen", () => {
    const live = chapterOn([16]);
    const two = stageRebuiltOnAir(live.content, { verses, version: "ARA", how: "2" });
    assert.match(two.slides[two.index].text, /\b16 Texto/);
    assert.equal(two.args.ref.version, "ARA");
    const range = send(stageAt(stageFromVerses({ ...john, nums: [16, 17, 18] }), 1));
    const again = stageRebuiltOnAir(range.content, { verses, version: "NVI", how: "3" });
    assert.equal(again.slides.length, 1);
    assert.match(again.slides[again.index].text, /\b17 Texto/);
    assert.equal(stageRebuiltOnAir(send(stageFromSong(song)).content, { verses, version: "NVI", how: "1" }), null, "not a passage");
    assert.equal(stageRebuiltOnAir(live.content, { verses: [], version: "NVI", how: "1" }), null, "not in that edition");
});

const clip = { id: "m1", type: "video", title: "Clipe", file_url: "keryx-media://clipe.mp4", duration: 200, thumbnail_url: "keryx-media://clipe.webp" };
const track = { id: "m2", type: "audio", title: "Playback", file_url: "keryx-media://faixa.mp3", duration: 180 };

test("a fundo musical is marked, so Esc leaves it; a YouTube link never is one", () => {
    for (const row of [clip, track]) {
        const stage = stageAsBed(row);
        assert.deepEqual([stage.op, stage.args.bed, stage.args.kind], ["audio.show", true, row.type]);
        const live = send(stageFromVerses({ ...john, nums: [16] }), send(stage));
        assert.equal(applyOp(live, "clear", {}, T0 + 9).audio.url, row.file_url, "the verse goes, the music stays");
    }
    assert.equal(stageAsBed({ ...clip, file_url: "https://youtu.be/dQw4w9WgXcQ" }), null);
    assert.equal(stageAsBed({ id: "i", type: "image", file_url: "keryx-media://a.jpg" }), null);
    assert.equal(stageAsBed(null), null);
    assert.equal(stageAsBed({ ...clip, missing: true }).missing, true);
    assert.equal(stageAsBed({ ...clip, start_at: "12" }).args.position, 12);
});

test("a file of the Mídia: where it plays, from where, and what holds it", () => {
    const stage = stageFromMedia({ ...clip, start_at: "12.5" });
    assert.deepEqual([stage.op, stage.args.kind, stage.args.position, stage.args.fadeIn > 0], ["media.show", "video", 12.5, true]);
    assert.equal(send(stage).media.playback.position, 12.5);
    assert.equal("position" in stageFromMedia(clip).args, false);
    assert.equal(stageFromMedia(clip, { toVideo: true }).op, "video.show");
    assert.equal(stageFromMedia(track).op, "audio.show");
    assert.equal(stageFromMedia({ ...clip, file_url: "https://youtu.be/dQw4w9WgXcQ" }).args.kind, "youtube");
    assert.equal(stageFromMedia({ ...clip, missing: true }).missing, true);
    // A PDF waits for its pages; with them it is a presentation.
    const pdf = { id: "p1", type: "pdf", title: "Aula", file_url: "keryx-media://aula.pdf" };
    assert.ok(stageFromMedia(pdf).blocked);
    const pages = stageFromMedia({ ...pdf, pages: [{ url: "keryx-media://1.webp", w: 4, h: 3 }, { url: "keryx-media://2.webp", w: 4, h: 3 }] });
    assert.deepEqual([pages.blocked, pages.kind, pages.slides.length, pages.op], [undefined, "presentation", 2, "content.show"]);
    // In a sequence, never.
    assert.deepEqual(stageFromMediaList([clip, pdf]).args.items.map((i) => i.id), ["m1"]);
});

test("a file with its synced lyrics goes out with them; with two, the operator chooses", () => {
    const synced = (id) => ({ ...song, id, title: `Letra ${id}`, audio_url: clip.file_url, slides: [{ text: "Primeira", start: 5 }, { text: "Segunda", start: 20 }] });
    const one = stageFromMedia(clip, { songs: [song, synced("a")], ref: { serviceItemId: "i1" } });
    assert.deepEqual([one.kind, one.op, one.args.ref.songId, one.args.ref.serviceItemId, one.args.ref.mediaId], ["lyrics", "content.show", "a", "i1", "m1"]);
    const two = stageFromMedia(clip, { songs: [synced("a"), synced("b")] });
    assert.equal(two.blocked, "Escolha a versão da letra para este arquivo.", "never the bare video");
    assert.deepEqual(two.versions.map((v) => v.args.ref.songId), ["a", "b"]);
    assert.equal(stageFromMedia(clip, { songs: [synced("a")], toVideo: true }).op, "video.show", "to the video screens it is the clip alone");
    assert.equal(stageFromMedia({ ...clip, missing: true }, { songs: [synced("a")] }).op, "media.show", "a file that is not here says so");
});

test("Voltar ao anterior: back as it was, on its slide", () => {
    let live = send(stageAt(stageFromSong(song), 1));
    live = send(stageFromMedia(clip), live, T0 + 1000);
    live = send(stageFromPiece({ id: "n1", type: "announcement", text: "Oi" }), live, T0 + 2000);
    live = send(stageFromTool("timer", { minutes: 5 }), live, T0 + 3000);
    live = applyOp(live, "clear", {}, T0 + 4000);
    const back = Object.fromEntries(live.history.map((h) => [h.layer, stageFromHistory(h, restoreArgs)]));
    assert.deepEqual([back.content.kind, back.content.index, back.content.meta], ["lyrics", 1, "Esteve no ar"]);
    assert.equal(currentSlide(send(back.content).content).text, "Segunda");
    assert.deepEqual([back.communication.kind, back.media.op, back.tool.op], ["piece", "media.show", "tool.show"]);
    for (const [layer, stage] of Object.entries(back)) assert.equal(mainLayer(send(stage, live, T0 + 5000)), layer);
});

test("the row that wears No ar is the item on the screens", () => {
    const stages = [stageFromSong(song), stageFromMedia(clip), stageFromPiece({ id: "n1", type: "announcement", text: "Oi" })];
    for (const stage of stages) assert.equal(liveStageId(send(stage)), stage.id);
    assert.equal(liveStageId(null), null);
    assert.equal(liveStageId(emptyState(T0)), null);
});

test("the church's Bíblia look, stamped at the send, is the one a move compares", () => {
    const look = lookDefaults({ bible_show_reference: false }).bible;
    const stage = stageFromVerses({ ...john, nums: [16], look });
    const [op, args] = stageOp(stage);
    const live = applyOp(emptyState(T0), op, withLookDefaults(op, args, lookDefaults({ bible_show_reference: false })), T0);
    assert.equal(stageFromVerses({ ...john, nums: [17], onAir: live.content, look }).op, "content.goTo");
    assert.equal(stageFromVerses({ ...john, nums: [17], onAir: live.content, look: lookDefaults({ bible_show_reference: true }).bible }).op, "content.show");
});
