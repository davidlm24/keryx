import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { rankRecordings, autoPick, firstPick, lengthChip, linesChip, missingChip, sungWord, marksLeave, marksGive, fmtLength, anchorIndex, shiftMarks, anchorMarks, fmtDelta } from "./lrcPick.js";

// Bondade de Deus (Pedras Vivas), cut in two-line slides, and its LRC as
// LRCLIB has it (the times measured against the lyric video of the church's
// playback: 22/10, the medians under a second).
const slides = [
    { text: "Te amo, Deus, tua graça nunca falha\nTodos os dias eu estou em tuas mãos" },
    { text: "Desde quando me levanto até o meu deitar\nEu cantarei da bondade de Deus" },
    { text: "És fiel em todo tempo\nEm todo tempo tu és tão, tão bom" },
    { text: "Aleluia, aleluia" },
];
const lrc = "[00:13.35] Te amo, Deus, tua graça nunca falha\n[00:23.06] Todos os dias eu estou em tuas mãos\n[00:30.66] Desde quando me levanto até o meu deitar\n[00:38.26] Eu cantarei da bondade de Deus\n[00:48.26] És fiel em todo tempo\n[00:55.52] Em todo tempo tu és tão, tão bom";
const other = "[00:18.05] Oh, Deus provedor!\n[00:25.06] Jeová Jireh\n[00:30.62] O fogo não me queima";

test("rank: the playback's length and the lyrics that match come first", () => {
    const ranked = rankRecordings([
        { id: "live", title: "Bondade de Deus (Ao Vivo)", duration: 321, synced: lrc },
        { id: "plain", title: "Bondade de Deus", duration: 296, synced: "" },
        { id: "wrong", title: "Bondade de Deus", duration: 296, synced: other },
        { id: "studio", title: "Bondade De Deus", duration: 296, synced: lrc },
    ], { slides, duration: 295.9 });
    assert.deepEqual(ranked.map((r) => r.id), ["studio", "live", "wrong", "plain"]);
    const [studio, live, wrong, plain] = ranked;
    assert.deepEqual(studio.marks, [13.35, 30.66, 48.26, null]);
    assert.equal(studio.matched, 3);
    assert.equal(studio.length, "same");
    assert.equal(live.diff, 25);
    assert.equal(live.length, "other");
    assert.equal(wrong.few, true);
    assert.equal(plain.usable, false);
});

test("rank: no playback length, the lyrics decide", () => {
    const ranked = rankRecordings([{ id: "a", duration: 200, synced: other }, { id: "b", duration: 300, synced: lrc }], { slides });
    assert.equal(ranked[0].id, "b");
    assert.equal(ranked[0].length, "unknown");
    assert.equal(lengthChip(ranked[0]), null);
});

test("autoPick: only the same length with most slides found", () => {
    const four = [...slides.slice(0, 3), { text: "Com todo fôlego que tenho" }];
    const lrc4 = `${lrc}\n[01:03.29] Com todo fôlego que tenho`;
    assert.equal(autoPick(rankRecordings([{ id: "s", duration: 296, synced: lrc4 }], { slides: four, duration: 296 }))?.id, "s");
    // 3 of 4 found: under 80 %.
    assert.equal(autoPick(rankRecordings([{ id: "s", duration: 296, synced: lrc }], { slides, duration: 296 })), null);
    // Another length.
    assert.equal(autoPick(rankRecordings([{ id: "s", duration: 310, synced: lrc4 }], { slides: four, duration: 296 })), null);
    assert.equal(autoPick([]), null);
});

test("asked by line, the counts are of slides (DEZ-308)", () => {
    const lines = slides.flatMap((s) => s.text.split("\n").map((text) => ({ text })));
    const [r] = rankRecordings([{ id: "s", duration: 296, synced: lrc }], { slides: lines, firsts: [0, 2, 4, 6], duration: 296 });
    assert.deepEqual([r.matched, r.total, r.marks.length], [3, 4, 7]);
    assert.deepEqual(linesChip(r), ["3 de 4 slides batem", "ok"]);
});

