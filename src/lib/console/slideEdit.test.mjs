import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { slideToEdit, editSlide, editSlideOver, slidesToSave, REFUSED_WORDS } from "./slideEdit.js";
import { startsFromLines } from "./lyricSync.js";
import { slidesFromLyrics } from "../songImport.js";
import { saveSongOver, songRevision } from "./songRevision.js";

const require = createRequire(import.meta.url);

const LYRICS = "[Verso]\n[G]Primeira linha\nSegunda [D]linha\n\n[Refrão]\nEste é o refrão\nCantado por todos\n\n[Verso]\nTerceira linha\nQuarta linha\n\n[Refrão]\nEste é o refrão\nCantado por todos";
// As a save writes it: a song with marks has them by line and on its slides.
const timed = (slides, lineStarts) => { const at = startsFromLines(slides, lineStarts); return slides.map((s, i) => (at[i] === null ? s : { ...s, start: at[i] })); };
const song = (extra = {}) => {
    const lyrics = extra.lyrics ?? LYRICS;
    const slides = slidesToSave(slidesFromLyrics(lyrics, { lines: extra.lines_per_slide || 0, chorded: true }));
    return { lyrics, lines_per_slide: 0, slides: timed(slides, extra.line_starts), ...extra };
};

test("the box opens with the slide's own lines, chords inline, its heading outside", () => {
    const open = slideToEdit(song(), 0);
    assert.equal(open.text, "[G]Primeira linha\nSegunda [D]linha");
    assert.equal(open.label, "Verso");
});

test("a repeated chorus edits its own copy", () => {
    const s = song();
    const { patch } = editSlide(s, 3, "Este é o refrão\nCantado com força");
    assert.match(patch.lyrics, /Este é o refrão\nCantado por todos\n\n\[Verso\]/);
    assert.ok(patch.lyrics.endsWith("Este é o refrão\nCantado com força"));
    assert.equal(patch.slides[1].text, "Este é o refrão\nCantado por todos");
    assert.equal(patch.slides[3].text, "Este é o refrão\nCantado com força");
    assert.equal(patch.slides[3].label, "Refrão");
});

test("chords stay in the lyrics and in the slide's chorded twin", () => {
    const { patch } = editSlide(song(), 0, "[G]Primeira linha nova\nSegunda [D]linha");
    assert.equal(patch.slides[0].text, "Primeira linha nova\nSegunda linha");
    assert.equal(patch.slides[0].chorded, "[G]Primeira linha nova\nSegunda [D]linha");
});

test("2 linhas: one chunk of a stanza is one slide", () => {
    const lyrics = "Um\nDois\nTrês\nQuatro";
    const s = song({ lyrics, lines_per_slide: 2 });
    assert.equal(slideToEdit(s, 1).text, "Três\nQuatro");
    const { patch } = editSlide(s, 1, "Três\nQuatro e mais");
    assert.equal(patch.lyrics, "Um\nDois\nTrês\nQuatro e mais");
    assert.deepEqual(patch.slides.map((x) => x.text), ["Um\nDois", "Três\nQuatro e mais"]);
});

