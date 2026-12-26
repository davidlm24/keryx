// node --test src/lib/console/slideText.test.mjs   (npm test)
// Marcar os tempos › Editar, Dividir, Juntar, Novo slide, Duplicar, Excluir
// (owner 2026-12-26, request 1): the slides changed on the page, their times
// and the lyrics they are written back to.
import test from "node:test";
import assert from "node:assert/strict";
import { slidesFromLyrics, reflowLyrics, insertParts } from "../songImport.js";
import { startsFromLines } from "./lyricSync.js";
import { syncInputFor, marksPatch, marksOver } from "./songMarks.js";
import { draftOf, slideStarts, lineTimes, withStarts, takeLines, placeInner, spreadStarts, insertSlide, cutDraft, undoneDraft, draftSaved } from "./slideDraft.js";
import { countOf, countAsNote } from "./slideSource.js";
import { withText, hasText, lyricsOf, countSlides, editText, splitText, splitWhy, joinText, joinWhy, addText, copyText, dropText, dropWhy, guessedStarts, guessWords, editWhy, becomes, dropQuestion, turnedWords, overLyricsWords } from "./slideText.js";

const _ = null;
const LYRICS = "// começa suave\n[Estrofe 1]\n[G]a um\na [D]dois // 2x\n\n[Refrão]\nb um\nb dois\nb três\nb quatro\n//5x\n\nb final\n\n[Ministração]\n// só teclado\n\n[Estrofe 2]\n[G]  [D]\nc um\nc dois\nc três";
const TIMES = [10, 13, 20, 24, 28, _, 34, 40, 52, 55, _];
const timed = (slides, times) => { const at = startsFromLines(slides, times); return slides.map((s, i) => (at[i] === _ ? s : { ...s, start: at[i] })); };
const songOf = (more = {}) => ({ id: "s", title: "Hino", lyrics: LYRICS, slides: timed(slidesFromLyrics(LYRICS), TIMES), line_starts: TIMES, duration: 100, ...more });
// The page as it opens on a song (SyncView.jsx).
const open = (song) => { const p = syncInputFor(song); return withText(draftOf({ lines: p.lines, groups: p.groups, starts: p.starts, repeats: p.repeats }), p.lyrics); };
const said = (draft) => draft.map((s) => [s.text, s.label]);
const read = (lyrics, lines = 0) => slidesFromLyrics(lyrics, { lines }).map((s) => [s.text, s.label]);
// What Salvar writes for the page's draft.
const saved = (song, draft) => marksPatch(song, lineTimes(draft), { lyrics: lyricsOf(draft), durations: draft.map((s) => s.seconds) });
const at = (draft) => draft.map((s) => s.at);

const LETTERS = {
    "names, chords, notes and a part with no lyrics": LYRICS,
    "no names at all": "a\nb\nc\n\nd\ne",
    "names with no blank row, chords on the name, a name alone": "[Intro] G  D\n\n[Estrofe 1]\na\nb\n[Refrão] (2x)\nc\nd\n\n[Final]\n\ne",
    "notes between stanzas and at the end": "a\nb\n\n// sobe o tom\n\nc\nd\n// fim\n\n// agora só voz",
    "a part first, in the middle and last": "[Introdução]\n\n[Refrão]\na\nb\n\n[Instrumental]\n\nc\n\n[Solo]",
    "sung rows between //": "//Santo é o Senhor//\nb\n\n// Santo // 2x",
};

test("the page's slides written back are the same slides, with 1 to 5 linhas or none", () => {
    for (const [name, lyrics] of Object.entries(LETTERS)) {
        for (const lines of [0, 1, 2, 3, 4, 5]) {
            const song = { lyrics, lines_per_slide: lines, slides: slidesFromLyrics(lyrics, { lines }) };
            const draft = open(song);
            assert.ok(hasText(draft), `${name}, ${lines}`);
            const back = lyricsOf(draft);
            assert.deepEqual(read(back), read(lyrics, lines), `${name}, ${lines} linhas`);
            // The chords and the notes too, but for the count of a stanza cut.
            const twins = (l, n) => slidesFromLyrics(l, { lines: n, chorded: true }).map((s) => s.chorded);
            assert.deepEqual(twins(back, 0), twins(lyrics, lines).map((t) => (lines && lines < 4 ? t.replace(/^\/\/5x$/m, "// estrofe 5x") : t)), `${name}, ${lines} linhas`);
        }
    }
});

