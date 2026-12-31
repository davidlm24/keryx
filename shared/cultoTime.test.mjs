import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { dayOf, timeOf, nextDay, instantOf, hhmm, cultoColumns, cultoFromEvent, gerarCultoId, isGerarCulto, GERAR_CULTO, cultoWindow, cultoSpan, cultoState, cultoPatch, cultoGone } from "./cultoTime.mjs";

const require = createRequire(import.meta.url);
const EVENT = { id: "5e0c4c1a-1111-4222-8333-444455556666", title: "Culto de domingo", date: "2026-12-27T09:00:00+00:00", start_time: "10:00", end_time: "11:30:00", location: "Templo", status: "published", series_id: null, created_at: "2026-10-01T12:00:00.123456+00:00" };
const at = (date, tz, start = "19:00") => { const c = cultoColumns({ ...EVENT, date, start_time: start }, tz); return `${c.date} ${c.startTime}`; };

test("the day and the hour are the church's, whatever this computer's zone is", () => {
    const was = process.env.TZ;
    try {
        for (const pc of ["Pacific/Auckland", "America/Los_Angeles", "UTC"]) {
            process.env.TZ = pc;
            assert.equal(at("2026-12-27T09:00:00Z", "Europe/Luxembourg"), "2026-12-27 10:00", pc);
            assert.equal(at("2026-12-28T01:30:00Z", "America/Sao_Paulo"), "2026-12-27 22:30", "the day before the UTC one");
            assert.equal(at("2026-12-27T13:30:00Z", "Pacific/Auckland"), "2026-12-28 02:30", "the day after it");
            assert.equal(at("2026-12-27T13:15:00Z", "Asia/Kolkata"), "2026-12-27 18:45");
        }
    } finally {
        if (was === undefined) delete process.env.TZ; else process.env.TZ = was;
    }
});

test("midnight is 00:00 of the day that begins, and seconds never show", () => {
    assert.equal(at("2026-12-31T23:00:00Z", "Europe/Luxembourg"), "2027-01-01 00:00");
    assert.equal(at("2026-12-31T22:59:59.999Z", "Europe/Luxembourg"), "2026-12-31 23:59");
    assert.equal(at("2026-12-27T18:30:45.5Z", "Europe/Luxembourg"), "2026-12-27 19:30");
});

test("the nights the clocks change", () => {
    // 25/10/2026, 03:00 is 02:00 again: the hour that comes twice reads the same.
    assert.equal(at("2026-10-25T00:30:00Z", "Europe/Luxembourg"), "2026-10-25 02:30");
    assert.equal(at("2026-10-25T01:30:00Z", "Europe/Luxembourg"), "2026-10-25 02:30");
    assert.equal(at("2026-10-25T18:00:00Z", "Europe/Luxembourg"), "2026-10-25 19:00");
    // 28/03/2027, 02:00 is already 03:00.
    assert.equal(at("2027-03-28T00:59:00Z", "Europe/Luxembourg"), "2027-03-28 01:59");
    assert.equal(at("2027-03-28T01:00:00Z", "Europe/Luxembourg"), "2027-03-28 03:00");
    assert.equal(new Date(instantOf("2027-03-28", "19:00", "Europe/Luxembourg")).toISOString(), "2027-03-28T17:00:00.000Z");
    assert.equal(new Date(instantOf("2027-03-27", "19:00", "Europe/Luxembourg")).toISOString(), "2027-03-27T18:00:00.000Z");
    assert.equal(nextDay("2026-10-24", 1), "2026-10-25");
    assert.equal(nextDay("2027-01-01", -1), "2026-12-31");
});

test("start_time only says that the hour is known: never its value, never an hour when it is null", () => {
    assert.equal(at("2026-12-27T09:00:00Z", "Europe/Luxembourg", "08:15"), "2026-12-27 10:00", "the instant wins");
    assert.equal(at("2026-12-27T09:00:00Z", "Europe/Luxembourg", "08:15:00"), "2026-12-27 10:00");
    for (const none of [null, undefined, "", "   ", "a confirmar"]) {
        assert.deepEqual(cultoColumns({ ...EVENT, start_time: none }, "Europe/Luxembourg"), { title: "Culto de domingo", date: "2026-12-27", startTime: "", location: "Templo" });
    }
});

