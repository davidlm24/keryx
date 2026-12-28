// node --test src/lib/console/noticeDraft.test.mjs   (npm test)
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { noticeFields, noticeRow, withClip, sequenceFile, unknownLengths, withLengths } from "./noticeDraft.js";
import { fileAt } from "./notice.js";
import { draftOver } from "./rowSave.js";

test("a clip brought from the computer plays whole in the Sequência (DEZ-157)", () => {
    const files = [sequenceFile({ url: "foto.jpg", type: "image" }), sequenceFile({ url: "clipe.mp4", type: "video", duration: 40 })];
    assert.deepEqual(files, [{ url: "foto.jpg", type: "image", duration: 5 }, { url: "clipe.mp4", type: "video", duration: 40 }]);
    assert.equal(fileAt(files, 5000).file.url, "clipe.mp4");
    assert.equal(fileAt(files, 44000).file.url, "clipe.mp4", "still the clip 39 s into it");
    assert.equal(fileAt(files, 45000).file.url, "foto.jpg");
    // Not read (yet): never the picture's 5 s, the screens' own 15.
    const unknown = sequenceFile({ url: "clipe.mp4", type: "video", duration: 0 });
    assert.equal("duration" in unknown, false);
    assert.equal(fileAt([files[0], unknown], 19000).file.url, "clipe.mp4");
});

test("the avisos saved with every clip at 5 s get its real length; the rest stays", () => {
    const files = [{ url: "foto.jpg", type: "image", duration: 5 }, { url: "a.mp4", type: "video", duration: 5 }, { url: "b.mp4", type: "video", duration: 22 }, { url: "c.mp4", type: "video" }, { url: "d.mp4", type: "video", duration: 15 }];
    assert.deepEqual(unknownLengths(files), ["a.mp4", "c.mp4", "d.mp4"]);
    assert.deepEqual(withLengths(files, { "a.mp4": 40, "c.mp4": 12, "d.mp4": 90, "b.mp4": 1 }).map((f) => f.duration), [5, 40, 22, 12, 90]);
    // Not readable here, or really 5 s: the same list, nothing to save.
    assert.equal(withLengths(files, { "a.mp4": 5, "c.mp4": 0, "d.mp4": 15 }), files);
    assert.deepEqual(unknownLengths(undefined), []);
    assert.deepEqual(withLengths(null, {}), []);
});

test("a file on its way into the Sequência has its row there, and it goes when the copy ends, done or not", () => {
    const read = (name) => fs.readFileSync(new URL(`../../components/console/${name}`, import.meta.url), "utf8");
    const hook = read("useFileCopies.js");
    assert.match(hook, /const job = uploadFile\(file\)[^\n]*\(err\) => \{ say\([^\n]*return false; \}\);/, "the job never rejects, so the row never stays");
    assert.match(hook, /job\.then\(\(\) => \{ jobs\.current\.delete\(job\); setRows\(\(list\) => list\.filter\(\(r\) => r\.key !== key\)\); \}\);/);
    const editor = read("NoticeEditor.jsx");
    assert.match(editor, /copies\.rows\.filter\(\(r\) => r\.tag === "files"\)/);
    assert.match(editor, /className="nv-chip is-copying" role="status"/);
    assert.match(editor, /\{COPYING_SAY\}/);
});

test("a background clip whose copy ends leaves the files put in the Sequência meanwhile (DEZ-164)", () => {
    const old = [{ url: "a.jpg", type: "image", duration: 5 }];
    const d = { background_video: "", files: old };
    assert.deepEqual(withClip(d, "c.mp4"), { background_video: "c.mp4", files: [] }, "chosen now: it takes the sequence's place");
    assert.deepEqual(withClip({ ...d, files: [...old] }, "c.mp4", old).files, [], "nothing put there meanwhile");
    const more = [...old, { url: "b.jpg", type: "image", duration: 5 }];
    assert.deepEqual(withClip({ ...d, files: more }, "c.mp4", old), { background_video: "c.mp4", files: more });
    assert.deepEqual(withClip({ background_video: "" }, "c.mp4", undefined).files, []);
});

test("the title follows the text once the two sides are joined", () => {
    const row = { id: "n1", type: "announcement", title: "dia 12", text: "dia 12", subtext: "", duration: 20, font_size: "large", show_logo: null };
    const was = noticeFields(row);
    assert.deepEqual([was.files, was.show_logo, was.font_family], [[], null, "sans"]);
    const next = noticeRow(draftOver(was, { ...was, font_size: "xlarge" }, noticeFields({ ...row, title: "dia 19", text: "dia 19" })));
    assert.deepEqual([next.title, next.text, next.font_size], ["dia 19", "dia 19", "xlarge"]);
    assert.equal(noticeRow({ type: "attention", text: " ", subtext: "" }).title, "Chamar atenção");
});