test("Editar: the slide's own time stays, each line keeps its own by its words, the others never move", () => {
    const draft = open(songOf());
    assert.equal(draft[0].body, "[G]a um\na [D]dois // 2x", "the field has the chords and the notes, never the name");
    assert.equal(draft[1].body, "b um\nb dois\nb três\nb quatro\n//5x");
    const { draft: d, at: k, was, now } = editText(draft, 0, "uma linha nova\n[G]a um\na [D]dois // 2x\n");
    assert.deepEqual([k, was, now], [0, 1, 1]);
    assert.deepEqual(lineTimes(d).slice(0, 3), [10, _, 13]);
    assert.deepEqual(lineTimes(d).slice(3), lineTimes(draft).slice(2));
    assert.deepEqual(editText(draft, 0, draft[0].body + "\n"), {}, "the same words: nothing to undo");
    assert.equal(editText(draft, 0, " \n\n").refused, "empty");
    // A chord alone is a change of the lyrics, not of the words.
    const chord = editText(draft, 0, "[A]a um\na [D]dois // 2x").draft;
    assert.deepEqual([said(chord), lineTimes(chord)], [said(draft), lineTimes(draft)]);
    assert.match(lyricsOf(chord), /\[A\]a um/);
});

test("Editar: an empty row makes two slides, a name typed names its own", () => {
    const draft = open(songOf());
    assert.equal(countSlides("b um\n\nb dois\n\n\nb três"), 3);
    const two = editText(draft, 1, "b um\nb dois\n\nb três\nb quatro").draft;
    assert.deepEqual(at(two), [10, 20, 28, 34, 40, 52], "the second half comes in at its own first line's time");
    assert.deepEqual(said(two)[2], ["b três\nb quatro", "Refrão"]);
    const named = editText(draft, 1, "b um\nb dois\n\n[Ponte]\nb três\nb quatro").draft;
    assert.deepEqual(said(named).slice(1, 4), [["b um\nb dois", "Refrão"], ["b três\nb quatro", "Ponte"], ["b final", "Refrão"]], "the stanza after keeps the name it had");
    assert.deepEqual(read(lyricsOf(named)), said(named));
    const first = editText(draft, 0, "[Abertura]\na um\na dois").draft;
    assert.equal(first[0].head, "// começa suave\n[Abertura]");
});

test("Editar: [Instrumental] typed inside a slide keeps every name after it", () => {
    const draft = open(songOf());
    const d = editText(draft, 1, "b um\nb dois\n\n[Instrumental]\n\nb três\nb quatro").draft;
    assert.deepEqual(said(d).slice(1, 5), [["b um\nb dois", "Refrão"], ["", "Instrumental"], ["b três\nb quatro", "Refrão"], ["b final", "Refrão"]]);
    assert.deepEqual(read(lyricsOf(d)), said(d));
    assert.deepEqual(at(d), [10, 20, _, 28, 34, 40, 52]);
});

test("Dividir: the first half keeps its time, the second its own first line's, else it waits for Aqui", () => {
    const draft = open(songOf());
    const res = splitText(draft, 1, 2);
    assert.deepEqual(at(res.draft), [10, 20, 28, 34, 40, 52]);
    assert.deepEqual(res.draft[2].lines, [0, _]);
    // "b quatro" has no time: it is not the time of a line inside, nor the one playing.
    assert.deepEqual(at(splitText(draft, 1, 3).draft), [10, 20, _, 34, 40, 52]);
    // Its chords row goes with the line it is over.
    const chords = splitText(draft, 4, 1).draft;
    assert.deepEqual(chords.slice(4).map((s) => s.body), ["[G]  [D]\nc um", "c dois\nc três"]);
    assert.deepEqual([splitText(draft, 2, 1), splitWhy(draft, 2), splitWhy(draft, 1)], [{}, "Este slide tem uma linha só", ""]);
});

test("Dividir then Juntar: the slides and every time as they were", () => {
    const draft = open(songOf());
    for (const row of [1, 2]) {
        const back = joinText(splitText(draft, 1, row).draft, 1).draft;
        assert.deepEqual([said(back), lineTimes(back)], [said(draft), lineTimes(draft)]);
    }
});

