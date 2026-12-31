import { test } from "node:test";
import assert from "node:assert/strict";
import { inUseNotice, UNREAD_USE, NOUNS, nameList, serviceName, itemsUsing, setlistLines, templateLines, templatesWithout, versionLines, themeLines, noDefaultLeft, bulkDeleteQuestion, renumberPlan, deletedSay, backgroundQuestion, backgroundSay, backgroundAction, backgroundRemoval, prefsAfterDelete, takenOutSay, deleteCulto, plannedCultos, unsureCultos } from "./bulkDelete.js";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { focusesCancel } from "./confirm.js";
import { backgroundList } from "./backgroundPrefs.js";

const require = createRequire(import.meta.url);

const bundled = [{ id: "a", url: "u/a", category: "Natureza" }, { id: "b", url: "u/b", category: "Abstrato" }, { id: "c", url: "u/c", category: "Natureza" }];

const services = [{ id: "dom", title: "Domingo", date: "2026-10-20" }, { id: "qua", title: "", date: "2026-10-23" }];
const items = [
    { id: "i1", serviceId: "dom", order: 0, contentId: "s1" },
    { id: "i2", serviceId: "dom", order: 1, contentId: "s2" },
    { id: "i3", serviceId: "qua", order: 0, contentId: "s2" },
    { id: "i4", serviceId: "dom", order: 2, contentId: "" },
];

test("the names: up to five, then e mais n", () => {
    assert.deepEqual(nameList(["a", "b"]), ["a", "b"]);
    assert.deepEqual(nameList(["a", "b", "c", "d", "e"]), ["a", "b", "c", "d", "e"]);
    assert.deepEqual(nameList(["a", "b", "c", "d", "e", "f", "g"]), ["a", "b", "c", "d", "e mais 3"]);
    assert.deepEqual(nameList(["", " x "]), ["Sem nome", "x"]);
});

test("a culto by its name and date, else the date", () => {
    assert.equal(serviceName(services[0]), "Domingo 20/10");
    assert.equal(serviceName(services[1]), "23/10");
    assert.equal(serviceName({ title: "Ceia 20/10", date: "2026-10-20" }), "Ceia 20/10", "the date is not said twice");
    assert.equal(serviceName(null), "outro culto");
});

test("rows a Setlist uses: said once, by culto; their items leave too", () => {
    assert.deepEqual(itemsUsing(["s2"], items).map((i) => i.id), ["i2", "i3"]);
    assert.deepEqual(setlistLines(["s1"], { serviceItems: items, services }), ["Ela está na setlist de Domingo 20/10: o item sai de lá também."]);
    assert.deepEqual(setlistLines(["s1", "s2", "s9"], { serviceItems: items, services }), ["2 estão em 2 setlists: os itens saem de lá também."]);
    assert.deepEqual(setlistLines(["s1"], { serviceItems: items, services }, NOUNS.media), ["Ele está na setlist de Domingo 20/10: o item sai de lá também."]);
    assert.deepEqual(setlistLines(["s9"], { serviceItems: items, services }), [], "unused: no warning");
    assert.deepEqual(itemsUsing([""], items), [], "an item that points at nothing is never matched");
});

test("rows a modelo de culto uses: said, and what each modelo is left with (DEZ-379)", () => {
    const templates = [{ id: "t1", items: [{ contentId: "s1", order: 0 }, { contentId: "s2", order: 1 }] }, { id: "t2", items: [{ contentId: "s2", order: 0 }] }, { id: "t3", items: null }];
    assert.deepEqual(templateLines(["s1"], templates), ["Ela está em 1 modelo de culto: sai de lá também."]);
    assert.deepEqual(templateLines(["s2"], templates, NOUNS.notice), ["Ele está em 2 modelos de culto: sai de lá também."]);
    assert.deepEqual(templateLines(["s1", "s2"], templates), ["2 estão em 2 modelos de culto: saem de lá também."]);
    assert.deepEqual(templateLines(["s1", "s9"], templates), ["1 está em 1 modelo de culto: sai de lá também."]);
    assert.deepEqual(templateLines(["s9"], templates), []);
    assert.deepEqual(templatesWithout(["s1"], templates), [{ id: "t1", items: [{ contentId: "s2", order: 0 }] }]);
});

