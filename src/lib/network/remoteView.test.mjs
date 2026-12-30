import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ACTIVITY_KINDS, emptyState, applyOp } from "../../../shared/live-state.mjs";
import { revealAction } from "../console/school.js";
import {
    pulpitView,
    capsOf, canRun, kindOf, allowed, airHeader, bannerOf, slideInfo, slideRows, playerInfo, volumeStep,
    followInfo, timerInfo, setlistRows, dragTarget, dragShift, setlistStrip, SWAP_TO,
    MEDIA_CHIPS, libraryArgs, emptyList, joinPage, mediaRow, sendMediaArgs,
    fieldRef, fieldBook, tapVerse, clearBibleSelection, refLabel, bibleArgs, BIBLE_SECTIONS, bibleVersions,
    coverOf, nowBarInfo, addToSetlistArgs, biblePlanArgs,
    onAirNow, presentRows, dockModes, endState, verseRows, chapterArgs, UNDO_MS,
} from "./remoteView.js";

const T = 1_000_000;
const song = (extra = {}) => applyOp(emptyState(T), "content.show", { kind: "lyrics", title: "Tu és digno", slides: [{ text: "Tu és digno\nde toda honra" }, { text: "Santo, santo" }, { text: "Aleluia" }], index: 0, ...extra }, T);

test("caps gate the sections; an answer that names none opens none", () => {
    assert.equal(capsOf(null).size, 0);
    assert.equal(capsOf({ items: [] }).size, 0);
    const v2 = capsOf({ caps: ["live", "lock"] });
    assert.ok(canRun(v2, "lock"));
    assert.ok(canRun(v2, "state"));
    assert.ok(!canRun(v2, "library"));
    assert.ok(!canRun(v2, "nope"));
});

test("locked screens and a dead link refuse what puts on air; taking off always works", () => {
    assert.equal(kindOf("next"), "S");
    assert.equal(kindOf("player", { do: "swap" }), "T");
    assert.equal(kindOf("layer", { which: "text", on: false }), "T");
    assert.equal(kindOf("layer", { which: "text", on: true }), "S");
    for (const flags of [{ locked: true }, { stale: true }]) {
        assert.equal(allowed("next", {}, flags), false);
        assert.equal(allowed("sendItem", { itemId: "a" }, flags), false);
        assert.equal(allowed("undo", {}, flags), false);
        for (const a of ["black", "logo", "clear", "end", "alertClear", "lock"]) assert.equal(allowed(a, {}, flags), true, a);
        assert.equal(allowed("off", { layer: "media" }, flags), true);
        assert.equal(allowed("state", {}, flags), true);
    }
    assert.equal(allowed("next", {}, {}), true);
});

test("the header: red on air, amber for Tela preta, Logo or locked, grey for nothing or no link", () => {
    const s = song();
    const h = airHeader(s, { now: T + 102_000 });
    assert.equal(h.tone, "air");
    assert.equal(h.title, "Tu és digno");
    assert.equal(h.pos, "1/3");
    assert.equal(h.since, "1:42");
    assert.deepEqual(h.chips.map((c) => [c.label, c.action, c.args]), [["Letra", "off", { layer: "content" }]]);
    const black = airHeader(applyOp(s, "screen.set", { mode: "black" }, T));
    assert.equal(black.tone, "amber");
    assert.equal(black.title, "Tela preta");
    assert.equal(black.pos, "");
    assert.deepEqual(black.chips[0], { key: "black", label: "Tela preta", action: "black", args: { on: false }, amber: true });
    assert.equal(airHeader(applyOp(s, "screen.set", { mode: "logo" }, T)).title, "Logo na tela");
    const locked = airHeader(applyOp(s, "screens.lock", { locked: true }, T));
    assert.equal(locked.tone, "amber");
    assert.equal(locked.locked, true);
    const stale = airHeader(s, { stale: true });
    assert.equal(stale.tone, "grey");
    assert.equal(stale.since, "");
    const none = airHeader(emptyState(T));
    assert.equal(none.tone, "grey");
    assert.equal(none.title, "Nada no ar");
    assert.deepEqual(none.chips, []);
    const alert = airHeader(applyOp(s, "alert.show", { message: "Carro", type: "message" }, T));
    assert.ok(alert.chips.some((c) => c.action === "alertClear"));
});

test("one banner at a time: no link, then an unknown outcome, then locked", () => {
    assert.equal(bannerOf({}), null);
    assert.match(bannerOf({ stale: true, unknown: true, locked: true }).text, /Sem sinal/);
    const u = bannerOf({ unknown: true, locked: true });
    assert.equal(u.text, "Não sei se foi — confira a tela");
    assert.equal(u.refresh, true);
    const locked = bannerOf({ locked: true });
    assert.match(locked.text, /Segure para destravar/);
    assert.equal(locked.unlock, true);
    assert.match(bannerOf({ locked: true, canUnlock: false }).text, /Saídas/);
});

test("the slide now and next, and Revelar on an activity not revealed", () => {
    const s = song();
    assert.deepEqual(slideInfo(s.content), { has: true, index: 0, count: 3, now: "Tu és digno\nde toda honra", next: "Santo, santo", reveal: false });
    assert.equal(slideInfo(null).has, false);
    const quiz = applyOp(emptyState(T), "content.show", { kind: "text", title: "Quiz", slides: [{ text: "Quem?", activity: { kind: "choice", options: ["A", "B"], answer: 0 } }], index: 0 }, T);
    assert.deepEqual(slideInfo(quiz.content).reveal, ["revelar a resposta", "Revelar"]);
    const shown = applyOp(quiz, "content.reveal", { step: 1 }, T);
    assert.equal(slideInfo(shown.content).reveal, false);
    const rows = slideRows(s.content);
    assert.deepEqual(rows[0], { i: 0, title: "Tu és digno", sub: "de toda honra", air: true });
    assert.equal(rows[2].air, false);
});

test("the player card, volume in steps, Letra automática and the timer", () => {
    assert.equal(playerInfo(emptyState(T)), null);
    const v = applyOp(emptyState(T), "media.show", { kind: "video", url: "http://x/v.mp4", title: "Abertura", duration: 200 }, T);
    const p = playerInfo(v, T + 50_000);
    assert.equal(p.layer, "media");
    assert.equal(p.title, "Abertura");
    assert.equal(p.at, "0:50");
    assert.equal(p.length, "3:20");
    assert.equal(p.pct, 25);
    assert.equal(p.paused, false);
    assert.equal(p.volume, 100);
    assert.deepEqual(p.swap, { disabled: false, title: "Tirar o vídeo · o som continua", sound: false });
    // Music that played out stays on its channel: the button is Tocar (DEZ-391).
    const over = applyOp(applyOp(emptyState(T), "audio.show", { url: "http://x/a.mp3" }, T), "audio.ended", { url: "http://x/a.mp3" }, T + 9000);
    assert.equal(playerInfo(over, T + 20_000).paused, true);
    assert.equal(playerInfo(applyOp(over, "transport", { layer: "audio", action: "play", time: 0 }, T + 21_000), T + 22_000).paused, false);
    assert.equal(volumeStep(60, 10), 70);
    assert.equal(volumeStep(95, 10), 100);
    assert.equal(volumeStep(4, -10), 0);
    assert.equal(followInfo(song().content), null);
    const t = applyOp(emptyState(T), "tool.show", { mode: "timer", durationMs: 300_000 }, T);
    assert.deepEqual(timerInfo(t, T + 60_000), { mode: "timer", text: "4:00", adjust: true });
    assert.equal(timerInfo(emptyState(T)), null);
});