test("a stanza cut by the import, not in the text: the other slides stay as they are (DEZ-311)", () => {
    // Imported with "2 linhas": the lyrics keep the stanza whole.
    const lyrics = "[Verso]\nLinha A\nLinha B\nLinha C\nLinha D\n\nLinha E\nLinha F";
    const s = song({ lyrics, lines_per_slide: 2, line_starts: [10, null, 20, null, 30, null] });
    assert.equal(s.slides.length, 3);
    const others = (slides, n) => slides.slice(-n).map(({ text, label, start }) => [text, label, start]);
    const kept = [["Linha C\nLinha D", "Verso", 20], ["Linha E\nLinha F", "Verso", 30]];
    // Two short lines joined, a line more, a line less.
    const joined = editSlide(s, 0, "Linha A Linha B").patch;
    assert.deepEqual(joined.slides.map((x) => x.text), ["Linha A Linha B", "Linha C\nLinha D", "Linha E\nLinha F"]);
    assert.deepEqual(others(joined.slides, 2), kept);
    assert.equal(joined.slides[0].start, 10);
    assert.equal(joined.lyrics, "[Verso]\nLinha A Linha B\n\nLinha C\nLinha D\n\nLinha E\nLinha F", "only its own stanza is cut");
    const more = editSlide(s, 0, "Linha A\nLinha A2\nLinha B").patch;
    assert.deepEqual(more.slides.slice(0, 2).map((x) => x.text), ["Linha A\nLinha A2", "Linha B"]);
    assert.deepEqual(others(more.slides, 2), kept);
    const last = editSlide(s, 1, "Linha C").patch;
    assert.deepEqual([last.slides[0].text, last.slides[0].start, last.slides[1].text, last.slides[1].start], ["Linha A\nLinha B", 10, "Linha C", 20]);
    assert.deepEqual(others(last.slides, 1), kept.slice(1));
    // The box opens on the same slides after it.
    assert.equal(slideToEdit({ ...s, ...joined }, 1).text, "Linha C\nLinha D");
});

test("Por tempo: a slide cut in two keeps every slide's own seconds (DEZ-166)", () => {
    const s = song({ follow_mode: "time" });
    s.slides = s.slides.map((x, i) => (i === 0 ? { ...x, duration: 12 } : i === 3 ? { ...x, duration: 30 } : x));
    const { patch } = editSlide(s, 0, "[G]Primeira linha\n\nSegunda [D]linha");
    assert.equal(patch.slides.length, 5);
    assert.deepEqual(patch.slides.map((x) => x.duration), [12, undefined, undefined, undefined, 30]);
});

test("the marks of the other slides stay on their lines", () => {
    const s = song({ line_starts: [1, 2, 10, 11, 20, 21, 30, 31] });
    assert.deepEqual(s.slides.map((x) => x.start), [1, 10, 20, 30]);
    // A line added to the chorus (slide 1): the verse after it keeps 20 and 21.
    const { patch } = editSlide(s, 1, "Este é o refrão\nCantado por todos\nOutra vez");
    assert.deepEqual(patch.line_starts, [1, 2, 10, 11, null, 20, 21, 30, 31]);
    assert.deepEqual(patch.slides.map((x) => x.start), [1, 10, 20, 30]);
    // Old songs marked by slide: their marks move to lines first.
    const old = song();
    old.slides = old.slides.map((x, i) => ({ ...x, start: i * 10 + 1 }));
    const r = editSlide(old, 0, "[G]Só uma linha");
    assert.deepEqual(r.patch.slides.map((x) => x.start), [1, 11, 21, 31]);
    // No marks: none are made.
    assert.deepEqual(editSlide(song(), 0, "Nova").patch.line_starts, []);
});

test("the song saved elsewhere while the box was open: both changes stay (DEZ-315)", async () => {
    const { createStore } = require("../../../electron/db/store.cjs");
    const store = createStore({ file: ":memory:", schema: require("../../../electron/db/schema.json"), log: () => {} });
    const { id } = store.call("Song", "create", [{ title: "Hino", ...song({ line_starts: [1, null, 10, null, 20, null, 30, null] }) }]);
    const read = async () => store.call("Song", "get", [id]);
    const opened = await read();
    const text = slideToEdit(opened, 1).text;
    // What SlideEditPop does on Salvar.
    const save = async (typed) => {
        let res = null;
        const saved = await saveSongOver({
            opened: songRevision(opened), read, overwrite: () => true,
            changes: (fresh) => { res = editSlideOver(fresh, 1, text, typed); return res.patch ? [{ entity: "Song", id, stamp: fresh.updated_date, patch: res.patch }] : null; },
            write: async (rows) => rows && store.call("Media", "saveTimeline", [rows]),
        });
        return saved || res;
    };
    // Another stanza corrected, and its mark moved, meanwhile.
    const { patch } = editSlide(opened, 2, "Terceira linha corrigida\nQuarta linha");
    const moved = [1, null, 10, null, 22, null, 30, null];
    store.call("Song", "update", [id, { ...patch, slides: timed(patch.slides, moved), line_starts: moved }]);
    await save("Este é o refrão\nCantado por todos nós");
    const now = await read();
    assert.match(now.lyrics, /Terceira linha corrigida/);
    assert.match(now.lyrics, /Cantado por todos nós/);
    assert.deepEqual(now.slides.map((s) => s.start), [1, 10, 22, 30]);
    // This very slide changed there: nothing is written, the box says so.
    const refused = await save("Outra coisa");
    assert.equal(refused.refused, "changed");
    assert.ok(REFUSED_WORDS.changed);
    assert.equal((await read()).lyrics, now.lyrics);
    store.close();
});

