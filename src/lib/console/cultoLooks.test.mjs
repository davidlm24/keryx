import test from "node:test";
import assert from "node:assert/strict";
import { cultoLooks, looseFiles, judgeLooks, fileStates, notHere } from "./cultoLooks.js";
import { defaultFundo } from "./defaultFundo.js";
import { readiness } from "./readiness.js";

const base = "http://127.0.0.1:7700/media/";
const pieces = [{ id: "p1", title: "Retiro", type: "image_text", background_image: `${base}bundled/backgrounds/a.webp`, files: [{ type: "image", url: `${base}retiro1.jpg` }, { type: "video", url: `${base}retiro2.mp4` }], background_audio: `${base}som.mp3` }];
const materials = [{ id: "x1", title: "Lição 3", type: "image", image_url: `${base}licao.png` }];
const themes = [{ id: "t1", name: "Noite", background: { kind: "image", value: `${base}noite.jpg` } }, { id: "t2", name: "Claro", is_default: true }];
const service = { id: "c1", background: { kind: "image", value: `${base}parede.jpg` } };
const user = { logo_url: `${base}logo.png`, default_background: { kind: "video", value: `${base}igreja.mp4` }, idle_look: { bg: "media", media: { kind: "image", value: `${base}ociosa.jpg`, name: "x" } } };
const items = [{ type: "ANNOUNCEMENT", contentId: "p1", title: "Retiro" }, { type: "ANNOUNCEMENT", contentId: "p1", title: "Retiro" }, { type: "MATERIAL", contentId: "x1", title: "Lição 3" }, { type: "SONG", contentId: "s1", title: "Hino" }];

test("everything the culto puts on the screens that is not an item's own file", () => {
    const looks = cultoLooks({ items, pieces, materials, service, user, themes, themeId: "t1" });
    assert.deepEqual(looks.map((l) => [l.title, l.urls.map((u) => u.slice(base.length))]), [
        ["aviso “Retiro”", ["retiro1.jpg", "retiro2.mp4", "som.mp3"]],
        ["material “Lição 3”", ["licao.png"]],
        ["papel de parede do culto", ["parede.jpg"]],
        ["fundo do tema “Noite”", ["noite.jpg"]],
        ["logo da igreja", ["logo.png"]],
    ]);
    // With no papel de parede of its own, the church's; with none, the Tela ociosa.
    const titles = (over) => cultoLooks({ items: [], user: { ...user, ...over }, service: { id: "c2" } }).map((l) => l.title);
    assert.deepEqual(titles({}), ["papel de parede da igreja", "logo da igreja"]);
    assert.deepEqual(titles({ default_background: null }), ["Tela ociosa", "logo da igreja"]);
    assert.deepEqual(cultoLooks({}), []);
    // No culto active: the list is the shared Setlist (EXT-007).
    assert.equal(cultoLooks({ service: { ...service, service_type: "console" } })[0].title, "papel de parede da Setlist");
});

test("judged by the library's rows, and only the addresses no row holds are asked for", () => {
    const looks = cultoLooks({ items, pieces, materials, service, user, themes, themeId: "t1" });
    const rows = [{ id: "m1", file_url: `${base}retiro1.jpg`, missing: true }, { id: "b1", category: "background", file_url: `${base}parede.jpg`, missing: true, syncing: true }, { id: "m2", file_url: `${base}noite.jpg`, missing: false }];
    assert.deepEqual(looseFiles(looks, rows).map((u) => u.slice(base.length)), ["retiro2.mp4", "som.mp3", "licao.png", "logo.png"]);
    const judged = judgeLooks(looks, fileStates([...rows, { file_url: `${base}logo.png`, missing: true }, { file_url: `${base}licao.png` }]));
    assert.deepEqual(judged.map((l) => [l.title, l.state]), [
        ["aviso “Retiro”", "missing"], ["material “Lição 3”", "here"], ["papel de parede do culto", "syncing"], ["fundo do tema “Noite”", "here"], ["logo da igreja", "missing"],
    ], "not answered yet is never missing");
});

test("a material is judged by the file it plays now: its link downloaded, or another version the default (DEZ-338)", () => {
    const LINK = "https://www.youtube.com/watch?v=dQw4w9WgXcQ";
    const judge = (video_url, row) => {
        const looks = cultoLooks({ items: [{ type: "MATERIAL", contentId: "x2" }], materials: [{ id: "x2", title: "A arca", type: "video", video_url }], media: [row] });
        return judgeLooks(looks, fileStates([row])).map((l) => [l.title, l.state]);
    };
    assert.deepEqual(judge(LINK, { id: "m1", type: "video", file_url: `${base}arca.mp4`, source_url: LINK, missing: true }), [["material “A arca”", "missing"]]);
    const takes = [{ id: "a", file_url: `${base}antes.mp4`, missing: true }, { id: "b", file_url: `${base}agora.mp4`, missing: false }];
    assert.deepEqual(judge(takes[0].file_url, { id: "m1", type: "video", file_url: takes[1].file_url, take_id: "b", takes, missing: false }), [["material “A arca”", "here"]]);
    assert.deepEqual(judge(LINK, { id: "m1", type: "video", file_url: LINK }), [], "still a link: no file of this computer");
});

test("a papel de parede still coming gives way too, and takes its place back when it arrives", () => {
    const from = (row) => defaultFundo({ service, user, gone: notHere(fileStates(row ? [{ file_url: `${base}parede.jpg`, ...row }] : [])) })?.from;
    assert.equal(from({ missing: true, syncing: true }), "igreja", "it was black while the sync brought it, and black after");
    assert.equal(from({ missing: true }), "igreja");
    assert.equal(from({ missing: false }), "culto");
    assert.equal(from({}), "culto", "not answered yet");
    assert.equal(from(null), "culto");
});

test("Pronto para o culto names the aviso and the papel de parede whose file is gone, or coming (DEZ-371)", () => {
    const outputs = [{ key: "/Projection", label: "Projeção", open: true }];
    const run = (states) => readiness({ outputs, service, items, bibles: ["NVI"], songs: [{ id: "s1" }], pieces, materials,
        looks: cultoLooks({ items, pieces, materials, service, user, themes, themeId: "t1" }).map((l, i) => ({ ...l, state: states[i] || "here" })) });
    const row = (r) => r.rows.find((x) => x.id === "arquivos");
    assert.equal(run([]).problems, 0);
    const gone = run(["missing", "here", "missing"]);
    assert.deepEqual([gone.problems, row(gone).title, row(gone).text], [1, "2 arquivos faltando", "aviso “Retiro”, papel de parede do culto"]);
    assert.deepEqual(row(gone).action, { kind: "notice", id: "p1", label: "Abrir o aviso" });
    const coming = run(["here", "here", "syncing"]);
    assert.deepEqual([coming.problems, row(coming).title, row(coming).text], [1, "1 arquivo chegando", "papel de parede do culto · pela sincronização"]);
});
