// The culto the Chat talks to (owner 2026-12-22, mockup "Mesa e KERYX",
// quadro 5; the GERAR's adr-mesa-keryx.md, decision 9). The desk chooses by
// the SAME rule as the GERAR's Mesa (its src/lib/culto-ativo.ts: change both
// or neither): a culto is near from the midnight of the day before to 3 h
// after its end, in the church's time zone; the earliest of today's wins,
// with none today the earliest one near. Trocar holds until the one chosen
// is over. The cultos come from the main process (electron/gerarCultos.cjs).
// Pure, tested.
import { gerarPage } from "./gerarView.js";
import { gerarEvent } from "./gerarImport.js";

const HOUR = 3600000;
const HOURS_AFTER = 3;
// The team does not see these in the GERAR.
const HIDDEN = new Set(["draft", "planning", "cancelled"]);
// "Some phone wrote in this culto": the church keeps one Setlist for months,
// so a phone's message counts for the day.
const PHONES_MS = 24 * HOUR;

// ---- The church's wall clock ----
const parts = (at, tz, options) => Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: tz, ...options }).formatToParts(at).map((p) => [p.type, p.value]));
const dayOf = (at, tz) => { const p = parts(at, tz, { year: "numeric", month: "2-digit", day: "2-digit" }); return `${p.year}-${p.month}-${p.day}`; };
const nextDay = (day, n) => dayOf(Date.parse(`${day}T00:00:00Z`) + n * 24 * HOUR, "UTC");
const offsetOf = (at, tz) => {
    const p = parts(at, tz, { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
    return Date.parse(`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}Z`) - Math.floor(at / 1000) * 1000;
};
// "2026-12-24", "20:00" there -> the instant (ms). Twice: the night the
// clocks change, the first guess may be on the other side.
const instantOf = (day, time, tz) => {
    const wall = Date.parse(`${day}T${time}:00Z`);
    const guess = wall - offsetOf(wall, tz);
    return wall - offsetOf(guess, tz);
};
const hhmm = (v) => { const m = /^\s*(\d{1,2}):(\d{2})/.exec(String(v || "")); return m ? `${m[1].padStart(2, "0")}:${m[2]}` : null; };

// When a culto is near: { from, to } (ms), or null (no date). `date` is the
// instant it starts; `start_time` only says its hour is known, `end_time` is
// the one source of its end (missing = it ends as it starts; before the start
// = the day after); with no hour known it ends with its day.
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
    return { from: instantOf(nextDay(day, -1), "00:00", tz), to: end + HOURS_AFTER * HOUR };
}

// The cultos near now, the earliest first.
export function cultosNear(list, now, tz) {
    return (Array.isArray(list) ? list : [])
        .filter((e) => e?.id && !HIDDEN.has(e.status))
        .filter((e) => { const w = cultoWindow(e, tz); return Boolean(w) && w.from <= now && now < w.to; })
        .sort((a, b) => Date.parse(a.date) - Date.parse(b.date) || String(a.id).localeCompare(String(b.id)));
}

// -> { culto, near }: the one the strip shows (null = none near) and all of
// them. `chosen`: Trocar's, while it is near.
export function pickCulto(list, now, tz, chosen = null) {
    const near = cultosNear(list, now, tz);
    const today = dayOf(now, tz);
    const culto = (chosen && near.find((e) => e.id === chosen)) || near.find((e) => dayOf(Date.parse(e.date), tz) === today) || near[0] || null;
    return { culto, near };
}

// "hoje, 10:00" · "amanhã, 18:30" · "Sáb, 21 de nov, 20:00"; with no hour
// known, only the day.
export function cultoWhen(culto, now, tz) {
    const at = Date.parse(culto?.date || "");
    if (!Number.isFinite(at)) return "";
    const day = dayOf(at, tz);
    const today = dayOf(now, tz);
    const piece = (options) => new Intl.DateTimeFormat("pt-BR", { timeZone: tz, ...options }).format(at).replace(".", "");
    const week = piece({ weekday: "short" });
    const word = day === today ? "hoje" : day === nextDay(today, 1) ? "amanhã" : day === nextDay(today, -1) ? "ontem"
        : `${week.charAt(0).toUpperCase()}${week.slice(1)}, ${piece({ day: "numeric" })} de ${piece({ month: "short" })}`;
    return hhmm(culto.start_time) ? `${word}, ${piece({ hour: "2-digit", minute: "2-digit", hour12: false })}` : word;
}

// ---- The conversation ----
const eventId = (r) => String(r?.gerar_event?.id || "");
// From a phone of the local network (the modo Equipe, until it goes).
export const fromPhone = (r) => r?.side !== "operator" && r?.source !== "gerar";
const phonesNow = (rows, now) => rows.some((r) => fromPhone(r) && now - (Date.parse(r.sentAt || "") || 0) < PHONES_MS);

// Everything the Chat shows. `status`: the GERAR's on this computer (null =
// not asked yet; undefined = no desktop); `rows`: the KERYX culto's chat;
// `online`: the browser's word. -> {
//   link    "off" no connection here · "load" not known yet · "wait" the
//           cultos not read yet · "none" none near · "culto"
//   culto, near [{ culto, when }], when    the strip and Trocar's list
//   rows    the culto's messages, and what has no culto (the phones')
//   mixed   the phones' are among them: a message from the GERAR says so
//   offline, phones (they still take an answer over the Wi-Fi)
//   canWrite, canSend, target (the message's gerar_event), line { words, tone }
// }
export function chatView({ status, rows = [], now = Date.now(), online = true }) {
    const page = status ? gerarPage(status) : "off";
    const linked = page === "on" || page === "offline";
    const cultos = linked ? status.cultos : null;
    const at = now + (Number(cultos?.skew) || 0);
    const { culto, near } = cultos ? pickCulto(cultos.list, at, cultos.tz, cultos.chosen) : { culto: null, near: [] };
    const link = status === null ? "load" : !linked ? "off" : !cultos ? "wait" : culto ? "culto" : "none";
    // Not connected, the messages the sync brings are all there is to read.
    const shown = link === "off" || link === "load" ? rows : rows.filter((r) => !eventId(r) || eventId(r) === culto?.id);
    const offline = linked && (!online || (page === "offline" && Boolean(status.error)));
    const phones = phonesNow(shown, now);
    return {
        link, culto, offline, phones, rows: shown,
        when: culto ? cultoWhen(culto, at, cultos.tz) : "",
        near: near.map((e) => ({ culto: e, when: cultoWhen(e, at, cultos.tz) })),
        mixed: shown.some(fromPhone),
        canWrite: Boolean(culto) || phones,
        canSend: phones || (Boolean(culto) && !offline),
        target: culto ? gerarEvent(culto) : null,
        line: lineOf({ link, offline, phones, some: shown.length > 0 }),
    };
}

// What the line over the field says ("" = nothing): where the message goes,
// or why there is nowhere. With no message on screen the empty state says it.
export const UNLINKED = "Este computador não está ligado ao GERAR";
export const NONE_NEAR = "Nenhum culto perto";
export const NONE_HELP = "O chat manda para o culto de hoje ou para o próximo do GERAR. Quando houver um, você escreve aqui.";
function lineOf({ link, offline, phones, some }) {
    const warn = (words) => ({ words, tone: "warn" });
    const quiet = (words) => ({ words, tone: "quiet" });
    if (phones) {
        if (link === "culto") return offline ? warn("Sem internet. Vai agora para os celulares e para o GERAR quando a internet voltar.") : null;
        if (link === "off") return quiet("Sem conexão com o GERAR. Vai só para os celulares.");
        if (link === "none") return quiet("Nenhum culto do GERAR perto. Vai só para os celulares.");
        return link === "wait" ? quiet("Vai só para os celulares.") : null;
    }
    if (link === "culto") return offline ? warn("Sem internet. O texto fica guardado aqui até a conexão voltar.") : null;
    if (!some) return null;
    if (link === "off") return quiet(`${UNLINKED}.`);
    return link === "none" ? quiet(`${NONE_NEAR}. ${NONE_HELP}`) : null;
}

// Where a message is for the strip: "here" (read as it comes), "other" (a
// culto near: Trocar, or the toast's Ver, shows it) or "away" (its culto is
// not near: it shows when it is).
export function messagePlace(r, view) {
    const id = eventId(r);
    if (!id || view.link === "off" || view.link === "load" || id === view.culto?.id) return "here";
    return view.near.some((n) => n.culto.id === id) ? "other" : "away";
}

// What the toast adds of a message that is not in the conversation shown.
export function placeWords(r, view, now = Date.now()) {
    const place = messagePlace(r, view);
    if (place === "here") return "";
    const name = String(r.gerar_event?.title || "").trim() || "outro culto";
    if (place === "other") return ` · ${name}`;
    const day = String(r.gerar_event?.date || "").slice(0, 10);
    const m = /^\d{4}-(\d{2})-(\d{2})$/.exec(day);
    const ahead = m && Date.parse(day) > now;
    return ` · ${name}${m ? `, ${m[2]}/${m[1]}` : ""}${ahead ? " · aparece no Chat na véspera" : ""}`;
}

// ---- The dots ----
// Each culto's conversation has its own "seen until" (`by`: { culto id | "":
// ISO }), so reading one never clears another's; `base` is the one mark of
// before, for all of them.
const seenOf = (id, { base = "", by = {} } = {}) => (String(by[id] || "") > base ? by[id] : base);
const unreadIn = (rows, seen) => rows.filter((r) => r?.side !== "operator" && String(r.sentAt || "") > seenOf(eventId(r), seen));
// -> { any, cultos: [ids], count, others }: what waits in the conversations
// that can be opened now — how many messages, and how many of them in a
// culto Trocar leads to; one whose culto is not near lights nothing and
// counts nowhere.
export function chatUnread(rows, view, seen) {
    const fresh = unreadIn(rows, seen).filter((r) => messagePlace(r, view) !== "away");
    const others = fresh.filter((r) => messagePlace(r, view) === "other");
    return { any: fresh.length > 0, cultos: [...new Set(others.map(eventId))], count: fresh.length, others: others.length };
}
// The marks once the conversation on screen was read; null = nothing new.
const KEEP = 20;
export function chatSeen(view, seen) {
    const by = { ...(seen.by || {}) };
    let moved = false;
    for (const r of view.rows) {
        const id = eventId(r);
        const at = String(r.sentAt || "");
        if (at <= seenOf(id, { base: seen.base, by })) continue;
        delete by[id];
        by[id] = at;
        moved = true;
    }
    return moved ? { base: seen.base || "", by: Object.fromEntries(Object.entries(by).slice(-KEEP)) } : null;
}
