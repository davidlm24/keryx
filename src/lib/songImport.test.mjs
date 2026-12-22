import test from "node:test";
import assert from "node:assert/strict";
import { parseChords, songFromText, songsFromFile, songsFromJson, cleanSongRow, playbackName, playbackHere, isChordLine, slidesFromLyrics, songSlidesFor, linesLimit, reflowLyrics, sungLines, isNoLyrics, sniffSongFile, decodeSongBytes, splitRepeated, importSummary, readSongFile, importPlan, importedItems, importRowMeta, importRowSize, importSource, importCounts, insertParts, noteRows, noteRowsSay } from "./songImport.js";

test("ChordPro: directives give title/artist and sections; the chords stay in the lyrics, never in the slides", () => {
    const raw = "{title: Algo Novo}\n{artist: Kemuel}\n{sov 1}\n[G]Vem me visitar [D]hoje aqui\n{eov}\n{soc}\nEspírito, [C]vem\n{eoc}";
    const s = songFromText(raw, { name: "algo.chordpro" });
    assert.equal(s.title, "Algo Novo");
    assert.equal(s.artist, "Kemuel");
    assert.deepEqual(s.slides.map((x) => x.text), ["Vem me visitar hoje aqui", "Espírito, vem"]);
    assert.equal(s.slides[1].is_chorus, true);
    assert.equal(s.lyrics, "[Estrofe 1]\n[G]Vem me visitar [D]hoje aqui\n\n[Refrão]\nEspírito, [C]vem");
    assert.deepEqual(s.slides.map((x) => [x.label, x.chorded]), [["Estrofe 1", "[G]Vem me visitar [D]hoje aqui"], ["Refrão", "Espírito, [C]vem"]]);
});

test("plain cifra: chord-only lines go, section markers split", () => {
    assert.equal(isChordLine("C   G/B   Am7  F"), true);
    assert.equal(isChordLine("Cristo é a rocha"), false);
    const raw = "Verso 1:\nG       D\nA alegria está no coração\n\nRefrão:\nC   G\nCristo é a Rocha\nDa minha salvação";
    const parts = parseChords(raw);
    assert.deepEqual(parts.map((p) => p.section), ["Estrofe 1", "Refrão"]);
    assert.equal(parts[1].text, "Cristo é a Rocha\nDa minha salvação");
});

test("plain lyrics: blank lines split slides; the file name is the title", () => {
    const [s] = songsFromFile("A Alegria Está no Coração.txt", "A alegria está no coração\nDe quem já conhece a Jesus\n\nAleluia, aleluia\r\nAleluia");
    assert.equal(s.title, "A Alegria Está no Coração");
    assert.equal(s.slides.length, 2);
    assert.equal(s.slides[1].text, "Aleluia, aleluia\nAleluia");
    assert.deepEqual(songsFromFile("vazio.txt", "  \n "), [], "an empty file adds nothing");
});

test("JSON export of the songs page", () => {
    const rows = songsFromJson(JSON.stringify({ songs: [{ id: "x", title: "A", lyrics: "a", artist: "B" }, { title: "sem letra" }] }));
    assert.deepEqual(rows, [{ title: "A", lyrics: "a", artist: "B" }]);
    assert.throws(() => songsFromJson("{oops"), /JSON inválido/);
});

// Owner 2026-12-22, mark 29 = A: a stanza is an Estrofe, whatever file it came
// from; a song saved with [Verso 1] is read and shown as it is.
test("every importer names a stanza Estrofe; lyrics already saved keep their Verso", () => {
    const holyrics = (...rows) => JSON.stringify([{ title: "Hino", lyrics: { paragraphs: rows.map(([text, description = ""], i) => ({ number: i + 1, text, description })) } }]);
    const files = [
        ["cifra.txt", "Verso 1:\nG       D\nlinha a\n\nRefrão:\ncanto a\n\nVERSO 2\nlinha b"],
        ["letra.txt", "[Verso 1]\nlinha a\n\n[Refrão]\ncanto a\n\n[verso 2]\nlinha b"],
        ["pro.cho", "{title: Hino}\n{sov 1}\nlinha a\n{eov}\n{soc}\ncanto a\n{eoc}\n{sov: Verso 2}\nlinha b\n{eov}"],
        ["nomes.json", holyrics(["[Verso 1]\nlinha a"], ["[Refrão]\ncanto a"], ["[Verso 2]\nlinha b"])],
        ["descricao.json", holyrics(["linha a", "Verso 1"], ["canto a", "Refrão"], ["linha b", "Verso 2"])],
        ["openlp.xml", '<song xmlns="http://openlyrics.info/namespace/2009/song"><properties><titles><title>Hino</title></titles><verseOrder>v1 c1 v2</verseOrder></properties><lyrics><verse name="v1"><lines>linha a</lines></verse><verse name="c1"><lines>canto a</lines></verse><verse name="v2"><lines>linha b</lines></verse></lyrics></song>'],
    ];
    for (const [name, raw] of files) assert.deepEqual(songsFromFile(name, raw)[0].slides.map((s) => [s.label, s.text]), [["Estrofe 1", "linha a"], ["Refrão", "canto a"], ["Estrofe 2", "linha b"]], name);
    // Written twice in a row it is one name; a longer name is the file's own.
    assert.equal(songFromText("Verso 1\n[Verso 1]\nlinha a\n\n[Refrão]\nr").lyrics, "[Estrofe 1]\nlinha a\n\n[Refrão]\nr");
    assert.equal(songFromText("[Verso final]\nlinha a").lyrics, "[Verso final]\nlinha a");
    assert.equal(songFromText("[Verso 1]\na\n\n[Verso 2 (2x)]\nb").lyrics, "[Estrofe 1]\na\n\n[Estrofe 2 (2x)]\nb", "one song never says both words");
    const saved = "[Verso 1]\nlinha a\n\n[Refrão]\ncanto a";
    assert.deepEqual(songSlidesFor({ lyrics: saved }).slides.map((s) => s.label), ["Verso 1", "Refrão"]);
    const [json] = songsFromJson(JSON.stringify({ songs: [{ title: "Hino", lyrics: saved }] }));
    assert.equal(json.lyrics, saved, "KERYX's own export is not rewritten");
    // The same song brought in again is still the one saved with its old names.
    const { items } = importPlan([{ name: "letra.txt", ...readSongFile("Hino.txt", saved) }], [{ id: "1", title: "Hino", lyrics: saved }]);
    assert.equal(items[0].status, "repeated");
});

