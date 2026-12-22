// node --test src/lib/console/gerarFile.test.mjs   (npm test)
import test from "node:test";
import assert from "node:assert/strict";
import { importGerarFile } from "./gerarFile.js";

const BASE = "http://127.0.0.1:7700/media/";
const ITEM = { type: "file", requestId: "r1", attachmentId: "a1", fileName: "u.mp4", name: "Bondade.mp4" };

function table() {
    const rows = [];
    return {
        rows,
        filter: async (q) => rows.filter((r) => Object.entries(q).every(([k, v]) => r[k] === v)),
        create: async (data) => { const row = { ...data, id: `m${rows.length + 1}` }; rows.push(row); return row; },
        update: async (id, patch) => Object.assign(rows.find((r) => r.id === id), patch),
    };
}

test("a file of the GERAR: one Media row, tied to the pedido, its codec read; answered by its attachment", async () => {
    const media = table();
    const tied = [];
    const pedidos = [{ id: "p1", sender: "Ana" }, { id: "p2", songId: "s1" }, { id: "p3", mediaId: "m0" }];
    const got = await importGerarFile(ITEM, { base: BASE, pedidos, media, tie: async (p, id) => tied.push([p.id, id]), codecOf: async () => ({ video_codec: "hvc1" }) });
    assert.deepEqual(got, { key: "a1", id: "m1" });
    assert.equal(media.rows[0].file_url, `${BASE}u.mp4`);
    assert.equal(media.rows[0].video_codec, "hvc1");
    assert.deepEqual(tied, [["p1", "m1"]], "never over a song or a file it already has");
});

test("the same file handed over twice (the first answer came late) makes one row (DEZ-082)", async () => {
    const media = table();
    const pedido = { id: "p1" };
    const deps = { base: BASE, pedidos: [pedido], media, tie: async (p, id) => { p.mediaId = id; }, codecOf: async () => null };
    await importGerarFile(ITEM, deps);
    assert.deepEqual(await importGerarFile(ITEM, deps), { key: "a1", id: "m1" });
    assert.equal(media.rows.length, 1);
    assert.equal(pedido.mediaId, "m1");
});

test("the row is there before the codec is read: a slow file never hides it from the next hand-over", async () => {
    const media = table();
    let seen = -1;
    await importGerarFile(ITEM, { base: BASE, media, tie: async () => {}, codecOf: async () => { seen = media.rows.length; throw new Error("sem resposta"); } });
    assert.equal(seen, 1);
    assert.equal(media.rows.length, 1, "a codec that cannot be read is no failure");
});

test("a name the Mídia does not take makes nothing", async () => {
    const media = table();
    assert.equal(await importGerarFile({ ...ITEM, name: "letra.docx" }, { base: BASE, media, tie: async () => {}, codecOf: async () => null }), null);
    assert.equal(media.rows.length, 0);
});
