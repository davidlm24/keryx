// The GERAR on this computer (owner 2026-11-18, "a mesa do culto"; the
// mockup "KERYX · GERAR na mesa", D1–D7 = A; the contract is the GERAR's C7:
// keryx-link, touch_keryx_device, the device's RLS). This first wave is the
// device's session and its state; the requests and the chat come in the next.
//
// The computer is a DEVICE of the GERAR, never a person: an administrator
// makes a one-time code there (it names the computer), this computer trades
// it for a session at the Edge Function keryx-link and keeps only the
// refresh token, sealed with the system's protection (safeStorage, as the
// Google token: googleAuth.cjs); the access token lives in memory.
//
// Everything here goes OUT (fetch); nothing listens. States:
//   off        no session here (never connected, or forgotten)
//   connecting a code is being traded
//   on         the GERAR answered the last heartbeat
//   offline    the GERAR could not be reached (tried again on a backoff)
//   needs      "precisa de você": the GERAR refused the session
//              (invalid_grant) or this device (42501 from touch_keryx_device,
//              or its own row revoked or gone: an administrator disconnected
//              it there, and the refresh may still work). NOTHING is tried
//              again until a new code (no loop); the bell says so once (D4 = A).
//
// A touch says more than "still here": for 5 minutes the GERAR tells the team
// that this computer is the desk (last_seen_at). So with Receber os pedidos off
// the heartbeat only reads this computer's own row, which moves nothing there.
//
// settings.json "gerar" (this computer's, never synced):
//   { device: { id, name }, refresh: <sealed>, receive, linkedAt, lastSeen,
//     needs: { reason, at } | null, noticed,
//     cultos: { list, tz }, culto: <id chosen in the Chat> (gerarCultos.cjs) }

