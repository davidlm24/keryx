// node --test src/lib/console/draftRecovery.test.mjs   (npm test)
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DRAFT_DAYS, WRITE_MS, draftPrefix, draftWriter, pickDraft, draftQuestion, draftStep, draftTouched } from "./draftRecovery.js";
import { focusesCancel } from "./confirm.js";
import { songRevision } from "./songRevision.js";

const now = 1000 * 60 * 60 * 24 * 365;
const day = 24 * 60 * 60 * 1000;
const prefix = draftPrefix("song:a1");
const own = `${prefix}me`;
const entry = (name, stamp, at, data = { end: 12 }) => [name, JSON.stringify({ stamp, data, at })];
const row = { id: "a1", updated_date: "2026-12-20", title: "Hino", lyrics: "Um\nDois", play_count: 1, last_played_at: null };

test("a draft is offered back after the song was sent on air (DEZ-138)", () => {
    const crashed = entry(`${prefix}w1`, songRevision(row), now - 60000);
    const played = { ...row, updated_date: "2026-12-22", play_count: 2, last_played_at: "2026-12-22" };
    const { offer, drop } = pickDraft([crashed], { prefix, own, stamp: songRevision(played), now });
    assert.equal(offer?.name, `${prefix}w1`);
    assert.equal(offer.moved, false, "the same song: no warning");
    assert.deepEqual(offer.data, { end: 12 });
    assert.deepEqual(drop, []);
});

test("changed lyrics: never offered in silence — marked, and only where asked", () => {
    const crashed = entry(`${prefix}w1`, songRevision(row), now - 60000);
    const stamp = songRevision({ ...row, lyrics: "Outra letra" });
    assert.equal(pickDraft([crashed], { prefix, own, stamp, now }).offer, null, "marks by line are not");
    assert.equal(pickDraft([crashed], { prefix, own, stamp, now, older: true }).offer.moved, true);
    // One on the revision open now wins, even an older one.
    const same = entry(`${prefix}w2`, stamp, now - day);
    for (const list of [[crashed, same], [same, crashed]]) assert.equal(pickDraft(list, { prefix, own, stamp, now, older: true }).offer.name, `${prefix}w2`);
});

test("the newest of the page's own id; this window's never; old and broken ones go", () => {
    const list = [
        entry(own, "s", now),
        entry(`${prefix}w1`, "s", now - 3 * day),
        entry(`${prefix}w2`, "s", now - 2 * day),
        entry(`${draftPrefix("song:a10")}w3`, "s", now),
        entry(`${draftPrefix("song:b")}w4`, "s", now - (DRAFT_DAYS + 1) * day),
        [`${prefix}w5`, "{cut"],
        [`${prefix}w6`, JSON.stringify({ stamp: "s", data: {} })],
        ["keryx.themeInUse", "{cut"],
    ];
    const { offer, drop } = pickDraft(list, { prefix, own, stamp: "s", now });
    assert.equal(offer.name, `${prefix}w2`);
    assert.deepEqual(drop, [`${draftPrefix("song:b")}w4`, `${prefix}w5`, `${prefix}w6`]);
});

test("a draft is written once every half second of typing, and at once on leaving (PERF-017)", (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const kept = {};
    let writes = 0;
    const drafts = draftWriter({ setItem: (k, v) => { kept[k] = v; writes += 1; }, removeItem: (k) => { delete kept[k]; } }, () => 7);
    const text = () => (kept[own] ? JSON.parse(kept[own]).data.lyrics : null);
    // Ten keys in half a second: one write, of the last one.
    for (let i = 1; i <= 10; i++) { drafts.put(own, "r1", { lyrics: "x".repeat(i) }); t.mock.timers.tick(WRITE_MS / 10); }
    assert.deepEqual([writes, text()], [1, "x".repeat(10)]);
    assert.equal(JSON.parse(kept[own]).at, 7);
    // Typing on and on never keeps it waiting.
    for (let i = 0; i < 30; i++) { drafts.put(own, "r1", { lyrics: `y${i}` }); t.mock.timers.tick(WRITE_MS / 10); }
    assert.equal(writes, 4);
    // The same content again is not written again.
    drafts.put(own, "r1", { lyrics: "y29" });
    drafts.flush();
    assert.equal(writes, 4);
    // The page goes with one waiting: written now.
    drafts.put(own, "r1", { lyrics: "fim" });
    drafts.flush();
    assert.equal(text(), "fim");
    // Saved or thrown away: the one waiting goes too.
    drafts.put(own, "r1", { lyrics: "tarde" });
    drafts.clear(own);
    t.mock.timers.tick(WRITE_MS * 2);
    drafts.flush();
    assert.equal(kept[own], undefined);
    // Another song in the same page: each its own.
    drafts.put(own, "r1", { lyrics: "a" });
    drafts.put(`${own}2`, "r2", { lyrics: "b" });
    drafts.flush();
    assert.deepEqual([text(), JSON.parse(kept[`${own}2`]).data.lyrics], ["a", "b"]);
    // A full storage never breaks the page.
    const full = draftWriter({ setItem: () => { throw new Error("QuotaExceededError"); }, removeItem: () => {} });
    full.put(own, "r1", {});
    full.flush();
});

