// Where Bible text comes from, for every component that shows or projects it.
//
//   1. The local database (once a version is installed): instant, offline,
//      exact.
//   2. bolls.life, when online and the edition is there (BIBLE_VERSIONS'
//      `online` code; fetched by the main process, electron/bible.cjs, so
//      the page never talks to the internet itself).
//
// KERYX never asks an AI for scripture. Network screens (no desktop bridge)
// read installed text through the same store, over the church network.

import { keryx } from "@/api/keryxClient";
import { ClientError } from "@/api/errors";
import { BIBLE_VERSIONS, bookNumber, editionPlan, readByPlan } from "@/lib/bibleBooks";
import { editionList, installedFor, missingTestament } from "@/lib/bibleEditions";
import { searchTerms, anchorTerm } from "@/lib/bibleSearch";
import { createChapterCache } from "@/lib/bibleCache";

const onlineCache = createChapterCache(() => localStorage);

const versionInfo = (id) => BIBLE_VERSIONS.find((v) => v.id === id);

// Versions installed on this computer: { NVI: 31105, ... }. Empty on web.
let installedCache = null;
export async function installedVersions({ refresh = false } = {}) {
    if (!keryx.isDesktop) return {};
    if (!installedCache || refresh) {
        const res = await window.keryxDesktop.bible.status();
        installedCache = res.error ? {} : res.data;
        onlineCache.tidy(Object.keys(installedCache));
    }
    return installedCache;
}

// The installed editions in the order to try them: the ones that have this
// book first (no book: the whole Bibles; installedFor).
export async function installedOrder(book = null) {
    return installedFor(Object.keys(await installedVersions()), editionList(await ownEditions()), book);
}

// The edition to read for `wanted` (editionPlan in bibleBooks.js): itself
// when installed or online, else the first installed one.
export async function preferredVersion(wanted) {
    return editionPlan(wanted, await installedOrder()).use;
}

// A chapter in the edition the operator chose: online when it is not
// installed, and from the first installed edition when the internet fails
// (`fellBack` names the edition that could not be read).
// -> { verses, source, version, fellBack }
export async function readChapter(wanted, book, chapter) {
    const here = await installedOrder(book);
    return readByPlan(editionPlan(wanted, here), (edition) => getChapter(edition, book, chapter), here);
}

// What is installed here changed (a download that ended, Configurações, an
// own file, another window): read it again, and whoever shows a chapter too.
const installWatchers = new Set();
export function onInstalledChange(fn) {
    installWatchers.add(fn);
    return () => { installWatchers.delete(fn); };
}
export function forgetInstalledVersions() {
    installedCache = null;
    ownCache = null;
    for (const fn of installWatchers) fn();
}

// The editions the church installed from its own files (BibleEdition rows,
// electron/bible.cjs createOwnInstaller): read once, again after an install.
let ownCache = null;
export async function ownEditions() {
    if (!keryx.isDesktop) return [];
    if (!ownCache) ownCache = keryx.entities.BibleEdition.list("sigla").catch(() => []);
    return ownCache;
}
// One edition of the list or of the church's, by its id (null: unknown).
export async function editionInfo(id) {
    return editionList(await ownEditions()).find((v) => v.id === id) || null;
}

// One chapter from the internet: { verses } or { error } (why it could not
// be read: no internet, the service down…), or null when the edition has no
// online source. What was read before is kept here (bibleCache.js).
async function fetchOnline(version, book, chapter) {
    const cached = onlineCache.read(version, book, chapter);
    if (cached) return { verses: cached };

    const code = versionInfo(version)?.online;
    const number = bookNumber(book);
    // Only the desktop app (and the browser preview) can ask: the request
    // goes through the main process.
    if (!code || !number || !keryx.isDesktop) return null;
    if (!navigator.onLine) return { error: "sem conexão com a internet" };
    try {
        const res = await window.keryxDesktop.bible.onlineChapter(code, number, chapter);
        if (res.error) return { error: res.error.message.replace(/\.$/, "") };
        if (!res.data.length) return { error: "o capítulo não existe nesta edição" };
        onlineCache.save(version, book, chapter, res.data);
        return { verses: res.data };
    } catch (err) {
        return { error: err?.message || "não respondeu" };
    }
}

