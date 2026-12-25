import test from "node:test";
import assert from "node:assert/strict";
import { airBack, backStage } from "./airBack.js";
import { historyStage, undoEndOps } from "./restore.js";
import { stageOp } from "./stage.js";
import { sendOps } from "./sendChain.js";
import { withItsSound } from "./songBack.js";
import { songStage } from "./songStage.js";
import { applyOp, emptyState, mainLayer } from "../../../shared/live-state.mjs";
import { withBatch } from "../../../shared/live-batch.mjs";
import { normalizePref } from "../outputPrefs.js";
import { textHidden } from "./caption.js";
import { itemOnAir } from "./setlist.js";

const T0 = 1_000_000;
const run = (ops, state = emptyState(T0)) => ops.reduce((s, [op, args, now = T0]) => applyOp(s, op, args, now), state);
const slides = [{ text: "um" }, { text: "dois" }, { text: "três" }];
const song = { kind: "lyrics", title: "Hino de exemplo", slides };
const passage = (title) => ({ kind: "bible", title, slides: [{ text: "Porque Deus amou o mundo" }] });
const VIDEO = { kind: "video", url: "keryx-media://clipe.mp4", title: "Testemunho" };
// Pressed: its own ops, or the entry sent as the console's send does.
const press = (s, at = T0 + 99_000) => {
    const { entry, ops } = airBack(s);
    return (ops || [stageOp(historyStage(entry, []))]).reduce((acc, [op, args]) => applyOp(acc, op, args, at), s);
};

test("the wrong item sent over the song: back to the song, at the slide it stopped on (UX-008)", () => {
    for (const wrong of [["content.show", { ...song, title: "Outra música" }, T0 + 20], ["content.show", passage("João 3:16"), T0 + 20]]) {
        const s = run([["content.show", song], ["content.goTo", { index: 1 }, T0 + 10], wrong]);
        const back = airBack(s);
        assert.equal(back.label, "Hino de exemplo · 2/3");
        assert.equal(back.where, "Vai direto ao ar, no slide em que estava");
        assert.equal(back.ops, null, "it goes on air as any send");
        assert.deepEqual(back.rest, [], "it leaves the list under it");
        const now = press(s);
        assert.deepEqual([now.content.title, now.content.index], ["Hino de exemplo", 1]);
        // Pressed again it goes the other way.
        assert.equal(airBack(now).label, wrong[1].title === "João 3:16" ? "João 3:16" : "Outra música · 1/3");
    }
});

test("an item with no slides says no slide; the rest of the list stays in its order", () => {
    const s = run([["content.show", song], ["media.show", { kind: "image", url: "https://x/a.jpg", title: "Foto do retiro" }, T0 + 10], ["content.show", passage("João 3:16"), T0 + 20]]);
    const back = airBack(s);
    assert.deepEqual([back.label, back.where], ["Foto do retiro", "Vai direto ao ar"]);
    assert.deepEqual(back.rest.map((h) => h.title), ["Hino de exemplo"]);
});

test("something still on air under what came over it is not sent again: what covers it leaves", () => {
    const over = {
        "communication.clear": ["communication.show", { playlist: [{ type: "announcement", text: "Almoço" }] }, T0 + 20],
        "tool.clear": ["tool.show", { mode: "clock" }, T0 + 20],
        "media.clear": ["media.show", VIDEO, T0 + 20],
        // The video channel, where a YouTube link always goes: the history never had the song.
        "video.clear": ["video.show", { kind: "youtube", url: "https://youtu.be/x" }, T0 + 20],
    };
    for (const [clear, show] of Object.entries(over)) {
        // The letra automática walked it meanwhile: it is where the song is now.
        const s = run([["content.show", song], show, ["content.goTo", { index: 2, auto: true }, T0 + 30]]);
        const back = airBack(s);
        assert.deepEqual(back.ops, [[clear, {}]], clear);
        assert.equal(back.label, "Hino de exemplo · 3/3");
        const now = press(s);
        assert.equal(mainLayer(now), "content");
        assert.equal(now.video, null);
        assert.equal(now.content, s.content, "the song never left: its clock and its marks go on");
    }
    // A video under an aviso plays on: never from the start again.
    const s = run([["media.show", VIDEO], ["communication.show", { playlist: [{ type: "announcement", text: "Almoço" }] }, T0 + 20]]);
    assert.deepEqual([airBack(s).label, airBack(s).ops], ["Testemunho", [["communication.clear", {}]]]);
    // Two things over it: what the last one covered, and only the last one leaves.
    const two = run([["content.show", song], ["media.show", VIDEO, T0 + 10], ["tool.show", { mode: "clock" }, T0 + 20]]);
    assert.deepEqual([airBack(two).label, airBack(two).ops], ["Testemunho", [["tool.clear", {}]]]);
    // Tela preta over all of it: on air means seen, as any send.
    const black = applyOp(two, "screen.set", { mode: "black" }, T0 + 30);
    assert.deepEqual([mainLayer(press(black)), press(black).screen], ["media", "show"]);
});

