import { test } from "node:test";
import assert from "node:assert/strict";
import { createRemoteRunner as makeRunner, REMOTE_HANDLERS } from "./remoteRunner.js";
import { PROTOCOL } from "./remote.js";
import { sendBlock, LOCKED_SAY } from "./sendBlock.js";
import { createAsks } from "./sendChain.js";
import { rememberPlace, withPlace } from "./setlistPlace.js";
import { normalizePref } from "../outputPrefs.js";

const M = PROTOCOL.messages;

// Main says who asked with every command (remoteRelay.cjs): the Controle
// here, unless a test says another role.
const createRemoteRunner = (deps) => {
    const { run, answer } = makeRunner(deps);
    const from = (command) => ({ role: "control", ...command });
    return { run: (command) => run(from(command)), answer: (command) => answer(from(command)) };
};

// A console made of fakes: what it was asked to do is in `calls`, what it
// said in `said`.
function fakeConsole(over = {}) {
    const calls = [];
    const said = [];
    const verses = Array.from({ length: 30 }, (_, i) => ({ number: i + 1, text: `Versículo ${i + 1} ${"palavra ".repeat(20).trim()}` }));
    const items = [
        { id: "sec", type: "SECTION", title: "Louvor" },
        { id: "a", type: "SONG", title: "Hino", contentId: "s1" },
        { id: "t", type: "TEXT", title: "Avisos" },
    ];
    // The order things were asked for, as useConsole keeps it (createAsks).
    const asks = createAsks();
    const d = {
        ask: asks.ask,
        mayGo: asks.may,
        cur: { screen: "show", locked: false, content: { kind: "lyrics", title: "Hino", slides: [{ text: "a" }, { text: "b" }], index: 0, ref: { serviceItemId: "a" } }, session: { itemId: "a" }, history: [] },
        live: () => d.cur,
        now: () => 1000,
        lockedSay: LOCKED_SAY,
        service: { id: "svc", title: "Culto", date: "2026-10-19" },
        items,
        rows: null,
        prefs: { bible_verses_per_slide: "auto" },
        playerPick: null,
        songs: [{ id: "s1", title: "Hino", artist: "X" }],
        media: [{ id: "m1", type: "video", title: "Vinheta", file_url: "keryx-media://v.mp4" }, { id: "m2", type: "image", title: "Foto", missing: true }],
        pieces: [{ id: "p1", title: "Bem-vindos", type: "announcement" }],
        materials: [{ id: "x1", title: "Lição" }],
        themes: [],
        alertPresets: [{ id: "ap", message: "Carro com farol aceso" }],
        timerPresets: [],
        loaded: { songs: true, media: true, pieces: true },
        app: () => "0.2.20",
        bible: async () => ({ version: "ARA", installed: ["ARA"] }),
        reportedDuration: () => 120,
        callOp: async (op, args) => { asks.heard(op, args); calls.push(["callOp", op, args]); },
        liveOp: async (op, args) => { asks.heard(op, args); calls.push(["liveOp", op, args]); },
        clearText: async () => { asks.heard("text.clear"); calls.push(["clearText"]); },
        say: (message, action) => said.push([message, action]),
        end: async (opts) => { asks.heard("clear"); calls.push(["end", opts]); return true; },
        undo: () => { calls.push(["undo"]); return d.canUndo; },
        canUndo: true,
        // The console's send: the real checks (sendBlock), then on air.
        sendStage: async (stage, opts) => {
            calls.push(["sendStage", stage, opts]);
            const block = sendBlock(stage, { locked: d.cur.locked });
            if (block) { opts?.why?.(block); return false; }
            return true;
        },
        buildStage: async (item, index) => ({ id: item.id, title: item.title, index }),
        referenceVerses: async (ref, version) => { calls.push(["referenceVerses", ref, version]); return { version: version || "ARA", verses }; },
        // The real ones (stage.js) cannot load under node:test.
        stages: {
            song: (row) => ({ id: `song:${row.id}`, title: row.title }),
            media: (row, o) => ({ id: `media:${row.id}`, title: row.title, missing: Boolean(row.missing), toVideo: o.toVideo }),
            piece: (row) => ({ id: `piece:${row.id}`, title: row.title }),
            material: (row) => ({ id: `material:${row.id}`, title: row.title }),
            verses: (args) => { calls.push(["verses", args]); return args.nums.length ? { id: "bible", title: "João 3", nums: args.nums } : null; },
            tool: (mode, { minutes }) => ({ id: `tool:${mode}`, title: mode === "timer" ? `Timer ${minutes} min` : mode }),
        },
        ...over,
    };
    d.calls = calls;
    d.said = said;
    return d;
}
const run = (d, action, args, v = 2) => createRemoteRunner(d).run({ action, args, v });
// The Setlist item sent last (null: none yet), still on air or not.
const sent = (d, itemId, onAir = true) => { d.cur = { ...d.cur, session: { itemId }, content: onAir ? { ...d.cur.content, ref: { serviceItemId: itemId } } : null }; return d; };
const lock = (d) => { d.cur = { ...d.cur, locked: true }; return d; };
const playing = (d, extra = {}) => { d.cur = { ...d.cur, media: { kind: "video", url: "http://x/media/v.mp4", title: "Vinheta", playback: { paused: false, position: 30, at: 1000 }, shownAt: 5, ...extra } }; return d; };

test("there is a handler for every action of the contract, and nothing else", () => {
    assert.deepEqual(Object.keys(REMOTE_HANDLERS).sort(), Object.keys(PROTOCOL.actions).sort());
});

test("state: v2 for a v2 page, the title string for a v1 page", async () => {
    const d = fakeConsole();
    d.cur.history = [{ data: { ref: { serviceItemId: "t" } } }];
    const r = await run(d, "state");
    assert.equal(r.ok, true);
    assert.equal(r.data.v, 2);
    assert.equal(r.data.app, "0.2.20");
    assert.deepEqual(r.data.service, { id: "svc", title: "Culto", date: "2026-10-19" });
    assert.deepEqual(r.data.items.map((i) => i.id), ["sec", "a", "t"]);
    assert.equal(r.data.airItemId, "a");
    assert.equal(r.data.nextItemId, "t");
    assert.equal(r.data.backItemId, "t");
    assert.deepEqual(r.data.bible, { version: "ARA", installed: ["ARA"] });
    assert.deepEqual(r.data.timers.map((t) => t.minutes), [5, 10, 15, 30, 60]);
    assert.deepEqual(r.data.alerts, [{ id: "ap", message: "Carro com farol aceso" }]);
    const v1 = await run(d, "state", {}, 1);
    assert.equal(v1.data.service, "Culto");
    assert.equal(v1.data.serviceId, "svc");
    // Nothing of the Setlist on air: no item marked.
    assert.equal((await run(sent(fakeConsole(), "a", false), "state")).data.airItemId, null);
});

test("library: a page of the console's own lists", async () => {
    const r = await run(fakeConsole(), "library", { tab: "media" });
    assert.deepEqual(r.data.rows.map((x) => [x.id, x.st]), [["m1", "ok"], ["m2", "missing"]]);
    assert.equal(r.data.ready, true);
});

test("next/prev need content on air", async () => {
    const d = fakeConsole({ cur: { screen: "show" } });
    assert.deepEqual(await run(d, "next"), { ok: false, message: M.noSlides, status: 409, code: "nothing" });
    assert.equal(d.calls.length, 0);
    const on = fakeConsole();
    assert.equal((await run(on, "prev")).ok, true);
    assert.deepEqual(on.calls, [["callOp", "content.prev", undefined]]);
});

test("next/prev under an aviso are refused with what is over the slides; a slide picked still goes (UX-012)", async () => {
    const content = { kind: "lyrics", title: "B", slides: [{ text: "a" }, { text: "b" }], index: 0, startedAt: 900 };
    const d = fakeConsole({ cur: { screen: "show", content, communication: { title: "Almoço" }, history: [] } });
    for (const action of ["next", "prev"]) assert.deepEqual(await run(d, action, { of: 900 }), { ok: false, message: "O aviso está por cima. Tire o aviso para passar os slides.", status: 409, code: "nothing" });
    assert.equal(d.calls.length, 0);
    assert.equal((await run(d, "goto", { index: 1, of: 900 })).ok, true);
    assert.deepEqual(d.calls, [["callOp", "content.goTo", { index: 1, of: 900 }]]);
    // The Projeção does not receive avisos: the church reads the slides there, and they walk.
    d.projPref = normalizePref({ screen_path: "/Projection", content_rule: { kinds: ["lyrics"], top: {}, empty: "wall" } });
    assert.equal((await run(d, "next", { of: 900 })).ok, true);
    assert.deepEqual(d.calls.at(-1), ["callOp", "content.next", { of: 900, seen: true }]);
});

