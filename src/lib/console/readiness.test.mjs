import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { readiness, opensByItself, OPEN_BEFORE_MS } from "./readiness.js";

const outputs = [
    { key: "/Projection", label: "Projeção", open: true },
    { key: "/StageView", label: "Palco", open: true },
    { key: "/PastorView", label: "Pastor", open: false },
];
const items = [
    { id: "s", type: "SECTION", title: "Louvor" },
    { id: "a", type: "SONG", title: "Jardim" },
    { id: "b", type: "VIDEO", title: "Vinheta de abertura", contentId: "m1" },
    { id: "c", type: "VIDEO", title: "Testemunho", contentId: "m2" },
];
const service = { id: "c1", title: "Culto de domingo" };

test("readiness checks the media linked to songs", () => {
    const songItems = [{ type: "SONG", contentId: "s1", title: "Canção" }];
    const songs = [{ id: "s1", audio_url: "file.mp4" }];
    const missing = readiness({ outputs, service, items: songItems, songs, media: [{ id: "m1", file_url: "file.mp4", missing: true }], bibles: ["NVI"] });
    assert.equal(missing.rows.find((row) => row.id === "arquivos").ok, false);
    const ready = readiness({ outputs, service, items: songItems, songs, media: [{ id: "m1", file_url: "file.mp4" }], bibles: ["NVI"] });
    assert.equal(ready.rows.find((row) => row.id === "arquivos").ok, true);
});

test("everything ready: every row ok", () => {
    const r = readiness({ outputs, service, items, media: [{ id: "m1" }, { id: "m2" }], bibles: ["NVI"] });
    assert.equal(r.problems, 0);
    assert.deepEqual(r.rows.map((x) => [x.id, x.text]), [
        ["telas", "Projeção e Palco abertas"],
        ["culto", "Culto de domingo · 3 itens"],
        ["arquivos", "os 2 arquivos da Setlist neste computador"],
        ["biblia", "NVI instalada"],
    ]);
});

test("each pendência says what is wrong and the button that fixes it", () => {
    const r = readiness({ outputs: [{ ...outputs[0], open: false }], service, items, media: [{ id: "m1", missing: true }, { id: "m2" }], bibles: [] });
    assert.equal(r.problems, 3);
    const by = Object.fromEntries(r.rows.map((x) => [x.id, x]));
    assert.deepEqual(by.telas.action, { kind: "open", key: "/Projection", label: "Abrir" });
    assert.equal(by.arquivos.title, "1 arquivo faltando");
    assert.equal(by.arquivos.text, "Vinheta de abertura");
    assert.deepEqual(by.arquivos.action, { kind: "media", id: "m1", label: "Localizar…" });
    assert.equal(by.biblia.action.kind, "bibles");
    const syncing = readiness({ outputs, service, items, media: [{ id: "m1", syncing: true }, { id: "m2" }], bibles: ["NVI"] });
    assert.equal(syncing.rows.find((x) => x.id === "arquivos").title, "1 arquivo chegando");
    const empty = readiness({ outputs, service: null, items: [], bibles: ["NVI"] });
    assert.deepEqual([empty.rows[1].text, empty.rows[1].action.kind], ["Nenhum culto ativo", "planner"]);
    assert.equal(empty.rows.some((x) => x.id === "arquivos"), false, "no files to check");
});

test("it opens by itself 30 min before the culto, once, only with something to fix", () => {
    const startAt = 10_000_000;
    assert.equal(opensByItself({ startAt, now: startAt - OPEN_BEFORE_MS + 1, problems: 1, shown: false }), true);
    assert.equal(opensByItself({ startAt, now: startAt - OPEN_BEFORE_MS - 1, problems: 1, shown: false }), false, "too early");
    assert.equal(opensByItself({ startAt, now: startAt + 1, problems: 1, shown: false }), false, "the culto started");
    assert.equal(opensByItself({ startAt, now: startAt - 1000, problems: 0, shown: false }), false, "nothing to fix");
    assert.equal(opensByItself({ startAt, now: startAt - 1000, problems: 1, shown: true }), false, "once");
});

// DEZ-212, DEZ-326: it opened over what the operator was doing, took the
// focus out of the field being typed in (the next letters were Tela preta
// and Logo), and with a menu open counted as shown without being shown.
test("it waits while the operator is busy, and opens at the next look", () => {
    const startAt = 10_000_000;
    const at = { startAt, now: startAt - 20 * 60 * 1000, problems: 2, shown: false };
    assert.equal(opensByItself({ ...at, busy: true }), false, "typing, or something open");
    assert.equal(opensByItself({ ...at, now: at.now + 30_000, busy: false }), true, "the next look, still unshown");
});

// Opened by itself it is only beside: the console's Esc gives back a focus it
// never took (the row focused with Tab lost it), and "/" typed over it is the
// search's at once, before React draws it.
test("opened by itself it touches neither the focus nor what is typed next", () => {
    const src = readFileSync(new URL("../../pages/Console.jsx", import.meta.url), "utf8");
    assert.ok(src.includes("useFocusReturn(Boolean(open) && !readyByItself)"));
    assert.ok(src.includes('popover: isOpen && !(readyByItself && isOpen === "pronto")'));
});

test("a legacy playback without a media row uses its disk check and offers to relink missing files", () => {
    const check = (mediaMissing) => readiness({ outputs, service, items: [{ type: "SONG", contentId: "old" }],
        songs: [{ id: "old", audio_url: "keryx-media://old.mp3", mediaMissing }], bibles: ["NVI"] }).rows.find((r) => r.id === "arquivos");
    assert.equal(check(false).ok, true);
    assert.equal(check(true).action.kind, "song");
});
