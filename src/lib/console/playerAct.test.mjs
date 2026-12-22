import test from "node:test";
import assert from "node:assert/strict";
import { applyOp, emptyState, livePosition, playbackPlan } from "../../../shared/live-state.mjs";
import { playerAct, playerOver } from "./playerAct.js";

const T0 = 1_000_000;
const S = 1000;
const LENGTH = 240;
const url = "keryx-media://fundo.mp3";
const start = (op, args) => applyOp(emptyState(T0), op, args, T0);
// What the sound engine's element, stopped at the file's end, does with it.
const plan = (live, now) => playbackPlan({ currentTime: LENGTH, paused: true, ended: true, duration: LENGTH }, live.audio.playback, now);
const act = (live, action, now, extra = {}) => {
    const op = playerAct({ live, layer: "audio", action, now, reported: LENGTH, ...extra });
    return op ? applyOp(live, op[0], op[1], now) : live;
};

// A fundo musical of 4 min that ended 160 s ago (audit DEZ-391): the file's end
// is only marked, its clock runs on.
const single = applyOp(start("audio.show", { url, title: "Fundo", bed: true }), "audio.ended", { url }, T0 + LENGTH * S);
// A list stops, paused, at its last track.
const list = applyOp(start("audio.playlist", { items: [{ url: "keryx-media://a.mp3" }, { url }], index: 1 }), "audio.advance", { fromIndex: 1 }, T0 + LENGTH * S);

test("a finished file or list: Tocar starts it again, at once (DEZ-391)", () => {
    const now = T0 + 400 * S;
    for (const live of [single, list]) {
        assert.equal(playerOver(live, "audio", now, LENGTH), true);
        // Space and the menu know no length: the end's mark is enough.
        for (const extra of [{}, { reported: null }]) {
            const again = act(live, "toggle", now, extra);
            assert.deepEqual([again.audio.playback.paused, again.audio.playback.position, again.audio.playback.at], [false, 0, now]);
            assert.deepEqual(plan(again, now), { volume: 1, seek: 0, play: true });
            assert.equal(playerOver(again, "audio", now + 9 * S, LENGTH), false, "the old mark is of the time before");
            // Then the button is Pausar and Tocar again.
            const held = act(again, "toggle", now + 10 * S);
            assert.deepEqual([held.audio.playback.paused, held.audio.playback.position], [true, 10]);
            assert.equal(livePosition(act(held, "toggle", now + 20 * S).audio.playback, now + 21 * S), 11);
        }
    }
    // At the Início, when it has one: the Mídia row's, or the song's.
    const rows = [{ id: "m1", type: "audio", file_url: url, start_at: 4 }];
    const cut = applyOp(start("audio.show", { url, id: "m1" }), "audio.ended", { url }, T0 + LENGTH * S);
    assert.equal(act(cut, "toggle", now, { rows }).audio.playback.position, 4);
    // Its second end is an end too (the Setlist automática reads the mark).
    const again = act(single, "toggle", now);
    assert.equal(applyOp(again, "audio.ended", { url }, now + LENGTH * S).ended.at, now + LENGTH * S);
});

test("a finished file: −10 counts from its end, not from the clock that ran on", () => {
    const now = T0 + 400 * S;
    const back = act(single, "back", now);
    assert.equal(back.audio.playback.position, LENGTH - 10);
    assert.deepEqual(plan(back, now), { volume: 1, seek: LENGTH - 10, play: true });
    assert.equal(act(list, "back", now).audio.playback.position, LENGTH - 10);
});

test("while it plays: the buttons as they were, kept after the Início and within the length", () => {
    const live = start("audio.show", { url, id: "m1" });
    const at = (sec) => T0 + sec * S;
    assert.equal(playerOver(live, "audio", at(100), LENGTH), false);
    assert.equal(playerOver(live, "audio", at(241), LENGTH), true, "past the file's own length, no mark yet");
    assert.equal(playerOver(live, "audio", at(241)), false, "nothing says how long it is");
    assert.equal(act(live, "toggle", at(100)).audio.playback.paused, true);
    assert.equal(act(live, "forward", at(100)).audio.playback.position, 110);
    const rows = [{ id: "m1", type: "audio", file_url: url, start_at: 30 }];
    assert.equal(act(live, "back", at(35), { rows }).audio.playback.position, 30);
    assert.equal(act(live, "prev", at(35), { rows }).audio.playback.position, 30);
    assert.equal(act(live, "seek", at(35), { pos: 500 }).audio.playback.position, LENGTH);
    assert.equal(playerAct({ live, layer: "audio", action: "volume", now: at(1), volume: 0.4 })[1].volume, 0.4);
    assert.equal(playerAct({ live, layer: null, action: "toggle", now: at(1) }), null);
    assert.equal(playerOver(null, "audio", at(1)), false);
});