test("Juntar: the first one's name and time, the second's time on its line", () => {
    const draft = open(songOf({ repeat_starts: [{ of: 20, again: [31] }] }));
    const d = joinText(draft, 1).draft;
    assert.deepEqual(said(d)[1], ["b um\nb dois\nb três\nb quatro\nb final", "Refrão"]);
    assert.deepEqual(lineTimes(d), lineTimes(draft));
    assert.deepEqual(d[1].again, [], "it is not what was sung again");
    assert.deepEqual([joinWhy(draft, 1), joinWhy(draft, 2), joinWhy(draft, 3), joinWhy(draft, 4)], ["", "O próximo é um slide em branco", "Um slide em branco não se junta", "Não há slide depois deste"]);
    // With no time of its own it goes on with none: the second's is not where it starts.
    const none = joinText(withStarts(draft, slideStarts(draft).map((v) => (v === 20 ? _ : v))), 1).draft;
    assert.deepEqual(at(none), [10, _, 40, 52]);
    // Another part joined: its name goes, its notes stay.
    const parts = open({ lyrics: "[Estrofe 1]\na\n\n// sobe\n[Refrão]\nb\n\nc", slides: [] });
    const one = joinText(parts, 0).draft;
    assert.deepEqual([said(one), lyricsOf(one)], [[["a\nb", "Estrofe 1"], ["c", "Refrão"]], "[Estrofe 1]\na\n// sobe\nb\n\n[Refrão]\nc"]);
});

test("Juntar with a slide that waits: the second's time comes back when it is divided there", () => {
    const L = "a um\na dois\n\nb um\nb dois\n\nc um";
    const song = (times) => ({ lyrics: L, slides: timed(slidesFromLyrics(L), times), line_starts: times });
    // Divided at the wrong row first, it is still there.
    const marked = joinText(open(song([10, _, 20, 22, 40])), 0).draft;
    const wrong = splitText(marked, 0, 1).draft;
    assert.deepEqual(at(wrong), [10, _, 40]);
    const right = splitText(wrong, 1, 1).draft;
    assert.deepEqual([at(right), lineTimes(right)], [[10, _, 20, 40], [10, _, 20, 22, 40]]);
    // The first with no time: joined it waits, and nothing of it is saved.
    const waits = joinText(open(song([_, _, 20, 22, 40])), 0).draft;
    assert.deepEqual([at(waits), lineTimes(waits)], [[_, 40], [_, _, _, _, 40]]);
    assert.deepEqual(at(splitText(waits, 0, 2).draft), [_, 20, 40]);
    // Marked, its lines after the mark have theirs; the ones before have none.
    assert.deepEqual(lineTimes(withStarts(waits, [12, _, _, _, 40])), [12, _, 20, 22, 40]);
    assert.deepEqual(lineTimes(withStarts(waits, [21, _, _, _, 40])), [21, _, _, 22, 40]);
    // Kept while other slides move, never against them, and gone with the marks.
    assert.deepEqual(at(splitText(withStarts(waits, [_, _, _, _, 41]), 0, 2).draft), [_, 20, 41]);
    assert.deepEqual(at(splitText(withStarts(waits, [_, _, _, _, 15]), 0, 2).draft), [_, _, 15]);
    assert.deepEqual(at(splitText(withStarts(waits, [_, _, _, _, _]), 0, 2).draft), [_, _, _]);
    // Another recording, or the slides spread: they were of the marks before.
    assert.deepEqual(at(splitText(takeLines(waits, [_, _, _, _, 40]), 0, 2).draft), [_, _, 40]);
    assert.deepEqual(at(splitText(placeInner(waits, [_, _, _, _, 40]), 0, 2).draft), [_, _, 40]);
    assert.deepEqual(at(splitText(spreadStarts(waits, [_, _, _, _, 40]), 0, 2).draft), [_, _, 40]);
    // A copy has no times at all.
    assert.deepEqual(at(splitText(copyText(waits, 0).draft, 1, 2).draft), [_, _, _, 40]);
});

