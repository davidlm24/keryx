// The service planner's arithmetic (Planejador de culto): when each item
// starts, how long each section runs, when the service ends, and what a
// template keeps. Plain JS, no imports, so node --test can check it.
//
// A "SECTION" item is a header in the Setlist (Pré-culto, Culto, Pós-culto):
// it has no content, takes no time and is never sent to air.

export const TYPE_INFO = {
    SONG: { label: "Música", icon: "music" },
    BIBLE: { label: "Bíblia", icon: "book" },
    VIDEO: { label: "Vídeo", icon: "film" },
    AUDIO: { label: "Áudio", icon: "volume" },
    IMAGE: { label: "Imagem", icon: "image" },
    PDF: { label: "Apresentação", icon: "presentation" },
    POWERPOINT: { label: "Apresentação", icon: "presentation" },
    ANNOUNCEMENT: { label: "Aviso", icon: "megaphone" },
    TEXT: { label: "Texto", icon: "text" },
    TIMER: { label: "Timer", icon: "clock" },
    SECTION: { label: "Seção", icon: "list" },
    MATERIAL: { label: "Escola bíblica", icon: "book" },
};
export const typeLabel = (t) => TYPE_INFO[String(t || "").toUpperCase()]?.label || String(t || "Item");
export const typeIcon = (t) => TYPE_INFO[String(t || "").toUpperCase()]?.icon || "list";
// An aviso (CommunicationVideo row) as a Setlist item: the Setlist's + ›
// Aviso, the planner, and Novo aviso… started from either (2026-11-09). With
// no duration, a minute; a cronômetro's 0 is "sem limite" (DEZ-428).
export const noticeItem = (p) => ({ type: "ANNOUNCEMENT", title: p?.title || p?.text || "Aviso", contentId: p?.id, duration: Math.max(0, Number(p?.duration) || 0) || (p?.type === "timer" ? 0 : 60) });
// Replace only the song identity and duration; the planned slot and the
// operator's singer, notes, end action and enabled state belong to the item.
export const songReplacement = (song) => ({ type: "SONG", title: song.title, contentId: song.contentId, duration: song.duration, take_id: "" });
export const isSection = (item) => String(item?.type || "").toUpperCase() === "SECTION";
// What the console can put on air (sections and disabled items cannot).
export const playableItems = (items) => (items || []).filter((i) => !isSection(i) && i.enabled !== false);

// The playable neighbours of the item on air, in SETLIST order (never the
// history): { prev, next, prevIndex, nextIndex } (indexes in `items`, null
// when there is none). With nothing on air (airId unknown) next is the first
// playable item and prev is none. Sections, disabled items and the ones whose
// song or file is gone (`lost`, cultoFiles.js) are skipped.
export function neighbours(items, airId) {
    const list = items || [];
    const at = airId ? list.findIndex((i) => i.id === airId) : -1;
    const ok = (i) => !isSection(list[i]) && list[i].enabled !== false && !list[i].lost;
    let nextIndex = null;
    for (let i = at + 1; i < list.length; i++) if (ok(i)) { nextIndex = i; break; }
    let prevIndex = null;
    if (at >= 0) for (let i = at - 1; i >= 0; i--) if (ok(i)) { prevIndex = i; break; }
    return { prev: prevIndex === null ? null : list[prevIndex], next: nextIndex === null ? null : list[nextIndex], prevIndex, nextIndex };
}

// A material of the Escola may be a video or a picture (stageFromMaterial).
const MEDIA_TYPES = ["VIDEO", "IMAGE", "PDF", "POWERPOINT", "MATERIAL"];

// Whether the session's Setlist item (live.session.itemId) is still on air
// (the design audit's C-08): after Esc, or once something else went on air,
// it is only the last item sent — the Setlist marks it "último", never red.
// Under Tela preta or the Logo it stays on air, covered (the panels'
// "coberto" look, CRIT-14). Read from what is on top, in
// mainLayer's order (shared/live-state.mjs); a sound item counts while the
// audio channel plays it.
export function itemOnAir(live, items) {
    const id = live?.session?.itemId;
    const it = id ? (items || []).find((x) => x.id === id) : null;
    if (!it) return false;
    const type = String(it.type || "").toUpperCase();
    const own = it.contentId || null;
    if (type === "AUDIO") return Boolean(own) && live.audio?.id === own;
    if (live.tool) return type === "TIMER" && live.tool.mode === "timer";
    if (live.communication) return type === "ANNOUNCEMENT" && Boolean(own) && live.communication.item?.id === own;
    if (live.media) return MEDIA_TYPES.includes(type) && Boolean(own) && live.media.id === own;
    const ref = live.content?.ref;
    if (!ref) return false;
    if (ref.serviceItemId) return ref.serviceItemId === id;
    return Boolean(own) && [ref.songId, ref.passageId, ref.materialId, ref.mediaId].includes(own);
}

const minutesOf = (hhmm) => {
    const m = /^(\d{1,2}):(\d{2})/.exec(String(hhmm || ""));
    return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};
const two = (n) => String(n).padStart(2, "0");
export const clockAt = (seconds) => {
    const s = Math.round(seconds) % 86400;
    return `${two(Math.floor(s / 3600))}:${two(Math.floor((s % 3600) / 60))}`;
};
export const span = (seconds) => {
    const s = Math.max(0, Math.round(seconds || 0));
    const h = Math.floor(s / 3600);
    return h ? `${h}:${two(Math.floor((s % 3600) / 60))}:${two(s % 60)}` : `${Math.floor(s / 60)}:${two(s % 60)}`;
};