// The other way back (the item sent from the history) shows the text again, as
// every send does: uncovering it alone left the pill on "Texto oculto".
test("the text hidden by Camadas' eye under what came over it: back on air is seen, the slide as it is", () => {
    const over = [
        ["communication.show", { playlist: [{ type: "announcement", text: "Almoço" }] }, T0 + 20],
        ["video.show", { kind: "youtube", url: "https://youtu.be/x" }, T0 + 20],
    ];
    for (const show of over) {
        const s = run([["content.show", song], ["layers.hide", { layer: "content" }, T0 + 10], show]);
        const now = press(s);
        assert.equal(textHidden(now), false, show[0]);
        assert.equal(now.content, s.content, "never sent again");
    }
    // Back to a video under the aviso: the song under both stays hidden.
    const s = run([["content.show", song], ["layers.hide", { layer: "content" }, T0 + 5], ["media.show", VIDEO, T0 + 10], ["communication.show", { playlist: [{ type: "announcement", text: "Almoço" }] }, T0 + 20]]);
    assert.deepEqual([airBack(s).label, airBack(s).ops], ["Testemunho", [["communication.clear", {}]]]);
});

// A YouTube link sent by mistake over anything but a song: the first row said
// the song under the picture, took the picture off and left the wrong clip up.
test("a clip over a picture, an aviso or a timer: the clip leaves, and what it covered is there", () => {
    const clip = (at) => ["video.show", { kind: "youtube", url: "https://youtu.be/x", title: "Link errado", transition: { mode: "fade", ms: 300 } }, at];
    const over = {
        "Foto do retiro": ["media.show", { kind: "image", url: "https://x/a.jpg", title: "Foto do retiro" }, T0 + 10],
        Aviso: ["communication.show", { playlist: [{ type: "announcement", text: "Almoço" }] }, T0 + 10],
        Timer: ["tool.show", { mode: "timer", durationMs: 60_000 }, T0 + 10],
    };
    for (const [label, show] of Object.entries(over)) {
        const s = run([["content.show", song], show, clip(T0 + 20)]);
        const back = airBack(s);
        assert.deepEqual([back.label, back.where, back.ops], [label, "Vai direto ao ar", [["video.clear", {}]]]);
        assert.deepEqual(back.rest.map((h) => h.title), ["Hino de exemplo"], "what was before it stays in the list");
        const now = press(s);
        assert.equal(now.video, null, label);
        assert.equal(mainLayer(now), mainLayer(s), "what it covered never left");
    }
    // The clip's sound stopped the video that was playing: that is what the
    // church saw just before, not the song under it.
    const s = run([["content.show", song], ["media.show", VIDEO, T0 + 10], clip(T0 + 20)]);
    assert.deepEqual([airBack(s).label, airBack(s).ops, airBack(s).rest.map((h) => h.title)], ["Testemunho", null, ["Hino de exemplo"]]);
    // A clip only the Vídeo screens show: the song is on the Projeção, and what
    // was there before it is the item to go back to.
    const letters = normalizePref({ screen_path: "/Projection", content_rule: { kinds: ["lyrics", "bible"], top: {}, empty: "wall" } });
    const apart = run([["content.show", { ...song, title: "Antes" }], ["content.show", song, T0 + 10], clip(T0 + 20)]);
    assert.equal(airBack(apart).label, "Hino de exemplo · 1/3");
    assert.deepEqual([airBack(apart, letters).label, airBack(apart, letters).ops], ["Antes · 1/3", null]);
});

test("a clip that came with its song covers nothing of it", () => {
    const s = run([["content.show", { ...song, title: "Antes" }], ["video.show", VIDEO, T0 + 20], ["content.show", song, T0 + 20]]);
    assert.equal(airBack(s).label, "Antes · 1/3");
    assert.equal(airBack(s).ops, null);
});

test("a text sent over a video that plays on as sound: the picture again, at the second it is", () => {
    const s = run([["content.show", song], ["media.show", VIDEO, T0 + 100], ["media.toAudio", {}, T0 + 9000], ["content.show", { ...song, title: "Outra música" }, T0 + 9004]]);
    assert.equal(airBack(s).label, "Testemunho");
    const now = press(s, T0 + 20_100);
    assert.equal(now.media.url, VIDEO.url);
    assert.equal(now.media.playback.position, 20);
    // It is on the screens now: the list's first is never the item on air.
    assert.equal(airBack(now).label === "Testemunho", false);
});