test("a playback deleted takes its versions with it: who had picked one (DEZ-381)", () => {
    const row = { id: "m1", type: "audio", file_url: "u/g", take_id: "g", takes: [{ id: "g", key: "G", vocal: "back", file_url: "u/g" }, { id: "a", key: "A", vocal: "noback", file_url: "u/a" }] };
    const songs = [{ id: "s1", title: "Santo", audio_url: "u/g" }, { id: "s2", title: "Outra", audio_url: "u/z" }];
    const item = (extra) => ({ id: "i", serviceId: "dom", type: "SONG", title: "Santo", contentId: "s1", take_id: "a", ...extra });
    const uses = "“Santo” usa este playback: fica só com a versão padrão, as outras saem.";
    assert.deepEqual(versionLines([row], { songs, services, serviceItems: [item()] }), ["“Santo” está na versão A · sem back na setlist de Domingo 20/10: volta para a padrão.", uses]);
    assert.deepEqual(versionLines([row], { songs, services, serviceItems: [item({ take_id: "" }), item({ take_id: "g" }), item({ take_id: "x" }), item({ contentId: "s2" })] }), [uses], "the default, or a version that is not there: nothing to lose");
    assert.deepEqual(versionLines([row], { songs, services, serviceItems: [], templates: [{ name: "Ceia", items: [item()] }] }), ["“Santo” está na versão A · sem back no modelo de culto Ceia: volta para a padrão.", uses]);
    assert.deepEqual(versionLines([row], { songs, services, serviceItems: [item(), item({ serviceId: "qua" })] })[0], "2 itens de setlist escolheram outra versão: voltam para a padrão.");
    assert.deepEqual(versionLines([{ ...row, takes: null }], { songs, services, serviceItems: [item()] }), [], "one file: the song keeps it");
    assert.deepEqual(versionLines([row], { songs: [songs[1]], services }), []);
    assert.deepEqual(versionLines([row], { songs: [songs[0], { id: "s3", title: "Santo 2", audio_url: "u/a" }], services }), ["2 músicas usam este playback: ficam só com a versão padrão, as outras saem."]);
});

test("themes: the default and everything that names them", () => {
    const themes = [{ id: "t1", name: "Azul noturno", is_default: true }, { id: "t2", name: "" }];
    const lines = themeLines(["t1", "t2"], {
        themes,
        songs: [{ theme_id: "t1" }, { part_themes: { refrão: "t2" } }, { theme_id: "x" }],
        services: [{ theme_id: "t2" }],
        templates: [],
        outputPrefs: [{ theme_id: "t1" }],
        user: { bible_theme_id: "t1", text_theme_id: "" },
    });
    // A song's theme_id/part_themes are not read since 2026-11-09: no song counts.
    // The default is among them: nobody "volta ao padrão", there is none left (DEZ-382).
    const alone = "é o tema padrão: sem ele, as músicas saem no estilo de fábrica até você marcar outro.";
    assert.deepEqual(lines, [`Azul noturno ${alone}`, "1 culto, 1 saída e 1 tema padrão de um tipo usam algum deles: ficam no estilo de fábrica."]);
    assert.deepEqual(themeLines(["t1"], { themes, services: [{ theme_id: "t1" }] }), [`Azul noturno ${alone}`, "1 culto usa este tema: fica no estilo de fábrica."]);
    assert.deepEqual(themeLines(["t2"], { themes: [themes[1]], services: [{ theme_id: "t2" }] }), ["1 culto usa este tema: fica no estilo de fábrica."], "no theme is the default");
    // Two marked (a sync): the other one is still there.
    assert.deepEqual(themeLines(["t1"], { themes: [themes[0], { id: "t3", is_default: true }], services: [{ theme_id: "t1" }] }), ["Azul noturno é o tema padrão.", "1 culto usa este tema: volta ao padrão."]);
    assert.equal(noDefaultLeft(["t1"], themes), true);
    assert.equal(noDefaultLeft(["t2"], themes), false);
    assert.equal(noDefaultLeft(["t2"], [themes[1]]), false, "there was none before either");
    assert.deepEqual(themeLines(["t2"], { themes, songs: [{ theme_id: "t2" }] }), []);
    assert.deepEqual(themeLines(["t2"], { themes, services: [{ theme_id: "t2" }, { theme_id: "t2" }] }), ["2 cultos usam este tema: voltam ao padrão."]);
    assert.deepEqual(themeLines(["zz"], { themes }), []);
});