test("Juntar: a note or chords standing apart never cut the slide again, nor are lost", () => {
    const back = (d) => assert.deepEqual(read(lyricsOf(d)), said(d));
    // A note typed apart, under the slide.
    const noted = editText(open({ lyrics: "a\n\nb", slides: [] }), 0, "a\n\n// suave").draft;
    const one = joinText(noted, 0).draft;
    assert.deepEqual([said(one), lyricsOf(one)], [[["a\nb", ""]], "a\n// suave\nb"]);
    back(one);
    // What the lyrics end with, a slide added after it, and joined.
    for (const [tail, row] of [["// fim", "// fim"], ["[Final] G  D", "[G]  [D]"]]) {
        const more = addText(open({ lyrics: `[Refrão]\na\n\n${tail}`, slides: [] }), 0, "novo").draft;
        back(more);
        const d = joinText(more, 0).draft;
        assert.deepEqual([said(d), lyricsOf(d)], [[["a\nnovo", "Refrão"]], `[Refrão]\na\n${row}\nnovo`]);
        back(d);
        back(copyText(open({ lyrics: `a\n\n${tail}`, slides: [] }), 0).draft);
    }
    // The chords of a named row above the second slide, or beside its own name.
    const intro = joinText(open({ lyrics: "a\n\n[Final] | G | D/F# | 2x\n\n// sobe\n[Refrão] (2x)\nb", slides: [] }), 0).draft;
    assert.deepEqual([said(intro), lyricsOf(intro)], [[["a\nb", ""]], "a\n[G]  [D/F#] // 2x\n// sobe\n// estrofe 2x\nb"]);
    back(intro);
    assert.equal(countOf(intro[0].body), 0);
    // Another name typed: its chords stay beside it.
    const named = editText(open({ lyrics: "a\n\n[Final] G  D\nb", slides: [] }), 1, "[Ponte]\nb").draft;
    assert.equal(lyricsOf(named), "a\n\n[Ponte] G  D\nb");
});

test("Novo slide: after the slide, with no time and the name there; three stanzas make three", () => {
    const draft = open(songOf());
    const res = addText(draft, 1, "novo um\nnovo dois");
    assert.deepEqual([res.at, res.was, res.now], [2, 0, 1]);
    assert.deepEqual([said(res.draft)[2], at(res.draft)], [["novo um\nnovo dois", "Refrão"], [10, 20, _, 34, 40, 52]]);
    const three = addText(draft, 1, "x\n\n[Ponte]\ny\n\nz").draft;
    assert.deepEqual(said(three).slice(2, 6), [["x", "Refrão"], ["y", "Ponte"], ["z", "Ponte"], ["b final", "Refrão"]]);
    assert.deepEqual(read(lyricsOf(three)), said(three));
    assert.deepEqual(addText(draft, 3, "depois da ministração").draft[4].label, "", "after a part with no lyrics, no name");
    assert.deepEqual(addText(draft, 1, "  \n"), {}, "left empty, nothing is made");
});

test("Duplicar copies the words and the count, never the times", () => {
    const draft = open(songOf({ repeat_starts: [{ of: 20, again: [31] }] }));
    const d = copyText(draft, 1).draft;
    assert.deepEqual([d[2].text, d[2].label, d[2].at, d[2].lines, d[2].again.filter(Boolean), countOf(d[2].body)], [draft[1].text, "Refrão", _, [_, _, _, _], [], 5]);
    assert.deepEqual(d[1], draft[1]);
    assert.deepEqual(read(lyricsOf(d)), said(d));
});

test("Excluir: the slide after keeps the name it went on with, and every time stays", () => {
    const draft = open(songOf());
    const d = dropText(draft, 1).draft;
    assert.deepEqual(said(d), said(draft).toSpliced(1, 1));
    assert.deepEqual(at(d), [10, 34, 40, 52]);
    assert.match(lyricsOf(d), /\[Refrão\]\nb final/);
    assert.equal(dropWhy(draft, 1), "");
    assert.equal(dropWhy(open({ lyrics: "a\n\n[Solo]", slides: [] }), 0), "A letra precisa de um slide");
    // A slide in branco taken out: with no name after it there is none to give.
    const blank = open({ lyrics: "[Refrão]\na\n\n[Solo]\n\nb", slides: [] });
    assert.deepEqual(said(dropText(blank, 1).draft), [["a", "Refrão"], ["b", "Refrão"]], "as the lyrics will read");
});

