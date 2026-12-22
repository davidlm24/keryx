const test = require("node:test");
const assert = require("node:assert/strict");
const { createScreens, normalizeScreens, cleanName, validId, MAX_SCREENS } = require("./screenDevices.cjs");

const PAGES = ["/Projection", "/StageView", "/PastorView"];
const ID = "a1b2c3d4e5f6a7b8";

function fixture(start = Date.parse("2026-11-15T19:00:00Z")) {
    let t = start;
    const box = { saved: {}, writes: 0 };
    const screens = createScreens({ load: () => box.saved, save: (m) => { box.saved = m; box.writes += 1; }, pages: PAGES, now: () => t });
    return { screens, box, tick: (ms) => { t += ms; } };
}

test("ids: letters and digits only, 12 to 32", () => {
    assert.ok(validId(ID));
    for (const bad of ["", "short", "a".repeat(33), "ABC-def-123456", "../../etc/passwd", null, 42]) assert.ok(!validId(bad), String(bad));
});

test("a page chosen from the console is kept, only among the screens' pages", () => {
    const { screens, box } = fixture();
    assert.equal(screens.setPage(ID, "/StageView").page, "/StageView");
    assert.equal(box.saved[ID].page, "/StageView");
    assert.equal(screens.setPage(ID, "/Console").page, "", "a page the network does not serve is no choice");
    assert.equal(screens.setPage(ID, "/").page, "", "the start page = none");
    assert.equal(screens.setPage("bad id", "/StageView"), null);
});

test("names: one line, 40 characters at most; kept with the page", () => {
    const { screens } = fixture();
    screens.setPage(ID, "/Projection");
    assert.equal(screens.rename(ID, "  TV\ndo   palco  ").name, "TV do palco");
    assert.equal(screens.get(ID).page, "/Projection", "renaming keeps the page");
    assert.equal(cleanName("x".repeat(60)).length, 40);
});

test("seen: a new screen is saved at once, then at most every 10 minutes; flush writes the rest", () => {
    const { screens, box, tick } = fixture();
    screens.seen(ID);
    assert.ok(box.saved[ID], "a new screen is remembered");
    const writes = box.writes;
    tick(60_000);
    screens.seen(ID);
    assert.equal(box.writes, writes, "a minute later: memory only");
    screens.flush();
    assert.equal(box.writes, writes + 1);
    tick(11 * 60_000);
    screens.seen(ID);
    assert.equal(box.writes, writes + 2, "past 10 minutes: saved");
});

test("a disk that refuses the save never costs a screen its stream; what the operator asks still says so (DEZ-438)", () => {
    const logs = [];
    const refused = () => { throw Object.assign(new Error("EPERM: operation not permitted, rename"), { code: "EPERM" }); };
    const screens = createScreens({ load: () => ({}), save: refused, pages: PAGES, log: (m) => logs.push(m) });
    assert.doesNotThrow(() => screens.seen(ID));
    assert.doesNotThrow(() => screens.picked(ID, "/StageView"));
    assert.doesNotThrow(() => screens.share(ID));
    assert.match(logs.join(), /EPERM/);
    assert.doesNotThrow(() => screens.flush());
    assert.throws(() => screens.rename(ID, "TV do palco"), /EPERM/);
});

// DEZ-320, as the phones': a start with the clock years behind.
test("a clock in the past never makes a screen look forgotten", () => {
    const OTHER = "b1b2c3d4e5f6a7b8";
    const NEW = "c1b2c3d4e5f6a7b8";
    let t = Date.parse("2026-12-18T19:00:00Z");
    const box = { saved: {} };
    const open = (floor = 0) => createScreens({ load: () => box.saved, save: (m) => { box.saved = m; }, pages: PAGES, now: () => t, floor });
    const friday = open();
    friday.setPage(ID, "/StageView");
    friday.rename(ID, "TV do palco");
    friday.rename(OTHER, "TV do hall");
    t = Date.parse("2021-01-01T00:00:00Z");
    const sunday = open(Date.parse("2026-12-01T00:00:00Z"));
    sunday.seen(ID);
    sunday.seen(NEW);
    sunday.seen(ID);
    sunday.flush();
    assert.equal(box.saved[ID].lastSeen, "2026-12-18T19:00:00.000Z", "never backwards");
    t = Date.parse("2026-12-20T18:00:00Z");
    for (const run of [sunday, open()]) {
        assert.equal(run.get(ID).name, "TV do palco");
        assert.equal(run.get(ID).page, "/StageView");
        assert.equal(run.get(OTHER).name, "TV do hall");
        assert.ok(run.get(NEW), "first seen that morning");
    }
    // Nothing known to compare with: seen in this run, it stays.
    box.saved = {};
    t = Date.parse("2021-01-01T00:00:00Z");
    const alone = open();
    alone.rename(ID, "TV do palco");
    t = Date.parse("2026-12-20T18:00:00Z");
    alone.seen(OTHER);
    assert.equal(alone.get(ID).name, "TV do palco");
    assert.ok(box.saved[ID], "and is kept when the list is written");
});

test("normalizeScreens: bad rows, unknown pages and stale screens go; 30 at most", () => {
    const now = Date.parse("2026-11-15T19:00:00Z");
    const pages = new Set(PAGES);
    const old = new Date(now - 200 * 86400000).toISOString();
    const out = normalizeScreens({ [ID]: { name: "TV", page: "/Console", lastSeen: new Date(now).toISOString() }, bad: { name: "x" }, b1b2c3d4e5f6a7b8: { page: "/StageView", lastSeen: old } }, pages, now);
    assert.deepEqual(Object.keys(out), [ID]);
    assert.equal(out[ID].page, "");
    const many = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`screen${String(i).padStart(8, "0")}`, { lastSeen: new Date(now - i * 1000).toISOString() }]));
    assert.equal(Object.keys(normalizeScreens(many, pages, now)).length, MAX_SCREENS);
    assert.deepEqual(normalizeScreens(["x"], pages, now), {});
});

test("an id two windows share: no page is kept for it, the name stays; forgotten two weeks after they were last seen together", () => {
    const { screens, box, tick } = fixture();
    screens.rename(ID, "TV do palco");
    screens.setPage(ID, "/StageView");
    assert.equal(screens.shared(ID), false);
    screens.share(ID);
    assert.equal(screens.shared(ID), true);
    assert.deepEqual([screens.get(ID).name, screens.get(ID).page], ["TV do palco", ""]);
    tick(8 * 86400000);
    screens.seen(ID);
    assert.equal(screens.shared(ID), true, "the next Sunday");
    assert.equal(createScreens({ load: () => box.saved, save: () => {}, pages: PAGES, now: () => Date.parse(box.saved[ID].lastSeen) }).shared(ID), true, "kept through a restart");
    tick(8 * 86400000);
    assert.equal(screens.shared(ID), false);
    assert.equal(screens.shared("bad id"), false);
});

// DEZ-293 with DEZ-320: the clock years behind that morning.
test("an id found shared before the clock was corrected is still shared after", () => {
    let t = Date.parse("2021-01-01T00:00:00Z");
    const box = { saved: {} };
    const screens = createScreens({ load: () => box.saved, save: (m) => { box.saved = m; }, pages: PAGES, now: () => t, floor: Date.parse("2026-12-15T00:00:00Z") });
    screens.setPage(ID, "/StageView");
    screens.share(ID);
    assert.equal(screens.shared(ID), true);
    t = Date.parse("2026-12-20T18:00:00Z");
    assert.equal(screens.shared(ID), true);
});
