// Screens on the church network: tablets, smart TVs and stage monitors open
// http://<this-computer>:7701 in a browser. This server is separate from the
// loopback one (127.0.0.1:7700, the full app) and deliberately small:
//
//   - it serves the app only for the screen pages (NETWORK_SCREENS) and "/";
//     the operator pages are never reachable from the network
//   - /api/db is read-only: screens never write, and read only the rows
//     their pages draw from (SCREEN_ENTITIES), which is also all they hear of
//   - a request under a name that is not the local network's is refused
//     (lanHost: a site on the internet pointed at this address)
//   - an optional PIN, remembered by a cookie, rate-limited per address
//   - /api/events (Server-Sent Events) pushes those rows' changes, and the
//     whole live state as "live" events, which is what keeps screens in step;
//     EventSource reconnects by itself
//   - /api/live is the live state (electron/live.cjs), read-only from here
//   - the one exception is the controle remoto (/Remote, a phone): off until
//     the operator turns it on, behind its own code (never optional), it
//     posts commands from a closed list to /api/remote; the console runs
//     them as its own keys would (onRemote), so Travar telas and every other
//     rule hold. Nothing here writes the database or the live state. The
//     commands and their args are shared/remoteProtocol.json's; a phone
//     signed in only with the remote's code reads only what its page uses
//     (the live state, media, the User row, its event stream), and taps
//     too fast get 429
//   - the Equipe (Rodada Q) signs in on the same page with a third code of
//     its own (off by default) and gets the role "team": only the actions
//     the contract marks team: true (chat, song requests, lyrics, the
//     Bíblia and the Setlist to read), checked here, never only hidden on
//     the phone; it never changes the air or the setlist
//   - both are doors of "KERYX no celular" (owner 2026-10-27): one main
//     switch over the two; the phone picks Controle or Equipe and its code
//     is checked against that side only (doorOn, codePage)
//   - a phone can also be paired by QR (owner 2026-11-08, marks M1–M5 = A):
//     the console asks for a ticket (phoneDevices.cjs), the QR opens
//     /lan/pair?t=… — which only shows the page, so WhatsApp's preview never
//     spends it — and its Conectar button gives the phone a key of its own
//     (cookie keryx_dev), listed on the console and disconnected alone. A
//     code cookie still wins over it (Entrar como Equipe… keeps the pairing
//     underneath), and a paired phone is the same role with the same limits
//   - the Púlpito (owner 2026-11-30, quadro 4 = C): a phone paired by QR
//     from the Controle's card, with no code of its own, open while the
//     Controle's door is. Its role "pulpit" runs only the actions the
//     contract marks pulpit: true (the slide on air and the next, Anterior /
//     Próximo inside the item on air), checked here, never only hidden
//   - every event stream gets a heartbeat ("hb", every 10 s) and is dropped
//     when it stops reading (MAX_BACKLOG)
//
// Pure Node (no Electron), so it is unit tested.

const crypto = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { MEDIA_PREFIX, BUNDLED_PREFIX, within, sendFile, mediaHeaders } = require("./server.cjs");
const { deviceName, NAME_MAX } = require("./phoneDevices.cjs");
const { airOnly } = require("./live.cjs");
const { headScript } = require("./oldBrowser.cjs");

// Pages that work from the live state and the database alone (no
// window.opener to talk to), under the outputs' factory names
// (shared/outputNames.json, the same as Saídas and the Editor de telas).
const NAMES = require("../shared/outputNames.json");
const NETWORK_SCREENS = [
    { path: "/Projection", label: NAMES["/Projection"], hint: "O mesmo que o projetor: letras, Bíblia, mídia e avisos" },
    { path: "/LyricProjection", label: NAMES["/LyricProjection"], hint: "Tablet ou TV com a letra da música" },
    { path: "/StageView", label: NAMES["/StageView"], hint: "Monitor do palco: letra atual, próxima e relógio" },
    { path: "/VideoProjection", label: NAMES["/VideoProjection"], hint: "Recebe os vídeos enviados pelo operador" },
    { path: "/CommunicationProjection", label: NAMES["/CommunicationProjection"], hint: "Contagens regressivas e avisos" },
    { path: "/PastorView", label: NAMES["/PastorView"], hint: "O que está projetado, relógio e tempo do culto" },
    { path: "/StreamView", label: NAMES["/StreamView"], hint: "Legenda para a live: no OBS, Fonte de navegador 1920 × 1080, fundo transparente" },
];
const SCREEN_PATHS = new Set(NETWORK_SCREENS.map((s) => s.path));

// The operator's names for the outputs (OutputPref rows), over the factory
// labels. Best-effort: an empty map on any store error.
function screenLabels(store) {
    try {
        return Object.fromEntries((store.call("OutputPref", "list", []) || [])
            .filter((r) => r && r.screen_path && typeof r.name === "string" && r.name.trim())
            .map((r) => [r.screen_path, r.name.trim().slice(0, 40)]));
    } catch { return {}; }
}

// A screen may only read, and only the rows its page draws from (with no PIN
// any device on the Wi-Fi is a screen): the church's profile (User, one row,
// by get) and these. lan.test.cjs holds the list to what the pages read.
const READ_OPS = new Set(["list", "filter", "get"]);
const SCREEN_ENTITIES = new Set(["OutputPref", "ScreenLayout", "ProjectionTheme", "BackgroundPref", "ServiceItem", "Media"]);
const screenReads = (entity, op) => (entity === "User" ? op === "get" : SCREEN_ENTITIES.has(entity));

// Whether a request's Host names this computer the way the church's network
// does: an address, a name with no domain, or one of the endings nobody can
// own on the internet. A site that points its own domain at this address (DNS
// rebinding) always arrives with that domain. No Host = not a browser.
function lanHost(host) {
    if (host === undefined) return true;
    const name = String(host).toLowerCase().replace(/:\d+$/, "").replace(/\.$/, "");
    if (/^\[[0-9a-f:.]+\]$/.test(name) || /^\d{1,3}(\.\d{1,3}){3}$/.test(name)) return true;
    return /^[\w-]+$/.test(name) || /^([\w-]+\.)+(local|localdomain|localhost|lan|home|internal|home\.arpa)$/.test(name);
}

// The controle remoto: its page, and what a phone may ask the console — the
// contract every side codes against (shared/remoteProtocol.json).
const PROTOCOL = require("../shared/remoteProtocol.json");
const REMOTE_PATH = "/Remote";
const REMOTE_COOKIE = "keryx_remote";
const REMOTE_ACTIONS = new Set(Object.keys(PROTOCOL.actions));
const ID = new RegExp(PROTOCOL.idPattern);
const remoteToken = ({ code, secret }) => crypto.createHmac("sha256", secret).update(`keryx-remote:${code}`).digest("hex");
// The Equipe's own cookie (Rodada Q), signed with its own key: a phone that
// knows only that code is the role "team".
const TEAM_COOKIE = "keryx_team";
const teamToken = ({ code, secret }) => crypto.createHmac("sha256", secret).update(`keryx-team:${code}`).digest("hex");
// The side a phone entered by last (Controle or Equipe): it only picks where
// the sign-in page starts, never what the phone may do.
const SIDE_COOKIE = "keryx_side";
// A phone paired by QR: "<id>.<key>" (phoneDevices.cjs). 400 days, the most
// Chrome keeps a cookie.
const DEVICE_COOKIE = "keryx_dev";
const DEVICE_MAX_AGE = 400 * 24 * 60 * 60;
const PAIR_PATH = "/lan/pair";
// A door ("remote" = the Controle, "team" = the Equipe) is open with its own
// switch, a code and a key, under the main switch of "KERYX no celular"
// (network.phones, owner 2026-10-27; never set = on, as before it existed).
const doorOn = (config, key) => {
    const door = config[key];
    return config.phones?.enabled !== false && Boolean(door && door.enabled && door.code && door.secret);
};
// How long the console has to answer (the Bíblia reads chapters: longer).
const remoteTimeout = (action) => (PROTOCOL.limits.slowActions.includes(action) ? PROTOCOL.limits.slowTimeoutMs : PROTOCOL.limits.timeoutMs);
// A read is the phone keeping up (state every few seconds): never logged.
const remoteReads = (action) => PROTOCOL.actions[action]?.kind === "R";