// DEZ-086: a JSON made by another program or by hand.
test("a song whose slides or lyrics are not what they should be comes in readable, or stays out", () => {
    const one = (extra) => songsFromJson(JSON.stringify([{ title: "Hino", lyrics: "Linha um\n\nLinha dois", ...extra }]));
    const sung = (row) => songSlidesFor(row).slides.map((s) => s.text);
    for (const slides of ["texto", [null], [3.5, null].slice(1), { a: 1 }, 5, true, [{ text: { a: 1 } }], [{}], [{ text: "" }]]) {
        const [row] = one({ slides });
        assert.equal("slides" in row, false, JSON.stringify(slides));
        assert.equal(importRowSize(row), "");
        assert.deepEqual(sung(row), ["Linha um", "Linha dois"]);
    }
    // Texts and numbers are slides; what has no text goes; a part with no lyrics stays.
    assert.deepEqual(one({ slides: ["Linha um", "Linha dois"] })[0].slides, [{ text: "Linha um" }, { text: "Linha dois" }]);
    assert.deepEqual(one({ slides: [{ text: "a", start: 3 }, { label: "x" }, { label: "Ministração" }, { text: 7 }] })[0].slides, [{ text: "a", start: 3 }, { label: "Ministração", text: "" }, { text: "7" }]);
    assert.equal("line_starts" in one({ line_starts: "1,2" })[0], false);
    assert.deepEqual(one({ line_starts: [1, null] })[0].line_starts, [1, null]);
    // The lyrics as a list of stanzas; anything else is no lyrics.
    assert.equal(one({ lyrics: ["a", "b"] })[0].lyrics, "a\n\nb");
    for (const lyrics of [{ a: 1 }, [1, {}], 5, true]) assert.deepEqual(one({ lyrics }), []);
    for (const title of [{ a: 1 }, ["x"]]) assert.deepEqual(one({ title }), []);
    assert.equal("artist" in one({ artist: { nome: "B" } })[0], false);
    assert.deepEqual(songsFromJson('[null, "x", 3, ["a"]]'), []);
    assert.deepEqual(songsFromJson('{"songs": {"a": 1}}'), []);
});

test("cleanSongRow: a song with no lyrics keeps its slides and stays a song", () => {
    const row = { title: "Só o playback", audio_url: "keryx-media://a.mp3" };
    assert.deepEqual(cleanSongRow(row), row);
    assert.deepEqual(cleanSongRow({ ...row, slides: [{ text: "" }] }).slides, [{ text: "" }]);
    const synced = { title: "A", lyrics: "a\n\nb", slides: [{ text: "a", chorded: "[C]a", start: 1 }, { text: "b" }], line_starts: [1, 2] };
    assert.deepEqual(cleanSongRow(synced), synced);
    // A package's song may have no title: an empty one, never null (the
    // editor's Salvar reads it as text and says "Dê um título à música").
    for (const title of [undefined, null, { a: 1 }, ["x"]]) assert.equal(cleanSongRow({ title, lyrics: "a" }).title, "", String(title));
});

test("what is on screen never breaks on a row with slides out of shape", () => {
    const song = { title: "A", lyrics: "[C]um\n\ndois" };
    for (const slides of ["texto", [null], { a: 1 }, 5]) assert.deepEqual(songSlidesFor({ ...song, slides }).slides.map((s) => s.text), ["um", "dois"], JSON.stringify(slides));
    for (const slides of ["texto", [null, { chorded: "x" }], { a: 1 }]) assert.doesNotThrow(() => importRowSize({ slides }));
});

test("Ao importar: long stanzas cut into slides of n lines; the lyrics stay whole", () => {
    const raw = "um\ndois\ntrês\nquatro\ncinco\n\nseis";
    assert.equal(songFromText(raw, { name: "x.txt" }).slides.length, 2, "0 keeps stanzas whole");
    const s = songFromText(raw, { name: "x.txt", lines: 2 });
    assert.deepEqual(s.slides.map((x) => x.text), ["um\ndois", "três\nquatro", "cinco", "seis"]);
    assert.equal(s.lyrics, "um\ndois\ntrês\nquatro\ncinco\n\nseis");
    assert.equal(s.lines_per_slide, 2, "the song keeps the split it was imported with");
    assert.equal(songFromText(raw, { name: "x.txt" }).lines_per_slide, 0);
    const three = songFromText(raw, { name: "x.txt", lines: 3 });
    assert.equal(three.lines_per_slide, 3, "any limit from 1 to 12 is kept");
    assert.deepEqual(three.slides.map((x) => x.text), ["um\ndois\ntrês", "quatro\ncinco", "seis"]);
    assert.equal(songFromText(raw, { name: "x.txt", lines: 40 }).lines_per_slide, 12);
});

test("editor: live split with [labels], chorus, line cuts", async () => {
    const { slidesFromLyrics } = await import("./songImport.js");
    const ly = "[Verso 1]\nFirme na rocha\nnada me abala\n\n[Refrão]\nRocha eterna\nem Ti descanso\n\nRocha eterna\nnada separa\n\nsem rótulo";
    const s = slidesFromLyrics(ly);
    assert.deepEqual(s.map((x) => x.label), ["Verso 1", "Refrão", "Refrão", "Refrão"], "a label holds until the next");
    assert.equal(s[1].is_chorus, true);
    assert.equal(s[0].text, "Firme na rocha\nnada me abala");
    assert.equal(slidesFromLyrics(ly, { lines: 1 }).length, 7);
    assert.deepEqual(slidesFromLyrics("[Refrão]\n\n"), [], "a lone label adds nothing");
});