test("goto: a slide that exists, quietly", async () => {
    const d = fakeConsole();
    const runner = createRemoteRunner(d);
    assert.equal((await runner.answer({ action: "goto", args: { index: 1 }, v: 2 })).ok, true);
    assert.deepEqual(d.calls, [["callOp", "content.goTo", { index: 1 }]]);
    assert.equal(d.said.length, 0, "a slide picked on the phone is no toast");
    assert.equal((await run(d, "goto", { index: 5 })).code, "not_found");
    assert.equal((await run(fakeConsole({ cur: { screen: "show" } }), "goto", { index: 0 })).code, "nothing");
});

test("black/logo: toggle for v1 pages, `on` idempotent, and they work locked", async () => {
    const d = lock(fakeConsole());
    assert.deepEqual(await run(d, "black"), { ok: true, message: "Celular: Tela preta ligado." });
    d.cur = { ...d.cur, screen: "black" };
    assert.equal((await run(d, "black", { on: true })).message, "Celular: Tela preta ligado.", "on again: nothing flips back");
    assert.equal((await run(d, "logo", { on: false })).message, "Celular: Logo desligado.");
    d.cur = { ...d.cur, screen: "logo" };
    assert.equal((await run(d, "logo")).message, "Celular: Logo desligado.");
    assert.deepEqual(d.calls, [["liveOp", "screen.set", { mode: "black" }], ["liveOp", "screen.set", { mode: "show" }]]);
});

test("clear and off work while locked; off needs that layer on air", async () => {
    const d = lock(fakeConsole());
    assert.equal((await run(d, "clear")).ok, true);
    assert.equal((await run(d, "off", { layer: "content" })).message, "Celular: tirou texto.");
    assert.deepEqual(await run(d, "off", { layer: "video" }), { ok: false, message: "Nada no ar nessa camada.", status: 409, code: "nothing" });
    assert.deepEqual(d.calls, [["clearText"], ["callOp", "content.clear", {}]]);
});

test("end runs the console's Esc, saying it came from the phone, and says whether it can be undone", async () => {
    const d = lock(fakeConsole());
    const r = await createRemoteRunner(d).answer({ action: "end", v: 2 });
    assert.deepEqual(r, { ok: true, message: "Projeção encerrada.", data: { undo: true } });
    assert.deepEqual(d.calls, [["end", { by: "Celular" }]]);
    assert.equal(d.said.length, 0, "the console's end() says it, with its Desfazer");
});

test("undo: the console's Desfazer, refused locked, 409 with nothing to undo", async () => {
    const d = fakeConsole();
    assert.equal((await run(d, "undo")).ok, true);
    assert.deepEqual(d.calls, [["undo"]]);
    assert.deepEqual(await run(fakeConsole({ canUndo: false }), "undo"), { ok: false, message: M.nothingToUndo, status: 409, code: "nothing" });
    assert.equal((await run(lock(fakeConsole()), "undo")).status, 423);
});

test("a locked action that puts something on air gets 423 before any 404 or 409", async () => {
    // Nothing on air, no next item, an id that is not there: unlocked these are 404s and 409s.
    const d = lock(sent(fakeConsole(), "t"));
    d.cur = { ...d.cur, content: null };
    const cases = [["next"], ["prev"], ["goto", { index: 9 }], ["play"], ["sendNext"], ["sendItem", { itemId: "nope" }], ["sendMedia", { kind: "song", id: "nope" }],
        ["bibleSend", { ref: "xyz 3" }], ["player", { do: "toggle" }], ["follow", { do: "start" }], ["layer", { which: "text", on: true }],
        ["alert", { presetId: "nope" }], ["tool", { mode: "clock" }], ["timerAdjust", { deltaMs: 60000 }], ["undo"]];
    for (const [action, args] of cases) {
        assert.deepEqual(await run(d, action, args), { ok: false, message: LOCKED_SAY, status: 423, code: "locked" }, action);
    }
    assert.equal(d.calls.length, 0);
});

test("sendItem: not in the setlist 404, a section 409, an item goes on air and the Prévia stays", async () => {
    const d = fakeConsole();
    assert.deepEqual(await run(d, "sendItem", { itemId: "nope" }), { ok: false, message: M.notInSetlist, status: 404, code: "not_found" });
    assert.deepEqual(await run(d, "sendItem", { itemId: "sec" }), { ok: false, message: "Uma seção não vai ao ar.", status: 409, code: "nothing" });
    assert.deepEqual(await run(d, "sendItem", { itemId: "t" }), { ok: true, message: 'Celular: enviou "Avisos".', data: { title: "Avisos" } });
    const [, stage, opts] = d.calls[0];
    assert.deepEqual(stage, { id: "t", title: "Avisos", index: 2 });
    assert.equal(opts.keepPrev, true, "a remote send leaves the operator's Prévia alone");
    // A row gone from the database is not found.
    const gone = fakeConsole({ buildStage: async () => { throw new Error("x"); } });
    assert.equal((await run(gone, "sendItem", { itemId: "t" })).code, "not_found");
});

test("sendNext: the next item, or 409 with none", async () => {
    const d = fakeConsole();
    assert.equal((await run(d, "sendNext")).message, 'Celular: enviou "Avisos".');
    assert.deepEqual(d.calls[0][1], { id: "t", title: "Avisos", index: 2 });
    assert.equal((await run(sent(fakeConsole(), "t"), "sendNext")).code, "nothing");
});

test("the item on air that left the Setlist keeps its place for the phone (DEZ-268)", async () => {
    const all = ["a", "b", "c", "d"].map((id) => ({ id, type: "TEXT", title: id.toUpperCase() }));
    const at = { serviceId: "svc", airItemId: "b" };
    const items = all.filter((i) => i.id !== "b");
    const kept = withPlace(items, rememberPlace(null, { ...at, items: all }), at);
    const d = sent(fakeConsole({ items, kept }), "b");
    const { data } = await run(d, "state");
    assert.deepEqual([data.prevItemId, data.airItemId, data.nextItemId], ["a", null, "c"]);
    assert.deepEqual(data.items.map((i) => i.id), ["a", "c", "d"], "never drawn");
    await run(d, "sendNext");
    assert.deepEqual(d.calls.find((c) => c[0] === "sendStage")[1], { id: "c", title: "C", index: 1 });
    // The one sent since is in the list: around it, whatever still holds a place.
    assert.equal((await run(sent(d, "c"), "state")).data.prevItemId, "a");
});

test("a song whose playback is not here goes with its lyrics, and the console says it went without it", async () => {
    const d = fakeConsole();
    d.stages.song = (row) => ({ id: `song:${row.id}`, title: row.title, noPlayback: { why: "missing", word: "playback" } });
    const r = await run(d, "sendMedia", { kind: "song", id: "s1" });
    assert.equal(r.ok, true);
    assert.equal(r.message, 'Celular: enviou "Hino" · sem o playback.');
});

test("sendMedia: by kind and id; a missing file and a file still syncing say so", async () => {
    const d = fakeConsole();
    assert.equal((await run(d, "sendMedia", { kind: "media", id: "m1", toVideo: true })).ok, true);
    assert.equal(d.calls[0][1].toVideo, true);
    assert.equal((await run(d, "sendMedia", { kind: "song", id: "s1" })).data.title, "Hino");
    assert.equal((await run(d, "sendMedia", { kind: "piece", id: "p1" })).ok, true);
    assert.equal((await run(d, "sendMedia", { kind: "material", id: "x1" })).ok, true);
    assert.deepEqual(await run(d, "sendMedia", { kind: "media", id: "zz" }), { ok: false, message: M.notFound, status: 404, code: "not_found" });
    assert.deepEqual(await run(d, "sendMedia", { kind: "media", id: "m2" }), { ok: false, message: M.fileMissing, status: 409, code: "missing" });
    const syncing = fakeConsole({ sendStage: async (s, o) => { o.why({ status: 409, code: "syncing", message: "x" }); return false; } });
    assert.deepEqual(await run(syncing, "sendMedia", { kind: "media", id: "m1" }), { ok: false, message: M.syncing, status: 409, code: "syncing" });
    const blocked = fakeConsole({ sendStage: async (s, o) => { o.why({ status: 409, code: "blocked", message: "As páginas deste PDF ainda estão sendo preparadas." }); return false; } });
    assert.equal((await run(blocked, "sendMedia", { kind: "media", id: "m1" })).code, "blocked");
});

test("sendBlock: the checks before every send, with codes", () => {
    assert.deepEqual(sendBlock({ id: "x" }, { locked: true }), { status: 423, code: "locked", message: LOCKED_SAY });
    assert.equal(sendBlock(null).code, "nothing");
    assert.equal(sendBlock({ missing: true }).code, "missing");
    assert.equal(sendBlock({ blocked: "Salve como PDF" }).message, "Salve como PDF");
    assert.equal(sendBlock({ args: { url: "keryx-media://a.mp4" } }, { pending: new Set(["keryx-media://a.mp4"]) }).code, "syncing");
    assert.equal(sendBlock({ args: { poster: "keryx-media://a.jpg" } }, { pending: new Set(["keryx-media://a.jpg"]) }), null, "a poster never holds a send");
    assert.equal(sendBlock({ id: "x" }), null);
});