test("autoPick: a slide the recording sings elsewhere, with others after it, is not the one to recommend (DEZ-308)", () => {
    const timed = (order) => order.map((k, i) => slides[k].text.split("\n").map((t, j) => `[00:${String(i * 6 + j * 3 + 1).padStart(2, "0")}.00]${t}`).join("\n")).join("\n");
    const pick = (song, rec, by = null) => {
        const own = by ? song.flatMap((k) => slides[k].text.split("\n").map((text) => ({ text }))) : song.map((k) => slides[k]);
        const firsts = by ? song.map((_, i) => song.slice(0, i).reduce((n, k) => n + slides[k].text.split("\n").length, 0)) : null;
        return autoPick(rankRecordings([{ id: "s", duration: 100, synced: timed(rec) }], { slides: own, firsts, duration: 100 }))?.id || null;
    };
    for (const by of [false, true]) {
        assert.equal(pick([0, 1, 2, 3, 0, 2], [0, 1, 2, 3, 0, 2], by), "s");
        // The second slide 2 is one more than the recording has.
        assert.equal(pick([0, 1, 2, 2, 3, 0], [0, 1, 2, 3, 0], by), null);
        // The one more is the last thing sung: nothing after it can be moved by it.
        assert.equal(pick([0, 1, 2, 3, 0, 0], [0, 1, 2, 3, 0], by), "s");
    }
});

test("chips and lengths say it in pt-BR", () => {
    assert.deepEqual(lengthChip({ length: "same" }), ["Mesma duração do playback", "ok"]);
    assert.deepEqual(lengthChip({ length: "other", diff: 25 }), ["25 s mais longa", "warn"]);
    assert.deepEqual(lengthChip({ length: "other", diff: -9 }), ["9 s mais curta", "warn"]);
    assert.deepEqual(linesChip({ matched: 16, total: 17, few: false }), ["16 de 17 slides batem", "ok"]);
    assert.deepEqual(linesChip({ matched: 3, total: 14, few: true }), ["Só 3 de 14 slides batem", "warn"]);
    assert.equal(fmtLength(296), "4:56");
    assert.equal(fmtLength(null), "");
});

test("the tap on the first slide moves every mark (S3)", () => {
    const starts = [null, 13.35, 30.66, null, 48.26];
    assert.equal(anchorIndex(starts), 1);
    assert.equal(anchorIndex([null, null]), -1);
    const { starts: moved, delta } = anchorMarks(starts, 1, 18.47);
    assert.equal(delta, 5.1);
    assert.deepEqual(moved, [null, 18.5, 35.8, null, 53.4]);
    // Earlier: never under 0.
    const back = anchorMarks([2, 10], 0, 0.5);
    assert.equal(back.delta, -1.5);
    assert.deepEqual(back.starts, [0.5, 8.5]);
    assert.deepEqual(shiftMarks([1, null], -5), [0, null]);
    // No mark there: nothing moves.
    assert.deepEqual(anchorMarks([null, 4], 0, 9), { starts: [null, 4], delta: 0 });
    assert.equal(fmtDelta(5.1), "+5,1 s");
    assert.equal(fmtDelta(-0.8), "−0,8 s");
    assert.equal(fmtDelta(0), "0 s");
});

// Owner 2026-12-25, "Sempre a lista": it only chooses the row that starts chosen.
test("firstPick: the row that starts chosen is the best one the list has", () => {
    const rank = (recs, own = slides) => rankRecordings(recs, { slides: own, duration: 296 });
    assert.equal(firstPick(rank([{ id: "s", duration: 296, synced: lrc }]))?.id, "s", "3 of 4 found: still the best");
    assert.equal(firstPick(rank([{ id: "live", duration: 321, synced: lrc }, { id: "w", duration: 296, synced: other }]))?.id, "live");
    assert.equal(firstPick(rank([{ id: "plain", duration: 296, synced: "" }])), null);
    assert.equal(firstPick([]), null);
    // Both of the playback's length: a second nearer does not beat a slide more.
    const short = lrc.split("\n").slice(0, 4).join("\n");
    assert.deepEqual(rank([{ id: "short", duration: 296, synced: short }, { id: "whole", duration: 298, synced: lrc }]).map((r) => r.id), ["whole", "short"]);
    // The first of the list sings a slide out of its place, the next does not.
    const sure = { usable: true, few: false, moved: false, length: "same", share: 0.9, id: "sure" };
    assert.equal(firstPick([{ ...sure, moved: true, id: "moved" }, sure]).id, "sure");
});