test("the Setlist: sections as headers, time and length, no ar / próximo / último and the file states", () => {
    const state = {
        airItemId: "b", nextItemId: "c",
        items: [
            { id: "s", title: "Louvor", type: "SECTION", section: true },
            { id: "a", title: "Abertura", type: "VIDEO", at: 68100, dur: 200, st: "missing" },
            { id: "b", title: "Tu és digno", type: "SONG", at: 68400, dur: 252, st: "ok" },
            { id: "c", title: "João 3:16", type: "BIBLE", at: 68700, dur: 0 },
        ],
    };
    const rows = setlistRows(state);
    assert.deepEqual(rows[0], { id: "s", section: true, title: "Louvor" });
    assert.equal(rows[1].sub, "Vídeo · 18:55 · 3:20");
    assert.equal(rows[1].st, "missing");
    assert.equal(rows[1].stText, "Arquivo não encontrado");
    assert.equal(rows[2].tag, "air");
    assert.equal(rows[3].tag, "next");
    assert.equal(rows[3].sub, "Bíblia · 19:05");
    // After Esc: the item sent last is "último", never red.
    const after = setlistRows({ ...state, airItemId: null, nextItemId: null }, { session: { itemId: "b" } });
    assert.equal(after[2].tag, "last");
    assert.deepEqual(setlistRows(null), []);
});

test("the Setlist drag: where the row lands and how the others make room", () => {
    // Four rows 50 px tall: middles 25, 75, 125, 175.
    const mids = [25, 75, 125, 175];
    assert.equal(dragTarget(mids, 0, 25), 0, "not moved");
    assert.equal(dragTarget(mids, 0, 130), 2, "row 0 past the third middle");
    assert.equal(dragTarget(mids, 3, 10), 0, "the last to the top");
    assert.equal(dragTarget(mids, 1, 400), 3, "past the end: the last place");
    // Row 0 held over index 2: rows 1 and 2 go up; row 3 stays.
    assert.deepEqual([0, 1, 2, 3].map((j) => dragShift(j, 0, 2, 53)), [0, -53, -53, 0]);
    // Row 3 held over index 1: rows 1 and 2 go down.
    assert.deepEqual([0, 1, 2, 3].map((j) => dragShift(j, 3, 1, 53)), [0, 53, 53, 0]);
    assert.equal(dragShift(2, -1, 0, 53), 0, "no drag");
});

test("Apresentar's strip: Item anterior and Próximo item in Setlist order", () => {
    const items = [{ id: "a", title: "Hino" }, { id: "b", title: "", st: "missing" }, { id: "c", title: "Oferta" }];
    assert.deepEqual(setlistStrip({ items, prevItemId: "a", nextItemId: "c", backItemId: "c" }), {
        prev: { id: "a", title: "Hino", ok: true }, next: { id: "c", title: "Oferta", ok: true }, prevWord: "Item anterior", hasPrev: true,
    });
    assert.deepEqual(setlistStrip({ items, prevItemId: null, nextItemId: "b" }).next, { id: "b", title: "Sem título", ok: false });
    // An older console: its Voltar (from the history) stands in.
    const old = setlistStrip({ items, backItemId: "c" });
    assert.equal(old.prev.id, "c");
    assert.equal(old.prevWord, "Voltar");
    assert.equal(setlistStrip({ items }).hasPrev, false, "a state that names neither");
});

test("Mídia: each chip's library page, a search, pages of 30", () => {
    assert.deepEqual(libraryArgs("songs"), { tab: "songs", skip: 0, limit: 30 });
    assert.deepEqual(libraryArgs("video", "  Páscoa ", 30), { tab: "media", skip: 30, limit: 30, kind: "video", q: "Páscoa" });
    assert.deepEqual(libraryArgs("pdf").kind, "pdf");
    assert.equal(libraryArgs("pieces").tab, "pieces");
    assert.equal(libraryArgs("materials").tab, "materials");
    assert.equal(libraryArgs("songs", "x".repeat(80)).q.length, 40);
    assert.deepEqual(MEDIA_CHIPS.map((c) => c.label), ["Músicas", "Vídeos", "Imagens", "Áudios", "Slides", "Avisos", "Escola"]);
});

test("Mídia: pages join in order; an answer for an older search or out of order is dropped", () => {
    const page = (skip, n, total) => ({ skip, total, ready: true, rows: Array.from({ length: n }, (_, i) => ({ id: `r${skip + i}`, title: `R${skip + i}` })) });
    let l = emptyList("songs|");
    l = joinPage(l, "songs|", page(0, 30, 45));
    assert.equal(l.rows.length, 30);
    assert.equal(l.done, false);
    assert.equal(joinPage(l, "songs|", page(0, 30, 45)), l, "the same page twice");
    assert.equal(joinPage(l, "songs|graça", page(30, 15, 45)), l, "another search");
    l = joinPage(l, "songs|", page(30, 15, 45));
    assert.equal(l.rows.length, 45);
    assert.equal(l.done, true);
    assert.equal(joinPage(emptyList("k"), "k", { skip: 0, total: 0, ready: false, rows: [] }).ready, false);
});

test("Mídia: a row's state blocks the pick; a video asks where it plays", () => {
    assert.deepEqual(mediaRow({ id: "v", title: "Abertura", sub: "Vídeo", dur: 200, st: "ok", thumb: "/media/p.jpg" }), { id: "v", title: "Abertura", sub: "Vídeo · 3:20", thumb: "/media/p.jpg", st: null, stText: "" });
    const missing = mediaRow({ id: "m", title: "", st: "missing", thumb: "http://evil/x.jpg" });
    assert.equal(missing.st, "missing");
    assert.equal(missing.stText, "Arquivo não encontrado");
    assert.equal(missing.thumb, null);
    assert.equal(missing.title, "Sem título");
    assert.deepEqual(sendMediaArgs("songs", "s1"), { kind: "song", id: "s1" });
    assert.deepEqual(sendMediaArgs("video", "v1", true), { kind: "media", id: "v1", toVideo: true });
    assert.deepEqual(sendMediaArgs("video", "v1", false), { kind: "media", id: "v1" });
    assert.deepEqual(sendMediaArgs("image", "i1", true), { kind: "media", id: "i1" });
    assert.deepEqual(sendMediaArgs("pieces", "p"), { kind: "piece", id: "p" });
    assert.deepEqual(sendMediaArgs("materials", "e"), { kind: "material", id: "e" });
});

test("Bíblia: the field reads 'jo 3 16' as the console's quick jump does", () => {
    assert.deepEqual(fieldRef("jo 3 16"), { book: "João", chapter: 3, verseStart: 16, verseEnd: 16 });
    assert.deepEqual(fieldRef("Jo 3:16-18"), { book: "João", chapter: 3, verseStart: 16, verseEnd: 18 });
    assert.deepEqual(fieldRef("jo 3"), { book: "João", chapter: 3, verseStart: null, verseEnd: null });
    assert.deepEqual(fieldRef("1co 13 4-7"), { book: "1 Coríntios", chapter: 13, verseStart: 4, verseEnd: 7 });
    assert.equal(fieldRef("jo"), null);
    assert.equal(fieldRef("xyz 3"), null);
    assert.equal(fieldRef("jo 99"), null);
    assert.equal(fieldBook("joã"), "João");
    assert.equal(fieldBook("zz"), null);
});

