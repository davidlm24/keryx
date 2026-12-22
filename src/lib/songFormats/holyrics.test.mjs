import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseHolyrics, isHolyrics } from "./holyrics.js";
import { songsFromFile, sniffSongFile, readSongFile, importPlan, importSummary } from "../songImport.js";

// A real Holyrics export (2026-10-21, the church's library), seven songs as
// exported, every lyric line replaced by "Linha n da letra".
const raw = readFileSync(new URL("./fixtures/holyrics.json", import.meta.url));
const data = JSON.parse(raw.toString("utf8"));
const byTitle = (rows, t) => rows.find((r) => r.title === t);

test("a Holyrics export is a JSON list of songs with paragraphs", () => {
    assert.equal(sniffSongFile("2026-10-21_00-09-36.json", raw.toString("utf8")), "json");
    assert.equal(isHolyrics(data), true);
    assert.equal(isHolyrics([{ title: "A", lyrics: "a" }]), false, "KERYX's own export is not");
    assert.equal(parseHolyrics(data).length, 7);
});

test("the Título/Artista paragraph is the song's header, never a slide", () => {
    const s = byTitle(parseHolyrics(data), "A Alegria Está no Coração");
    assert.equal(s.artist, "Corinhos Evangélicos");
    assert.ok(s.lyrics.startsWith("Linha 1 da letra\nLinha 2 da letra"));
    assert.ok(!/T[ií]tulo:|Artista:/.test(s.lyrics));
    assert.equal(s.lyrics.split("\n\n").length, 7, "8 paragraphs, the header out");
});

test("the header's title keeps the punctuation the title field lost", () => {
    const rows = parseHolyrics(data);
    assert.ok(byTitle(rows, "Aviva-nos / A Terra Clama"), "title field: 'Aviva-nos  A Terra Clama'");
    assert.ok(byTitle(rows, "Eis-me Aqui"), "double spaces collapse");
});

test("key, BPM and the artist; the author only when there is no artist", () => {
    const s = byTitle(parseHolyrics(data), "Marca da Promessa");
    assert.equal(s.song_key, "Em");
    assert.equal(s.bpm, 77.5);
    assert.equal(s.artist, "Davi Sacer");
    assert.equal("copyright" in s, false, "empty in the export");
    const [noArtist] = parseHolyrics([{ ...data[2], artist: "" }]);
    assert.equal(noArtist.artist, "Davi Sacer, Luiz Arcanjo, Deco Rodrigues, Ronald Fonseca");
});

test("comments stay out: text, not text_with_comment", () => {
    const s = byTitle(parseHolyrics(data), "Santo Espírito");
    assert.ok(!s.lyrics.includes("//"));
    assert.ok(s.lyrics.endsWith("Linha 17 da letra\nLinha 18 da letra"));
});

test("[Coro][2x] and [Refrão] (2 Vezes) name the part; a lone marker sings it again", () => {
    const rows = songsFromFile("export.json", raw);
    const coro = byTitle(rows, "Amor Tão Lindo");
    assert.deepEqual(coro.slides.map((x) => x.label || "-"), ["-", "-", "-", "Coro", "Estrofe", "Estrofe", "Estrofe", "Estrofe", "Coro"]);
    assert.equal(coro.slides[3].is_chorus, true);
    assert.equal(coro.slides[3].text, "Linha 7 da letra\nLinha 8 da letra", "the repeat note is not on air");
    const refrao = byTitle(rows, "Eis-me Aqui");
    assert.deepEqual(refrao.slides.map((x) => x.label || "-"), ["-", "Refrão", "Estrofe", "Refrão", "Estrofe", "Refrão", "Estrofe"]);
    assert.equal(refrao.slides[3].text, refrao.slides[1].text, "'[Refrão] (2 Vezes)' alone repeats the chorus");
    for (const r of rows) for (const sl of r.slides) assert.ok(!/^\[|\]$/.test(sl.text.split("\n")[0]), `${r.title}: ${sl.text}`);
});