// A total, so it never reads as a clock time: "18 min", "1h15", "45 s".
export const total = (seconds) => {
    const s = Math.max(0, Math.round(seconds || 0));
    if (s < 60) return `${s} s`;
    const m = Math.round(s / 60);
    return m < 60 ? `${m} min` : `${Math.floor(m / 60)}h${m % 60 ? two(m % 60) : ""}`;
};

// The service's start in seconds after midnight (startTime, else the legacy
// "time" field); null with no time chosen: none is invented.
export const startOf = (service) => {
    const m = minutesOf(service?.startTime) ?? minutesOf(service?.time);
    return m === null ? null : 60 * m;
};

// -> { rows: [{ item, at, section }], sections: { [index]: { count, seconds } },
//      count, seconds, ends }
// Disabled items keep their place but take no time. The hours (`at`, `ends`)
// are null unless the church wants them (`forecast`: User.show_forecast) and
// the service has a start time (owner 2026-12-22, mark 19 = A: the church
// plans the order).
export function plan(service, items, forecast = false) {
    const start = forecast ? startOf(service) : null;
    let t = 0;
    const rows = [];
    const sections = {};
    let current = null;
    let count = 0;
    for (const [i, item] of (items || []).entries()) {
        if (isSection(item)) {
            current = i;
            sections[i] = { count: 0, seconds: 0 };
            rows.push({ item, at: null, section: i });
            continue;
        }
        const on = item.enabled !== false;
        const d = on ? Math.max(0, Number(item.duration) || 0) : 0;
        rows.push({ item, at: on && start !== null ? start + t : null, section: current });
        if (on) {
            count += 1;
            if (current !== null) { sections[current].count += 1; sections[current].seconds += d; }
            t += d;
        }
    }
    return { rows, sections, count, seconds: t, ends: start === null ? null : start + t };
}

// Templates and copied services keep the per-item behaviour and singer too,
// not just the content reference.
export const templateItems = (items) => (items || []).map((it, order) => ({
    type: it.type, title: it.title || "", order, duration: it.duration || null, notes: it.notes || "", contentId: it.contentId || "",
    ...(it.end_action ? { end_action: it.end_action } : {}), ...(it.requested_by ? { requested_by: it.requested_by } : {}), ...(it.take_id ? { take_id: it.take_id } : {}),
}));

// Rows to create in a service from a template's or another service's items,
// after the ones it already has.
export const itemsFor = (serviceId, source, from = 0) => (source || []).map((it, k) => ({
    serviceId, order: from + k, type: it.type, title: it.title || "", contentId: it.contentId || "", duration: it.duration || null, notes: it.notes || "", enabled: it.enabled !== false,
    ...(it.end_action ? { end_action: it.end_action } : {}), ...(it.requested_by ? { requested_by: it.requested_by } : {}), ...(it.take_id ? { take_id: it.take_id } : {}),
}));

// Status: the three the planner shows; legacy values map onto them.
export const STATUS = [["DRAFT", "Rascunho"], ["READY", "Planejado"], ["COMPLETED", "Feito"]];
export const statusOf = (s) => ({ planning: "DRAFT", ready: "READY", completed: "COMPLETED", LIVE: "READY", ARCHIVED: "COMPLETED" }[s] || s || "DRAFT");

// "Nome · função" -> { member_name, role }
export function parseMember(text) {
    const [name, ...rest] = String(text || "").split("·");
    const member_name = name.trim();
    return member_name ? { member_name, role: rest.join("·").trim() || "Equipe" } : null;
}

// What a stage dragged from the Biblioteca becomes in the Setlist:
// { type, contentId } ("YT" is a link still to be saved as a Media row), or
// null for what does not go in a setlist yet (a notice, a tool…).
export function stageItem(stage) {
    const id = String(stage?.id || "");
    if (stage?.kind === "lyrics" && id.startsWith("song:")) return { type: "SONG", contentId: id.slice(5) };
    if (id.startsWith("yt:")) return { type: "YT", contentId: "" };
    if (id.startsWith("material:")) return { type: "MATERIAL", contentId: id.slice(9) };
    if (id.startsWith("media:")) {
        const k = stage.args?.kind;
        const type = k === "video" || k === "youtube" ? "VIDEO" : k === "audio" ? "AUDIO" : k === "pdf" || k === "presentation" ? "PDF" : k === "powerpoint" ? "POWERPOINT" : "IMAGE";
        return { type, contentId: id.slice(6) };
    }
    return null;
}

// The one toast after rows from the Biblioteca land in the Setlist (Rodada
// O2: several marked rows dropped together say it once). `added` the titles
// that went in, `left` how many could not. Where it went: setlistAdd.js.
export function addedSay(added, left = 0) {
    if (!added.length) return left > 1 ? "Esses itens ainda não entram na setlist; arraste para a Prévia ou o Programa." : "Esse item ainda não entra na setlist; arraste para a Prévia ou o Programa.";
    const head = added.length === 1 ? `${added[0]} na setlist` : `${added.length} itens na setlist`;
    const tail = left ? ` · ${left} ${left === 1 ? "não entra" : "não entram"}` : "";
    return `${head}${tail}.`;
}
