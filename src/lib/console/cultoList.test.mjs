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
    // The same after it begins: the one made by hand ends with its twin.
    const running = (hour) => cultoOffer(list(at("2027-01-03", hour), { events: [noite], services: [hand("e", "2027-01-03", "19:00")] }), at("2027-01-03", hour))?.key ?? null;
    assert.deepEqual(["19:05", "20:29", "20:30", "21:30"].map(running), ["e", "e", null, null]);
});

test("with one active that has begun, what began before it or with it is never offered: the same culto made by hand", () => {
    const mao = hand("h", "2027-01-03", "10:00", { title: "Culto de domingo" });
    const offer = (hour, extra = {}) => cultoOffer(list(at("2027-01-03", hour), { events: [manha, noite], services: [mao], activeId: "h", ...extra }), at("2027-01-03", hour))?.key ?? null;
    for (const hour of ["09:30", "09:59", "10:00", "10:01", "10:30", "11:59", "12:59"]) assert.equal(offer(hour), null, hour);
    // It has no end of its own: its twin's is the end of both, as with the twin active.
    const twin = { services: [used(manha)], activeId: "gerar-m" };
    for (const hour of ["12:30", "13:30", "15:20", "18:30"]) assert.equal(offer(hour), offer(hour, twin), hour);
    assert.deepEqual([offer("13:30"), offer("15:20"), offer("18:30")], [null, "gerar-n", "gerar-n"]);
    assert.equal(offer("15:20", { events: [manha] }), null);
    assert.equal(offer("13:30", { events: [noite] }), "gerar-n", "with no twin it is over 3 h after it began");
    // A later one of today that is nearer still is, once this one has ended.
    const tarde = event("j", "2027-01-03", "12:45");
    assert.deepEqual(["11:59", "12:20", "12:30"].map((h) => offer(h, { events: [manha, tarde] })), [null, null, "gerar-j"]);
    assert.equal(offer("12:00", { events: [{ ...manha, end_time: null }, tarde] }), "gerar-j", "no end known at all");
    // "Feito" on the one made by hand: its twin was done with it.
    const feito = { services: [{ ...mao, status: "COMPLETED" }], activeId: "" };
    assert.equal(offer("11:45", { ...feito, events: [manha] }), null);
    assert.equal(offer("11:45", feito), "gerar-n");
    // The evening's activated on the eve: the morning's is nearer, and has its turn.
    const cedo = { services: [used(noite)], activeId: "gerar-n" };
    assert.deepEqual(["09:30", "10:30", "18:30"].map((h) => offer(h, cedo)), ["gerar-m", "gerar-m", null]);
});

test("active with no hour known: never one that has begun, nor another in the middle of the service", () => {
    const h = hand("h", "2027-01-03", "", { title: "Domingo" });
    const offer = (hour, extra = {}, day = "2027-01-03") => cultoOffer(list(at(day, hour), { events: [manha, noite], services: [h], activeId: "h", ...extra }), at(day, hour))?.key ?? null;
    assert.deepEqual(["09:30", "10:00", "10:30", "11:59", "14:00", "18:30", "19:10"].map((x) => offer(x)), ["gerar-m", null, null, null, null, "gerar-n", null]);
    // The morning's is not in the GERAR: the evening's only when it is close.
    assert.deepEqual(["00:30", "10:30", "15:59", "16:00", "18:59"].map((x) => offer(x, { events: [noite] })), [null, null, null, "gerar-n", "gerar-n"]);
    // Two in the morning: the second waits for the first, as when the hour is known.
    const cedo = { events: [event("a", "2027-01-03", "09:00", { end_time: "10:30" }), event("b", "2027-01-03", "11:00", { end_time: "12:30" })] };
    assert.deepEqual(["09:05", "10:30", "10:50", "11:05"].map((x) => offer(x, cedo)), [null, null, "gerar-b", null]);
    // Both with no hour, one day: the same one.
    assert.equal(offer("18:30", { events: [event("x", "2027-01-03", null)] }), null);
    // Of another day, still active or activated ahead: today's are offered as ever.
    for (const date of ["2026-12-27", "2027-01-10"]) assert.deepEqual(["08:00", "10:30", "18:30"].map((x) => offer(x, { services: [{ ...h, date }] })), ["gerar-m", "gerar-m", "gerar-n"], date);
});

