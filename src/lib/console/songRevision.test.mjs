// node --test src/lib/console/songRevision.test.mjs   (npm test)
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { songRevision, songWrite, saveSongOver } from "./songRevision.js";

const require = createRequire(import.meta.url);
const { createStore } = require("../../../electron/db/store.cjs");
const schema = require("../../../electron/db/schema.json");

// The real store, and an editor over it: what SongEditor.save does.
const open = () => {
    const store = createStore({ file: ":memory:", schema, log: () => {} });
    const song = store.call("Song", "create", [{ title: "Hino", lyrics: "Um\nDois", slides: [{ text: "Um\nDois", start: 4 }], line_starts: [4, null], part_themes: {}, is_favorite: true }]);
    const row = store.call("Song", "get", [song.id]);
    const get = () => store.call("Song", "get", [song.id]);
    const asked = [];
    const save = (draft, { yes = true, before = null } = {}) => saveSongOver({
        opened: songRevision(row),
        read: async () => get(),
        changes: (fresh) => { before?.(); return [{ entity: "Song", id: song.id, stamp: fresh.updated_date, patch: songWrite({ ...row, ...draft }, row.is_favorite) }]; },
        write: async (rows) => store.call("Media", "saveTimeline", [rows]),
        overwrite: async (fresh) => { asked.push(fresh.lyrics); return yes; },
    });
    return { store, row, get, asked, save, played: (n) => store.call("Song", "update", [song.id, { play_count: n, last_played_at: new Date().toISOString() }]) };
};
// Two writes in one millisecond would have the same updated_date.
const later = () => { for (const t = Date.now(); Date.now() === t;) { /* the next millisecond */ } };

test("a song sent on air while it was being edited still saves, and keeps its count (DEZ-130)", async () => {
    const it = open();
    later();
    it.played(7);
    const saved = await it.save({ lyrics: "Um\nDois\nTrês" });
    assert.equal(saved[0].data.lyrics, "Um\nDois\nTrês");
    assert.equal(it.get().play_count, 7, "the count of the send is not taken back");
    assert.ok(it.get().last_played_at);
    assert.deepEqual(it.asked, [], "nobody asks for a counter");
});

test("the star toggled in the Biblioteca is not another song, and stays", async () => {
    const it = open();
    later();
    it.store.call("Song", "update", [it.row.id, { is_favorite: false }]);
    await it.save({ title: "Hino novo" });
    assert.equal(it.get().title, "Hino novo");
    assert.equal(it.get().is_favorite, false);
    assert.deepEqual(it.asked, []);
    // Changed in this editor, it goes.
    assert.equal(songWrite({ is_favorite: true }, false).is_favorite, true);
    assert.equal("is_favorite" in songWrite({ is_favorite: true }, true), false);
    assert.equal(songWrite({ is_favorite: true }).is_favorite, true, "a new song keeps its own");
});

test("a song saved elsewhere asks first: no writes nothing, yes writes over it", async () => {
    const no = open();
    later();
    no.store.call("Song", "update", [no.row.id, { lyrics: "De outro computador" }]);
    assert.equal(await no.save({ lyrics: "Daqui" }, { yes: false }), null);
    assert.equal(no.get().lyrics, "De outro computador");
    assert.deepEqual(no.asked, ["De outro computador"]);
    await no.save({ lyrics: "Daqui" });
    assert.equal(no.get().lyrics, "Daqui");
});

test("a play written between the read and the write is tried once more; anything else is thrown", async () => {
    const it = open();
    let n = 0;
    await it.save({ lyrics: "Daqui" }, { before: () => { if (n++ === 0) { later(); it.played(3); } } });
    assert.equal(n, 2);
    assert.equal(it.get().lyrics, "Daqui");
    assert.equal(it.get().play_count, 3);
    assert.deepEqual(it.asked, []);
    // Every time: the store's refusal is said, never a loop.
    n = 0;
    await assert.rejects(it.save({ lyrics: "x" }, { before: () => { n++; later(); it.played(n); } }), { status: 409 });
    assert.equal(n, 2);
    await assert.rejects(saveSongOver({ opened: "", read: async () => null, changes: () => [], write: async () => { throw new Error("disco cheio"); } }), /disco cheio/);
});

test("a song deleted elsewhere is saved as a new one, or the draft stays (DEZ-442)", async () => {
    const it = open();
    const asked = [];
    it.store.call("Song", "delete", [it.row.id]);
    const get = async () => it.get();
    const save = (yes, extra = {}) => saveSongOver({
        opened: songRevision(it.row), read: get,
        changes: async (fresh) => [{ entity: "Song", id: fresh ? it.row.id : null, stamp: fresh?.updated_date, patch: songWrite({ ...it.row, lyrics: "Daqui" }, fresh ? it.row.is_favorite : undefined) }],
        write: async (rows) => it.store.call("Media", "saveTimeline", [rows]),
        overwrite: () => assert.fail("nothing to write over"),
        recreate: async () => { asked.push(yes); return yes; },
        ...extra,
    });
    assert.equal(await save(false), null);
    assert.deepEqual(it.store.call("Song", "list", []), []);
    const [{ data }] = await save(true);
    assert.notEqual(data.id, it.row.id);
    assert.deepEqual([data.title, data.lyrics, data.is_favorite], ["Hino", "Daqui", true]);
    assert.deepEqual(asked, [false, true]);
    // A page that cannot make it new only says the store's refusal.
    await assert.rejects(save(true, { recreate: undefined }), { status: 404 });
    // `changes` answering no: nothing written.
    assert.equal(await saveSongOver({ opened: "", read: async () => null, changes: async () => null, write: () => assert.fail("written") }), null);
});

test("songRevision: the same for two reads and for blanks, another for any content", () => {
    const { row, get } = open();
    assert.notEqual(row.slides, get().slides, "two reads, two objects");
    assert.equal(songRevision(row), songRevision(get()));
    assert.equal(songRevision({ ...row, updated_date: "x", play_count: 9, last_played_at: "y", is_favorite: false }), songRevision(row));
    assert.equal(songRevision({ ...row, chords: "" }), songRevision({ ...row, chords: null }));
    for (const patch of [{ lyrics: "Um" }, { slides: [{ text: "Um\nDois", start: 5 }] }, { line_starts: [5, null] }, { end_at: "9" }, { follow_mode: "time" }]) {
        assert.notEqual(songRevision({ ...row, ...patch }), songRevision(row), JSON.stringify(patch));
    }
    assert.equal(songRevision(null), "");
});