test("refusals: empty, a part with no lyrics, slides made apart from the lyrics", () => {
    assert.equal(editSlide(song(), 0, "  \n ").refused, "empty");
    const silent = song({ lyrics: "[Ministração]\n\nUm\nDois" });
    assert.equal(slideToEdit(silent, 0).refused, "nolyrics");
    const apart = song();
    apart.slides = [{ text: "Outro texto" }, ...apart.slides.slice(1)];
    assert.equal(slideToEdit(apart, 0).refused, "mismatch");
    assert.equal(slideToEdit(song(), 9).refused, "mismatch");
});

test("a song with no saved slides edits the lyrics' own split", () => {
    const s = { lyrics: "Um\nDois\n\nTrês", lines_per_slide: 0 };
    assert.equal(slideToEdit(s, 1).text, "Três");
    assert.equal(editSlide(s, 1, "Três e quatro").patch.lyrics, "Um\nDois\n\nTrês e quatro");
});

test("the song on air saved again keeps the same words on screen (audit 2026-11-26, FUNC-001)", async () => {
    const { slideOnAirAfterEdit } = await import("./slideEdit.js");
    const old = [{ text: "a1\na2" }, { text: "b1\nb2" }, { text: "c1\nc2" }, { text: "d1\nd2" }];
    // Slide 1 split in two: the words on air (slide 3, "c") are now slide 4.
    const split = [{ text: "a1" }, { text: "a2" }, { text: "b1\nb2" }, { text: "c1\nc2" }, { text: "d1\nd2" }];
    assert.equal(slideOnAirAfterEdit(old, 2, split), 3);
    // A typo fixed on the slide on air: the slide holding its first line.
    assert.equal(slideOnAirAfterEdit(old, 2, [old[0], old[1], { text: "c1\nc2 corrigido" }, old[3]]), 2);
    // A repeated chorus: the copy nearest the old number.
    const chorus = [{ text: "R" }, { text: "v1" }, { text: "R" }, { text: "v2" }, { text: "R" }];
    assert.equal(slideOnAirAfterEdit(chorus, 4, [{ text: "intro" }, ...chorus]), 5);
    // Nothing matches: the old number, within the new list.
    assert.equal(slideOnAirAfterEdit(old, 3, [{ text: "x" }, { text: "y" }]), 1);
    assert.equal(slideOnAirAfterEdit(old, 0, []), 0);
});

test("a song saved with a slide with no words on air: no lyrics come back to the screens (owner 2026-12-26)", async () => {
    const { slideOnAirAfterEdit } = await import("./slideEdit.js");
    const blank = { text: "", label: "Instrumental" };
    const [a, b, c, x] = ["a", "b", "c", "x"].map((text) => ({ text }));
    const old = [a, b, blank, c, blank];
    // A slide put before it: by its number the words of "b" went up.
    assert.equal(slideOnAirAfterEdit(old, 2, [x, a, b, blank, c, blank]), 3);
    assert.equal(slideOnAirAfterEdit(old, 4, [x, a, b, blank, c, blank]), 5);
    // One taken out before it, or split.
    assert.equal(slideOnAirAfterEdit(old, 4, [a, c, blank]), 2);
    assert.equal(slideOnAirAfterEdit([{ text: "a\nb" }, blank, c], 1, [a, b, blank, c]), 2);
    // Two in a row keep their order; another blank before the one on air.
    assert.equal(slideOnAirAfterEdit([a, blank, { text: "", label: "Solo" }, b], 2, [x, a, blank, { text: "", label: "Solo" }, b]), 3);
    assert.equal(slideOnAirAfterEdit(old, 4, [a, blank, b, blank, c, blank]), 5);
    // The blank itself taken out: the words it came after, at their new place.
    assert.equal(slideOnAirAfterEdit(old, 2, [x, a, b, c, blank]), 2);
    // Nothing sung before it.
    assert.equal(slideOnAirAfterEdit([blank, a], 0, [blank, x, a]), 0);
});

