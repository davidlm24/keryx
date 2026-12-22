import test from "node:test";
import assert from "node:assert/strict";
import { sendBlock, missingSay, preparedSay, MISSING_SAY } from "./sendBlock.js";
import { stageFromSong, stageFromMedia, stageFromMaterial, stageOp } from "./stage.js";
import { noPlaybackSay } from "./songStage.js";
import { songForTake } from "./mediaTakes.js";
import { applyOp, currentSlide, emptyState } from "../../../shared/live-state.mjs";

const url = "keryx-media://hino.mp3";
const song = { id: "s1", title: "Hino", lyrics: "Um\n\nDois", audio_url: url, follow_mode: "marks", start_at: 2, end_at: 100, slides: [{ text: "Um", start: 5 }, { text: "Dois", start: 20 }], mediaMissing: true };

test("a song whose playback is gone still shows its lyrics, without the sound (DEZ-377)", () => {
    const stage = stageFromSong(song, { serviceItemId: "i1" });
    assert.equal(sendBlock(stage), null, "a song is never refused for its playback");
    assert.equal(stage.missing, undefined);
    assert.equal(stage.playback, null);
    assert.equal(stage.video, null);
    for (const k of ["ends", "starts", "introMode"]) assert.equal(stage.args[k], undefined, `${k} goes with the sound`);
    // Nothing waits for a sound that will not play: its marks are the live
    // clock's, for when the operator starts it, and slide 1 is on at once.
    assert.equal(stage.args.follow?.url, undefined);
    const [op, args] = stageOp(stage);
    const live = applyOp(emptyState(1000), op, args, 1000);
    assert.equal(currentSlide(live.content)?.text, "Um");
    assert.equal(currentSlide(applyOp(live, "content.next", {}, 2000).content)?.text, "Dois", "the arrows walk it");
    assert.deepEqual(stage.args.slides.map((s) => s.text), stageFromSong({ ...song, mediaMissing: false }).args.slides.map((s) => s.text));
    assert.equal(stage.args.ref.serviceItemId, "i1");
    assert.match(preparedSay(stage), /vai ao ar sem o playback/);
});

test("what still waits: the sync's file, a file of the Mídia", () => {
    // A stage that names a file still on its way (an aviso's, a list's, the theme's).
    const fine = stageFromSong({ ...song, mediaMissing: false });
    assert.equal(sendBlock(fine), null);
    assert.equal(sendBlock(fine, { pending: new Set([url]) }).code, "syncing");
    const file = stageFromMedia({ id: "m2", type: "audio", file_url: url, title: "Hino", missing: true });
    assert.equal(sendBlock(file).code, "missing", "there the file is the item");
    // Localizar… is in the Mídia, and every message says so (DEZ-228).
    for (const said of [sendBlock(file).message, missingSay(file), MISSING_SAY]) assert.match(said, /abra a Mídia e use Localizar…/i);
    assert.match(missingSay(file), /Hino/);
    const version = { id: "m1", type: "audio", title: "Playback", file_url: "keryx-media://g.mp3", take_id: "g", takes: [{ id: "g", key: "G", file_url: "keryx-media://g.mp3" }, { id: "a", key: "A", file_url: "keryx-media://a.mp3", missing: true }] };
    assert.equal(sendBlock(stageFromMedia(version, { takeId: "a" })).code, "missing", "the version a Mídia item picked is refused like any missing file (2026-12-19)");
});

test("a material of the Escola with no file: nothing of it is in the Mídia, so it says to edit the material", () => {
    const m = stageFromMaterial({ id: "b1", type: "video", title: "Davi" });
    assert.equal(sendBlock(m).code, "missing");
    for (const said of [sendBlock(m).message, missingSay(m)]) assert.equal(said, "“Davi” não tem arquivo: edite o material.");
    // It has one, and that one is gone: it may be in no row of the Mídia ("Do computador…").
    const url = "http://127.0.0.1:7700/media/davi.mp4";
    const gone = stageFromMaterial({ id: "b1", type: "video", title: "Davi", video_url: url }, [{ file_url: url, missing: true }]);
    for (const said of [sendBlock(gone).message, missingSay(gone)]) assert.equal(said, "Arquivo não encontrado: Davi. Edite o material.");
});

test("a song on a version of its playback that is not here goes with its lyrics alone, never with another version (DEZ-131, DEZ-374)", () => {
    const row = { id: "m1", type: "audio", file_url: "keryx-media://g.mp3", take_id: "g", takes: [{ id: "g", key: "G", file_url: "keryx-media://g.mp3" }, { id: "a", key: "A", file_url: "keryx-media://a.mp3", missing: true }] };
    const inA = stageFromSong(songForTake({ ...song, mediaMissing: false }, row, "a"));
    assert.equal(sendBlock(inA), null);
    assert.equal(inA.takeId, "a", "it stays the version picked, for when its file arrives");
    assert.deepEqual([inA.playback, inA.video], [null, null]);
    assert.equal(/keryx-media:/.test(JSON.stringify(inA)), false, "neither its file nor the default's");
    assert.match(preparedSay(inA), /vai ao ar sem o playback/);
});

test("Por tempo follows no sound: with its playback gone the slides still advance", () => {
    const timed = stageFromSong({ ...song, follow_mode: "time", slide_seconds: 8 });
    assert.deepEqual(timed.args.follow, { source: "time", each: 8, length: 16 });
    assert.equal(timed.playback, null);
    assert.equal(timed.args.ends, undefined);
});

test("what putting it in the Prévia says: coming, gone, or nothing", () => {
    const file = stageFromMedia({ id: "m2", type: "audio", file_url: url, title: "Hino", missing: true, syncing: true });
    assert.match(preparedSay(file, new Set([url])), /ainda está baixando da sincronização · vai ao ar quando terminar/, "a syncing file is marked missing too");
    assert.equal(preparedSay(file, new Set()), missingSay(file));
    // A song does not wait: it says it goes without the playback, coming or gone, once.
    const coming = stageFromSong({ ...song, mediaSyncing: true });
    assert.match(preparedSay(coming, new Set([url])), /vai ao ar sem o playback: o arquivo ainda está baixando da sincronização/);
    const gone = stageFromSong(song);
    assert.equal(preparedSay(gone, new Set()), noPlaybackSay(gone));
    assert.equal(preparedSay({ ...gone, index: 1 }, null, gone), null, "walking its slides says nothing");
    assert.equal(preparedSay(stageFromSong({ ...song, mediaMissing: false })), null);
    assert.equal(preparedSay(null), null);
});