test("editor: timings from the marked starts; durations", async () => {
    const { withTimings, parseDuration, formatDuration } = await import("./songImport.js");
    const slides = [{ text: "a" }, { text: "b" }, { text: "c" }];
    const t = withTimings(slides, [2, 10.555, null], 30);
    assert.deepEqual(t[0], { text: "a", start: 2, duration: 8.56 });
    assert.deepEqual(t[1], { text: "b", start: 10.56, duration: 19.45 }, "the last mark runs to the end of the video");
    assert.deepEqual(t[2], { text: "c" }, "unmarked stays as it was");
    assert.equal(parseDuration("4:36"), 276);
    assert.equal(parseDuration("90"), 90);
    assert.equal(parseDuration("x"), null);
    assert.equal(formatDuration(276), "4:36");
});

test("chorded lyrics: stripped slides, chorded twins aligned, same cuts", () => {
    const lyrics = "[Verso]\n[G]um\n[D]dois\n[Em]três\n[C]quatro\n\n[Refrão]\n[G] [D]\nrefrão um\nrefrão dois";
    for (const lines of [0, 2]) {
        const built = slidesFromLyrics(lyrics, { lines, chorded: true });
        assert.deepEqual(built.map((s) => s.text.split("\n").length), built.map((s) => s.chorded.split("\n").length), "1:1 rows");
        assert.ok(built.every((s) => !/\[[A-G]/.test(s.text)), "slides carry no chords");
        assert.ok(built.some((s) => /\[G\]/.test(s.chorded)), "the chorded twin keeps them");
    }
    const two = slidesFromLyrics(lyrics, { lines: 2, chorded: true });
    assert.equal(two[0].text, "um\ndois");
    assert.equal(two[0].chorded, "[G]um\n[D]dois");
    assert.equal(two[2].text, "refrão um\nrefrão dois", "the chords-only line is not a row");
});

test("songSlidesFor: chordedSlides only when the lyrics carry chords; saved slides stripped at send", () => {
    const chorded = songSlidesFor({ lyrics: "[Verso]\n[G]Deus é [D]fiel\nSanto é Ele" });
    assert.equal(chorded.slides[0].text, "Deus é fiel\nSanto é Ele");
    assert.deepEqual(chorded.chordedSlides, ["[G]Deus é [D]fiel\nSanto é Ele"]);
    const plain = songSlidesFor({ lyrics: "Deus é fiel\n\nSanto é Ele" });
    assert.equal(plain.chordedSlides, null);
    const saved = songSlidesFor({ slides: [{ text: "[G]Deus é fiel", label: "Verso" }], lyrics: "" });
    assert.equal(saved.slides[0].text, "Deus é fiel", "brackets saved into slides never reach the screen");
    assert.deepEqual(saved.chordedSlides, ["[G]Deus é fiel"]);
    const split = songSlidesFor({ lyrics: "[G]a\n[D]b\n[Em]c\n[C]d", lines_per_slide: 2 });
    assert.deepEqual(split.slides.map((s) => s.text), ["a\nb", "c\nd"]);
    assert.deepEqual(split.chordedSlides, ["[G]a\n[D]b", "[Em]c\n[C]d"]);
});


test("lines per slide: any limit, the lyrics never rewritten", () => {
    assert.deepEqual([0, -1, "x", null, 1, 3, 2.6, 12, 99].map(linesLimit), [0, 0, 0, 0, 1, 3, 3, 12, 12]);
    const lyrics = "[Verso]\num\ndois\ntrês\nquatro\ncinco\n\n[Refrão]\nseis\nsete";
    const texts = (lines) => slidesFromLyrics(lyrics, { lines }).map((s) => s.text);
    assert.deepEqual(texts(3), ["um\ndois\ntrês", "quatro\ncinco", "seis\nsete"]);
    assert.deepEqual(texts(2), ["um\ndois", "três\nquatro", "cinco", "seis\nsete"]);
    assert.deepEqual(texts(0), ["um\ndois\ntrês\nquatro\ncinco", "seis\nsete"], "Estrofe after a smaller limit joins back: the split is a setting, not the text");
    const three = songSlidesFor({ lyrics, lines_per_slide: 3 });
    assert.deepEqual(three.slides.map((s) => s.text), texts(3));
    assert.deepEqual(three.slides.map((s) => s.label), ["Verso", "Verso", "Refrão"]);
});

test("songSlidesFor: saved slides keep the chords the editor saved with them", () => {
    const built = songSlidesFor({ lyrics: "x", slides: [{ text: "Deus é fiel", chorded: "[G]Deus é [D]fiel", label: "Verso" }, { text: "Santo" }] });
    assert.deepEqual(built.slides.map((s) => s.text), ["Deus é fiel", "Santo"]);
    assert.ok(built.slides.every((s) => !("chorded" in s)), "the twin rides apart, never in the slide");
    assert.deepEqual(built.chordedSlides, ["[G]Deus é [D]fiel", "Santo"]);
});

test("songSlidesFor: slides saved before the twins were kept get them from the lyrics", () => {
    const lyrics = "[Verso]\n[G]Deus é [D]fiel\nSanto é Ele\n\n[Refrão]\n[C]Glória";
    const old = songSlidesFor({ lyrics, slides: [{ text: "Deus é fiel\nSanto é Ele", label: "Verso", start: 3 }, { text: "Glória", label: "Refrão" }] });
    assert.deepEqual(old.chordedSlides, ["[G]Deus é [D]fiel\nSanto é Ele", "[C]Glória"]);
    assert.equal(old.slides[0].start, 3, "the saved slide keeps its timing");
    const apart = songSlidesFor({ lyrics, slides: [{ text: "outra coisa" }] });
    assert.equal(apart.chordedSlides, null, "slides that no longer match the lyrics stay as saved");
});

test("what a file is comes from its content: a ChordPro .pro is text, ProPresenter is refused", () => {
    const chordpro = "{title: Algo Novo}\n{copyright: 2020 Fulano}\n{soc}\n[G]Vem, Espírito\n{eoc}";
    const [song] = songsFromFile("algo.pro", new TextEncoder().encode(chordpro));
    assert.equal(song.title, "Algo Novo");
    assert.equal(song.copyright, "2020 Fulano");
    // ProPresenter 7: protobuf, NUL bytes and all.
    const pro7 = Uint8Array.from([0x0a, 0x24, 0x0a, 0x00, 0x12, 0x05, 0x41, 0x6d, 0x61, 0x7a, 0x00, 0x1a]);
    assert.throws(() => songsFromFile("Amazing.pro", pro7), /do ProPresenter 7, que o KERYX ainda não lê/);
    assert.throws(() => songsFromFile("foto.txt", pro7), /não é um arquivo de texto/);
    assert.throws(() => songsFromFile("Amazing.pro6", "<?xml version=\"1.0\"?>\n<RVPresentationDocument height=\"1080\">"), /ProPresenter 6/);
    assert.throws(() => songsFromFile("outra.xml", "<?xml version=\"1.0\"?><playlist><item/></playlist>"), /XML que não é do OpenLyrics/);
    assert.equal(sniffSongFile("x.txt", "[Verso 1]\nJesus"), "text", "a label is not JSON");
    assert.equal(sniffSongFile("musicas", "{\"songs\":[]}"), "json", "JSON without its extension");
    assert.equal(sniffSongFile("x.txt", "<b>Refrão</b> sem fim"), "text", "a stray tag is still text");
});

test("bytes: UTF-8 with or without BOM, UTF-16, and the old Windows-1252 .txt", () => {
    assert.equal(decodeSongBytes(Uint8Array.from([0xef, 0xbb, 0xbf, 0x43, 0xc3, 0xa9, 0x75])), "Céu");
    assert.equal(decodeSongBytes(Uint8Array.from([0xff, 0xfe, 0x43, 0x00, 0xe9, 0x00, 0x75, 0x00])), "Céu");
    assert.equal(decodeSongBytes(Uint8Array.from([0x43, 0xe9, 0x75, 0x20, 0x61, 0x7a, 0x75, 0x6c])), "Céu azul", "not UTF-8: Windows-1252");
    const [song] = songsFromFile("Graça.txt", Uint8Array.from([...new TextEncoder().encode("Gra"), 0xe7, 0x61]).buffer);
    assert.equal(song.lyrics, "Graça");
});

test("an import leaves out what the library has, and repeats inside the same import", () => {
    const existing = [{ id: "1", title: "Grande é o Senhor", lyrics: "Grande é o [G]Senhor\ne mui digno" }];
    const rows = [
        { title: "GRANDE É O SENHOR", lyrics: "[Estrofe]\nGrande é o Senhor!\nE mui digno" },
        { title: "Nova", lyrics: "um" },
        { title: "Nova", lyrics: "um" },
    ];
    const { fresh, repeated } = splitRepeated(rows, existing);
    assert.deepEqual(fresh.map((r) => r.title), ["Nova"]);
    assert.equal(repeated.length, 2);
});

test("the import's toast", () => {
    assert.equal(importSummary({ made: 3, repeated: 2, bad: ["a.pro (do ProPresenter 7, que o KERYX ainda não lê)"] }),
        "3 músicas importadas · 2 já estavam na biblioteca e ficaram de fora · não deu: a.pro (do ProPresenter 7, que o KERYX ainda não lê).");
    assert.equal(importSummary({ made: 1 }), "1 música importada.");
    assert.equal(importSummary({ repeated: 1 }), "1 já estava na biblioteca e ficou de fora.");
    assert.equal(importSummary({ bad: ["x.txt"] }), "Nenhuma letra encontrada · não deu: x.txt.");
});

test("readSongFile names the format the import shows", () => {
    assert.equal(readSongFile("a.cho", "{title: A}\n{soc}\nVem\n{eoc}").format, "ChordPro");
    assert.equal(readSongFile("a.txt", "Vem, Espírito").format, "texto");
    assert.equal(readSongFile("a.json", JSON.stringify([{ title: "A", lyrics: "a" }])).format, "KERYX");
    assert.equal(readSongFile("h.json", JSON.stringify([{ title: "A", lyrics: { paragraphs: [{ text: "a" }] } }])).format, "Holyrics");
});

test("the import plan: ready, repeated (library or this import) and files that gave nothing", () => {
    const files = [
        { name: "a.xml", format: "OpenLyrics", rows: [{ title: "Nova", artist: "Fulano", song_key: "G", lyrics: "um", slides: [{ text: "um" }, { text: "dois", chorded: "[G]dois" }] }] },
        { name: "b.txt", format: "texto", rows: [{ title: "Velha", lyrics: "já tem", slides: [{ text: "já tem" }] }] },
        { name: "c.txt", format: "texto", rows: [{ title: "Nova", lyrics: "um", slides: [] }] },
        { name: "x.pro", error: "do ProPresenter 7, que o KERYX ainda não lê" },
        { name: "vazio.txt", format: "texto", rows: [] },
    ];
    const { items, counts } = importPlan(files, [{ id: "1", title: "VELHA", lyrics: "Já tem!" }]);
    assert.deepEqual(items.map((it) => it.status), ["ok", "repeated", "repeated", "bad", "bad"]);
    assert.deepEqual(counts, { ok: 1, repeated: 2, bad: 2 });
    assert.equal(importRowMeta(items[0]), "Fulano · Tom G");
    assert.equal(importRowSize(items[0].row), "2 slides · com cifra");
    assert.equal(importRowMeta(items[1]), "parece repetida · já está na biblioteca");
    assert.equal(importRowMeta(items[2]), "parece repetida · já está nesta importação");
    assert.equal(importRowMeta(items[3]), "do ProPresenter 7, que o KERYX ainda não lê");
    assert.equal(importRowMeta(items[4]), "nenhuma letra encontrada");
    // Pular as repetidas (default), one forced in, or none skipped.
    assert.deepEqual(importedItems(items).map((it) => it.key), ["0:0"]);
    assert.deepEqual(importedItems(items, { forced: new Set(["1:0"]) }).map((it) => it.key), ["0:0", "1:0"]);
    assert.equal(importedItems(items, { skip: false }).length, 3);
    assert.equal(importCounts(counts), "1 pronta · 2 repetidas · 2 não deram");
    assert.equal(importSource(files, "Músicas OpenLP"), "5 arquivos de Músicas OpenLP · OpenLyrics, texto");
    assert.equal(importSource(files.slice(0, 1)), "1 arquivo · OpenLyrics");
});

test("LRC (Rodada P12): timed lines read, the offset applied, tags and empty lines out", async () => {
    const { parseLrc } = await import("./songImport.js");
    assert.deepEqual(parseLrc("[ar:Alguém]\n[offset:+500]\n[00:12.50]Primeira linha\n[00:10.00]\n[00:20.00][01:05.25]Refrão\n[1:02:03]x"), [
        { t: 12, text: "Primeira linha" },
        { t: 19.5, text: "Refrão" },
        { t: 64.75, text: "Refrão" },
        { t: 61.53, text: "x" },
    ].sort((a, b) => a.t - b.t));
    assert.deepEqual(parseLrc(""), []);
});

test("lrcMarks: each slide takes its first line's time, in order, a repeated chorus included", async () => {
    const { lrcMarks, songFromText, withTimings } = await import("./songImport.js");
    const song = songFromText("Primeira linha da estrofe\nsegunda linha\n\nRefrão de exemplo, ó Deus\noutra linha do refrão\n\nPonte só aqui\n\nRefrão de exemplo, ó Deus\noutra linha do refrão");
    const lrc = [
        "[00:12.00]Primeira linha da estrofe", "[00:16.00]Segunda linha",
        "[00:20.00]Refrão de exemplo, oh Deus", "[00:24.00]Outra linha do refrão",
        // The recording sings the chorus twice here; the lyrics have it once.
        "[00:28.00]Refrão de exemplo, oh Deus", "[00:32.00]Outra linha do refrão",
        "[00:40.00]Ponte só aqui!",
        "[00:50.00]Refrão de exemplo ó Deus", "[00:54.00]outra linha do refrão",
    ].join("\n");
    const marks = lrcMarks(song.slides, lrc);
    assert.deepEqual(marks, [12, 20, 40, 50]);
    // A first line spelled otherwise: its second line finds it, a line earlier.
    assert.deepEqual(lrcMarks([{ text: "Uma linha bem diferente\nsegunda linha" }], "[00:03.00]Outra coisa\n[00:05.00]segunda linha"), [3]);
    // Not in the recording: unmarked, and the next one is still found.
    assert.deepEqual(lrcMarks([{ text: "não está lá" }, { text: "Ponte só aqui" }], lrc), [null, 40]);
    assert.deepEqual(lrcMarks(song.slides, ""), [null, null, null, null]);
    // As withTimings keeps them: the song's marks, the last to its length.
    assert.deepEqual(withTimings(song.slides, marks, 60).map((s) => [s.start, s.duration]), [[12, 8], [20, 20], [40, 10], [50, 10]]);
});

test("lrcMarks: a chorus the lyrics repeat once more than the recording stays unmarked, the rest keeps its times (DEZ-308)", async () => {
    const { lrcMarks } = await import("./songImport.js");
    const parts = {
        V1: ["Primeira estrofe começa aqui", "com a segunda linha dela"], V2: ["Outra estrofe vem depois", "que também tem duas linhas"],
        V3: ["A terceira estrofe chega", "e termina logo em seguida"], R: ["Este é o refrão do hino", "cantado por toda a igreja"], P: ["A ponte sobe devagar", "até o grande final"],
    };
    const recording = (order) => order.split(" ").flatMap((p, i) => parts[p].map((text, k) => ({ t: 20 * i + 10 * k + 10, text })));
    const bySlide = (order) => order.split(" ").map((p) => ({ text: parts[p].join("\n") }));
    const byLine = (order) => order.split(" ").flatMap((p) => parts[p].map((text) => ({ text })));
    const cases = [
        ["V1 V2 V3 R R P R", "V1 V2 V3 R P R", [10, 30, 50, 70, null, 90, 110]],
        ["V1 R R V2 R P R", "V1 R V2 R P R", [10, 30, null, 50, 70, 90, 110]],
        // The recording repeats more than the lyrics: the first of them, as before.
        ["V1 R P R", "V1 R R P R", [10, 30, 70, 90]],
    ];
    for (const [song, rec, want] of cases) {
        assert.deepEqual(lrcMarks(bySlide(song), recording(rec)), want, song);
        // As Sincronizar asks: one entry per line.
        assert.deepEqual(lrcMarks(byLine(song), recording(rec)), want.flatMap((v) => (v === null ? [null, null] : [v, v + 10])), `${song}, by line`);
    }
});

test("reflowLyrics: 2/4 linhas rewrite the text as the slides read (back 2026-11-10)", () => {
    const lyrics = "[Verso]\num\ndois\ntrês\nquatro\ncinco\n\n[Refrão]\nseis\nsete";
    assert.equal(reflowLyrics(lyrics, 2), "[Verso]\num\ndois\n\ntrês\nquatro\n\ncinco\n\n[Refrão]\nseis\nsete");
    assert.equal(reflowLyrics(lyrics, 4), "[Verso]\num\ndois\ntrês\nquatro\n\ncinco\n\n[Refrão]\nseis\nsete");
    assert.equal(reflowLyrics(lyrics, 0), lyrics, "Estrofe: untouched");
    assert.equal(reflowLyrics("[Instrumental]\n\nsolo um\nsolo dois\nsolo três", 2), "[Instrumental]\n\nsolo um\nsolo dois\n\nsolo três", "a marker alone stays its own block");
    assert.equal(reflowLyrics("", 2), "");
    const done = reflowLyrics(lyrics, 2);
    assert.equal(reflowLyrics(done, 2), done, "stable: reflowing again changes nothing");
    const s1 = slidesFromLyrics(lyrics, { lines: 2 }).map((s) => [s.text, s.label]);
    const s2 = slidesFromLyrics(done, { lines: 2 }).map((s) => [s.text, s.label]);
    assert.deepEqual(s2, s1, "same slides before and after the rewrite");
    assert.equal(reflowLyrics("[G] [D]\num\n[C]dois\ntrês", 2), "[G] [D]\num\n[C]dois\n\ntrês", "a chords-only row rides with the row under it");
});

test("a part with no lyrics alone is a slide with no text (2026-11-11, ministração)", () => {
    const lyrics = "[Refrão]\nEu vou viver\nEm minha vida\n\n[Ministração]\n\n[Refrão]\nEu vou viver\n\nOutra estrofe";
    const slides = slidesFromLyrics(lyrics, { chorded: true });
    assert.deepEqual(slides.map((s) => [s.text, s.label]), [["Eu vou viver\nEm minha vida", "Refrão"], ["", "Ministração"], ["Eu vou viver", "Refrão"], ["Outra estrofe", "Refrão"]]);
    assert.equal(slides[1].chorded, "");
    // The stanza after it carries no label of its.
    assert.deepEqual(slidesFromLyrics("[Instrumental]\n\nletra").map((s) => [s.text, s.label]), [["", "Instrumental"], ["letra", ""]]);
    // Any other name alone keeps naming what follows, as before.
    assert.deepEqual(slidesFromLyrics("[Verso]\n\nletra").map((s) => [s.text, s.label]), [["letra", "Verso"]]);
    // A no-lyrics name WITH lines is an ordinary part.
    assert.deepEqual(slidesFromLyrics("[Solo]\numa linha").map((s) => [s.text, s.label]), [["uma linha", "Solo"]]);
    for (const l of ["Ministração", "ministracao", "Instrumental 2", "Solo", "Interlúdio", "Introdução"]) assert.equal(isNoLyrics(l), true, l);
    for (const l of ["Refrão", "Verso", "Final", "Ponte", ""]) assert.equal(isNoLyrics(l), false, l);
    // It is one line for the marks, so it can be marked like any slide.
    assert.deepEqual(sungLines(lyrics).map((l) => l.text), ["Eu vou viver", "Em minha vida", "", "Eu vou viver", "Outra estrofe"]);
    // 2/4 linhas keep it alone.
    assert.deepEqual(slidesFromLyrics(reflowLyrics(lyrics, 1), { lines: 1 }).map((s) => s.text), ["Eu vou viver", "Em minha vida", "", "Eu vou viver", "Outra estrofe"]);
});

test("songSlidesFor: a song never saved with [Parte] lines reads them (no \"[Refrão]\" on screen)", () => {
    const { slides } = songSlidesFor({ lyrics: "[Refrão]\num\ndois\n\n[Ministração]\n\n[Refrão]\ntrês" });
    assert.deepEqual(slides.map((s) => [s.text, s.label]), [["um\ndois", "Refrão"], ["", "Ministração"], ["três", "Refrão"]]);
    assert.deepEqual(songSlidesFor({ lyrics: "um\ndois\n\ntrês" }).slides.map((s) => s.text), ["um\ndois", "três"], "plain lyrics as before");
});

test("insertParts: a Ministração between slides, the other lines where they were (owner 2026-11-14)", () => {
    const song = "[Verso]\na1\na2\n\nb1\nb2\n\n[Refrão]\nc1\nc2";
    // Between two stanzas: a block of its own; the stanza after it names itself again.
    const between = insertParts(song, [{ before: 2, label: "Ministração" }]);
    assert.equal(between, "[Verso]\na1\na2\n\n[Ministração]\n\n[Verso]\nb1\nb2\n\n[Refrão]\nc1\nc2");
    assert.deepEqual(sungLines(between).map((l) => [l.text, l.label]), [["a1", "Verso"], ["a2", "Verso"], ["", "Ministração"], ["b1", "Verso"], ["b2", "Verso"], ["c1", "Refrão"], ["c2", "Refrão"]]);
    // Before a stanza with its own heading: the heading stays on its stanza.
    assert.equal(insertParts(song, [{ before: 4, label: "Ministração" }]), "[Verso]\na1\na2\n\nb1\nb2\n\n[Ministração]\n\n[Refrão]\nc1\nc2");
    // Inside a stanza: it cuts there.
    const inside = insertParts(song, [{ before: 1, label: "Instrumental" }]);
    assert.deepEqual(sungLines(inside).map((l) => l.text), ["a1", "", "a2", "b1", "b2", "c1", "c2"]);
    assert.equal(sungLines(inside)[2].label, "Verso");
    // At the end, and two at once.
    assert.deepEqual(sungLines(insertParts(song, [{ before: 6, label: "Solo" }])).map((l) => l.text), ["a1", "a2", "b1", "b2", "c1", "c2", ""]);
    assert.deepEqual(sungLines(insertParts(song, [{ before: 4, label: "Ministração" }, { before: 6, label: "Interlúdio" }])).map((l) => l.label), ["Verso", "Verso", "Verso", "Verso", "Ministração", "Refrão", "Refrão", "Interlúdio"]);
    // Chords ride with their line; nothing to insert = the same text.
    assert.equal(insertParts("[G]a1\n[D]\nb1", [{ before: 1, label: "Solo" }]), "[G]a1\n\n[Solo]\n\n[D]\nb1");
    assert.equal(insertParts(song, []), song);
});

// Audit DEZ-309: a name with no blank line above it was a sung line.
test("a part's name in the middle of a stanza names what follows; 2 and 4 linhas cut the same slides", () => {
    const L = "Senhor te quero\nQuero ouvir tua voz\n[Refrão]\nEu quero mais\nMuito mais\n[Verso 2]\nOutra";
    assert.deepEqual(slidesFromLyrics(L).map((s) => [s.text, s.label]), [["Senhor te quero\nQuero ouvir tua voz", ""], ["Eu quero mais\nMuito mais", "Refrão"], ["Outra", "Verso 2"]]);
    assert.deepEqual(sungLines(L).map((l) => l.text), ["Senhor te quero", "Quero ouvir tua voz", "Eu quero mais", "Muito mais", "Outra"]);
    for (const n of [1, 2, 4]) {
        assert.deepEqual(sungLines(reflowLyrics(L, n)), sungLines(L), `${n} linhas`);
        assert.deepEqual(slidesFromLyrics(reflowLyrics(L, n), { lines: n }), slidesFromLyrics(L, { lines: n }), `${n} linhas`);
    }
    // The name with its chords or its repeat note is still only a name (DEZ-302).
    assert.deepEqual(slidesFromLyrics("[Intro] G  D/F#  Em  C\n\n[Primeira Parte]\num\n[Refrão] (2x)\ndois").map((s) => [s.text, s.label]), [["um", "Primeira Parte"], ["dois", "Refrão"]]);
});

test("a saved song with a part's name in a slide goes on air without it (DEZ-302)", () => {
    const { slides } = songSlidesFor({ lyrics: "x", slides: [{ text: "Santo", is_chorus: true }, { text: "[Segunda Parte]\nOutra linha", is_chorus: true }, { text: "[Final] G  D" }] });
    assert.deepEqual(slides, [{ text: "Santo", is_chorus: true }, { text: "Outra linha", label: "Segunda Parte" }, { text: "", label: "Final" }]);
    assert.deepEqual(songSlidesFor({ lyrics: "[Intro] G  D\n\n[Verso]\num" }).slides.map((s) => s.text), ["um"]);
});

// Audit DEZ-303: insertParts and reflowLyrics did not see a name under a note.
test("a note above the part's name: inserting and cutting count the same lines", () => {
    const L = "x\ny\n\n// n\n[Refrão]\na\nb\nc\nd\n\n[Verso 2]\nz";
    const texts = (t) => sungLines(t).map((l) => [l.text, l.label]);
    const was = texts(L);
    const got = insertParts(L, [{ before: 6, label: "Ministração" }]);
    assert.deepEqual(texts(got), [...was.slice(0, 6), ["", "Ministração"], ...was.slice(6)]);
    assert.deepEqual(slidesFromLyrics(reflowLyrics("// n\n[Refrão]\na\nb\nc\nd", 2), { lines: 2, chorded: true }), slidesFromLyrics("// n\n[Refrão]\na\nb\nc\nd", { lines: 2, chorded: true }));
    // Before the stanza: its note and its name stay on it.
    assert.equal(insertParts(L, [{ before: 2, label: "Solo" }]), "x\ny\n\n[Solo]\n\n// n\n[Refrão]\na\nb\nc\nd\n\n[Verso 2]\nz");
    assert.equal(insertParts("a\n\n// suave\n\nb", [{ before: 1, label: "Solo" }]), "a\n\n[Solo]\n\n// suave\n\nb", "a note alone above the stanza too");
});

test("any lyrics: a part inserted anywhere moves no other line and no other name", () => {
    let seed = 11;
    const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return (seed >> 8) % n; };
    const rows = [() => `linha ${rnd(90)}`, () => `linha ${rnd(90)}`, () => `[G]linha [D]${rnd(90)}`, () => "// nota", () => `linha ${rnd(90)} // 2x`, () => "", () => "", () => "[Refrão]", () => `[Verso ${rnd(3)}]`, () => "[Solo]", () => "[Refrão] (2x)", () => "[G] [D]", () => "[Intro] G  D"];
    for (let i = 0; i < 1500; i += 1) {
        const L = Array.from({ length: 1 + rnd(14) }, () => rows[rnd(rows.length)]()).join("\n");
        const was = sungLines(L);
        const at = rnd(was.length + 1);
        const got = sungLines(insertParts(L, [{ before: at, label: "Ministração" }]));
        assert.deepEqual(got, [...was.slice(0, at), { text: "", label: "Ministração" }, ...was.slice(at)], JSON.stringify([L, at]));
        for (const n of [1, 2, 4]) assert.deepEqual(slidesFromLyrics(reflowLyrics(L, n), { lines: n }), slidesFromLyrics(L, { lines: n }), JSON.stringify([L, n]));
    }
});