test("what the clock of the console reads: HH:MM and nothing else", async () => {
    const { serviceClock } = await import("../src/lib/console/timeline.js");
    const { date, startTime } = cultoColumns(EVENT, "Europe/Luxembourg");
    assert.match(startTime, /^\d{2}:\d{2}$/);
    assert.notEqual(serviceClock({ date, startTime }, new Date(`${date}T08:00:00`).getTime()).text, "Sem horário");
});

test("name and place: trimmed, empty when there is none; no date, no culto", () => {
    const c = cultoColumns({ ...EVENT, title: "  Vigília ", location: null }, "Europe/Luxembourg");
    assert.deepEqual(c, { title: "Vigília", date: "2026-12-27", startTime: "10:00", location: "" });
    for (const date of [null, undefined, "", "amanhã"]) assert.equal(cultoColumns({ ...EVENT, date }, "Europe/Luxembourg"), null);
    assert.equal(cultoColumns(null, "Europe/Luxembourg"), null);
});

test("the facts kept in the row are the same text on every computer, however the GERAR wrote them", () => {
    const one = cultoFromEvent(EVENT, "Europe/Luxembourg", "https://igreja.example/");
    const two = cultoFromEvent({ ...Object.fromEntries(Object.entries(EVENT).reverse()), created_at: "2026-10-01T12:00:00.123Z", date: "2026-12-27T10:00:00+01:00", start_time: "10:00:00", end_time: "11:30", worship_type_id: "x" }, "Europe/Luxembourg", "https://igreja.example");
    assert.equal(JSON.stringify(two), JSON.stringify(one));
    assert.deepEqual(one, {
        title: "Culto de domingo", date: "2026-12-27", startTime: "10:00", location: "Templo",
        gerar: { from: "https://igreja.example", id: EVENT.id, title: "Culto de domingo", date: "2026-12-27T09:00:00.000Z", start_time: "10:00", end_time: "11:30", location: "Templo", status: "published", series_id: null, created_at: "2026-10-01T12:00:00.123Z" },
    });
    // Only the event's: a reading time there would make every computer write it again for ever.
    assert.deepEqual(Object.keys(one.gerar), ["from", "id", "title", "date", "start_time", "end_time", "location", "status", "series_id", "created_at"]);
    assert.equal(cultoFromEvent({ ...EVENT, id: "" }, "Europe/Luxembourg", ""), null);
    assert.equal(cultoFromEvent({ ...EVENT, date: null }, "Europe/Luxembourg", ""), null);
});

test("a culto of the GERAR is known by its id, the same words here and in the store", () => {
    assert.equal(gerarCultoId(EVENT.id), `gerar-${EVENT.id}`);
    assert.ok(isGerarCulto(gerarCultoId(EVENT.id)));
    for (const id of ["", null, undefined, EVENT.id, "x-gerar-1"]) assert.equal(isGerarCulto(id), false);
    assert.equal(require("../electron/db/syncScope.cjs").GERAR_CULTO, GERAR_CULTO);
});

test("hhmm: an hour with or without seconds, else null", () => {
    assert.deepEqual(["9:05", "19:00:00", " 07:30", "", null, "sete"].map(hhmm), ["09:05", "19:00", "07:30", null, null, null]);
    assert.deepEqual(["23:59", "24:00", "24:01", "25:00", "10:75"].map(hhmm), ["23:59", "24:00", null, null, null]);
    assert.equal(timeOf(Date.parse("2026-12-27T23:00:00Z"), "Europe/Luxembourg"), "00:00");
    assert.equal(dayOf(Date.parse("2026-12-27T23:00:00Z"), "Europe/Luxembourg"), "2026-12-28");
});

