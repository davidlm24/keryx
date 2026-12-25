// node --test electron/gerarLibrary.test.cjs   (npm test)
// The KERYX library in the GERAR (owner 2026-11-18, contract C8), with the
// GERAR faked: the two RPCs of the device record what they get.
const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createGerarLibrary, libraryItem, libraryIndex, lyricNames, coverType, PAGE, RETRY_MS, COVER_MAX } = require("./gerarLibrary.cjs");

const media = (id, extra = {}) => ({ id, title: `Item ${id}`, type: "video", file_url: `keryx-media://${id}.mp4`, duration: 241.6, category: "Louvor", updated_date: "2026-11-18T10:00:00Z", description: "segredo da igreja", ...extra });

// Every call in order: `calls` the RPCs that write, `log` the whole trail
// (the RPCs' names, the covers' uploads and deletions).
const noFunction = () => Object.assign(new Error("no function"), { pg: "PGRST202", status: 404 });
function setup({ rows = [], songs = [], on = true, receive = true, rpc = () => null, storage = () => null, unused = () => [], refuses = false, mediaDir = "" } = {}) {
    const data = { gerar: { device: { id: "dev-1" } } };
    const settings = { get: (k, d) => (data[k] === undefined ? d : data[k]), set: (k, v) => { data[k] = v; if (refuses) throw new Error("EPERM: operation not permitted, rename"); }, keep: (k, v) => { data[k] = v; } };
    const calls = [];
    const trail = [];
    const bucket = new Set();
    const state = { refused: null, changed: 0 };
    const link = {
        status: () => ({ configured: true, state: on ? "on" : "offline", device: { id: "dev-1" }, receive }),
        rpc: async (name, args) => {
            trail.push(name);
            const out = name === "list_unused_keryx_covers" ? unused(trail) : (calls.push({ name, args }), rpc(name, args));
            if (out instanceof Error) throw out;
            return out;
        },
        storage: async (method, path, opts) => {
            const out = storage(method, path, opts);
            if (out instanceof Error) { trail.push(`${method} ${path} !`); throw out; }
            if (path.startsWith("object/list/")) return [...bucket].map((name) => ({ name }));
            trail.push(method === "DELETE" ? `DELETE ${opts.json.prefixes.join(",")}` : `${method} ${path}`);
            if (method === "POST") bucket.add(path.split("/").pop());
            return out;
        },
        refused: (r) => { state.refused = r; },
        changed: () => { state.changed += 1; },
    };
    const store = { call: (entity, op) => { assert.ok(["Media", "Song"].includes(entity)); assert.equal(op, "list"); return entity === "Song" ? songs : rows; } };
    const timers = [];
    const said = [];
    const lib = createGerarLibrary({ link, store, settings, mediaDir, log: (m) => said.push(m), timers: { setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length; }, clearTimeout: () => {} }, now: () => Date.parse("2026-11-18T12:00:00Z") });
    return { lib, data, calls, trail, bucket, state, said, rows, songs, fire: () => timers.shift()?.fn(), timers };
}
// The files are real ones (the thread pool), so a moment of the clock too.
const settle = async () => { for (let i = 0; i < 20; i += 1) await new Promise((r) => setTimeout(r, 2)); };
const lyric = (title, file, extra = {}) => ({ id: `s-${title}`, title, audio_url: file, slides: [{ text: "o texto da letra", start: 12.5 }], ...extra });