// Musicians' notes (owner 2026-11-26): "// suave" rides only in the chorded
// twin, where it was written; the projector's text never has it.
test("notes: in the twin where written, never in the text", () => {
    const lyrics = "[Verso]\nPai, me diz\n\n// suave\nTua presença, teu poder\nRompe cadeias // 2x\n\n[Instrumental]\n// só teclado\n\nToma o meu coração\n// segura\n\nFim aqui\n// rall.";
    const slides = slidesFromLyrics(lyrics, { chorded: true });
    assert.deepEqual(slides.map((s) => s.text), ["Pai, me diz", "Tua presença, teu poder\nRompe cadeias", "", "Toma o meu coração", "Fim aqui"]);
    // A block of its own goes on the next stanza's first row; after a row it stays there.
    assert.equal(slides[1].chorded, "// suave\nTua presença, teu poder\nRompe cadeias // 2x");
    assert.equal(slides[1].label, "Verso");
    // A part with no lyrics keeps its note; a note at a stanza's end goes under its last row.
    assert.equal(slides[2].label, "Instrumental");
    assert.equal(slides[2].chorded, "// só teclado");
    assert.equal(slides[3].chorded, "Toma o meu coração\n// segura");
    assert.equal(slides[4].chorded, "Fim aqui\n// rall.");
    // Cut in lines: the note goes with the row after it.
    const two = slidesFromLyrics("a1\n// forte\na2\na3", { lines: 1, chorded: true });
    assert.deepEqual(two.map((s) => s.chorded), ["a1", "// forte\na2", "a3"]);
    // Sung lines (the marks) never count a note; a link is not one.
    assert.deepEqual(sungLines("// suave\nx\ny // 2x").map((l) => l.text), ["x", "y"]);
    assert.equal(slidesFromLyrics("veja https://x.org")[0].text, "veja https://x.org");
});