test("a slide with no words leaves the count: it can never match (owner 2026-12-25)", () => {
    const sung = slides.slice(0, 3);
    const own = [{ text: "", label: "Introdução" }, sung[0], { text: "", label: "Instrumental" }, sung[1], sung[2], { text: "", label: "Ministração" }];
    const rec = { id: "s", duration: 296, synced: lrc };
    const [r] = rankRecordings([rec], { slides: own, duration: 296 });
    assert.deepEqual([r.matched, r.total, r.share, r.missing], [3, 3, 1, []]);
    assert.equal(autoPick([r])?.id, "s", "3 of 6 slides was another song");
    // By line, the number is the slide's own in the list, blank ones counted.
    const lines = [...own, slides[3]].flatMap((s) => s.text.split("\n").map((text) => ({ text })));
    const [b] = rankRecordings([rec], { slides: lines, firsts: [0, 1, 3, 4, 6, 8, 9], duration: 296 });
    assert.deepEqual([b.matched, b.total, b.missing], [3, 4, [7]]);
    assert.equal(missingChip(b), "Não bate: slide 7");
});

test("the chosen row names the slides that do not match", () => {
    assert.equal(missingChip({ missing: [] }), null);
    assert.equal(missingChip({ missing: [9] }), "Não bate: slide 9");
    assert.equal(missingChip({ missing: [4, 9] }), "Não batem: slides 4 e 9");
    assert.equal(missingChip({ missing: [2, 4, 9] }), "Não batem: slides 2, 4 e 9");
    assert.equal(missingChip({ missing: [1, 2, 4, 5, 9] }), "Não batem: 5 slides");
});

test("the count says when slides with no words are out of it", () => {
    assert.equal(sungWord(11, 11), "11 slides");
    assert.equal(sungWord(10, 11), "10 slides com letra");
    assert.equal(sungWord(1, 1), "1 slide");
});

// The live clock's made-up length (180 s at least) is no playback's.
test("with no length known, the most slides found comes first and nothing is said of the length", () => {
    const short = lrc.split("\n").slice(0, 4).join("\n");
    const r = rankRecordings([{ id: "near", duration: 181, synced: short }, { id: "whole", duration: 290, synced: lrc }], { slides, duration: null });
    assert.deepEqual(r.map((x) => [x.id, lengthChip(x)]), [["whole", null], ["near", null]]);
    const page = fs.readFileSync(new URL("../../components/console/SyncView.jsx", import.meta.url), "utf8");
    assert.match(page, /<SyncMarks [^\n]*duration=\{mediaDur \|\| songDuration \|\| null\}/);
});

test("the foot says that the marks of now leave", () => {
    assert.equal(marksLeave(0), "");
    assert.equal(marksLeave(1), "A marca de agora sai · Desfazer traz de volta");
    assert.equal(marksLeave(15), "As 15 marcas de agora saem · Desfazer traz de volta");
    // In Karaokê, or with a slide that repeats, the times inside the slides leave too.
    assert.equal(marksLeave(3, "das linhas e das repetições"), "As 3 marcas de agora saem, com os tempos das linhas e das repetições · Desfazer traz de volta");
    assert.equal(marksLeave(1, "das linhas"), "A marca de agora sai, com os tempos das linhas · Desfazer traz de volta");
    assert.equal(marksLeave(0, "das linhas"), "");
    // Asked, for what takes their place.
    assert.equal(marksGive(3), "As 3 marcas de agora dão lugar");
    assert.equal(marksGive(1), "A marca de agora dá lugar");
    assert.equal(marksGive(3, "das repetições"), "As 3 marcas de agora, com os tempos das repetições, dão lugar");
});

