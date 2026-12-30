// Output health: what the Saídas status, its popover, the Programa caption
// and the warning banner say. Three questions kept apart
// (the 2026-10-09 presenter proposal, "Output state"):
//   1. are the screens following? (Travar telas: the status says so)
//   2. are the destinations there?   the status and the rows
//   3. what is each one showing?     the rows' "Mostra" line
//
// The main process only says what is open now, and a network screen that
// drops simply leaves the list. So the console keeps a memory of this
// session: every output window that was open and every network screen that
// connected. One that disappears stays as Fechada / Desconectada (a problem)
// until it comes back or the operator forgets it. Pure; tested in
// outputs.test.mjs.

const LOCAL = "local:";
const NET = "net:";

// A network screen is the same screen when it reconnects with the same id
// (its page keeps one, 2026-11-15: changing its page keeps its row); one
// without an id (an older page, a private tab) when it reconnects from the
// same address showing the same page (its "since" changes on every reconnect).
export const netId = (client) => (client.screenId ? `${NET}${client.screenId}` : `${NET}${String(client.ip || "").replace(/^::ffff:/, "")}|${client.screen || ""}`);
// A network screen's name (R2 = A): the one the operator gave it, else
// "Tela na rede · <ip>" for one with an id (its page is on its "Mostra"),
// else its page's name as before.
export function netName(client) {
    const ip = String(client.ip || "").replace(/^::ffff:/, "");
    if (client.screenId) return client.name || `Tela na rede · ${ip}`;
    return client.label || "Tela na rede";
}
// The oldest browser a network screen may have (owner 2026-12-22, mark 12):
// the documents name it too. One below it says so on its stream (`old`,
// electron/oldBrowser.cjs): 1 = it draws, with a few tints plain; 2 = the
// notice covers it.
export const BROWSER_MIN = "Chrome 111 ou Safari 16.4";
const OLD_WORDS = "Conectada · navegador antigo";
// Telas na rede's row of a connected screen: its state as Saídas says it
// (rowStatus: a page that fails to draw is never "Conectada", in green), with
// its page unless that is the row's own title, and the rest of the line.
export function netState(client) {
    const st = rowStatus({ state: client.failed ? "failed" : "connected", old: client.old });
    return {
        warn: st.tone === "warn",
        hint: st.hint,
        text: st.tone !== "warn" && client.screenId ? `${st.text} · ${client.label || "Página inicial"}` : st.text,
        rest: `${client.ip}${client.screenId && !client.name ? " · ainda sem nome" : ""} · desde ${hhmm(client.since)}`,
    };
}
export const localId = (key) => `${LOCAL}${key}`;

// A phone on /Remote (the Controle or the Púlpito) is a companion, never a
// screen: its browser drops the event stream whenever it goes to the
// background, so it never counts in the health, the banner or "2 telas"
// (the 31/10 service). KERYX no celular lists the phones (PhonesBlock).
export const isPhone = (client) => client?.screen === "/Remote";
export const screenClients = (clients) => (clients || []).filter((cl) => !isPhone(cl));

// A network screen is judged gone only after this long without it: its
// event stream retries in about 3 s, and dropping it at the first 5 s poll
// that missed it blinked the banner. Its return is seen at once.
export const DROP_GRACE_MS = 10000;

