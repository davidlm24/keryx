// The church's cultos as one list (owner 2026-12-30): the day of whoever runs
// it, with the cultos made here and the GERAR's.
import test from "node:test";
import assert from "node:assert/strict";
import { cultoList, cultoOffer, cultoMenu } from "./cultoList.js";
import { cultoFromEvent } from "../../../shared/cultoTime.mjs";

const TZ = "Europe/Luxembourg";
const at = (day, hour) => Date.parse(`${day}T${hour}:00+01:00`);
const event = (id, day, start, extra = {}) => ({ id, title: "Culto de domingo", date: new Date(at(day, start || "15:42")).toISOString(), start_time: start, end_time: null, location: "Templo", status: "published", series_id: null, created_at: "2026-10-01T12:00:00Z", ...extra });
// The row its first use makes.
const used = (e, extra = {}) => ({ id: `gerar-${e.id}`, status: "DRAFT", ...cultoFromEvent(e, TZ, "https://igreja.example"), ...extra });
const hand = (id, date, startTime, extra = {}) => ({ id, title: "Ensaio", date, startTime, status: "DRAFT", ...extra });
const list = (now, { events = [], services = [], activeId = "", tz } = {}) => cultoList({ services, agenda: { list: events, tz: TZ }, activeId, now, ...(tz && { tz }) });
const keys = (entries) => entries.map((e) => e.key);

const manha = event("m", "2027-01-03", "10:00", { end_time: "12:00" });
const noite = event("n", "2027-01-03", "19:00", { end_time: "20:30" });

test("one entry a culto, used here or not, by day and hour; the shared Setlist is none of them", () => {
    const l = list(at("2027-01-03", "09:00"), { events: [noite, manha, event("p", "2027-01-10", "10:00")], services: [used(manha), hand("e", "2027-01-02", "20:00"), { id: "s", title: "Setlist", date: "2026-10-01", service_type: "console" }] });
    assert.deepEqual(keys(l.all), ["e", "gerar-m", "gerar-n", "gerar-p"]);
    assert.deepEqual([keys(l.today), keys(l.next), keys(l.past), l.active], [["gerar-m", "gerar-n"], ["gerar-p"], ["e"], null]);
    assert.deepEqual(l.today.map((e) => [e.serviceId, e.event.id, e.state]), [["gerar-m", "m", "published"], [null, "n", "published"]]);
    assert.equal(l.past[0].state, "own");
    assert.equal(l.today.length + l.next.length + l.past.length, l.all.length);
});

test("two of one name on one day are told apart by the hour", () => {
    const l = list(at("2027-01-03", "09:00"), { events: [manha, noite] });
    assert.deepEqual(l.today.map((e) => e.label), ["Culto de domingo · Dom, 3 de jan · 10:00", "Culto de domingo · Dom, 3 de jan · 19:00"]);
    assert.deepEqual(l.today.map((e) => e.when), ["hoje, 10:00", "hoje, 19:00"]);
    // A label is the same tomorrow; `when` is the one that moves.
    const eve = list(at("2027-01-02", "09:00"), { events: [manha] }).next[0];
    assert.deepEqual([eve.label, eve.when], ["Culto de domingo · Dom, 3 de jan · 10:00", "amanhã, 10:00"]);
});

test("no hour, no name, no day, another year", () => {
    const l = list(at("2027-01-03", "09:00"), { events: [event("x", "2027-01-03", null, { title: " " }), manha], services: [hand("old", "2025-06-01", "", { time: "18:00" }), hand("none", "", "")] });
    assert.deepEqual(l.today.map((e) => [e.label, e.time]), [["Culto de domingo · Dom, 3 de jan · 10:00", "10:00"], ["Culto sem nome · Dom, 3 de jan", ""]]);
    assert.equal(l.past[0].label, "Ensaio · Dom, 1 de jun de 2025 · 18:00");
    assert.deepEqual([l.next[0].key, l.next[0].label, l.next[0].when], ["none", "Ensaio", ""]);
});

