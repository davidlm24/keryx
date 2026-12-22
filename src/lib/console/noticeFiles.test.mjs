// node --test src/lib/console/noticeFiles.test.mjs   (npm test)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { markNotices, noticeHere, noticeGone } from "./noticeFiles.js";
import { stageFromPiece, stageFromPieceList } from "./stage.js";
import { sendBlock, preparedSay } from "./sendBlock.js";
import { refreshedPreview, prevAfterNoticeSave } from "./mediaPreview.js";
import { sequenceSay } from "./noticeList.js";
import { libraryPage } from "./remote.js";

const F = (name) => `keryx-media://${name}`;
const at = "2026-12-20T10:00:00.000Z";
const aviso = (id, extra = {}) => ({ id, type: "image_text", title: id, text: id, duration: 20, updated_date: at, ...extra });
const states = (o) => new Map(Object.entries(o).map(([k, v]) => [F(k), v]));
const marked = (row, o) => markNotices([row], states(o))[0];
const pic = (url, extra = {}) => ({ url: F(url), type: "image", duration: 5, ...extra });

test("an aviso without its picture does not go on air, and says so, as a video does (mark 35b)", () => {
    const row = aviso("Retiro", { background_image: F("foto.jpg") });
    const st = stageFromPiece(marked(row, { "foto.jpg": "missing" }));
    assert.equal(st.missing, true);
    assert.deepEqual(sendBlock(st), { status: 409, code: "missing", message: "Arquivo não encontrado: Retiro. Edite o aviso." });
    assert.equal(preparedSay(st), "Arquivo não encontrado: Retiro. Edite o aviso.");
    assert.equal("gone" in st.args.item, false, "the screens never get the mark");
    // Here, still coming, or nobody looked yet: it goes as always.
    for (const o of [{ "foto.jpg": "here" }, { "foto.jpg": "syncing" }, {}]) {
        assert.equal(marked(row, o), row);
        assert.equal(sendBlock(stageFromPiece(row)), null);
    }
    // One with no picture at all is drawn on black, and goes.
    assert.equal(noticeGone(marked(aviso("a"), { "foto.jpg": "missing" })), false);
});

test("its clip is what covers the screen: gone, it does not go; here, the picture under it does not matter", () => {
    const row = aviso("a", { background_image: F("foto.jpg"), background_video: F("clipe.mp4") });
    assert.equal(noticeGone(marked(row, { "clipe.mp4": "missing", "foto.jpg": "here" })), true);
    assert.equal(noticeGone(marked(row, { "clipe.mp4": "here", "foto.jpg": "missing" })), false);
});

test("without its music it goes on air and names none, so the player's is not stopped for it (marks 24 and 35b)", () => {
    const row = aviso("a", { background_image: F("foto.jpg"), background_audio: F("som.mp3") });
    const st = stageFromPiece(marked(row, { "som.mp3": "missing", "foto.jpg": "here" }));
    assert.deepEqual([st.args.item.background_audio, st.args.item.background_image, sendBlock(st)], ["", F("foto.jpg"), null]);
    assert.equal(noticeGone(marked(row, { "som.mp3": "missing" })), false, "its row says nothing");
    assert.equal(marked(row, { "som.mp3": "syncing" }), row, "still coming, it is waited for");
    // In the Prévia as the file comes back.
    const back = refreshedPreview(st, { songs: [], media: [], themes: [], pieces: [row] });
    assert.equal(back.stage.args.item.background_audio, F("som.mp3"));
});

test("in its Sequência only the part that is gone is skipped; none left, it does not go", () => {
    const row = aviso("a", { files: [pic("1.jpg"), pic("2.mp4", { type: "video" }), pic("som.mp3", { type: "audio" }), pic("3.jpg")] });
    const some = noticeHere(marked(row, { "2.mp4": "missing", "som.mp3": "missing" }));
    assert.equal(some.missing, false);
    assert.deepEqual(some.item.files.map((f) => f.url), [F("1.jpg"), F("som.mp3"), F("3.jpg")], "a sound does not hold it");
    assert.equal(row.files.length, 4, "the row is never changed");
    assert.equal(noticeGone(marked(row, { "1.jpg": "missing", "2.mp4": "missing", "3.jpg": "missing" })), true);
});

test("Tocar todos skips the aviso without its picture, and refuses only when none is left", () => {
    const rows = markNotices([aviso("a", { background_image: F("a.jpg") }), aviso("b"), aviso("c")], states({ "a.jpg": "missing" }));
    const st = stageFromPieceList(rows);
    assert.deepEqual(st.args.playlist.map((p) => p.id), ["b", "c"]);
    assert.deepEqual([st.id, st.title, Boolean(st.missing)], ["pieces:b,c", "2 avisos em sequência", false]);
    const none = stageFromPieceList(rows.slice(0, 1));
    assert.equal(none.missing, true);
    assert.match(sendBlock(none).message, /^Arquivo não encontrado: .*Edite os avisos\.$/);
});

