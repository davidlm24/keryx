import test from "node:test";
import assert from "node:assert/strict";
import { createAirRebuilder, needsPair, rebuildEditions } from "./airRebuild.js";

const ref = { book: "João", chapter: 3, version: "NTLH", how: "2", wholeChapter: true };
const content = (over = {}) => ({ kind: "bible", startedAt: 1000, index: 1, ref, slides: [{ text: "1 a", label: "v. 1" }, { text: "2 b", label: "v. 2" }, { text: "3 c", label: "v. 3" }, { text: "4 d", label: "v. 4" }], ...over });
const prefs = { bible_version: "NVI", bible_version_2: "", bible_verses_per_slide: "2", bible_pair: "side" };
const tick = () => new Promise((ok) => setImmediate(ok));

// A Bíblia read by hand: each chapter asked for waits for its answer.
function rig({ on = content(), church = prefs } = {}) {
    const asked = [];
    const put = [], said = [];
    const st = { on, locked: false, prefs: { ...church } };
    const rebuild = createAirRebuilder({
        onAir: () => st.on, prefs: () => st.prefs, locked: () => st.locked,
        read: (version, book, chapter) => new Promise((ok, no) => asked.push({ version, book, chapter, ok: (v = version) => ok({ version: v, verses: [{ number: 1, text: version }] }), no: (m) => no(new Error(m)) })),
        put: async (now, x) => { put.push({ index: now.index, version: x.version, version2: x.pair?.version || null, how: x.how, place: x.place }); },
        say: (m) => said.push(m),
    });
    return { rebuild, asked, put, said, st };
}

test("only the version select changes the edition on air", () => {
    const t = { version: "NTLH" };
    assert.deepEqual(rebuildEditions(t, prefs, { bible_verses_per_slide: "1" }), { version: "NTLH", version2: "", how: "1", place: "side" }, "1/2/3/Auto keeps it");
    assert.deepEqual(rebuildEditions(t, prefs, { bible_version_2: "ARA" }), { version: "NTLH", version2: "ARA", how: "2", place: "side" }, "so does the 2ª versão");
    assert.equal(rebuildEditions(t, prefs, { bible_version: "ACF" }).version, "ACF");
    assert.equal(rebuildEditions(t, prefs, { bible_version_2: "NTLH" }).version2, "", "the edition on air is not a second one");
    assert.equal(rebuildEditions(t, { ...prefs, bible_pair: "stack" }, {}).place, "stack");
});

test("sent from Comparar in the NTLH, 1 a slide rebuilds the NTLH", async () => {
    const r = rig();
    const done = r.rebuild({ bible_verses_per_slide: "1" });
    assert.equal(r.asked[0].version, "NTLH");
    r.asked[0].ok();
    await done;
    assert.deepEqual(r.put, [{ index: 1, version: "NTLH", version2: null, how: "1", place: "side" }]);
    // It cannot be read now: what is on air stays, never another edition's text.
    const again = r.rebuild({ bible_verses_per_slide: "3" });
    r.asked[1].ok("NVI");
    await again;
    assert.equal(r.put.length, 1);
    assert.match(r.said[0], /A NTLH não pôde ser lida agora/);
});

test("the last change asked for wins, whatever arrives last", async () => {
    const r = rig();
    const slow = r.rebuild({ bible_version: "NAA" });
    const fast = r.rebuild({ bible_version: "NVI" });
    r.asked[1].ok();
    await fast;
    r.asked[0].ok();
    await slow;
    assert.deepEqual(r.put.map((x) => x.version), ["NVI"], "the late NAA is dropped");
    const late = r.rebuild({ bible_version: "NAA" });
    const now = r.rebuild({ bible_version: "ACF" });
    r.asked[3].ok();
    await now;
    r.asked[2].no("A NAA não carregou da internet.");
    await late;
    assert.deepEqual(r.said, [], "its error too");
});

test("the slide moved while the chapter was read: rebuilt from where it is now", async () => {
    const r = rig();
    const done = r.rebuild({ bible_version: "NAA" });
    r.st.on = content({ index: 3 });
    r.asked[0].ok();
    await done;
    assert.equal(r.put[0].index, 3);
});

