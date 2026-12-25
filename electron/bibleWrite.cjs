// How an edition's ~31,000 verses get into the store without stopping the
// main process (the audit's DEZ-187): every slide, Esc, Tela preta and the
// phone are answered by main, and one transaction with the whole edition held
// them for seconds, at any moment of a service. Whole or nothing (DEZ-091):
// the edition that works stays until the new one is all here.
//
//   1. The new verses are written in slices, a turn of the event loop between
//      them, under a staging sigla ("~NVI", never a real one): nothing reads
//      them, installedVersions leaves them out.
//   2. `_meta` says the edition is complete (SWAPS). From here on it is
//      installed even if KERYX closes: recoverInstalls finishes it at launch.
//   3. Book by book, the staged verses take the place of the old ones
//      (store.swapRows), and the church's own edition gets its BibleEdition row.
//
// One edition at a time per store; an install cut before step 2 leaves only
// staged rows, which the next launch drops. A disk that refuses is said in the
// store's own words (db/dbErrors.cjs), to the dialog that asked and to the bell.

const { randomUUID } = require("node:crypto");
const { dbProblem, dbMessage } = require("./db/dbErrors.cjs");

const STAGE = "~";
const SLICE = 400;
const DROP_SLICE = 1000;
const SWAPS = "bible_swaps";
const REVS = "bible_revs";
const VERSES = "BibleVerse";

const turn = () => new Promise((resolve) => { setImmediate(resolve); });
const swapsOf = (store) => store.getMeta(SWAPS) || {};
const siglas = new WeakMap(); // store -> installedSiglas, until an edition comes or goes
function setSwap(store, version, swap) {
    const next = { ...swapsOf(store) };
    if (swap) next[version] = swap; else delete next[version];
    // Which install an edition is of: the backup's file of the Bíblias is
    // written again when it changes (backupBibles.cjs).
    if (!swap) store.setMeta(REVS, { ...store.getMeta(REVS), [version]: randomUUID() });
    stamp(store, version);
    store.setMeta(SWAPS, Object.keys(next).length ? next : null);
    siglas.delete(store);
}

// { NVI: 31105, … }: the editions of this computer that are whole. A staged
// one is not one yet, nor is a first install (or an edition going away) while
// its books are still moving.
function installedVersions(store) {
    const swaps = swapsOf(store);
    return Object.fromEntries(Object.entries(store.countBy(VERSES, "version"))
        .filter(([v]) => !v.startsWith(STAGE) && !swaps[v]?.fresh && !swaps[v]?.gone));
}

// Only their siglas, counted once: the sync asks at every pass, and the count
// goes over every verse here (31k an edition). Every edition comes and goes
// through setSwap.
function installedSiglas(store) {
    if (!siglas.has(store)) siglas.set(store, Object.keys(installedVersions(store)));
    return siglas.get(store);
}

// How many times an edition's verses changed here: who keeps a copy of them
// (bibleSearch.cjs) reads it again.
const stamps = new WeakMap();
const stampOf = (store, version) => stamps.get(store)?.get(version) || 0;
function stamp(store, version) {
    if (!stamps.has(store)) stamps.set(store, new Map());
    stamps.get(store).set(version, stampOf(store, version) + 1);
}

const queues = new WeakMap();
function queued(store, work) {
    const run = (queues.get(store) || Promise.resolve()).then(work).catch((err) => {
        if (!dbProblem(err)) throw err;
        const { message, status } = dbMessage(err);
        throw Object.assign(new Error(message, { cause: err }), { status });
    });
    queues.set(store, run.catch(() => {}));
    return run;
}

async function drop(store, version) {
    while (store.dropRows(VERSES, "version", version, { limit: DROP_SLICE })) await turn();
}

// Steps 3 and on, also what a launch goes on with: a book already moved has
// no staged verses left, and one the new file lacks goes.
async function finish(store, version, swap) {
    if (swap.gone) {
        await drop(store, version);
    } else {
        for (const book of swap.old) {
            if (swap.books.includes(book)) continue;
            store.swapRows(VERSES, "version", STAGE + version, version, { book });
            await turn();
        }
        for (const book of swap.books) {
            if (!store.call(VERSES, "filter", [{ version: STAGE + version, book }, "id", 1]).length) continue;
            store.swapRows(VERSES, "version", STAGE + version, version, { book });
            await turn();
        }
        if (swap.edition) {
            const [old] = store.call("BibleEdition", "filter", [{ sigla: version }, "sigla", 1]);
            if (old) store.call("BibleEdition", "update", [old.id, swap.edition]);
            else store.call("BibleEdition", "create", [swap.edition]);
        }
    }
    setSwap(store, version, null);
}

// rows: the edition's BibleVerse rows, whole; edition: the BibleEdition row of
// one of the church's own. -> how many verses came in.
function writeEdition(store, version, rows, edition = null) {
    return queued(store, async () => {
        const pending = swapsOf(store)[version];
        if (pending) await finish(store, version, pending);
        const staged = STAGE + version;
        try {
            await turn(); // after the reader, which holds main for its own while
            await drop(store, staged);
            for (let i = 0; i < rows.length; i += SLICE) {
                store.importRows(VERSES, rows.slice(i, i + SLICE).map((r) => ({ ...r, id: STAGE + r.id, version: staged })));
                await turn();
            }
        } catch (err) {
            await drop(store, staged).catch(() => { /* the next launch drops them */ });
            throw err;
        }
        const old = Object.keys(store.countBy(VERSES, "book", { version }));
        const swap = { fresh: !old.length, old, books: [...new Set(rows.map((r) => r.book))], edition };
        setSwap(store, version, swap);
        await finish(store, version, swap);
        return rows.length;
    });
}

// Excluir…: the edition stops counting at once, its verses go in slices.
// -> how many verses it had.
function removeEdition(store, version) {
    return queued(store, async () => {
        const verses = store.countBy(VERSES, "version")[version] || 0;
        const swap = { gone: true };
        setSwap(store, version, swap);
        for (const r of store.call("BibleEdition", "filter", [{ sigla: version }])) store.call("BibleEdition", "delete", [r.id]);
        await finish(store, version, swap);
        return verses;
    });
}

// At launch: what a closed or crashed KERYX left half-way.
function recoverInstalls(store) {
    return queued(store, async () => {
        for (const [version, swap] of Object.entries(swapsOf(store))) await finish(store, version, swap);
        for (const v of Object.keys(store.countBy(VERSES, "version"))) if (v.startsWith(STAGE)) await drop(store, v);
    });
}

module.exports = { writeEdition, removeEdition, recoverInstalls, installedVersions, installedSiglas, stampOf, SLICE, DROP_SLICE };