// Every Excluir… of a theme is deleteSeveral's: the same question, which says
// it is the default and who uses it (DEZ-382).
test("no other door deletes a theme", () => {
    const src = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
    const files = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(path.join(dir, e.name)) : /\.(jsx?|mjs)$/.test(e.name) && !/\.test\./.test(e.name) ? [path.join(dir, e.name)] : []));
    const stray = files(src).filter((p) => /ProjectionTheme\.delete\s*\(/.test(fs.readFileSync(p, "utf8"))).map((p) => path.relative(src, p).split(path.sep).join("/"));
    assert.deepEqual(stray, [], "delete a theme with deleteSeveral (components/console/bulkActions.js), kind \"theme\"");
});

test("the question: one asks as a single Excluir always did; several by count; it opens on Cancelar", () => {
    const one = bulkDeleteQuestion({ noun: NOUNS.song, names: ["Hino"], warn: ["w"] });
    assert.equal(one.title, "Excluir a música?");
    assert.equal(one.text, '"Hino" sai do KERYX de vez.');
    assert.deepEqual(one.warn, ["w"]);
    assert.equal(one.ok, "Excluir");
    const many = bulkDeleteQuestion({ noun: NOUNS.media, names: ["a", "b", "c"], text: "Os arquivos continuam na pasta de mídia." });
    assert.equal(many.title, "Excluir 3 arquivos?");
    assert.deepEqual(many.list, ["a", "b", "c"]);
    assert.equal(many.ok, "Excluir 3");
    assert.equal(many.text, "Os arquivos continuam na pasta de mídia.");
    assert.equal(focusesCancel(many), true, "Enter answers no");
    assert.equal(focusesCancel(one), true);
    assert.equal(bulkDeleteQuestion({ noun: NOUNS.theme, names: ["x"] }).title, "Excluir o tema?");
});

test("after taking several out of setlists: each culto numbered again once, only what changes", () => {
    const rest = [
        { id: "a", serviceId: "dom", order: 0 },
        { id: "b", serviceId: "dom", order: 3 },
        { id: "c", serviceId: "dom", order: 5 },
        { id: "d", serviceId: "qua", order: 1 },
    ];
    assert.deepEqual(renumberPlan(rest), [{ id: "b", order: 1 }, { id: "c", order: 2 }, { id: "d", order: 0 }]);
    assert.deepEqual(renumberPlan([]), []);
});

test("the toast after", () => {
    assert.equal(deletedSay(1, NOUNS.song), "Excluída: 1 música.");
    assert.equal(deletedSay(3, NOUNS.song), "3 músicas excluídas.");
    assert.equal(deletedSay(4, NOUNS.media, 1), "4 arquivos excluídos · 1 não pôde ser excluído.");
});

test("Tirar dos fundos for several: one question that says where each origin goes", () => {
    const b = (name) => ({ name });
    const q = backgroundQuestion({ exclude: [b("Céu"), b("Mar")], delete: [b("Cruz")], untrack: [b("Igreja")], skipped: [b("Campo")] });
    assert.equal(q.title, "Excluir 4 fundos?", "a file deleted for good: Excluir");
    assert.deepEqual(q.list, ["Céu", "Mar", "Cruz", "Igreja"]);
    assert.equal(q.ok, "Excluir 4");
    assert.deepEqual(q.warn, ["2 vêm com o KERYX e saem da biblioteca de vez: para usar de novo, traga a imagem do computador.", "1 foi enviado para a biblioteca e é excluído de vez."]);
    assert.equal(q.text, "1 é da Mídia e sai só dos fundos: a Mídia continua com ele. 1 já saiu da biblioteca.");
    assert.equal(focusesCancel(q), true, "a file deleted for good: it opens on Cancelar");
    // A factory photo leaves for good too (owner 2026-10-23: no Excluídos).
    const factory = backgroundQuestion({ exclude: [b("Céu")] });
    assert.equal(factory.title, "Excluir o fundo?");
    assert.equal(factory.ok, "Excluir");
    assert.deepEqual(factory.warn, ["1 vem com o KERYX e sai da biblioteca de vez: para usar de novo, traga a imagem do computador."]);
    assert.equal(focusesCancel(factory), true, "nothing gives it back: it opens on Cancelar");
    assert.equal(backgroundQuestion({ skipped: [b("Campo")] }), null, "nothing can go further");
    // In use (owner 2026-12-27): it stays, and the question says which and why.
    assert.equal(backgroundQuestion({ delete: [b("Cruz")], used: [[b("Praia"), ['Tema "Noite"', "Tela ociosa"]]] }).text, '1 está em uso e fica: Praia (Tema "Noite", Tela ociosa).');
    assert.equal(backgroundQuestion({ used: [[b("Praia"), ["Tela ociosa"]]] }), null, "nothing goes: inUseNotice instead");
    const soft = backgroundQuestion({ untrack: [b("Igreja")] });
    assert.equal(soft.title, "Tirar o fundo?", "only a Mídia picture: Tirar");
    assert.deepEqual(soft.warn, []);
    assert.equal(focusesCancel(soft), false, "the Mídia keeps it: it opens on Tirar");
});