test("Marcar os tempos: Buscar marcas is under the play controls, outside what folds or hides", () => {
    const read = (f) => fs.readFileSync(new URL(`../../components/console/${f}.jsx`, import.meta.url), "utf8");
    const page = read("SyncView");
    assert.equal(page.match(/Buscar marcas ▾<\/Btn>/g).length, 1, "one button, never a copy");
    const [ctl, strip, line, edit] = ['className="sync-ctl"', "{markStrip}", "<SyncTimeline ", "{showDetails && col.split}"].map((s) => page.indexOf(s));
    assert.ok(ctl > 0 && ctl < strip && strip < line && line < edit, "under the controls, over the timeline, not in the column Ocultar edição hides");
    assert.match(page, /kind=\{markedNow \|\| rec !== null \? "outline" : "brand"\} onClick=\{openFindMenu\}/);
    // Taking a recording asks nothing: the foot said it, and it is one undo step.
    const take = page.slice(page.indexOf("const takeRecording"), page.indexOf("const anchorAt"));
    assert.doesNotMatch(take, /ask\(/);
    assert.equal(take.match(/changeTo\(/g).length, 1);
    // Espaço never marks the Fim (owner 2026-12-26: it takes the lyrics off): a
    // recording taken after Gravar has its first Espaço for the 1º slide,
    // which is the page's even with the focus back on Buscar marcas.
    const espaco = page.slice(page.indexOf("const markNext"), page.indexOf("const markHere"));
    assert.match(espaco, /takeOff\(at\)/);
    assert.doesNotMatch(espaco, /setEnd\(|changeEnd\(|pause\(\)/);
    assert.match(page, /const changeTo = [^\n]*setFinished\(false\)/);
    assert.match(page, /marking: rec !== null \|\| Boolean\(sug\) \}/);
    // From the keyboard the focus goes to Tocar: Espaço pauses afterwards too.
    // (a recording that ends by itself does the same: four ways: slide, line, repetition and lyrics out).
    assert.match(page, /const focusPlay = [^\n]*lastInputWasKeyboard\(\)\) ctlRef\.current\?\.querySelector\("\.sync-play"\)/);
    assert.match(take, /focusPlay\(\)/);
    assert.equal(espaco.match(/focusPlay\(\)/g).length, 4);
    // Conferir a próxima reaches Depois da letra, the row that `rows` leaves out.
    assert.match(page.slice(page.indexOf("const checkNext")).slice(0, 400), /pointAt\(allRows\[k\]\.i\b/);
    // No recording goes in by itself.
    assert.doesNotMatch(read("SyncMarks"), /autoPick|allowAuto/);
});

// A part the lyrics say more or fewer times than the recording sings (whole
// review of 0.2.41): the repetition not sung took the lines of a slide after it,
// which came in late or lost its time, and 0.2.40 had every one right.
test("a recording that sings a part another number of times never moves a slide", () => {
    const part = (name, n) => Array.from({ length: n }, (_, i) => `${name} linha ${["um", "dois", "tres", "quatro"][i]} de ${name.toLowerCase()}`);
    const V = part("Verso", 4), R = part("Coro", 4), P = part("Ponte", 2), P4 = part("Ponte", 4);
    const lrcOf = (...parts) => parts.flatMap(([at, rows]) => rows.map((row, i) => `[${String(Math.floor((at + 4 * i) / 60)).padStart(2, "0")}:${String((at + 4 * i) % 60).padStart(2, "0")}.00] ${row}`)).join("\n");
    const rank = (stanzas, repeats, synced, byLine = true) => {
        const firsts = stanzas.map((_, i) => stanzas.slice(0, i).flat().length);
        const [r] = rankRecordings([{ id: "a", duration: 90, synced }], byLine
            ? { slides: stanzas.flat().map((text) => ({ text })), firsts, repeats, duration: 90 }
            : { slides: stanzas.map((rows) => ({ text: rows.join("\n") })), repeats, duration: 90 });
        return { starts: byLine ? firsts.map((i) => r.marks[i]) : r.marks, again: r.again, matched: r.matched, missing: r.missing, picked: autoPick([r]) === r };
    };
    for (const byLine of [true, false]) {
        // The chorus once and not twice, then twice at the end.
        assert.deepEqual(rank([V, R, P, R], [0, 1, 0, 0], lrcOf([10, V], [26, R], [42, P], [50, R], [66, R]), byLine),
            { starts: [10, 26, 42, 50], again: [[], [null], [], []], matched: 4, missing: [], picked: true });
        // The chorus once, and the bridge twice with no count written: it said nothing.
        assert.deepEqual(rank([V, R, P4], [0, 1, 0], lrcOf([10, V], [26, R], [42, P4], [58, P4]), byLine),
            { starts: [10, 26, 42], again: [[], [null], []], matched: 3, missing: [], picked: true });
        // As it is written, and once more than it is written: each time in its place.
        assert.deepEqual(rank([V, R, P], [0, 2, 0], lrcOf([10, V], [26, R], [42, R], [58, R], [74, P]), byLine).again, [[], [42, 58], []]);
        assert.deepEqual(rank([V, R, P], [0, 1, 0], lrcOf([10, V], [26, R], [42, R], [58, R], [74, P]), byLine),
            { starts: [10, 26, 74], again: [[], [42], []], matched: 3, missing: [], picked: true });
        // The last slide's go up to the end; a slide not found has none.
        assert.deepEqual(rank([V, R], [0, 1], lrcOf([10, V], [26, R], [42, R]), byLine).again, [[], [42]]);
        assert.deepEqual(rank([V, P, R], [0, 1, 0], lrcOf([10, V], [26, R]), byLine).again, [[], [null], []]);
    }
});