// As the console does it: the send's own operations as one change, each with
// the church's fade, and the row pressed through backStage.
const PLAYBACK = "keryx-media://hino.mp3";
const HYMN = { id: "s", title: "Hino", audio_url: PLAYBACK, follow_mode: "marks", lyrics: "a\n\nb\n\nc", slides: [{ text: "a", start: 5 }, { text: "b", start: 20 }, { text: "c", start: 40 }] };
const LISTS = { songs: [HYMN], media: [{ id: "m", title: "Hino", type: "audio", file_url: PLAYBACK, duration: 200 }] };
const change = (s, ops, now) => withBatch(applyOp)(s, "batch", { ops: ops.map((it) => { const { op, args } = Array.isArray(it) ? { op: it[0], args: it[1] } : it; return { ...(Array.isArray(it) ? {} : it), op, args: /^(content|session)\./.test(op) ? args : { transition: { mode: "fade", ms: 300 }, ...args } }; }) }, now);
const send = (s, stage, now) => { const full = withItsSound(stage, LISTS); const [op, args] = stageOp(full); return change(s, sendOps(full, { op, args, live: s, now }), now); };
const pressed = (s, now) => { const row = airBack(s); const stage = backStage(row, s, LISTS, now); return stage ? send(s, stage, now) : change(s, row.ops, now); };
const other = (op, args) => ({ op, args, slides: args.slides || [], index: 0, title: args.title || "" });
const TAKES = [other("tool.show", { mode: "timer", durationMs: 60_000 }), other("media.show", { kind: "image", url: "https://x/a.jpg", title: "Foto" }), other("communication.show", { playlist: [{ type: "announcement", text: "Almoço" }] }), other("content.show", passage("João 3:16"))];

test("a song whose music the video over it stopped comes back with it, at its slide (mark 25)", () => {
    const hymn = applyOp(send(emptyState(T0), { ...songStage(HYMN) }, T0), "content.goTo", { index: 1 }, T0 + 1000);
    for (const layer of ["media.show", "video.show"]) {
        const covered = change(hymn, [[layer, VIDEO]], T0 + 2000);
        assert.equal(covered.audio, null, "one sound at a time");
        const now = pressed(covered, T0 + 9000);
        assert.deepEqual([mainLayer(now), now.media, now.video, now.content.title, now.content.index], ["content", null, null, "Hino", 1], layer);
        assert.deepEqual([now.audio?.url, now.audio?.playback.position, now.audio?.playback.paused], [PLAYBACK, 20, false], layer);
    }
    // The clip's own sound going on under a timer is not the song's.
    const timer = send(change(hymn, [["video.show", VIDEO]], T0 + 2000), TAKES[0], T0 + 5000);
    assert.equal(timer.audio.url, VIDEO.url);
    assert.equal(pressed(timer, T0 + 9000).audio.url, PLAYBACK);
    // Its music never stopped (a timer over it), or it has none: only the cover leaves.
    const under = send(hymn, TAKES[0], T0 + 2000);
    assert.equal(backStage(airBack(under), under, LISTS, T0 + 9000), null);
    assert.equal(pressed(under, T0 + 9000).audio, under.audio);
    const mute = change(run([["content.show", song]]), [["media.show", VIDEO]], T0 + 2000);
    assert.equal(backStage(airBack(mute), mute, LISTS, T0 + 9000), null);
});

test("whatever took the screens from a video that plays on as sound: the first row is the video, the song under it stays (marks 17 and 31)", () => {
    const covered = change(send(emptyState(T0), { ...songStage(HYMN) }, T0), [["media.show", { ...VIDEO, duration: 100 }]], T0 + 2000);
    for (const stage of TAKES) {
        const s = send(covered, stage, T0 + 5000);
        assert.deepEqual([s.audio.url, s.media?.url === VIDEO.url], [VIDEO.url, false], stage.op);
        assert.equal(airBack(s).label, "Testemunho", stage.op);
        const now = pressed(s, T0 + 9000);
        assert.deepEqual([mainLayer(now), now.media.url, now.media.playback.position, now.audio], ["media", VIDEO.url, 7, null], stage.op);
        assert.equal(now.content?.title, stage.op === "content.show" ? undefined : "Hino", stage.op);
    }
});