test("the question says what the draft is of, and a reflex Enter keeps it", () => {
    const q = draftQuestion('O aviso "Conferência"', { at: now, moved: false }, "O aviso mudou depois.");
    assert.match(q.text, /^O aviso "Conferência" tem um rascunho de .* que não chegou a ser salvo\.$/);
    assert.equal(focusesCancel(q), true);
    assert.match(draftQuestion("O tema", { at: now, moved: true }, "O tema mudou depois.").text, /salvo\. O tema mudou depois\.$/);
});

// An editor that holds its window for unsaved changes also keeps them on this
// computer: the console restarted by a crash took the aviso, the material, the
// theme and the screen being written with it, detached windows too (DEZ-361).
test("every page with an unsaved guard keeps a draft", () => {
    const src = path.join(path.dirname(fileURLToPath(import.meta.url)), "../..");
    const COVERED = { "components/console/MediaEditor.jsx": "SyncView, which it hosts", "components/console/kx.jsx": "the guard itself" };
    const files = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(path.join(dir, e.name)) : /\.jsx?$/.test(e.name) ? [path.join(dir, e.name)] : []));
    const guarded = files(src).map((p) => [path.relative(src, p).split(path.sep).join("/"), fs.readFileSync(p, "utf8")])
        .filter(([, code]) => /useUnloadGuard\(|addEventListener\("beforeunload"/.test(code));
    assert.ok(guarded.length >= 7, "the guard was renamed: this test sees no page");
    assert.deepEqual(guarded.filter(([name, code]) => !COVERED[name] && !/useDraft(Recovery|Question)\(/.test(code)).map(([name]) => name), []);
});

// Salvar reads the row and may ask or wait for a file: a second Ctrl+S meanwhile
// made the row twice, or asked about the page's own save (DEZ-159, DEZ-279).
test("every Salvar of an editor goes one at a time, over the row read again", () => {
    const src = fileURLToPath(new URL("../../components", import.meta.url));
    const read = (name) => fs.readFileSync(path.join(src, name), "utf8");
    for (const name of ["console/NoticeEditor.jsx", "console/MaterialView.jsx", "console/SongEditor.jsx", "editor/ThemeEditor.jsx", "editor/ScreenEditor.jsx"]) assert.match(read(name), /saving\.current\) return|saving\.current \|\|/, name);
    // Editar vídeo's two pages: the file's and the YouTube link's.
    const media = read("console/MediaEditor.jsx");
    assert.equal(media.match(/saving\.current\) return/g)?.length, 2);
    assert.equal(media.match(/=> mediaChanges\(|await mediaChanges\(/g)?.length, 2);
    assert.doesNotMatch(media, /entities\.Media\.update\(/);
});

test("draftStep: a result waiting to be used keeps the draft there was (DEZ-127)", () => {
    assert.equal(draftStep({ dirty: true }), "write");
    assert.equal(draftStep({ dirty: false }), "clear");
    // Marks brought in and still dashed are not written over it, and are no
    // reason to throw it away: it holds the marks made by hand before them.
    assert.equal(draftStep({ dirty: true, hold: true }), "keep");
    assert.equal(draftStep({ dirty: false, hold: true }), "keep");
});

test("Marcar os tempos: only what its own draft holds counts as changed there", () => {
    const words = { dirty: true }; // the Editor de música: it keeps a draft of its own
    const file = { dirty: true, infoDraft: { title: "Outro nome" } }; // Editar vídeo: kept in this one
    // The song's words just recovered never shut the marks' own draft out, nor write a newer one with no marks.
    assert.equal(draftTouched(false, words), false);
    assert.equal(draftStep({ dirty: draftTouched(false, words) }), "clear");
    assert.equal(draftTouched(true, words), true);
    assert.equal(draftTouched(false, file), true, "a name typed here would be lost to the draft's");
    assert.equal(draftTouched(false, { ...file, dirty: false }), false);
    assert.equal(draftTouched(false, undefined), false);
    // Off, the button says why.
    const band = fs.readFileSync(new URL("../../components/console/useDraftRecovery.jsx", import.meta.url), "utf8");
    assert.match(band, /disabled=\{dirty\} title=\{dirty \? "[^"]+" : undefined\}/);
});