// The box's own question, "Há alterações neste slide", starts on Continuar
// editando: Esc there threw the draft away, the one answer it must not give.
test("Esc on the unsaved question keeps the draft, wherever the focus is (DEZ-018)", () => {
    const src = readFileSync(new URL("../../components/console/SlideEditPop.jsx", import.meta.url), "utf8");
    assert.ok(src.includes("const esc = () => (confirmLeave ? setConfirmLeave(false) : onClose());"));
    assert.ok(src.includes("useDialogFocus(pop, true, { onEsc: esc })"), "the focus outside the box");
    assert.match(src, /e\.key === "Escape"\) \{[^}]*esc\(\); \}/, "the focus inside it");
});

test("a slide saved with its part's name in the text opens and saves without it (audit DEZ-302)", () => {
    const s = { lyrics: "Santo\n\n[Segunda Parte]\nOutra linha", slides: [{ text: "Santo", is_chorus: true }, { text: "[Segunda Parte]\nOutra linha", is_chorus: true }] };
    assert.deepEqual([slideToEdit(s, 1).text, slideToEdit(s, 1).label], ["Outra linha", "Segunda Parte"]);
    const { patch } = editSlide(s, 1, "Outra linha nova");
    assert.equal(patch.lyrics, "Santo\n\n[Segunda Parte]\nOutra linha nova");
    assert.deepEqual(patch.slides.map((x) => [x.text, x.label || "", Boolean(x.is_chorus)]), [["Santo", "", false], ["Outra linha nova", "Segunda Parte", false]]);
});

// Saved by 0.2.38: a part's name with no blank line above it did not cut the
// stanza, and was a row of the slide.
const QUAO = "Quao grande e o meu Deus\nCantarei quao grande\n[Refrão]\nE todos hao de ver\nQuao grande e o meu Deus\n\nCom esplendor de um rei\nEm majestade e luz\n[Ponte]\nO mundo se alegra\n\nTrevas vem fugir";
const quao = (extra = {}) => ({
    lyrics: QUAO, lines_per_slide: 0, line_starts: [],
    slides: [
        { text: "Quao grande e o meu Deus\nCantarei quao grande\n[Refrão]\nE todos hao de ver\nQuao grande e o meu Deus" },
        { text: "Com esplendor de um rei\nEm majestade e luz\n[Ponte]\nO mundo se alegra" },
        { text: "Trevas vem fugir" },
    ],
    ...extra,
});

test("a song saved when a name inside a stanza did not cut it: every slide opens, as before", () => {
    assert.equal(slideToEdit(quao(), 0).text, QUAO.split("\n\n")[0]);
    assert.equal(slideToEdit(quao(), 1).text, QUAO.split("\n\n")[1]);
    assert.equal(slideToEdit(quao(), 2).text, "Trevas vem fugir");
    // Made apart from the lyrics is still refused.
    const apart = quao();
    apart.slides[1] = { text: "Com esplendor de um rei\nEm majestade e luz" };
    apart.slides.splice(2, 0, { text: "O mundo se alegra\nTrevas vem fugir" });
    assert.equal(slideToEdit(apart, 0).refused, "mismatch");
});