// ---- A culto already used here, brought up to date ----
const LUX = "Europe/Luxembourg";
const GERAR = "https://igreja.example";
const NOW = Date.parse("2026-12-20T12:00:00Z"); // a week before
const want = (event = {}) => cultoFromEvent({ ...EVENT, ...event }, LUX, GERAR);
// The row as its first use made it, and what somebody did to it since.
const row = (event = {}, more = {}) => ({ id: gerarCultoId(EVENT.id), ...want(event), gerar_change: null, theme_id: "natal", notes: "Santa ceia", ...more });
const after = (r, patch) => ({ ...r, ...patch });

test("a day nobody can read is no day, never an error; a year of two digits keeps its zeros", () => {
    assert.deepEqual([nextDay("0026-12-31", 1), nextDay("2026-13-45", 1), dayOf(NaN, LUX), timeOf(NaN, LUX)], ["0027-01-01", "", "", ""]);
    assert.ok(Number.isNaN(instantOf("2026-13-45", "19:00", LUX)));
    assert.ok(Number.isNaN(instantOf("9999-12-31", "24:00", "Pacific/Auckland")), "the last day a date holds");
    const wall = instantOf("0026-12-27", "19:00", LUX);
    assert.deepEqual([dayOf(wall, LUX), timeOf(wall, LUX)], ["0026-12-27", "19:00"]);
    // An end that is no hour is an end not known.
    assert.equal(cultoWindow({ date: "2026-12-27T09:00:00Z", start_time: "10:00", end_time: "25:00" }, LUX).end, Date.parse("2026-12-27T09:00:00Z"));
    // A zone nobody knows is still refused (gerarAgenda.cjs asks it that way).
    assert.throws(() => dayOf(0, "Lua/Base"), RangeError);
});

test("over is 3 h after the end, for a culto past midnight too", () => {
    const w = cultoWindow({ date: "2026-12-31T21:00:00Z", start_time: "22:00", end_time: "00:30" }, LUX);
    assert.deepEqual([w.from, w.end, w.to].map((ms) => new Date(ms).toISOString()), ["2026-12-29T23:00:00.000Z", "2026-12-31T23:30:00.000Z", "2027-01-01T02:30:00.000Z"]);
});

test("an end left behind by a move to later is not known; a vigília's is", () => {
    // The GERAR's form that moves a culto writes its day and hour, never its end.
    const until = (start, end, date = "2026-12-27") => { const c = { date: new Date(instantOf(date, start, LUX)).toISOString(), start_time: start, end_time: end }; return ["cultoSpan", "cultoWindow"].map((f) => { const { end: e } = { cultoSpan, cultoWindow }[f](c, LUX); return `${dayOf(e, LUX).slice(5)} ${timeOf(e, LUX)}`; }); };
    assert.deepEqual(until("17:00", "12:00"), ["12-27 17:00", "12-28 12:00"], "the Chat's window stays the Mesa's");
    assert.deepEqual(until("10:45", "10:30:00")[0], "12-27 10:45");
    for (const [start, end] of [["22:00", "06:00"], ["22:00", "00:30"], ["19:00", "07:00"]]) assert.deepEqual(until(start, end), Array(2).fill(`12-28 ${end}`));
    assert.deepEqual(until("19:00", "07:00", "2026-10-24")[0], "10-25 07:00", "13 hours, the night the clocks go back");
    for (const end of ["12:00", "22:30", "24:00", null]) assert.equal(...until("10:00", end));
    const noHour = { date: "2026-12-27T14:42:00Z", start_time: null, end_time: "12:00" };
    assert.deepEqual(cultoSpan(noHour, LUX), cultoWindow(noHour, LUX));
    assert.equal(cultoSpan({ date: null }, LUX), null);
    // So the change of a culto of yesterday is no news.
    const moved = { date: "2026-12-26T14:00:00Z", start_time: "15:00", end_time: "12:00" };
    const patch = cultoPatch(row(moved), want({ ...moved, title: "Ceia" }), LUX, Date.parse("2026-12-27T08:00:00Z"));
    assert.deepEqual([patch.title, "gerar_change" in patch], ["Ceia", false]);
});

