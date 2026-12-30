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
import { HOUR, dayOf, timeOf, instantOf, hhmm, cultoSpan, cultoState, gerarCultoId, isGerarCulto } from "../../../shared/cultoTime.mjs";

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
    const w = cultoSpan(facts, tz);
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
// "Feito" here, nor closed or over in the GERAR —, when it is nearer than the
// active one. So the evening's is offered with the morning's still active. One
// not published yet is never offered; active, it counts as any other.
//
// Taking an offer changes the Setlist of every console, so none is made in the
// middle of the active one. Most often a culto made by hand is one of the GERAR's
// too, and has no end here, or no hour at all: it is read as its twin, the one
// that begins with it or, with no hour, one of its day that has begun.
export function cultoOffer(list, now) {
    const same = (a, b) => a.day === b.day && a.time === b.time;
    const begun = (e) => Boolean(e.time) && e.at <= now;
    const twins = (e) => list.all.filter((x) => x === e || (same(x, e) && !CLOSED.has(x.state)));
    const endOf = (e) => Math.max(...twins(e).map((x) => x.end));
    const away = (e) => (!e.time ? Infinity : now < e.at ? e.at - now : Math.max(0, now - endOf(e)));

    // The active one, and how near it is while it, or its twin, is not over.
    const active = list.active && !list.active.done && !CLOSED.has(list.active.state) ? list.active : null;
    const ahead = Boolean(active) && (active.time ? active.at > now : list.next.includes(active));
    const church = !active ? [] : active.time ? twins(active) : list.all.filter((e) => e.day === active.day && begun(e) && !CLOSED.has(e.state));
    const near = Math.min(...church.filter((e) => !e.over && list.today.includes(e)).map(away));

    // "Feito" with no hour known stands for the first of its day that has begun
    // and is not done.
    const done = list.all.filter((e) => e.done);
    const loose = done.filter((e) => e.state === "own" && e.day && !e.time);
    const stood = new Set();
    for (const d of loose) {
        const twin = list.all.find((e) => e.day === d.day && begun(e) && !e.done && ["published", "own", "finished"].includes(e.state) && !stood.has(e));
        if (twin) stood.add(twin);
    }

    // With no end known it may last 3 hours (`over`); an hour, once the church
    // has gone on to another.
    const ended = (e) => now >= (endOf(e) > e.at ? endOf(e) : ahead || loose.some((d) => d.day === e.day) ? e.at + HOUR : Infinity);
    // Behind what the church is at: what has ended; what began before or with
    // one already done, or the active one once that has begun; with no hour known
    // for the active one, what has begun, and until it is over what is not close.
    const behind = (e) => {
        if (stood.has(e) || done.some((d) => same(d, e) || (begun(d) && begun(e) && e.at <= d.at)) || (active && same(active, e))) return true;
        if (!e.time) return false;
        if (ended(e)) return true;
        if (!active || ahead) return false;
        if (active.time) return e.at <= active.at;
        return (begun(e) && e.day <= active.day) || (list.today.includes(active) && e.at - now > SOON_MS);
    };
    return list.today
        .filter((e) => !e.over && !e.done && ["published", "own"].includes(e.state) && !behind(e) && (near === Infinity || away(e) < near))
        .sort((a, b) => (away(a) === away(b) ? 0 : away(a) - away(b)) || Boolean(b.serviceId) - Boolean(a.serviceId) || byTime(a, b))[0] || null;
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