test("Feito with no hour known: it stands for one culto of its day that has begun", () => {
    const feito = (id, date = "2027-01-03") => hand(id, date, "", { status: "COMPLETED" });
    const offer = (hour, services, events = [manha, noite], day = "2027-01-03") => cultoOffer(list(at(day, hour), { events, services }), at(day, hour))?.key ?? null;
    assert.deepEqual(["09:30", "11:55", "13:30", "15:01", "18:30", "19:10"].map((x) => offer(x, [feito("h")])), ["gerar-m", "gerar-n", "gerar-n", "gerar-n", "gerar-n", "gerar-n"]);
    assert.equal(offer("11:55", [feito("h")], [manha]), null);
    assert.equal(offer("20:40", [feito("h"), feito("h2")]), null, "both were done");
    assert.equal(offer("20:40", [used(manha, { status: "COMPLETED" }), feito("h2")]), null);
    // One of another day says nothing of today; one of the GERAR is itself.
    assert.equal(offer("10:30", [feito("h", "2027-01-02")]), "gerar-m");
    const x = event("x", "2027-01-03", null);
    assert.equal(offer("10:30", [used(x, { status: "COMPLETED" })], [manha, x]), "gerar-m");
    assert.equal(offer("18:30", [feito("h")], [x]), null, "both with no hour: the same one");
});

test("one that has ended is never offered, nor one from before a culto already done", () => {
    const offer = (hour, services, events) => cultoOffer(list(at("2027-01-03", hour), { events, services }), at("2027-01-03", hour))?.key ?? null;
    assert.deepEqual(["11:59", "12:00", "14:59"].map((h) => offer(h, [], [manha, noite])), ["gerar-m", "gerar-n", "gerar-n"]);
    // With no end known, for the 3 hours it may still be going on.
    const semFim = { ...manha, end_time: null };
    assert.deepEqual(["11:30", "12:59", "13:00"].map((h) => offer(h, [], [semFim, noite])), ["gerar-m", "gerar-m", "gerar-n"]);
    // The second of the morning is Feito: the first, with no end, is behind it.
    const segundo = event("b", "2027-01-03", "11:00");
    const feito = [used(segundo, { status: "COMPLETED" })];
    assert.deepEqual(["10:30", "12:15"].map((h) => offer(h, feito, [semFim, segundo, noite])), ["gerar-m", "gerar-n"], "Feito beforehand says nothing yet");
    // Feito with no hour known, after both: neither comes back.
    for (const events of [[manha, { ...segundo, end_time: "12:20" }, noite], [semFim, segundo, noite]]) assert.equal(offer("12:30", [hand("h", "2027-01-03", "", { status: "COMPLETED" })], events), "gerar-n");
});

test("a vigília made by hand goes on past midnight: neither its twin nor Sunday's takes its place", () => {
    const longa = event("v", "2027-01-02", "22:00", { title: "Vigília", end_time: "06:00" });
    const curta = { ...longa, end_time: "00:30" };
    const at22 = (extra = {}) => hand("h", "2027-01-02", "22:00", { title: "Vigília", ...extra });
    const offer = (day, hour, event_, h, activeId = "h") => cultoOffer(list(at(day, hour), { events: [event_, manha], services: [h], activeId }), at(day, hour))?.key ?? null;
    for (const h of [at22(), at22({ startTime: "" })]) {
        assert.equal(offer("2027-01-02", "23:00", longa, h), null);
        for (const hour of ["00:59", "01:01", "02:30", "03:10", "05:30", "06:00", "07:59"]) assert.equal(offer("2027-01-03", hour, longa, h), null, `${h.startTime} ${hour}`);
        assert.equal(offer("2027-01-03", "08:30", longa, h), "gerar-m");
        for (const hour of ["00:15", "00:59", "01:01", "02:30", "03:29"]) assert.equal(offer("2027-01-03", hour, curta, h), null, `${h.startTime} ${hour}`);
        // Feito: Sunday's is the next one, never the twin.
        for (const hour of ["00:35", "00:59", "01:01", "03:10", "05:30"]) for (const e of [longa, curta]) assert.equal(offer("2027-01-03", hour, e, { ...h, status: "COMPLETED" }, ""), "gerar-m", `${h.startTime} ${hour}`);
    }
});

test("the evening's activated: the morning's has its turn while it runs, never once it has ended", () => {
    const semFim = { ...manha, end_time: null };
    const offer = (hour, m, activeId = "gerar-n", more = []) => cultoOffer(list(at("2027-01-03", hour), { events: [m, noite, ...more], services: [used(noite), hand("w", "2027-01-10", "")], activeId }), at("2027-01-03", hour))?.key ?? null;
    assert.deepEqual(["08:00", "10:30", "11:59", "12:00", "12:05", "13:30", "14:59", "15:01"].map((h) => offer(h, manha)), ["gerar-m", "gerar-m", "gerar-m", null, null, null, null, null]);
    // No end known: an hour into it it is surely still going on.
    assert.deepEqual(["10:05", "10:59", "12:05", "12:30"].map((h) => offer(h, semFim)), ["gerar-m", "gerar-m", null, null]);
    // One in between is offered in its turn.
    assert.equal(offer("13:30", manha, "gerar-n", [event("t", "2027-01-03", "15:00", { end_time: "16:00" })]), "gerar-t");
    // Next Sunday's, activated after the morning's to plan it, its hour not set.
    assert.deepEqual([offer("11:00", manha, "w"), offer("12:05", manha, "w")], ["gerar-m", "gerar-n"]);
});