test("a background in use is not deleted: who uses it is said instead (owner 2026-12-27)", () => {
    const one = inUseNotice([[{ name: "Praia" }, ['Tema "Noite"']]]);
    assert.equal(one.title, '"Praia" está em uso');
    assert.deepEqual(one.list, ['Tema "Noite"']);
    assert.equal(one.text, "O fundo continua na biblioteca. Para tirar, escolha antes outro fundo ali.");
    assert.equal(focusesCancel(one), true, "its one button, Fechar");
    const blind = inUseNotice([[{ name: "Praia" }, [UNREAD_USE]]]);
    assert.deepEqual([blind.title, blind.list], ["Não deu para tirar da biblioteca", undefined], "not said to be in use");
    const two = inUseNotice([[{ name: "Praia" }, ['Tema "Noite"', "Tela ociosa"]], [{ name: "Mar" }, ["Setlist"]]]);
    assert.equal(two.title, "Os 2 fundos estão em uso");
    assert.deepEqual(two.list, ['Praia (Tema "Noite", Tela ociosa)', "Mar (Setlist)"]);
    assert.match(two.text, /^Eles continuam na biblioteca\. .* em cada um desses lugares\.$/);
});

test("the marked backgrounds' action: Excluir with the trash when anything goes for good (owner 2026-10-22/23)", () => {
    assert.deepEqual(backgroundAction({ exclude: [{}], delete: [{}] }), { label: "Excluir…", icon: "trash", verb: "Excluir" });
    assert.deepEqual(backgroundAction({ exclude: [{}], untrack: [{}], delete: [] }), { label: "Excluir…", icon: "trash", verb: "Excluir" }, "a factory photo goes for good");
    assert.deepEqual(backgroundAction({ untrack: [{}] }), { label: "Tirar dos fundos…", icon: "x", verb: "Tirar" });
    assert.deepEqual(backgroundAction(), { label: "Tirar dos fundos…", icon: "x", verb: "Tirar" });
});

test("the toast after Tirar dos fundos", () => {
    assert.equal(backgroundSay({ exclude: 2, delete: 1, untrack: 1 }), "4 fundos saíram da biblioteca · 3 excluídos · 1 só fora dos fundos.");
    assert.equal(backgroundSay({ exclude: 1 }), "1 fundo saiu da biblioteca · 1 excluído.");
    assert.equal(backgroundSay({ delete: 2, failed: 1 }), "2 fundos saíram da biblioteca · 2 excluídos · 1 não pôde sair.");
});

test("taking several out of a setlist: Tirar, and it opens on the action", async () => {
    const { takeOutManyQuestion } = await import("./bulkDelete.js");
    const q = takeOutManyQuestion(["Hino", "Oração", "Aviso"]);
    assert.equal(q.title, "Tirar 3 itens da setlist?");
    assert.deepEqual(q.list, ["Hino", "Oração", "Aviso"]);
    assert.equal(q.text, "Eles saem da setlist deste culto e continuam no KERYX.");
    assert.equal(q.ok, "Tirar 3");
    assert.equal(focusesCancel(q), false, "nothing leaves the KERYX: Enter takes them out, as with one");
});