// { verses: [{ number, text }], source: "local" | "online" }
export async function getChapter(version, book, chapter) {
    const local = await keryx.entities.BibleVerse.filter({ version, book, chapter: Number(chapter) }, "verse");
    if (local.length) return { verses: local.map((v) => ({ number: v.verse, text: v.text })), source: "local" };
    // The BLT, or a church's own New Testament: says so on an Old Testament book.
    const half = missingTestament(await editionInfo(version), book);
    if (half) throw new ClientError(half, 404);

    const online = await fetchOnline(version, book, chapter);
    if (online?.verses) return { verses: online.verses, source: "online" };

    // Every edition installs (Configurações › Bíblia e músicas, or the
    // Bíblia's +); one read from the internet says why it did not come.
    throw new ClientError(
        online?.error
            ? `A ${version} não carregou da internet (${online.error}). Instale-a em Configurações › Bíblia e músicas para usar sem internet.`
            : `A ${version} não está instalada neste computador. Instale-a em Configurações › Bíblia e músicas (ou pelo + da Bíblia).`,
        online?.error ? 503 : 404,
    );
}

// Verses verseStart..verseEnd of a chapter (the whole chapter without them).
export async function getPassage(version, book, chapter, verseStart, verseEnd) {
    const { verses, source } = await getChapter(version, book, chapter);
    if (!verseStart) return { verses, source };
    const end = verseEnd || verseStart;
    const picked = verses.filter((v) => v.number >= verseStart && v.number <= end);
    if (!picked.length) throw new ClientError(`${book} ${chapter}:${verseStart} não existe na ${version}.`, 404);
    return { verses: picked, source };
}

// Verses containing the words, ignoring case and accents, in canonical order:
// [{ book, chapter, verse, text, version }]. Searches `version` when it is
// installed, otherwise the first installed one. On this computer only:
// null on a network screen.
export async function searchVerses(query, version, limit = 20) {
    if (!keryx.isDesktop) return null;
    const q = String(query || "").trim();
    if (q.length < 3) return [];
    const installed = await installedOrder();
    if (!installed.length) {
        throw new ClientError("Nenhuma Bíblia instalada. Instale uma em Configurações › Bíblia e músicas.", 404);
    }
    const target = installed.includes(version) ? version : installed[0];
    const rows = await keryx.entities.BibleVerse.filter({ version: target, text: { $regex: q } }, "id", limit);
    return rows.map((r) => ({ book: r.book, chapter: r.chapter, verse: r.verse, text: r.text, version: target }));
}

// The console's word search: every verse of `version` (or of the first
// installed one) holding all the words and quoted phrases of the query,
// ignoring case and accents, in canonical order (book, chapter, verse), within `books` when given
// (src/lib/bibleSearch.js reads the query). The main process looks, in turns
// (electron/bibleSearch.cjs), and sends back only the verses asked for.
// -> { version, terms, total, verses: [{ book, chapter, verse, text }] }
// On this computer only: null on a network screen.
export async function searchBible(query, version, { books = null, limit = 300 } = {}) {
    if (!keryx.isDesktop) return null;
    const terms = searchTerms(query);
    if (anchorTerm(terms).length < 3) return { version, terms, total: 0, verses: [], short: true };
    const installed = await installedOrder(books?.[0]);
    if (!installed.length) {
        throw new ClientError("Nenhuma Bíblia instalada. Baixe uma em Configurações › Bíblia e músicas para buscar por palavra.", 404);
    }
    const target = installed.includes(version) ? version : installed[0];
    const res = await window.keryxDesktop.bible.search({ version: target, terms, books, limit });
    if (res.error) throw new ClientError(res.error.message, res.error.status);
    return { version: target, terms, ...res.data };
}

export const versesToText = (verses) => verses.map((v) => `${v.number} ${v.text}`).join("\n");
