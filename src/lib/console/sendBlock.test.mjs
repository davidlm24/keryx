import test from "node:test";
import assert from "node:assert/strict";
import { sendBlock, missingSay, soundLost, withoutLostSound } from "./sendBlock.js";
import { stageFromSong, stageFromMedia } from "./stage.js";
import { songForTake } from "./mediaTakes.js";

const url = "keryx-media://hino.mp3";
const song = { id: "s1", title: "Hino", lyrics: "Um\n\nDois", audio_url: url, follow_mode: "marks", start_at: 2, end_at: 100, slides: [{ text: "Um", start: 5 }, { text: "Dois", start: 20 }], mediaMissing: true };

test("a song whose playback is gone still shows its lyrics, without the sound (DEZ-377)", () => {
    const stage = stageFromSong(song, { serviceItemId: "i1" });
    assert.equal(stage.missing, true);
    assert.equal(sendBlock(stage), null, "a song is never refused for its playback");
    assert.equal(soundLost(stage), true);
    const alone = withoutLostSound(stage);
    assert.equal(alone.playback, null);
    assert.equal(alone.video, null);
    for (const k of ["follow", "ends", "starts", "introMode"]) assert.equal(k in alone.args, false, `${k} goes with the sound: nothing would ever move the slide`);
    assert.equal(alone.args.slides, stage.args.slides);
    assert.equal(alone.args.ref.serviceItemId, "i1");
    assert.match(missingSay(stage), /a letra vai ao ar sem o som/);
});

test("what still waits: the sync's file, a version not here, a file of the Mídia", () => {
    const stage = stageFromSong(song);
    assert.equal(sendBlock(stage, { pending: new Set([url]) }).code, "syncing");
    const row = { id: "m1", type: "audio", file_url: "keryx-media://g.mp3", take_id: "g", takes: [{ id: "g", key: "G", file_url: "keryx-media://g.mp3" }, { id: "a", key: "A", file_url: "keryx-media://a.mp3", missing: true }] };
    const inA = stageFromSong(songForTake({ ...song, mediaMissing: false }, row, "a"));
    assert.equal(sendBlock(inA).code, "missing", "the version an item picked is refused like any missing file (2026-12-19)");
    const file = stageFromMedia({ id: "m2", type: "audio", file_url: url, title: "Hino", missing: true });
    assert.equal(sendBlock(file).code, "missing");
    assert.match(missingSay(file), /Localize o arquivo/);
    const fine = stageFromSong({ ...song, mediaMissing: false });
    assert.equal(withoutLostSound(fine), fine);
});