// What a bad argument is called on the phone.
const argProblem = (key) => (/^(itemId|id|presetId)$/.test(key) ? "Item inválido."
    : /^(ref|book|chapter|verseStart|verseEnd|verses|version)$/.test(key) ? "Referência inválida." : "Comando inválido.");

// One argument against its schema: the value to keep, undefined when
// absent, or an Error. str is trimmed (empty = absent).
function argValue(schema, value) {
    if (value === undefined || value === null) return undefined;
    switch (schema.type) {
        case "str": {
            if (typeof value !== "string") return null;
            const t = value.trim();
            if (!t) return undefined;
            return t.length > schema.max ? null : t;
        }
        case "int": return Number.isInteger(value) && value >= schema.min && value <= schema.max ? value : null;
        case "bool": return typeof value === "boolean" ? value : null;
        case "id": return typeof value === "string" && ID.test(value) ? value : null;
        case "enum": return schema.values.includes(value) ? value : null;
        default: return null;
    }
}

// What a role may run (Rodada Q, the contract's notes.roles): the Equipe
// only the actions marked team: true, with teamArgs' values and the args
// teamNeeds asks for (the library's media only with kind video or audio,
// S15); the Controle everything but the Equipe's chat (cap requests). A
// role nobody knows, or none, runs nothing. -> true | false.
function roleAllows(action, args = {}, role) {
    const spec = Object.hasOwn(PROTOCOL.actions, action) ? PROTOCOL.actions[action] : null;
    if (!spec) return false;
    if (role === "control") return spec.cap !== "requests";
    // The Púlpito: only what the contract marks for it (no args to narrow).
    if (role === "pulpit") return spec.pulpit === true;
    if (role !== "team" || spec.team !== true) return false;
    for (const [key, values] of Object.entries(spec.teamArgs || {})) {
        if (args[key] !== undefined && !values.includes(args[key])) return false;
    }
    for (const need of spec.teamNeeds || []) {
        const applies = Object.entries(need.when).every(([key, value]) => args[key] === value);
        if (applies && need.give.some((key) => args[key] === undefined)) return false;
    }
    return true;
}
// The role main hands the console with each command (keryx:remote): the
// one lan.cjs found, never widened. Anything it does not know is "",
// which the relay and the console refuse. The Púlpito must arrive as itself, or
// the console answers it the Controle's state and skips its own check
// (desktop:dev 2026-12-01: a paired Púlpito drew the Controle's page).
const RELAY_ROLES = new Set(["control", "team", "pulpit"]);
const relayRole = (role) => (RELAY_ROLES.has(role) ? role : "");
const forbidden = () => Object.assign(new Error(PROTOCOL.messages.forbidden), { status: 403, code: "forbidden" });

// A phone's command, checked against the contract: { action, args, v } with
// only the args that action takes (unknown keys dropped), or an Error with a
// status. No v = a version 1 page. role: what signed the phone in ("control" |
// "team" | "pulpit"); what that role may not run is 403, and with no role
// everything is. Pure (tested).
function remoteCommand(body, role) {
    const fail = (message) => Object.assign(new Error(message), { status: 400 });
    if (!body || typeof body !== "object" || Array.isArray(body)) throw fail("Comando inválido.");
    const { action } = body;
    if (typeof action !== "string" || !REMOTE_ACTIONS.has(action)) throw fail("Comando desconhecido.");
    if (!roleAllows(action, {}, role)) throw forbidden();
    const v = body.v === undefined ? 1 : body.v;
    if (!Number.isInteger(v) || v < 1 || v > 99) throw fail("Comando inválido.");
    const given = body.args === undefined || body.args === null ? {} : body.args;
    if (typeof given !== "object" || Array.isArray(given)) throw fail("Comando inválido.");
    const spec = PROTOCOL.actions[action];
    const args = {};
    for (const [key, schema] of Object.entries(spec.args)) {
        const value = argValue(schema, given[key]);
        if (value === null) throw fail(argProblem(key));
        if (value !== undefined) args[key] = value;
    }
    // oneOf: exactly one group given; its required keys there.
    const grouped = new Set((spec.oneOf || []).flat());
    if (spec.oneOf) {
        const chosen = spec.oneOf.filter((group) => group.some((key) => key in args));
        if (chosen.length !== 1) throw fail(argProblem(spec.oneOf[0][0]));
        for (const key of chosen[0]) if (spec.args[key].required && !(key in args)) throw fail(argProblem(key));
    }
    for (const [key, schema] of Object.entries(spec.args)) {
        if (schema.required && !grouped.has(key) && !(key in args)) throw fail(argProblem(key));
    }
    if (!roleAllows(action, args, role)) throw forbidden();
    return { action, args, v };
}

// The console's answer as the phone gets it: { data: { message, result? } }
// or { error: { message, status, code? } } (also the preview's mock).
function remoteReply(answer) {
    const message = (m, fallback) => (typeof m === "string" && m ? m : fallback).slice(0, PROTOCOL.limits.message);
    if (!answer || !answer.ok) {
        const status = Number(answer?.status) || 409;
        const code = PROTOCOL.codes[answer?.code] ? answer.code : undefined;
        return { status, body: { error: { message: message(answer?.message, "Não foi possível."), status, ...(code ? { code } : {}) } } };
    }
    return { status: 200, body: { data: { message: message(answer.message, ""), ...(answer.data !== undefined ? { result: answer.data } : {}) } } };
}

// How long ago, never the time of day: Windows correcting the PC's clock in
// the middle of a service is no reason to refuse a phone (DEZ-321).
const steadyNow = () => performance.now();