test("bibleFind: a preview of at most 280 characters, typed any way or picked", async () => {
    const d = fakeConsole();
    const r = await run(d, "bibleFind", { ref: "jo 3 16-20" });
    assert.equal(r.ok, true);
    assert.deepEqual([r.data.reference, r.data.version], ["João 3:16-20", "ARA"]);
    assert.ok(r.data.text.length <= PROTOCOL.limits.passageText);
    assert.ok(r.data.text.startsWith("16 Versículo 16") && r.data.text.endsWith("…"));
    // A version 1 page: the edition rides in the reference.
    assert.equal((await run(d, "bibleFind", { ref: "jo 3:16" }, 1)).data.reference, "João 3:16 · ARA");
    assert.ok((await run(d, "bibleFind", { book: "João", chapter: 3 })).data.text.startsWith("1 Versículo 1"), "a chapter alone: from verse 1");
    // whole (the phone's Bíblia, verse by verse): the chapter's verses too; not asked, none.
    const whole = (await run(d, "bibleFind", { book: "João", chapter: 3, verseStart: 16, verseEnd: 16, whole: true })).data;
    assert.deepEqual(whole.verses.slice(0, 2).map((v) => [v.n, v.text.startsWith(`Versículo ${v.n} `)]), [[1, true], [2, true]]);
    assert.equal(whole.verses.length, 30, "every verse of the chapter, not only the one asked");
    assert.equal((await run(d, "bibleFind", { ref: "jo 3 16" })).data.verses, undefined);
    assert.equal((await run(d, "bibleFind", { ref: "jo 3 16", version: "NVI" })).data.version, "NVI");
    assert.equal((await run(d, "bibleFind", { ref: "xyz" })).status, 400);
    assert.equal((await run(d, "bibleFind", { ref: "jo 3:16", version: "XYZ" })).code, "not_found");
    // A verse the edition does not have (the fake ARA stops at 30).
    assert.deepEqual(await run(d, "bibleFind", { ref: "jo 3 33" }), { ok: false, message: "João 3:33 não existe na ARA.", status: 404, code: "not_found" });
});

test("bibleSend: verses go on air; a chapter alone goes from verse 1", async () => {
    const d = fakeConsole();
    assert.deepEqual(await run(d, "bibleSend", { ref: "jo 3 16" }), { ok: true, message: "Celular: enviou João 3:16.", data: { title: "João 3" } });
    assert.deepEqual(d.calls.find((c) => c[0] === "verses")[1].nums, [16]);
    const ch = fakeConsole();
    assert.equal((await run(ch, "bibleSend", { book: "jo", chapter: 3 })).message, "Celular: enviou João 3.");
    assert.deepEqual(ch.calls.find((c) => c[0] === "verses")[1].nums, [1]);
    // A passage on air is handed over so the arrows keep walking it.
    const bible = { kind: "bible", title: "João 3" };
    const onAir = fakeConsole({ cur: { screen: "show", content: bible } });
    await run(onAir, "bibleSend", { ref: "jo 3 16" });
    assert.equal(onAir.calls.find((c) => c[0] === "verses")[1].onAir, bible);
    // Something over it: the verse goes as any send, or it would change unseen.
    const over = { screen: "show", content: { ...bible, startedAt: 900 }, video: { kind: "video", shownAt: 950 }, history: [] };
    const under = fakeConsole({ cur: over });
    await run(under, "bibleSend", { ref: "jo 3 16" });
    assert.equal(under.calls.find((c) => c[0] === "verses")[1].onAir, null);
    // A clip only the Vídeo screens show leaves the passage on the Projeção.
    const apart = fakeConsole({ cur: over });
    apart.projPref = normalizePref({ screen_path: "/Projection", content_rule: { kinds: ["bible"], top: {}, empty: "wall" } });
    await run(apart, "bibleSend", { ref: "jo 3 16" });
    assert.equal(apart.calls.find((c) => c[0] === "verses")[1].onAir, over.content);
});

test("player: the console's own buttons on the layer playing", async () => {
    const d = playing(fakeConsole());
    assert.equal((await run(d, "player", { do: "toggle" })).ok, true);
    assert.deepEqual(d.calls.at(-1), ["callOp", "transport", { layer: "media", action: "pause" }]);
    await run(d, "player", { do: "forward" });
    assert.deepEqual(d.calls.at(-1), ["callOp", "transport", { layer: "media", action: "seek", time: 40 }]);
    await run(d, "player", { do: "volume", volume: 40 });
    assert.deepEqual(d.calls.at(-1), ["callOp", "transport", { layer: "media", action: "volume", volume: 0.4 }]);
    await run(d, "player", { do: "seek", to: 500 });
    assert.deepEqual(d.calls.at(-1), ["callOp", "transport", { layer: "media", action: "seek", time: 120 }], "clamped to the length the output reported");
    assert.equal((await run(d, "player", { do: "next" })).code, "nothing", "no list: no next track");
    assert.equal((await run(d, "player", { do: "toggle", layer: "audio" })).code, "nothing", "that layer is not playing");
    assert.deepEqual(await run(fakeConsole(), "player", { do: "toggle" }), { ok: false, message: M.nothingPlaying, status: 409, code: "nothing" });
    // Volume and seek are no toast on the console.
    const quiet = playing(fakeConsole());
    await createRemoteRunner(quiet).answer({ action: "player", args: { do: "volume", volume: 50 }, v: 2 });
    assert.equal(quiet.said.length, 0);
});

test("player: music that played out starts again from the phone too (DEZ-391)", async () => {
    const d = fakeConsole();
    const audio = { kind: "audio", id: "m1", url: "u", playback: { paused: false, position: 0, at: 0, volume: 1 }, shownAt: 1 };
    d.cur = { ...d.cur, audio, ended: { layer: "audio", url: "u", at: 5 } };
    assert.equal((await run(d, "player", { do: "toggle" })).ok, true);
    assert.deepEqual(d.calls.at(-1), ["callOp", "transport", { layer: "audio", action: "play", time: 0 }]);
    // Anterior goes to the file's own Início, as on the console's bar.
    d.media = [{ id: "m1", type: "audio", file_url: "u", start_at: 7 }];
    await run(d, "player", { do: "prev" });
    assert.equal(d.calls.at(-1)[2].time, 7);
});

test("player swap: the eye — off works locked, bringing the video back does not", async () => {
    const d = lock(playing(fakeConsole()));
    assert.equal((await run(d, "player", { do: "swap" })).ok, true);
    assert.deepEqual(d.calls.at(-1), ["callOp", "media.toAudio", {}]);
    const back = lock(fakeConsole());
    back.cur = { ...back.cur, audio: { kind: "video", url: "u", playback: { paused: false, position: 0, at: 0 }, shownAt: 1 } };
    assert.equal((await run(back, "player", { do: "swap" })).status, 423);
    back.cur = { ...back.cur, locked: false };
    await run(back, "player", { do: "swap" });
    assert.deepEqual(back.calls.at(-1), ["callOp", "audio.toMedia", {}]);
    const yt = playing(fakeConsole(), { kind: "youtube" });
    assert.equal((await run(yt, "player", { do: "swap" })).code, "blocked");
});

test("play (v1) is player toggle; the live clock's Tocar is the follow's", async () => {
    const d = playing(fakeConsole());
    assert.deepEqual(await run(d, "play"), { ok: true, message: "Celular: tocar / pausar." });
    const clock = fakeConsole();
    clock.cur = { ...clock.cur, content: { ...clock.cur.content, follow: { source: "clock", clock: null } } };
    await run(clock, "play");
    assert.deepEqual(clock.calls.at(-1), ["callOp", "content.follow", { action: "start" }]);
    assert.equal((await run(fakeConsole(), "play")).code, "nothing");
});

test("follow: the letra automática of the song on air", async () => {
    const d = fakeConsole();
    assert.deepEqual(await run(d, "follow", { do: "pause" }), { ok: false, message: M.noFollow, status: 409, code: "nothing" });
    d.cur = { ...d.cur, content: { ...d.cur.content, follow: { source: "video" } } };
    assert.equal((await run(d, "follow", { do: "pause" })).message, "Celular: letra automática pausada.");
    assert.deepEqual(d.calls.at(-1), ["callOp", "content.follow", { action: "pause" }]);
});

