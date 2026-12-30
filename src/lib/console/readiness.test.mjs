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

test("a projector that is off, or a Projeção that stopped responding, is never ready (DEZ-284)", () => {
    const telas = (proj, stage = {}) => { const r = readiness({ outputs: [{ ...outputs[0], ...proj }, { ...outputs[1], ...stage }], service, items: [{ type: "TEXT", title: "Oração" }], bibles: ["NVI"] }); return { problems: r.problems, ...r.rows.find((x) => x.id === "telas") }; };
    const off = telas({ placement: { mode: "hidden", missing: true } });
    assert.deepEqual([off.ok, off.problems, off.text], [false, 1, "A tela da Projeção está desligada"]);
    assert.deepEqual(off.action, { kind: "settings", id: "telas", label: "Telas e saídas" });
    const dead = telas({ failure: { at: 1 } });
    assert.deepEqual([dead.ok, dead.problems, dead.text], [false, 1, "A Projeção parou de responder"]);
    assert.deepEqual(dead.action, { kind: "open", key: "/Projection", label: "Reabrir" });
    assert.equal(telas({}, { placement: { missing: true } }).text, "Projeção aberta", "a Palco waiting for its monitor is not open");
    assert.equal(telas({}, { failure: { at: 1 } }).text, "Projeção aberta");
});

const HTTP = "http://127.0.0.1:7700/media/";
const files = (r) => r.rows.find((x) => x.id === "arquivos");

test("a playback nobody looked at yet is neither here nor missing (DEZ-135)", () => {
    const check = (mediaMissing) => readiness({ outputs, service, items: [{ type: "SONG", contentId: "old", title: "Hino" }],
        songs: [{ id: "old", audio_url: `${HTTP}hino.mp3`, mediaMissing }], bibles: ["NVI"] });
    assert.equal(check(undefined).problems, 0, "it said 1 arquivo faltando for a file that was there");
    assert.equal(files(check(undefined)), undefined, "and it is not counted as here either");
    assert.equal(files(check(false)).ok, true);
    assert.equal(files(check(true)).title, "1 arquivo faltando");
});

test("a file that is here but cannot play is a pendência; a link that plays only asks for the internet (DEZ-176)", () => {
    const yt = { type: "video", file_url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ" };
    const items = ["l1", "l2", "p1", "d1", "m1"].map((id) => ({ type: id[0] === "p" ? "POWERPOINT" : id[0] === "d" ? "PDF" : "VIDEO", contentId: id, title: `Item ${id}` }));
    const media = [
        { id: "l1", ...yt }, { id: "l2", ...yt, youtube_state: "blocked" },
        { id: "p1", type: "powerpoint", file_url: `${HTTP}a.pptx`, missing: false }, { id: "d1", type: "pdf", file_url: `${HTTP}a.pdf`, missing: false },
        { id: "m1", type: "video", file_url: `${HTTP}a.mp4`, missing: false },
    ];
    const r = readiness({ outputs, service, items, media, bibles: ["NVI"] });
    assert.equal(r.problems, 1, "so the list opens by itself before the culto");
    const row = r.rows.find((x) => x.id === "naotoca");
    assert.equal(row.title, "3 itens não vão ao ar");
    assert.equal(row.text, "Item l2 (o dono não deixa tocar fora do YouTube), Item p1 (PowerPoint: salve como PDF), Item d1 (PDF: as páginas ainda estão sendo preparadas)");
    assert.deepEqual(row.action, { kind: "media", id: "l2", label: "Abrir a Mídia" });
    assert.equal(files(r).text, "o arquivo da Setlist neste computador · 1 link precisa de internet");
    const link = readiness({ outputs, service, items: [items[0]], media, bibles: ["NVI"] });
    assert.equal(link.problems, 0, "a link that plays is no pendência");
    assert.equal(files(link).text, "1 link precisa de internet");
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

test("an item whose song or aviso was deleted is a pendência, said by name (DEZ-372)", () => {
    const list = [{ type: "SONG", contentId: "sumiu", title: "Jardim" }, { type: "ANNOUNCEMENT", contentId: "p9", title: "Retiro" }, { type: "VIDEO", contentId: "m9", title: "Vinheta" }, { type: "SONG", contentId: "s1", title: "Hino" }];
    const read = { songs: true, pieces: true, materials: true, media: true };
    const run = (extra) => readiness({ outputs, service, items: list, songs: [{ id: "s1" }], bibles: ["NVI"], ...extra });
    const r = run({ read });
    assert.equal(r.problems, 1, "each item once, never also as a file missing");
    const row = r.rows.find((x) => x.id === "conteudo");
    assert.deepEqual([row.title, row.text, row.action.kind], ["3 itens sem conteúdo", "Jardim, Retiro, Vinheta · não existem mais no KERYX", "planner"]);
    assert.equal(run({ read: { ...read, songs: false, media: false, pieces: false } }).problems, 0, "lists not read yet");
    assert.equal(run({}).problems, 0);
});

// The GERAR's row (2026-12-30): only a refused connection is something to fix.
test("the GERAR's row: refused is a pendência; no contact or Receber off only says so; never connected, no row", () => {
    const gerar = (over = {}) => ({ configured: true, state: "on", device: { id: "d1", name: "Mesa" }, receive: true, error: null, needs: null, ...over });
    const run = (st) => {
        const r = readiness({ outputs, service, items, media: [{ id: "m1" }, { id: "m2" }], bibles: ["NVI"], gerar: st });
        return { problems: r.problems, row: r.rows.find((x) => x.id === "gerar") };
    };
    for (const reason of ["revoked", "session"]) for (const receive of [true, false]) {
        const { problems, row } = run(gerar({ state: "needs", needs: { reason }, receive }));
        assert.equal(problems, 1);
        assert.deepEqual([row.ok, Boolean(row.note), row.text, row.action], [false, false, "O GERAR desconectou este computador", { kind: "settings", id: "conexoes", label: "Conexões" }]);
    }
    const offline = run(gerar({ state: "offline", error: "unreachable" }));
    assert.deepEqual([offline.problems, offline.row.note, offline.row.action], [0, true, undefined]);
    assert.match(offline.row.text, /^Sem contato com o GERAR/);
    for (const st of [gerar({ receive: false }), gerar({ receive: false, state: "offline", error: "unreachable" })]) {
        const off = run(st);
        assert.deepEqual([off.problems, off.row.note, off.row.text], [0, true, "Este computador não recebe os pedidos"]);
    }
    const on = run(gerar());
    assert.deepEqual([on.problems, on.row.ok, Boolean(on.row.note)], [0, true, false]);
    // Opening (not tried yet), a code being traded, no GERAR here, not asked yet, no desktop.
    for (const st of [gerar({ state: "offline" }), gerar({ state: "connecting" }), gerar({ state: "off", device: null }), gerar({ state: "connecting", device: null }), gerar({ configured: false }), null, undefined]) {
        assert.deepEqual(run(st), { problems: 0, row: undefined }, JSON.stringify(st));
    }
    assert.equal(opensByItself({ startAt: 10_000_000, now: 9_999_000, problems: offline.problems, shown: false }), false, "no internet never opens the list");
});
