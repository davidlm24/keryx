import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { nextWeekday, newServiceDefaults, defaultDuration, itemDuration, localDate, teamRole, TEAM_ROLES } from "./serviceDefaults.js";
import { stageFromMedia, stageFromSong } from "./stage.js";
import { stageItem } from "./setlist.js";
import { endsByItself } from "./autoplay.js";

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
        for (const type of ["IMAGE", "VIDEO", "AUDIO", "BIBLE"]) assert.equal(itemDuration(type, none, prefs), 600);
    }
    assert.equal(itemDuration("IMAGE", 0, {}), 120, "the factory's");
});

// Owner 2026-12-22, mark 35a = A: who preaches turns the pages.
test("a presentation enters with no length, so Autoplay never takes it off by itself", () => {
    for (const none of [0, null, undefined, ""]) assert.equal(itemDuration("PDF", none, { duration_other: 600 }), 0);
    const pdf = stageFromMedia({ id: "p1", type: "pdf", title: "Pregação", file_url: "keryx-media://p.pdf", pages: [{ url: "keryx-media://1.png", w: 4, h: 3 }] }, { songs: [] });
    const { type } = stageItem(pdf);
    assert.equal(type, "PDF");
    assert.equal(itemDuration(type, pdf.args?.duration || pdf.duration, {}), 0, "from the Biblioteca too");
    assert.equal(endsByItself({ type: "PDF", duration: 0 }), false, "\"Sem duração: não avança sozinho\"");
    assert.equal(endsByItself({ type: "PDF", duration: 300 }), true, "one the operator timed still goes on");
});

test("no door writes a length of its own again", () => {
    const read = (f) => readFileSync(new URL(`../../components/console/${f}`, import.meta.url), "utf8");
    for (const f of ["WinPages.jsx", "ServicePlanner.jsx", "useSetlistWrites.js", "BibleEnv.jsx"]) {
        const bad = read(f).match(/duration: [^,}]*(?:\|\| ?\(?\d|\|\| ?defaultDuration|\?\? ?\d)[^,}]*|type: "BIBLE"[^}]*duration: \d+/g);
        assert.equal(bad, null, `${f}: use itemDuration`);
    }
});

test("a song keeps its length when its stage goes to the Setlist (DEZ-430)", () => {
    const row = (stage) => itemDuration("SONG", stage.args?.duration || stage.duration, {});
    const song = { id: "s1", title: "Canção", lyrics: "Um\n\nDois", audio_url: "keryx-media://pb.mp3" };
    const own = stageFromSong({ ...song, duration: 360 });
    assert.equal(row(own), 360);
    assert.equal("duration" in own.args, false, "content.show does not know it");
    assert.equal(row(stageFromSong(song)), 240, "none of its own: the church's");
    // Added through its file: the song's own, else the file's.
    const file = { id: "m1", type: "audio", title: "Playback", file_url: song.audio_url, duration: 200 };
    assert.equal(row(stageFromMedia(file, { songs: [{ ...song, duration: 360 }] })), 360);
    assert.equal(row(stageFromMedia(file, { songs: [song] })), 200);
});

test("team roles in pt-BR, unknown ones as Outro", () => {
    assert.equal(teamRole("keyboardist"), "Teclado");
    assert.equal(teamRole("nope"), "Outro");
    assert.equal(TEAM_ROLES.length, 7);
});
