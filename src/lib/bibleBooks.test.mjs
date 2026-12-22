import test from "node:test";
import assert from "node:assert/strict";
import { bibleBooks, findBook, parseReference, formatReference, editionPlan, readByPlan, BIBLE_VERSIONS, bookNumber, renamedVersion } from "./bibleBooks.js";
import { editionList, editionCredit, missingTestament, ownEdition, installedFor } from "./bibleEditions.js";

const ref = (book, chapter, verseStart = null, verseEnd = verseStart) => ({ book, chapter, verseStart, verseEnd });

test("the book table has 66 books and every chapter has verses", () => {
    assert.equal(bibleBooks.length, 66);
    for (const b of bibleBooks) {
        assert.equal(b.verses.length, b.chapters, b.name);
        assert.ok(b.verses.every((n) => n > 0), b.name);
    }
    assert.equal(bibleBooks.find((b) => b.name === "Levítico").verses[22], 44, "Lv 23 has 44 verses");
});

test("findBook: names, short forms, accents optional, unique prefixes", () => {
    assert.equal(findBook("João").name, "João");
    assert.equal(findBook("joao").name, "João");
    assert.equal(findBook("Jo").name, "João", "Jo is João");
    assert.equal(findBook("Jó").name, "Jó", "Jó is Jó");
    assert.equal(findBook("1co").name, "1 Coríntios");
    assert.equal(findBook("1 Co").name, "1 Coríntios");
    assert.equal(findBook("1 coríntios").name, "1 Coríntios");
    assert.equal(findBook("gen").name, "Gênesis");
    assert.equal(findBook("salmo").name, "Salmos");
    assert.equal(findBook("Cantares").name, "Cânticos");
    assert.equal(findBook("fil"), null, "Filipenses or Filemom: ambiguous");
    assert.equal(findBook("xyz"), null);
    assert.equal(findBook(""), null);
});

test("parseReference: verses, ranges, whole chapters, separators", () => {
    assert.deepEqual(parseReference("João 3:16"), ref("João", 3, 16));
    assert.deepEqual(parseReference("jo 3.16-18"), ref("João", 3, 16, 18));
    assert.deepEqual(parseReference("Jo3:16"), ref("João", 3, 16));
    assert.deepEqual(parseReference("1Co 13:4-7"), ref("1 Coríntios", 13, 4, 7));
    assert.deepEqual(parseReference("Sl 23"), ref("Salmos", 23));
    assert.deepEqual(parseReference("Sl 119:105"), ref("Salmos", 119, 105));
    assert.deepEqual(parseReference("Lv 23:44"), ref("Levítico", 23, 44));
    assert.deepEqual(parseReference("Rm 8:28–30"), ref("Romanos", 8, 28, 30), "en dash");
});

test("parseReference: out-of-range input is rejected, a long range is trimmed", () => {
    assert.equal(parseReference("Apocalipse 23"), null);
    assert.equal(parseReference("João 3:99"), null);
    assert.equal(parseReference("João 3:5-2"), null);
    assert.equal(parseReference("Filemom 1:30"), null);
    assert.equal(parseReference("João"), null);
    assert.equal(parseReference(""), null);
    assert.deepEqual(parseReference("João 3:35-99"), ref("João", 3, 35, 36));
});

test("formatReference", () => {
    assert.equal(formatReference(ref("João", 3, 16)), "João 3:16");
    assert.equal(formatReference(ref("João", 3, 16, 18)), "João 3:16-18");
    assert.equal(formatReference(ref("Salmos", 23)), "Salmos 23");
});

test("editions: installed here, else online with the installed one as fallback", () => {
    // ARA with NVI installed: ARA from the internet, NVI when it fails.
    assert.deepEqual(editionPlan("ARA", ["NVI"]), { use: "ARA", online: true, fallback: "NVI" });
    // The chosen edition installed: read here, no fallback needed.
    assert.deepEqual(editionPlan("NVI", ["NVI", "ACF"]), { use: "NVI", online: false, fallback: null });
    // ACF chosen but only NVI installed: ACF online (bolls.life's ACF11), NVI if it fails.
    assert.deepEqual(editionPlan("ACF", ["NVI"]), { use: "ACF", online: true, fallback: "NVI" });
    // Nothing installed: online, and nothing to fall back to.
    assert.deepEqual(editionPlan("ARA", []), { use: "ARA", online: true, fallback: null });
    // NVI and AA have no online source (bolls.life does not carry them):
    // not installed, the installed one is used.
    assert.deepEqual(editionPlan("NVI", ["ACF"]), { use: "ACF", online: false, fallback: null });
    assert.deepEqual(editionPlan("AA", ["NVI"]), { use: "NVI", online: false, fallback: null });
    assert.deepEqual(editionPlan("AA", []), { use: "AA", online: true, fallback: null });
    // The King James Fiel 1611 left the list: a saved BKJ1611 is the KJA.
    assert.deepEqual(editionPlan("BKJ1611", ["NVI"]), { use: "KJA", online: true, fallback: "NVI" });
    assert.deepEqual(editionPlan("BKJ1611", ["KJA"]), { use: "KJA", online: false, fallback: null });
});

