// node --test src/lib/console/draftRecovery.test.mjs   (npm test)
import test from "node:test";
import assert from "node:assert/strict";
import { DRAFT_DAYS, draftPrefix, pickDraft } from "./draftRecovery.js";
import { songRevision } from "./songRevision.js";

const now = 1000 * 60 * 60 * 24 * 365;
const day = 24 * 60 * 60 * 1000;
const prefix = draftPrefix("song:a1");
const own = `${prefix}me`;
const entry = (name, stamp, at, data = { end: 12 }) => [name, JSON.stringify({ stamp, data, at })];
const row = { id: "a1", updated_date: "2026-12-20", title: "Hino", lyrics: "Um\nDois", play_count: 1, last_played_at: null };

test("a draft is offered back after the song was sent on air (DEZ-138)", () => {
    const crashed = entry(`${prefix}w1`, songRevision(row), now - 60000);
    const played = { ...row, updated_date: "2026-12-22", play_count: 2, last_played_at: "2026-12-22" };
    const { offer, drop } = pickDraft([crashed], { prefix, own, stamp: songRevision(played), now });
    assert.equal(offer?.name, `${prefix}w1`);
    assert.equal(offer.moved, false, "the same song: no warning");
    assert.deepEqual(offer.data, { end: 12 });
    assert.deepEqual(drop, []);
});

test("changed lyrics: never offered in silence — marked, and only where asked", () => {
    const crashed = entry(`${prefix}w1`, songRevision(row), now - 60000);
    const stamp = songRevision({ ...row, lyrics: "Outra letra" });
    assert.equal(pickDraft([crashed], { prefix, own, stamp, now }).offer, null, "marks by line are not");
    assert.equal(pickDraft([crashed], { prefix, own, stamp, now, older: true }).offer.moved, true);
    // One on the revision open now wins, even an older one.
    const same = entry(`${prefix}w2`, stamp, now - day);
    for (const list of [[crashed, same], [same, crashed]]) assert.equal(pickDraft(list, { prefix, own, stamp, now, older: true }).offer.name, `${prefix}w2`);
});

test("the newest of the page's own id; this window's never; old and broken ones go", () => {
    const list = [
        entry(own, "s", now),
        entry(`${prefix}w1`, "s", now - 3 * day),
        entry(`${prefix}w2`, "s", now - 2 * day),
        entry(`${draftPrefix("song:a10")}w3`, "s", now),
        entry(`${draftPrefix("song:b")}w4`, "s", now - (DRAFT_DAYS + 1) * day),
        [`${prefix}w5`, "{cut"],
        [`${prefix}w6`, JSON.stringify({ stamp: "s", data: {} })],
        ["keryx.themeInUse", "{cut"],
    ];
    const { offer, drop } = pickDraft(list, { prefix, own, stamp: "s", now });
    assert.equal(offer.name, `${prefix}w2`);
    assert.deepEqual(drop, [`${draftPrefix("song:b")}w4`, `${prefix}w5`, `${prefix}w6`]);
});