test("the row is the truth of a culto used here: another computer may know more than this reading", () => {
    const later = { ...noite, date: new Date(at("2027-01-03", "20:00")).toISOString() };
    const l = list(at("2027-01-03", "09:00"), { events: [noite], services: [used(later, { gerar: { ...used(later).gerar, status: "cancelled" } })] });
    assert.deepEqual([l.today[0].time, l.today[0].state], ["20:00", "cancelled"]);
    // And with no agenda at all: a computer not connected to the GERAR.
    const alone = cultoList({ services: [used(manha)], agenda: null, activeId: "gerar-m", now: at("2027-01-03", "09:00"), tz: TZ });
    assert.deepEqual([keys(alone.today), alone.active.key, alone.today[0].event], [["gerar-m"], "gerar-m", null]);
});

test("the states the GERAR may say, and one made here", () => {
    const states = ["published", "draft", "planning", "cancelled", "archived", "finished", "adiado"];
    const l = list(at("2027-01-03", "09:00"), { events: states.map((status, i) => event(`s${i}`, `2027-01-1${i}`, "10:00", { status })) });
    assert.deepEqual(l.next.map((e) => e.state), ["published", "unpublished", "unpublished", "cancelled", "archived", "finished", "other"]);
});

test("a vigília from 22:00 to 00:30 is today's at 00:15, and until it is over", () => {
    const vigilia = event("v", "2027-01-03", "22:00", { title: "Vigília", end_time: "00:30" });
    const seen = (day, hour) => list(at(day, hour), { events: [vigilia, event("w", "2027-01-04", "19:30")], services: [used(vigilia)], activeId: "gerar-v" });
    assert.deepEqual(keys(seen("2027-01-04", "00:15").today), ["gerar-v", "gerar-w"]);
    assert.equal(cultoOffer(seen("2027-01-04", "00:15"), at("2027-01-04", "00:15")), null, "the one running is active");
    assert.deepEqual(keys(seen("2027-01-04", "03:29").today), ["gerar-v", "gerar-w"]);
    const after = seen("2027-01-04", "03:30");
    assert.deepEqual([keys(after.today), keys(after.past), after.active.over], [["gerar-w"], ["gerar-v"], true]);
});

test("today is the church's day, wherever this computer's clock is", () => {
    const bahia = { id: "b", title: "Culto", date: "2027-01-04T01:00:00Z", start_time: "22:00", status: "published" };
    const l = cultoList({ services: [], agenda: { list: [bahia], tz: "America/Bahia" }, now: Date.parse("2027-01-04T00:30:00Z") });
    assert.deepEqual(l.today.map((e) => [e.day, e.time, e.when]), [["2027-01-03", "22:00", "hoje, 22:00"]]);
});

test("offered: today's nearest one not done; the evening's with the morning's still active", () => {
    const offer = (hour, extra = {}, day = "2027-01-03") => cultoOffer(list(at(day, hour), { events: [manha, noite], ...extra }), at(day, hour))?.key ?? null;
    assert.equal(offer("08:00"), "gerar-m");
    assert.equal(offer("11:00"), "gerar-m", "it is running");
    const active = { services: [used(manha)], activeId: "gerar-m" };
    assert.equal(offer("08:00", active), null);
    assert.equal(offer("12:30", active), null, "just over, and the evening is far");
    assert.equal(offer("15:20", active), "gerar-n", "the morning's is over");
    assert.equal(offer("18:30", active), "gerar-n");
    assert.equal(offer("12:30", { ...active, events: [manha, event("t", "2027-01-03", "12:45")] }), "gerar-t", "the next one is nearer than the end of this");
    // "Feito" here, or closed there: not offered again.
    assert.equal(offer("09:00", { services: [used(manha, { status: "COMPLETED" })] }), "gerar-n");
    assert.equal(offer("09:00", { events: [{ ...manha, status: "finished" }, noite] }), "gerar-n");
    // Yesterday's still active, and one activated on the eve for next week.
    const ontem = event("o", "2027-01-02", "20:00");
    assert.equal(offer("08:00", { events: [ontem, manha], services: [used(ontem)], activeId: "gerar-o" }), "gerar-m");
    const sete = event("7", "2027-01-10", "10:00");
    assert.equal(offer("08:00", { events: [manha, sete], services: [used(sete)], activeId: "gerar-7" }), "gerar-m");
    // Nothing today: the eve offers nothing.
    assert.equal(offer("20:00", {}, "2027-01-02"), null);
    assert.equal(offer("23:59"), null, "both are over");
});

