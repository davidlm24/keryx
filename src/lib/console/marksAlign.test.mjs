import test from "node:test";
import assert from "node:assert/strict";
import { hearable, fileName, refRows, refRowOf, firstRef, firstOwner, usedOwner, marksBefore, marksOwner, swapMarks, swapEntry, sameRun, changedMarks, touchAligned, shiftAligned, alignedFrom, nextToCheck, saveWhy, alignBand, alignLine, offerWords, runWords, otherWhy } from "./marksAlign.js";
import { spliceMarks } from "./lyricSync.js";

const media = [
    { id: "a", type: "video", title: "Graça que alcança · ao vivo", file_url: "http://127.0.0.1:7700/media/ao-vivo.mp4", duration: 252, category: "Louvor" },
    { id: "b", type: "audio", title: "Graça que alcança · playback", file_url: "http://127.0.0.1:7700/media/playback.mp3", duration: 238 },
    { id: "c", type: "video", title: "Graça (clipe)", file_url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ" },
    { id: "d", type: "audio", title: "Ensaio", file_url: "http://127.0.0.1:7700/media/ensaio.mp3", missing: true },
    { id: "e", type: "image", title: "Foto", file_url: "http://127.0.0.1:7700/media/f.jpg" },
];

test("hearable: a file of the computer, never a YouTube link nor nothing", () => {
    assert.equal(hearable(media[0].file_url), true);
    assert.equal(hearable(media[2].file_url), false);
    assert.equal(hearable(""), false);
});

test("fileName: the Mídia's title, else the file's name", () => {
    assert.equal(fileName(media[1].file_url, media), "Graça que alcança · playback");
    assert.equal(fileName("http://127.0.0.1:7700/media/ao%20vivo.mp4", []), "ao vivo.mp4");
});

test("refRows: videos and audios, the song's own file, YouTube and a missing file off, the usable first", () => {
    const rows = refRows(media, { current: media[1].file_url });
    assert.deepEqual(rows.map((r) => r.id), ["a", "b", "c", "d"]);
    assert.deepEqual(rows.map((r) => r.off), ["", "é o arquivo desta música", "link do YouTube · baixe para a Mídia", "o arquivo não está neste computador"]);
    assert.equal(rows[0].sub, "4:12 · Louvor");
    assert.deepEqual(refRows(media, { tab: "audio" }).map((r) => r.id), ["b", "d"]);
    assert.deepEqual(refRows(media, { query: "graca" }).map((r) => r.id), ["a", "b", "c"]);
    // Named like the song: first among the ones that can be chosen.
    const more = [{ id: "z", type: "audio", title: "Outra música", file_url: "http://127.0.0.1:7700/media/z.mp3" }, ...media];
    assert.equal(refRows(more, { current: media[1].file_url, prefer: "Graça que alcança" })[0].id, "a");
});

test("a recording of an hour is never heard whole: off in the list, no offer, its reason (DEZ-129)", () => {
    const service = { id: "s", type: "video", title: "Culto de domingo", file_url: "http://127.0.0.1:7700/media/culto.mp4", duration: 3600 };
    const rows = refRows([service, ...media]);
    assert.equal(rows.find((r) => r.id === "s").off, "longo demais para comparar");
    assert.equal(rows.find((r) => r.id === "a").off, "");
    assert.equal(hearable(service.file_url, [service]), false);
    assert.equal(hearable(media[0].file_url, media), true);
    assert.equal(hearable("http://127.0.0.1:7700/media/novo.mp4", media), true, "a file with no row, or no length yet");
    assert.equal(hearable("http://127.0.0.1:7700/media/tom-a.mp4", [{ ...service, takes: [{ file_url: "http://127.0.0.1:7700/media/tom-a.mp4", duration: 3500 }] }]), false, "a take of the row");
    assert.equal(hearable(media[0].file_url, [{ ...service, takes: [null, { key: "A" }] }, ...media]), true, "a broken entry of a package is no take");
    assert.equal(otherWhy({ media: service.file_url, slides: 4, rows: [service] }), "Este arquivo é longo demais para comparar");
    assert.equal(otherWhy({ media: media[1].file_url, slides: 4, rows: media }), "");
    // Nor chosen in the dialog, nor offered by a swap, on either side of it.
    assert.equal(refRowOf([service, ...media], "s"), null);
    const swap = { owner: { url: service.file_url, kept: [] }, starts: [10, 30], from: service.file_url, to: media[0].file_url };
    assert.equal(swapMarks({ ...swap, rows: [service, ...media] }).offer, "");
    assert.equal(swapMarks({ ...swap, rows: media }).offer, service.file_url, "no row says its length: readSound measures it");
    assert.equal(swapMarks({ ...swap, owner: { url: media[0].file_url, kept: [] }, from: media[0].file_url, to: service.file_url, rows: [service, ...media] }).offer, "");
});

test("refRowOf: the recording chosen is found past the 60 the list shows (DEZ-120)", () => {
    const many = Array.from({ length: 90 }, (_, i) => ({ id: `n${i}`, type: "audio", title: `Áudio ${i}`, file_url: `http://127.0.0.1:7700/media/n${i}.mp3` }));
    const library = [...many, { id: "old", type: "video", title: "Hino de exemplo ao vivo", file_url: "http://127.0.0.1:7700/media/hino.mp4", duration: 60 }, media[2], media[3]];
    // The list shows it (named like the song, or searched); the click must take it.
    assert.equal(refRows(library, { prefer: "Hino de exemplo" })[0].id, "old");
    assert.equal(refRowOf(library, "old")?.title, "Hino de exemplo ao vivo");
    assert.equal(refRowOf(library, "n84")?.row.file_url, many[84].file_url);
    // The same reasons keep one out: the song's own file, YouTube, a file not here.
    for (const id of ["c", "d"]) assert.equal(refRowOf(library, id), null);
    assert.equal(refRowOf(library, "old", { current: "http://127.0.0.1:7700/media/hino.mp4" }), null);
    assert.equal(refRowOf(library, null), null);
    // At first: the file the marks were made against, wherever it is in the
    // library, and it heads the list; else the first that can be used.
    const was = many[84].file_url;
    assert.equal(firstRef(library, { was, prefer: "Hino de exemplo" })?.id, "n84");
    assert.equal(refRows(library, { was, prefer: "Hino de exemplo" })[0].id, "n84");
    assert.equal(firstRef(library, { was, current: was, prefer: "Hino de exemplo" })?.id, "old");
    assert.equal(firstRef([media[2]], {}), null);
});

const [A, B, C] = ["cantada", "errado", "certo"].map((f) => `http://127.0.0.1:7700/media/${f}.mp3`);
const pageA = { owner: { url: A, kept: [] }, starts: [10, 30, 50], aligned: null };

test("swapMarks: the marks are offered from the file they were made on, not the one just left (DEZ-121)", () => {
    // A to B, the offer not taken, to C: they are still A's.
    const b = swapMarks({ ...pageA, from: A, to: B });
    assert.equal(b.offer, A);
    const c = swapMarks({ ...b, from: B, to: C });
    assert.equal(c.offer, A);
    // One mark moved by hand on B does not make the others B's.
    assert.equal(swapMarks({ ...b, starts: [12, 30, 50], from: B, to: C }).offer, A);
    // Back to A: they are right there, nothing to adjust.
    const back = swapMarks({ ...b, from: B, to: A });
    assert.equal(back.offer, "");
    assert.equal(back.owner.url, A);
    // Taking the media off and choosing another later: still A's.
    const off = swapMarks({ ...pageA, from: A, to: "" });
    assert.equal(off.offer, "");
    assert.equal(swapMarks({ ...off, from: "", to: B }).offer, A);
    // A YouTube link cannot be heard, no marks have no owner to name.
    assert.equal(swapMarks({ ...pageA, from: A, to: media[2].file_url }).offer, "");
    assert.equal(swapMarks({ ...pageA, starts: [null, null], from: A, to: B }).offer, "");
});

test("swapMarks: a result still waiting goes with the file it was made for (DEZ-121)", () => {
    const b = swapMarks({ ...pageA, from: A, to: B });
    const aligned = alignedFrom({ starts: [15, 40, 60], low: [true, true, true], match: false }, { from: "cantada", door: "swap", before: b.starts });
    const c = swapMarks({ owner: b.owner, starts: [15, 40, 60], aligned, from: B, to: C });
    assert.deepEqual(c.starts, [10, 30, 50], "the marks before the result, never the dashed ones as ordinary");
    assert.equal(c.offer, A);
});

test("swapEntry: Ctrl+Z past a swap still knows whose marks they are (DEZ-121)", () => {
    // A mark moved on A (its undo entry says "A's, none left from before"),
    // then B comes in and that move is undone: the marks are A's, not B's.
    const entry = { starts: [10, 28, 50], aligned: null, owner: pageA.owner, end: 9 };
    const onB = swapEntry(entry, { from: A, to: B });
    assert.equal(marksOwner(onB.owner, { media: B, starts: onB.starts }), A);
    assert.equal(swapMarks({ ...onB, from: B, to: C }).offer, A);
    assert.equal(onB.end, 9);
    // An entry with a result waiting goes back to the marks before it.
    const aligned = alignedFrom({ starts: [15, 40, 60], low: [], match: true }, { from: "cantada", door: "swap", before: [10, 30, 50] });
    const waiting = swapEntry({ ...entry, starts: [15, 40, 60], aligned }, { from: A, to: B });
    assert.deepEqual([waiting.starts, waiting.aligned], [[10, 30, 50], null]);
    // The Início and the Fim are the new file's: the old one's are not put on it.
    const cut = { start: 2, end: 180, endFade: 3 };
    assert.deepEqual((({ start, end, endFade }) => ({ start, end, endFade }))(swapEntry(entry, { from: A, to: B, cut })), cut);
    // LRCLIB marks still to be placed are of no file, in an entry too.
    assert.equal(swapEntry({ ...entry, sug: { from: "x", missing: [] } }, { from: A, to: B }).owner.url, B);
});

test("usedOwner: \"Usar mesmo assim\" on marks left unmoved keeps them of the file they came from (DEZ-121)", () => {
    // A to B, the wrong playback: held, in A's times. Used as they are, then
    // the right one, C: still offered from A, never from B.
    const b = swapMarks({ ...pageA, from: A, to: B });
    const res = (more) => alignedFrom({ starts: b.starts, low: [true, true, true], match: false, ...more }, { from: "cantada", url: A, door: "swap", before: b.starts });
    const owner = usedOwner(res({ held: true }), { owner: b.owner, media: B, starts: b.starts });
    assert.equal(swapMarks({ owner, starts: b.starts, from: B, to: C }).offer, A);
    // The page's own marks tried against a recording they were not made on
    // ("De outra gravação…"): not moved, so not that one's either.
    const other = alignedFrom({ starts: [10, 30, 50], low: [], match: false, held: true }, { from: "errado", url: C, door: "other", before: [10, 30, 50] });
    assert.deepEqual(usedOwner(other, { owner: pageA.owner, media: A, starts: [10, 30, 50] }), pageA.owner);
    // LRCLIB's, brought in and not moved, are that recording's; one set by
    // hand on B is not, and with only that one left they are B's.
    const brought = touchAligned(alignedFrom({ starts: [9, 29, 49], low: [], match: false, held: true }, { from: "certo", url: C, door: "other", before: [10, 30, 50] }), [1]);
    const mixed = usedOwner(brought, { owner: b.owner, media: B, starts: [9, 33, 49] });
    assert.equal(marksOwner(mixed, { media: B, starts: [9, 33, 49] }), C);
    assert.equal(marksOwner(mixed, { media: B, starts: [12, 33, 52] }), B);
    // Moved to B, matching or not, or made from B's cuts: B's.
    for (const aligned of [res({ held: false }), res({ match: true }), { door: "cuts", dashed: [0, 1, 2], low: [], match: true, before: [] }]) {
        assert.deepEqual(usedOwner(aligned, { owner: b.owner, media: B, starts: b.starts }), { url: B, kept: [] });
    }
});

test("firstOwner: a song linked to this file brings the marks of the one it had (DEZ-121)", () => {
    const owner = firstOwner({ media: B, was: A, starts: [10, 30, 50] });
    assert.equal(marksOwner(owner, { media: B, starts: [10, 30, 50] }), A);
    assert.equal(swapMarks({ owner, starts: [10, 30, 50], from: B, to: A }).offer, "", "they are right there");
    assert.equal(marksOwner(owner, { media: B, starts: [11, 31, 51] }), B, "all made here");
    for (const was of ["", undefined, B]) assert.deepEqual(firstOwner({ media: B, was, starts: [10] }), { url: B, kept: [] });
});

test("marksBefore: Desfazer never goes back to the dashed marks of another result", () => {
    // Held against one recording, tried against a second one without using it.
    const first = alignedFrom({ starts: [15, 40, 60], low: [], match: false, held: false }, { from: "errado", url: C, door: "other", before: [10, 30, 50] });
    assert.deepEqual(marksBefore([15, 40, 60], first), [10, 30, 50]);
    assert.deepEqual(marksBefore([10, 30, 50], null), [10, 30, 50]);
});

test("marksOwner: marks all made anew on a file are that file's (DEZ-121)", () => {
    const { owner } = swapMarks({ ...pageA, from: A, to: B });
    assert.equal(marksOwner(owner, { media: B, starts: [10, 30, 50] }), A);
    assert.equal(marksOwner(owner, { media: B, starts: [11, 31, 50] }), A);
    // Recorded again whole, or all moved together: B's.
    assert.equal(marksOwner(owner, { media: B, starts: [11, 31, null] }), B);
    assert.equal(marksOwner(owner, { media: B, starts: [null, 15, 35, 55] }), B);
    // None: nobody's yet, so what they were.
    assert.equal(marksOwner(owner, { media: B, starts: [null, null, null] }), A);
    // Used as they are on B ("Usar as marcas"): B's from then on.
    assert.equal(marksOwner({ url: B, kept: [] }, { media: B, starts: [10, 30, 50] }), B);
    // The LRCLIB's marks still to be placed are of no file of the Mídia.
    const lrc = swapMarks({ ...pageA, from: A, to: B, placing: true });
    assert.equal(lrc.offer, "");
    assert.equal(lrc.owner.url, B);
});

test("sameRun: a result made for other lines, marks or file is not put on the page (DEZ-122)", () => {
    const lineRows = [{ text: "a" }, { text: "b" }, { text: "c" }];
    const run = { starts: [10, 30, 50], lineRows, media: B };
    assert.equal(sameRun(run, { ...run, starts: [10, 30, 50] }), true, "the Fim undone, a render: the same marks");
    // A part with no lyrics inserted meanwhile: the result is one line short,
    // so every slide after it took the time of the next one.
    const longer = [lineRows[0], { text: "", part: true }, lineRows[1], lineRows[2]];
    assert.equal(sameRun(run, { ...run, starts: spliceMarks(run.starts, 1, 0, 1), lineRows: longer }), false);
    // At the very end the marks read the same: the lines tell.
    assert.equal(sameRun(run, { ...run, starts: spliceMarks(run.starts, 3, 0, 1), lineRows: [...lineRows, longer[1]] }), false);
    assert.equal(sameRun(run, { ...run, starts: [10, 28, 50] }), false, "a mark undone");
    assert.equal(sameRun(run, { ...run, media: C }), false);
});

test("changedMarks: the indexes that moved, appeared or went", () => {
    assert.deepEqual(changedMarks([1, null, 3, 4], [1, 2, 3.5, 4]), [1, 2]);
    assert.deepEqual(changedMarks([1, 2], [1, 2]), []);
});

const res = { starts: [10, null, 20, 30], low: [false, false, true, false], match: true };

test("alignedFrom: the marks dashed, the orange ones; every one orange when they do not match", () => {
    const a = alignedFrom(res, { from: "ao vivo", door: "swap", before: [1, null, 2, 3] });
    assert.deepEqual(a.dashed, [0, 2, 3]);
    assert.deepEqual(a.low, [2]);
    assert.deepEqual(alignedFrom({ ...res, match: false }, { from: "x", door: "other" }).low, [0, 2, 3]);
});

test("touchAligned: a mark touched is ordinary; none dashed = done", () => {
    const a = alignedFrom(res, { from: "ao vivo", door: "swap", before: [] });
    const b = touchAligned(a, [2]);
    assert.deepEqual(b.dashed, [0, 3]);
    assert.deepEqual(b.low, []);
    assert.equal(touchAligned(b, [0, 3]), null);
    assert.equal(touchAligned(null, [1]), null);
});

test("shiftAligned: a part inserted moves the lines after it", () => {
    const a = alignedFrom(res, { from: "x", door: "swap", before: [1, null, 2, 3] });
    const b = shiftAligned(a, 2);
    assert.deepEqual(b.dashed, [0, 3, 4]);
    assert.deepEqual(b.low, [3]);
    assert.deepEqual(b.before, [1, null, null, 2, 3]);
});

test("nextToCheck: 3 s before the next orange one, from the first again", () => {
    const a = { dashed: [0, 2, 3], low: [0, 3], match: true };
    const starts = [10, null, 20, 30];
    assert.deepEqual(nextToCheck(starts, a, 0), { i: 0, at: 7 });
    assert.deepEqual(nextToCheck(starts, a, 8), { i: 3, at: 27 });
    assert.deepEqual(nextToCheck(starts, a, 40), { i: 0, at: 7 });
    assert.equal(nextToCheck(starts, { dashed: [0], low: [], match: true }, 0), null);
});

test("alignBand: the band's words", () => {
    const a = alignedFrom(res, { from: "ao vivo.mp4", door: "swap", before: [] });
    assert.equal(alignBand(a).title, "3 marcas ajustadas · 1 para conferir");
    assert.equal(alignBand({ ...a, door: "other" }).title, "3 marcas trazidas de “ao vivo.mp4” · 1 para conferir");
    assert.equal(alignBand({ ...a, low: [] }).text, "Tracejadas até você usar. Toque e confira.");
    const cuts = alignBand({ ...a, door: "cuts", from: "os cortes do vídeo" });
    assert.equal(cuts.title, "3 marcas dos cortes do vídeo · 1 para conferir", "Usar os cortes (quadro D) waits the same way");
    assert.match(cuts.text, /trocas duvidosas ou estimadas/);
    assert.equal(alignBand({ ...a, door: "cuts", dashed: [4], low: [] }).title, "1 marca dos cortes do vídeo");
    const bad = alignBand({ ...a, match: false }, { play: "playback.mp3" });
    assert.equal(bad.tone, "warn");
    assert.equal(bad.title, "As duas gravações não batem");
    assert.match(bad.text, /entre “ao vivo.mp4” e “playback.mp3”/);
    assert.equal(alignBand(null), null);
});

test("alignLine: files that do not match say whether the marks moved (DEZ-123)", () => {
    const bad = { ...res, match: false };
    const held = alignLine(alignedFrom({ ...bad, held: true }, { from: "x", door: "swap", before: bad.starts }));
    const moved = alignLine(alignedFrom({ ...bad, held: false }, { from: "x", door: "swap", before: [] }));
    assert.equal(held, "Laranja: as duas gravações não batem, as marcas ficaram onde estavam. Confira cada uma.");
    assert.doesNotMatch(moved, /ficaram onde estavam/);
    assert.match(moved, /foram levadas ao trecho que mais se parece.*Desfazer volta às de antes/);
    // LRCLIB's, held: they took the place of the page's, in the other times.
    const brought = alignLine(alignedFrom({ ...bad, held: true }, { from: "x", door: "other", before: [1, 2, 3, 4] }));
    assert.doesNotMatch(brought, /ficaram onde estavam/);
    assert.match(brought, /nos tempos da outra gravação.*Desfazer volta às de antes/);
    // A second result over one still waiting: `before` is older than what the page had.
    assert.equal(alignLine(alignedFrom({ ...bad, held: true }, { from: "x", door: "other", before: [1, 2, 3, 4], now: bad.starts })), held);
    const good = alignedFrom(res, { from: "ao vivo", door: "swap", before: [] });
    assert.equal(alignLine(good), "Tracejadas: as marcas de “ao vivo” já levadas a este arquivo. Laranja: confira.");
    assert.equal(alignLine({ ...good, door: "cuts", low: [] }), "Tracejadas: as marcas dos cortes do vídeo.");
    assert.equal(alignLine(null), "");
});

test("the offer and the run", () => {
    assert.equal(offerWords(18, "ao vivo.mp4").title, "As 18 marcas são de “ao vivo.mp4”");
    const run = runWords(0.62, "ao vivo.mp4", "playback.mp3");
    assert.equal(run.title, "Ajustando as marcas ao novo arquivo…");
    assert.equal(run.pct, 62);
    assert.equal(runWords(0.3, "ao vivo.mp4", "playback.mp3", "other").title, "Ajustando as marcas a este arquivo…");
});

test("otherWhy: what the door needs", () => {
    assert.equal(otherWhy({ media: "", slides: 3 }), "Escolha o vídeo ou playback primeiro");
    assert.match(otherWhy({ media: media[2].file_url, slides: 3 }), /YouTube/);
    assert.equal(otherWhy({ media: media[0].file_url, slides: 3 }), "");
});

test("saveWhy: every Salvar of the page waits for the dashed marks (DEZ-126)", () => {
    // Marks of another recording waiting, one of them set by hand (Gravar at
    // the last slide says "Todos os slides marcados"): the others still wait.
    const waiting = touchAligned(alignedFrom({ starts: [15, 40, 60], low: [false, true, false], match: true }, { from: "cantada", door: "swap", before: [10, 30, 50] }), [2]);
    assert.deepEqual(waiting.low, [1]);
    assert.equal(saveWhy({ aligned: waiting }), "Use ou desfaça as marcas tracejadas");
    assert.equal(saveWhy({ sug: { from: "x" } }), "Marque o 1º slide com Espaço, ou Pular");
    assert.equal(saveWhy({ align: { phase: "run" } }), "Espere o ajuste das marcas terminar");
    assert.equal(saveWhy({ align: { phase: "offer" } }), "");
    assert.equal(saveWhy({ blocked: "O nome está vazio" }), "O nome está vazio");
    assert.equal(saveWhy({}), "");
});
