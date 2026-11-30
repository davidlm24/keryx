import test from "node:test";
import assert from "node:assert/strict";
import { verifyMediaState } from "./verifyMedia.js";

test("media verification reports missing, syncing and online states truthfully", () => {
    assert.equal(verifyMediaState(null).state, "miss");
    assert.match(verifyMediaState({ syncing: true, missing: true }).meta, /chegando/);
    assert.match(verifyMediaState({ missing: true }).meta, /localizar/);
    assert.equal(verifyMediaState({ missing: false }, "ok").state, "ok");
    assert.equal(verifyMediaState({ missing: false }, "net").state, "warn", "navigator.onLine cannot confirm that a site is reachable");
});