test("never offered: not published, cancelled, archived, gone, or a status this KERYX does not know", () => {
    const now = at("2027-01-03", "18:30");
    for (const status of ["draft", "planning", "cancelled", "archived", "finished", "adiado"]) {
        assert.equal(cultoOffer(list(now, { events: [{ ...noite, status }] }), now), null, status);
    }
    assert.equal(cultoOffer(list(now, { services: [used(noite, { gerar: { ...used(noite).gerar, status: "gone" } })] }), now), null);
    // Active and not published: it is the one in use, nothing else is offered.
    const planning = { ...noite, status: "planning" };
    assert.equal(cultoOffer(list(now, { events: [event("k", "2027-01-03", "19:00")], services: [used(planning)], activeId: "gerar-n" }), now), null);
    // Active and cancelled there: today's other one is offered.
    const cancelled = { ...noite, status: "cancelled" };
    assert.equal(cultoOffer(list(now, { events: [event("k", "2027-01-03", "20:00")], services: [used(cancelled)], activeId: "gerar-n" }), now).key, "gerar-k");
});

test("a culto made here is offered as well, one with no hour after the others, and the one with a setlist before its twin", () => {
    const now = at("2027-01-03", "18:30");
    assert.equal(cultoOffer(list(now, { services: [hand("e", "2027-01-03", "19:00")] }), now).key, "e");
    assert.equal(cultoOffer(list(now, { events: [event("x", "2027-01-03", null)] }), now).key, "gerar-x");
    assert.equal(cultoOffer(list(now, { events: [event("x", "2027-01-03", null), noite] }), now).key, "gerar-n");
    assert.equal(cultoOffer(list(now, { events: [noite], services: [hand("e", "2027-01-03", "19:00")] }), now).key, "e");
    assert.equal(cultoOffer(list(now, { services: [hand("e", "2027-01-03", "19:00"), used(noite)], activeId: "e" }), now), null, "the active one is as near");
});

test("a menu never loses today's nor the active one behind the cultos ahead", () => {
    const weeks = Array.from({ length: 14 }, (_, i) => event(`w${i}`, new Date(at("2027-01-10", "12:00") + i * 7 * 86400000).toISOString().slice(0, 10), "10:00"));
    const ontem = event("o", "2026-12-20", "20:00");
    const l = list(at("2027-01-03", "18:30"), { events: [...weeks, manha, noite], services: [used(ontem)], activeId: "gerar-o" });
    const menu = cultoMenu(l);
    assert.deepEqual([keys(menu.today), menu.active.key, keys(menu.next), menu.more], [["gerar-m", "gerar-n"], "gerar-o", ["gerar-w0", "gerar-w1", "gerar-w2", "gerar-w3", "gerar-w4"], 9]);
    // Active far ahead: once, on its own line; active today: among today's.
    const far = cultoMenu(list(at("2027-01-03", "18:30"), { events: [...weeks, noite], services: [used(weeks[12])], activeId: "gerar-w12" }));
    assert.deepEqual([far.active.key, far.next.length, keys(far.next).includes("gerar-w12")], ["gerar-w12", 6, false]);
    const soon = cultoMenu(list(at("2027-01-03", "18:30"), { events: weeks.slice(0, 2), services: [used(weeks[0])], activeId: "gerar-w0" }));
    assert.deepEqual([soon.active.key, keys(soon.next)], ["gerar-w0", ["gerar-w1"]]);
    assert.equal(cultoMenu(list(at("2027-01-03", "18:30"), { services: [used(noite)], activeId: "gerar-n" })).active, null);
    // One that will not happen and nobody used stays out; one planned here stays.
    const off = cultoMenu(list(at("2027-01-03", "18:30"), { events: [{ ...weeks[0], status: "cancelled" }, weeks[1]], services: [used({ ...weeks[1], status: "cancelled" })] }));
    assert.deepEqual([keys(off.next), off.more], [["gerar-w1"], 0]);
    assert.equal(cultoMenu(l, 2).next.length, 0);
});