const KEY = "gerar";
// What a new code finds as it was (Desconectar keeps nothing).
const KEEP = ["outbox", "msgCursor", "files", "filesAgain", "filesFailed"];
const BELL = "gerar";
const CODE_RE = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{3}-?[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{3}$/;
// The heartbeat: under the 5 minutes a touch lasts in the GERAR, or its "Mesa
// conectada" went out at each beat.
const TOUCH_MS = 4 * 60 * 1000;
// Unreachable: tried again on this backoff, never faster.
const RETRY_MS = [15000, 30000, 60000, 120000, 300000];
const TIMEOUT_MS = 20000;
// The access token is renewed this long before it ends.
const EARLY_MS = 60 * 1000;
// Under this, a difference between the two clocks is the network's.
const SKEW_MIN_MS = 5000;

const fail = (message, status = 400, code = "") => Object.assign(new Error(message), { status, ...(code ? { code } : {}) });

// "k7m4qx", " K7M-4QX " → "K7M-4QX"; anything else → null.
function normalizeCode(value) {
    if (typeof value !== "string") return null;
    const code = value.trim().toUpperCase().replace(/\s+/g, "");
    if (!CODE_RE.test(code)) return null;
    const plain = code.replace("-", "");
    return `${plain.slice(0, 3)}-${plain.slice(3)}`;
}

// When a JWT ends (ms), from its own `exp`; 0 when it cannot be read.
function tokenExpiry(token) {
    try {
        const part = String(token).split(".")[1];
        const json = JSON.parse(Buffer.from(part.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8"));
        return Number.isFinite(json.exp) ? json.exp * 1000 : 0;
    } catch {
        return 0;
    }
}

// GoTrue's answer to a refresh that will never work again (the session was
// ended, the token used twice, the user removed).
function refusedRefresh(status, body) {
    if (status !== 400 && status !== 401 && status !== 403) return false;
    const code = String((body && (body.error_code || body.code || body.error)) || "");
    return /invalid_grant|refresh_token_not_found|refresh_token_already_used|session_not_found|session_expired|user_not_found|user_banned/.test(code);
}

function createGerarLink({ settings, protect, config, fetchImpl = globalThis.fetch, notify = null, dismiss = null, log = console.warn, now = () => Date.now(), timers = { setTimeout, clearTimeout }, onStatus = null }) {
    const read = () => {
        const c = settings.get(KEY, null);
        return c && typeof c === "object" ? c : {};
    };
    // `by`: "keep" (never throws) for what the program writes by itself — the
    // session renewed, the last touch, precisa de você —, "set" for what the
    // operator asked, who hears that the disk refused it (EXT-002).
    const write = (patch, by = "keep") => {
        const next = { ...read(), ...patch };
        for (const k of Object.keys(next)) if (next[k] === undefined) delete next[k];
        settings[by](KEY, Object.keys(next).length ? next : null);
    };

    // A session with no computer (left behind by an answer that came after
    // Desconectar, before `gen`) is no session: it kept asking the GERAR. keep:
    // this runs while KERYX opens, and a disk that refuses it never stops that.
    if (read().refresh && !read().device) settings.keep(KEY, null);

    let state = read().refresh ? (read().needs ? "needs" : "offline") : "off";
    let access = null; // { token, until }
    let refreshing = null;
    // Which session this is: Desconectar and a new code start another one, and
    // an answer of the one before never writes over it (as googleAuth's gen).
    let gen = 0;
    const another = () => { gen += 1; access = null; refreshing = null; };
    const stale = () => fail("A sessão do GERAR mudou.", 409, "offline");
    let timer = null;
    let tries = 0;
    let lastError = "";
    let stopped = false;
    // The GERAR's clock less this PC's (ms; 0 = the same), from the Date of its
    // answers: a church PC runs minutes off and the GERAR's times would read
    // as old, or as from the future (DEZ-324). An answer says it within the
    // time it took, so what agrees with that changes nothing.
    let skew = 0;
    function measure(res, sent) {
        const at = Date.parse((res.headers && res.headers.get && res.headers.get("date")) || "");
        if (!Number.isFinite(at)) return;
        const got = now();
        if (skew >= at - got - SKEW_MIN_MS && skew <= at - sent + SKEW_MIN_MS) return;
        const diff = Math.round(at - (sent + got) / 2);
        skew = Math.abs(diff) <= SKEW_MIN_MS ? 0 : diff;
    }
    // How many answers wait to go back (gerarOutbox.cjs), for Andamento.
    let pendingOf = () => 0;
    // Said right before Desconectar forgets the session (gerarOutbox.leaving).
    let leaving = () => {};
    // Buscar agora: the pedidos and the chat too (gerarInbox.pass).
    let catchUp = () => null;

    // Only a status that really changed is told: a listener that answers a
    // status by asking for another (main's flush -> changed) must never loop
    // (it hung the main process on 18/11, right after connecting).
    let lastTold = "";
    const told = () => {
        if (!onStatus) return;
        const s = status();
        const key = JSON.stringify(s);
        if (key === lastTold) return;
        lastTold = key;
        try { onStatus(s); } catch { /* the page asks again */ }
    };
    const setState = (next, error = "") => {
        const changed = next !== state || error !== lastError;
        state = next;
        lastError = error;
        if (changed) told();
    };

    function status() {
        const c = read();
        return {
            configured: Boolean(config && config.configured),
            state,
            device: c.device || null,
            receive: c.device ? c.receive !== false : true,
            linkedAt: c.linkedAt || null,
            lastSeen: c.lastSeen || null,
            needs: state === "needs" ? (c.needs || { reason: "session" }) : null,
            error: lastError || null,
            safe: Boolean(protect && protect.safe && protect.safe()),
            pending: c.device ? pendingOf() : 0,
            // The library index published to the GERAR (gerarLibrary.cjs, C8).
            library: c.device && c.library ? { count: Number(c.library.count) || 0, at: c.library.at || null } : null,
            // The GERAR's cultos near now, for the chat (gerarCultos.cjs;
            // null = not read yet), the one chosen in it, and the GERAR's
            // clock less this PC's (src/lib/console/gerarCulto.js).
            cultos: c.device && c.cultos && Array.isArray(c.cultos.list) ? { list: c.cultos.list, tz: c.cultos.tz || "", chosen: c.culto || null, skew } : null,
        };
    }

    const schedule = (ms) => {
        if (timer) timers.clearTimeout(timer);
        timer = stopped ? null : timers.setTimeout(() => { timer = null; return beat(); }, ms);
    };
    const stopTimer = () => { if (timer) timers.clearTimeout(timer); timer = null; };

    async function request(url, init) {
        const ctrl = typeof AbortController === "function" ? new AbortController() : null;
        const t = ctrl ? timers.setTimeout(() => ctrl.abort(), TIMEOUT_MS) : null;
        try {
            const sent = now();
            const res = await fetchImpl(url, { ...init, ...(ctrl ? { signal: ctrl.signal } : {}) });
            measure(res, sent);
            let body = null;
            try { body = await res.json(); } catch { /* no body */ }
            return { status: res.status, body };
        } finally {
            if (t) timers.clearTimeout(t);
        }
    }

    // "Precisa de você": the GERAR said no. Kept in settings so a restart
    // does not ask again (no loop); the bell says it once.
    function needs(reason) {
        access = null;
        stopTimer();
        const c = read();
        const first = !c.needs;
        write({ needs: { reason, at: new Date(now()).toISOString() } });
        setState("needs");
        if (first && notify && !c.noticed) {
            notify({
                key: BELL,
                kind: "warn",
                title: "O GERAR desconectou este computador",
                body: "Os pedidos e o chat do GERAR não chegam mais aqui. Veja em Configurações › Conexões.",
                action: "settings:conexoes",
            });
            write({ noticed: true });
        }
    }

    const unreachable = (err) => {
        setState("offline", err ? "unreachable" : "");
        const wait = RETRY_MS[Math.min(tries, RETRY_MS.length - 1)];
        tries += 1;
        schedule(wait);
    };

    // A valid access token, renewing it from the sealed refresh token (one at
    // a time: the GERAR rotates the refresh token, two at once would spend it).
    // `until` is the GERAR's time, so it is read by the GERAR's clock: a PC
    // that runs slow sent an expired token, and a file's download has no
    // second try as `rest` does.
    async function token() {
        if (access && access.until - EARLY_MS > now() + skew) return access.token;
        if (refreshing) return refreshing;
        const mine = gen;
        const run = (async () => {
            const c = read();
            // Desconectar came first: whoever still asks just stops.
            if (!c.device) throw fail("Este computador não está conectado ao GERAR.", 409, "needs");
            const refresh = c.refresh ? protect.open(c.refresh) : null;
            if (!refresh) { needs("session"); throw fail("Sem sessão do GERAR neste computador.", 401, "needs"); }
            let res;
            try {
                res = await request(`${config.url}/auth/v1/token?grant_type=refresh_token`, {
                    method: "POST",
                    headers: { apikey: config.anonKey, "Content-Type": "application/json" },
                    body: JSON.stringify({ refresh_token: refresh }),
                });
            } catch {
                throw fail("O GERAR não respondeu.", 503, "offline");
            }
            if (mine !== gen) throw stale();
            if (res.status === 200 && res.body && res.body.access_token && res.body.refresh_token) {
                write({ refresh: protect.seal(res.body.refresh_token) });
                const until = tokenExpiry(res.body.access_token) || now() + skew + (Number(res.body.expires_in) || 3600) * 1000;
                access = { token: res.body.access_token, until };
                return access.token;
            }
            if (refusedRefresh(res.status, res.body)) { needs("session"); throw fail("O GERAR recusou a sessão deste computador.", 401, "needs"); }
            throw fail("O GERAR não respondeu.", res.status >= 500 ? 503 : res.status || 503, "offline");
        })();
        refreshing = run;
        try {
            return await run;
        } finally {
            if (refreshing === run) refreshing = null;
        }
    }

    // A PostgREST call as the device: `path` under /rest/v1/ (a table with
    // its query, or rpc/<name>), `body` for POST/PATCH, `prefer` its Prefer
    // header. A 401 with an expired JWT renews once. A refusal carries the
    // Postgres code as `pg` (42501, 23505, 40001…).
    async function rest(method, path, { body, prefer } = {}, retried = false) {
        const mine = gen;
        const bearer = await token();
        let res;
        try {
            res = await request(`${config.url}/rest/v1/${path}`, {
                method,
                headers: { apikey: config.anonKey, Authorization: `Bearer ${bearer}`, "Content-Type": "application/json", ...(prefer ? { Prefer: prefer } : {}) },
                ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
            });
        } catch {
            lostContact(mine);
            throw fail("O GERAR não respondeu.", 503, "offline");
        }
        if (res.status >= 200 && res.status < 300) return res.body;
        // A refusal of the session before says nothing of this one.
        if (mine !== gen) throw stale();
        const code = String((res.body && res.body.code) || "");
        if (res.status === 401 && !retried && /PGRST30[13]|jwt/i.test(`${code} ${res.body && res.body.message}`)) {
            access = null;
            return rest(method, path, { body, prefer }, true);
        }
        const err = fail((res.body && res.body.message) || "O GERAR recusou o pedido.", res.status, code || "http");
        err.pg = code;
        throw err;
    }
    const rpc = (name, args = {}) => rest("POST", `rpc/${name}`, { body: args });

    // Is this computer still in the GERAR? Its own row there, the only one it
    // reads, not revoked. No touch: asking never makes it the desk. No contact
    // throws, as `rest` does, and an answer that is no list of rows is that too:
    // "revoked" asks the church for a new code.
    async function stillLinked() {
        const mine = gen;
        const id = String((read().device || {}).id || "");
        const rows = await rest("GET", "keryx_devices?select=id,revoked_at");
        if (mine !== gen) throw stale();
        if (!Array.isArray(rows)) throw fail("O GERAR não respondeu.", 503, "offline");
        return rows.some((r) => r && String(r.id) === id && !r.revoked_at);
    }

    // A call that did not get through while "on": the heartbeat finds out now,
    // not in four minutes, so the Chat says "Sem internet" while it is true.
    function lostContact(mine) {
        if (mine === gen && state === "on" && !stopped) schedule(0);
    }

    // A Storage call as the device: `path` under /storage/v1/, a `json` body
    // or `bytes` of a `type`. A refusal carries the Storage's own words; an
    // expired token (which it answers with a 400) renews once.
    async function storage(method, path, { json, bytes, type } = {}, retried = false) {
        const mine = gen;
        const bearer = await token();
        let res;
        try {
            res = await request(`${config.url}/storage/v1/${path}`, {
                method,
                headers: { apikey: config.anonKey, Authorization: `Bearer ${bearer}`, "Content-Type": bytes ? type : "application/json" },
                ...(bytes ? { body: bytes } : json !== undefined ? { body: JSON.stringify(json) } : {}),
            });
        } catch {
            lostContact(mine);
            throw fail("O GERAR não respondeu.", 503, "offline");
        }
        if (res.status >= 200 && res.status < 300) return res.body;
        if (mine !== gen) throw stale();
        const said = `${(res.body && res.body.error) || ""} ${(res.body && res.body.message) || ""}`.trim();
        if (!retried && /jwt|token.*expired/i.test(said)) {
            access = null;
            return storage(method, path, { json, bytes, type }, true);
        }
        throw fail(said || "O GERAR recusou o arquivo.", res.status, "http");
    }

    // The sign of life, and THE test of revocation: a touch where the pedidos
    // arrive (the desk), only a question where Receber is off. One still on its
    // way when another call hears the refusal changes nothing, whatever it
    // answers: only a new code leaves precisa de você.
    async function touch() {
        const mine = gen;
        const late = () => mine !== gen || Boolean(read().needs);
        try {
            const desk = read().receive !== false;
            const seen = desk ? await rpc("touch_keryx_device", {}) : await stillLinked();
            if (late()) return false;
            if (seen === false) { needs("revoked"); return false; }
            tries = 0;
            write({ lastSeen: typeof seen === "string" ? seen : new Date(now()).toISOString() });
            setState("on");
            if (dismiss) dismiss(BELL);
            schedule(TOUCH_MS);
            return true;
        } catch (err) {
            if (late() || err.code === "needs") return false;
            if (err.pg === "42501") { needs("revoked"); return false; }
            if (err.code === "offline" || err.status >= 500) { unreachable(err); return false; }
            log(`[gerar] touch: ${err.status} ${err.pg || ""} ${err.message}`);
            unreachable(err);
            return false;
        }
    }

    function beat() {
        if (stopped) return Promise.resolve(false);
        const c = read();
        if (!c.refresh || c.needs || !config.configured) return Promise.resolve(false);
        return touch();
    }

    const ops = {
        status: () => status(),
        // Trade the GERAR's one-time code for this computer's session.
        async link({ code } = {}) {
            if (!config.configured) throw fail("Este KERYX não foi preparado para o GERAR.", 409, "unconfigured");
            const normalized = normalizeCode(code);
            if (!normalized) throw fail("Digite o código de 6 letras e números que o GERAR mostrou.", 400, "invalid");
            if (!protect.safe()) throw fail("Este computador não protege a sessão do GERAR (sem a proteção do Windows).", 409, "unsafe");
            stopTimer();
            setState("connecting");
            const mine = gen;
            let res;
            try {
                // The key goes in `apikey` alone: a publishable key is no JWT,
                // and as a Bearer the functions' gateway may refuse it
                // ("Invalid JWT"). There is no session yet to be a Bearer.
                res = await request(config.linkUrl, {
                    method: "POST",
                    headers: { apikey: config.anonKey, "Content-Type": "application/json" },
                    body: JSON.stringify({ code: normalized }),
                });
            } catch {
                if (mine === gen) restoreAfterFailedLink();
                throw fail("Sem internet agora. O código continua valendo até vencer.", 503, "offline");
            }
            // Desconectar came first: nothing connects behind the operator's back.
            if (mine !== gen) throw fail("A conexão foi cancelada.", 409, "canceled");
            const b = res.body || {};
            if (res.status === 200 && b.ok && b.refresh_token && b.access_token && b.device_id) {
                another();
                access = { token: b.access_token, until: tokenExpiry(b.access_token) || now() + skew + 3600 * 1000 };
                const at = new Date(now()).toISOString();
                const refresh = protect.seal(b.refresh_token);
                const session = (old = read()) => ({
                    // A new code keeps what waits to go back (gerarOutbox.cjs),
                    // where the chat was read up to (what was said meanwhile
                    // still comes) and the files on their way (gerarFiles.cjs).
                    ...Object.fromEntries(KEEP.filter((k) => old.device && old[k] !== undefined).map((k) => [k, old[k]])),
                    device: { id: String(b.device_id), name: String(b.device_name || "") },
                    refresh,
                    receive: true, // D5 = A: on when connecting
                    linkedAt: at,
                    lastSeen: at,
                });
                // The code is spent: refused by the disk, the session is in
                // memory and this computer is connected all the same; the
                // operator hears the error after it. Settings read only now
                // (settings.cjs) do not have it: written over what they hold,
                // and "tente de novo" is never said of a code already spent.
                let refused = null;
                try { settings.set(KEY, session()); } catch (err) {
                    refused = err;
                    if (read().refresh !== refresh) {
                        try { settings.set(KEY, session()); refused = null; } catch (again) { refused = again; }
                    }
                }
                tries = 0;
                if (dismiss) dismiss(BELL);
                setState("on");
                schedule(TOUCH_MS);
                if (refused) throw refused;
                return status();
            }
            restoreAfterFailedLink();
            if (res.status === 429) throw fail("Muitas tentativas. Espere alguns minutos e tente de novo.", 429, "rate");
            if (res.status === 401) throw fail("Código inválido ou vencido. Peça outro no GERAR.", 401, "invalid");
            throw fail("O GERAR não respondeu. Tente de novo em instantes.", 503, "offline");
        },
        // Desconectar…: forgets the session HERE (the GERAR keeps the device
        // until an administrator disconnects it there).
        forget() {
            try { leaving(); } catch (err) { log(`[gerar] saindo: ${err.message}`); }
            stopTimer();
            another();
            // Off here even when the disk refuses it: the error comes after.
            // Settings read only inside this save (settings.cjs) still have it.
            try { settings.set(KEY, null); } finally {
                if (read().device) restoreAfterFailedLink();
                else {
                    if (dismiss) dismiss(BELL);
                    setState("off");
                }
            }
            return status();
        },
        setReceive({ on } = {}) {
            if (!read().device) throw fail("Conecte este computador ao GERAR primeiro.", 409);
            // On, this computer is the desk now, not at the next heartbeat.
            try { write({ receive: Boolean(on) }, "set"); } finally { told(); if (on) beat(); }
            return status();
        },
        // Buscar agora (and the network back): one touch now, whatever the backoff.
        async check() {
            tries = 0;
            await beat();
            if (state === "on") Promise.resolve(catchUp()).catch((err) => log(`[gerar] buscar agora: ${err.message}`));
            return status();
        },
    };

    function restoreAfterFailedLink() {
        const c = read();
        setState(c.refresh ? (c.needs ? "needs" : "offline") : "off");
        if (c.refresh && !c.needs) schedule(RETRY_MS[0]);
    }

    return {
        ops,
        status,
        rpc,
        rest,
        storage,
        token,
        stillLinked,
        skew: () => skew,
        // A refusal of the GERAR as precisa de você (gerarInbox: a 42501 on a
        // read means this device was disconnected there).
        refused: (reason = "revoked") => needs(reason),
        setPending(fn) { pendingOf = typeof fn === "function" ? fn : () => 0; },
        setCatchUp(fn) { catchUp = typeof fn === "function" ? fn : () => null; },
        setLeaving(fn) { leaving = typeof fn === "function" ? fn : () => {}; },
        // The outbox changed: the pages see the count.
        changed: () => told(),
        // At launch, and when the PC wakes or the network comes back.
        start() { stopped = false; return beat(); },
        resume() { tries = 0; return beat(); },
        stop() { stopped = true; stopTimer(); },
    };
}

module.exports = { createGerarLink, normalizeCode, tokenExpiry, refusedRefresh, TOUCH_MS, RETRY_MS };
