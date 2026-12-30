import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { dayOf, timeOf, nextDay, instantOf, hhmm, cultoColumns, cultoFromEvent, gerarCultoId, isGerarCulto, GERAR_CULTO } from "./cultoTime.mjs";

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
    assert.equal(timeOf(Date.parse("2026-12-27T23:00:00Z"), "Europe/Luxembourg"), "00:00");
    assert.equal(dayOf(Date.parse("2026-12-27T23:00:00Z"), "Europe/Luxembourg"), "2026-12-28");
});
