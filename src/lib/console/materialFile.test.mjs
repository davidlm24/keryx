import test from "node:test";
import assert from "node:assert/strict";
import { materialUrl, materialFile } from "./materialFile.js";
import { stageFromMaterial, stageFromMedia } from "./stage.js";
import { sendBlock } from "./sendBlock.js";
import { refreshedPreview } from "./mediaPreview.js";

const LINK = "https://www.youtube.com/watch?v=dQw4w9WgXcQ";
const FILE = "http://127.0.0.1:7700/media/licao.mp4";
const lesson = { id: "bm1", type: "video", title: "A arca", description: "Perguntar antes", video_url: LINK };
const down = { id: "m1", type: "video", title: "Vídeo do YouTube", file_url: FILE, source_url: LINK, duration: 90, thumbnail_url: "http://127.0.0.1:7700/media/p.webp", missing: false };

test("a material plays the file its Mídia row has now: a link downloaded after it was saved (DEZ-338)", () => {
    assert.equal(stageFromMaterial(lesson, []).args.url, LINK);
    const s = stageFromMaterial(lesson, [down]);
    assert.equal(s.args.url, FILE);
    assert.equal(s.args.kind, "video", "never YouTube's player any more");
    assert.equal(s.args.id, "bm1", "it is still the material: the Escola's list marks it on air by this id");
    assert.deepEqual([s.id, s.title, s.args.title, s.meta, s.notes], ["material:bm1", "A arca", "A arca", "Vídeo", "Perguntar antes"]);
    assert.equal(s.args.duration, 90);
    assert.equal(s.args.poster, down.thumbnail_url);
    // The row's own cut and its default version are the file's, wherever it plays.
    assert.equal(stageFromMaterial(lesson, [{ ...down, start_at: 12 }]).args.position, 12);
    const takes = [{ id: "a", file_url: "http://127.0.0.1:7700/media/antes.mp4" }, { id: "b", file_url: FILE }];
    assert.equal(stageFromMaterial({ ...lesson, video_url: takes[0].file_url }, [{ ...down, takes, take_id: "b" }]).args.url, FILE);
    // A lyric synced to that file is the Mídia item's, not the lesson's.
    assert.equal(s.kind, stageFromMedia(down).kind);
});

test("a material whose file is not on this computer is refused, as any Mídia item (DEZ-338)", () => {
    const own = { ...lesson, video_url: FILE };
    const gone = stageFromMaterial(own, [{ ...down, missing: true }]);
    assert.equal(gone.missing, true);
    assert.equal(sendBlock(gone).code, "missing");
    // Brought with "Do computador…": no row in the Mídia, only what the disk said of the address.
    assert.equal(stageFromMaterial(own, [{ file_url: FILE, missing: true }]).missing, true);
    assert.equal(stageFromMaterial(own, [{ file_url: FILE, missing: false }]).missing, false);
    assert.equal(stageFromMaterial(own, [{ file_url: FILE }]).missing, false, "nobody looked yet: never gone by that");
    // One the sync is still bringing is refused by its address (pendingUrls), and goes when it is here.
    const coming = stageFromMaterial(own, [{ ...down, missing: true, syncing: true }]);
    assert.equal(coming.missing, false);
    assert.equal(sendBlock(coming, { pending: new Set([FILE]) }).code, "syncing");
    assert.equal(sendBlock(coming), null);
    const picture = { id: "bm2", type: "image", title: "Mapa", image_url: "http://127.0.0.1:7700/media/mapa.png" };
    assert.equal(stageFromMaterial(picture, [{ id: "m2", type: "image", file_url: picture.image_url, missing: true }]).missing, true);
    assert.equal(stageFromMaterial({ ...lesson, video_url: "" }, [down]).missing, true, "no file chosen");
});

test("materialUrl and materialFile: only a video or a picture has one", () => {
    assert.equal(materialUrl(lesson), LINK);
    assert.equal(materialUrl({ type: "slides", video_url: LINK }), "");
    assert.equal(materialFile({ type: "quiz" }, [down]), null);
    assert.equal(materialUrl(null), "");
});

test("the Prévia's material follows its file: found again, or downloaded while it waited (DEZ-338)", () => {
    const own = { ...lesson, video_url: FILE };
    const waiting = stageFromMaterial(own, [{ ...down, missing: true }]);
    const data = (materials, media) => ({ songs: [], themes: [], pieces: [], materials, media });
    assert.equal(refreshedPreview(waiting, data([own], [{ ...down, missing: true }])), null);
    // Localizar… gave the row, and the material with it, another file.
    const NEW = "http://127.0.0.1:7700/media/achado.mp4";
    const again = refreshedPreview({ ...waiting, args: { ...waiting.args, ref: { serviceItemId: "i1" } } }, data([{ ...own, video_url: NEW }], [{ ...down, file_url: NEW }]));
    assert.equal(again.ready, true);
    assert.equal(again.stage.args.url, NEW);
    assert.equal(again.stage.args.ref.serviceItemId, "i1", "it is still that Setlist item");
    // Brought with "Do computador…", no Mídia row has it: the Mídia alone never says it is here.
    const loose = stageFromMaterial(own, [{ file_url: FILE, missing: true }]);
    assert.equal(refreshedPreview(loose, data([own], [])), null);
    assert.equal(refreshedPreview(loose, { ...data([own], []), materialMedia: [{ file_url: FILE, missing: true }] }), null);
    assert.equal(refreshedPreview(loose, { ...data([own], []), materialMedia: [{ file_url: FILE }] }), null, "nobody looked yet");
    assert.equal(refreshedPreview(loose, { ...data([own], []), materialMedia: [{ file_url: FILE, missing: false }] }).ready, true);
    // Downloaded.
    const link = { ...down, file_url: LINK, source_url: undefined };
    const prepared = stageFromMaterial(lesson, [link]);
    assert.equal(refreshedPreview(prepared, data([lesson], [link])), null);
    const now = refreshedPreview(prepared, data([lesson], [down]));
    assert.equal(now.ready, false);
    assert.equal(now.stage.args.url, FILE);
    // Saved here with another file, the list still catching up: what was just prepared stays.
    const saved = stageFromMaterial({ ...lesson, video_url: "http://127.0.0.1:7700/media/outro.mp4" }, [down]);
    assert.equal(refreshedPreview(saved, data([lesson], [down])), null);
    assert.equal(refreshedPreview(stageFromMaterial({ id: "q", type: "text", title: "T", slides: [{ text: "x" }] }), data([], [])), null);
});