// The session memory after one poll. `outputs` are the main process's output
// windows ({ key, label, open }), `clients` the network screens connected
// now ({ ip, screen, label, agent }; phones are left out); null when the
// network could not be read this time (then no screen is judged gone).
// Returns the same object when nothing changed, so a poll that finds
// everything as it was does not re-render. A network screen missing from a
// poll is first only `missingAt` (still online); a poll DROP_GRACE_MS later
// drops it, `droppedAt` being when it was first missed.
export function remember(seen, { outputs = [], clients = null }, now) {
    let next = seen;
    const put = (id, value) => {
        const was = next[id];
        if (was && Object.keys(value).every((k) => was[k] === value[k])) return;
        if (next === seen) next = { ...seen };
        next[id] = value;
    };
    for (const o of outputs) {
        const id = localId(o.key);
        const was = seen[id];
        if (o.open) put(id, { kind: "local", key: o.key, name: o.label || o.key, droppedAt: null });
        else if (was && !was.droppedAt) put(id, { ...was, droppedAt: now });
    }
    if (!clients) return next;
    const present = new Set();
    for (const cl of screenClients(clients)) {
        const id = netId(cl);
        present.add(id);
        put(id, { kind: "net", key: id, name: netName(cl), ip: String(cl.ip || "").replace(/^::ffff:/, ""), screen: cl.screen || "", page: cl.label || "", screenId: cl.screenId || null, agent: cl.agent || "", old: cl.old || 0, failedAt: cl.failed ? seen[id]?.failedAt || now : null, missingAt: null, droppedAt: null });
    }
    // An id that turned out to be two windows' (electron/lan.cjs): its row is
    // now theirs, by address and page; it did not drop.
    const shared = new Set(clients.map((cl) => cl.sharedId && NET + cl.sharedId));
    for (const [id, v] of Object.entries(seen)) {
        if (shared.has(id)) { next = forget(next, id); continue; }
        if (v.kind !== "net" || present.has(id) || v.droppedAt) continue;
        if (v.missingAt == null) put(id, { ...v, missingAt: now });
        else if (now - v.missingAt >= DROP_GRACE_MS) put(id, { ...v, droppedAt: v.missingAt });
    }
    return next;
}

// The operator closed it on purpose, or does not want the warning any more.
export function forget(seen, id) {
    if (!(id in seen)) return seen;
    const next = { ...seen };
    delete next[id];
    return next;
}

// Whether a poll's answer (the main process's displays and output windows)
// says the same as the last one. Every answer is a new object over IPC;
// keeping the old one lets a poll that finds everything as it was leave the
// console alone, as remember does for the session memory. Plain data; a key
// order that differs counts as a change, which only costs one render.
export function sameAnswer(a, b) {
    if (a === b) return true;
    if (!a || !b) return false;
    try {
        return JSON.stringify(a) === JSON.stringify(b);
    } catch {
        return false;
    }
}

const hhmm = (t) => {
    const d = new Date(t);
    return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};

// What a destination shows, by the page it renders. `air` is the Programa's
// own words for what is on air ("Canto do console · 2/6", "Tela preta", …).
const SHOWS = {
    "/Projection": (air) => air,
    "/LyricProjection": (air) => air,
    "/StageView": () => "atual, próximo e relógio",
    "/VideoProjection": () => "Só os vídeos enviados",
    "/CommunicationProjection": () => "Avisos e contagens",
    "/PastorView": (air) => air,
    "/StreamView": () => "só o texto, em legenda",
};
export const showsOn = (screen, air) => (SHOWS[screen] || ((a) => a))(air || "nada");

// The outputs by what they are for (the UX research's presets, P2): the
// audience in the room, the people on the platform, the live stream. Saídas,
// Telas na rede and the network's screen picker group them this way.
export const GROUPS = [["publico", "Público"], ["palco", "Palco"], ["transmissao", "Transmissão"]];
const GROUP_OF = {
    "/Projection": "publico", "/LyricProjection": "publico", "/VideoProjection": "publico", "/CommunicationProjection": "publico",
    "/StageView": "palco", "/PastorView": "palco",
    "/StreamView": "transmissao",
};
export const groupOf = (page) => GROUP_OF[page] || "publico";

// [{ key, label, items }] in GROUPS order, empty groups left out; items keep
// their order. `pageOf` says which page an item shows.
export function byGroup(items, pageOf) {
    return GROUPS.map(([key, label]) => ({ key, label, items: items.filter((it) => groupOf(pageOf(it)) === key) })).filter((g) => g.items.length);
}

// Which problem the one alert is about: the projector of this computer first,
// whatever happened to it; then another output here that failed or closed (it
// has Reabrir); then one waiting for its monitor (a TV left off can wait the
// whole service: DEZ-282); the network's screens last.
const bannerRank = (r) => !r.local ? 3 : r.key === "/Projection" ? 0 : r.state === "reconnecting" ? 2 : 1;

const isTablet = (agent) => /iPad|Tablet|Android(?!.*Mobile)/i.test(agent || "");