// Phones that tap too fast (a pocket, a stuck finger, a loop): a token
// bucket per address (burst 10, 8 a second) and at most 4 commands waiting
// on the console per address, 8 in all. Pure but for the clock (tested).
const RATE = { burst: 10, perSecond: 8, perIp: 4, total: 8 };
// The Equipe's messages (chat.send, request.send) have a bucket of their
// own per address on top: 3 in a row, then one every 2 s.
const MESSAGE_RATE = { burst: 3, perSecond: 0.5 };
const MESSAGE_ACTIONS = new Set(["chat.send", "request.send"]);
function createRemoteGate(now = steadyNow) {
    const buckets = new Map(); // ip -> { tokens, at }
    const messages = new Map(); // ip -> { tokens, at }
    const waiting = new Map(); // ip -> count
    let total = 0;
    return {
        // { ok: true, done } to go ahead (done() once answered), else
        // { ok: false, status, code, message }.
        take(ip) {
            const t = now();
            const b = buckets.get(ip) || { tokens: RATE.burst, at: t };
            b.tokens = Math.min(RATE.burst, b.tokens + (Math.max(0, t - b.at) / 1000) * RATE.perSecond);
            b.at = t;
            buckets.set(ip, b);
            if (buckets.size > 256) for (const [k, x] of buckets) if (t - x.at > 60000) buckets.delete(k);
            if (b.tokens < 1 || (waiting.get(ip) || 0) >= RATE.perIp) return { ok: false, status: 429, code: "rate", message: PROTOCOL.messages.rate };
            if (total >= RATE.total) return { ok: false, status: 503, code: "busy", message: PROTOCOL.messages.busy };
            b.tokens -= 1;
            waiting.set(ip, (waiting.get(ip) || 0) + 1);
            total += 1;
            let done = false;
            return {
                ok: true,
                done() {
                    if (done) return;
                    done = true;
                    total -= 1;
                    const n = (waiting.get(ip) || 1) - 1;
                    if (n) waiting.set(ip, n); else waiting.delete(ip);
                },
            };
        },
        // A message (chat.send, request.send) from this address: taken from
        // its own bucket, or { ok: false, … 429 }. Any other action: ok.
        message(ip, action) {
            if (!MESSAGE_ACTIONS.has(action)) return { ok: true };
            const t = now();
            const b = messages.get(ip) || { tokens: MESSAGE_RATE.burst, at: t };
            b.tokens = Math.min(MESSAGE_RATE.burst, b.tokens + (Math.max(0, t - b.at) / 1000) * MESSAGE_RATE.perSecond);
            b.at = t;
            messages.set(ip, b);
            if (messages.size > 256) for (const [k, x] of messages) if (t - x.at > 60000) messages.delete(k);
            if (b.tokens < 1) return { ok: false, status: 429, code: "rate", message: PROTOCOL.messages.rate };
            b.tokens -= 1;
            return { ok: true };
        },
        waiting: () => total,
    };
}

// Wrong codes from every address together (SEC-006): the five tries and a
// minute out are per address, and one device can take many on a Wi-Fi. 30 in
// 10 minutes, one address counting 10 at most (somebody insisting never
// closes it for the rest), close that sign-in for 10. `code` is the one in
// force: a new one starts from zero, what was tried says nothing about it.
const CODE_BUDGET = { limit: 30, perIp: 10, windowMs: 10 * 60 * 1000 };
function createCodeBudget(now = steadyNow) {
    let guarded = null;
    let misses = []; // { ip, at }
    let until = 0;
    const about = (code) => { if (code !== guarded) { guarded = code; misses = []; until = 0; } };
    return {
        closed(code) { about(code); return until > now(); },
        // -> true when this wrong code is the one that closes it.
        missed(ip, code) {
            about(code);
            const t = now();
            misses = misses.filter((m) => t - m.at < CODE_BUDGET.windowMs);
            if (misses.filter((m) => m.ip === ip).length >= CODE_BUDGET.perIp) return false;
            misses.push({ ip, at: t });
            if (misses.length < CODE_BUDGET.limit) return false;
            misses = [];
            until = t + CODE_BUDGET.windowMs;
            return true;
        },
    };
}

// The /Remote page as a phone app: its colour, home-screen icon and full
// screen on iPhone. The LAN is plain HTTP, so this deliberately does not
// register a service worker or claim that the page can be installed as a PWA.
const REMOTE_META = '<meta name="theme-color" content="#0d0d0c"><meta name="mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-status-bar-style" content="black-translucent"><meta name="apple-mobile-web-app-title" content="KERYX"><link rel="manifest" href="/remote.webmanifest"><link rel="apple-touch-icon" href="/icons/keryx-512.png">';

// An event stream that stopped reading (a phone asleep on a bad Wi-Fi):
// over MAX_BACKLOG waiting to be sent for STUCK_MS, or past HARD_BACKLOG at
// all, it is dropped; EventSource comes back. The time is what tells it from
// a screen that reads well: an import or a sync writes hundreds of rows in
// one go, before anyone could read the first (DEZ-065).
const MAX_BACKLOG = 256 * 1024;
const HARD_BACKLOG = 16 * 1024 * 1024;
const STUCK_MS = 10000;
function writeFrame(client, frame, now = steadyNow()) {
    const waiting = client.res.writableLength;
    if (waiting <= MAX_BACKLOG) client.behind = null;
    else client.behind = client.behind ?? now;
    if (waiting > HARD_BACKLOG || (client.behind != null && now - client.behind >= STUCK_MS)) {
        client.res.destroy();
        return false;
    }
    client.res.write(frame);
    return true;
}

const COOKIE = "keryx_lan";
const MAX_BODY = 1024 * 1024;
const MAX_CLIENTS = 50;
// Files on their way out to one address at once: a browser asks for six, so
// this only stops a device that holds thousands of slow downloads open.
const MAX_FILES = 32;
const HEARTBEAT_MS = 10000;
// Past what a dead stream takes to be noticed (a heartbeat unanswered).
const SHARED_AFTER_MS = 60000;
const MAX_ATTEMPTS = 5;
const LOCKOUT_MS = 60000;

const authToken = ({ pin, secret }) => crypto.createHmac("sha256", secret).update(`keryx-lan:${pin}`).digest("hex");

function parseCookies(header) {
    const out = {};
    for (const part of String(header || "").split(";")) {
        const i = part.indexOf("=");
        if (i > 0) out[part.slice(0, i).trim()] = part.slice(i + 1).trim();
    }
    return out;
}

const safeEqual = (a, b) => {
    const x = Buffer.from(String(a));
    const y = Buffer.from(String(b));
    return x.length === y.length && crypto.timingSafeEqual(x, y);
};

// "/x" and "/x?y" only: never "//host" or "/\host" (an open redirect).
const safeNext = (value) => (typeof value === "string" && /^\/(?![/\\])/.test(value) ? value : "/");

// Private IPv4 addresses of this computer, most likely Wi-Fi/LAN first.
function lanAddresses(interfaces = os.networkInterfaces()) {
    const rank = (ip) => (ip.startsWith("192.168.") ? 0 : ip.startsWith("10.") ? 1 : 2);
    const found = [];
    for (const [name, addrs] of Object.entries(interfaces)) {
        for (const a of addrs || []) {
            if (a.family !== "IPv4" || a.internal) continue;
            if (!(a.address.startsWith("192.168.") || a.address.startsWith("10.") || /^172\.(1[6-9]|2\d|3[01])\./.test(a.address))) continue;
            found.push({ name, address: a.address });
        }
    }
    return found.sort((x, y) => rank(x.address) - rank(y.address));
}

// The two pages the server writes itself (PIN, not available), in the design
// system's colours (docs/design-system/tokens.css: bg-0, bg-1/2, line-strong,
// fg-1/2, brand + on-brand for the one action, warn-fg for the error).
const page = (title, body, css = "") => `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark"><title>${title}</title><style>
body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0d0d0c;color:#f3f1ee;font:16px system-ui,-apple-system,"Segoe UI",sans-serif;padding:24px;box-sizing:border-box}
main{width:min(100%,360px);text-align:center;background:#171716;border-radius:14px;padding:28px 24px;box-shadow:0 0 0 1px #343431}h1{font-size:22px;margin:0 0 8px;font-weight:600;letter-spacing:.02em}p{color:#b9b6b1;margin:0 0 20px;line-height:1.45}
input{width:100%;box-sizing:border-box;padding:14px;font-size:28px;text-align:center;letter-spacing:.4em;border-radius:8px;border:0;box-shadow:inset 0 0 0 1px #494844;background:#20201e;color:inherit;outline:none}input:focus{box-shadow:inset 0 0 0 2px #c19959}
button{width:100%;margin-top:12px;padding:14px;font-size:17px;border:0;border-radius:8px;background:#c19959;color:#20180c;font-weight:600;cursor:pointer}button:hover{background:#d0a968}button:active{background:#a47d43}
.err{color:#ffc24d;background:#f5a5241a;border-radius:8px;padding:10px 12px;margin:14px 0 0}${css}</style></head><body><main>${body}</main></body></html>`;

