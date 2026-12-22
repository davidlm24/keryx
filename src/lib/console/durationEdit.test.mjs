import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { durationEdit, defaultDuration, DURATION_HINT } from "./durationEdit.js";
import { prefsOf } from "../prefs/schema.js";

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

test("a timer always has a length: emptied or 0 is refused, the field goes back", () => {
    for (const text of ["", "  ", "0", "0:00", "x"]) assert.deepEqual(durationEdit(text, 600, { required: true }), { bad: true }, text);
    assert.deepEqual(durationEdit("5:30", 600, { required: true }), { value: 330 });
    assert.deepEqual(durationEdit("10:00", 600, { required: true }), { value: 600 });
    assert.match(read("ServicePlanner.jsx"), /durationEdit\(text, it\.duration, \{ required: it\.type === "TIMER" \}\)/);
});

test("a length left as it is keeps its fraction (a file's own length)", () => {
    assert.deepEqual(durationEdit("3:45", 225.37), { value: 225.37 });
    assert.deepEqual(durationEdit("", null), { value: null });
    assert.deepEqual(durationEdit("", 0), { value: null });
});

test("Planejar o culto and the Editor de música read it here", () => {
    assert.match(read("ServicePlanner.jsx"), /durationEdit\(text, it\.duration, /);
    const editor = read("SongEditor.jsx");
    assert.match(editor, /const length = durationEdit\(durationText, song\.duration\);\s*if \(length\.bad\) \{ c\.say\(DURATION_HINT\); return false; \}/, "never 'Música salva.' over a length that was not read");
    assert.doesNotMatch(editor, /parseDuration\(durationText\) \?\? song\.duration/);
});

test("a default length that is accepted is the one read back; past 60:00 it is refused (DEZ-436)", () => {
    for (const key of ["duration_song", "duration_other"]) {
        for (const text of ["0:09", "0:10", "4:00", "2:00", "45", "60:00", "60:01", "75:00", "", "x"]) {
            const d = defaultDuration(key, text);
            assert.equal("value" in d, !("error" in d));
            if ("value" in d) assert.equal(prefsOf({ [key]: d.value })[key], d.value, `${key} ${text}`);
        }
        assert.deepEqual(defaultDuration(key, "60:00"), { value: 3600 });
        assert.deepEqual(defaultDuration(key, "75:00"), { error: "Use até 60:00." });
        assert.deepEqual(defaultDuration(key, "0:09"), { error: "Use minutos:segundos, como 4:00." });
        assert.deepEqual(defaultDuration(key, ""), { error: "Use minutos:segundos, como 4:00." });
    }
    // Refused: the field goes back to what is kept (InlineField, onCommit false).
    assert.match(read("settings/CultoSection.jsx"), /if \(d\.error\) \{ c\.say\(d\.error\); return false; \}/);
});