test("Bíblia: tap, tap makes a range; the args are the contract's structured group", () => {
    const ch = { book: "João", chapter: 3, verseStart: null, verseEnd: null };
    const one = tapVerse(ch, 16);
    assert.deepEqual([one.verseStart, one.verseEnd], [16, 16]);
    const range = tapVerse(one, 18);
    assert.deepEqual([range.verseStart, range.verseEnd], [16, 18]);
    const back = tapVerse(tapVerse(ch, 18), 16);
    assert.deepEqual([back.verseStart, back.verseEnd], [16, 18]);
    const again = tapVerse(range, 5);
    assert.deepEqual([again.verseStart, again.verseEnd], [5, 5]);
    const off = tapVerse(one, 16);
    assert.equal(off.verseStart, null);
    assert.equal(refLabel(range), "João 3:16-18");
    assert.equal(refLabel(ch), "João 3");
    assert.equal(refLabel({ book: "João", chapter: null }), "João");
    assert.deepEqual(bibleArgs(range, "NVI"), { book: "João", chapter: 3, verseStart: 16, verseEnd: 18, version: "NVI" });
    assert.deepEqual(bibleArgs(ch), { book: "João", chapter: 3 });
    assert.equal(BIBLE_SECTIONS[0][1].length + BIBLE_SECTIONS[1][1].length, 66);
});

test("Bíblia: the console's edition first, then the installed ones, then those online", () => {
    const v = bibleVersions({ version: "ARA", installed: ["NVI"] });
    assert.equal(v[0].id, "ARA");
    assert.ok(v.find((x) => x.id === "NVI").installed);
    assert.ok(!v.some((x) => x.id === "AA"), "AA is neither installed nor online");
    // NVI has no online source (bolls.life does not carry it): offered only installed.
    assert.equal(bibleVersions(null)[0].id, "ACF");
    assert.ok(!bibleVersions(null).some((x) => x.id === "NVI"));
});

test("a presentation being prepared says how far, in the console's words, when it sends them", () => {
    const rows = setlistRows({ items: [
        { id: "p1", title: "Culto.pdf", type: "PDF", st: "blocked", progress: "Preparando páginas 3/12" },
        { id: "p2", title: "Velho.pdf", type: "PDF", st: "blocked" },
        { id: "p3", title: "Sumido.pdf", type: "PDF", st: "missing", progress: "Preparando páginas 1/2" },
    ] });
    assert.deepEqual(rows.map((r) => r.stText), ["Preparando páginas 3/12", "Preparando páginas", "Arquivo não encontrado"], "a console that says nothing, or another state, keeps the old words");
    assert.equal(mediaRow({ id: "m", title: "Lição", st: "blocked", progress: "Não deu para preparar as páginas: o arquivo está corrompido ou incompleto." }).stText, "Não deu para preparar as páginas: o arquivo está corrompido ou incompleto.");
    assert.equal(mediaRow({ id: "m", title: "Lição", st: "ok", progress: "x" }).stText, "");
});

test("the No ar bar: nothing on air hides it; slides give the line, the place, the next and the arrows", () => {
    assert.equal(nowBarInfo(null), null);
    assert.equal(nowBarInfo(emptyState(T)), null);
    const s = nowBarInfo(song());
    assert.deepEqual(s, { tone: "air", now: "Tu és digno / de toda honra", pos: "1/3", next: "Próximo: Santo, santo", arrows: true, reveal: false });
    // The last slide: the item's title under it.
    assert.equal(nowBarInfo(song({ index: 2 })).next, "Tu és digno");
    // A video: what the header says, no arrows.
    const v = nowBarInfo(applyOp(emptyState(T), "media.show", { kind: "video", url: "http://x/v.mp4", title: "Abertura", duration: 200 }, T));
    assert.equal(v.now, "Abertura");
    assert.equal(v.arrows, false);
    // Tela preta over a song: the bar says so, the arrows stay.
    const black = nowBarInfo(applyOp(song(), "screen.set", { mode: "black" }, T));
    assert.equal(black.now, "Tela preta");
    assert.equal(black.tone, "amber");
    assert.equal(black.arrows, true);
    // An activity not revealed: → reveals.
    const quiz = applyOp(emptyState(T), "content.show", { kind: "text", title: "Quiz", slides: [{ text: "Quem?", activity: { kind: "choice", options: ["A", "B"], answer: 0 } }], index: 0 }, T);
    assert.equal(nowBarInfo(quiz).reveal, "Revelar");
});

test("what → does on an activity is said by its kind: a discussion's timer is never “a resposta” (DEZ-352)", () => {
    const kinds = [
        [{ kind: "choice", options: ["A", "B"], answer: 0 }, "revelar a resposta", "Revelar"],
        [{ kind: "truefalse", answer: true }, "revelar a resposta", "Revelar"],
        [{ kind: "blanks", blanks: [0, 1] }, "revelar a próxima palavra", "Revelar"],
        [{ kind: "memorize", rounds: 3 }, "apagar mais palavras", "Apagar palavras"],
        [{ kind: "discussion", seconds: 300 }, "iniciar o timer", "Iniciar timer"],
    ];
    assert.deepEqual(kinds.map(([a]) => a.kind).sort(), [...ACTIVITY_KINDS].sort(), "every kind there is");
    for (const [activity, does, button] of kinds) {
        const live = applyOp(emptyState(T), "content.show", { kind: "text", title: "Aula", slides: [{ text: "O Senhor é o meu pastor", activity }], index: 0 }, T);
        const bar = nowBarInfo(live);
        assert.equal(bar.next, `Próximo: ${does}`, activity.kind);
        assert.equal(bar.reveal, button);
        assert.equal(pulpitView(live).next, `Próximo: ${does}`);
        // The Escola's own button says the same thing.
        assert.equal(revealAction(activity, 0, 1).label.toLowerCase().replace("revelar resposta", "revelar a resposta").startsWith(does), true, activity.kind);
    }
});