// A refused PIN or code, for a screen reader too (DEZ-223): said first in the
// title, which is read as the page loads (a role="alert" already there is
// not), and tied to the field, which has the focus.
const titled = (error) => (error ? `${error} · KERYX` : "KERYX");
const refused = (error) => (error ? ' aria-invalid="true" aria-describedby="err"' : "");
const refusal = (error) => (error ? `<p id="err" class="err">${error}</p>` : "");

const pinPage = (next, error) => page(titled(error), `<h1>KERYX</h1><p>Digite o PIN desta tela</p>
<form method="post" action="/lan/pin"><input type="hidden" name="next" value="${next.replace(/[&"<>]/g, "")}">
<input name="pin" inputmode="numeric" autocomplete="off" autofocus aria-label="PIN"${refused(error)}><button type="submit">Entrar</button></form>${refusal(error)}`);

// The phone's sign-in, "KERYX no celular" (owner 2026-10-27, A · uma tela):
// Controle | Equipe over the code field, only the doors that are on, and the
// code is checked against the side chosen alone (handleRemoteCode). The
// choice only narrows: the role still comes from the code. No script: the
// radios come first, and CSS shows the field, its label and the line under
// the switch for the one checked (nothing checked = no field yet).
const DOORS = [
    { role: "control", name: "Controle", what: "Muda o que está no ar: slides, Tela preta, Logo e a setlist.", code: "Código do controle" },
    { role: "team", name: "Equipe", what: "Pedidos, chat e letras. Só lê: nunca mexe no ar.", code: "Código da equipe" },
];
const DOOR_ROLES = new Set(DOORS.map((d) => d.role));
const doorCss = (doors) => `.r{position:absolute;width:1px;height:1px;margin:0;padding:0;opacity:0}
.seg{display:grid;grid-auto-flow:column;grid-auto-columns:1fr;gap:4px;padding:4px;margin:0 0 12px;border-radius:10px;background:#20201e;box-shadow:inset 0 0 0 1px #343431}
.seg label{display:block;padding:11px 0;border-radius:7px;color:#b9b6b1;cursor:pointer}
.what,.code,.code .l{display:none}.what{margin:0 0 16px}.code>label{display:block;text-align:left;font-size:14px;color:#b9b6b1;margin:0 0 6px}
${doors.map(({ role }) => `#r-${role}:checked~.seg [for=r-${role}]{background:#2e2e2c;color:#f3f1ee;font-weight:600;box-shadow:inset 0 0 0 1px #c19959}
#r-${role}:focus-visible~.seg [for=r-${role}]{outline:2px solid #c19959;outline-offset:2px}
#r-${role}:checked~.w-${role},#r-${role}:checked~.code{display:block}#r-${role}:checked~.code .l-${role}{display:inline}`).join("\n")}`;
// on: { control, team } (which doors are on); role: the side to start on.
const codePage = ({ on = {}, role = null, error = "" } = {}) => {
    const doors = DOORS.filter((d) => on[d.role]);
    const start = doors.length === 1 ? doors[0].role : doors.some((d) => d.role === role) ? role : null;
    return page(titled(error), `<h1>KERYX no celular</h1>${doors.length > 1 ? "<p>Como você vai usar?</p>" : ""}
<form method="post" action="/lan/remote-code">
${doors.map((d, i) => `<input class="r" type="radio" name="role" value="${d.role}" id="r-${d.role}"${d.role === start ? " checked" : ""}${i ? "" : " required"}>`).join("")}
<div class="seg">${doors.map((d) => `<label for="r-${d.role}">${d.name}</label>`).join("")}</div>
${doors.map((d) => `<p class="what w-${d.role}">${d.what}</p>`).join("")}
<div class="code"><label for="code">${doors.map((d) => `<span class="l l-${d.role}">${d.code}</span>`).join("")}</label>
<input id="code" name="code" inputmode="numeric" autocomplete="off"${start ? " autofocus" : ""}${refused(error)}><button type="submit">Entrar</button></div></form>${refusal(error)}`, doorCss(doors));
};

