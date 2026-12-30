// What goes back to the GERAR (owner 2026-11-18, wave 3; the brief's "fila
// de volta", in the mould of reportQueue.cjs): the operator's Atendido,
// Desfazer and Excluir on a request that came from the GERAR, and the
// operator's chat reply (D7 = A; src/lib/console/gerarBack.js makes the
// entries). Kept in settings.json "gerar".outbox, so a reply written without
// internet, or with the GERAR asking for a new code, goes when it can (a
// new code keeps the queue; Desconectar / Esquecer drops it with the rest).
// A disk that refuses the save never costs an answer (EXT-002): it stays in
// memory and goes from there, and the console hears that KERYX must not be
// closed before it does (`unsaved`; src/lib/console/gerarBack.js pushWords).
// It is in `held` too until the disk took it: put back when the settings file,
// read late, brings another queue; a reply still there as KERYX closes is lost.
//
//   status: { type, requestId, status, note }  -> set_event_live_request_status
//           with the version read just before (40001 = read it again, once)
//   chat:   { type, eventId, clientMessageId, text, rowId } -> send_event_live_message
//           (idempotent by clientMessageId), then the local row keeps the
//           GERAR's id (external_id: "enviada ao GERAR")
//
// Unreachable, too many at once (429), a session being renewed (401) or a
// version that keeps changing: tried again later, in order. 42501: precisa de
// você (the queue waits for a new code), unless only the culto of a reply is
// gone from the GERAR (cultoGone). Any other refusal drops that entry,
// logged; a chat reply that will not go (refused, or still here when the
// computer leaves the GERAR) says so on its row: gerar_status "refused",
// "não foi ao GERAR" (replyLine), never "esperando" for ever.
//
// Each entry has an id: only that one leaves the queue when it was sent. A
// request's new word (Atendido, Desfazer) takes the place of the one still
// waiting, so the GERAR ends as the desk left it.

const { randomUUID } = require("node:crypto");

const KEY = "gerar";
const MAX = 200;
const RETRY_MS = 30 * 1000;
const STATUSES = new Set(["completed", "in_review", "cancelled"]);
const enc = encodeURIComponent;

function valid(e) {
    if (!e || typeof e !== "object") return null;
    if (e.type === "status" && e.requestId && STATUSES.has(e.status)) {
        return { type: "status", requestId: String(e.requestId).slice(0, 64), status: e.status, note: e.note ? String(e.note).slice(0, 500) : null };
    }
    const text = String(e.text || "").replace(/\s+/g, " ").trim().slice(0, 280);
    if (e.type === "chat" && e.eventId && e.clientMessageId && text) {
        return { type: "chat", eventId: String(e.eventId).slice(0, 64), clientMessageId: String(e.clientMessageId).slice(0, 64), text, rowId: e.rowId ? String(e.rowId).slice(0, 160) : "" };
    }
    return null;
}