test("Tocar todos that went round to the same file is playing: Space pauses it", () => {
    const clip = { kind: "video", url: "keryx-media://v.mp4" };
    // A list of one, and one whose first file is also its last.
    for (const items of [[clip], [clip, { kind: "video", url: "keryx-media://b.mp4" }, clip]]) {
        const list = start("media.playlist", { items, index: items.length - 1 });
        const round = applyOp(list, "media.advance", { fromIndex: items.length - 1, shownAt: T0 }, T0 + LENGTH * S);
        const now = T0 + (LENGTH + 5) * S;
        assert.deepEqual([round.ended.layer, round.media.playlistIndex], ["media", 0]);
        assert.equal(playerOver(round, "media", now), false);
        assert.deepEqual(playerAct({ live: round, layer: "media", action: "toggle", now })[1].action, "pause");
    }
});

// The search's ±10 s and the phone's buttons ask with what they have, no end
// of their own: the part the church cut stays cut on both sides (audit DEZ-015).
test("±10 s from the search or the phone: never before the Início nor past the Fim", () => {
    const at = (sec) => T0 + sec * S;
    // A song's playback, its spoken introduction and its last part cut.
    const song = applyOp(applyOp(emptyState(T0), "content.show", {
        kind: "lyrics", title: "Hino", slides: [{ text: "a" }], starts: { url, at: 20 }, ends: { url, at: 180, fade: 3 },
    }, T0), "audio.show", { url, title: "Hino" }, T0);
    assert.equal(act(song, "back", at(22)).audio.playback.position, 20);
    assert.equal(act(song, "forward", at(175)).audio.playback.position, 180, "not 185: it ended 5 s into the cut part");
    assert.equal(act(song, "seek", at(100), { pos: 200 }).audio.playback.position, 180);
    // Its lyrics taken off (Limpar): the Fim is still the song's.
    const songs = [{ id: "s1", title: "Hino", audio_url: url, start_at: "20", end_at: "180", end_fade: "3" }];
    const sound = start("audio.show", { url, title: "Hino" });
    assert.equal(act(sound, "forward", at(175), { songs }).audio.playback.position, 180);
    // And so is the Início, for every button that goes back to it.
    for (const action of ["back", "prev"]) assert.equal(act(sound, action, at(22), { songs }).audio.playback.position, 20, action);
    assert.equal(act(applyOp(sound, "audio.ended", { url }, at(LENGTH)), "toggle", at(300), { songs }).audio.playback.position, 20);
    // A Mídia file's own.
    const rows = [{ id: "m1", type: "audio", file_url: url, start_at: 20, end_at: 180 }];
    const file = start("audio.show", { url, id: "m1" });
    assert.equal(act(file, "back", at(22), { rows }).audio.playback.position, 20);
    assert.equal(act(file, "forward", at(175), { rows }).audio.playback.position, 180);
    // An Escola material on that file goes on air under its own id: the file's
    // too, never those of a song with its title (DEZ-338).
    const lesson = start("audio.show", { url, id: "bm1", title: "Hino" });
    const theSong = [{ ...songs[0], start_at: "5", end_at: "100" }];
    assert.equal(act(lesson, "back", at(22), { rows, songs: theSong }).audio.playback.position, 20);
    assert.equal(act(lesson, "forward", at(175), { rows, songs: theSong }).audio.playback.position, 180);
    // A Fim marked past the file's length: the file's end.
    assert.equal(act(file, "forward", at(235), { rows: [{ ...rows[0], end_at: 999 }] }).audio.playback.position, LENGTH);
    // No length told yet: the song's own, else no end at all.
    const followed = { ...song, content: { ...song.content, ends: null, follow: { source: "playback", url, length: 200 } } };
    assert.equal(act(followed, "forward", at(195), { reported: null }).audio.playback.position, 200);
    assert.equal(act(sound, "forward", at(195), { reported: null }).audio.playback.position, 205);
});

// Desfazer of the end the Fim made: the song is put back past it on purpose and
// plays on, so +10 s never takes it back to the Fim, where it would end again.
test("a song put back past its Fim: ±10 s count from where it is", () => {
    const at = (sec) => T0 + sec * S;
    const shown = (follow) => applyOp(applyOp(emptyState(T0), "content.show", { kind: "lyrics", title: "Hino", slides: [{ text: "a", start: 5 }], ends: { url, at: 180, fade: 3 }, ...(follow ? { follow } : {}) }, T0), "audio.show", { url, title: "Hino" }, T0);
    const live = shown(null);
    assert.equal(act(live, "forward", at(190)).audio.playback.position, 200);
    assert.equal(act(live, "back", at(195)).audio.playback.position, 185);
    assert.equal(act(live, "seek", at(190), { pos: 210 }).audio.playback.position, 210, "the phone's bar is the whole file");
    assert.equal(act(live, "forward", at(235)).audio.playback.position, LENGTH);
    // Its letra automática is as long as the Fim and its fade: no length of the file.
    assert.equal(act(shown({ source: "audio", url, length: 183 }), "forward", at(190), { reported: null }).audio.playback.position, 200);
    // At the Fim, not past it: it stays there.
    assert.equal(act(live, "forward", at(180)).audio.playback.position, 180);
});