test("every status of the GERAR has a state here; one it does not know is never 'published'", () => {
    assert.deepEqual(["draft", "planning", "published", "finished", "done", "archived", "cancelled", "gone", "adiado", "", undefined].map(cultoState),
        ["unpublished", "unpublished", "published", "finished", "finished", "archived", "cancelled", "gone", "other", "other", "other"]);
});

test("nothing differs: nothing to write, or two linked computers write to each other for ever", () => {
    assert.equal(cultoPatch(row(), want(), LUX, NOW), null);
    // Its place empty, as a 0.2.40 may keep it; a fact a newer KERYX adds.
    assert.equal(cultoPatch(row({ location: "" }, { location: null }), want({ location: null }), LUX, NOW), null);
    const r = row();
    assert.equal(cultoPatch({ ...r, gerar: { ...r.gerar, theme: "Natal" } }, want(), LUX, NOW), null);
});

test("a new hour: only what differs is written, and what changed is said", () => {
    const patch = cultoPatch(row(), want({ date: "2026-12-27T10:30:00Z" }), LUX, NOW);
    assert.deepEqual(Object.keys(patch).sort(), ["gerar", "gerar_change", "startTime"]);
    assert.equal(patch.startTime, "11:30");
    assert.deepEqual(patch.gerar_change, { what: ["startTime"], from: { startTime: "10:00" }, to: { startTime: "11:30" }, when: "2026-12-20T12:00:00.000Z" });
    // Written, it finds nothing more, here nor on the other linked computer.
    assert.equal(cultoPatch(after(row(), patch), want({ date: "2026-12-27T10:30:00Z" }), LUX, NOW + 900000), null);
});

test("day, name, place, the hour not known any more", () => {
    const patch = cultoPatch(row(), want({ date: "2026-12-28T09:00:00Z", title: "Ceia", location: "Salão", start_time: null }), LUX, NOW);
    assert.deepEqual(patch.gerar_change.what, ["title", "date", "startTime", "location"]);
    assert.deepEqual(patch.gerar_change.to, { title: "Ceia", date: "2026-12-28", startTime: "", location: "Salão" });
    // What nobody is told of still goes to the row.
    const quiet = cultoPatch(row(), want({ end_time: "12:15", series_id: "s1" }), LUX, NOW);
    assert.deepEqual(Object.keys(quiet), ["gerar"]);
});

test("cancelled, back to planning, archived, gone, back on", () => {
    const step = (from, to) => cultoPatch(row({ status: from }), want({ status: to }), LUX, NOW).gerar_change;
    for (const [from, to, what] of [["published", "cancelled", "cancelled"], ["cancelled", "planning", "unpublished"], ["published", "draft", "unpublished"], ["published", "archived", "archived"], ["planning", "published", "published"], ["cancelled", "published", "published"]]) {
        assert.deepEqual(step(from, to), { what: [what], from: { status: from }, to: { status: to }, when: "2026-12-20T12:00:00.000Z" }, `${from} -> ${to}`);
    }
    // No news in these: the facts move, nobody is told.
    for (const [from, to] of [["draft", "planning"], ["published", "finished"], ["finished", "published"], ["cancelled", "finished"]]) assert.equal(step(from, to), undefined, `${from} -> ${to}`);

    const gone = cultoGone(row(), LUX, NOW);
    assert.deepEqual([Object.keys(gone), gone.gerar.status, gone.gerar_change.what, gone.gerar_change.from], [["gerar", "gerar_change"], "gone", ["gone"], { status: "published" }]);
    assert.equal(cultoGone(after(row(), gone), LUX, NOW), null, "said once");
    const back = cultoPatch(after(row(), gone), want(), LUX, NOW + 3 * 86400000);
    assert.deepEqual([back.gerar.status, back.gerar_change.what], ["published", ["published"]]);
});