test("one paragraph, one slide; the import preference still cuts long ones", () => {
    const rows = songsFromFile("export.json", raw);
    assert.equal(byTitle(rows, "A Alma Abatida").slides.length, 8);
    const cut = byTitle(songsFromFile("export.json", raw, { lines: 2 }), "A Alma Abatida");
    assert.equal(cut.slides.length, 16);
    assert.equal(cut.lines_per_slide, 2);
});

// Audit DEZ-310, DEZ-302: what a lone marker cannot say is told, never hidden.
const song = (...paragraphs) => ({ title: "Hino", lyrics: { paragraphs: paragraphs.map((text, i) => ({ number: i + 1, text, description: "" })) } });
const slides = (...paragraphs) => songsFromFile("h.json", JSON.stringify([song(...paragraphs)]))[0].slides.map((x) => [x.text, x.label || ""]);

test("[Refrao] sings [Refrão] again: the accents do not matter", () => {
    assert.deepEqual(slides("v1", "[Refrão]\nr1", "v2", "[Refrao] (2x)"), [["v1", ""], ["r1", "Refrão"], ["v2", "Estrofe"], ["r1", "Refrão"]]);
});

test("[Instrumental] alone is KERYX's part with no lyrics; [2ª Estrofe] and the like name theirs", () => {
    assert.deepEqual(slides("v1", "[Refrão]\nr1", "[Instrumental]", "v3"), [["v1", ""], ["r1", "Refrão"], ["", "Instrumental"], ["v3", ""]]);
    assert.deepEqual(slides("[Refrão]\nr1", "[Solo]", "[Refrão]"), [["r1", "Refrão"], ["", "Solo"], ["r1", "Refrão"]]);
    assert.deepEqual(slides("[Refrão]\nr1", "[2ª Estrofe]\nv3", "[PONTE]\np1"), [["r1", "Refrão"], ["v3", "2ª Estrofe"], ["p1", "Ponte"]]);
    // Words after the name are sung; a repeat note, in any words, is not.
    assert.deepEqual(slides("[Refrão] r1\nr2", "[Coro][repete até desaparecer]\nc1"), [["r1\nr2", "Refrão"], ["c1", "Coro"]]);
});

test("a repeat KERYX cannot be sure of is said: the chorus may go on in the next paragraph, or not be there", () => {
    const check = (...paragraphs) => parseHolyrics([song(...paragraphs)])[0].check;
    assert.equal(check("[Refrão]\nr1\nr2", "r3\nr4", "v3", "[Refrão] (2 Vezes)"), "Refrão");
    assert.equal(check("v1", "v2", "[Coro]"), "Coro");
    assert.ok(parseHolyrics([song("v1", "v2", "[Coro]")])[0].lyrics.endsWith("\n\n[Coro]"), "the row stays: the editor shows the gap");
    // Nothing to doubt: the chorus is one paragraph, or what follows it is a verse sung before.
    for (const sure of [["v1", "[Refrão]\nr1", "[Refrão]"], ["v1", "[Refrão]\nr1", "v1", "[Refrão]"], ["[Refrão]\nr1", "r2"], ["v1", "[Solo]"]]) assert.equal(check(...sure), undefined, JSON.stringify(sure));
    assert.ok(parseHolyrics(data).every((s) => !("check" in s)), "the church's export");
});

test("the doubt goes to the import's toast, never to the song", () => {
    const rows = readSongFile("h.json", JSON.stringify([song("[Refrão]\nr1", "r2", "v", "[Refrão]")]));
    const { items } = importPlan([{ name: "h.json", ...rows }]);
    assert.equal(items[0].check, "Refrão");
    assert.equal("check" in items[0].row, false);
    assert.equal(importSummary({ made: 2, check: ["Hino"] }), "2 músicas importadas · confira as partes repetidas de Hino.");
    assert.equal(importSummary({ made: 9, check: ["A", "B", "C", "D", "E"] }), "9 músicas importadas · confira as partes repetidas de A, B, C e mais 2.");
});