// What the Saídas popover draws for one row: the switch (local rows only;
// on = the window exists) and one status text, replacing the five state
// shapes it used to have. The dropped time is a hint, not an alarm — the
// banner is the active alert; here the switch simply reads "off".
//   -> { switchOn, text, tone: "ok" | "rh" | "warn" | "off", hint }
export function rowStatus(row, { locked = false } = {}) {
    if (!row.local) {
        if (row.state === "disconnected") return { switchOn: null, text: `Desconectada às ${hhmm(row.droppedAt)}`, tone: "warn", hint: "A tela volta sozinha quando a rede voltar." };
        if (row.state === "failed") return { switchOn: null, text: "Falhou", tone: "warn", hint: "A página parou de desenhar; ela tenta de novo sozinha." };
        if (row.old) return { switchOn: null, text: OLD_WORDS, tone: "warn", hint: `${row.old === 2 ? "Não mostra a projeção. " : ""}O mínimo é ${BROWSER_MIN}.` };
        return { switchOn: null, text: "Conectada", tone: locked ? "rh" : "ok", hint: null };
    }
    if (row.state === "reconnecting") return { switchOn: true, text: "Tela desligada", tone: "warn", hint: "volta sozinha quando ela ligar" };
    if (row.state === "connected") return { switchOn: true, text: locked ? "Aberta · travada" : "Aberta", tone: locked ? "rh" : "ok", hint: null };
    if (row.state === "failed") return { switchOn: false, text: "Falhou", tone: "warn", hint: "Abra de novo para tentar recuperar a saída." };
    if (row.state === "closed") return { switchOn: false, text: "Fechada", tone: "off", hint: `caiu às ${hhmm(row.droppedAt)}` };
    return { switchOn: false, text: "Fechada", tone: "off", hint: null };
}

// The Saídas popover without the state said three times (owner 2026-12-08,
// mockup "Auditoria de layout 08/12" round 2, J1 = A; audit L10): the switch
// says open or closed, so
//   - a local output closed with nothing to tell (no drop, no failure) is ONE
//     line: its switch, its name and where it opens (no meta line, no
//     "Fechada", no Recebe: that is Telas e saídas' or the open row's);
//   - an open one says where it is ("Tela 2") where "Aberta" was, and drops
//     the meta line that said the same;
//   - a group whose rows are all short folds to one line, "Palco · 2
//     fechadas", that opens with a click — never the Público, where the
//     Projeção is switched on.
export const rowCompact = (row, st) => Boolean(row?.local) && st?.switchOn === false && st.tone === "off" && !st.hint;
export const rowStatusText = (row, st) => (row?.local && st?.text === "Aberta" ? row.meta : st?.text);
export const rowShowsMeta = (row, st) => !(row?.local && st?.text === "Aberta");
export function groupFolds(key, rows, stOf) {
    return key !== "publico" && rows.length > 0 && rows.every((r) => rowCompact(r, stOf(r)));
}
export const foldedGroupLine = (rows) => `${rows.length} ${rows.length === 1 ? "fechada" : "fechadas"}`;

// "Fechar todas as saídas" in the Saídas popover (owner 2026-11-10): the
// local outputs whose window exists now (an open one or one waiting for its
// monitor), in the list's order. Network screens have no switch: the
// console cannot close a tablet.
export const openLocalKeys = (rows) => (rows || []).filter((r) => r.local && rowStatus(r).switchOn).map((r) => r.key);
// Its question: closing takes what the church sees off those screens.
export function closeAllQuestion(names) {
    const n = names.length;
    return {
        title: n === 1 ? "Fechar a saída?" : `Fechar as ${n} saídas?`,
        text: `${names.join(", ")} ${n === 1 ? "fecha" : "fecham"}: a igreja deixa de ver o que estiver no ar nessas telas até abrir de novo.`,
        ok: n === 1 ? "Fechar" : "Fechar todas",
        danger: true,
    };
}