test("layer: hiding works locked, showing does not; the corner logo is refused locked; video is reserved", async () => {
    const d = lock(fakeConsole());
    assert.equal((await run(d, "layer", { which: "text", on: false })).message, "Celular: Texto escondido.");
    assert.deepEqual(d.calls.at(-1), ["callOp", "layers.hide", { layer: "content" }]);
    assert.equal((await run(d, "layer", { which: "bg", on: true })).status, 423);
    assert.equal((await run(d, "layer", { which: "corner", on: false })).status, 423);
    const open = fakeConsole();
    await run(open, "layer", { which: "corner", on: true });
    assert.deepEqual(open.calls.at(-1), ["callOp", "logo.set", { visible: true }]);
    assert.equal((await run(open, "layer", { which: "corner", on: false })).message, "Celular: Logo no canto escondido.");
    // The Fundo's switch (K5 = A, 2026-10-28): only while there is a Fundo.
    assert.equal((await run(open, "layer", { which: "bg", on: false })).code, "nothing");
    open.cur = { ...open.cur, background: { kind: "color", value: "#123456" } };
    await run(open, "layer", { which: "bg", on: true });
    assert.deepEqual(open.calls.at(-1), ["callOp", "layers.show", { layer: "background" }]);
    assert.equal((await run(open, "layer", { which: "video", on: false })).code, "nothing");
});

test("alert: a message or a ready one; alertClear needs one on air and works locked", async () => {
    const d = fakeConsole();
    await run(d, "alert", { message: "Culto às 19h" });
    assert.deepEqual(d.calls.at(-1), ["callOp", "alert.show", { message: "Culto às 19h", type: "message" }]);
    await run(d, "alert", { presetId: "ap" });
    assert.deepEqual(d.calls.at(-1), ["callOp", "alert.show", { message: "Carro com farol aceso", type: "message" }]);
    assert.equal((await run(d, "alert", { presetId: "zz" })).code, "not_found");
    // Under Tela preta nobody sees it: "no ar" was not true (DEZ-390).
    assert.equal((await run(d, "alert", { message: "Culto às 19h" })).message, "Celular: aviso rápido no ar.");
    const covered = fakeConsole();
    covered.cur = { ...covered.cur, screen: "black" };
    assert.equal((await run(covered, "alert", { message: "Culto às 19h" })).message, "Celular: aviso rápido enviado, aparece quando a tela preta sair.");
    const logo = fakeConsole();
    logo.cur = { ...logo.cur, screen: "logo" };
    assert.equal((await run(logo, "alert", { message: "Culto às 19h" })).message, "Celular: aviso rápido no ar.", "over the Logo it shows");
    // A screen that leaves the aviso out by its rule is named (DEZ-298), under a cover too.
    d.alertLeft = () => "Projeção não recebe o Aviso rápido";
    assert.equal((await run(d, "alert", { message: "Carro" })).message, "Celular: aviso rápido no ar · Projeção não recebe o Aviso rápido.");
    covered.alertLeft = d.alertLeft;
    assert.equal((await run(covered, "alert", { message: "Carro" })).message, "Celular: aviso rápido enviado, aparece quando a tela preta sair · Projeção não recebe o Aviso rápido.");
    const l = lock(fakeConsole());
    assert.equal((await run(l, "alertClear")).code, "nothing");
    l.cur = { ...l.cur, alert: { message: "x" } };
    assert.equal((await run(l, "alertClear")).message, "Celular: tirou o aviso rápido.");
});

test("stageCue and stageClear: the Mensagem ao palco, locked too", async () => {
    const l = lock(fakeConsole());
    await run(l, "stageCue", { text: "Faltam 5 min", minutes: 5 });
    assert.deepEqual(l.calls.at(-1), ["callOp", "stage.set", { text: "Faltam 5 min", minutes: 5, flash: true }]);
    await run(l, "stageCue", { text: "Sem tempo" });
    assert.deepEqual(l.calls.at(-1), ["callOp", "stage.set", { text: "Sem tempo", flash: true }]);
    assert.equal((await run(l, "stageClear")).code, "nothing");
    l.cur = { ...l.cur, stage: { text: "x", at: 1 } };
    assert.equal((await run(l, "stageClear")).message, "Celular: tirou a mensagem ao palco.");
});

test("tool and timerAdjust", async () => {
    const d = fakeConsole();
    assert.deepEqual(await run(d, "tool", { mode: "timer", minutes: 10 }), { ok: true, message: "Celular: enviou o timer de 10 min.", data: { title: "Timer 10 min" } });
    assert.equal((await run(d, "tool", { mode: "clock" })).message, "Celular: enviou o relógio.");
    assert.equal((await run(d, "timerAdjust", { deltaMs: 60000 })).code, "nothing");
    d.cur = { ...d.cur, tool: { mode: "timer", endsAt: 5000 } };
    assert.equal((await run(d, "timerAdjust", { deltaMs: -60000 })).message, "Celular: timer −1 min.");
    assert.deepEqual(d.calls.at(-1), ["callOp", "tool.adjust", { deltaMs: -60000 }]);
});

test("lock works locked (to unlock)", async () => {
    const d = lock(fakeConsole());
    assert.equal((await run(d, "lock", { locked: false })).message, "Celular: telas destravadas.");
    assert.deepEqual(d.calls, [["liveOp", "screens.lock", { locked: false }]]);
});

test("writes go one at a time; reads and the emergency lane never wait", async () => {
    const order = [];
    let release;
    const gate = new Promise((r) => { release = r; });
    const d = fakeConsole({
        callOp: async (op) => { order.push(`start ${op}`); if (op === "content.next") await gate; order.push(`end ${op}`); },
        liveOp: async (op) => { order.push(op); },
    });
    const runner = createRemoteRunner(d);
    const first = runner.run({ action: "next", v: 2 });
    const second = runner.run({ action: "prev", v: 2 });
    const black = runner.run({ action: "black", v: 2 });
    const state = runner.run({ action: "state", v: 2 });
    await black;
    await state;
    await new Promise((r) => setTimeout(r, 0));
    assert.deepEqual([...order].sort(), ["screen.set", "start content.next"], "Tela preta went while next was still running; prev waits");
    release();
    await first;
    await second;
    assert.deepEqual(order.slice(-3), ["end content.next", "start content.prev", "end content.prev"]);
    // A failed write does not hold the queue.
    const failing = fakeConsole({ callOp: async () => { throw Object.assign(new Error("Falhou."), { status: 409 }); } });
    const r2 = createRemoteRunner(failing);
    assert.deepEqual(await r2.answer({ action: "next", v: 2 }), { ok: false, message: "Falhou.", status: 409, code: "nothing" });
    assert.equal((await r2.run({ action: "state", v: 2 })).ok, true);
});

test("answer: the console says what the phone did; a throw keeps its status", async () => {
    const d = fakeConsole();
    const runner = createRemoteRunner(() => d);
    await runner.answer({ action: "sendItem", args: { itemId: "a" }, v: 2 });
    assert.deepEqual(d.said, [['Celular: enviou "Hino".', undefined]]);
    // Reads and refusals say nothing on the console.
    await runner.answer({ action: "state", v: 2 });
    await runner.answer({ action: "library", args: { tab: "songs" }, v: 2 });
    await runner.answer({ action: "sendItem", args: { itemId: "sec" }, v: 2 });
    assert.equal(d.said.length, 1);
    const locked = fakeConsole({ clearText: async () => { throw Object.assign(new Error("Travado."), { status: 423 }); } });
    assert.deepEqual(await createRemoteRunner(locked).answer({ action: "clear" }), { ok: false, message: "Travado.", status: 423, code: "locked" });
    const plain = fakeConsole({ clearText: async () => { throw new Error(""); } });
    assert.deepEqual(await createRemoteRunner(plain).answer({ action: "clear" }), { ok: false, message: "Não foi possível.", status: 500 });
});

test("unknown actions are a 400, even locked; inherited names are not actions", async () => {
    const d = lock(fakeConsole());
    assert.deepEqual(await run(d, "dance"), { ok: false, message: "Comando desconhecido.", status: 400 });
    assert.equal((await run(d, "toString")).status, 400);
    assert.equal((await createRemoteRunner(d).run({})).status, 400);
});

test("the deps are read per command: the latest state wins", async () => {
    let d = fakeConsole({ cur: { screen: "show" } });
    const runner = createRemoteRunner(() => d);
    assert.equal((await runner.run({ action: "next" })).status, 409);
    d = fakeConsole();
    assert.equal((await runner.run({ action: "next" })).ok, true);
});

test("setlist.autoplay: the culto's switch, locked too; with no list yet, the shared Setlist is made", async () => {
    const d = lock(fakeConsole());
    d.setAutoplay = async (on) => { d.calls.push(["setAutoplay", on]); d.service = { ...d.service, autoplay: on }; };
    assert.deepEqual(await run(d, "setlist.autoplay", { on: true }), { ok: true, message: "Celular: avançar sozinho ligado." });
    assert.equal((await run(d, "setlist.autoplay", { on: true })).ok, true, "on again changes nothing");
    assert.equal((await run(d, "setlist.autoplay", { on: false })).message, "Celular: avançar sozinho desligado.");
    assert.deepEqual(d.calls, [["setAutoplay", true], ["setAutoplay", false]]);
    // No list yet (2026-10-29: the shared Setlist is made on demand): the console's setAutoplay makes it.
    const none = fakeConsole({ service: null });
    none.setAutoplay = async (on) => { none.calls.push(["setAutoplay", on]); };
    assert.equal((await run(none, "setlist.autoplay", { on: true })).ok, true);
    assert.deepEqual(none.calls, [["setAutoplay", true]]);
});