test("only videos, audios and YouTube links go, as text; never a background, a font, a picture or a description", () => {
    assert.deepEqual(libraryItem(media("a")), { media_id: "a", title: "Item a", kind: "video", duration_seconds: 242, category: "Louvor", updated_at: "2026-11-18T10:00:00Z" });
    assert.equal(libraryItem(media("y", { file_url: "https://youtu.be/dQw4w9WgXcQ", duration: 0 })).kind, "youtube");
    assert.equal(libraryItem(media("y", { duration: 0 })).duration_seconds, null);
    assert.equal(libraryItem(media("s", { type: "audio", file_url: "keryx-media://s.mp3", category: "worship" })).category, "Louvor", "an old key reads as the church's name");
    assert.equal(libraryItem(media("x", { category: "Testemunho" })), null, "only Louvor is shared");
    assert.equal(libraryItem(media("b", { category: "background" })), null);
    assert.equal(libraryItem(media("f", { type: "font", category: "font" })), null);
    assert.equal(libraryItem(media("i", { type: "image" })), null);
    assert.equal(libraryItem(media("p", { type: "pdf" })), null);
    assert.equal(libraryItem(media("t", { title: "   " })), null);
    assert.ok(!JSON.stringify(libraryIndex([media("a")])).includes("segredo"), "the description never goes");
    assert.ok(!JSON.stringify(libraryIndex([media("a")])).includes("keryx-media"), "nor the file");
});

test("published in pages of 500, then the whole list of ids that stay", async () => {
    const rows = Array.from({ length: 1001 }, (_, i) => media(`m${String(i).padStart(4, "0")}`));
    const t = setup({ rows });
    assert.equal(await t.lib.publish(), true);
    assert.deepEqual(t.calls.map((c) => [c.name, c.args._items ? c.args._items.length : c.args._keep.length]), [["upsert_keryx_library", PAGE], ["upsert_keryx_library", PAGE], ["upsert_keryx_library", 1], ["prune_keryx_library", 1001]]);
    assert.equal(t.data.gerar.library.count, 1001);
    assert.equal(t.data.gerar.library.at, "2026-11-18T12:00:00.000Z");
    assert.equal(t.state.changed, 1, "Andamento learns the count");
});

test("the same index is not sent again; a change in the Mídia is, 30 s after it stops", async () => {
    const rows = [media("a")];
    const t = setup({ rows });
    await t.lib.publish();
    await t.lib.publish();
    assert.equal(t.calls.length, 2, "one upsert and one prune, once");
    rows.push(media("b"));
    t.lib.schedule();
    await t.fire();
    await settle();
    assert.equal(t.calls.filter((c) => c.name === "prune_keryx_library").length, 2);
    assert.deepEqual(t.calls.at(-1).args._keep, ["a", "b"]);
});

test("not connected, or Receber off on this computer: nothing is published", async () => {
    for (const opts of [{ on: false }, { receive: false }]) {
        const t = setup({ rows: [media("a")], ...opts });
        assert.equal(await t.lib.publish(), false);
        assert.equal(t.calls.length, 0);
    }
});

test("42501: precisa de você; no internet: nothing kept as published, the next time sends it", async () => {
    const t = setup({ rows: [media("a")], rpc: () => Object.assign(new Error("no"), { pg: "42501", status: 403 }) });
    assert.equal(await t.lib.publish(), false);
    assert.equal(t.state.refused, "revoked");
    let first = true;
    const u = setup({ rows: [media("a")], rpc: () => (first ? (first = false, Object.assign(new Error("fora"), { code: "offline", status: 503 })) : null) });
    assert.equal(await u.lib.publish(), false);
    assert.equal(u.data.gerar.library, undefined);
    assert.equal(await u.lib.publish(), true);
});

test("the missing C8 RPC retries after five minutes without a Mídia change", async () => {
    let missing = true;
    const t = setup({ rows: [media("a")], unused: () => (missing ? noFunction() : []), rpc: () => (missing ? noFunction() : null) });
    assert.equal(await t.lib.publish(), false);
    assert.equal(t.timers.length, 1);
    assert.equal(t.timers[0].ms, RETRY_MS);
    missing = false;
    t.fire();
    await settle();
    assert.deepEqual(t.calls.map((c) => c.name), ["upsert_keryx_library", "upsert_keryx_library", "prune_keryx_library"]);
    assert.equal(t.data.gerar.library.count, 1);
});

test("a disk that refuses settings.json: published all the same, said, and not sent again (EXT-002)", async () => {
    const t = setup({ rows: [media("a")], refuses: true });
    assert.equal(await t.lib.publish(), true);
    assert.equal(t.state.changed, 1, "Andamento learns the count");
    assert.equal(await t.lib.publish(), false);
    assert.equal(t.calls.length, 2, "one upsert and one prune");
    assert.doesNotThrow(() => t.lib.reset());
});

