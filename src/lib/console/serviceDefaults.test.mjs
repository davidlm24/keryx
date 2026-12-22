import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { nextWeekday, newServiceDefaults, defaultDuration, itemDuration, localDate, teamRole, TEAM_ROLES } from "./serviceDefaults.js";

// Local times: what the church computer's clock says.
const at = (y, m, d, h = 22) => new Date(y, m - 1, d, h, 30);

test("the next service day: today included, across months and years", () => {
    assert.equal(localDate(nextWeekday(at(2026, 10, 11), 0)), "2026-10-11", "Sunday on a Sunday: today");
    assert.equal(localDate(nextWeekday(at(2026, 10, 12), 0)), "2026-10-18", "Monday: next Sunday");
    assert.equal(localDate(nextWeekday(at(2026, 10, 30), 3)), "2026-11-04", "into the next month");
    assert.equal(localDate(nextWeekday(at(2026, 12, 31), 0)), "2027-01-03", "into the next year");
    assert.equal(localDate(nextWeekday(at(2026, 10, 12), null)), "2026-10-12", "no day chosen: today");
});

test("a late Sunday night is still Sunday (local date, not UTC)", () => {
    assert.equal(newServiceDefaults({ service_weekday: 0 }, at(2026, 10, 11, 23)).date, "2026-10-11");
});

test("Novo culto: the church's day and time, no invented hour", () => {
    assert.deepEqual(newServiceDefaults({ service_weekday: 0, service_start_time: "18:30" }, at(2026, 10, 12)), { title: "Culto de 18/10", date: "2026-10-18", startTime: "18:30" });
    assert.deepEqual(newServiceDefaults({}, at(2026, 10, 12)), { title: "Culto de 12/10", date: "2026-10-12" }, "nothing chosen: today, no time");
});

test("default lengths: a song, anything else, a section", () => {
    const prefs = { duration_song: 300, duration_other: 90 };
    assert.equal(defaultDuration("SONG", prefs), 300);
    assert.equal(defaultDuration("BIBLE", prefs), 90);
    assert.equal(defaultDuration("SECTION", prefs), 0);
    assert.equal(defaultDuration("SONG", {}), 240, "the old figures without a preference");
    assert.equal(defaultDuration("TEXT", null), 120);
});

// Every door into a Setlist uses this one (DEZ-429, DEZ-430): each used to
// invent its own length (30, 120, 180 or 240 s), and Autoplay ends the item by it.
test("an item enters with its own length, else the church's, whatever the door", () => {
    const prefs = { duration_song: 300, duration_other: 600 };
    assert.equal(itemDuration("SONG", 360, prefs), 360);
    assert.equal(itemDuration("SONG", "360", prefs), 360);
    for (const none of [0, null, undefined, "", "x", -1]) {
        assert.equal(itemDuration("SONG", none, prefs), 300);
        for (const type of ["PDF", "IMAGE", "VIDEO", "AUDIO", "BIBLE"]) assert.equal(itemDuration(type, none, prefs), 600);
    }
    assert.equal(itemDuration("IMAGE", 0, {}), 120, "the factory's");
});

test("no door writes a length of its own again", () => {
    const read = (f) => readFileSync(new URL(`../../components/console/${f}`, import.meta.url), "utf8");
    for (const f of ["WinPages.jsx", "ServicePlanner.jsx", "useSetlistWrites.js", "BibleEnv.jsx"]) {
        const bad = read(f).match(/duration: [^,}]*(?:\|\| ?\(?\d|\|\| ?defaultDuration|\?\? ?\d)[^,}]*|type: "BIBLE"[^}]*duration: \d+/g);
        assert.equal(bad, null, `${f}: use itemDuration`);
    }
});

test("a song keeps its length when its stage goes to the Setlist (DEZ-430)", () => {
    const src = readFileSync(new URL("./stage.js", import.meta.url), "utf8");
    assert.match(src.match(/export function stageFromSong[\s\S]*?\n}/)[0], /duration: Number\(song\.duration\)/, "stage.js cannot load here");
    const row = (stage) => itemDuration("SONG", stage.args?.duration || stage.duration, {});
    assert.equal(row({ kind: "lyrics", duration: 360, args: { slides: [] } }), 360);
    assert.equal(row({ kind: "lyrics", duration: 0, args: {} }), 240);
});

test("team roles in pt-BR, unknown ones as Outro", () => {
    assert.equal(teamRole("keyboardist"), "Teclado");
    assert.equal(teamRole("nope"), "Outro");
    assert.equal(TEAM_ROLES.length, 7);
});