// -- Rodada Q: setlist.add, and the Equipe (role team) ----------------------

// The console's Setlist and messages as fakes: what they were asked is in calls.
function planConsole(over = {}) {
    const d = fakeConsole(over);
    d.messages = over.messages || [];
    d.made = [];
    d.addToSetlist = async (stage) => { d.calls.push(["addToSetlist", stage.id]); return { added: [stage.title], left: 0 }; };
    d.addPassage = async (r) => { d.calls.push(["addPassage", r.ref, r.version]); return { title: `${r.ref.book} ${r.ref.chapter}:${r.nums.join("-")}` }; };
    d.ensureService = async () => { d.calls.push(["ensureService"]); return "draft"; };
    d.createMessage = async (fields) => { const row = { id: `msg${d.made.length + 1}`, ...fields }; d.made.push(row); return row; };
    d.now = () => Date.parse("2026-10-23T22:00:00.000Z") + (d.tick || 0);
    return d;
}
const asTeam = (d, action, args) => createRemoteRunner(d).run({ action, args, v: 2, role: "team" });

// O Púlpito (quadro 4 = C): state is its role alone; the slides of the item
// on air; anything else is forbidden, even when a sender skips the server.
test("púlpito: its state, the slides, nothing else", async () => {
    const d = planConsole();
    const asPulpit = (action, args = {}) => createRemoteRunner(d).run({ action, args, v: 2, role: "pulpit" });
    const s = await asPulpit("state");
    assert.equal(s.ok, true);
    assert.deepEqual(s.data, { v: 2, app: s.data.app, caps: ["live"], role: "pulpit" });
    for (const action of ["goto", "black", "end", "sendNext", "library", "setlist.add", "chat.send"]) {
        assert.equal((await asPulpit(action, action === "goto" ? { index: 1 } : {})).code, "forbidden", action);
    }
});

test("a role nobody knows, or none, runs nothing here either", async () => {
    for (const odd of [{}, { role: undefined }, { role: "" }, { role: null }, { role: "admin" }, { role: "toString" }]) {
        const d = planConsole();
        const { answer } = makeRunner(d);
        for (const [action, args] of [["state", {}], ["next", {}], ["end", {}], ["black", { on: true }], ["setlist.add", { kind: "song", id: "s1" }], ["chat.send", { from: "Ana", text: "Oi" }]]) {
            assert.deepEqual(await answer({ action, args, v: 2, ...odd }), { ok: false, message: M.forbidden, status: 403, code: "forbidden" }, `${JSON.stringify(odd)} ${action}`);
        }
        assert.deepEqual([d.calls, d.said, d.made], [[], [], []]);
    }
});

test("setlist.add: a song, a media or a material at the end of the Setlist, locked too", async () => {
    const d = lock(planConsole());
    const r = await createRemoteRunner(d).answer({ action: "setlist.add", args: { kind: "song", id: "s1" }, v: 2 });
    assert.deepEqual(r, { ok: true, message: 'Celular: adicionou "Hino" à setlist.', data: { title: "Hino" } });
    assert.deepEqual(d.calls, [["addToSetlist", "song:s1"]]);
    assert.deepEqual(d.said, [['Celular: adicionou "Hino" à setlist.', undefined]], "said once, by the runner");
    assert.equal((await run(d, "setlist.add", { kind: "media", id: "m1" })).ok, true);
    assert.equal((await run(d, "setlist.add", { kind: "material", id: "x1" })).ok, true);
    assert.equal((await run(d, "setlist.add", { kind: "song", id: "gone" })).code, "not_found");
    d.addToSetlist = async () => ({ added: [], left: 1 });
    assert.deepEqual(await run(d, "setlist.add", { kind: "song", id: "s1" }), { ok: false, message: "Esse item não entra na setlist.", status: 409, code: "blocked" });
});

test("setlist.add: a passage needs its verses; one that does not exist is 404", async () => {
    const d = planConsole();
    const r = await run(d, "setlist.add", { book: "João", chapter: 3, verseStart: 16, verseEnd: 17, version: "NVI" });
    assert.equal(r.ok, true);
    assert.equal(r.data.title, "João 3:16-17");
    assert.deepEqual(d.calls.find((c) => c[0] === "addPassage").slice(2), ["NVI"]);
    assert.deepEqual(await run(d, "setlist.add", { book: "João", chapter: 3 }), { ok: false, message: M.noVerses, status: 400 });
    assert.equal((await run(d, "setlist.add", { book: "João", chapter: 3, verseStart: 99 })).status, 400, "past the chapter's verses");
    assert.equal((await run(d, "setlist.add", { book: "Livro", chapter: 3, verseStart: 1 })).status, 400);
    d.addPassage = async () => null;
    assert.equal((await run(d, "setlist.add", { book: "João", chapter: 3, verseStart: 16 })).code, "not_found");
});

test("the Equipe: only what the contract gives it, whatever reaches the console", async () => {
    const d = planConsole();
    for (const [action, args] of [["next", {}], ["black", { on: true }], ["setlist.add", { kind: "song", id: "s1" }], ["sendMedia", { kind: "song", id: "s1" }], ["library", { tab: "media" }], ["library", { tab: "media", kind: "image" }], ["library", { tab: "pieces" }]]) {
        assert.deepEqual(await asTeam(d, action, args), { ok: false, message: M.forbidden, status: 403, code: "forbidden" }, action);
    }
    assert.deepEqual(d.calls, [], "nothing ran");
    // And the Controle never chats.
    assert.equal((await run(d, "chat.send", { from: "Ana", text: "Oi" })).status, 403);
    assert.equal((await run(d, "request.send", { from: "Ana", song: "Hino" })).status, 403);
    assert.equal((await asTeam(d, "library", { tab: "songs" })).ok, true);
    // S15: the videos (and audios) to pick for a pedido, read only.
    const vids = await asTeam(d, "library", { tab: "media", kind: "video" });
    assert.deepEqual(vids.data.rows.map((r) => r.id), ["m1"]);
    assert.deepEqual(d.calls, [], "still nothing ran");
});

test("state for the Equipe: what is on air and the Setlist to read, its own caps", async () => {
    const r = await asTeam(planConsole(), "state", {});
    assert.equal(r.data.role, "team");
    assert.deepEqual(r.data.caps, PROTOCOL.teamCaps);
    assert.deepEqual(r.data.onAir, { title: "Hino", pos: "1/2" });
    assert.equal(r.data.airItemId, "a");
    assert.deepEqual(r.data.items.map((i) => [i.id, i.section]), [["sec", true], ["a", false], ["t", false]]);
    for (const key of ["timers", "alerts", "locked", "screen", "bible", "nextItemId", "backItemId", "autoplay"]) assert.ok(!(key in r.data), key);
});