test("editions: every one installs; the online codes are bolls.life's; book numbers 1-66", () => {
    assert.deepEqual(BIBLE_VERSIONS.map((v) => v.id), ["NVI", "ACF", "AA", "ARA", "ARC", "NAA", "NTLH", "KJA", "BLIVRE", "NBV", "BPM", "BLT"]);
    // The eight of before keep their group; the four of eBible.org are open, with their licence.
    assert.deepEqual(BIBLE_VERSIONS.filter((v) => v.group === "publisher").map((v) => v.id), ["NVI", "ACF", "AA", "ARA", "ARC", "NAA", "NTLH", "KJA"]);
    assert.ok(BIBLE_VERSIONS.filter((v) => v.group === "open").every((v) => v.license && v.chip && !v.online));
    assert.deepEqual(BIBLE_VERSIONS.filter((v) => v.nt).map((v) => v.id), ["BLT"]);
    assert.ok(BIBLE_VERSIONS.every((v) => v.install === true));
    assert.deepEqual(BIBLE_VERSIONS.filter((v) => v.online).map((v) => v.online), ["ACF11", "ARA", "ARC09", "NAA", "NTLH", "KJA"]);
    // bolls.life's NVIPT is a refusal notice, never the text.
    assert.ok(!BIBLE_VERSIONS.some((v) => /NVI/.test(v.online || "")));
    assert.equal(bookNumber("Gênesis"), 1);
    assert.equal(bookNumber("João"), 43);
    assert.equal(bookNumber("Apocalipse"), 66);
    assert.equal(bookNumber("Tobias"), null);
    assert.equal(renamedVersion("BKJ1611"), "KJA");
    assert.equal(renamedVersion("NVI"), "NVI");
});

test("a chapter that cannot be fetched comes from the installed edition, and says which failed", async () => {
    const offline = async (edition) => { if (edition === "ARA") throw new Error("sem internet"); return { verses: [{ number: 16, text: "NVI" }], source: "local" }; };
    const r = await readByPlan(editionPlan("ARA", ["NVI"]), offline);
    assert.deepEqual([r.version, r.fellBack, r.source], ["NVI", "ARA", "local"]);
    // Online works: ARA itself, nothing fell back.
    const ok = await readByPlan(editionPlan("ARA", ["NVI"]), async () => ({ verses: [], source: "online" }));
    assert.deepEqual([ok.version, ok.fellBack], ["ARA", null]);
    // Nothing to fall back to: the error stands.
    await assert.rejects(readByPlan(editionPlan("ARA", []), offline), /sem internet/);
});

test("an edition of the church's own is read installed only, and the open ones too", () => {
    // Installed here: read here.
    assert.deepEqual(editionPlan("BKJ", ["NVI", "BKJ"]), { use: "BKJ", online: false, fallback: null });
    // Not on this computer (another one installed it): never online, the first installed instead.
    assert.deepEqual(editionPlan("BKJ", ["NVI"]), { use: "NVI", online: false, fallback: null });
    assert.deepEqual(editionPlan("BKJ", []), { use: "BKJ", online: true, fallback: null });
    // eBible.org has no chapter endpoint: an open edition not installed gives way too.
    assert.deepEqual(editionPlan("NBV", ["ACF"]), { use: "ACF", online: false, fallback: null });
});

test("editionList: the list, then the church's own; credit only for the open ones", () => {
    const own = [{ id: "r1", sigla: "BKJ", name: "Bíblia King James Fiel 1611", testament: "all", format: "MySword", file_name: "bkj.bbl.mybible" }, { id: "r2", sigla: "NVI", name: "cópia" }];
    const list = editionList(own);
    assert.equal(list.length, BIBLE_VERSIONS.length + 1, "an own row never shadows the list");
    assert.deepEqual(list.at(-1), ownEdition(own[0]));
    assert.equal(list.at(-1).group, "own");
    assert.equal(editionCredit(BIBLE_VERSIONS.find((v) => v.id === "NBV")), "Nova Bíblia Viva 2007 · Biblica, Inc. · CC BY-SA 4.0 · eBible.org");
    assert.equal(editionCredit(BIBLE_VERSIONS.find((v) => v.id === "BPM")), "Bíblia Portuguesa Mundial · Domínio público · eBible.org");
    assert.equal(editionCredit(BIBLE_VERSIONS.find((v) => v.id === "NVI")), null);
});

test("an edition with only the New Testament says so on an Old Testament book", () => {
    const blt = BIBLE_VERSIONS.find((v) => v.id === "BLT");
    assert.match(missingTestament(blt, "Gênesis"), /A BLT tem só o Novo Testamento: Gênesis não está nela/);
    assert.equal(missingTestament(blt, "João"), null);
    assert.equal(missingTestament(BIBLE_VERSIONS[0], "Gênesis"), null);
    const ot = ownEdition({ sigla: "AT", name: "Só AT", testament: "ot" });
    assert.match(missingTestament(ot, "Mateus"), /só o Antigo Testamento/);
    assert.equal(missingTestament(null, "Gênesis"), null);
});