// Esc and its Desfazer put the item back with another time: the first row was
// that very item, and the click sent it again over itself.
test("after Esc and its Desfazer the first row is what was there before, never the item on air", () => {
    const undone = (s, at = T0 + 20_000) => {
        const gone = change(s, [["clear", {}]], at);
        const ops = undoEndOps(s, gone.updatedAt, null, null, gone).map(([op, args, more]) => ({ op, args, ...more }));
        return withBatch(applyOp)(gone, "batch", { ops }, at + 3000);
    };
    const wrong = { ...songStage(HYMN), id: "song:z", title: "Outra", args: { ...songStage(HYMN).args, title: "Outra", ref: { songId: "z" } } };
    const s = undone(send(send(emptyState(T0), songStage(HYMN), T0), wrong, T0 + 5000));
    assert.equal(s.content.title, "Outra");
    assert.equal(airBack(s).label, "Hino · 1/3");
    // Walked since: still it.
    assert.equal(airBack(applyOp(s, "content.goTo", { index: 2 }, T0 + 30_000)).label, "Hino · 1/3");
    // A video too; and with nothing before it, no row.
    const clip = undone(change(run([["content.show", song]]), [["media.show", VIDEO]], T0 + 5000));
    assert.deepEqual([clip.media.url, airBack(clip).label], [VIDEO.url, "Hino de exemplo · 1/3"]);
    assert.equal(airBack(undone(send(emptyState(T0), songStage(HYMN), T0))), null);
    // Under the timer that came back with it: the timer leaves, the song is not sent again.
    const under = undone(send(send(emptyState(T0), songStage(HYMN), T0), TAKES[0], T0 + 5000));
    assert.deepEqual([airBack(under).label, airBack(under).ops], ["Hino · 1/3", [["tool.clear", {}]]]);
    // Sent again over itself by mistake: the slide it was on is a place to go back to.
    const twice = change(run([["content.show", song], ["content.goTo", { index: 1 }, T0 + 10]]), [["content.show", song]], T0 + 5000);
    assert.equal(airBack(twice).label, "Hino de exemplo · 2/3");
});

// The item sent by mistake had moved the Setlist: Hino back on the screens,
// the list stayed on the Aviso, the Próximo skipped it and the Autoplay never
// saw the song end.
test("the first row takes the Setlist back too, whatever puts the song back", () => {
    const items = [{ id: "i1", type: "SONG", contentId: "s" }, { id: "i2", type: "ANNOUNCEMENT", contentId: "av" }, { id: "i3", type: "SONG", contentId: "z" }];
    const item = (i) => ({ serviceItemId: items[i].id, serviceItemIndex: i, serviceId: "culto" });
    const inList = songStage(HYMN, item(0));
    const wrong = {
        aviso: other("communication.show", { item: { id: "av", type: "announcement", text: "Almoço" }, ref: item(1) }),
        timer: other("tool.show", { mode: "timer", durationMs: 60_000, ref: item(1) }),
        // The clip stops its playback, so the song is sent again with it.
        video: other("media.show", { ...VIDEO, ref: item(1) }),
    };
    for (const [name, stage] of Object.entries(wrong)) {
        const on = send(emptyState(T0), inList, T0);
        const s = send(on, stage, T0 + 5000);
        assert.equal(s.session.itemId, "i2", name);
        const now = pressed(s, T0 + 9000);
        assert.deepEqual([mainLayer(now), now.session.itemId, now.session.itemIndex, itemOnAir(now, items)], ["content", "i1", 0, true], name);
    }
    // Sent from the Biblioteca, or still the Setlist's own item: nothing of it changes.
    const loose = send(send(emptyState(T0), songStage(HYMN), T0), wrong.aviso, T0 + 5000);
    assert.deepEqual(airBack(loose).ops, [["communication.clear", {}]]);
    const same = send(send(emptyState(T0), inList, T0), other("tool.show", { mode: "clock" }), T0 + 5000);
    assert.deepEqual(airBack(same).ops, [["tool.clear", {}]]);
    // Another culto's item is that culto's session, as sendOps marks it.
    assert.deepEqual(airBack(send(send(emptyState(T0), inList, T0), wrong.aviso, T0 + 5000)).ops.at(-1), ["session.item", { itemId: "i1", index: 0, serviceId: "culto" }, { optional: true }]);
});

test("after Esc the first is what it took off; a tool has its name; nothing yet, nothing", () => {
    const s = run([["content.show", song], ["clear", {}, T0 + 10]]);
    assert.equal(airBack(s).label, "Hino de exemplo · 1/3");
    assert.equal(press(s).content.title, "Hino de exemplo");
    assert.equal(airBack(run([["tool.show", { mode: "clock" }], ["tool.clear", {}, T0 + 10]])).label, "Relógio", "never the live state's own word");
    assert.equal(airBack(run([["content.show", song]])), null);
    assert.equal(airBack(null), null);
});