test("chat.send / request.send: a row of the culto, quietly; the same again within 30 s is that row", async () => {
    const d = planConsole();
    const runner = createRemoteRunner(d);
    const send = (action, args) => runner.answer({ action, args, v: 2, role: "team" });
    const first = await send("chat.send", { from: "Ana", text: "Dá pra deixar\u0007 o tom em Sol?" });
    assert.deepEqual(first, { ok: true, message: "", data: { id: "msg1", at: "2026-10-23T22:00:00.000Z" } });
    assert.deepEqual(d.made[0], { id: "msg1", sender: "Ana", side: "team", status: "open", sentAt: "2026-10-23T22:00:00.000Z", kind: "chat", text: "Dá pra deixar o tom em Sol?", serviceId: "svc" });
    d.tick = 5000;
    assert.equal((await send("chat.send", { from: "Ana", text: "Dá pra deixar o tom em Sol?" })).data.id, "msg1", "a retry: the row made");
    assert.equal(d.made.length, 1);
    d.tick = 31000;
    assert.equal((await send("chat.send", { from: "Ana", text: "Dá pra deixar o tom em Sol?" })).data.id, "msg2", "past 30 s it is new");
    // A request: a song of the library keeps its id, one gone keeps the name.
    const asked = await send("request.send", { from: "Lucas", singer: "Ana Souza", song: "Hino", songId: "s1", note: "Depois da oferta", link: "https://youtu.be/dQw4w9WgXcQ?t=40" });
    assert.equal(asked.ok, true);
    assert.deepEqual(d.made.at(-1), { id: "msg3", sender: "Lucas", side: "team", status: "open", sentAt: d.made.at(-1).sentAt, link: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", kind: "pedido", text: "Depois da oferta", singer: "Ana Souza", song: "Hino", songId: "s1", serviceId: "svc" });
    await send("request.send", { from: "Lucas", song: "Outra", songId: "nope" });
    assert.equal(d.made.at(-1).songId, undefined);
    // A video or an audio of the Mídia (S15): kept while the console has it
    // as one; an image, one gone or one beside a song keeps only the name.
    d.media = [...d.media, { id: "m3", type: "audio", title: "Playback" }];
    await send("request.send", { from: "Júlia", song: "Vinheta", mediaId: "m1" });
    assert.equal(d.made.at(-1).mediaId, "m1");
    await send("request.send", { from: "Júlia", song: "Playback", mediaId: "m3" });
    assert.equal(d.made.at(-1).mediaId, "m3");
    for (const [song, extra] of [["Foto", { mediaId: "m2" }], ["Sumiu", { mediaId: "gone" }], ["Hino 2", { songId: "s1", mediaId: "m1" }]]) {
        await send("request.send", { from: "Júlia", song, ...extra });
        assert.equal(d.made.at(-1).song, song);
        assert.equal(d.made.at(-1).mediaId, undefined, song);
    }
    assert.equal(d.made.at(-1).songId, "s1", "the song wins");
    // A link alone (vistoria 31/10): named from YouTube, else "Vídeo do YouTube";
    // two different videos are two pedidos.
    d.youtubeTitle = async (link) => (link.endsWith("dQw4w9WgXcQ") ? "  Never Gonna\tGive You Up " : "");
    await send("request.send", { from: "Júlia", link: "https://youtu.be/dQw4w9WgXcQ" });
    assert.equal(d.made.at(-1).song, "Never Gonna Give You Up");
    const n = d.made.length;
    await send("request.send", { from: "Júlia", link: "https://youtu.be/aaaaaaaaaaa" });
    assert.equal(d.made.length, n + 1, "another video is another pedido");
    assert.equal(d.made.at(-1).song, "Vídeo do YouTube");
    d.youtubeTitle = () => Promise.reject(new Error("offline"));
    await send("request.send", { from: "Júlia", link: "https://youtu.be/bbbbbbbbbbb" });
    assert.equal(d.made.at(-1).song, "Vídeo do YouTube");
    assert.equal((await send("request.send", { from: "Júlia" })).status, 400, "neither song nor link");
    // Only YouTube links.
    assert.deepEqual(await send("chat.send", { from: "Ana", text: "Olha", link: "https://evil.example/youtube.com/watch?v=dQw4w9WgXcQ" }), { ok: false, message: M.notYouTube, status: 400 });
    assert.equal((await send("chat.send", { from: "Ana", text: "Olha", link: "javascript:alert(1)" })).status, 400);
    assert.equal(d.said.length, 0, "the console's toast comes from the rows (PR2), never twice");
    // No culto chosen: today's setlist starts.
    const none = planConsole({ service: null });
    await asTeam(none, "chat.send", { from: "Ana", text: "Oi" });
    assert.deepEqual(none.calls, [["ensureService"]]);
    assert.equal(none.made[0].serviceId, "draft");
});

test("request.send: the same louvor for another singer, or another file of that name, is another pedido (DEZ-064)", async () => {
    const d = planConsole();
    d.songs = [{ id: "s1", title: "Hino" }, { id: "s2", title: "Hino" }];
    const runner = createRemoteRunner(d);
    const ask = async (args) => (await runner.answer({ action: "request.send", args: { from: "Lucas", song: "Hino", ...args }, v: 2, role: "team" })).data.id;
    const ana = await ask({ singer: "Ana", songId: "s1" });
    assert.notEqual(await ask({ singer: "Bia", songId: "s1" }), ana, "who sings");
    assert.notEqual(await ask({ singer: "Ana", songId: "s2" }), ana, "which song");
    assert.notEqual(await ask({ singer: "Ana", mediaId: "m1" }), ana, "a video of that name");
    assert.equal(d.made.length, 4);
    assert.equal(await ask({ singer: "Ana", songId: "s1" }), ana, "a retry is still the row made");
    // A song gone from the library loses its id before the check: a retry is the same.
    const gone = await ask({ singer: "Caio", songId: "gone" });
    assert.equal(await ask({ singer: "Caio", songId: "gone" }), gone);
});

test("requests: a page back from the newest; songText: a song's parts with chords", async () => {
    const messages = Array.from({ length: 40 }, (_, i) => ({ id: `m${i}`, kind: i % 2 ? "pedido" : "chat", sender: "Ana", text: `t${i}`, song: i % 2 ? "Hino" : "", status: i === 1 ? "done" : "open", sentAt: new Date(Date.UTC(2026, 9, 23, 22, i)).toISOString() }));
    const d = planConsole({ messages: [...messages].reverse() });
    const page = await asTeam(d, "requests", {});
    assert.equal(page.data.total, 40);
    assert.equal(page.data.rows.length, PROTOCOL.limits.requestPage);
    assert.deepEqual([page.data.rows[0].id, page.data.rows.at(-1).id], ["m10", "m39"], "the newest page, oldest first");
    const older = await asTeam(d, "requests", { skip: 30 });
    assert.deepEqual(older.data.rows.map((r) => r.id), ["m0", "m1", "m2", "m3", "m4", "m5", "m6", "m7", "m8", "m9"]);
    assert.deepEqual(older.data.rows[1], { id: "m1", at: messages[1].sentAt, kind: "pedido", side: "team", from: "Ana", text: "t1", singer: "", song: "Hino", status: "done" });
    assert.equal((await asTeam(d, "requests", { kind: "pedido", limit: 5 })).data.total, 20);
    // A pedido of a video or an audio says its kind while the Mídia has it (S15).
    const vids = planConsole({ messages: [{ id: "v1", kind: "pedido", sender: "Júlia", song: "Vinheta", mediaId: "m1", status: "open", sentAt: messages[0].sentAt }, { id: "v2", kind: "pedido", sender: "Júlia", song: "Foto", mediaId: "m2", status: "open", sentAt: messages[1].sentAt }] });
    assert.deepEqual((await asTeam(vids, "requests", {})).data.rows.map((r) => [r.mediaId, r.media]), [["m1", "video"], ["m2", undefined]]);
    // What the operator wrote on the console says so (S12/S14); the rest is the Equipe's.
    const op = planConsole({ messages: [{ id: "o1", kind: "chat", side: "operator", sender: "Operador", text: "Já mudei", status: "open", sentAt: messages[0].sentAt }, messages[1]] });
    assert.deepEqual((await asTeam(op, "requests", {})).data.rows.map((r) => r.side), ["operator", "team"]);
    // songText reads the console's songs.
    d.songs = [{ id: "s1", title: "Hino", artist: "X", song_key: "G", lyrics: "[Verso 1]\n[G]Grande é o [D]Senhor\n\n[Refrão]\nSanto" }];
    const song = await asTeam(d, "songText", { id: "s1" });
    assert.deepEqual(song.data, { id: "s1", title: "Hino", artist: "X", key: "G", parts: [{ name: "Verso 1", lines: ["[G]Grande é o [D]Senhor"] }, { name: "Refrão", lines: ["Santo"] }], truncated: false });
    assert.equal((await asTeam(d, "songText", { id: "gone" })).code, "not_found");
});

// Vistoria 07/11 (owner: "Próximo slide" on the console is noise): only what
// puts something on air or in the Setlist, an aviso rápido and Travar are
// said; what moves what the operator already sees is quiet.
test("answer: the console says only sends, the Setlist, the aviso and Travar", async () => {
    const quietOnes = [
        ["next"], ["prev"], ["black", { on: true }], ["logo", { on: true }], ["clear"], ["off", { layer: "content" }],
        ["layer", { which: "text", on: false }], ["timerAdjust", { deltaMs: 60000 }], ["setlist.autoplay", { on: true }],
        ["setlist.move", { itemId: "t", to: 0 }],
    ];
    for (const [action, args] of quietOnes) {
        const d = fakeConsole({ moveItem: async () => {}, setAutoplay: async () => {} });
        if (action === "timerAdjust") d.cur = { ...d.cur, tool: { mode: "timer" } };
        const r = await createRemoteRunner(d).answer({ action, args, v: 2 });
        assert.equal(r.ok, true, action);
        assert.equal(d.said.length, 0, `${action} says nothing on the console`);
    }
    const p = playing(fakeConsole());
    await createRemoteRunner(p).answer({ action: "player", args: { do: "toggle" }, v: 2 });
    assert.equal(p.said.length, 0, "the player says nothing");
    const said = fakeConsole();
    const runner = createRemoteRunner(said);
    await runner.answer({ action: "alert", args: { message: "Carro" }, v: 2 });
    await runner.answer({ action: "lock", args: { locked: true }, v: 2 });
    assert.deepEqual(said.said.map(([m]) => m), ["Celular: aviso rápido no ar.", "Celular: telas travadas."]);
});

test("setlist.move: the row ends where the phone dropped it, the plan only", async () => {
    const moved = [];
    const d = fakeConsole({ moveItem: async (id, to) => { moved.push([id, to]); } });
    const r = await run(d, "setlist.move", { itemId: "t", to: 1 });
    assert.equal(r.ok, true);
    assert.deepEqual(moved, [["t", 1]]);
    assert.equal(d.calls.length, 0, "no live-state op");
    // Locked screens: still moves (it is the plan).
    const l = lock(fakeConsole({ moveItem: async () => { moved.push("locked"); } }));
    assert.equal((await run(l, "setlist.move", { itemId: "a", to: 0 })).ok, true);
    assert.equal(moved.at(-1), "locked");
    // An item that left the Setlist.
    assert.deepEqual(await run(fakeConsole({ moveItem: async () => {} }), "setlist.move", { itemId: "gone", to: 0 }), { ok: false, message: M.notInSetlist, status: 404, code: "not_found" });
});

test("state: prevItemId is the playable item before the one sent last, in Setlist order", async () => {
    const items = [
        { id: "sec", type: "SECTION", title: "Louvor" },
        { id: "a", type: "SONG", title: "Hino" },
        { id: "off", type: "TEXT", title: "Desligado", enabled: false },
        { id: "t", type: "TEXT", title: "Avisos" },
    ];
    const d = sent(fakeConsole({ items }), "t");
    assert.equal((await run(d, "state")).data.prevItemId, "a", "the disabled one is skipped");
    assert.equal((await run(sent(fakeConsole({ items }), "a"), "state")).data.prevItemId, null, "the first has none before");
    // As the console's footer: around the item sent last, even off the air (after Esc, a video).
    assert.equal((await run(sent(fakeConsole({ items }), "t", false), "state")).data.prevItemId, "a", "the last sent, off the air");
    assert.equal((await run(sent(fakeConsole({ items }), null, false), "state")).data.prevItemId, null, "nothing sent yet");
});

test("player: the phone never seeks before the song's Início (2026-11-28)", async () => {
    const d = playing(fakeConsole());
    d.cur = { ...d.cur, content: { ...d.cur.content, starts: { url: "http://x/media/v.mp4", at: 25 } } };
    await run(d, "player", { do: "prev" });
    assert.deepEqual(d.calls.at(-1), ["callOp", "transport", { layer: "media", action: "seek", time: 25 }], "⏮ goes to the Início");
    await run(d, "player", { do: "back" });
    assert.equal(d.calls.at(-1)[2].time, 25, "−10 stops at the Início");
    await run(d, "player", { do: "seek", to: 40 });
    assert.equal(d.calls.at(-1)[2].time, 40, "after it: as asked (the phone's bar is in the file's time)");
});

test("player: the phone never seeks past a Fim, the song's or the file's (DEZ-015)", async () => {
    const d = playing(fakeConsole());
    d.cur = { ...d.cur, content: { ...d.cur.content, ends: { url: "http://x/media/v.mp4", at: 35, fade: 3 } } };
    await run(d, "player", { do: "forward" });
    assert.equal(d.calls.at(-1)[2].time, 35);
    const file = playing(fakeConsole());
    file.media = [{ id: "v", type: "video", title: "Clipe", file_url: "http://x/media/v.mp4", end_at: 90 }];
    await run(file, "player", { do: "seek", to: 110 });
    assert.equal(file.calls.at(-1)[2].time, 90);
});

// O modo treino (quadro 1 = C): a phone reads, never changes anything.
test("training: the phones read, every change is refused", async () => {
    const d = planConsole();
    d.training = () => true;
    assert.equal((await run(d, "state")).ok, true, "reads go on");
    for (const [action, args] of [["next", {}], ["black", { on: true }], ["end", {}], ["setlist.add", { kind: "song", id: "s1" }]]) {
        const r = await run(d, action, args);
        assert.equal(r.ok, false, action);
        assert.equal(r.code, "blocked", action);
        assert.match(r.message, /modo treino/, action);
    }
    assert.deepEqual(d.calls.filter((c) => c[0] !== "say"), [], "nothing ran");
});

test("a send of the phone still waiting its turn does not go on air after an Encerrar (DEZ-408)", async () => {
    const asks = createAsks();
    let release;
    const gate = new Promise((r) => { release = r; });
    const went = [];
    const d = fakeConsole({
        ask: asks.ask,
        mayGo: asks.may,
        end: async () => { asks.heard("clear"); return true; },
        buildStage: async (item) => { if (item.id === "a") await gate; return { id: item.id, title: item.title }; },
        sendStage: async (stage, opts) => { if (!asks.may(opts.asked)) return false; went.push(stage.id); return true; },
    });
    const runner = createRemoteRunner(d);
    const first = runner.run({ action: "sendItem", args: { itemId: "a" }, v: 2 });
    const second = runner.run({ action: "sendItem", args: { itemId: "t" }, v: 2 });
    await runner.run({ action: "end", v: 2 });
    release();
    assert.deepEqual((await Promise.all([first, second])).map((r) => r.ok), [false, false]);
    assert.deepEqual(went, []);
    assert.equal((await runner.run({ action: "sendItem", args: { itemId: "t" }, v: 2 })).ok, true, "asked for after it, it goes");
});

test("a tap made for the item before is refused, and says why (DEZ-412)", async () => {
    const d = fakeConsole({ cur: { screen: "show", content: { kind: "lyrics", title: "B", slides: [{ text: "a" }, { text: "b" }], index: 0, startedAt: 900 }, history: [] } });
    for (const [action, args] of [["next", { of: 100 }], ["prev", { of: 100 }], ["goto", { index: 1, of: 100 }]]) {
        const r = await run(d, action, args);
        assert.deepEqual([r.ok, r.status, r.message], [false, 409, M.airMoved], action);
    }
    assert.equal(d.calls.length, 0);
    assert.equal((await run(d, "next", { of: 900 })).ok, true);
    assert.deepEqual(d.calls.at(-1), ["callOp", "content.next", { of: 900 }], "main checks it once more");
    assert.equal((await run(d, "goto", { index: 1, of: 900 })).ok, true);
    assert.deepEqual(d.calls.at(-1), ["callOp", "content.goTo", { index: 1, of: 900 }]);
});

test("training: the phones' Setlist follows the real air, never the item practised (DEZ-067)", async () => {
    // `live` is what main holds (nothing sent yet); the console's own marks are of its copy.
    const d = sent(planConsole({ airItemId: "t", airNow: true, nextItem: null }), null, false);
    d.training = () => true;
    const mine = (await run(d, "state")).data;
    assert.equal(mine.airItemId, null);
    assert.equal(mine.nextItemId, "a", "nothing on air: the first item is the next");
    assert.equal(mine.prevItemId, null);
    assert.equal((await asTeam(d, "state", {})).data.airItemId, null, "the Equipe's too");
});

// -- A slow command (DEZ-059, DEZ-060) ---------------------------------------
// The clock and the timers are the test's: `wait` lets that long go by.
const slowConsole = (t, over = {}) => {
    t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: 0 });
    const verses = [{ number: 16, text: "Versículo 16" }];
    const after = (ms, value) => new Promise((r) => { setTimeout(r, ms, value); });
    const d = fakeConsole(over);
    d.after = after;
    d.readMs = 4000;
    d.referenceVerses = () => after(d.readMs, { version: "NAA", verses });
    d.cur = { ...d.cur, content: { ...d.cur.content, startedAt: 10 } };
    d.addPassage = async ({ ref }) => { d.calls.push(["addPassage"]); return { title: `${ref.book} ${ref.chapter}` }; };
    d.did = (name) => d.calls.some((c) => c[0] === name || c[1] === name);
    // Tela preta and Logo are on air as soon as they are asked for, as in the live state.
    const { liveOp } = d;
    d.liveOp = async (op, args) => { await liveOp(op, args); if (op === "screen.set") d.cur = { ...d.cur, screen: args.mode }; };
    const settle = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };
    d.wait = async (ms) => { await settle(); t.mock.timers.tick(ms); await settle(); };
    return d;
};
const JOHN = { book: "João", chapter: 3, verseStart: 16, verseEnd: 16 };