function createGerarOutbox({ link, settings, store = null, log = console.warn, timers = { setTimeout, clearTimeout } }) {
    let timer = null;
    let running = null;
    const held = new Map(); // id -> entry

    const cfg = () => {
        const c = settings.get(KEY, null);
        return c && typeof c === "object" ? c : {};
    };
    const queue = () => (Array.isArray(cfg().outbox) ? cfg().outbox : []);
    // `by`: "keep" (never throws) for what leaves the queue, the program's own.
    const save = (list, by = "keep") => {
        const c = cfg();
        if (!c.device && !list.length) return;
        for (const e of list.slice(0, -MAX)) lost(e);
        settings[by](KEY, { ...c, outbox: list.slice(-MAX) });
    };
    // An entry of an older version has no id: it is known by what it says.
    const same = (a, b) => (a.id || b.id ? a.id === b.id : JSON.stringify(a) === JSON.stringify(b));
    const drop = (entry) => {
        held.delete(entry.id);
        const list = queue();
        const at = list.findIndex((e) => same(e, entry));
        if (at >= 0) save(list.filter((_, i) => i !== at));
    };
    // A reply that will not go: its bubble stops saying it waits.
    function lost(e) {
        held.delete(e.id);
        if (e.type !== "chat" || !e.rowId || !store) return;
        try { store.call("ServiceMessage", "update", [e.rowId, { gerar_status: "refused" }]); } catch (err) { log(`[gerar] resposta ${e.rowId}: ${err.message}`); }
    }
    let sending = null;
    // Atendido or Desfazer over the one of the same request still waiting
    // (never the one on its way, nor an Excluir).
    const REPLACED = new Set(["completed", "in_review"]);
    const covers = (e, w) => e.type === "status" && w.type === "status" && w.requestId === e.requestId
        && REPLACED.has(e.status) && REPLACED.has(w.status) && !(sending && same(sending, w));
    // What is held and no longer in the queue, after what the file brought.
    const back = () => {
        const list = queue();
        const away = [...held.values()].filter((e) => !list.some((w) => w.id === e.id));
        if (!away.length) return;
        // The file says this computer is not the GERAR's any more.
        if (!cfg().device) for (const e of away) lost(e);
        else save([...list.filter((w) => !away.some((e) => covers(e, w))), ...away]);
    };
    const later = () => {
        if (timer) timers.clearTimeout(timer);
        timer = timers.setTimeout(() => { timer = null; flush(); }, RETRY_MS);
    };

    async function sendStatus(e) {
        const read = async () => {
            const rows = await link.rest("GET", `event_live_requests?select=id,status,status_note,version&id=eq.${enc(e.requestId)}`);
            return Array.isArray(rows) ? rows[0] || null : null;
        };
        let cur = await read();
        if (!cur) return; // gone, or not this church's: nothing to do
        if (cur.status === e.status) return;
        const call = (version) => link.rpc("set_event_live_request_status", { _request_id: e.requestId, _status: e.status, _expected_version: version, _note: e.note });
        try {
            await call(cur.version);
        } catch (err) {
            if (err.pg !== "40001") throw err;
            cur = await read();
            if (cur && cur.status !== e.status) await call(cur.version);
        }
    }

    async function sendChat(e) {
        const saved = await link.rpc("send_event_live_message", { _event_id: e.eventId, _client_message_id: e.clientMessageId, _text: e.text, _link: null });
        const id = saved && (saved.id || (Array.isArray(saved) && saved[0] && saved[0].id));
        if (id && e.rowId && store) {
            try { store.call("ServiceMessage", "update", [e.rowId, { external_id: String(id) }]); } catch (err) { log(`[gerar] resposta ${e.rowId}: ${err.message}`); }
        }
    }

    // A reply to a culto deleted in the GERAR is refused as if this computer
    // were out (42501); its own row there tells the two apart (never a touch: a
    // computer with Receber off would pass for the desk). Taken for the computer,
    // it asked for a new code that changed nothing: the reply, still first in the
    // queue, was refused again right after.
    async function cultoGone(entry, err) {
        if (entry.type !== "chat" || err.pg !== "42501") return false;
        return link.stillLinked();
    }

    // In order, one at a time; stops at the first unreachable one.
    function flush() {
        if (running) return running;
        running = (async () => {
            // The head of the queue each time: what is added meanwhile goes too.
            const head = () => { back(); return queue()[0]; };
            for (let entry = head(); entry; entry = head()) {
                const s = link.status();
                if (!(s.configured && s.state === "on" && s.device)) return;
                sending = entry;
                try {
                    if (entry.type === "status") await sendStatus(entry);
                    else if (entry.type === "chat") await sendChat(entry);
                    drop(entry);
                } catch (refusal) {
                    let err = refusal;
                    const gone = await cultoGone(entry, err).catch((e) => { err = e; return false; });
                    if (err.pg === "42501" && !gone) { link.refused("revoked"); return; }
                    if (err.code === "needs") return;
                    if (err.code === "offline" || err.status >= 500 || err.status === 429 || err.status === 401 || err.pg === "40001") { later(); return; }
                    log(`[gerar] volta (${entry.type}) recusada: ${err.status || ""} ${err.pg || ""} ${err.message}`);
                    drop(entry);
                    lost(entry);
                } finally {
                    sending = null;
                }
            }
        })().finally(() => { running = null; });
        return running;
    }

    return {
        // From the console (keryx:gerar push): kept, then sent when it can.
        add(entry) {
            const e = valid(entry);
            if (!e || !cfg().device) return { queued: false };
            const id = randomUUID();
            const here = () => queue().some((w) => w.id === id);
            for (const w of held.values()) if (covers(e, w)) held.delete(w.id);
            let unsaved = false;
            // Twice: settings read from the disk only inside the first save
            // (settings.cjs) hold their own queue, and it goes after that one.
            for (let i = 0; i < 2 && cfg().device && !here(); i += 1) {
                back();
                try {
                    save([...queue().filter((w) => !covers(e, w)), { ...e, id }], "set");
                    unsaved = false;
                } catch { unsaved = true; }
            }
            if (!here()) return { queued: false };
            if (unsaved) held.set(id, { ...e, id });
            else held.clear();
            flush();
            return { queued: true, ...(unsaved ? { unsaved } : {}) };
        },
        flush,
        // Desconectar…: the queue goes with the session (gerarLink's forget).
        leaving() { back(); for (const e of queue()) lost(e); held.clear(); },
        pending() { back(); return queue().length; },
        // KERYX is closing: the disk's last chance to take what it refused.
        stop() {
            if (timer) timers.clearTimeout(timer);
            timer = null;
            back();
            if (!held.size) return;
            try { save(queue(), "set"); held.clear(); } catch { for (const e of held.values()) lost(e); }
        },
    };
}

module.exports = { createGerarOutbox };