test("several backgrounds out at once: each origin its way, one plan (owner 2026-10-21, M3)", () => {
    const list = backgroundList({
        bundled,
        images: [
            { id: "m1", url: "http://h/media/own.png" }, { id: "m3", url: "http://h/media/twice.png" },
            { id: "m2", url: "http://h/media/midia.png", origin: "media" },
        ],
        prefs: [
            { id: "p-b", source: "bundled:b", hidden: true }, { id: "p-own", source: "http://h/media/own.png", category: "Cruz" },
            { id: "p-twice", source: "http://h/media/twice.png" }, { id: "p-midia", source: "http://h/media/midia.png" },
        ],
    });
    const by = (s) => list.find((b) => b.source === s);
    const plan = backgroundRemoval(["bundled:a", "bundled:b", "http://h/media/own.png", "http://h/media/twice.png", "http://h/media/midia.png"].map(by));
    assert.deepEqual(plan.exclude.map((b) => b.source), ["bundled:a"], "a factory photo goes to Excluídos");
    assert.deepEqual(plan.skipped.map((b) => b.source), ["bundled:b"], "already excluded: nowhere further");
    assert.deepEqual(plan.delete.map((b) => b.mediaId), ["m1", "m3"], "the files sent here are deleted");
    assert.deepEqual(plan.untrack.map((b) => b.source), ["http://h/media/midia.png"], "a Mídia picture only leaves the backgrounds");
    assert.deepEqual(backgroundRemoval([]), { exclude: [], delete: [], untrack: [], skipped: [], used: [] });
    const some = backgroundRemoval(plan.delete, (url) => (url.endsWith("own.png") ? ['Tema "Noite"'] : []));
    assert.deepEqual([some.delete.map((b) => b.mediaId), some.used.map(([b, names]) => [b.mediaId, names])], [["m3"], [["m1", ['Tema "Noite"']]]], "one in use stays");

    const media = [
        { id: "m1", file_url: "http://h/media/own.png" }, { id: "m3", file_url: "http://h/media/twice.png" },
        { id: "m4", file_url: "http://h/media/twice.png" },
    ];
    assert.deepEqual(prefsAfterDelete(plan.delete, media).drop, ["p-own"], "another copy of twice.png stays a background: its settings stay");
    assert.deepEqual(prefsAfterDelete([by("http://h/media/twice.png")], media.slice(0, 2)).drop, ["p-twice"], "the last copy: its settings go too");
    assert.deepEqual(prefsAfterDelete([], media), { drop: [], hide: [] }, "a file whose delete failed keeps its look and category");
    const copy = { ...by("http://h/media/twice.png"), mediaId: "m4" };
    assert.deepEqual(prefsAfterDelete([by("http://h/media/twice.png"), copy], media).drop, ["p-twice"], "both copies gone: once");
    assert.deepEqual(prefsAfterDelete(plan.delete, media, () => true), { drop: [], hide: ["p-own"] }, "still used by a theme: its look stays, hidden");
});

test("taking several out says how many really went, and none is not a success (DEZ-444)", () => {
    assert.equal(takenOutSay(3, 0), "3 itens tirados da setlist.");
    assert.equal(takenOutSay(3, 2), "1 item tirado da setlist · 2 não puderam ser tirados.");
    assert.equal(takenOutSay(3, 1), "2 itens tirados da setlist · 1 não pôde ser tirado.");
    assert.equal(takenOutSay(3, 3), "Não foi possível tirar os itens.");
    const read = (file) => fs.readFileSync(new URL(`../../components/console/${file}`, import.meta.url), "utf8");
    for (const file of ["ServicePlanner.jsx", "Rundown.jsx"]) assert.match(read(file), /takenOutSay\(rows\.length, failed\)/, file);
});

// The two tables a culto's delete touches, `fails`: the calls that reject.
function fakeStore({ items = [], fails = [] } = {}) {
    const rows = [...items];
    const cultos = new Set(["a", "b"]);
    const refuse = (what) => { if (fails.includes(what)) throw new Error("O banco não respondeu."); };
    return {
        cultos, rows,
        Service: { delete: async (id) => { refuse("culto"); cultos.delete(id); } },
        ServiceItem: {
            filter: async ({ serviceId }) => { refuse("filter"); return rows.filter((r) => r.serviceId === serviceId); },
            delete: async (id) => { refuse(id); rows.splice(rows.findIndex((r) => r.id === id), 1); },
        },
    };
}

