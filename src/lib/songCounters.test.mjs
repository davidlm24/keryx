import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// A song that goes on air is not edited (audit DEZ-038): the counters
// Song.play_count and last_played_at were written at every send, and the sync
// sends the whole row at the write's date, so a church PC that had not yet
// received a lyric corrected at home erased it on every computer. Nothing
// read them: SongHistory keeps each play (Relatórios). They stay in the table
// as old data, and nothing writes them.
const src = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const files = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return e.name === "ui" ? [] : files(p);
    return /\.(jsx?|mjs)$/.test(e.name) && !/\.test\./.test(e.name) ? [p] : [];
});

test("nothing writes the song's play counters", () => {
    const wrong = files(src)
        .filter((p) => /\b(play_count|last_played_at)\s*:/.test(fs.readFileSync(p, "utf8")))
        .map((p) => path.relative(src, p).replace(/\\/g, "/"));
    assert.deepEqual(wrong, []);
});