test("a picture, a video, a timer or an aviso over the slides: the phone says so, never the slide as on air (DEZ-289)", () => {
    const over = (op, args, at = T + 1) => applyOp(song(), op, args, at);
    const covers = [
        [over("media.show", { kind: "image", url: "http://x/f.jpg", title: "Foto" }), "Imagem", "Foto"],
        [over("media.show", { kind: "video", url: "http://x/v.mp4", title: "Clipe" }), "Vídeo", "Clipe"],
        [over("video.show", { kind: "youtube", url: "https://youtu.be/dQw4w9WgXcQ", title: "Clipe" }), "Vídeo", "Clipe"],
        [over("tool.show", { mode: "timer", durationMs: 300000 }), "Timer", "Timer"],
        [over("communication.show", { item: { title: "Batismo", type: "announcement" } }), "Aviso", "Batismo"],
    ];
    for (const [live, word, title] of covers) {
        assert.equal(coverOf(live), word);
        const bar = nowBarInfo(live);
        assert.equal(bar.now, title, "the dock names what the church sees, as the header");
        assert.equal(bar.next, "Por baixo: Tu és digno / de toda honra");
        assert.equal(bar.arrows, true, "a tap is refused with what is over them (coveredStep)");
        const p = pulpitView(live);
        assert.equal(p.tone, "covered");
        assert.equal(p.covered, `${word} nas telas`);
        assert.equal(p.text, "Tu és digno\nde toda honra");
        assert.equal(p.arrows, true);
    }
    assert.equal(coverOf(song()), "");
    assert.equal(coverOf(null), "");
    assert.equal(coverOf(applyOp(song(), "screen.set", { mode: "logo" }, T)), "Logo");
    // A song sent with its own clip (the video channel first): its lyrics are what is on air, as on the Palco.
    const clip = applyOp(applyOp(emptyState(T), "video.show", { kind: "video", url: "http://x/c.mp4", title: "Tu és digno" }, T), "content.show", { kind: "lyrics", title: "Tu és digno", slides: [{ text: "Tu és digno" }], index: 0 }, T);
    assert.equal(coverOf(clip), "");
    // A verse on air under a clip already playing: the church goes on seeing the clip (the console's own send takes it off: videoLeaves).
    const under = applyOp(clip, "content.show", { kind: "bible", title: "João 3:16", slides: [{ text: "Porque Deus" }], index: 0 }, T + 5);
    assert.equal(coverOf(under), "Vídeo");
    // Nothing with slides under it: nothing is covered.
    assert.equal(coverOf(applyOp(emptyState(T), "tool.show", { mode: "clock" }, T)), "");
});

test("the text hidden in Camadas: the phone, the Púlpito and the Equipe say it, never the slide as on air (297)", () => {
    const hidden = applyOp(song(), "layers.hide", { layer: "content" }, T + 1);
    const h = airHeader(hidden, { now: T + 102_000 });
    assert.deepEqual([h.tone, h.title, h.pos, h.since], ["amber", "Texto oculto", "", ""], "as Tela preta");
    assert.deepEqual(h.chips.map((c) => c.key), ["content"], "what is on air can still be taken off");
    const bar = nowBarInfo(hidden);
    assert.deepEqual([bar.now, bar.next, bar.arrows], ["Texto oculto", "Por baixo: Tu és digno / de toda honra", true]);
    assert.equal(coverOf(hidden), "Texto oculto");
    const p = pulpitView(hidden);
    assert.deepEqual([p.tone, p.covered, p.text, p.arrows], ["covered", "Texto oculto nas telas", "Tu és digno\nde toda honra", true]);
    assert.equal(teamStrip(hidden).text, "No ar · Texto oculto");
    // A clip or a timer over it is what the church sees.
    assert.equal(coverOf(applyOp(hidden, "tool.show", { mode: "timer", durationMs: 300000 }, T + 2)), "Timer");
    assert.equal(airHeader(applyOp(hidden, "video.show", { kind: "video", url: "http://x/v.mp4", title: "Clipe" }, T + 2)).title, "Clipe");
    assert.equal(coverOf(applyOp(hidden, "layers.show", { layer: "content" }, T + 2)), "");
});

