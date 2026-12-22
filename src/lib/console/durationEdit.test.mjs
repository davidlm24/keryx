import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { durationEdit, DURATION_HINT } from "./durationEdit.js";

const read = (path) => readFileSync(new URL(`../../components/console/${path}`, import.meta.url), "utf8");

test("a length typed: emptied is none, unreadable is refused, never the old one in silence (DEZ-162)", () => {
    assert.deepEqual(durationEdit("", 240), { value: null }, "cleared: the item has no length and never ends by itself");
    assert.deepEqual(durationEdit("   ", 240), { value: null });
    assert.deepEqual(durationEdit("0", 240), { value: null }, "none, as the field shows it");
    assert.deepEqual(durationEdit("0:00", 240), { value: null });
    assert.deepEqual(durationEdit("3:45", 240), { value: 225 });
    assert.deepEqual(durationEdit("4", 240), { value: 4 }, "a bare number is seconds, as parseDuration reads it everywhere");
    for (const text of ["3.45", "3:4:5", "três", "3m45"]) assert.deepEqual(durationEdit(text, 240), { bad: true }, text);
    assert.match(DURATION_HINT, /m:ss/);
});

test("a length left as it is keeps its fraction (a file's own length)", () => {
    assert.deepEqual(durationEdit("3:45", 225.37), { value: 225.37 });
    assert.deepEqual(durationEdit("", null), { value: null });
    assert.deepEqual(durationEdit("", 0), { value: null });
});

test("Planejar o culto and the Editor de música read it here", () => {
    assert.match(read("ServicePlanner.jsx"), /durationEdit\(text, it\.duration\)/);
    const editor = read("SongEditor.jsx");
    assert.match(editor, /const length = durationEdit\(durationText, song\.duration\);\s*if \(length\.bad\) \{ c\.say\(DURATION_HINT\); return false; \}/, "never 'Música salva.' over a length that was not read");
    assert.doesNotMatch(editor, /parseDuration\(durationText\) \?\? song\.duration/);
});
