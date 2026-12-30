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

const parts = (at, tz, options) => Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: tz, ...options }).formatToParts(at).map((p) => [p.type, p.value]));
const CLOCK = { hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" };
// An instant (ms) -> its day there, "2026-12-24", and its hour, "20:00".
export const dayOf = (at, tz) => { const p = parts(at, tz, { year: "numeric", month: "2-digit", day: "2-digit" }); return `${p.year}-${p.month}-${p.day}`; };
export const timeOf = (at, tz) => { const p = parts(at, tz, CLOCK); return `${p.hour}:${p.minute}`; };
export const nextDay = (day, n) => dayOf(Date.parse(`${day}T00:00:00Z`) + n * 24 * HOUR, "UTC");
const offsetOf = (at, tz) => {
    const p = parts(at, tz, { year: "numeric", month: "2-digit", day: "2-digit", ...CLOCK });
    return Date.parse(`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}Z`) - Math.floor(at / 1000) * 1000;
};
// "2026-12-24", "20:00" there -> the instant (ms). Twice: the night the
// clocks change, the first guess may be on the other side.
export const instantOf = (day, time, tz) => {
    const wall = Date.parse(`${day}T${time}:00Z`);
    const guess = wall - offsetOf(wall, tz);
    return wall - offsetOf(guess, tz);
};
// "9:05", "19:00:00" -> "09:05", "19:00"; null when it is no hour.
export const hhmm = (v) => { const m = /^\s*(\d{1,2}):(\d{2})/.exec(String(v || "")); return m ? `${m[1].padStart(2, "0")}:${m[2]}` : null; };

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