test("editing one of its slides leaves the others as the screens have them; the name cuts the one edited", () => {
    // The marks by the rows it had, the names' own among them.
    const s = quao({ line_starts: [1, 2, null, 4, 5, 10, 11, null, 13, 20] });
    s.slides = timed(s.slides, s.line_starts);
    const last = editSlide(s, 2, "Trevas vão fugir").patch;
    assert.deepEqual(last.slides.map((x) => [x.text.split("\n").length, x.start]), [[4, 1], [3, 10], [1, 20]]);
    assert.ok(!last.slides.some((x) => x.text.includes("[")));
    assert.deepEqual(last.line_starts, [1, 2, 4, 5, 10, 11, 13, 20]);
    assert.ok(last.lyrics.endsWith("Trevas vão fugir"));
    // The one edited is read again: its part is a slide of its own.
    const first = editSlide(s, 0, slideToEdit(s, 0).text.replace("Cantarei", "Eu cantarei")).patch;
    assert.deepEqual(first.slides.map((x) => [x.text, x.label || "", x.start]), [
        ["Quao grande e o meu Deus\nEu cantarei quao grande", "", 1],
        ["E todos hao de ver\nQuao grande e o meu Deus", "Refrão", 4],
        ["Com esplendor de um rei\nEm majestade e luz\nO mundo se alegra", "", 10],
        ["Trevas vem fugir", "", 20],
    ]);
    // Now one stanza is cut and another is not: each slide still opens and saves.
    const mixed = { ...s, ...first };
    assert.deepEqual([0, 1, 2, 3].map((i) => slideToEdit(mixed, i).refused), [undefined, undefined, undefined, undefined]);
    const again = editSlide(mixed, 3, "Trevas vão fugir").patch;
    assert.deepEqual(again.slides.map((x) => x.start), [1, 4, 10, 20]);
    assert.equal(again.slides[2].text, first.slides[2].text);
});

test("the same with 2 linhas, where the name counted as one of the two, and with a part with no lyrics under the stanza", () => {
    const lyrics = "A\nB\n[Refrão]\nC\nD\n[Solo]\n\nE\nF";
    const s = {
        lyrics, lines_per_slide: 2,
        slides: [{ text: "A\nB", start: 1 }, { text: "[Refrão]\nC", start: 3 }, { text: "D\n[Solo]", start: 5 }, { text: "E\nF", start: 9 }],
        line_starts: [1, 2, null, 3, 5, null, 9, 10],
    };
    assert.deepEqual([0, 1, 2, 3].map((i) => slideToEdit(s, i).text), ["A\nB", "C", "D", "E\nF"]);
    const other = editSlide(s, 3, "E\nF de novo").patch;
    assert.deepEqual(other.slides.map((x) => [x.text, x.start]), [["A\nB", 1], ["C", 3], ["D", 5], ["E\nF de novo", 9]]);
    // Its own stanza is cut again, every line with its own time.
    const own = editSlide(s, 0, "A nova\nB").patch;
    assert.deepEqual(own.slides.map((x) => [x.text, x.label || "", x.start]), [["A nova\nB", "", 1], ["C\nD", "Refrão", 3], ["", "Solo", undefined], ["E\nF", "", 9]]);
    assert.deepEqual(own.line_starts, [1, 2, 3, 5, null, 9, 10]);
    assert.deepEqual([0, 1, 3].map((i) => slideToEdit({ ...s, ...own }, i).refused), [undefined, undefined, undefined]);
    // With 1 linha a name at a stanza's end was a slide of its own, and is none today.
    const one = { lyrics: "A\n[Refrão]\n\nB", lines_per_slide: 1, slides: [{ text: "A" }, { text: "[Refrão]" }, { text: "B" }] };
    assert.deepEqual([0, 1, 2].map((i) => slideToEdit(one, i).text ?? slideToEdit(one, i).refused), ["A", "nolyrics", "B"]);
    assert.deepEqual(editSlide(one, 2, "B nova").patch.slides.map((x) => x.text), ["A", "", "B nova"]);
});

