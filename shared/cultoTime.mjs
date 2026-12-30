// The church's wall clock, and a culto of the GERAR as a culto (Service) here.
//
// An event's `date` is the instant it starts: its day and its hour are read
// from it in the church's time zone, never in this computer's. `start_time`
// only says whether the hour is known: with none, the hour in `date` is when
// somebody made the event, and is never shown.
//
// Shared: the main process needs it too, and src/ is not in the installer.
// Pure, tested (cultoTime.test.mjs).

export const HOUR = 3600000;

// One formatter of each kind: making one is the slow part, and a list of the
// church's cultos asks for thousands of dates while the console waits. A zone
// nobody knows throws (RangeError) every time.
const formats = new Map();
export function formatIn(locale, tz, options) {
    const key = `${locale} ${tz} ${JSON.stringify(options)}`;
    if (!formats.has(key)) formats.set(key, new Intl.DateTimeFormat(locale, { timeZone: tz, ...options }));
    return formats.get(key);
}

const DAY = { year: "numeric", month: "2-digit", day: "2-digit" };
const CLOCK = { hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" };
const WALL = { ...DAY, ...CLOCK };
const parts = (at, tz, options) => Object.fromEntries(formatIn("en-CA", tz, options).formatToParts(at).map((p) => [p.type, p.value]));
// A date field keeps "26" typed as the year as 0026, and Intl says 26.
const dayText = (p) => `${p.year.padStart(4, "0")}-${p.month}-${p.day}`;

// A date nobody can read (2026-13-45, an imported row) is never an error here,
// or one row takes the whole list with it: no instant (NaN), no day, no hour ("").
//
// An instant (ms) -> its day there, "2026-12-24", and its hour, "20:00".
export const dayOf = (at, tz) => (Number.isFinite(at) ? dayText(parts(at, tz, DAY)) : "");
export const timeOf = (at, tz) => { if (!Number.isFinite(at)) return ""; const p = parts(at, tz, CLOCK); return `${p.hour}:${p.minute}`; };
export const nextDay = (day, n) => dayOf(Date.parse(`${day}T00:00:00Z`) + n * 24 * HOUR, "UTC");
const offsetOf = (at, tz) => {
    if (!Number.isFinite(at)) return NaN;
    const p = parts(at, tz, WALL);
    return Date.parse(`${dayText(p)}T${p.hour}:${p.minute}:${p.second}Z`) - Math.floor(at / 1000) * 1000;
};
// "2026-12-24", "20:00" there -> the instant (ms). Twice: the night the
// clocks change, the first guess may be on the other side.
export const instantOf = (day, time, tz) => {
    const wall = Date.parse(`${day}T${time}:00Z`);
    const guess = wall - offsetOf(wall, tz);
    return wall - offsetOf(guess, tz);
};
// "9:05", "19:00:00" -> "09:05", "19:00"; null when it is no hour ("25:00").
// "24:00" is one: the midnight a day ends with.
export const hhmm = (v) => {
    const m = /^\s*(\d{1,2}):(\d{2})/.exec(String(v || ""));
    const text = m ? `${m[1].padStart(2, "0")}:${m[2]}` : "";
    return m && (text === "24:00" || (Number(m[1]) < 24 && Number(m[2]) < 60)) ? text : null;
};

// When a culto is near: { from, end, to } (ms), or null (no date): from the
// midnight of the day before to 3 h after its end. `date` is the instant it
// starts; `start_time` only says its hour is known, `end_time` is the one
// source of its end (missing = it ends as it starts; before the start = the day
// after); with no hour known it ends with its day. The same rule as the GERAR's
// Mesa, for the Chat (gerarCulto.js); what is over in KERYX's own list and
// notices is cultoSpan's `to`.
const HOURS_AFTER = 3;
export function cultoWindow(culto, tz) {
    const start = Date.parse(culto?.date || "");
    if (!Number.isFinite(start)) return null;
    const day = dayOf(start, tz);
    let end = start;
    if (!hhmm(culto.start_time)) end = instantOf(nextDay(day, 1), "00:00", tz);
    else if (hhmm(culto.end_time)) {
        end = instantOf(day, hhmm(culto.end_time), tz);
        if (end < start) end = instantOf(nextDay(day, 1), hhmm(culto.end_time), tz);
    }
    return { from: instantOf(nextDay(day, -1), "00:00", tz), end, to: end + HOURS_AFTER * HOUR };
}

// The same, without an end that no longer means anything: the GERAR's form that
// moves a culto leaves `end_time` behind, and 10:00-12:00 moved to 17:00 would
// last until noon of the next day, with every culto until then in its shadow.
// So an end on the next day counts up to 12 hours after the start, by the clock
// on the wall (a vigília, 19:00-07:00); past that it is not known.
const LONGEST = 12 * 60;
const minutes = (time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
export function cultoSpan(culto, tz) {
    const w = cultoWindow(culto, tz);
    const end = hhmm(culto?.end_time);
    if (!w || !end || !hhmm(culto.start_time)) return w;
    const back = minutes(timeOf(Date.parse(culto.date), tz)) - minutes(end);
    return back > 0 && back < 24 * 60 - LONGEST ? cultoWindow({ ...culto, end_time: null }, tz) : w;
}

// ---- A culto of the GERAR ----
// One event = one Service row on every computer: its id comes from the event's.
export const GERAR_CULTO = "gerar-"; // as in electron/db/syncScope.cjs
export const gerarCultoId = (eventId) => `${GERAR_CULTO}${eventId}`;
export const isGerarCulto = (id) => String(id ?? "").startsWith(GERAR_CULTO);

const text = (v) => String(v ?? "").trim();
const iso = (v) => { const at = Date.parse(v || ""); return Number.isFinite(at) ? new Date(at).toISOString() : null; };

// The event's name, day, hour and place as the row's columns; `startTime` is
// "" while the hour is not known. null = no date, so no culto.
export function cultoColumns(event, tz) {
    const at = Date.parse(event?.date || "");
    if (!Number.isFinite(at)) return null;
    return { title: text(event.title), date: dayOf(at, tz), startTime: hhmm(event.start_time) ? timeOf(at, tz) : "", location: text(event.location) };
}

// Everything the GERAR says of a culto: those columns and `gerar`, the event's
// facts and which GERAR it is (`from`, its address). Always the same text for
// the same event: two computers that read it must end with one row, and one
// with nothing new must find nothing to write. So never a reading time here.
export function cultoFromEvent(event, tz, from) {
    const columns = cultoColumns(event, tz);
    if (!columns || !event.id) return null;
    return {
        ...columns,
        gerar: {
            from: text(from).replace(/\/+$/, ""),
            id: String(event.id),
            title: columns.title,
            date: iso(event.date),
            start_time: hhmm(event.start_time),
            end_time: hhmm(event.end_time),
            location: columns.location,
            status: text(event.status),
            series_id: event.series_id ? String(event.series_id) : null,
            created_at: iso(event.created_at),
        },
    };
}

// What a status of the GERAR means here: "published" · "unpublished" (draft or
// planning, where a reactivated culto goes back to) · "cancelled" · "archived"
// · "finished" · "gone" (KERYX's own: the GERAR has it no more) · "other" (a
// status newer than this KERYX: listed, never offered).
const STATES = { published: "published", draft: "unpublished", planning: "unpublished", cancelled: "cancelled", archived: "archived", finished: "finished", done: "finished", gone: "gone" };
export const cultoState = (status) => STATES[status] || "other";

// ---- A culto already used here, brought up to date (electron/gerarAgenda.cjs) ----
const COLUMNS = ["title", "date", "startTime", "location"];
const OFF = new Set(["unpublished", "cancelled", "archived", "gone"]);

const over = (facts, tz, now) => { const w = cultoSpan(facts, tz); return Boolean(w) && w.to <= now; };

// What the GERAR changed, `was` to `is` (the facts of `gerar`), on top of what
// it had changed before: { what, from, to, when }, or null. `what` = the columns,
// and the state it is in now when that changed ("published" = back on). Never
// for a culto that is over, nor for a column only somebody here had changed.
// Every change stays until the culto is over: one computer hears of it on
// Tuesday, and the one that opens only on Sunday finds Thursday's written over
// it. What a computer has seen it knows by column and value, never by `when`.
function changeOf(was, is, before, tz, now) {
    if (over(was, tz, now) && over(is, tz, now)) return null;
    const old = { status: was.status, ...cultoColumns(was, tz) };
    const next = { status: is.status, ...cultoColumns(is, tz) };
    const word = (k, v) => (k === "status" ? cultoState(v) : v);
    const differs = (k, v) => v !== undefined && word(k, v) !== word(k, next[k])
        && (k !== "status" || OFF.has(cultoState(next.status)) || (cultoState(next.status) === "published" && OFF.has(cultoState(v))));
    const keys = ["status", ...COLUMNS];
    if (!keys.some((k) => differs(k, old[k]))) return null;
    const first = over(was, tz, now) ? {} : before?.from || {};
    const change = { what: [], from: {}, to: {}, when: new Date(now).toISOString() };
    for (const k of keys) {
        // Changed twice and back as it was: `old`, so whoever read the first is told.
        const from = [first[k], old[k]].find((v) => differs(k, v));
        if (from === undefined) continue;
        change.what.push(k === "status" ? cultoState(next.status) : k);
        change.from[k] = from;
        change.to[k] = next[k];
    }
    return change;
}

// The row of a used culto against what the GERAR says now (`want`:
// cultoFromEvent) -> the columns to write, or null when nothing differs. Always
// against the ROW, never against the reading before: a backup restored, a
// KERYX 0.2.40 and two readings that crossed all leave an old hour in it.
export function cultoPatch(row, want, tz, now) {
    const was = row.gerar || {};
    const patch = Object.fromEntries(COLUMNS.filter((c) => (row[c] ?? "") !== want[c]).map((c) => [c, want[c]]));
    if (Object.entries(want.gerar).some(([k, v]) => (was[k] ?? null) !== v)) {
        patch.gerar = want.gerar;
        const change = changeOf(was, want.gerar, row.gerar_change, tz, now);
        if (change) patch.gerar_change = change;
    }
    return Object.keys(patch).length ? patch : null;
}

// The GERAR has it no more: the row keeps everything else as it was.
export const cultoGone = (row, tz, now) => cultoPatch(row, { ...Object.fromEntries(COLUMNS.map((c) => [c, row[c] ?? ""])), gerar: { ...row.gerar, status: "gone" } }, tz, now);
