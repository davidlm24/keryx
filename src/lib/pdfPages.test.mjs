import test from "node:test";
import assert from "node:assert/strict";
import { createKept, makePages } from "./pdfPages.js";

const MEDIA = "http://127.0.0.1:7700/media/";
const row = { id: "p1", type: "pdf", file_url: `${MEDIA}abc.pdf` };

// A PDF of `total` pages whose page `bad` cannot be drawn, and a media folder.
function rig({ total = 5, bad = 0 } = {}) {
    const m = new Map();
    const r = { bad, folder: new Set(), drawn: [], uploads: 0, progress: [], kept: createKept({ getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }) };
    r.make = (over = {}) => makePages(over.row || row, {
        kept: r.kept,
        render: async ({ from, onCount, onPage }) => {
            onCount(total);
            for (let n = from; n <= total; n++) {
                if (n === r.bad) throw new Error(`página ${n}`);
                r.drawn.push(n);
                if (await onPage({ n, total, blob: `b${n}`, w: 1920, h: 1080 }) === false) return;
            }
        },
        upload: async (_blob, n) => { r.uploads += 1; const url = `${MEDIA}${r.uploads}-pagina-${n}.jpg`; r.folder.add(url); return url; },
        alive: async (url) => r.folder.has(url),
        onProgress: (p) => r.progress.push(p.done),
        ...over,
    });
    return r;
}

test("a PDF that fails on a page goes on from it, and leaves no picture twice (DEZ-095)", async () => {
    const r = rig({ bad: 3 });
    await assert.rejects(r.make(), /página 3/);
    assert.equal(r.uploads, 2);
    // Tentar de novo, and the next launch.
    await assert.rejects(r.make(), /página 3/);
    await assert.rejects(r.make(), /página 3/);
    assert.equal(r.uploads, 2, "nothing new in the media folder");
    r.bad = 0;
    r.progress.length = 0;
    const pages = await r.make();
    assert.deepEqual(pages.map((p) => Number(/pagina-(\d+)/.exec(p.url)[1])), [1, 2, 3, 4, 5], "in order, none missing");
    assert.deepEqual([r.uploads, r.folder.size], [5, 5]);
    assert.deepEqual(r.progress, [2, 3, 4, 5], "the row says where it goes on from");
});

test("another file, or pictures that are gone: from page 1", async () => {
    const r = rig({ bad: 3 });
    await assert.rejects(r.make());
    r.bad = 0;
    r.drawn.length = 0;
    await r.make({ row: { ...row, file_url: `${MEDIA}other.pdf` } });
    assert.equal(r.drawn[0], 1, "Localizar… gave the row another PDF");
    r.folder.clear();
    r.drawn.length = 0;
    const pages = await r.make();
    assert.deepEqual([r.drawn[0], pages.length], [1, 5]);
});

test("every page kept but the row not written: nothing drawn again; cleared once it is", async () => {
    const r = rig({ total: 2 });
    await r.make();
    const pages = await r.make();
    assert.deepEqual([pages.length, r.uploads], [2, 2]);
    r.kept.clear("p1|abc.pdf");
    assert.deepEqual(r.kept.read("p1|abc.pdf"), []);
});

test("it rests between pages when something goes on air, and goes on later", async () => {
    const r = rig({ total: 4 });
    assert.equal(await r.make({ rest: () => r.uploads === 2 }), null);
    assert.equal(r.uploads, 2);
    assert.equal((await r.make({ rest: () => true })), null, "a page at a time");
    assert.equal((await r.make()).length, 4);
    assert.equal(r.uploads, 4);
});

test("a PDF with no pages says so; a full storage only forgets", async () => {
    await assert.rejects(rig({ total: 0 }).make(), /não tem páginas/);
    const kept = createKept({ getItem: () => "nonsense", setItem: () => { throw new Error("full"); } });
    kept.write("a", [{ file: "x.jpg", w: 1, h: 1 }]);
    assert.deepEqual(kept.read("a"), []);
});