test("//5x: divided it becomes a note, joined it stays only when both had it, duplicated it is copied", () => {
    assert.deepEqual(["a\n//5x", "a\n// 5x", "a\n//x5", "a\n//5 vezes", "a\n//bis", "a // 5x", "a\nb // 5x", "a\n(5x)", "a\n//5x mais forte", "a\n// estrofe 5x", "//Santo//"].map(countOf), [5, 5, 5, 5, 2, 5, 0, 0, 0, 0, 0]);
    assert.equal(countAsNote("a // 3x"), "a // estrofe 3x");
    const five = open({ lyrics: "a\nb\n//5x\n\nc\n// 5x\n\nd\n//2x", slides: [] });
    const cut = splitText(five, 0, 1);
    assert.deepEqual([cut.draft.slice(0, 2).map((s) => s.body), cut.turned], [["a", "b\n// estrofe 5x"], 5]);
    assert.equal(turnedWords(5), "“//5x” virou “// estrofe 5x”: valia para o slide inteiro.");
    const same = joinText(five, 0);
    assert.deepEqual([same.draft[0].body, same.turned], ["a\nb\nc\n// 5x", 0]);
    const other = joinText(five, 1);
    assert.deepEqual([other.draft[1].body, other.turned], ["c\n// estrofe 5x\nd\n// estrofe 2x", 5]);
    // Typed under a half while cutting: it is that half's.
    assert.deepEqual(editText(open({ lyrics: "a\nb", slides: [] }), 0, "a\n//3x\n\nb").draft.map((s) => countOf(s.body)), [3, 0]);
    // A stanza the song's 2 linhas cut never counted.
    assert.deepEqual(open({ lyrics: "a\nb\nc\n//5x", lines_per_slide: 2, slides: [] }).map((s) => s.body), ["a\nb", "c\n// estrofe 5x"]);
});

test("Salvar: the lyrics, a stanza a slide, and the marks on their lines", () => {
    const song = songOf();
    const patch = saved(song, joinText(splitText(open(song), 1, 2).draft, 2).draft);
    assert.deepEqual(patch.slides.map((s) => [s.text, s.start]), [["a um\na dois", 10], ["b um\nb dois", 20], ["b três\nb quatro\nb final", 28], ["", 40], ["c um\nc dois\nc três", 52]]);
    assert.deepEqual(patch.line_starts, [10, 13, 20, 24, 28, _, 34, 40, 52, 55, _]);
    assert.ok(!("lines_per_slide" in patch));
    assert.deepEqual(read(patch.lyrics), patch.slides.map((s) => [s.text, s.label || ""]));
    assert.equal(patch.slides[0].chorded, "// começa suave\n[G]a um\na [D]dois // 2x");
    // Read again it is the page as it was left.
    assert.deepEqual(lineTimes(open({ ...song, ...patch })), patch.line_starts);
});

test("a song in 2 linhas is rewritten with the same slides, a stanza each", () => {
    const lyrics = "[Refrão]\na\nb\nc\nd\n\n[Final]\ne\nf\ng";
    const song = { lyrics, lines_per_slide: 2, slides: timed(slidesFromLyrics(lyrics, { lines: 2 }), [1, _, 3, 4, 5, _, 7]), line_starts: [1, _, 3, 4, 5, _, 7] };
    const draft = open(song);
    const patch = saved(song, editText(draft, 1, "c\nd\nmais uma").draft);
    assert.deepEqual([patch.lines_per_slide, patch.slides.map((s) => s.text)], [0, ["a\nb", "c\nd\nmais uma", "e\nf", "g"]]);
    assert.deepEqual(patch.line_starts, [1, _, 3, 4, _, 5, _, 7]);
    assert.equal(patch.lyrics, reflowLyrics(lyrics, 2).replace("c\nd", "c\nd\nmais uma"));
    // Joined there: the count of lines would have cut them again.
    assert.deepEqual(saved(song, joinText(draft, 0).draft).slides.map((s) => s.text), ["a\nb\nc\nd", "e\nf", "g"]);
});

test("a slide put in on the page and lyrics split there, then changed: one lyric", () => {
    const song = { lyrics: "[Refrão]\na\nb\nc\nd\ne", slides: [], line_starts: [1, 2, 3, 4, 5] };
    const cut = cutDraft(open(song), 2);
    assert.ok(hasText(cut));
    const put = withText(insertSlide(cut, 1, { label: "Instrumental" }), song.lyrics);
    const res = editText(put, 2, "c\nD outro").draft;
    const patch = saved(song, res);
    assert.deepEqual(patch.slides.map((s) => [s.text, s.label]), [["a\nb", "Refrão"], ["", "Instrumental"], ["c\nD outro", "Refrão"], ["e", "Refrão"]]);
    assert.equal(patch.lyrics, "[Refrão]\na\nb\n\n[Instrumental]\n\n[Refrão]\nc\nD outro\n\ne");
    // As the parts alone would have been written.
    assert.equal(lyricsOf(put), insertParts(reflowLyrics(song.lyrics, 2), [{ before: 2, label: "Instrumental" }]));
});