test("Excluir culto: the culto first; refused, its setlist stays whole and nothing says it went (DEZ-444)", async () => {
    const items = [{ id: "1", serviceId: "a" }, { id: "2", serviceId: "a" }, { id: "3", serviceId: "b" }];
    const refused = fakeStore({ items, fails: ["culto"] });
    await assert.rejects(deleteCulto(refused, "a"), /não respondeu/);
    assert.equal(refused.rows.length, 3, "not a culto with half its setlist");
    const done = fakeStore({ items: [...items, { id: "late", serviceId: "a" }] });
    assert.equal(await deleteCulto(done, "a"), true, "it went: its tab and the church's pointer go with it (the planner's onDeleted)");
    assert.deepEqual([[...done.cultos], done.rows.map((r) => r.id)], [["b"], ["3"]], "what was added after the page loaded goes too");
    // The culto is gone: rows that would not go are seen by no screen, never an error.
    for (const fails of [["1"], ["filter"]]) {
        const part = fakeStore({ items, fails });
        await deleteCulto(part, "a");
        assert.equal(part.cultos.has("a"), false);
    }
    const planner = fs.readFileSync(new URL("../../components/console/ServicePlanner.jsx", import.meta.url), "utf8");
    assert.match(planner, /if \(await run\(deleteCulto\(keryx\.entities, serviceId\), "Culto excluído\."\)\) onDeleted\?\.\(serviceId\);/);
});

// On the store itself: what a culto of the GERAR is after it was used and emptied.
test("a culto of the GERAR is emptied, never deleted: back to how it was before anyone used it", async () => {
    const { createStore } = require("../../../electron/db/store.cjs");
    const schema = require("../../../electron/db/schema.json");
    const store = createStore({ file: ":memory:", schema, log: () => {} });
    const entity = (name) => new Proxy({}, { get: (_, op) => async (...args) => store.call(name, op, args) });
    const entities = { Service: entity("Service"), ServiceItem: entity("ServiceItem") };
    const culto = { title: "Culto de Natal", date: "2026-12-24", startTime: "20:00", location: "Templo", gerar: { id: "e1", created_at: "2026-10-01T12:00:00Z" } };
    const asBorn = store.call("Service", "fromGerar", [culto, "2026-12-01T10:00:00Z"]);
    // Every column anyone can fill, so a new one is either cleared or said to stay.
    const STAYS = ["id", "created_date", "updated_date", "created_by", "created_by_id", "title", "date", "startTime", "location", "gerar", "gerar_change",
        "time", "items", "organizationId"]; // written by nobody since the desktop app
    const fill = { text: "x", json: [{ x: 1 }], real: 3, integer: 3, boolean: true };
    const used = Object.fromEntries(Object.entries(schema.entities.Service.columns).filter(([f]) => !STAYS.includes(f)).map(([f, c]) => [f, fill[c.type]]));
    assert.ok(["theme_id", "background", "notes", "operator_notes", "worship_team", "autoplay", "status"].every((f) => f in used));
    store.call("Service", "update", [asBorn.id, used]);
    for (const [i, serviceId] of [asBorn.id, asBorn.id, "outro"].entries()) store.call("ServiceItem", "create", [{ serviceId, title: `Item ${i}`, order: i }]);
    assert.equal(await deleteCulto(entities, asBorn.id), false, "it is still there: its tab stays, and so does the church's active culto");
    const { updated_date, ...row } = store.call("Service", "get", [asBorn.id]);
    const { updated_date: _was, ...born } = asBorn;
    assert.deepEqual(row, born);
    assert.ok(updated_date > _was, "an edit: it wins over what the others had");
    assert.deepEqual(store.call("ServiceItem", "list", []).map((it) => it.serviceId), ["outro"]);
    assert.deepEqual(store.tombstones().filter((t) => t.entity === "Service"), []);
});