test("every page that marks the slides on air asks what covers them: the Biblioteca's song and the Bíblia's verse too (DEZ-289)", () => {
    for (const file of ["AirSlides", "MediaTab", "BibleTab"]) {
        const source = readFileSync(new URL(`../../components/network/remote/${file}.jsx`, import.meta.url), "utf8");
        // "No ar" said of what is there (not a comment, a song with no title, nor who puts things on air).
        const says = source.split("\n").map((l) => l.replace(/title \|\| "No ar"|põe no ar/g, "")).filter((l) => !/^\s*\/\//.test(l) && /\bno ar\b/i.test(l));
        assert.ok(says.length, file);
        for (const line of says) assert.match(line, /cover \? .*nas telas/, `${file}: ${line.trim()}`);
    }
});

test("Apresentar: every slide whole, the one on air, the next and those already shown", () => {
    assert.deepEqual(presentRows(null), []);
    const rows = presentRows(song({ index: 1, slides: [{ text: "A\nB", label: "Estrofe" }, { text: "C" }, { text: "D" }, { image_url: "x.png" }] }).content);
    assert.deepEqual(rows.map((r) => r.state), ["past", "air", "next", ""]);
    assert.equal(rows[0].label, "Estrofe · 1");
    assert.equal(rows[0].text, "A\nB", "the whole slide, its lines kept");
    assert.equal(rows[3].text, "Imagem");
    assert.equal(onAirNow(emptyState(T)), false);
    assert.equal(onAirNow(song()), true);
    assert.equal(onAirNow(applyOp(emptyState(T), "screen.set", { mode: "black" }, T)), true, "Tela preta is something to end");
});

test("a blank slide on the phone: its name once and “em branco” (owner 2026-12-26)", () => {
    const slides = [{ text: "A\nB", label: "Refrão" }, { text: "", label: "Instrumental" }, { text: "C" }];
    const [, row] = presentRows(song({ slides }).content);
    assert.deepEqual([row.label, row.text], ["Instrumental · 2", "em branco"]);
    assert.equal(slideRows(song({ slides }).content)[1].title, "Instrumental · em branco");
    assert.equal(nowBarInfo(song({ slides })).next, "Próximo: Instrumental · em branco");
    assert.equal(nowBarInfo(song({ slides, index: 1 })).now, "Instrumental · em branco");
    const v = pulpitView(song({ slides, index: 1 }));
    assert.deepEqual([v.text, v.empty, v.next], ["Instrumental · em branco", "", "Próximo: C"], "big on the Púlpito, where the words are");
    assert.equal(v.title.includes("Instrumental"), false, "said once");
    assert.match(pulpitView(song({ slides })).title, / · Refrão$/);
    // A PDF's page is a picture, never a blank.
    const page = song({ slides: [{ image_url: "p1.png", label: "Página 1" }] });
    assert.equal(presentRows(page.content)[0].text, "Página 1");
    assert.equal(pulpitView(page).text, "Página 1");
});

test("the dock: Letra with slides, Player with what plays, the operator's side kept while it means something", () => {
    assert.deepEqual(dockModes(emptyState(T)), { letra: false, player: false, mode: "letra" });
    assert.equal(dockModes(song()).mode, "letra");
    const video = applyOp(emptyState(T), "media.show", { kind: "video", url: "http://x/v.mp4", title: "Abertura", duration: 200 }, T);
    assert.deepEqual(dockModes(video), { letra: false, player: true, mode: "player" }, "only a video: the Player by itself");
    const both = applyOp(song(), "audio.show", { kind: "audio", url: "http://x/a.mp3", title: "Playback", duration: 200 }, T);
    assert.equal(dockModes(both).mode, "letra");
    assert.equal(dockModes(both, "player").mode, "player");
    assert.equal(dockModes(song(), "player").mode, "letra", "a side with nothing falls back");
    assert.equal(dockModes(applyOp(song(), "screen.set", { mode: "black" }, T)).letra, false, "under Tela preta the slides do not count");
});

test("Encerrar: off with nothing on air, armed on air, Desfazer for 8 s after the phone ended", () => {
    assert.deepEqual(endState({ live: emptyState(T) }), { state: "off", left: 0 });
    assert.deepEqual(endState({ live: song() }), { state: "arm", left: 0 });
    const ended = { at: T, undo: true };
    assert.deepEqual(endState({ live: emptyState(T), ended, now: T + 500, canUndo: true }), { state: "done", left: 8 });
    assert.equal(endState({ live: emptyState(T), ended, now: T - 900, canUndo: true }).left, 8, "never more than the 8 s");
    assert.equal(endState({ live: emptyState(T), ended, now: T + UNDO_MS, canUndo: true }).state, "off", "after 8 s it goes back");
    assert.equal(endState({ live: emptyState(T), ended, now: T + 500, canUndo: false }).state, "off", "a console without Desfazer");
    assert.equal(endState({ live: emptyState(T), ended: { at: T, undo: false }, now: T + 500, canUndo: true }).state, "off", "nothing to put back");
});

test("Bíblia verse by verse: the chapter asked once, the range's ends and inside marked", () => {
    assert.deepEqual(chapterArgs({ book: "Salmos", chapter: 23, verseStart: 1, verseEnd: 3 }, "ARC"), { book: "Salmos", chapter: 23, whole: true, version: "ARC" });
    assert.deepEqual(chapterArgs({ book: "Salmos", chapter: 23 }), { book: "Salmos", chapter: 23, whole: true });
    const verses = [1, 2, 3, 4].map((n) => ({ n, text: `v${n}` }));
    assert.deepEqual(verseRows(verses, { verseStart: 1, verseEnd: 3 }).map((r) => r.mark), ["sel", "in", "sel", ""]);
    assert.deepEqual(verseRows(verses, { verseStart: 4, verseEnd: 4 }).map((r) => r.mark), ["", "", "", "sel"]);
    assert.deepEqual(verseRows(verses, { verseStart: null }).map((r) => r.mark), ["", "", "", ""]);
    assert.deepEqual(verseRows(null, null), []);
});

test("+ Setlist: songs, files and materials go; avisos never; a passage only with its verses", () => {
    assert.deepEqual(addToSetlistArgs("songs", "s1"), { kind: "song", id: "s1" });
    for (const k of ["video", "image", "audio", "pdf"]) assert.deepEqual(addToSetlistArgs(k, "m"), { kind: "media", id: "m" });
    assert.deepEqual(addToSetlistArgs("materials", "e"), { kind: "material", id: "e" });
    assert.equal(addToSetlistArgs("pieces", "p"), null);
    assert.equal(addToSetlistArgs("songs", ""), null);
    assert.equal(biblePlanArgs(null), null);
    assert.equal(biblePlanArgs({ book: "João", chapter: 3, verseStart: null, verseEnd: null }), null);
    assert.deepEqual(biblePlanArgs({ book: "João", chapter: 3, verseStart: 16, verseEnd: 17 }, "NVI"), { book: "João", chapter: 3, verseStart: 16, verseEnd: 17, version: "NVI" });
});

// ---- The Equipe (Rodada Q PR4) ----
import {
    roleOf, pageRole, tabsFor, teamStrip, cleanName, youtubeId, youtubeUrl, youtubeCover, pedidoArgs, chatArgs, PEDIDO_LIMITS,
    messageRows, PICK_CHIPS, pedidoGlyph, teamSetlistRows, lyricParts, hasChords, songSub, hasUnseen, newestAt, requestsEvery, REQUESTS_CHAT_MS, REQUESTS_EVERY_MS, threadRows,
} from "./remoteView.js";
import PROTOCOL from "../../../shared/remoteProtocol.json" with { type: "json" };

test("the role picks the environment and its tabs", () => {
    assert.equal(roleOf(null), null);
    for (const role of ["control", "team", "pulpit"]) assert.equal(roleOf({ role, caps: [] }), role);
    // A role this page does not know, or none, is no page at all: never the Controle's.
    for (const odd of [{}, { caps: ["live"] }, { role: "" }, { role: null }, { role: "admin" }, { role: "toString" }]) {
        assert.equal(roleOf(odd), null, JSON.stringify(odd));
        assert.deepEqual(tabsFor({ caps: PROTOCOL.caps, ...odd }), []);
        assert.deepEqual(tabsFor({ caps: PROTOCOL.caps, ...odd }, "team"), [], "whatever the page was before");
    }
    const team = tabsFor({ role: "team", caps: PROTOCOL.teamCaps });
    assert.deepEqual(team.map(([k]) => k), ["chat", "songs", "setlist"], "N8: Chat (with the pedidos), Biblioteca, Setlist; no Bíblia");
    assert.deepEqual(team.map(([, label]) => label), ["Chat", "Biblioteca", "Setlist"]);
    const control = tabsFor({ role: "control", caps: PROTOCOL.caps.filter((c) => c !== "requests") });
    assert.deepEqual(control.map(([k]) => k), ["library", "present", "bible", "setlist", "more"], "the Biblioteca first (owner 2026-10-28, M1)");
    assert.equal(control[1][1], "No ar", "Apresentar is No ar (N1)");
    // A team never gets a projection tab, whatever caps say.
    assert.ok(!tabsFor({ role: "team", caps: PROTOCOL.caps }).some(([k]) => ["present", "library", "more"].includes(k)));
    // Before the console answers: the tabs of the page drawn, by its name, and no name is no tabs.
    assert.deepEqual(tabsFor(null, "team").map(([k]) => k), ["chat", "songs", "setlist"]);
    assert.deepEqual(tabsFor(null, "control").map(([k]) => k), ["library", "present", "bible", "setlist", "more"]);
    for (const none of [undefined, null, "", "admin", "pulpit"]) assert.deepEqual(tabsFor(null, none), [], String(none));
    // A console without requests: no Chat tab.
    assert.ok(!tabsFor({ role: "team", caps: ["library", "bible"] }).some(([k]) => k === "chat"));
});

test("the page a phone draws: the console's answer alone, else the role kept, else the Controle after a moment", () => {
    const roles = ["control", "team", "pulpit"];
    for (const role of roles) {
        assert.equal(pageRole({ role }, { kept: "control", waited: true }), role);
        assert.equal(pageRole(null, { kept: role }), role, "a reload draws it at once");
    }
    // The answer has no role, or one nobody knows: whatever was kept, no page.
    for (const odd of [{}, { role: "admin" }]) for (const kept of [null, ...roles]) assert.equal(pageRole(odd, { kept, waited: true }), null);
    // A role kept that this page does not know (one taken out by an update):
    // it waits for the answer, and never passes for the Controle.
    for (const kept of ["admin", "toString"]) for (const waited of [false, true]) assert.equal(pageRole(null, { kept, waited }), null, kept);
    // Never had an answer: a moment, then the Controle.
    assert.equal(pageRole(null, { waited: false }), null);
    assert.equal(pageRole(null, { waited: true }), "control");
});

test("every action an Equipe tab may run is one the contract lets the team run", () => {
    for (const a of ["state", "library", "bibleFind", "songText", "requests", "chat.send", "request.send"]) assert.equal(PROTOCOL.actions[a].team, true, a);
});

test("the strip says what is on air and that the phone only reads", () => {
    assert.deepEqual(teamStrip(song()), { tone: "air", text: "No ar · Tu és digno", pos: "1/3 · só leitura" });
    assert.deepEqual(teamStrip(emptyState(T)), { tone: "grey", text: "Nada no ar", pos: "só leitura" });
    // With no answer the strip has Atualizar, in the place of "só leitura" (mark 34 = A).
    assert.deepEqual(teamStrip(song(), { stale: true }), { tone: "grey", text: "Sem sinal do computador", pos: "", refresh: true });
    assert.deepEqual(teamStrip(song(), { unknown: true }), { tone: "amber", text: PROTOCOL.messages.unknownOutcome, pos: "", refresh: true });
    assert.equal(teamStrip(null).refresh, undefined, "the page still opening has no button");
    assert.equal(teamStrip(null).tone, "grey");
});

test("YouTube links: only YouTube's, rebuilt from the id", () => {
    assert.equal(youtubeId("youtu.be/dQw4w9WgXcQ"), "dQw4w9WgXcQ");
    assert.equal(youtubeId("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10"), "dQw4w9WgXcQ");
    assert.equal(youtubeId("https://m.youtube.com/shorts/dQw4w9WgXcQ"), "dQw4w9WgXcQ");
    assert.equal(youtubeId("https://vimeo.com/123"), null);
    assert.equal(youtubeId("https://evil.com/?v=dQw4w9WgXcQ"), null);
    assert.equal(youtubeId("https://u:p@youtube.com/watch?v=dQw4w9WgXcQ"), null);
    assert.equal(youtubeUrl("youtu.be/dQw4w9WgXcQ"), "https://www.youtube.com/watch?v=dQw4w9WgXcQ");
    assert.equal(youtubeCover("https://www.youtube.com/watch?v=dQw4w9WgXcQ"), "https://i.ytimg.com/vi/dQw4w9WgXcQ/mqdefault.jpg");
});

test("the pedido form against the contract's limits", () => {
    assert.equal(pedidoArgs({ song: "Raridade" }).error, "from");
    assert.equal(pedidoArgs({ from: "Lucas" }).error, "song");
    assert.deepEqual(pedidoArgs({ from: " Lucas ", song: "Raridade", singer: "Ana", note: "Depois da oferta", songId: "s-1" }).args,
        { from: "Lucas", song: "Raridade", singer: "Ana", note: "Depois da oferta", songId: "s-1" });
    assert.equal(pedidoArgs({ from: "L", song: "x", songId: "bad id!" }).args.songId, undefined);
    assert.equal(pedidoArgs({ from: "L", song: "x", link: "https://vimeo.com/1" }).message, PROTOCOL.messages.notYouTube);
    assert.equal(pedidoArgs({ from: "L", song: "x", link: "youtu.be/dQw4w9WgXcQ" }).args.link, "https://www.youtube.com/watch?v=dQw4w9WgXcQ");
    // A link alone is a pedido (vistoria 31/10): the console names it.
    assert.deepEqual(pedidoArgs({ from: "L", link: "youtu.be/dQw4w9WgXcQ", singer: "Ana" }).args, { from: "L", singer: "Ana", link: "https://www.youtube.com/watch?v=dQw4w9WgXcQ" });
    assert.equal(pedidoArgs({ from: "L", link: "https://vimeo.com/1" }).message, PROTOCOL.messages.notYouTube);
    const long = pedidoArgs({ from: "N".repeat(99), song: "S".repeat(200), singer: "C".repeat(99), note: "O".repeat(400) }).args;
    const spec = PROTOCOL.actions["request.send"].args;
    assert.equal(long.from.length, spec.from.max);
    assert.equal(long.song.length, spec.song.max);
    assert.equal(long.singer.length, spec.singer.max);
    assert.equal(long.note.length, spec.note.max);
    assert.equal(cleanName("  Ana   Souza "), "Ana Souza");
    assert.deepEqual(PEDIDO_LIMITS, { from: 40, singer: 60, song: 80, note: 200, link: 200, text: 280 });
    // A video or an audio of the library (S15), never beside a song.
    assert.deepEqual(pedidoArgs({ from: "Júlia", song: "Raridade · lyric video", mediaId: "m-1" }).args, { from: "Júlia", song: "Raridade · lyric video", mediaId: "m-1" });
    assert.deepEqual(pedidoArgs({ from: "J", song: "x", songId: "s-1", mediaId: "m-1" }).args, { from: "J", song: "x", songId: "s-1" });
    assert.equal(pedidoArgs({ from: "J", song: "x", mediaId: "bad id!" }).args.mediaId, undefined);
});

// S15 = A: Escolher da biblioteca's three tabs ask only what the Equipe
// may read (the library's songs, the Mídia's videos and audios).
test("the pedido sheet's tabs: Letras · Vídeos · Áudios", () => {
    assert.deepEqual(PICK_CHIPS.map((c) => [c.key, c.label, c.icon]), [["songs", "Letras", "music"], ["video", "Vídeos", "film"], ["audio", "Áudios", "volume"]]);
    const team = PROTOCOL.actions.library;
    for (const c of PICK_CHIPS) {
        const args = libraryArgs(c.key, "x", 0);
        assert.ok(team.teamArgs.tab.includes(args.tab), c.key);
        if (args.tab === "media") assert.ok(team.teamArgs.kind.includes(args.kind), c.key);
    }
    assert.deepEqual([{ media: "video" }, { media: "youtube" }, { media: "audio" }, { songId: "s" }, {}].map(pedidoGlyph), ["film", "youtube", "volume", "music", "music"]);
});

test("the chat composer: a text, or a link with a text of its own", () => {
    assert.equal(chatArgs({ from: "L", text: "  " }).error, "text");
    assert.deepEqual(chatArgs({ from: "L", text: "Oi" }).args, { from: "L", text: "Oi" });
    assert.deepEqual(chatArgs({ from: "L", link: "youtu.be/dQw4w9WgXcQ" }).args, { from: "L", text: "Vídeo do YouTube", link: "https://www.youtube.com/watch?v=dQw4w9WgXcQ" });
    assert.equal(chatArgs({ from: "L", text: "x".repeat(400) }).args.text.length, PROTOCOL.actions["chat.send"].args.text.max);
});

test("messages: mine on the right, a pedido's status", () => {
    const rows = messageRows([
        { id: "1", at: "2026-10-23T21:52:00.000Z", kind: "chat", from: "Marcos", text: "Oi", status: "open" },
        { id: "2", at: "2026-10-23T21:55:00.000Z", kind: "pedido", from: "lucas", singer: "Ana", song: "Raridade", text: "", status: "open" },
        { id: "3", at: "", kind: "pedido", from: "Ana", song: "X", status: "done", link: "https://www.youtube.com/watch?v=dQw4w9WgXcQ" },
    ], "Lucas");
    assert.equal(rows[0].mine, false);
    assert.equal(rows[1].mine, true);
    assert.equal(rows[1].status, "Enviado · aguardando o operador");
    assert.equal(rows[2].status, "✓ Atendido");
    assert.equal(rows[2].head, "Ana");
    assert.ok(rows[2].cover.startsWith("https://i.ytimg.com/"));
    assert.equal(messageRows([{ id: "x", from: "A" }], "")[0].mine, false);
    assert.equal(rows[1].by, "Você pediu");
    assert.equal(rows[0].by, "Pedido de Marcos");
    assert.equal(rows[1].icon, "music");
    assert.equal(messageRows([{ id: "v", kind: "pedido", from: "J", song: "Raridade", mediaId: "m", media: "video" }])[0].icon, "film");
});

test("the operator's rows say so (S12/S14), never mine even with my name", () => {
    const rows = messageRows([
        { id: "1", at: "2026-10-23T21:53:00.000Z", kind: "chat", side: "operator", from: "Operador", text: "Beleza", status: "open" },
        { id: "2", at: "2026-10-23T21:54:00.000Z", kind: "chat", side: "team", from: "Operador", text: "Sou eu", status: "open" },
        { id: "3", at: "2026-10-23T22:09:00.000Z", kind: "pedido", side: "operator", from: "Operador", singer: "Marcos", song: "Hino", status: "open" },
    ], "Operador");
    assert.deepEqual(rows.map((r) => [r.operator, r.mine]), [[true, false], [false, true], [true, false]]);
    assert.match(rows[0].head, /^Operador · \d\d:\d\d$/);
    assert.match(rows[1].head, /^Você · /);
    assert.equal(rows[2].by, "Anotado pelo operador");
    assert.equal(rows[2].status, "", "no \"aguardando\" on what the operator noted");
});

test("unseen: a row this phone did not send, newer than the last seen", () => {
    const rows = [
        { id: "1", at: "2026-10-23T21:52:00.000Z", from: "Lucas" },
        { id: "2", at: "2026-10-23T21:55:00.000Z", side: "operator", from: "Operador" },
    ];
    assert.equal(newestAt(rows), "2026-10-23T21:55:00.000Z");
    assert.equal(hasUnseen(rows, "", "Lucas"), true);
    assert.equal(hasUnseen(rows, "2026-10-23T21:53:00.000Z", "Lucas"), true, "the operator's answer");
    assert.equal(hasUnseen(rows, newestAt(rows), "Lucas"), false);
    assert.equal(hasUnseen([rows[0]], "", "lucas"), false, "my own is never new to me");
    assert.equal(hasUnseen([], "", "Lucas"), false);
});

test("the chat is asked every 5 s while it is open, the rest every 15 s", () => {
    assert.equal(requestsEvery("chat", true), REQUESTS_CHAT_MS);
    assert.equal(requestsEvery("chat", false), REQUESTS_EVERY_MS);
    assert.equal(requestsEvery("pedido", true), REQUESTS_EVERY_MS);
});

test("the Equipe's setlist: on air and the next one marked, songs open", () => {
    const rows = teamSetlistRows({ airItemId: "b", items: [
        { id: "a", title: "Aviso", type: "ANNOUNCEMENT" },
        { id: "b", title: "Tu és digno", type: "SONG", songId: "s1" },
        { id: "s", title: "Palavra", type: "SECTION", section: true },
        { id: "c", title: "João 3", type: "BIBLE" },
    ] });
    assert.deepEqual(rows.map((r) => r.tag ?? (r.section ? "sec" : null)), [null, "air", "sec", "next"]);
    assert.equal(rows[1].songId, "s1");
    assert.equal(rows[3].songId, null);
    assert.ok(teamSetlistRows({ items: [{ id: "a", type: "SONG" }] }).every((r) => !r.tag));
    assert.equal(teamSetlistRows({ items: [{ id: "a", type: "SONG", singer: " Ana " }] })[0].singer, "Ana", "who sings a pedido (S13)");
});

test("lyrics: chords cut out of the line, shown only with Cifra", () => {
    const s = { artist: "Pedras Vivas", key: "G", parts: [{ name: "Estrofe 1", lines: ["[G]Te amo, [D]Deus", ""] }, { name: "", lines: [] }] };
    assert.deepEqual(lyricParts(s), [{ name: "Estrofe 1", lines: [{ chords: "", text: "Te amo, Deus", note: "" }] }]);
    assert.equal(lyricParts(s, { chords: true })[0].lines[0].chords, "G  D");
    assert.equal(hasChords(s), true);
    assert.equal(hasChords({ parts: [{ lines: ["sem"] }] }), false);
    assert.equal(songSub(s), "Pedras Vivas · Tom G");
    // A musicians' note (owner 2026-11-26): apart, alone or after the line; a link is not one.
    assert.deepEqual(lyricParts({ parts: [{ name: "", lines: ["// suave", "[G]Rompe // 2x", "https://x.org"] }] })[0].lines,
        [{ chords: "", text: "", note: "suave" }, { chords: "", text: "Rompe", note: "2x" }, { chords: "", text: "https://x.org", note: "" }]);
});

test("SWAP_TO: each side opens the sign-in on the other, never signed in by itself", () => {
    // lan.cjs codePage reads ?role= (control | team) and asks for THAT side's code.
    assert.equal(SWAP_TO.team, "/lan/remote-code?role=team");
    assert.equal(SWAP_TO.control, "/lan/remote-code?role=control");
});

test("the Equipe's one thread: pedidos and chat merged by when they were sent (N8)", () => {
    const pages = {
        pedido: { total: 3, rows: [{ id: "p1", kind: "pedido", at: "2026-11-08T19:02:00Z" }, { id: "p2", kind: "pedido", at: "2026-11-08T19:10:00Z" }] },
        chat: { total: 2, rows: [{ id: "c1", kind: "chat", at: "2026-11-08T19:01:00Z" }, { id: "c2", kind: "chat", at: "2026-11-08T19:05:00Z" }] },
    };
    const t = threadRows(pages);
    assert.deepEqual(t.rows.map((r) => r.id), ["c1", "p1", "c2", "p2"]);
    assert.equal(t.more, true, "the computer keeps an older pedido");
    assert.equal(t.ready, true);
    assert.deepEqual(threadRows({ pedido: null, chat: null }), { rows: [], more: false, ready: false });
    assert.deepEqual(threadRows({ chat: { total: 1, rows: [{ id: "x", at: "1" }] } }).rows.map((r) => r.id), ["x"], "one kind alone");
    // A tie in time: the id decides, the same order every time.
    assert.deepEqual(threadRows({ pedido: { rows: [{ id: "b", at: "t" }] }, chat: { rows: [{ id: "a", at: "t" }] } }).rows.map((r) => r.id), ["a", "b"]);
});

test("N7: the passage on air controls itself from the Bíblia; the arrows name its verses", async () => {
    const { bibleOnAir, arrowLabels } = await import("./remoteView.js");
    const content = { kind: "bible", ref: { book: "Mateus", chapter: 5 }, index: 1, slides: [{ label: "v. 13" }, { label: "v. 14–15" }, { label: "v. 16 (1/2)" }, { label: "v. 16 (2/2)" }] };
    const air = bibleOnAir(content, { book: "Mateus", chapter: 5 });
    assert.equal(air.slideOf(13), 0);
    assert.equal(air.slideOf(15), 1);
    assert.equal(air.slideOf(16), 2, "a split verse goes to its first part");
    assert.equal(air.slideOf(20), null);
    assert.deepEqual([13, 14, 15, 16].map(air.stateOf), [null, "air", "air", "next"]);
    // Two verses cut in pieces: 17 is on the piece it starts on, and a piece
    // with no number of its own is still the verse it goes on with (DEZ-185).
    const cut = { ...content, index: 2, slides: [{ text: "16 Porque Deus", label: "v. 16–17 (1/3)" }, { text: "o mundo 17 Porque Deus", label: "v. 16–17 (2/3)" }, { text: "seja salvo", label: "v. 16–17 (3/3)" }, { text: "18 Quem crê", label: "v. 18" }] };
    const parts = bibleOnAir(cut, { book: "Mateus", chapter: 5 });
    assert.deepEqual([16, 17, 18].map(parts.slideOf), [0, 1, 3]);
    assert.deepEqual([16, 17, 18].map(parts.stateOf), [null, "air", "next"]);
    // 17 starts on the last of three pieces: until then 16 alone is on air.
    const late = (index) => bibleOnAir({ ...content, index, slides: [{ text: "16 Porque Deus", label: "v. 16–17 (1/3)" }, { text: "o mundo de tal maneira", label: "v. 16–17 (2/3)" }, { text: "que deu 17 Porque Deus", label: "v. 16–17 (3/3)" }, { text: "18 Quem crê", label: "v. 18" }] }, { book: "Mateus", chapter: 5 });
    assert.deepEqual([0, 1, 2, 3].map((i) => [16, 17, 18].map(late(i).stateOf)), [["air", null, null], ["air", "next", null], [null, "air", "next"], [null, null, "air"]]);
    // The slides' own marks win over a number of the text (DEZ-190).
    const loose = bibleOnAir({ ...content, index: 1, slides: [{ text: "16 Porque Deus", label: "v. 16–17 (1/3)", marks: [[16, 0]] }, { text: "eram 17 homens", label: "v. 16–17 (2/3)", marks: [[16]] }, { text: "e 17 Porque Deus", label: "v. 16–17 (3/3)", marks: [[16], [17, 2]] }] }, { book: "Mateus", chapter: 5 });
    assert.deepEqual([16, 17].map(loose.slideOf), [0, 2]);
    assert.deepEqual([16, 17].map(loose.stateOf), ["air", "next"]);
    assert.equal(bibleOnAir(content, { book: "Mateus", chapter: 6 }), null, "another chapter");
    assert.equal(bibleOnAir({ ...content, kind: "song" }, { book: "Mateus", chapter: 5 }), null);
    assert.equal(bibleOnAir(content, null), null);
    assert.deepEqual(arrowLabels(content), { prev: "v. 13", next: "v. 16" });
    assert.deepEqual(arrowLabels({ ...content, index: 0 }), { prev: "Anterior", next: "v. 14" });
    assert.deepEqual(arrowLabels({ kind: "song", slides: [{ label: "Refrão" }, {}], index: 0 }), { prev: "Anterior", next: "Próximo" });
});

test("a list of verses typed on the phone stays a list: marked, sent and put in the Setlist as it is (FUNC-007)", async () => {
    const { bibleOnAir, arrowLabels } = await import("./remoteView.js");
    const list = fieldRef("rm 8 28,38-39");
    assert.deepEqual(list, { book: "Romanos", chapter: 8, verseStart: 28, verseEnd: 39, verses: "28,38-39" });
    assert.equal(refLabel(list), "Romanos 8:28,38-39");
    assert.deepEqual(verseRows([27, 28, 29, 37, 38, 39].map((n) => ({ n, text: "" })), list).map((r) => r.mark), ["", "sel", "", "", "sel", "sel"]);
    const args = { book: "Romanos", chapter: 8, verseStart: 28, verseEnd: 39, verses: "28,38-39", version: "ARA" };
    assert.deepEqual([bibleArgs(list, "ARA"), biblePlanArgs(list, "ARA")], [args, args]);
    // A tap starts again; Desmarcar and a send leave the chapter.
    assert.deepEqual(tapVerse(list, 30), { book: "Romanos", chapter: 8, verseStart: 30, verseEnd: 30 });
    assert.deepEqual(clearBibleSelection(list), { book: "Romanos", chapter: 8, verseStart: null, verseEnd: null });
    // On air, a slide of verses picked apart holds only those.
    const content = { kind: "bible", ref: { book: "Romanos", chapter: 8 }, index: 0, slides: [{ label: "v. 28,38–39" }, { label: "v. 41" }] };
    const air = bibleOnAir(content, list);
    assert.deepEqual([28, 29, 38, 39, 41].map(air.slideOf), [0, null, 0, 0, 1]);
    assert.equal(arrowLabels({ ...content, index: 1 }).prev, "v. 28");
});

test("sending a marked passage clears the phone's selection for on-air verse navigation", () => {
    const marked = { book: "Mateus", chapter: 5, verseStart: 13, verseEnd: 16 };
    assert.deepEqual(clearBibleSelection(marked), { book: "Mateus", chapter: 5, verseStart: null, verseEnd: null });
    assert.equal(clearBibleSelection(null), null);
});

// O Púlpito (quadro 4 = C): the slide on air, its place, the next.
test("pulpitView: the slide on air, the next, and why the arrows are off", () => {
    const content = { title: "João 3", index: 0, slides: [{ text: "Porque Deus amou o mundo", label: "v. 16" }, { text: "Porque Deus enviou", label: "v. 17" }] };
    const v = pulpitView({ screen: "show", content });
    assert.equal(v.tone, "air");
    assert.equal(v.title, "João 3 · v. 16");
    assert.equal(v.pos, "1/2");
    assert.equal(v.text, "Porque Deus amou o mundo");
    assert.equal(v.next, "Próximo: Porque Deus enviou");
    assert.equal(v.arrows, true);
    assert.equal(v.banner, null);
    assert.equal(pulpitView({ screen: "show", content: { ...content, index: 1 } }).next, "Último slide");
    // Tela preta over it: still the slide, said so.
    const black = pulpitView({ screen: "black", content });
    assert.equal(black.tone, "covered");
    assert.equal(black.covered, "Tela preta nas telas");
    // A song's introduction: no text yet, slide 1 is next.
    const intro = pulpitView({ screen: "show", content: { ...content, intro: true } });
    assert.equal(intro.text, "");
    assert.equal(intro.next, "Próximo: Porque Deus amou o mundo");
    // Nothing on air, or no slides: no arrows.
    const none = pulpitView({ screen: "show" });
    assert.equal(none.title, "Nada no ar");
    assert.equal(none.arrows, false);
    // Locked, stale, an unknown answer: the line on top.
    assert.match(pulpitView({ locked: true, content }).banner.text, /travadas/);
    assert.match(pulpitView({ content }, { stale: true }).banner.text, /Sem sinal/);
    assert.equal(pulpitView({ content }, { unknown: true }).banner.tone, "amber");
    // No answer: Atualizar beside it, as on the Controle; Travadas has none (mark 34 = A).
    assert.deepEqual([{ stale: true }, { unknown: true }].map((o) => pulpitView({ content }, o).banner.refresh), [true, true]);
    assert.ok(!pulpitView({ locked: true, content }).banner.refresh);
});

// DEZ-219: index.html is the phone's document too (WCAG 1.4.4).
test("a phone or a tablet may enlarge the page with two fingers", () => {
    const view = readFileSync(new URL("../../../index.html", import.meta.url), "utf8").match(/<meta name="viewport" content="([^"]*)"/)[1];
    assert.doesNotMatch(view, /user-scalable\s*=\s*(no|0)/);
    const max = view.match(/maximum-scale\s*=\s*([\d.]+)/);
    assert.ok(!max || Number(max[1]) >= 2, view);
    assert.match(view, /width=device-width/);
    assert.match(view, /viewport-fit=cover/, "the phone's bars follow the safe areas");
});