test("moved later in the GERAR with its old end left behind: over 3 h after it begins, not the next day", () => {
    const tarde = event("m", "2027-01-03", "17:00", { end_time: "12:00" });
    const offer = (hour) => cultoOffer(list(at("2027-01-03", hour), { events: [tarde, noite], services: [used(tarde)], activeId: "gerar-m" }), at("2027-01-03", hour))?.key ?? null;
    assert.deepEqual(["16:50", "17:30", "18:30", "19:00", "20:00"].map(offer), [null, null, "gerar-n", "gerar-n", "gerar-n"]);
    // Saturday's is not Sunday morning's.
    const sab = event("s", "2027-01-02", "15:00", { end_time: "12:00" });
    for (const hour of ["08:00", "09:45", "10:30", "11:55"]) for (const extra of [{}, { services: [used(sab)], activeId: "gerar-s" }]) {
        const l = list(at("2027-01-03", hour), { events: [sab, manha], ...extra });
        assert.deepEqual([keys(l.today), keys(l.past), cultoOffer(l, at("2027-01-03", hour)).key], [["gerar-m"], ["gerar-s"], "gerar-m"], hour);
    }
});

test("a culto at midnight is offered, and among today's, while everybody gets ready for it", () => {
    const virada = event("v", "2027-01-01", "00:00", { title: "Culto da virada", end_time: "01:30" });
    const seen = (day, hour, extra = {}) => { const l = list(at(day, hour), { events: [virada, event("w", "2027-01-01", "19:00")], ...extra }); return [keys(l.today), keys(l.next), cultoOffer(l, at(day, hour))?.key ?? null]; };
    assert.deepEqual(seen("2026-12-31", "20:59"), [[], ["gerar-v", "gerar-w"], null]);
    assert.deepEqual(seen("2026-12-31", "21:00"), [["gerar-v"], ["gerar-w"], "gerar-v"]);
    assert.deepEqual(seen("2026-12-31", "23:30"), [["gerar-v"], ["gerar-w"], "gerar-v"]);
    assert.deepEqual(seen("2027-01-01", "00:01"), [["gerar-v", "gerar-w"], [], "gerar-v"]);
    const noite31 = event("e", "2026-12-31", "18:00", { end_time: "19:30" });
    assert.equal(seen("2026-12-31", "23:30", { events: [noite31, virada], services: [used(noite31)], activeId: "gerar-e" })[2], "gerar-v", "the evening's is over");
    // Tomorrow's with no hour known is tomorrow's.
    assert.deepEqual(seen("2026-12-31", "23:30", { events: [event("x", "2027-01-01", null, { date: "2026-12-31T23:10:00Z" })], services: [hand("y", "2027-01-01", "")] })[0], []);
});

test("one row with a day or an hour nobody can read never takes the others with it", () => {
    // "26" typed as the year is what Chromium's date field keeps as 0026.
    const bad = [["ano", "0026-12-27", "19:00"], ["ano2", "0027-01-03", ""], ["mes", "2026-13-45", "19:00"], ["zero", "0000-00-00", ""], ["longe", "9999-12-31", ""], ["cinco", "20277-01-03", "10:00"], ["hora", "2027-01-03", "25:00"], ["minuto", "2027-01-03", "10:75"]];
    const l = list(at("2027-01-03", "18:30"), { events: [noite], services: bad.map(([id, date, startTime]) => hand(id, date, startTime)) });
    assert.equal(l.all.length, bad.length + 1);
    assert.equal(l.today.length + l.next.length + l.past.length, l.all.length);
    assert.equal(cultoOffer(l, at("2027-01-03", "18:30")).key, "gerar-n");
    const of = Object.fromEntries(l.all.map((e) => [e.key, e]));
    assert.deepEqual([of.ano.day, of.ano.over, of.ano.label], ["0026-12-27", true, "Ensaio · Dom, 27 de dez de 26 · 19:00"], "the year says what is wrong");
    assert.deepEqual(["mes", "zero", "cinco"].map((k) => [of[k].day, of[k].time, of[k].at]), Array(3).fill(["", "", null]));
    assert.deepEqual(["hora", "minuto"].map((k) => [of[k].day, of[k].time]), Array(2).fill(["2027-01-03", ""]), "the day is known, the hour is not");
});

test("a list of years is made without a new formatter for each date", () => {
    const now = at("2027-01-03", "09:00");
    const services = Array.from({ length: 300 }, (_, i) => hand(`s${i}`, new Date(now - i * 3 * 86400000).toISOString().slice(0, 10), "19:00"));
    const make = () => cultoList({ services, agenda: { list: [manha, noite], tz: TZ }, now });
    const first = make();
    const { DateTimeFormat } = Intl;
    let made = 0;
    Intl.DateTimeFormat = function (...args) { made += 1; return new DateTimeFormat(...args); };
    try { assert.deepEqual(make(), first); } finally { Intl.DateTimeFormat = DateTimeFormat; }
    assert.equal(made, 0);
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