// Excluded, a culto made here is gone; one of the GERAR stays, emptied.
test("a culto of the GERAR that was emptied, or only opened, is not what Duplicar copies nor one of the cultos por mês", async () => {
    const { createStore } = require("../../../electron/db/store.cjs");
    const store = createStore({ file: ":memory:", schema: require("../../../electron/db/schema.json"), log: () => {} });
    const entity = (name) => new Proxy({}, { get: (_, op) => async (...args) => store.call(name, op, args) });
    const { lastService } = await import("./plannerTabs.js");
    const { servicesInPeriod } = await import("./reports.js");
    const use = (id, date) => store.call("Service", "fromGerar", [{ title: `Culto ${id}`, date, startTime: "10:00", location: "Templo", gerar: { id, created_at: "2026-10-01T12:00:00Z" } }, "2026-12-01T10:00:00Z"]);
    const item = (serviceId) => store.call("ServiceItem", "create", [{ serviceId, title: "Hino", type: "SONG" }]);
    // As the hook does: the items of the ones their own columns say nothing of.
    const unsure = (sent) => unsureCultos(store.call("Service", "list", []), sent);
    const planned = (sent) => plannedCultos(store.call("Service", "list", []), store.call("ServiceItem", "filter", [{ serviceId: { $in: unsure(sent) } }]).map((it) => it.serviceId), sent);
    const said = (sent) => [lastService(planned(sent), "2026-12-30").title, servicesInPeriod(planned(sent), null, new Date(2026, 11, 30, 12)).at(-1).count];
    const hand = store.call("Service", "create", [{ title: "À mão", date: "2026-12-20" }]);
    use("e1", "2026-12-27");
    assert.deepEqual(said(), ["À mão", 1], "opened and left; one made here counts even empty, as always");
    item("gerar-e1");
    assert.deepEqual(said(), ["Culto e1", 2]);
    await deleteCulto({ Service: entity("Service"), ServiceItem: entity("ServiceItem") }, "gerar-e1");
    assert.deepEqual(said(), ["À mão", 1]);
    // Anything of it here: Feito, a theme, or a song sent in it.
    for (const patch of [{ status: "COMPLETED" }, { theme_id: "natal" }, { worship_team: [{ member_name: "Ana" }] }]) {
        store.call("Service", "update", ["gerar-e1", patch]);
        assert.deepEqual(said(), ["Culto e1", 2], JSON.stringify(patch));
        assert.deepEqual(unsure(), [], "the row says it: its items are not asked for");
        store.call("Service", "update", ["gerar-e1", { status: "DRAFT", theme_id: "", worship_team: [] }]);
        assert.deepEqual(said(), ["À mão", 1]);
    }
    assert.equal(said([{ service_id: "gerar-e1" }])[1], 2);
    assert.deepEqual([unsure(), unsure([{ service_id: "gerar-e1" }])], [["gerar-e1"], []], "never one made here");
    assert.ok(planned().some((s) => s.id === hand.id));
    // Both doors of Duplicar and the chart read them.
    const read = (name) => fs.readFileSync(new URL(`../../components/console/${name}`, import.meta.url), "utf8");
    assert.match(read("ServicePlanner.jsx"), /lastService\(planned, today\(\)\)/);
    assert.match(read("ServicePlanner.jsx"), /const previous = planned\.filter\(/);
    assert.match(read("ReportsView.jsx"), /servicesInPeriod\(held, since\)/);
    // In a window of its own nobody else hears the items, and under "serviceItems" each one changed read them all.
    const hook = /export function usePlannedCultos[\s\S]*?\n}\n/.exec(read("useConsoleData.js"))[0];
    assert.match(hook, /followSetlists\(client, \(\) => asked\.current, \(cb\) => keryx\.entities\.ServiceItem\.subscribe\(cb\)\)/);
    assert.match(hook, /const queryKey = \["console", "plannedCultos", ids\];/);
});

test("emptying a culto of the GERAR: refused, its setlist stays whole; an item that would not go is said, for the culto stays on screen", async () => {
    const id = "gerar-e1";
    const items = [{ id: "1", serviceId: id }, { id: "2", serviceId: id }, { id: "3", serviceId: id }];
    const cleared = [];
    const store = (fails) => {
        const it = fakeStore({ items, fails });
        return { ...it, Service: { update: async (which, patch) => { if (fails.includes("culto")) throw new Error("O banco não respondeu."); cleared.push([which, patch.status]); } } };
    };
    for (const fails of [["culto"], ["filter"]]) {
        const it = store(fails);
        await assert.rejects(deleteCulto(it, id), /não respondeu/);
        assert.equal(it.rows.length, 3, fails[0]);
    }
    assert.deepEqual(cleared, [], "the items could not be read: nothing was touched");
    const part = store(["2"]);
    await assert.rejects(deleteCulto(part, id), /não respondeu/);
    assert.deepEqual(part.rows.map((r) => r.id), ["2"], "the others went");
    assert.deepEqual(cleared, [[id, "DRAFT"]]);
});