test("a version still being read is not lost to a quick 1/2/3 or 2ª versão", async () => {
    const r = rig();
    const first = r.rebuild({ bible_version: "NAA" });
    const second = r.rebuild({ bible_verses_per_slide: "1" });
    const third = r.rebuild({ bible_version_2: "ARA" });
    assert.deepEqual(r.asked.map((a) => a.version), ["NAA", "NAA", "NAA"]);
    r.asked[2].ok();
    await tick();
    r.asked[3].ok();
    await third;
    r.asked[0].ok(); r.asked[1].ok();
    await Promise.all([first, second]);
    assert.deepEqual(r.put, [{ index: 1, version: "NAA", version2: "ARA", how: "1", place: "side" }]);
    // Landed: the next change starts from what is on air and saved.
    r.st.on = content({ ref: { ...ref, version: "NAA" } });
    const next = r.rebuild({ bible_verses_per_slide: "3" });
    r.asked[4].ok();
    await next;
    assert.deepEqual(r.put[1], { index: 1, version: "NAA", version2: null, how: "3", place: "side" });
});

test("something else on air, or the screens locked meanwhile: left alone", async () => {
    const r = rig();
    const done = r.rebuild({ bible_version: "NAA" });
    r.st.on = content({ startedAt: 2000 });
    r.asked[0].ok();
    await done;
    assert.equal(r.put.length, 0, "a newer send");
    // Its change is not carried to the new passage.
    const next = r.rebuild({ bible_verses_per_slide: "1" });
    assert.equal(r.asked[1].version, "NTLH");
    r.st.locked = true;
    r.asked[1].ok();
    await next;
    assert.equal(r.put.length, 0, "locked");
    r.st.on = null;
    await r.rebuild({ bible_version: "NAA" });
    assert.equal(r.asked.length, 2, "nothing of the Bíblia on air: nothing read");
});

test("a chapter that cannot be read says why; a 2ª versão that cannot is left out", async () => {
    const r = rig({ church: { ...prefs, bible_version_2: "ARA" } });
    const bad = r.rebuild({ bible_version: "NAA" });
    r.asked[0].no("A NAA não carregou da internet.");
    await bad;
    assert.deepEqual(r.said, ["A NAA não carregou da internet."]);
    const half = r.rebuild({ bible_verses_per_slide: "1" });
    r.asked[1].ok();
    await tick();
    r.asked[2].no("sem internet");
    await half;
    assert.deepEqual(r.put, [{ index: 1, version: "NTLH", version2: null, how: "1", place: "side" }]);
});

test("needsPair: sent while the 2ª versão was still being read", () => {
    const q = { book: "João", chapter: 3, version2: "ARA", since: 900, came: 1500 };
    assert.equal(needsPair(content(), q), true);
    assert.equal(needsPair(content({ startedAt: 800 }), q), false, "on air before the chapter was opened: nothing asked for it");
    assert.equal(needsPair(content({ startedAt: 1600 }), q), true, "sent before the text came, on air just after");
    assert.equal(needsPair(content({ startedAt: 60000 }), q), false, "put back later as it was (Voltar ao anterior)");
    assert.equal(needsPair(content(), { ...q, came: 0, since: 100 }), true);
    assert.equal(needsPair(content({ startedAt: 5000 }), { ...q, came: 0 }), false, "the text is being read again: it was already there when this went out");
    assert.equal(needsPair(content({ ref: { ...ref, version2: "ARA" } }), q), false, "it has one");
    assert.equal(needsPair(content({ ref: { ...ref, chapter: 4 } }), q), false);
    assert.equal(needsPair(content({ ref: { ...ref, version: "ARA" } }), q), false, "never the same edition twice");
    assert.equal(needsPair(content({ ref: { reference: "João 3:16", passageId: "p" } }), q), false, "a Setlist passage keeps its slides");
    assert.equal(needsPair(null, q), false);
});
