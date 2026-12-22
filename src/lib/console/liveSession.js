// Which service the screens are in (live.session: "Culto há" and "Próximos"
// on the Pastor, the Palco's Próximo during a video). The session began with
// the first item ever sent and nothing ended it, so the next Sunday still
// counted from the last one and listed its items (audit 2026-12-21, DEZ-227).
// The console decides at each send whether it goes on or a new one starts;
// ending or activating a culto never touches it (its item may still be on
// air, and the Setlist and the Autoplay read it). Pure; console only.

import { airedAt } from "../../../shared/live-state.mjs";

// A service with nothing sent for this long is over: the evening's, or next
// week's, starts its own clock. Never the calendar day (a vigil goes past
// midnight).
export const SESSION_IDLE_MS = 4 * 60 * 60 * 1000;

const STAMPS = (live) => [
    live.session?.startedAt, live.session?.itemAt, live.history?.[0]?.at,
    ...["content", "media", "video", "audio", "tool", "communication"].map((k) => airedAt(live[k])),
];
// A time still to come says nothing: the computer's clock went back since
// (the history keeps its times, liveClock.cjs), or KERYX opened with it behind.
const AHEAD_MS = 60_000;

// Whether the session on the live state is of a service already over.
export function sessionStale(live, now) {
    if (!live?.session) return false;
    const last = Math.max(0, ...STAMPS(live).map(Number).filter((t) => t <= now + AHEAD_MS));
    return now - last >= SESSION_IDLE_MS;
}

// The session a send needs first: { serviceId } to start a new one, or null
// to go on with the one there is. `refServiceId`: the culto of the Setlist
// item sent; without one (a song of the Biblioteca, a passage), the culto the
// console shows (`activeServiceId`). An unknown culto on either side is not
// another one.
export function sessionFor(live, { refServiceId = null, activeServiceId = null } = {}, now = 0) {
    const serviceId = refServiceId || activeServiceId || null;
    const session = live?.session;
    if (!session || sessionStale(live, now)) return { serviceId };
    return session.serviceId && serviceId && session.serviceId !== serviceId ? { serviceId } : null;
}
