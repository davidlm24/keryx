import test from "node:test";
import assert from "node:assert/strict";
import { watchLogo } from "./logoFile.js";

const url = "http://127.0.0.1:7700/media/logo.png";
// An <img> that notes each look and answers when told.
const fakeImg = () => { const img = { looks: 0 }; Object.defineProperty(img, "src", { set(v) { assert.equal(v, url); img.looks++; } }); return img; };

test("a logo whose file the sync has not brought is looked for again, and drawn when it arrives", (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const img = fakeImg();
    const said = [];
    const stop = watchLogo(url, (gone) => said.push(gone), img);
    assert.equal(img.looks, 1);
    img.onerror();
    assert.deepEqual(said, [url], "the shipped logo meanwhile");
    t.mock.timers.tick(30_000);
    assert.equal(img.looks, 2);
    img.onload();
    assert.deepEqual(said, [url, ""], "the church's again, with no reload of the window");
    t.mock.timers.tick(120_000);
    assert.equal(img.looks, 2, "found: nothing more to ask");
    stop();
});

test("another logo, or the window going, stops the looking", (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const img = fakeImg();
    const stop = watchLogo(url, () => {}, img);
    img.onerror();
    stop();
    t.mock.timers.tick(60_000);
    assert.equal(img.looks, 1);
    assert.equal(img.onerror, null);
});
