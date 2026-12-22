import { test } from "node:test";
import assert from "node:assert/strict";
import { deleteRows } from "./deleteRows.js";

// A store of plain rows with the calls deleteRows makes.
function fakeStore(tables) {
    const of = (name) => (tables[name] ||= []);
    const entities = new Proxy({}, { get: (_, name) => ({
        list: async () => of(name).map((r) => structuredClone(r)),
        update: async (id, patch) => { Object.assign(of(name).find((r) => r.id === id), structuredClone(patch)); },
        delete: async (id) => {
            const i = of(name).findIndex((r) => r.id === id);
            if (i < 0) throw new Error("Registro não encontrado.");
            of(name).splice(i, 1);
        },
    }) });
    return { tables, deps: { entities, me: async () => tables.User?.[0] || null, takeOutMany: async (items) => { for (const it of items) await entities.ServiceItem.delete(it.id); } } };
}
const run = async (store, args, { yes = true, meanwhile = null } = {}) => {
    const said = [];
    let asked = null;
    const gone = await deleteRows(store.deps, { say: (t) => said.push(t), confirm: async (q) => { asked = q; meanwhile?.(); return yes; }, ...args });
    return { said, asked, gone };
};
const culto = { id: "dom", title: "Domingo", date: "2026-10-20" };

test("an item that entered a setlist while the question was open goes too (DEZ-406)", async () => {
    const video = { id: "m1", type: "video", title: "Abertura" };
    const s = fakeStore({ Media: [video], Service: [culto], ServiceItem: [{ id: "i0", serviceId: "dom", type: "SONG", contentId: "s1" }] });
    const { asked, said } = await run(s, { entity: "Media", kind: "media", rows: [video] }, {
        meanwhile: () => s.tables.ServiceItem.push({ id: "i9", serviceId: "dom", type: "VIDEO", contentId: "m1" }),
    });
    assert.deepEqual(asked.warn, [], "nothing used it when it was asked");
    assert.deepEqual(s.tables.ServiceItem.map((i) => i.id), ["i0"], "no item left pointing at nothing");
    assert.deepEqual(said, ["Excluído: 1 arquivo. 1 item que acabou de entrar na setlist saiu também."]);
});

test("a Setlist that could not be read for the question: its items leave, none is said to have just entered", async () => {
    const video = { id: "m1", type: "video", title: "Abertura" };
    const s = fakeStore({ Media: [video], Service: [culto], ServiceItem: [{ id: "i1", serviceId: "dom", type: "VIDEO", contentId: "m1" }] });
    let fails = true;
    const { entities } = s.deps;
    s.deps.entities = new Proxy({}, { get: (_, name) => (name !== "ServiceItem" ? entities[name] : { ...entities[name], list: async () => { if (fails) { fails = false; throw new Error("ocupado"); } return entities[name].list(); } }) });
    const { said } = await run(s, { entity: "Media", kind: "media", rows: [video] });
    assert.deepEqual(s.tables.ServiceItem, []);
    assert.deepEqual(said, ["Excluído: 1 arquivo."]);
});

test("Excluir… takes the item out of the modelos de culto, and the question says so (DEZ-379)", async () => {
    const song = { id: "s1", title: "Hino antigo" };
    const s = fakeStore({
        Song: [song, { id: "s2", title: "Outro" }], Service: [culto], ServiceItem: [],
        ServiceTemplate: [
            { id: "t1", name: "Culto de domingo", items: [{ type: "SONG", title: "Outro", contentId: "s2", order: 0 }, { type: "SONG", title: "Hino antigo", contentId: "s1", order: 1 }, { type: "TIMER", title: "Oferta", contentId: "", order: 2 }] },
            { id: "t2", name: "Ceia", items: [{ type: "SONG", title: "Outro", contentId: "s2", order: 0 }] },
        ],
    });
    const { asked, said } = await run(s, { entity: "Song", kind: "song", rows: [song] });
    assert.deepEqual(asked.warn, ["Ela está em 1 modelo de culto: sai de lá também."]);
    assert.deepEqual(s.tables.ServiceTemplate[0].items.map((i) => [i.title, i.order]), [["Outro", 0], ["Oferta", 1]]);
    assert.equal(s.tables.ServiceTemplate[1].items.length, 1);
    assert.deepEqual(said, ["Excluída: 1 música."]);
    // No = nothing moves.
    const other = s.tables.Song[0];
    await run(s, { entity: "Song", kind: "song", rows: [other] }, { yes: false });
    assert.equal(s.tables.ServiceTemplate[1].items.length, 1);
    // One that could not be deleted keeps its places.
    const { said: failed } = await run(s, { entity: "Song", kind: "song", rows: [other], remove: async () => { throw new Error("disco"); } });
    assert.equal(s.tables.ServiceTemplate[1].items.length, 1);
    assert.match(failed[0], /não pôde ser excluída/);
});

test("a playback with versions deleted: its song goes on with the default's file (DEZ-381)", async () => {
    const G = "http://h/media/g.mp3";
    const A = "http://h/media/a.mp3";
    const row = { id: "m1", type: "audio", title: "Santo", file_url: A, take_id: "a", takes: [{ id: "g", key: "G", file_url: G }, { id: "a", key: "A", vocal: "noback", file_url: A }] };
    // The song was tied to the first file; the default changed since.
    const s = fakeStore({ Media: [row], Song: [{ id: "s1", title: "Santo", audio_url: G }], Service: [culto], ServiceItem: [{ id: "i1", serviceId: "dom", type: "SONG", title: "Santo", contentId: "s1", take_id: "g" }], ServiceTemplate: [] });
    const { asked } = await run(s, { entity: "Media", kind: "media", rows: [row] });
    assert.deepEqual(asked.warn, ["“Santo” está na versão G na setlist de Domingo 20/10: volta para a padrão.", "“Santo” usa este playback: fica só com a versão padrão, as outras saem."]);
    assert.equal(s.tables.Song[0].audio_url, A, "what it played stays what it plays");
    assert.equal(s.tables.ServiceItem.length, 1, "the song stays in the Setlist");
});

test("the default theme deleted: the question and the toast say the songs go to the factory look (DEZ-382)", async () => {
    const themes = [{ id: "t1", name: "Azul", is_default: true }, { id: "t2", name: "Verde" }];
    const s = fakeStore({ ProjectionTheme: structuredClone(themes) });
    const { asked, said, gone } = await run(s, { entity: "ProjectionTheme", kind: "theme", rows: [themes[0]], nameOf: (t) => t.name });
    assert.deepEqual(asked.warn, ["Azul é o tema padrão: sem ele, as músicas saem no estilo de fábrica até você marcar outro."]);
    assert.deepEqual(said, ["Excluído: 1 tema. Sem tema padrão: vale o estilo de fábrica."]);
    assert.deepEqual(gone.map((t) => t.id), ["t1"]);
    assert.deepEqual((await run(s, { entity: "ProjectionTheme", kind: "theme", rows: [themes[1]] })).said, ["Excluído: 1 tema."]);
});