test("slides that do not follow the lyrics are not changed here", () => {
    const apart = open({ lyrics: "a\nb", slides: [{ text: "a\n// nota\nb" }] });
    assert.equal(hasText(apart), false);
    assert.equal(editWhy({ apart: true, rec: true }), "Os slides desta música foram feitos à parte da letra: abra no Editor de música");
    assert.equal(editWhy({ rec: true, dashed: true }), "Pare de gravar (Esc) para mexer nos slides");
    assert.equal(editWhy({ dashed: true }), "Use ou desfaça as marcas tracejadas antes");
    assert.equal(editWhy(), "");
});

test("Desfazer: the words and the times back, the seconds of the other slides as they are now", () => {
    const draft = open(songOf()).map((s, i) => ({ ...s, seconds: [_, 12, _, 30, _][i] }));
    const steps = [editText(draft, 1, "b um\n\nb dois"), joinText(draft, 1), dropText(draft, 1), addText(draft, 1, "x\n\ny"), copyText(draft, 1)];
    for (const { draft: d, at: k, was, now } of steps) {
        const later = d.map((s, i) => (i === d.length - 1 ? { ...s, seconds: 9 } : s));
        const back = undoneDraft(draft, later, { text: { at: k, was, now } });
        assert.deepEqual(back, draft.map((s, i) => (i === 4 ? { ...s, seconds: 9 } : s)));
    }
});

test("a draft kept by an older KERYX gets its rows of the lyrics; one kept here has them", () => {
    const song = songOf();
    const p = syncInputFor(song);
    const old = { lineRows: p.lines, groupRows: p.groups, starts: p.starts, split: 0, durations: null };
    assert.deepEqual(withText(draftSaved(old, []), p.lyrics), open(song));
});

test("the lyrics changed elsewhere too: the page's go whole once he says so", () => {
    const opened = songOf();
    const draft = editText(open(opened), 0, "a um\noutra").draft;
    const fresh = { ...opened, lyrics: "outra letra\n\ninteira", slides: slidesFromLyrics("outra letra\n\ninteira"), line_starts: [], lines_per_slide: 3 };
    const marks = lineTimes(draft);
    const extra = { lyrics: lyricsOf(draft), durations: draft.map((s) => s.seconds) };
    const o = marksOver(opened, fresh, marks, extra);
    const patch = marksPatch(fresh, o.marks, o.extra, { byLine: o.byLine });
    assert.deepEqual([patch.slides.map((s) => s.text), patch.line_starts, patch.lyrics, patch.lines_per_slide], [draft.map((s) => s.text), marks, extra.lyrics, 0]);
    assert.equal(overLyricsWords("Hino"), "A letra de “Hino” também mudou em outro lugar. Salvar a letra e as marcas daqui por cima?".replace(/[“”]/g, "\""));
});

test("Por tempo: the slide cut keeps its seconds, the others theirs", () => {
    const draft = open(songOf()).map((s, i) => ({ ...s, seconds: i === 1 ? 20 : i === 3 ? 30 : _ }));
    assert.deepEqual(splitText(draft, 1, 2).draft.map((s) => s.seconds), [_, 20, _, _, 30, _]);
    assert.deepEqual(joinText(draft, 1).draft.map((s) => s.seconds), [_, 20, 30, _]);
    const song = songOf({ follow_mode: "time" });
    assert.deepEqual(saved(song, splitText(draft, 1, 2).draft).slides.map((s) => s.duration ?? _), [_, 20, _, _, 30, _]);
});

test("≈: where a slide with no time comes in on air", () => {
    const d = splitText(open(songOf()), 1, 3).draft;
    assert.deepEqual(guessedStarts(d, { length: 100 }), [_, _, 27, _, _, _]);
    assert.equal(guessWords(27.34), "≈ 0:27.3");
    assert.deepEqual(guessedStarts(open({ lyrics: "a\n\nb", slides: [] }), { length: 100 }), [_, _], "nothing marked: nothing to tell it by");
});

test("the words", () => {
    assert.deepEqual([becomes(1), becomes(2)], ["", "vira 2 slides"]);
    assert.deepEqual(dropQuestion({ text: "Canta outra vez\ncomigo" }, 8), { title: "Excluir o slide 9?", text: "“Canta outra vez” sai da letra quando você salvar. Desfazer traz de volta.", ok: "Excluir", danger: true });
});