test("the lines of the slide edited keep their times by their words, never by position (owner 2026-12-26)", () => {
    const lyrics = "Antes\n\nSanto\nSenhor\nDigno\n\nDepois";
    const repeats = [{ of: 131.1, again: [139.2, null] }];
    const s = song({ lyrics, line_starts: [100, 131.1, 134.2, 137, 171], repeat_starts: repeats, karaoke: "1" });
    const after = (text) => editSlide(s, 1, text).patch;
    // A line on top: the slide enters when it always did, the others stay with their words.
    assert.deepEqual(after("Glória\nSanto\nSenhor\nDigno").line_starts, [100, 131.1, null, 134.2, 137, 171]);
    assert.deepEqual(after("Santo\nGlória\nSenhor\nDigno").line_starts, [100, 131.1, null, 134.2, 137, 171]);
    // The first line out, the lines in another order, a word corrected.
    assert.deepEqual(after("Senhor\nDigno").line_starts, [100, 131.1, 137, 171]);
    assert.deepEqual(after("Santo\nDigno").line_starts, [100, 131.1, 137, 171]);
    assert.deepEqual(after("Santo\nSenhor meu\nDigno").line_starts, [100, 131.1, 134.2, 137, 171]);
    assert.deepEqual(after("[G]santo\nSenhor\nDigno").line_starts, [100, 131.1, 134.2, 137, 171]);
    // Cut in two: the second half enters at its own first line's time.
    const two = after("Santo\n\nSenhor\nDigno");
    assert.deepEqual(two.slides.map((x) => x.start), [100, 131.1, 134.2, 171]);
    for (const text of ["Glória\nSanto\nSenhor\nDigno", "Senhor\nDigno", "Outra coisa", "Santo\n\nSenhor\nDigno"]) {
        const patch = after(text);
        assert.equal(patch.slides[1].start, 131.1, text);
        // The repetitions' times are found by that time: they and the style are not touched.
        assert.deepEqual(["repeat_starts" in patch, "karaoke" in patch], [false, false]);
    }
    // A slide that comes in at its second line keeps coming in then.
    const late = song({ lyrics, line_starts: [100, null, 134.2, null, 171] });
    assert.deepEqual(editSlide(late, 1, "Glória\nSanto\nSenhor\nDigno").patch.slides.map((x) => x.start), [100, 134.2, 171]);
});

test("[Instrumental] or another name typed in the box: the stanzas after keep the name they had (owner 2026-12-26)", () => {
    const labels = (song, i, text) => { const { patch } = editSlide(song, i, text); return patch.slides.map((s) => [s.text, s.label || ""]); };
    const lyrics = "[Refrão]\na\nb\n\n// suave\nc\n\nd\n\n[Final]\ne";
    const song = { lyrics, slides: slidesFromLyrics(lyrics) };
    const rest = [["c", "Refrão"], ["d", "Refrão"], ["e", "Final"]];
    assert.deepEqual(labels(song, 0, "a\n\n[Instrumental]\n\nb"), [["a", "Refrão"], ["", "Instrumental"], ["b", "Refrão"], ...rest]);
    assert.deepEqual(labels(song, 0, "a\nb\n\n[Solo]"), [["a\nb", "Refrão"], ["", "Solo"], ...rest]);
    assert.deepEqual(labels(song, 0, "a\n\n[Ponte]\nb"), [["a", "Refrão"], ["b", "Ponte"], ...rest]);
    assert.deepEqual(labels(song, 2, "d\n\n[Solo]").slice(2), [["d", "Refrão"], ["", "Solo"], ["e", "Final"]], "one with a name of its own needs none");
    assert.equal(editSlide(song, 0, "a\nb outro").patch.lyrics, lyrics.replace("b\n", "b outro\n"), "nothing written where nothing is lost");
    // A stanza the song's 2 linhas cut.
    const two = "[Refrão]\na\nb\nc\nd";
    assert.deepEqual(labels({ lyrics: two, lines_per_slide: 2, slides: slidesFromLyrics(two, { lines: 2 }) }, 0, "a\nb\n\n[Solo]"), [["a\nb", "Refrão"], ["", "Solo"], ["c\nd", "Refrão"]]);
});