test("a wrong hour in the row alone is put right, and the GERAR is not said to have changed", () => {
    // A 0.2.40 renamed it and moved it; the GERAR never did.
    const patch = cultoPatch(row({}, { title: "Ceia", startTime: "19:00" }), want(), LUX, NOW);
    assert.deepEqual(patch, { title: "Culto de domingo", startTime: "10:00" });
    // A backup restored: the row and its facts are both the old ones.
    const old = cultoPatch(row({ date: "2026-12-27T08:00:00Z" }), want(), LUX, NOW);
    assert.deepEqual([old.startTime, old.gerar_change.what], ["10:00", ["startTime"]]);
    // Gone, and its columns not touched.
    assert.deepEqual(Object.keys(cultoGone(row({}, { title: "Ceia" }), LUX, NOW)), ["gerar", "gerar_change"]);
});

test("a culto that is over takes the facts and never a notice; one that moves ahead again does", () => {
    const later = Date.parse("2026-12-27T14:00:00Z"); // 11:30 + 3 h is 14:30 there, 13:30 UTC
    assert.deepEqual(Object.keys(cultoPatch(row(), want({ title: "Ceia", status: "archived" }), LUX, later)).sort(), ["gerar", "title"]);
    assert.deepEqual(Object.keys(cultoGone(row(), LUX, later)), ["gerar"]);
    assert.deepEqual(cultoPatch(row(), want({ date: "2027-01-03T09:00:00Z" }), LUX, later).gerar_change.what, ["date"]);
    assert.ok(cultoPatch(row(), want({ title: "Ceia" }), LUX, later - 31 * 60000).gerar_change, "not over yet");
});

test("changes are told together until the culto is over: a computer that was off for a week hears of every one", () => {
    let r = row();
    const step = (event, at) => { const patch = cultoPatch(r, want(event), LUX, at); r = after(r, patch); return patch.gerar_change; };
    step({ date: "2026-12-27T10:30:00Z" }, NOW);
    assert.deepEqual(step({ date: "2026-12-27T10:30:00Z", location: "Salão" }, NOW + 900000), { what: ["startTime", "location"], from: { startTime: "10:00", location: "Templo" }, to: { startTime: "11:30", location: "Salão" }, when: "2026-12-20T12:15:00.000Z" });
    const back = step({ location: "Salão" }, NOW + 1800000);
    assert.deepEqual([back.what, back.from.startTime, back.to.startTime], [["startTime", "location"], "11:30", "10:00"]);
    // Days later: the others are still there, and "seen" is by column and value, never by `when`.
    assert.deepEqual(step({ location: "Salão", title: "Ceia" }, NOW + 5 * 86400000), { what: ["title", "startTime", "location"], from: { title: "Culto de domingo", startTime: "11:30", location: "Templo" }, to: { title: "Ceia", startTime: "10:00", location: "Salão" }, when: "2026-12-25T12:00:00.000Z" });
    // Cancelled on Tuesday, renamed on Thursday.
    r = row();
    step({ status: "cancelled" }, NOW);
    assert.deepEqual(step({ status: "cancelled", title: "Ceia" }, NOW + 2 * 86400000).what, ["cancelled", "title"]);
    // Over, and then moved ahead: what was told of the one that happened stays behind.
    assert.deepEqual(step({ status: "cancelled", title: "Ceia", date: "2027-01-10T09:00:00Z" }, Date.parse("2026-12-28T12:00:00Z")).what, ["date"]);
    // Cancelled and back in planning the same day: as it is now, from what it was.
    r = row();
    step({ status: "cancelled" }, NOW);
    assert.deepEqual(step({ status: "planning" }, NOW + 900000), { what: ["unpublished"], from: { status: "published" }, to: { status: "planning" }, when: "2026-12-20T12:15:00.000Z" });
    assert.deepEqual(step({ status: "published" }, NOW + 1800000).what, ["published"]);
});