test("falling back, an edition that has the book comes first (DEZ-191)", async () => {
    const editions = editionList([{ sigla: "NT1", testament: "nt" }, { sigla: "AT1", testament: "ot" }]);
    // Each edition as getChapter reads it: online ones fail, a missing testament says so.
    const get = async (v) => {
        const e = editions.find((x) => x.id === v);
        if (["NAA", "ARA"].includes(v)) throw new Error(`A ${v} não carregou da internet.`);
        const half = missingTestament(e, "Salmos");
        if (half) throw new Error(half);
        return { verses: [{ number: 1, text: v }] };
    };
    const read = (wanted, installed, book = "Salmos") => { const here = installedFor(installed, editions, book); return readByPlan(editionPlan(wanted, here), get, here); };
    const a = await read("NAA", ["BLT", "NVI"]);
    assert.deepEqual([a.version, a.fellBack], ["NVI", "NAA"]);
    // Not online nor here: the first one that has the book, no "fell back".
    const b = await read("NVI", ["BLT", "NTLH"]);
    assert.deepEqual([b.version, b.fellBack], ["NTLH", null]);
    assert.equal((await read("NVI", ["NT1", "AT1"])).version, "AT1");
    // The one the operator chose says what it lacks.
    await assert.rejects(read("BLT", ["BLT", "NVI"]), /A BLT tem só o Novo Testamento/);
    // Nothing here has the book: why the chosen one did not come, not the BLT.
    await assert.rejects(read("NAA", ["BLT"]), /A NAA não carregou/);
    // The next one is tried when the first one cannot be read.
    const broken = async (v) => { if (v === "ACF") throw new Error("capítulo falta"); return get(v); };
    assert.equal((await readByPlan(editionPlan("NAA", ["ACF", "NVI"]), broken, ["ACF", "NVI"])).version, "NVI");
    // No book in hand: the whole Bibles first; else the order they came in.
    assert.deepEqual(installedFor(["AT1", "BLT", "NTLH", "NVI"], editions), ["NTLH", "NVI", "AT1", "BLT"]);
    assert.deepEqual(installedFor(["BLT", "NVI"], editions, "João"), ["BLT", "NVI"]);
});

test("references as they are written by hand in Portuguese (DEZ-200)", () => {
    for (const [typed, want] of [
        ["I Co 13:4", ref("1 Coríntios", 13, 4)], ["II Tm 3:16-17", ref("2 Timóteo", 3, 16, 17)], ["III Jo 2", ref("3 João", 1, 2)],
        ["1ª Co 13:4", ref("1 Coríntios", 13, 4)], ["1º coríntios 13", ref("1 Coríntios", 13)], ["1a João 4:8", ref("1 João", 4, 8)], ["2ªTm 1:7", ref("2 Timóteo", 1, 7)],
        ["Fl 4:13", ref("Filipenses", 4, 13)], ["Flp 4:13", ref("Filipenses", 4, 13)], ["Fil 4:13", ref("Filipenses", 4, 13)], ["Fil 1", ref("Filipenses", 1)],
        ["João 3v16", ref("João", 3, 16)], ["João 3 v. 16", ref("João", 3, 16)], ["João 3 versículo 16", ref("João", 3, 16)],
        ["João 3:16 a 18", ref("João", 3, 16, 18)], ["João 3:16 até 18", ref("João", 3, 16, 18)], ["João 3:16—18", ref("João", 3, 16, 18)],
    ]) assert.deepEqual(parseReference(typed), want, typed);
});

test("a verse of a one-chapter book, and a list of verses (FUNC-007)", () => {
    assert.deepEqual(parseReference("Jd 24"), ref("Judas", 1, 24));
    assert.deepEqual(parseReference("Fm 6"), ref("Filemom", 1, 6));
    assert.deepEqual(parseReference("Jd 1"), ref("Judas", 1));
    assert.equal(parseReference("Jd 99"), null);
    const list = parseReference("Rm 8:28,38-39");
    assert.deepEqual(list, { ...ref("Romanos", 8, 28, 39), verses: "28,38-39" });
    assert.equal(formatReference(list), "Romanos 8:28,38-39");
    // The way a favourite of verses picked apart is saved.
    assert.deepEqual(parseReference(formatReference(list)), list);
    assert.equal(formatReference(parseReference("Jo 3:18, 16")), "João 3:16,18");
    // Verses that touch are one range, the title every door gives it.
    assert.deepEqual(parseReference("Jo 3:16,17"), ref("João", 3, 16, 17));
    assert.equal(formatReference(parseReference("Jo 3:16-18,17-20,20")), "João 3:16-20");
    assert.equal(parseReference("Jo 3:16,99"), null);
    assert.equal(parseReference("Jo 3:16,"), null);
    assert.equal(parseReference("Jo 3:16-4:2"), null, "two chapters");
});