// The QR's page (board 3a): the phone's name, then Conectar. No script; the
// ticket rides in a hidden field.
const esc = (v) => String(v ?? "").replace(/[&"'<>]/g, (ch) => ({ "&": "&amp;", '"': "&quot;", "'": "&#39;", "<": "&lt;", ">": "&gt;" })[ch]);
const pairCss = `main{text-align:left}h1{line-height:1.25}.chip{display:inline-block;padding:4px 10px;border-radius:999px;background:#292927;color:#b9b6b1;font-size:13px;margin:0 0 18px}
label{display:block;font-size:14px;color:#b9b6b1;margin:0 0 6px}.nm{font-size:17px;letter-spacing:0;text-align:left;padding:13px 14px}
.hint{font-size:13px;color:#989590;margin:8px 0 0}.after{font-size:13px;margin:18px 0 0}.after+.after{margin-top:8px}
a.btn{display:block;margin-top:12px;padding:14px;border-radius:8px;box-shadow:inset 0 0 0 1px #494844;color:#f3f1ee;text-decoration:none;text-align:center;font-weight:600}`;
const ROLE_NAMES = { control: "Controle", team: "Equipe", pulpit: "Púlpito" };
const roleName = (role) => (Object.hasOwn(ROLE_NAMES, role) ? ROLE_NAMES[role] : "");
const pairPage = ({ ticket, role, name }) => page("KERYX", `<h1>Conectar este aparelho ao KERYX</h1><span class="chip">${roleName(role)}</span>
<form method="post" action="${PAIR_PATH}"><input type="hidden" name="t" value="${esc(ticket)}">
<label for="nm">Nome deste aparelho</label><input class="nm" id="nm" name="name" value="${esc(name)}" maxlength="${NAME_MAX}" autocomplete="off">
<p class="hint">Troque pelo nome de quem usa (Celular do João): assim ele aparece no computador.</p>
<button type="submit">Conectar</button></form>
<p class="after">Este aparelho fica conectado: da próxima vez abre direto, sem código. No computador ele aparece em Aparelhos e pode ser desconectado a qualquer hora.</p>
<p class="after">Dica: adicione à tela de início para abrir como um app.</p>`, pairCss);
// Board 3c: the QR or the invite link spent, expired, or its door closed
// (the two last differently: no time is said). locked: too many tries here.
const pairGonePage = (locked = false) => page("KERYX", `${locked
    ? "<h1>Muitas tentativas</h1><p>Aguarde um minuto e abra o convite de novo.</p>"
    : "<h1>Este convite já foi usado ou venceu</h1><p>Cada convite conecta um aparelho só e tem prazo. Peça um novo no computador: Configurações › Conexões › Conectar um aparelho…</p>"}
<a class="btn" href="/lan/remote-code">Entrar com o código</a>`, pairCss);

const wrongHostPage = page("KERYX", "<h1>Endereço não reconhecido</h1><p>Abra o KERYX pelo endereço que aparece no computador, em Configurações › Telas na rede.</p>");
const notFoundPage = page("KERYX", `<h1>Página não disponível</h1><p>Esta tela só mostra as saídas do KERYX. Os painéis de controle ficam no computador do operador.</p><button onclick="location.href='/'">Voltar ao início</button>`);

function readBody(req, limit = MAX_BODY) {
    return new Promise((resolve, reject) => {
        const chunks = [];
        let size = 0;
        req.on("data", (chunk) => {
            size += chunk.length;
            if (size > limit) {
                reject(Object.assign(new Error("Pedido grande demais."), { status: 413 }));
                req.destroy();
            } else chunks.push(chunk);
        });
        req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
        req.on("error", reject);
    });
}

// devices: the phones paired by QR (phoneDevices.cjs createDevices), or null.
// `screens`: the network screens by their own id (screenDevices.cjs): their
// names and the page the operator chose for each (R1–R3, 2026-11-15).
function createLanServer({ distDir, mediaDir, bundledDir, store, live = null, getConfig, devices = null, screens = null, onRemote = null, log = () => {}, heartbeatMs = HEARTBEAT_MS, sharedMs = SHARED_AFTER_MS, onClients = () => {}, now = steadyNow, onWrongCodes = () => {} }) {
    // NETWORK_SCREENS with the operator's names on them (NetworkHome, Rede).
    const screensOf = () => { const names = screenLabels(store); return NETWORK_SCREENS.map((sc) => ({ ...sc, label: names[sc.path] || sc.label })); };
    const dist = path.resolve(distDir);
    const media = path.resolve(mediaDir);
    const bundled = bundledDir ? path.resolve(bundledDir) : null;
    const clients = new Set();
    const drop = (which) => { for (const client of [...clients]) if (which(client)) { client.res.end(); clients.delete(client); } };
    const sending = new Map(); // ip -> files on their way out
    const attempts = new Map(); // ip -> { count, until }
    const gate = createRemoteGate(now);
    const budgets = { phones: createCodeBudget(now), pin: createCodeBudget(now) };
    let server = null;
    let keepalive = null;
    let unsubscribe = null;
    let unsubscribeLive = null;

    const json = (res, status, body, headers = {}) => {
        const data = Buffer.from(JSON.stringify(body));
        res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Content-Length": data.length, "Cache-Control": "no-store", ...headers });
        res.end(data);
    };
    const html = (res, status, body, headers = {}) => {
        const data = Buffer.from(body);
        res.writeHead(status, { "Content-Type": "text/html; charset=utf-8", "Content-Length": data.length, "Cache-Control": "no-store", ...headers });
        res.end(data);
    };

    const isAuthed = (req) => {
        const config = getConfig();
        if (!config.pin) return true;
        return safeEqual(parseCookies(req.headers.cookie)[COOKIE] || "", authToken(config));
    };
    // The controle remoto's own sign-in: on, with a code, and the cookie
    // that code made (a new code or Desconectar todos signs every phone out).
    const remoteOn = () => doorOn(getConfig(), "remote");
    const isRemote = (req) => remoteOn() && safeEqual(parseCookies(req.headers.cookie)[REMOTE_COOKIE] || "", remoteToken(getConfig().remote));
    // The Equipe's (Rodada Q): the same, with its own code, key and cookie.
    const teamOn = () => doorOn(getConfig(), "team");
    const isTeam = (req) => teamOn() && safeEqual(parseCookies(req.headers.cookie)[TEAM_COOKIE] || "", teamToken(getConfig().team));
    const phonesOn = () => remoteOn() || teamOn();
    // The Púlpito has no door of its own: it lives under the Controle's.
    const roleOn = (role) => (role === "team" ? teamOn() : role === "control" || role === "pulpit" ? remoteOn() : false);
    // The phone paired by QR this request comes from, its door open, or null.
    const pairedOf = (req) => {
        const value = devices ? parseCookies(req.headers.cookie)[DEVICE_COOKIE] : "";
        const device = value ? devices.check(value) : null;
        return device && roleOn(device.role) ? device : null;
    };
    // The phone's role: the Controle's code wins (signing in with one code
    // clears the other's cookie), else the Equipe's, else the phone paired
    // by QR (its door open), else none. device: the paired phone, if that.
    const whoOf = (req) => {
        if (isRemote(req)) return { role: "control", device: null };
        if (isTeam(req)) return { role: "team", device: null };
        const device = pairedOf(req);
        return { role: device ? device.role : null, device };
    };
    const roleOf = (req) => whoOf(req).role;
    // Signed in only as a phone (no PIN cookie while the screens have a
    // PIN): it reads only what its page uses — the live state, the media,
    // the church's profile (User), and its own event stream.
    const remoteOnly = (req) => !isAuthed(req) && Boolean(roleOf(req));

    // Wrong codes (the PIN's and the remote's): five, then a minute out.
    const tooMany = (key) => (attempts.get(key)?.until || 0) > now();
    const missed = (key) => {
        const state = attempts.get(key) || { count: 0, until: 0 };
        state.count += 1;
        if (state.count >= MAX_ATTEMPTS) { state.count = 0; state.until = now() + LOCKOUT_MS; }
        attempts.set(key, state);
    };
    // And the budget of all addresses, for the phones' codes and for the PIN.
    const wrong = (which, ip, code) => {
        if (!budgets[which].missed(ip, code)) return;
        log(`[keryx-lan] muitos códigos errados (${which === "pin" ? "PIN das telas" : "celular"}); fechado por 10 minutos, o último de ${ip}`);
        onWrongCodes(which);
    };

    async function handleRemoteCode(req, res) {
        if (!phonesOn()) return html(res, 404, notFoundPage);
        const on = { control: remoteOn(), team: teamOn() };
        const side = (value) => (DOOR_ROLES.has(value) ? value : null);
        // The side to start on: ?role= (a link that switches), else the one
        // this phone entered by last (a preference, never a permission).
        const cookies = parseCookies(req.headers.cookie);
        // Signing in with one code clears the other's cookie. Lax, as the
        // screens' keryx_lan: a link opened from WhatsApp or a QR reader is a
        // cross-site navigation, and Strict arrived signed out (31/10). Lax
        // never sends it on a cross-site POST, and every command is a POST.
        const cookie = (name, value) => `${name}=${value}; Path=/; Max-Age=${value ? 31536000 : 0}; HttpOnly; SameSite=Lax`;
        if (req.method === "GET") {
            const asked = side(new URL(req.url, "http://x").searchParams.get("role"));
            // "Controle…" on a phone paired as the Controle (a QR never gave it
            // a code): the pairing underneath answers again, nothing to type.
            if (asked && pairedOf(req)?.role === asked) return res.writeHead(303, { Location: REMOTE_PATH, "Set-Cookie": [cookie(REMOTE_COOKIE, ""), cookie(TEAM_COOKIE, ""), cookie(SIDE_COOKIE, asked)] }).end();
            return html(res, 200, codePage({ on, role: asked || side(cookies[SIDE_COOKIE]) }));
        }
        if (req.method !== "POST") return res.writeHead(405).end();
        const key = `remote:${req.socket.remoteAddress}`;
        const form = new URLSearchParams(await readBody(req, 2048));
        // The side the phone chose: its code is checked against that one
        // alone, so the other's code typed there is a wrong code. No side (a
        // page of before) = either, as before. The role is still the code's.
        const chosen = side(form.get("role"));
        if (tooMany(key)) return html(res, 429, codePage({ on, role: chosen, error: "Muitas tentativas. Aguarde um minuto." }));
        const { remote, team } = getConfig();
        const codes = `${remote?.code}/${team?.code}`;
        if (budgets.phones.closed(codes)) return html(res, 429, codePage({ on, role: chosen, error: "Muitas tentativas. Aguarde 10 minutos ou peça um QR no computador." }));
        const given = form.get("code") || "";
        const enter = (role, name, token, other) => {
            attempts.delete(key);
            return res.writeHead(303, { Location: REMOTE_PATH, "Set-Cookie": [cookie(name, token), cookie(other, ""), cookie(SIDE_COOKIE, role)] }).end();
        };
        if (chosen !== "team" && on.control && safeEqual(given, remote.code)) return enter("control", REMOTE_COOKIE, remoteToken(remote), TEAM_COOKIE);
        if (chosen !== "control" && on.team && safeEqual(given, team.code)) return enter("team", TEAM_COOKIE, teamToken(team), REMOTE_COOKIE);
        missed(key);
        wrong("phones", req.socket.remoteAddress, codes);
        return html(res, 401, codePage({ on, role: chosen, error: "Código incorreto." }));
    }

    // The QR's link (board 3): GET shows the page and never spends the
    // ticket; Conectar (POST) spends it and gives the phone its key.
    async function handlePair(req, res, url) {
        if (!devices || !phonesOn()) return html(res, 404, notFoundPage);
        if (req.method === "GET") {
            const ticket = url.searchParams.get("t") || "";
            const open = devices.peek(ticket);
            if (!open || !roleOn(open.role)) return html(res, 410, pairGonePage());
            return html(res, 200, pairPage({ ticket, role: open.role, name: deviceName(req.headers["user-agent"]) }));
        }
        if (req.method !== "POST") return res.writeHead(405).end();
        const key = `pair:${req.socket.remoteAddress}`;
        if (tooMany(key)) return html(res, 429, pairGonePage(true));
        const form = new URLSearchParams(await readBody(req, 2048));
        const ticket = form.get("t") || "";
        const open = devices.peek(ticket);
        const made = open && roleOn(open.role) ? devices.redeem(ticket, { name: form.get("name") || "", agent: String(req.headers["user-agent"] || "") }) : null;
        if (!made) { missed(key); return html(res, 410, pairGonePage()); }
        attempts.delete(key);
        const role = made.device.role;
        const base = "Path=/; HttpOnly; SameSite=Lax";
        log(`[keryx-lan] aparelho conectado por QR: ${made.device.name} (${roleName(role)})`);
        // The side cookie only picks the sign-in page's start: a Púlpito has none.
        const side = role === "pulpit" ? "control" : role;
        return res.writeHead(303, { Location: REMOTE_PATH, "Set-Cookie": [
            `${DEVICE_COOKIE}=${made.cookie}; Max-Age=${DEVICE_MAX_AGE}; ${base}`,
            `${REMOTE_COOKIE}=; Max-Age=0; ${base}`,
            `${TEAM_COOKIE}=; Max-Age=0; ${base}`,
            `${SIDE_COOKIE}=${side}; Max-Age=31536000; ${base}`,
        ] }).end();
    }

    // A command from the phone: the custom header and the same origin (no
    // other site can post it with the cookie), a checked command, and the
    // console's answer — or "não respondeu" after a few seconds.
    async function handleRemote(req, res) {
        if (!phonesOn()) return json(res, 404, { error: { message: "Controle remoto desligado.", status: 404 } });
        if (req.method !== "POST") return res.writeHead(405).end();
        const who = whoOf(req);
        const { role } = who;
        if (!role) return json(res, 401, { error: { message: "Código do controle remoto necessário.", status: 401 } });
        const origin = req.headers.origin;
        if (req.headers["x-keryx"] !== "1" || (origin && origin !== `http://${req.headers.host}`)) return json(res, 403, { error: { message: "Pedido não autorizado.", status: 403 } });
        const ip = req.socket.remoteAddress;
        const turn = gate.take(ip);
        if (!turn.ok) {
            const { status, body } = remoteReply(turn);
            return json(res, status, body, status === 429 ? { "Retry-After": "1" } : {});
        }
        try {
            let command;
            try {
                command = remoteCommand(JSON.parse(await readBody(req, PROTOCOL.limits.bodyBytes)), role);
            } catch (err) {
                return json(res, err.status || 400, { error: { message: err.status ? err.message : "Pedido inválido.", status: err.status || 400, ...(err.code ? { code: err.code } : {}) } });
            }
            const message = gate.message(ip, command.action);
            if (!message.ok) {
                const { status, body } = remoteReply(message);
                return json(res, status, body, { "Retry-After": "2" });
            }
            if (!onRemote) return json(res, 503, { error: { message: PROTOCOL.messages.consoleClosed, status: 503, code: "busy" } });
            let timer;
            const answer = await Promise.race([
                Promise.resolve().then(() => onRemote(command.action, command.args, { ip, v: command.v, role })),
                // 504: the outcome is unknown (the phone says so, never retries).
                new Promise((resolve) => { timer = setTimeout(() => resolve({ ok: false, message: "O console não respondeu.", status: 504 }), remoteTimeout(command.action)); }),
            ]).catch((err) => ({ ok: false, message: err?.message || "O console não conseguiu.", status: 500 }));
            clearTimeout(timer);
            const { status, body } = remoteReply(answer);
            // Este aparelho (M5 = A): a phone paired by QR learns its own name.
            if (command.action === "state" && who.device && body.data?.result && typeof body.data.result === "object") body.data.result.device = { name: who.device.name };
            return json(res, status, body);
        } finally {
            turn.done();
        }
    }

    async function handlePin(req, res, url) {
        const ip = req.socket.remoteAddress;
        const next = safeNext(url.searchParams.get("next"));
        if (req.method === "GET") return html(res, 200, pinPage(next, ""));
        if (req.method !== "POST") return res.writeHead(405).end();

        if (tooMany(ip)) return html(res, 429, pinPage(next, "Muitas tentativas. Aguarde um minuto."));

        const form = new URLSearchParams(await readBody(req, 2048));
        const config = getConfig();
        if (config.pin && budgets.pin.closed(config.pin)) return html(res, 429, pinPage(next, "Muitas tentativas. Aguarde 10 minutos."));
        if (!config.pin || safeEqual(form.get("pin") || "", config.pin)) {
            attempts.delete(ip);
            const cookie = config.pin ? { "Set-Cookie": `${COOKIE}=${authToken(config)}; Path=/; Max-Age=31536000; HttpOnly; SameSite=Lax` } : {};
            return res.writeHead(303, { Location: safeNext(form.get("next")), ...cookie }).end();
        }
        missed(ip);
        wrong("pin", ip, config.pin);
        return html(res, 401, pinPage(next, "PIN incorreto."));
    }

    // Tells one screen to go to another page (the console's "Mostra ▾",
    // owner 2026-11-15): a named event its page follows with a full load, so
    // its stream comes back saying the new page. Only to screens (never a
    // phone), only to a page the network serves or the start page "/".
    const navFrame = (to) => `event: nav\ndata: ${JSON.stringify({ path: to })}\n\n`;
    const navigable = (to) => to === "/" || SCREEN_PATHS.has(to);

    // Two windows of one browser (a PC with two TVs) say the same id, each
    // with a window of its own (&win=, network.js). A TV turned on again looks
    // the same for a moment, its dead stream not noticed yet: so the page kept
    // waits until the other goes (settle), and only two that stay together for
    // sharedMs on different pages are two screens (screens.share: no page kept,
    // no order for both). A tablet with two tabs of one page is still one
    // screen, with its name and its "Mostra"; a duplicated tab copies the
    // first one's &win= too, so there the pages alone tell.
    const twins = (a) => [...clients].some((b) => b.screenId && b.screenId === a.screenId && a.win && b.win && a.win !== b.win);
    const settle = (client) => {
        const { screenId, screen, picked } = client;
        client.waiting = false;
        const free = !screens.shared(screenId);
        if (picked && screen && free) return screens.picked(screenId, screen);
        screens.seen(screenId);
        const kept = (free && screens.get(screenId)?.page) || "";
        if (kept && kept !== screen && SCREEN_PATHS.has(kept)) writeFrame(client, navFrame(kept));
        return undefined;
    };
    const findShared = () => {
        const settled = [...clients].filter((c) => c.screenId && c.screen && now() - c.at >= sharedMs);
        for (const c of settled) {
            // Said once a connection (it is written down), or again when it ran out.
            if (c.told && screens.shared(c.screenId)) continue;
            if (settled.some((o) => o.screenId === c.screenId && o.screen !== c.screen)) { c.told = true; screens.share(c.screenId); }
        }
    };

    // Each screen says which page it shows (?screen=/StageView): the
    // console lists the screens connected right now from this. A screen
    // also says its own id (&id=, kept by its page): with a page chosen for
    // it from the console it is sent there as it connects (R3: a TV turned
    // on again goes back by itself), unless the page was just picked on the
    // device (&picked=1, from its start page), which becomes the one kept.
    function handleEvents(req, res, url) {
        if (clients.size >= MAX_CLIENTS) return json(res, 503, { error: { message: "Telas demais ligadas." } });
        res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-store", Connection: "keep-alive" });
        res.write("retry: 3000\n\n");
        const asked = url ? String(url.searchParams.get("screen") || "").replace(/\/+$/, "") : "";
        const who = whoOf(req);
        const { role } = who;
        const screen = SCREEN_PATHS.has(asked) || (asked === REMOTE_PATH && role) ? asked : "";
        const phone = screen === REMOTE_PATH;
        const askedId = url ? String(url.searchParams.get("id") || "") : "";
        const screenId = !phone && screens && screens.validId(askedId) ? askedId : null;
        const win = String((screenId && url.searchParams.get("win")) || "");
        const client = { res, win, picked: Boolean(url) && url.searchParams.get("picked") === "1", waiting: false, failed: Boolean(url) && url.searchParams.get("failed") === "1", old: url ? ["1", "2"].indexOf(url.searchParams.get("old")) + 1 : 0, ip: req.socket.remoteAddress, agent: String(req.headers["user-agent"] || "").slice(0, 120), since: new Date().toISOString(), at: now(), screen, role: phone ? role : null, deviceId: phone ? who.device?.id || null : null, screenId, remoteOnly: remoteOnly(req), signedAs: who.role, signedBy: who.device?.id || null };
        clients.add(client);
        onClients(clients.size);
        // Every way a stream ends comes here: the screen left, it was dropped, the server stopped.
        req.on("close", () => {
            clients.delete(client);
            onClients(clients.size);
            for (const c of clients) if (c.waiting && !twins(c)) settle(c);
        });
        if (screenId) {
            client.waiting = twins(client);
            if (!client.waiting) settle(client);
        }
    }

    // A church font is a screen's once its file is here: a browser told 404 by
    // a @font-face never asks again, and the TV draws Geist until its page is
    // loaded again (audit DEZ-277). The ones left out are looked for at every
    // heartbeat, and the screens hear of the row when its file comes.
    const awaited = new Set();
    const fileHere = (row) => fs.existsSync(path.join(media, path.basename(String(row.file_url || ""))));
    const drawable = (entity, rows) => (entity !== "Media" || !Array.isArray(rows) ? rows : rows.filter((m) => {
        if ((m.category !== "font" && m.type !== "font") || fileHere(m)) return true;
        awaited.add(m.id);
        return false;
    }));
    const fontsCame = () => [...awaited].flatMap((id) => {
        const [row] = store.call("Media", "filter", [{ id }]);
        if (row && !fileHere(row)) return [];
        awaited.delete(id);
        return row ? [{ entity: "Media", type: "update", id, data: row, timestamp: new Date().toISOString() }] : [];
    });

    async function handleDb(req, res) {
        if (req.method !== "POST") return res.writeHead(405).end();
        // A custom header makes this a non-simple request, so a page on another
        // site cannot post here with the cookie.
        if (req.headers["x-keryx"] !== "1") return json(res, 403, { error: { message: "Pedido não autorizado.", status: 403 } });
        let payload;
        try {
            payload = JSON.parse(await readBody(req));
        } catch (err) {
            return json(res, err.status || 400, { error: { message: err.status === 413 ? err.message : "Pedido inválido.", status: err.status || 400 } });
        }
        const { entity, op, args } = payload || {};
        const allowed = READ_OPS.has(op);
        if (!allowed) return json(res, 403, { error: { message: "Esta tela só pode ler os dados.", status: 403 } });
        if (remoteOnly(req) && !(entity === "User" && op === "get")) return json(res, 403, { error: { message: "O controle remoto não lê isso.", status: 403 } });
        if (!screenReads(entity, op)) return json(res, 403, { error: { message: "Esta tela não lê isso.", status: 403 } });
        try {
            return json(res, 200, { data: drawable(entity, store.call(entity, op, args)) });
        } catch (err) {
            if (err && err.status) return json(res, 200, { error: { message: err.message, status: err.status } });
            log(`[keryx-lan] ${entity}.${op}: ${err && err.stack}`);
            return json(res, 200, { error: { message: "Erro na base de dados local.", status: 500 } });
        }
    }

    function serveIndex(req, res, route) {
        let body;
        try {
            body = fs.readFileSync(path.join(dist, "index.html"), "utf8");
        } catch {
            return html(res, 500, page("KERYX", "<h1>Aplicativo não encontrado</h1>"));
        }
        // Tells the app to talk to this server instead of picking the cloud
        // backend, and a browser too old for it to say so (oldBrowser.cjs).
        body = body.replace("<head>", () => `<head><script>${headScript(route)}</script>${route === REMOTE_PATH ? REMOTE_META : ""}`);
        return html(res, 200, body, { "Cache-Control": "no-cache" });
    }

    function serveFile(req, res, file, headers) {
        const ip = req.socket.remoteAddress;
        if ((sending.get(ip) || 0) >= MAX_FILES) return res.writeHead(503, { "Retry-After": "1" }).end();
        sending.set(ip, (sending.get(ip) || 0) + 1);
        res.once("close", () => { const left = sending.get(ip) - 1; if (left) sending.set(ip, left); else sending.delete(ip); });
        fs.stat(file, (err, stat) => {
            if (err || !stat.isFile()) return res.writeHead(404).end();
            return sendFile(req, res, file, stat, headers);
        });
    }

    async function handler(req, res) {
        if (!lanHost(req.headers.host)) {
            return String(req.headers.accept || "").includes("text/html") ? html(res, 421, wrongHostPage) : json(res, 421, { error: { message: "Endereço não reconhecido.", status: 421 } });
        }
        let url;
        try {
            url = new URL(req.url, "http://lan");
        } catch {
            return res.writeHead(400).end();
        }
        let pathname;
        try {
            pathname = decodeURIComponent(url.pathname);
        } catch {
            return res.writeHead(400).end();
        }

        if (pathname === "/lan/pin") return handlePin(req, res, url);
        if (pathname === "/lan/remote-code") return handleRemoteCode(req, res);
        if (pathname === PAIR_PATH) return handlePair(req, res, url);
        if (pathname === "/api/remote") return handleRemote(req, res);
        // The remote's page: only while it is on, only with its code.
        const routeNow = pathname.replace(/\/+$/, "");
        if (routeNow === REMOTE_PATH && req.method === "GET") {
            if (!phonesOn()) return html(res, 404, notFoundPage);
            if (!roleOf(req)) return res.writeHead(303, { Location: "/lan/remote-code" }).end();
            return serveIndex(req, res, REMOTE_PATH);
        }

        // A signed-in phone also reads what the screens read (the live
        // state, the Setlist's rows), PIN or not.
        if (!isAuthed(req) && !roleOf(req)) {
            const wantsPage = req.method === "GET" && String(req.headers.accept || "").includes("text/html");
            if (wantsPage) return res.writeHead(303, { Location: `/lan/pin?next=${encodeURIComponent(req.url)}` }).end();
            return json(res, 401, { error: { message: "PIN necessário.", status: 401 } });
        }

        if (pathname === "/api/events" && req.method === "GET") return handleEvents(req, res, url);
        if (pathname === "/api/db") return handleDb(req, res);
        if (pathname === "/api/screens" && req.method === "GET") {
            if (remoteOnly(req)) return json(res, 401, { error: { message: "PIN necessário.", status: 401 } });
            return json(res, 200, screensOf());
        }
        if (pathname === "/api/live") {
            // Screens only watch; the operator changes the live state on the KERYX computer.
            if (req.method !== "GET") return json(res, 405, { error: { message: "Esta tela só pode ler os dados.", status: 405 } }, { Allow: "GET" });
            if (!live) return json(res, 503, { error: { message: "Projeção indisponível.", status: 503 } });
            return json(res, 200, { data: airOnly(live.get()) });
        }

        if (req.method !== "GET" && req.method !== "HEAD") return res.writeHead(405, { Allow: "GET, HEAD" }).end();

        if (pathname.startsWith(MEDIA_PREFIX)) {
            const file = bundled && pathname.startsWith(BUNDLED_PREFIX)
                ? within(bundled, pathname.slice(BUNDLED_PREFIX.length - 1))
                : within(media, pathname.slice(MEDIA_PREFIX.length - 1));
            if (!file) return res.writeHead(403).end();
            return serveFile(req, res, file, { ...mediaHeaders(file), "Cache-Control": "public, max-age=31536000, immutable" });
        }

        if (path.extname(pathname)) {
            // Built assets (js, css, fonts, icons) only: never anything outside dist/.
            const file = within(dist, pathname);
            if (!file || path.basename(file) === "index.html") return res.writeHead(404).end();
            return serveFile(req, res, file, { "Cache-Control": pathname.startsWith("/assets/") ? "public, max-age=31536000, immutable" : "no-cache" });
        }

        const route = pathname.replace(/\/+$/, "") || "/";
        if (route === "/" || SCREEN_PATHS.has(route)) return serveIndex(req, res, route);
        return html(res, 404, notFoundPage);
    }

    return {
        NETWORK_SCREENS,
        screens: screensOf,
        start({ port, host = "0.0.0.0" }) {
            if (server) return Promise.resolve({ port: server.address().port });
            server = http.createServer((req, res) => {
                handler(req, res).catch((err) => {
                    log(`[keryx-lan] ${req.method} ${req.url}: ${err && err.stack}`);
                    if (!res.headersSent) res.writeHead(500).end();
                    else res.destroy();
                });
            });
            // Every frame through writeFrame: a stream that stopped reading is dropped.
            const broadcast = (frame, to = () => true) => {
                for (const client of [...clients]) if (to(client) && !writeFrame(client, frame)) clients.delete(client);
            };
            const tell = (change) => {
                // A screen hears what it may read; a phone signed in only by
                // its code, only the profile; the Equipe's, its messages too
                // (Rodada Q).
                const { entity } = change;
                if (!clients.size) return;
                broadcast(`data: ${JSON.stringify(change)}\n\n`, (client) => entity === "User" || (client.role === "team" && entity === "ServiceMessage") || (!client.remoteOnly && SCREEN_ENTITIES.has(entity)));
            };
            unsubscribe = store.onChange(tell);
            if (live) {
                unsubscribeLive = live.onChange((snapshot) => {
                    if (clients.size) broadcast(`event: live\ndata: ${JSON.stringify(airOnly(snapshot))}\n\n`);
                });
            }
            // The heartbeat (a named event): pages tell a quiet service from a
            // dead link by it (network.js lastEventAt; the remote is stale
            // after 25 s without any frame).
            keepalive = setInterval(() => { broadcast(`event: hb\ndata: {"t":${Date.now()}}\n\n`); findShared(); fontsCame().forEach(tell); }, heartbeatMs);
            keepalive.unref();
            return new Promise((resolve, reject) => {
                server.once("error", (err) => {
                    this.stop();
                    reject(err);
                });
                server.listen(port, host, () => resolve({ port: server.address().port }));
            });
        },
        stop() {
            if (keepalive) clearInterval(keepalive);
            if (unsubscribe) unsubscribe();
            if (unsubscribeLive) unsubscribeLive();
            keepalive = null;
            unsubscribe = null;
            unsubscribeLive = null;
            for (const client of clients) client.res.end();
            clients.clear();
            if (server) {
                server.closeAllConnections();
                server.close();
            }
            server = null;
        },
        running: () => Boolean(server && server.listening),
        port: () => (server && server.listening ? server.address().port : null),
        clients: () => {
            const names = screenLabels(store);
            const kept = screens ? screens.list() : {};
            return [...clients].map(({ ip, agent, since, screen, role, deviceId, screenId, failed, old }) => ({
                ip: ip.replace(/^::ffff:/, ""), agent, since, screen, ...(role ? { role } : {}), ...(deviceId ? { deviceId } : {}),
                // A screen's own id and the name the operator gave it (R2);
                // one that two windows say is neither's.
                ...(!screenId ? {} : screens.shared(screenId) ? { sharedId: screenId } : { screenId, name: kept[screenId]?.name || "" }),
                // Its page throws while drawing (src/lib/screenGuard.js).
                ...(failed ? { failed } : {}),
                // Its browser is below the minimum: 1 it draws, 2 it is covered
                // by the notice (oldBrowser.cjs).
                ...(old ? { old } : {}),
                label: screen === REMOTE_PATH ? roleName(role) : names[screen] || NETWORK_SCREENS.find((s) => s.path === screen)?.label || "",
            }));
        },
        // "Mostra ▾" (R1): the screen with this id goes to `to` ("/" = its
        // start page), now if it is connected and when it connects again.
        // -> how many of its streams were told (0: not connected now), or
        // null when the id or the page is not one.
        navigate(id, to) {
            if (!screens || !screens.validId(id) || !navigable(to)) return null;
            if (screens.shared(id)) return 0;
            let told = 0;
            // The disk refusing to keep the page: it goes there, then the error.
            try { screens.setPage(id, to === "/" ? "" : to); } finally {
                for (const client of [...clients]) {
                    if (client.screenId !== id || client.screen === REMOTE_PATH) continue;
                    if (writeFrame(client, navFrame(to))) told += 1;
                    else clients.delete(client);
                }
            }
            return told;
        },
        // A new PIN: every stream opened without it closes now, and its page
        // comes back to the form. A phone that connected while there was none
        // heard what a screen hears: it comes back with its own cookie, to
        // its own rows. One that was already only a phone stays.
        dropScreens() { drop((client) => !client.remoteOnly); },
        // One phone paired by QR, disconnected alone (its key is gone too);
        // on whatever page its sign-in opened.
        dropDevice(id) { drop((client) => Boolean(id) && (client.deviceId === id || (client.remoteOnly && client.signedBy === id))); },
        // Desconectar todos: the phones' event streams close now (their
        // cookie stops working with the new key the caller saves). role:
        // only the Controle's ("control"), the Púlpito's or the Equipe's ("team").
        dropRemotes(role) { drop((client) => Boolean(role) && ((client.screen === REMOTE_PATH && client.role === role) || (client.remoteOnly && client.signedAs === role))); },
    };
}

module.exports = { createLanServer, lanAddresses, NETWORK_SCREENS, authToken, safeNext, remoteCommand, roleAllows, relayRole, teamToken, doorOn, codePage, remoteReply, remoteTimeout, remoteReads, createRemoteGate, createCodeBudget, writeFrame, lanHost, SCREEN_ENTITIES, remoteToken, REMOTE_PATH, REMOTE_ACTIONS };