test("bibleSend: a chapter that comes late never goes on air, and the phone is told before its wait is over", async (t) => {
    const d = slowConsole(t);
    d.readMs = 10000;
    const sent = createRemoteRunner(d).answer({ action: "bibleSend", args: JOHN, v: 2 });
    await d.wait(PROTOCOL.limits.slowTimeoutMs - 1);
    const r = await Promise.race([sent, Promise.resolve("no answer yet")]);
    assert.equal(r.code, "busy", "a definite refusal, not the 504's \"Não sei se foi\"");
    await d.wait(5000);
    assert.equal(d.did("sendStage"), false);
});

test("bibleSend: what is on air changed during the read, so the passage stays out; a slide moved is no change", async (t) => {
    const during = async (what, over) => {
        const d = slowConsole(t, over);
        const runner = createRemoteRunner(d);
        const sent = runner.answer({ action: "bibleSend", args: JOHN, v: 2 });
        await d.wait(500);
        await what(d, runner);
        await d.wait(4000);
        const r = await sent;
        t.mock.timers.reset();
        return { r, went: d.did("sendStage") };
    };
    const ended = await during((d, runner) => runner.answer({ action: "end", v: 2 }));
    assert.equal(ended.went, false, "Encerrar on the phone");
    assert.equal(ended.r.code, "blocked");
    assert.equal((await during((d) => { d.cur = { ...d.cur, content: null }; })).went, false, "Esc on the console");
    assert.equal((await during((d) => { d.cur = { ...d.cur, content: { ...d.cur.content, startedAt: 500 } }; })).went, false, "the next song from the console");
    assert.equal((await during((d) => { d.cur = { ...d.cur, media: { kind: "video", shownAt: 500 } }; })).went, false, "a video from the console");
    assert.equal((await during((d) => { d.cur = { ...d.cur, screen: "black" }; })).went, false, "Tela preta on the console: a send would lift it");
    assert.equal((await during((d, runner) => runner.answer({ action: "black", args: { on: true }, v: 2 }))).went, false, "Tela preta on the phone");
    assert.equal((await during((d) => { d.cur = { ...d.cur, content: { ...d.cur.content, index: 1 } }; })).went, true, "only the slide moved");
    assert.equal((await during((d, runner) => runner.answer({ action: "alertClear", v: 2 }))).went, true, "an aviso rápido taken off");
    assert.equal((await during(() => {})).went, true);
});