test("the Prévia follows the file: gone while it waits there, and back again", () => {
    const row = aviso("a", { background_image: F("a.jpg") });
    const gone = marked(row, { "a.jpg": "missing" });
    const lib = (...pieces) => ({ songs: [], media: [], themes: [], pieces });
    const prepared = { ...stageFromPiece(row) };
    prepared.args = { ...prepared.args, ref: { serviceItemId: "i1" } };
    const lost = refreshedPreview(prepared, lib(gone));
    assert.deepEqual([lost.stage.missing, lost.ready, lost.stage.args.ref.serviceItemId], [true, false, "i1"]);
    assert.equal(refreshedPreview(lost.stage, lib(gone)), null, "said once, never built again for the same");
    const back = refreshedPreview(lost.stage, lib(row));
    assert.deepEqual([Boolean(back.stage.missing), back.ready, back.stage.args.ref.serviceItemId], [false, true, "i1"]);
    assert.equal(refreshedPreview(back.stage, lib(row)), null);
    // A sequence too: the part that came back is in it again.
    const seq = [aviso("a", { background_image: F("a.jpg") }), aviso("b")];
    const all = stageFromPieceList(seq);
    const less = refreshedPreview(all, lib(...markNotices(seq, states({ "a.jpg": "missing" }))));
    assert.deepEqual(less.stage.args.playlist.map((p) => p.id), ["b"]);
    assert.deepEqual(refreshedPreview(less.stage, lib(...seq)).stage.args.playlist.map((p) => p.id), ["a", "b"]);
    // Saved with another picture: the one just saved goes.
    const saved = prevAfterNoticeSave(lost.stage, { ...row, background_image: F("b.jpg"), updated_date: "2026-12-21T10:00:00.000Z" });
    assert.deepEqual([Boolean(saved.missing), saved.args.ref.serviceItemId], [false, "i1"]);
});

test("Tocar todos with one that never ends and one without its picture: each stays out for its own reason", () => {
    const rows = [aviso("a", { background_image: F("a.jpg") }), aviso("b"), aviso("Zero", { duration: 0 }), aviso("d")];
    const some = markNotices(rows, states({ "a.jpg": "missing" }));
    const lib = (pieces) => ({ songs: [], media: [], themes: [], pieces });
    const ids = (st) => st.args.playlist.map((p) => p.id);
    const st = stageFromPieceList(some);
    assert.deepEqual([ids(st), st.left, Boolean(st.missing)], [["b", "d"], ["Zero"], false]);
    assert.equal(sequenceSay(st), "Tocando 2 avisos. “Zero” ficou de fora: não tem duração.", "never says the picture's is the duration's");
    // The picture is back: it goes round again, and the other is still named once.
    const back = refreshedPreview(st, lib(rows)).stage;
    assert.deepEqual([ids(back), back.left], [["a", "b", "d"], ["Zero"]]);
    // The other gets its duration: in, with the one without its picture still out.
    const timed = prevAfterNoticeSave(st, { ...rows[2], duration: 10 });
    assert.deepEqual([ids(timed), timed.left], [["b", "Zero", "d"], undefined]);
    // Only the one that never ends has its files: nothing to play, refused.
    const none = stageFromPieceList([some[0], some[2]]);
    assert.equal(none.missing, true);
    assert.equal(sendBlock(none).code, "missing");
});

test("a sequence of the history keeps its place and its name as a file goes and comes back", () => {
    const rows = [aviso("a", { background_image: F("a.jpg") }), aviso("b"), aviso("c")];
    const lib = (pieces) => ({ songs: [], media: [], themes: [], pieces });
    const made = stageFromPieceList(rows);
    const was = { ...made, id: "hist:1", meta: "Esteve no ar", args: { ...made.args, index: 2 } };
    const seen = (st) => [st.id, st.meta, st.args.playlist[st.args.index].id, st.args.playlist.length];
    const less = refreshedPreview(was, lib(markNotices(rows, states({ "a.jpg": "missing" })))).stage;
    assert.deepEqual(seen(less), ["hist:1", "Esteve no ar", "c", 2]);
    assert.deepEqual(seen(refreshedPreview(less, lib(rows)).stage), ["hist:1", "Esteve no ar", "c", 3]);
    // The one it was at is the one that is gone: from the beginning.
    const first = { ...was, args: { ...was.args, index: 0 } };
    assert.deepEqual(seen(refreshedPreview(first, lib(markNotices(rows, states({ "a.jpg": "missing" })))).stage), ["hist:1", "Esteve no ar", "b", 2]);
});

test("the phone hears it too, and a Setlist item is built from the marked row", () => {
    const row = marked(aviso("a", { background_image: F("a.jpg") }), { "a.jpg": "missing" });
    assert.deepEqual(libraryPage({ tab: "pieces", pieces: [row, aviso("b")] }).rows.map((i) => i.st), ["missing", "ok"]);
    const read = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), "utf8");
    assert.match(read("components/console/useBuildStage.js"), /pieces\.find/);
    for (const f of ["pages/Console.jsx", "components/console/PanelPage.jsx"]) assert.match(read(f), /useBuildStage\(\{[^}]*pieces: data\.pieces/, f);
});
