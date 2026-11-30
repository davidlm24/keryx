import test from "node:test";
import assert from "node:assert/strict";
import { mediaPreviewReady } from "./mediaPreview.js";

test("unavailable prepared media refreshes only after sync and PDF preparation finish", () => {
    const preview = { id: "media:m1", missing: true, args: { id: "m1" } };
    assert.equal(mediaPreviewReady(preview, null), false);
    assert.equal(mediaPreviewReady(preview, { missing: true }), false);
    assert.equal(mediaPreviewReady(preview, { missing: false, syncing: true }), false);
    assert.equal(mediaPreviewReady({ ...preview, blocked: "pages" }, { missing: false }, true), false);
    assert.equal(mediaPreviewReady(preview, { missing: false, syncing: false }), true);
    assert.equal(mediaPreviewReady({ id: "media:m1" }, { missing: false }), false, "a ready preview is not rebuilt on every row update");
});