test("notes: songSlidesFor sends the twins; reflow and insertParts keep the note with its row", () => {
    const { slides, chordedSlides } = songSlidesFor({ lyrics: "// suave\nTua presença\n\nRompe cadeias" });
    assert.deepEqual(slides.map((s) => s.text), ["Tua presença", "Rompe cadeias"]);
    assert.deepEqual(chordedSlides, ["// suave\nTua presença", "Rompe cadeias"]);
    // Saved slides with a stale text still go out without the note.
    assert.equal(songSlidesFor({ slides: [{ text: "a // 2x" }] }).slides[0].text, "a");
    assert.equal(reflowLyrics("a\n// suave\nb\nc", 1), "a\n\n// suave\nb\n\nc");
    assert.equal(insertParts("a\n// suave\nb", [{ before: 1, label: "Solo" }]), "a\n\n[Solo]\n\n// suave\nb");
});

// "Só as letras" of an older KERYX named the playback by the other computer's
// address: the song waited for a file that is not here (DEZ-089).
test("a playback that is not on this computer does not come with the song", () => {
    const song = { title: "Hino", lyrics: "um", playback_mode: "sound", start_at: "3", end_at: "200", end_fade: "3", line_starts: [12], slides: [{ text: "um", start: 12 }] };
    for (const url of ["http://127.0.0.1:7700/media/play.mp3", "http://localhost:7701/media/play.mp3", "keryx-media://play.mp3"]) {
        assert.equal(playbackName(url), "play.mp3", url);
        // Its marks stay: they wait for a playback, as when one is taken off.
        assert.deepEqual(playbackHere({ ...song, audio_url: url }, () => false), { title: "Hino", lyrics: "um", line_starts: [12], slides: [{ text: "um", start: 12 }] });
        assert.deepEqual(playbackHere({ ...song, audio_url: url }, (name) => name === "play.mp3"), { ...song, audio_url: "keryx-media://play.mp3" }, "a church's own file: nothing is lost");
    }
    for (const url of ["https://youtu.be/abc", "https://site.org/media/a.mp3", "http://127.0.0.1:7700/media/bundled/a.webp", "", undefined, 5]) {
        assert.equal(playbackName(url), null, String(url));
        const row = { ...song, audio_url: url };
        assert.equal(playbackHere(row, () => false), row);
    }
});