// Everything the UI says about the outputs, from the main process's list,
// the session memory, the lock and what is on air. An output the operator
// removed (Telas e saídas › Remover saída) is no row, no count and no
// banner — but a network screen showing that page still is: removal is
// about this computer's window and the lists, never the church network.
// `leaving` are the outputs whose rule leaves out what is on air now
// (outputsLeavingAir in airScreens.js: [{ page, name, kind, receives }]): a
// screen of theirs is connected but does not show the item, so the Programa
// says "em 1 de 2 telas" (owner 2026-10-27, P2 = A).
// `screens` says, page by page, whether it draws the item now and what it
// draws (pagesOfAir, airScreens.js): one that never shows that kind (an Avisos
// TV under a song) is no screen of the item, with no warning; {} = all do.
// displays: the main process's monitors, primary first then left to right
// (outputs-manager.cjs), so "Tela 2" is the number Identificar telas shows,
// never Electron's id for the monitor.
export function outputHealth({ outputs = [], displays = [], seen = {}, locked = false, air = "", tries = 1, leaving = [], screens = {} }) {
    const screenNo = (id) => { const i = displays.findIndex((d) => d.id === id); return i >= 0 ? i + 1 : 0; };
    const showsNow = (page) => screens[page]?.words || showsOn(page, air);
    const rows = [];
    for (const o of outputs) {
        if (o.removed) continue;
        const id = localId(o.key);
        const mem = seen[id];
        let state;
        if (o.failure) state = "failed";
        else if (o.open && o.placement?.missing) state = "reconnecting";
        else if (o.open) state = "connected";
        else if (mem?.droppedAt) state = "closed";
        else state = "unused";
        rows.push({
            id, local: true, key: o.key, name: o.label || o.key, state, group: groupOf(o.key),
            problem: state === "reconnecting" || state === "closed" || state === "failed",
            droppedAt: state === "failed" ? o.failure.at : (mem?.droppedAt || null),
            failure: o.failure || null,
            shows: state === "connected" || state === "reconnecting" ? showsNow(o.key) : null,
            meta: state === "failed" ? "O renderizador parou · abra de novo para tentar recuperar"
                : state === "reconnecting" ? "A tela está desligada · a saída volta quando ela ligar"
                : o.placement?.mode === "fullscreen" ? (screenNo(o.placement.displayId) ? `Tela ${screenNo(o.placement.displayId)}` : "Tela cheia") : "Janela",
        });
    }
    for (const v of Object.values(seen)) {
        if (v.kind !== "net") continue;
        const state = v.droppedAt ? "disconnected" : v.failedAt ? "failed" : "connected";
        rows.push({
            id: v.key, local: false, key: v.key, name: v.name, ip: v.ip, screen: v.screen, screenId: v.screenId || null, page: v.page || "",
            kind: isTablet(v.agent) ? "tablet" : "tv",
            role: v.screen === "/VideoProjection" ? "media" : "lyrics", group: groupOf(v.screen),
            state, problem: state !== "connected", droppedAt: v.droppedAt || v.failedAt || null, old: v.old || 0,
            shows: state === "connected" && v.old !== 2 ? showsNow(v.screen) : null,
            meta: `Rede · ${v.ip}`,
        });
    }
    const connected = rows.filter((r) => r.state === "connected").length;
    const problems = rows.filter((r) => r.problem);
    const total = connected + problems.length;

    // The status in the top bar: a problem wins, then the lock (blue: the
    // screens are not following the console), then nothing open (amber: a
    // green dot never sits next to a zero). `compact` is what the bar shows
    // ("2 telas", Rodada E1); the whole `label` rides its tooltip.
    const telas = (n) => (n === 1 ? "1 tela" : `${n} telas`);
    let status;
    if (problems.length) status = { label: `Saídas · ${problems.length} com problema`, compact: `${problems.length} com problema`, state: "warn" };
    else if (locked) status = { label: "Telas travadas", compact: "Travadas", state: "rh" };
    else if (!connected) status = { label: "Nenhuma saída aberta", compact: "Nenhuma tela", state: "warn" };
    else status = { label: `Saídas · ${connected} ${connected === 1 ? "conectada" : "conectadas"}`, compact: telas(connected), state: "" };

    // Where the Programa is: the sentence, and the short form its pill shows.
    // A connected screen whose rule leaves the item out does not count as
    // showing it; `why` says which and what it receives. One that is not for
    // that kind of item counts nowhere: not in the sum, and no warning — but
    // no screen left showing it is "nenhuma tela", amber (DEZ-292). Nor does
    // one behind the notice of a browser too old, whatever its page.
    const left = new Map(leaving.map((l) => [l.page, l]));
    const leftRows = rows.filter((r) => r.state === "connected" && r.old !== 2 && left.has(r.local ? r.key : r.screen));
    const apart = rows.filter((r) => { const page = r.local ? r.key : r.screen; return r.state === "connected" && (r.old === 2 || (screens[page]?.shows === false && !left.has(page))); }).length;
    const showing = connected - leftRows.length - apart;
    const why = [...new Set(leftRows.map((r) => r.local ? r.key : r.screen))].map((page) => {
        const l = left.get(page);
        return `${l.name} não mostra ${l.kind} (recebe: ${l.receives})`;
    });
    const of = (n) => `${n || "nenhuma"} de ${total - apart} ${total - apart === 1 ? "tela" : "telas"}`;
    let onAir;
    if (connected === apart) onAir = { text: "em nenhuma tela", short: "nenhuma tela", warn: true };
    else if (problems.length || leftRows.length) onAir = { text: `em ${of(showing)}`, short: of(showing), warn: true };
    else onAir = { text: `em ${telas(showing)}`, short: telas(showing), warn: false };
    onAir.why = why;
    onAir.filtered = leftRows.length > 0;

    // One banner (banners never stack): by bannerRank, then the one that
    // dropped most recently. An output waiting for its monitor has its own
    // kind (with Tela preta and Mostrar logo).
    let banner = null;
    const [row] = [...problems].sort((a, b) => bannerRank(a) - bannerRank(b) || (b.droppedAt || 0) - (a.droppedAt || 0));
    if (row?.state === "reconnecting") banner = { kind: "reconnecting", row, tries, more: problems.length - 1 };
    else if (row) {
        // One behind the notice of a browser too old shows nothing to go on.
        const on = rows.filter((r) => r.state === "connected" && r.old !== 2).length;
        const others = on ? ` · ${on === 1 ? "a outra tela continua" : `as outras ${on} telas continuam`} no ar` : "";
        banner = row.local
            ? row.state === "failed"
                ? { kind: "failed", row, title: `${row.name} parou de responder`, sub: `Abra de novo para tentar recuperar a saída${others}`, more: problems.length - 1 }
                : { kind: "closed", row, title: `${row.name} fechada às ${hhmm(row.droppedAt)}`, sub: `Reabrir mostra de novo o que está no ar${others}`, more: problems.length - 1 }
            : { kind: "disconnected", row, title: row.state === "failed" ? `${row.name} parou de responder` : `${row.name} desconectada às ${hhmm(row.droppedAt)}`, sub: `Rede · ${row.ip}${others}`, more: problems.length - 1 };
    }

    return { rows, connected, total, problems: problems.length, status, onAir, banner };
}

// Configurações › Telas e saídas › Saídas, the group's summary while it is
// closed (Rodada H1): "7 saídas · 2 abertas". `outputs` are the main
// process's output windows ({ open, removed }); a removed output is no row.
export function outputsSummary(outputs) {
    const active = (outputs || []).filter((o) => !o.removed);
    const open = active.filter((o) => o.open).length;
    const total = `${active.length} ${active.length === 1 ? "saída" : "saídas"}`;
    return `${total} · ${open ? `${open} ${open === 1 ? "aberta" : "abertas"}` : "nenhuma aberta"}`;
}

// The line under an output's card in Telas e saídas: where it opens.
// `displayNumber` is the display's number as Windows counts it here (0: not
// among the ones on).
export function outputStatusText(placement, displayNumber = 0) {
    const p = placement || {};
    if (p.missing) return "A tela está desligada · a saída aparece quando ela ligar";
    if (p.mode === "fullscreen") return displayNumber ? `Tela cheia na Tela ${displayNumber}` : "Tela cheia";
    return "Abre numa janela";
}