const JPEG = (tail) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from(tail)]);
const nameOf = (bytes, ext = "jpg") => `${crypto.createHash("sha256").update(bytes).digest("hex")}.${ext}`;
function folder(t, files) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "keryx-capas-"));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    for (const [name, bytes] of Object.entries(files)) fs.writeFileSync(path.join(dir, name), bytes);
    return dir;
}

test("a synced lyric takes a file of any category, its own category's name left here; only the lyric's NAME goes", async () => {
    const rows = [
        media("a"),
        media("t", { category: "Testemunho" }),
        media("x", { category: "Testemunho" }),
        media("v", { category: "Avisos", takes: [{ id: "1", file_url: "keryx-media://v.mp4" }, { id: "2", file_url: "keryx-media://v-tom-a.mp4" }] }),
    ];
    const songs = [
        lyric("Bondade", "keryx-media://t.mp4", { lyrics: "o texto da letra" }),
        lyric("Outra", "keryx-media://v-tom-a.mp4", { slides: [{ text: "o texto da letra" }], follow_mode: "marks", line_starts: [3.25] }),
        lyric("Sem marcas", "keryx-media://x.mp4", { slides: [{ text: "o texto da letra" }] }),
        lyric("Por tempo", "keryx-media://x.mp4", { follow_mode: "time" }),
    ];
    const t = setup({ rows, songs });
    await t.lib.publish();
    const sent = t.calls[0].args._items;
    assert.deepEqual(sent.map((i) => [i.media_id, i.category, i.lyric_titles]), [["a", "Louvor", []], ["t", null, ["Bondade"]], ["v", null, ["Outra"]]], "Louvor with no lyric says so ([]): one taken off there is cleared");
    const text = JSON.stringify(t.calls);
    for (const secret of ["o texto da letra", "12.5", "3.25", "Testemunho", "segredo"]) assert.ok(!text.includes(secret), secret);
});

test("at most 10 names, none twice, in order, each cut to 180 without half an emoji", () => {
    const names = lyricNames([...Array.from({ length: 12 }, (_, i) => lyric(`M${String(i).padStart(2, "0")}`, "f")), lyric("M00", "f"), lyric("  ", "f")], () => true)({ file_url: "f" });
    assert.deepEqual(names, Array.from({ length: 10 }, (_, i) => `M${String(i).padStart(2, "0")}`));
    const [cut] = lyricNames([lyric(`${"a".repeat(179)}\u{1F64F}`, "f")], () => true)({ file_url: "f" });
    assert.equal(cut, "a".repeat(179));
});

test("the lyrics of a file are the ones the console links to it, versions included, with marks followed", async () => {
    const { syncedSongsForMedia, syncedToMarks } = await import("../src/lib/console/videoSound.js");
    const row = media("v", { takes: [{ id: "2", file_url: "keryx-media://v2.mp4" }] });
    const songs = [lyric("A", "keryx-media://v.mp4"), lyric("B", "keryx-media://v2.mp4"), lyric("C", "keryx-media://v.mp4", { follow_mode: "off" }), lyric("D", "keryx-media://v.mp4", { slides: [] }), lyric("E", "keryx-media://z.mp4")];
    assert.deepEqual(lyricNames(songs, syncedToMarks)(row), syncedSongsForMedia(row, songs).filter((s) => syncedToMarks(s)).map((s) => s.title).sort());
});