test("an old save with a name inside a stanza and no chorded twins still gives the Palco its chords", () => {
    const lyrics = "[G]Quao grande\n[D]Cantarei\n[Refrão]\n[Em]E todos\n\n[C]Com esplendor";
    const slides = [{ text: "Quao grande\nCantarei\n[Refrão]\nE todos" }, { text: "Com esplendor" }];
    const air = songSlidesFor({ lyrics, slides });
    assert.deepEqual(air.slides.map((s) => s.text), ["Quao grande\nCantarei\nE todos", "Com esplendor"]);
    assert.deepEqual(air.chordedSlides, ["[G]Quao grande\n[D]Cantarei\n[Em]E todos", "[C]Com esplendor"]);
});

// Owner 2026-12-22, mark 23 = A (DEZ-312): //X// is sung; what became a note is said.
test("a row between // is sung wherever the lyrics come from, and the import says how many rows became notes", () => {
    const raw = "Santo, santo\n//Santo é o Senhor//\nCantarei // forte\n\n//: Aleluia ://\n\n// suave\nGlória\n//Deus poderoso\nreinará//";
    const row = songFromText(raw, { title: "Hino" });
    assert.deepEqual(row.slides.map((s) => s.text), ["Santo, santo\nSanto é o Senhor\nCantarei", "Aleluia", "Glória\nreinará"]);
    assert.ok(row.lyrics.includes("//Santo é o Senhor//"), "the lyrics keep the marks: they say it is sung twice");
    assert.deepEqual(sungLines(raw).length, 6);
    const holyrics = JSON.stringify([{ title: "Hino", lyrics: { paragraphs: [{ number: 1, text: "//Santo é o Senhor//\nCantarei", description: "" }] } }]);
    assert.deepEqual(songsFromFile("h.json", holyrics)[0].slides.map((s) => s.text), ["Santo é o Senhor\nCantarei"]);
    // "// suave" and "//Deus poderoso", which no // closes on its row: two.
    assert.equal(noteRows(raw), 2);
    assert.equal(noteRows("//Santo// 2x\nCantarei // forte\n//\n"), 0, "a sung row with a note is still a row");
    assert.equal(noteRows("Cantarei //de todo o coração//\nSanto //é o Senhor// 2x\nhttps://x.org/a//b"), 2, "a repeat in the middle of a row loses its words too");
    assert.deepEqual([noteRowsSay(0), noteRowsSay(1), noteRowsSay(2)], ["", "1 linha virou anotação", "2 linhas viraram anotação"]);
    const kept = { title: "Outra", lyrics: "// suave\num", slides: [] };
    const { items } = importPlan([{ name: "a.txt", format: "texto", rows: [{ ...row, artist: "Fulano" }, { title: "Sem", lyrics: "um", slides: [] }] }, { name: "k.json", format: "KERYX", rows: [kept] }]);
    assert.equal(importRowMeta(items[0]), "2 linhas viraram anotação · Fulano", "first: a long artist never cuts it");
    assert.deepEqual(items.map((it) => it.notes || 0), [2, 0, 0], "KERYX's own export: they were notes already");
    assert.equal("notes" in items[0].row, false, "never into the library");
    assert.equal(importSummary({ made: 2, notes: 2 }), "2 músicas importadas · 2 linhas viraram anotação.");
    assert.equal(importSummary({ repeated: 1, notes: 0 }), "1 já estava na biblioteca e ficou de fora.");
});
