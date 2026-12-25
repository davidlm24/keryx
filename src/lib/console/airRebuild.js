// The Bíblia bar's changes on the passage on air (the version, the 2ª
// versão, 1/2/3/Auto; owner 2026-10-22: they reach the screens at once): its
// chapter is read again — up to 10 s from the internet — and rebuilt in one
// change. Which edition is read, and which answer counts when more than one
// is on its way. Pure but for what is handed in (tested in
// airRebuild.test.mjs); BibleEnv.jsx builds and sends (stageRebuiltOnAir).
import { airPassage } from "./bibleVerses.js";

// What the passage on air (t: airPassage) becomes with this change (patch,
// User fields over the prefs in use). Its first edition stays the one on
// air — sent from Comparar or from a phone it may not be the band's — unless
// the change is the version itself.
export function rebuildEditions(t, prefs, patch) {
    const next = { ...prefs, ...patch };
    const version = patch.bible_version ?? t.version;
    return { version, version2: next.bible_version_2 && next.bible_version_2 !== version ? next.bible_version_2 : "", how: next.bible_verses_per_slide, place: next.bible_pair === "stack" ? "stack" : "side" };
}

// createAirRebuilder(…) -> rebuild(patch).
//   onAir()    the Bíblia content on air now, or null
//   prefs()    the preferences in use now (the versions are this computer's); locked()  the screens' lock
//   read(version, book, chapter) -> { version, verses } (readChapter)
//   put(content, { version, verses, pair, how, place })  builds and sends it,
//              from the content on air at that moment
//   say(text)  why it could not
// Only the last change asked for counts, its error included; changes still
// waiting ride along in it (a version being read, then 1/2/3), until one
// lands or something else goes on air.
export function createAirRebuilder({ onAir, prefs, locked, read, put, say }) {
    let last = 0;
    let waiting = { of: null, patch: {} };
    return async function rebuild(patch = {}) {
        const on = onAir();
        const t = airPassage(on);
        if (!t) return;
        const mine = ++last;
        const asked = { ...(waiting.of === on.startedAt ? waiting.patch : {}), ...patch };
        waiting = { of: on.startedAt, patch: asked };
        const want = rebuildEditions(t, prefs(), asked);
        try {
            const got = await read(want.version, t.book, t.chapter);
            const two = want.version2 && want.version2 !== got.version ? await read(want.version2, t.book, t.chapter).catch(() => null) : null;
            // Something else went on air meanwhile, or the screens locked: leave it.
            const now = onAir();
            if (mine !== last || now?.startedAt !== on.startedAt || locked()) return;
            // Another edition's text never takes its place without being asked for.
            if (!asked.bible_version && got.version !== t.version) say(`A ${t.version} não pôde ser lida agora (sem internet ou não instalada): a passagem no ar ficou como estava.`);
            else await put(now, { version: got.version, verses: got.verses, pair: two?.version === want.version2 ? { version: two.version, verses: two.verses } : null, how: want.how, place: want.place });
        } catch (err) {
            if (mine === last && err?.message) say(err.message);
        } finally {
            if (mine === last) waiting = { of: null, patch: {} };
        }
    };
}

// The passage on air went out while the 2ª versão of its chapter was still
// being read (since, came: when the Bíblia asked for it and got it), so with
// one edition: it is rebuilt once with the text. A send already on its way
// when the text came counts too (SENDING_MS). Anything on air from before is
// left alone — opening a chapter never changes the screens —, and so is what
// goes up later with one edition (Desfazer, Voltar ao anterior).
const SENDING_MS = 2000;
export function needsPair(content, { book, chapter, version2, since, came }) {
    const t = airPassage(content);
    return Boolean(t && t.book === book && t.chapter === Number(chapter) && !content.ref.version2 && t.version !== version2 && content.startedAt >= since && content.startedAt <= came + SENDING_MS);
}