test("a YouTube link carries its id, and no cover of ours; another kind has no such field", async () => {
    const t = setup({ rows: [media("a"), media("y", { file_url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ" }), media("z", { file_url: "https://youtube.com/@canal" })] });
    await t.lib.publish();
    const [a, y, z] = t.calls[0].args._items;
    assert.equal("youtube_id" in a, false);
    assert.equal(y.youtube_id, "dQw4w9WgXcQ");
    assert.equal(y.cover_path, null);
    assert.equal(z.youtube_id, null, "never an id the GERAR would refuse the page for");
});

test("covers first, by the hash of their bytes and once each; then the items, the ids that stay, and only then the leftovers go", async (tt) => {
    const still = JPEG("capa");
    const webp = Buffer.concat([Buffer.from("RIFF0000WEBP"), Buffer.from("x")]);
    const dir = folder(tt, { "1.jpg": still, "2.jpg": still, "3.jpg": webp });
    const t = setup({ mediaDir: dir, unused: (trail) => (trail.includes("prune_keryx_library") ? ["velha.jpg"] : ["em-uso.jpg"]),
        rows: [media("a", { thumbnail_url: "keryx-media://1.jpg" }), media("b", { thumbnail_url: "keryx-media://2.jpg" }), media("c", { thumbnail_url: "keryx-media://3.jpg" }), media("d")] });
    await t.lib.publish();
    assert.deepEqual(t.trail, ["list_unused_keryx_covers", `POST object/keryx-covers/${nameOf(still)}`, `POST object/keryx-covers/${nameOf(webp, "webp")}`, "upsert_keryx_library", "prune_keryx_library", "list_unused_keryx_covers", "DELETE velha.jpg"]);
    assert.deepEqual(t.calls[0].args._items.map((i) => i.cover_path), [nameOf(still), nameOf(still), nameOf(webp, "webp"), null]);
    // A new still is a new name: published again, and only it goes up.
    const next = JPEG("capa nova, maior");
    fs.writeFileSync(path.join(dir, "1.jpg"), next);
    t.trail.length = 0;
    assert.equal(await t.lib.publish(), true);
    assert.deepEqual(t.trail.filter((x) => x.startsWith("POST")), [`POST object/keryx-covers/${nameOf(next)}`]);
});

test("a cover the Storage says it already has (400) counts as sent", async (tt) => {
    const dir = folder(tt, { "1.jpg": JPEG("capa") });
    const t = setup({ mediaDir: dir, rows: [media("a", { thumbnail_url: "keryx-media://1.jpg" })], storage: (m, p) => (p.includes("/list/") ? Object.assign(new Error("no list"), { status: 400 }) : m === "POST" ? Object.assign(new Error("Duplicate The resource already exists"), { status: 400 }) : null) });
    await t.lib.publish();
    assert.equal(t.calls[0].args._items[0].cover_path, nameOf(JPEG("capa")));
    assert.equal(t.data.gerar.library.count, 1);
});

test("a cover that did not go up: the item goes without the key, and it is tried again", async (tt) => {
    const dir = folder(tt, { "1.jpg": JPEG("capa") });
    let broken = true;
    const t = setup({ mediaDir: dir, rows: [media("a", { thumbnail_url: "keryx-media://1.jpg" })], storage: (m, p) => (broken && m === "POST" && !p.includes("/list/") ? Object.assign(new Error("too big"), { status: 413 }) : null) });
    await t.lib.publish();
    assert.equal("cover_path" in t.calls[0].args._items[0], false, "the GERAR keeps the cover it has");
    assert.equal(t.data.gerar.library, undefined, "not taken as published");
    assert.equal(t.timers[0].ms, RETRY_MS);
    broken = false;
    t.fire();
    await settle();
    assert.equal(t.calls.at(-2).args._items[0].cover_path, nameOf(JPEG("capa")));
    assert.equal(t.data.gerar.library.count, 1);
});

test("a still not on this computer yet leaves the key out and is looked for again; one that is no cover is none", async (tt) => {
    const dir = folder(tt, { "gif.jpg": Buffer.from("GIF89a...."), "grande.jpg": Buffer.concat([JPEG(""), Buffer.alloc(COVER_MAX)]) });
    const t = setup({ mediaDir: dir, rows: [
        media("a", { thumbnail_url: "keryx-media://chegando.jpg" }), media("b", { thumbnail_url: "keryx-media://gif.jpg" }), media("c", { thumbnail_url: "keryx-media://grande.jpg" }),
        media("d", { thumbnail_url: "keryx-media://../settings.json" }), media("e", { thumbnail_url: "https://img.youtube.com/x.jpg" }),
    ] });
    await t.lib.publish();
    const sent = t.calls[0].args._items;
    assert.equal("cover_path" in sent[0], false);
    assert.deepEqual(sent.slice(1).map((i) => i.cover_path), [null, null, null, null]);
    assert.equal(t.timers[0].ms, RETRY_MS);
    fs.writeFileSync(path.join(dir, "chegando.jpg"), JPEG("chegou"));
    t.fire();
    await settle();
    assert.equal(t.calls.at(-2).args._items[0].cover_path, nameOf(JPEG("chegou")));
});

test("fewer items saved than sent: not taken as published, tried again", async () => {
    let saved = 1;
    const t = setup({ rows: [media("a"), media("b")], rpc: (name) => (name === "upsert_keryx_library" ? saved : null) });
    await t.lib.publish();
    assert.equal(t.data.gerar.library, undefined);
    assert.equal(t.timers[0].ms, RETRY_MS);
    saved = 2;
    t.fire();
    await settle();
    assert.equal(t.data.gerar.library.count, 2);
});

test("nothing to publish: never an empty prune, and no failure", async () => {
    const t = setup({ rows: [media("x", { category: "Avisos" })] });
    assert.equal(await t.lib.publish(), true);
    assert.deepEqual(t.calls, []);
    assert.equal(t.data.gerar.library.count, 0);
});

test("a file outside Louvor that lost its lyric is not among the ids that stay", async () => {
    const t = setup({ rows: [media("a"), media("t", { category: "Testemunho" })], songs: [lyric("Bondade", "keryx-media://t.mp4")] });
    await t.lib.publish();
    assert.deepEqual(t.calls.at(-1).args._keep, ["a", "t"]);
    t.songs.length = 0;
    await t.lib.publish();
    assert.deepEqual(t.calls.at(-1).args._keep, ["a"]);
});

test("a GERAR before the covers: the index of before, once, and all of it when the GERAR is ready", async () => {
    let old = true;
    const t = setup({ rows: [media("a"), media("t", { category: "Testemunho" })], songs: [lyric("Bondade", "keryx-media://t.mp4")], unused: () => (old ? noFunction() : []) });
    await t.lib.publish();
    assert.deepEqual(t.calls[0].args._items, [libraryItem(media("a"))], "no new field, Louvor alone");
    assert.equal(t.data.gerar.library.count, 1);
    await t.lib.publish();
    assert.equal(t.calls.length, 2, "the same index is not sent again");
    assert.equal(t.said.length, 1, "said once");
    old = false;
    assert.equal(t.timers[0].ms, RETRY_MS);
    t.fire();
    await settle();
    assert.deepEqual(t.calls[2].args._items.map((i) => i.media_id), ["a", "t"], "with nothing changed here");
});

test("leftover covers that cannot be listed or deleted never undo a publication", async () => {
    const t = setup({ rows: [media("a")], unused: (trail) => (trail.includes("prune_keryx_library") ? Object.assign(new Error("boom"), { status: 500 }) : []) });
    assert.equal(await t.lib.publish(), true);
    assert.equal(t.data.gerar.library.count, 1);
});

test("what changes while an index is on its way goes right after", async () => {
    let open;
    const gate = new Promise((r) => { open = r; });
    const t = setup({ rows: [media("a")], rpc: (name) => (name === "upsert_keryx_library" ? gate : null) });
    const first = t.lib.publish();
    await settle();
    t.rows.push(media("b"));
    t.lib.publish();
    open(null);
    await first;
    await settle();
    assert.deepEqual(t.calls.at(-1).args._keep, ["a", "b"]);
});

test("a cover's type is read from its bytes", () => {
    assert.equal(coverType(JPEG("x")).ext, "jpg");
    assert.equal(coverType(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0])).mime, "image/png");
    assert.equal(coverType(Buffer.from("RIFF0000WEBPx")).ext, "webp");
    assert.equal(coverType(Buffer.from("<svg/>")), null);
});