test("bibleSend: what the air does not show is heard too: Encerrar with nothing on air, a newer send of the console", async (t) => {
    const during = async (what) => {
        const d = slowConsole(t);
        const asks = createAsks();
        Object.assign(d, { ask: asks.ask, mayGo: asks.may, end: async () => { asks.heard("clear"); return true; } });
        d.cur = { ...d.cur, content: null, session: null };
        const runner = createRemoteRunner(d);
        const going = runner.answer({ action: "bibleSend", args: JOHN, v: 2 });
        await d.wait(500);
        await what(asks, runner);
        await d.wait(4000);
        const r = await going;
        t.mock.timers.reset();
        return { r, asked: d.calls.find((c) => c[0] === "sendStage")?.[2].asked };
    };
    const ended = await during((asks, runner) => runner.answer({ action: "end", v: 2 }));
    assert.deepEqual([ended.r.ok, ended.r.code, ended.r.message], [false, "blocked", "Não foi ao ar: a projeção mudou enquanto carregava."]);
    assert.equal(ended.asked, undefined);
    const newer = await during((asks) => { asks.went(asks.ask()); });
    assert.deepEqual([newer.r.ok, newer.asked], [false, undefined], "the console sent something after it was asked for");
    // The ticket goes with the send, which checks it once more (useConsole's send).
    const went = await during(() => {});
    assert.deepEqual([went.r.ok, went.asked?.seq], [true, 1]);
});

test("setlist.add: a passage whose chapter comes late is not added after the phone was told", async (t) => {
    const d = slowConsole(t);
    d.readMs = 10000;
    const runner = createRemoteRunner(d);
    const added = runner.answer({ action: "setlist.add", args: JOHN, v: 2 });
    const next = runner.answer({ action: "next", v: 2 });
    await d.wait(0);
    assert.equal((await next).ok, true, "the slides never wait behind the Setlist");
    await d.wait(PROTOCOL.limits.slowTimeoutMs - 1);
    assert.equal((await added).code, "busy");
    await d.wait(5000);
    assert.equal(d.did("addPassage"), false);
    assert.ok(PROTOCOL.limits.slowActions.includes("setlist.add"), "the phone waits for it as for the Bíblia's");
});

test("the Equipe's messages wait in a line of their own: the slides go on at once", async (t) => {
    const d = slowConsole(t);
    d.youtubeTitle = () => new Promise(() => {});
    d.createMessage = async (row) => ({ id: "m", ...row });
    const runner = createRemoteRunner(d);
    for (const id of ["dQw4w9WgXcQ", "aQw4w9WgXcQ", "bQw4w9WgXcQ"]) runner.answer({ action: "request.send", args: { from: "Ana", link: `https://youtu.be/${id}` }, v: 2, role: "team" });
    const next = runner.answer({ action: "next", v: 2 });
    await d.wait(0);
    assert.equal(d.did("content.next"), true);
    assert.equal((await next).ok, true);
});

test("setlist.add: the passage goes into the Setlist as it is once the chapter came, not as it was at the tap", async (t) => {
    const d = slowConsole(t);
    // The console draws again while the chapter loads: another item came in, or another culto was chosen.
    let page = d;
    const added = createRemoteRunner(() => page).answer({ action: "setlist.add", args: JOHN, v: 2 });
    await d.wait(500);
    const into = [];
    page = { ...d, addPassage: async ({ ref }) => { into.push(ref.book); return { title: "João 3:16" }; } };
    await d.wait(4000);
    assert.equal((await added).ok, true);
    assert.deepEqual(into, ["João"]);
    assert.equal(d.did("addPassage"), false, "never the list of 4 s ago");
});

test("a pedido that waited behind slow links still goes in: the Equipe's page has no word for one lost", async (t) => {
    const d = slowConsole(t, { service: { id: "svc" } });
    const made = [];
    d.now = () => Date.now();
    d.youtubeTitle = () => new Promise(() => {});
    d.createMessage = async (row) => { made.push(row.link); return { id: `m${made.length}`, ...row }; };
    const runner = createRemoteRunner(d);
    const all = ["dQw4w9WgXcQ", "aQw4w9WgXcQ", "bQw4w9WgXcQ"].map((id) => runner.answer({ action: "request.send", args: { from: "Ana", link: `https://youtu.be/${id}` }, v: 2, role: "team" }));
    for (let i = 0; i < 3; i++) await d.wait(2000);
    assert.equal(made.length, 3, "the third waited 4 s, its phone 3");
    assert.deepEqual((await Promise.all(all)).map((r) => r.ok), [true, true, true]);
});

test("a tap that waited past what its phone waits for is dropped, never run later", async (t) => {
    const d = slowConsole(t);
    const runner = createRemoteRunner(d);
    runner.answer({ action: "bibleSend", args: JOHN, v: 2 });
    const old = runner.answer({ action: "next", v: 2 });
    await d.wait(2000);
    const fresh = runner.answer({ action: "next", v: 2 });
    await d.wait(2000);
    assert.equal((await old).code, "busy", "waited 4 s: its phone gave up at 3 s");
    assert.equal((await fresh).ok, true, "waited 2 s");
    assert.equal(d.calls.filter((c) => c[1] === "content.next").length, 1, "one slide, never two at once");
    // A send still waiting when somebody ends the projection never goes after it.
    d.calls.length = 0;
    d.readMs = 1500;
    runner.answer({ action: "bibleSend", args: JOHN, v: 2 });
    const item = runner.answer({ action: "sendItem", args: { itemId: "t" }, v: 2 });
    await d.wait(500);
    await runner.answer({ action: "end", v: 2 });
    await d.wait(1000);
    assert.equal((await item).code, "blocked");
    assert.equal(d.did("sendStage"), false);
});

// The console's page hung, the phones were told 504 (or that it was starting
// again) and the page woke up with every tap still in its queue.
test("a tap that sat in a page that had stopped answering is dropped, the emergencies too", async (t) => {
    const d = slowConsole(t);
    d.now = () => Date.now();
    const made = [];
    d.createMessage = async (row) => { made.push(row.text); return { id: "m1", ...row }; };
    const runner = createRemoteRunner(d);
    const at = Date.now() - 20000;
    for (const [action, args] of [["next", {}], ["end", {}], ["black", { on: true }], ["clear", {}], ["library", { tab: "songs" }]]) {
        assert.equal((await runner.answer({ action, args, v: 2, at })).code, "busy", action);
    }
    assert.deepEqual(d.calls, [], "what the screens show now is another moment's");
    // A message still goes in.
    assert.equal((await runner.answer({ action: "chat.send", args: { from: "Ana", text: "oi" }, v: 2, role: "team", at })).ok, true);
    assert.deepEqual(made, ["oi"]);
    assert.equal((await runner.answer({ action: "end", v: 2, at: Date.now() - 2000 })).ok, true, "its phone still waits");
    // Windows put the clock back meanwhile: as if it came now.
    assert.equal((await runner.answer({ action: "next", v: 2, at: Date.now() + 3600000 })).ok, true);
});
