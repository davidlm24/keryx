// The church's cultos as ONE list (owner 2026-12-30): the ones made here and
// the GERAR's, used here already or not, each once, by the clock of the church.
// Every place that lists, names or offers a culto reads it here, so none cuts
// today's off behind the future ones, and two of one name are told apart by the
// day and the hour. The agenda is the main process's (electron/gerarAgenda.cjs,
// useGerarAgenda); without one (a computer not connected to the GERAR) the list
// is made of the rows alone, by this computer's clock. Pure, tested.
import { cultosOf } from "./consoleSetlist.js";
import { statusOf } from "./setlist.js";
import { cultoWhen, dayWords } from "./gerarCulto.js";
import { HOUR, dayOf, timeOf, instantOf, hhmm, cultoWindow, cultoState, gerarCultoId, isGerarCulto } from "../../../shared/cultoTime.mjs";

const NO_NAME = "Culto sem nome";
// Past this the day alone could be of another year.
const YEAR_MS = 180 * 24 * HOUR;
// Not going to happen, or already closed in the GERAR.
const CLOSED = new Set(["cancelled", "archived", "finished", "gone"]);
// One that begins after midnight is today's from here: people get ready for the
// culto da virada on the 31st.
const SOON_MS = 3 * HOUR;

// What the clock reads of a row, in the shape of an event: its own columns are
// the truth (the main process keeps a GERAR one in step), its end the GERAR's.
// A day nobody can read is no day, an hour none is no hour.
function factsOf(row, tz) {
    const day = /^\d{4}-\d{2}-\d{2}/.exec(String(row.date || ""))?.[0];
    const start = hhmm(row.startTime) || hhmm(row.time);
    const at = day ? instantOf(day, start || "00:00", tz) : NaN;
    return { date: Number.isFinite(at) ? new Date(at).toISOString() : null, start_time: start, end_time: row.gerar?.end_time || null };
}

function entry(row, event, { activeId, now, tz }) {
    const facts = row ? factsOf(row, tz) : event;
    const at = Date.parse(facts.date || "");
    const dated = Number.isFinite(at);
    const w = cultoWindow(facts, tz);
    const time = dated && hhmm(facts.start_time) ? timeOf(at, tz) : "";
    const title = String((row || event).title || "").trim() || NO_NAME;
    const theirs = !row || isGerarCulto(row.id) || Boolean(row.gerar?.id);
    const done = Boolean(row) && statusOf(row.status) === "COMPLETED";
    return {
        key: row ? row.id : gerarCultoId(event.id),
        serviceId: row ? row.id : null,
        event: event || null,
        title,
        at: dated ? at : null,
        end: w ? w.end : null,
        day: dated ? dayOf(at, tz) : "",
        time,
        when: cultoWhen(facts, now, tz),
        label: [title, dated && dayWords(at, tz, Math.abs(at - now) > YEAR_MS), time].filter(Boolean).join(" · "),
        // "own" = made here; else what the GERAR says of it (cultoState).
        state: theirs ? cultoState(row ? row.gerar?.status : event.status) : "own",
        done,
        active: Boolean(row) && row.id === activeId,
        over: Boolean(w) && w.to <= now,
    };
}

// The hour is not known: after the others of its day.
const byTime = (a, b) => a.day.localeCompare(b.day) || (a.time || "99:99").localeCompare(b.time || "99:99") || a.title.localeCompare(b.title, "pt-BR") || a.key.localeCompare(b.key);

// `services`: the Service rows; `agenda`: { list, tz } or null; `activeId`: the
// church's active culto; `now`: ms, on the GERAR's clock when there is one. ->
//   all     every culto once, by day and hour
//   today   of the church's day; one that began before it and is not over (a
//           vigília is not "yesterday's" at midnight); one of tomorrow that
//           begins within 3 hours
//   next    after today, the nearest first; with no day, last
//   past    the others, the latest first
//   active  the active one, wherever it is, or null
export function cultoList({ services, agenda = null, activeId = "", now, tz = agenda?.tz || Intl.DateTimeFormat().resolvedOptions().timeZone }) {
    const ctx = { activeId: String(activeId || ""), now, tz };
    const events = new Map((agenda?.list || []).filter((e) => e?.id && Number.isFinite(Date.parse(e.date || ""))).map((e) => [gerarCultoId(e.id), e]));
    const rows = cultosOf(services);
    const used = new Set(rows.map((r) => r.id));
    const all = [
        ...rows.map((r) => entry(r, events.get(r.id) || null, ctx)),
        ...[...events].filter(([key]) => !used.has(key)).map(([, e]) => entry(null, e, ctx)),
    ].sort(byTime);
    const day = dayOf(now, tz);
    const isToday = (e) => Boolean(e.day) && (e.day === day || (e.day < day ? !e.over : Boolean(e.time) && e.at - now <= SOON_MS));
    return {
        today: all.filter(isToday),
        active: all.find((e) => e.active) || null,
        next: [...all.filter((e) => e.day > day && !isToday(e)), ...all.filter((e) => !e.day)],
        past: all.filter((e) => e.day && e.day < day && e.over).reverse(),
        all,
    };
}

// The culto to offer, or null: today's nearest that is still to be done — not
// "Feito" here, nor closed or over in the GERAR —, unless it is the active one
// already. So the evening's is offered with the morning's still active. One
// not published yet is never offered; active, it counts as any other.
//
// Behind what the church is at, nothing is offered: what began before the active
// one, or with it, once that has begun, and what began with one already done.
// Most often it is the same culto made by hand, which has no end here: its twin
// of the GERAR would ask to take its place all through the service.
export function cultoOffer(list, now) {
    const away = (e) => (!e.time ? Infinity : now < e.at ? e.at - now : Math.max(0, now - e.end));
    const active = list.today.find((e) => e.active && !e.done && !CLOSED.has(e.state));
    // Active with no hour known: it may have begun already.
    const since = !active || (active.time && active.at > now) ? -Infinity : active.time ? active.at : now;
    const behind = (e) => Boolean(e.time) && (e.at <= since || list.today.some((d) => d.done && d.time && d.at === e.at));
    const near = list.today
        .filter((e) => !e.over && !e.done && !CLOSED.has(e.state) && (e.active || (["published", "own"].includes(e.state) && !behind(e))))
        .map((e) => ({ e, away: away(e) }))
        .sort((a, b) => (a.away === b.away ? 0 : a.away - b.away) || b.e.active - a.e.active || Boolean(b.e.serviceId) - Boolean(a.e.serviceId) || byTime(a.e, b.e));
    return near.length && !near[0].e.active ? near[0].e : null;
}

// For a menu: { today, active, next, more }. Today's and the active one are
// always there, however many cultos are ahead; `active` only when it is not
// among today's; `next` fills up to `max`, without the ones that will not
// happen and nobody used here; `more` = how many were left out.
export function cultoMenu(list, max = 8) {
    const active = list.active && !list.today.includes(list.active) ? list.active : null;
    const next = list.next.filter((e) => e !== active && !e.done && (e.serviceId || !CLOSED.has(e.state)));
    const room = Math.max(0, max - list.today.length - (active ? 1 : 0));
    return { today: list.today, active, next: next.slice(0, room), more: Math.max(0, next.length - room) };
}
