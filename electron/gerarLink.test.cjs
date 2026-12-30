// node --test electron/gerarLink.test.cjs   (npm test)
// The GERAR on this computer (owner 2026-11-18), with the GERAR faked: its
// Edge Function keryx-link, GoTrue's token endpoint and PostgREST's
// touch_keryx_device are one function standing in for fetch. Nothing here
// reaches the real GERAR.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createSettings } = require("./settings.cjs");
const { createGerarLink, normalizeCode, tokenExpiry, refusedRefresh, TOUCH_MS, RETRY_MS } = require("./gerarLink.cjs");
const { gerarConfig, publicKeyKind } = require("./gerarConfig.cjs");
const { createGerarOutbox } = require("./gerarOutbox.cjs");
const { createGerarCultos } = require("./gerarCultos.cjs");
const { sealWith } = require("./syncControl.cjs");

const CONFIG = { configured: true, url: "https://gerar.example", anonKey: "anon-de-teste-publica-0123456789", linkUrl: "https://gerar.example/functions/v1/keryx-link" };

function memorySettings() {
    const data = {};
    const keep = (k, v) => { if (v === null) delete data[k]; else data[k] = v; };
    // As settings.cjs: refused by the disk, the value is in memory all the same.
    const made = { data, refuses: false, get: (k, d) => (data[k] === undefined ? d : data[k]), keep, set: (k, v) => { keep(k, v); if (made.refuses) throw new Error("EPERM: operation not permitted, rename"); } };
    return made;
}
const protection = (available = true) => sealWith({
    isEncryptionAvailable: () => available,
    encryptString: (t) => Buffer.from(`sealed|${t}`).reverse(),
    decryptString: (b) => Buffer.from(b).reverse().toString().slice("sealed|".length),
});
const jwt = (exp) => ["e30", Buffer.from(JSON.stringify({ exp })).toString("base64url"), "x"].join(".");
const roleJwt = (role) => ["e30", Buffer.from(JSON.stringify({ iss: "supabase", role })).toString("base64url"), "x"].join(".");
// The GERAR's public key in its two generations (made up: none opens anything).
const KEYS = { publishable: "sb_publishable_0123456789abcdefghijkl_01234567", anon: roleJwt("anon") };

// Timers we run by hand.
function manualTimers() {
    let id = 0;
    const pending = new Map();
    return {
        pending,
        setTimeout: (fn, ms) => { id += 1; pending.set(id, { fn, ms }); return id; },
        clearTimeout: (t) => { pending.delete(t); },
        // The next scheduled beat (the abort timers of requests are cleared).
        next: () => [...pending.values()].find((p) => p.ms !== 20000),
        fire: async () => {
            const entry = [...pending.entries()].find(([, p]) => p.ms !== 20000);
            if (!entry) return false;
            pending.delete(entry[0]);
            await entry[1].fn();
            return true;
        },
    };
}

// The GERAR: `answers` per endpoint, each a list consumed in order (the
// last one repeats); `calls` records what was asked.
function fakeGerar(answers) {
    const calls = [];
    const fetchImpl = async (url, init = {}) => {
        const body = init.body ? JSON.parse(init.body) : null;
        const kind = url.endsWith("/keryx-link") ? "link" : url.includes("/auth/v1/token") ? "refresh" : url.includes("/rpc/") ? url.split("/rpc/")[1] : "other";
        calls.push({ kind, url, headers: init.headers || {}, body });
        const list = answers[kind] || [];
        const a = list.length > 1 ? list.shift() : list[0];
        if (!a) throw new Error(`unexpected ${kind}`);
        if (a === "network") throw new TypeError("fetch failed");
        if (a.wait) await a.wait;
        if (a.fails) throw new TypeError("fetch failed");
        return { status: a.status, json: async () => a.body, ...(a.date ? { headers: new Headers({ date: a.date() }) } : {}) };
    };
    return { calls, fetchImpl };
}

const LINKED = (exp = 2e9) => ({ status: 200, body: { ok: true, device_id: "dev-1", device_name: "PC do som", access_token: jwt(exp), refresh_token: "r1" } });

function make(answers, opts = {}) {
    const settings = opts.settings || memorySettings();
    const protect = opts.protect || protection();
    const g = fakeGerar(answers);
    const timers = manualTimers();
    const bell = [];
    const gone = [];
    let clock = opts.now || 1_700_000_000_000;
    const link = createGerarLink({
        settings, protect, config: opts.config || CONFIG, fetchImpl: g.fetchImpl, timers,
        notify: (n) => bell.push(n), dismiss: (k) => gone.push(k), log: () => {},
        now: () => clock,
    });
    return { link, settings, protect, g, timers, bell, gone, tick: (ms) => { clock += ms; }, clock: () => clock };
}

test("the code is the GERAR's: 6 of its letters and digits, the dash optional", () => {
    assert.equal(normalizeCode("k7m4qx"), "K7M-4QX");
    assert.equal(normalizeCode(" K7M-4QX "), "K7M-4QX");
    assert.equal(normalizeCode("K7M 4QX"), "K7M-4QX");
    assert.equal(normalizeCode("K7M-4Q"), null);
    assert.equal(normalizeCode("I0O-1QX"), null, "no I, O, 0 or 1: the GERAR never makes them");
    assert.equal(normalizeCode(123456), null);
    assert.equal(tokenExpiry(jwt(1800000000)), 1800000000000);
    assert.equal(tokenExpiry("not a jwt"), 0);
});

test("the config is public values only: the GERAR's URL and a public key of either generation, never a secret one", () => {
    const own = gerarConfig({});
    assert.equal(own.configured, true, "the GERAR's public values are written in");
    assert.match(own.url, /^https:\/\/[a-z0-9]+\.supabase\.co$/);
    // ok(), not equal(): a failure here never prints what was pasted.
    assert.ok(publicKeyKind(own.anonKey), "the key written in is sb_publishable_… or a JWT of role anon");
    const written = fs.readFileSync(require.resolve("./gerarConfig.cjs"), "utf8");
    assert.ok(!/sb_secret_[A-Za-z0-9]/.test(written), "never a secret key in the app, not even in a comment");
    for (const [kind, key] of Object.entries(KEYS)) {
        assert.equal(publicKeyKind(key), kind);
        const c = gerarConfig({ KERYX_GERAR_URL: "https://abc.supabase.co/", KERYX_GERAR_ANON_KEY: ` ${key}\n` });
        assert.equal(c.configured, true, kind);
        assert.equal(c.anonKey, key, "the spaces of a paste go");
        assert.equal(c.url, "https://abc.supabase.co");
        assert.equal(c.linkUrl, "https://abc.supabase.co/functions/v1/keryx-link");
        assert.equal(gerarConfig({ KERYX_GERAR_URL: "http://abc.supabase.co", KERYX_GERAR_ANON_KEY: key }).configured, false, "https only");
    }
    for (const [what, key] of [
        ["a secret key", KEYS.publishable.replace("publishable", "secret")], // never written whole: GitHub would refuse the push
        ["a service_role JWT", roleJwt("service_role")],
        ["a person's or a device's token", roleJwt("authenticated")],
        ["a JWT with no role", jwt(2e9)],
        ["a publishable key cut by one", KEYS.publishable.slice(0, -1)],
        ["a publishable key without its end", KEYS.publishable.slice(0, -9)],
        ["a publishable key pasted twice", KEYS.publishable.repeat(2)],
        ["the name alone", "sb_publishable_"],
        ["a key between quotes", `"${KEYS.publishable}"`],
        ["something else", "not-a-key-of-the-gerar-0123456789"],
    ]) {
        assert.equal(publicKeyKind(key), "", what);
        const c = gerarConfig({ KERYX_GERAR_URL: "https://abc.supabase.co", KERYX_GERAR_ANON_KEY: key });
        assert.equal(c.configured, false, `${what} leaves the GERAR off`);
        assert.equal(c.linkUrl, "");
    }
});

test("either key goes in apikey alone; the Bearer is only ever this device's token", async () => {
    for (const [kind, anonKey] of Object.entries(KEYS)) {
        const t = make({
            link: [LINKED(1_700_000_100)],
            refresh: [{ status: 200, body: { access_token: jwt(2e9), refresh_token: "r2", expires_in: 3600 } }],
            touch_keryx_device: [{ status: 200, body: "2026-11-18T19:00:00Z" }],
        }, { config: { ...CONFIG, anonKey } });
        await t.link.ops.link({ code: "K7M-4QX" });
        t.tick(200_000);
        await t.timers.fire();
        assert.equal(t.link.status().state, "on", kind);
        assert.deepEqual(t.g.calls.map((c) => [c.kind, c.headers.apikey === anonKey, c.headers.Authorization]), [
            ["link", true, undefined],
            ["refresh", true, undefined],
            ["touch_keryx_device", true, `Bearer ${jwt(2e9)}`],
        ], kind);
    }
});

test("connecting: the code goes to keryx-link, only the refresh token is kept, sealed; on at once (D5 = A)", async () => {
    const t = make({ link: [LINKED()] });
    const s = await t.link.ops.link({ code: "k7m4qx" });
    assert.equal(s.state, "on");
    assert.deepEqual(s.device, { id: "dev-1", name: "PC do som" });
    assert.equal(s.receive, true);
    const call = t.g.calls[0];
    assert.equal(call.kind, "link");
    assert.deepEqual(call.body, { code: "K7M-4QX" });
    assert.equal(call.headers.apikey, CONFIG.anonKey);
    const saved = t.settings.data.gerar;
    assert.ok(saved.refresh.startsWith("safe:"), "sealed");
    assert.ok(!JSON.stringify(saved).includes("r1"), "never the plain refresh token");
    assert.ok(!JSON.stringify(saved).includes("access"), "never the access token");
    assert.equal(t.protect.open(saved.refresh), "r1");
    assert.equal(t.timers.next().ms, TOUCH_MS, "the heartbeat is scheduled");
});

test("a refused code, the rate limit and no internet each say so, and nothing is kept", async () => {
    for (const [answer, code, words] of [
        [{ status: 401, body: { ok: false, code: "invalid_or_expired" } }, "invalid", /inválido ou vencido/],
        [{ status: 429, body: { ok: false, code: "invalid_or_rate_limited" } }, "rate", /Muitas tentativas/],
        ["network", "offline", /Sem internet/],
    ]) {
        const t = make({ link: [answer] });
        await assert.rejects(t.link.ops.link({ code: "K7M-4QX" }), (err) => err.code === code && words.test(err.message));
        assert.equal(t.link.status().state, "off");
        assert.equal(t.settings.data.gerar, undefined);
    }
    const t = make({ link: [LINKED()] });
    await assert.rejects(t.link.ops.link({ code: "abc" }), (err) => err.code === "invalid");
    assert.equal(t.g.calls.length, 0, "a code of the wrong shape never leaves the computer");
});

test("no protection on this computer: the session is never kept in the clear", async () => {
    const t = make({ link: [LINKED()] }, { protect: protection(false) });
    await assert.rejects(t.link.ops.link({ code: "K7M-4QX" }), (err) => err.code === "unsafe");
    assert.equal(t.g.calls.length, 0);
});

test("unconfigured KERYX: Conectar refuses before any request", async () => {
    const t = make({}, { config: { configured: false, url: "", anonKey: "", linkUrl: "" } });
    assert.equal(t.link.status().configured, false);
    await assert.rejects(t.link.ops.link({ code: "K7M-4QX" }), (err) => err.code === "unconfigured");
});

test("the heartbeat touches as the device; an expired access token is renewed first and the new refresh token sealed", async () => {
    const t = make({
        link: [LINKED(1_700_000_100)],
        refresh: [{ status: 200, body: { access_token: jwt(2e9), refresh_token: "r2", expires_in: 3600 } }],
        touch_keryx_device: [{ status: 200, body: "2026-11-18T19:00:00Z" }],
    });
    await t.link.ops.link({ code: "K7M-4QX" });
    t.tick(200_000);
    await t.timers.fire();
    const kinds = t.g.calls.map((c) => c.kind);
    assert.deepEqual(kinds, ["link", "refresh", "touch_keryx_device"]);
    assert.deepEqual(t.g.calls[1].body, { refresh_token: "r1" });
    assert.equal(t.g.calls[2].headers.Authorization, `Bearer ${jwt(2e9)}`);
    assert.equal(t.protect.open(t.settings.data.gerar.refresh), "r2", "the rotated token replaces the old one");
    assert.equal(t.link.status().lastSeen, "2026-11-18T19:00:00Z");
    assert.equal(t.link.status().state, "on");
});

test("42501 from touch_keryx_device (disconnected in the GERAR): precisa de você, the bell once, and no loop", async () => {
    const t = make({
        link: [LINKED()],
        touch_keryx_device: [{ status: 403, body: { code: "42501", message: "Dispositivo KERYX não autorizado" } }],
    });
    await t.link.ops.link({ code: "K7M-4QX" });
    await t.timers.fire();
    const s = t.link.status();
    assert.equal(s.state, "needs");
    assert.equal(s.needs.reason, "revoked");
    assert.equal(t.bell.length, 1);
    assert.equal(t.bell[0].action, "settings:conexoes");
    assert.equal(t.timers.next(), undefined, "nothing scheduled: no loop");
    const asked = t.g.calls.length;
    await t.link.resume();
    await t.link.start();
    assert.equal(t.g.calls.length, asked, "waking up or a restart asks nothing");
    assert.equal(t.bell.length, 1, "the bell says it once");
});

test("invalid_grant (the session ended): precisa de você too, kept across a restart", async () => {
    const t = make({
        link: [LINKED(1_700_000_010)],
        refresh: [{ status: 400, body: { error: "invalid_grant", error_description: "Invalid Refresh Token: Refresh Token Not Found" } }],
    });
    await t.link.ops.link({ code: "K7M-4QX" });
    t.tick(60_000);
    await t.timers.fire();
    assert.equal(t.link.status().state, "needs");
    assert.equal(t.link.status().needs.reason, "session");
    // A new start on the same settings: still needs, asks nothing.
    const again = make({}, { settings: t.settings, protect: t.protect });
    assert.equal(again.link.status().state, "needs");
    await again.link.start();
    assert.equal(again.g.calls.length, 0);
    assert.equal(refusedRefresh(400, { error_code: "refresh_token_already_used" }), true);
    assert.equal(refusedRefresh(500, { error: "invalid_grant" }), false, "a server error is not a refusal");
});

test("the GERAR unreachable: offline, tried again on the backoff, and back on when it answers", async () => {
    const t = make({
        link: [LINKED()],
        touch_keryx_device: ["network", { status: 500, body: { message: "boom" } }, { status: 200, body: "2026-11-18T19:05:00Z" }],
    });
    await t.link.ops.link({ code: "K7M-4QX" });
    await t.timers.fire();
    assert.equal(t.link.status().state, "offline");
    assert.equal(t.timers.next().ms, RETRY_MS[0]);
    await t.timers.fire();
    assert.equal(t.link.status().state, "offline");
    assert.equal(t.timers.next().ms, RETRY_MS[1], "the wait grows");
    await t.timers.fire();
    assert.equal(t.link.status().state, "on");
    assert.equal(t.timers.next().ms, TOUCH_MS);
    assert.equal(t.bell.length, 0, "being offline is not precisa de você");
});

test("a new code after precisa de você connects again and clears the bell", async () => {
    const t = make({
        link: [LINKED(), { status: 200, body: { ok: true, device_id: "dev-2", device_name: "PC do som", access_token: jwt(2e9), refresh_token: "r9" } }],
        touch_keryx_device: [{ status: 403, body: { code: "42501" } }],
    });
    await t.link.ops.link({ code: "K7M-4QX" });
    await t.timers.fire();
    assert.equal(t.link.status().state, "needs");
    const s = await t.link.ops.link({ code: "ABC-DEF" });
    assert.equal(s.state, "on");
    assert.equal(s.device.id, "dev-2");
    assert.equal(s.needs, null);
    assert.ok(t.gone.includes("gerar"));
    assert.equal(t.settings.data.gerar.needs, undefined);
});

test("Desconectar forgets here; Receber can be turned off", async () => {
    const t = make({ link: [LINKED()] });
    await t.link.ops.link({ code: "K7M-4QX" });
    assert.equal(t.link.ops.setReceive({ on: false }).receive, false);
    const s = t.link.ops.forget();
    assert.equal(s.state, "off");
    assert.equal(s.device, null);
    assert.equal(t.settings.data.gerar, undefined);
    assert.equal(t.timers.next(), undefined);
    assert.throws(() => t.link.ops.setReceive({ on: true }), /Conecte/);
});

test("a new code keeps what waits to go back (the outbox); the count is in the status", async () => {
    const t = make({ link: [LINKED(), { status: 200, body: { ok: true, device_id: "dev-2", device_name: "PC do som", access_token: jwt(2e9), refresh_token: "r9" } }] });
    await t.link.ops.link({ code: "K7M-4QX" });
    t.settings.data.gerar.outbox = [{ type: "chat", eventId: "ev", clientMessageId: "c", text: "oi" }];
    t.link.setPending(() => t.settings.data.gerar.outbox.length);
    assert.equal(t.link.status().pending, 1);
    await t.link.ops.link({ code: "ABC-DEF" });
    assert.equal(t.settings.data.gerar.outbox.length, 1);
    assert.equal(t.settings.data.gerar.device.id, "dev-2");
});

test("a listener that answers each status by asking for another never loops (the 18/11 hang)", async () => {
    const settings = memorySettings();
    const g = fakeGerar({ link: [LINKED()], touch_keryx_device: [{ status: 200, body: "2026-11-18T09:31:30Z" }] });
    let told = 0;
    let link = null;
    // main.cjs's wiring of wave 3: every status asks the outbox to flush,
    // and the flush ends by saying the status changed.
    const onStatus = () => { told += 1; if (told < 100) Promise.resolve().then(() => link.changed()); };
    link = createGerarLink({ settings, protect: protection(), config: CONFIG, fetchImpl: g.fetchImpl, timers: manualTimers(), notify: () => {}, dismiss: () => {}, log: () => {}, onStatus });
    await link.ops.link({ code: "K7M-4QX" });
    for (let i = 0; i < 50; i += 1) await Promise.resolve();
    assert.ok(told <= 3, `told ${told} times: a status nobody changed is not told again`);
    link.ops.setReceive({ on: false });
    for (let i = 0; i < 50; i += 1) await Promise.resolve();
    assert.ok(told <= 4, "a real change is told once");
});

test("this PC's clock is measured against the GERAR's (the Date of its answers): only a real difference counts (DEZ-324)", async () => {
    let off = 180_000;
    const t = make({
        link: [{ ...LINKED(), date: () => new Date(t.clock() + off).toUTCString() }],
        touch_keryx_device: [{ status: 200, body: "x", date: () => new Date(t.clock() + off).toUTCString() }],
    });
    assert.equal(t.link.skew(), 0);
    await t.link.ops.link({ code: "K7M-4QX" });
    assert.ok(Math.abs(t.link.skew() - 180_000) <= 1000, `${t.link.skew()}: this PC is 3 min slow`);
    const first = t.link.skew();
    off += 3000;
    await t.link.ops.check();
    assert.equal(t.link.skew(), first, "a few seconds are the network's, never a new measure");
    off = -240_000;
    await t.link.ops.check();
    assert.ok(Math.abs(t.link.skew() + 240_000) <= 1000);
    off = 1000;
    await t.link.ops.check();
    assert.equal(t.link.skew(), 0, "somebody set the clock right");
});

test("an answer without a Date, or one that took long, changes nothing", async () => {
    const t = make({ link: [LINKED()], touch_keryx_device: [{ status: 200, body: "x", date: () => { const d = new Date(t.clock() + 2000).toUTCString(); t.tick(18_000); return d; } }] });
    await t.link.ops.link({ code: "K7M-4QX" });
    assert.equal(t.link.skew(), 0);
    await t.link.ops.check();
    assert.equal(t.link.skew(), 0, "a slow answer says little about the clock");
});

test("Desconectar tells the queue while the session is still there; a listener that fails holds nothing", async () => {
    const t = make({ link: [LINKED()] });
    await t.link.ops.link({ code: "K7M-4QX" });
    let had = null;
    t.link.setLeaving(() => { had = t.settings.data.gerar.device.id; throw new Error("store fechado"); });
    assert.equal(t.link.ops.forget().state, "off");
    assert.equal(had, "dev-1");
    assert.equal(t.settings.data.gerar, undefined);
});

// An answer that comes when `open()` is called.
const gate = () => { let open; const wait = new Promise((r) => { open = r; }); return { wait, open }; };
const turn = () => new Promise((r) => setTimeout(r, 5));

test("Desconectar while a renewal is on its way: the old session never comes back (DEZ-079)", async () => {
    const g = gate();
    const t = make({
        link: [LINKED(1_700_000_010)],
        refresh: [{ status: 200, wait: g.wait, body: { access_token: jwt(2e9), refresh_token: "r2" } }],
        touch_keryx_device: [{ status: 200, body: "2026-11-18T19:00:00Z" }],
    });
    await t.link.ops.link({ code: "K7M-4QX" });
    t.tick(60_000);
    const beat = t.timers.fire();
    await turn();
    t.link.ops.forget();
    g.open();
    await beat;
    assert.equal(t.settings.data.gerar, undefined);
    assert.equal(t.link.status().state, "off");
    assert.equal(t.timers.next(), undefined, "no heartbeat left");
    assert.deepEqual(t.g.calls.map((c) => c.kind), ["link", "refresh"], "nothing more is asked");
});

test("Desconectar while the touch is on its way: whatever it answers changes nothing", async () => {
    for (const answer of [{ status: 200, body: "2026-11-18T19:00:00Z" }, { status: 403, body: { code: "42501" } }, { status: 500, body: null }]) {
        const g = gate();
        const t = make({ link: [LINKED()], touch_keryx_device: [{ ...answer, wait: g.wait }] });
        await t.link.ops.link({ code: "K7M-4QX" });
        const beat = t.timers.fire();
        await turn();
        t.link.ops.forget();
        g.open();
        await beat;
        assert.equal(t.settings.data.gerar, undefined, `${answer.status}`);
        assert.equal(t.link.status().state, "off");
        assert.equal(t.timers.next(), undefined);
        assert.equal(t.bell.length, 0);
    }
});

test("a search still running after Desconectar asks for a token: refused quietly, never precisa de você", async () => {
    const t = make({ link: [LINKED()] });
    await t.link.ops.link({ code: "K7M-4QX" });
    t.link.ops.forget();
    await assert.rejects(t.link.rest("GET", "event_live_requests?select=*"), (err) => err.code === "needs");
    assert.equal(t.link.status().state, "off");
    assert.equal(t.settings.data.gerar, undefined);
    assert.equal(t.bell.length, 0);
    assert.equal(t.g.calls.length, 1);
});

test("a new code while the old session renews: the new one is kept, and the old refusal is not its own", async () => {
    for (const answer of [{ status: 200, body: { access_token: jwt(2e9), refresh_token: "r-old" } }, { status: 400, body: { error: "invalid_grant" } }]) {
        const g = gate();
        const t = make({
            link: [LINKED(1_700_000_010), { status: 200, body: { ok: true, device_id: "dev-2", device_name: "PC do som", access_token: jwt(2e9), refresh_token: "r-new" } }],
            refresh: [{ ...answer, wait: g.wait }],
            touch_keryx_device: [{ status: 200, body: "2026-11-18T19:00:00Z" }],
        });
        await t.link.ops.link({ code: "K7M-4QX" });
        t.tick(60_000);
        const beat = t.timers.fire();
        await turn();
        await t.link.ops.link({ code: "ABC-DEF" });
        g.open();
        await beat;
        const s = t.link.status();
        assert.equal(s.state, "on");
        assert.equal(s.device.id, "dev-2");
        assert.equal(t.protect.open(t.settings.data.gerar.refresh), "r-new");
        assert.equal(await t.link.token(), jwt(2e9));
        assert.equal(t.bell.length, 0);
        assert.equal([...t.timers.pending.values()].filter((p) => p.ms !== 20000).length, 1, "one heartbeat");
    }
});

test("a code asked and Desconectar before its answer: nothing connects behind the operator's back", async () => {
    const g = gate();
    const t = make({ link: [{ ...LINKED(), wait: g.wait }] });
    const linking = t.link.ops.link({ code: "K7M-4QX" });
    await turn();
    t.link.ops.forget();
    g.open();
    await assert.rejects(linking);
    assert.equal(t.settings.data.gerar, undefined);
    assert.equal(t.link.status().state, "off");
});

test("a session left without its computer by an older version is cleaned at the start", async () => {
    const settings = memorySettings();
    settings.data.gerar = { refresh: protection().seal("r1"), lastSeen: "2026-11-18T19:00:00Z" };
    const t = make({}, { settings });
    assert.equal(t.link.status().state, "off");
    assert.equal(settings.data.gerar, undefined);
    await t.link.start();
    assert.equal(t.g.calls.length, 0);
});

test("that cleaning, with a disk that refuses settings.json, never stops KERYX from opening", (t) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "keryx-gerar-link-"));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    const file = path.join(dir, "settings.json");
    fs.writeFileSync(file, JSON.stringify({ gerar: { refresh: protection().seal("r1") } }));
    fs.mkdirSync(`${file}.tmp`); // every write fails
    const settings = createSettings(file, () => {}, { waits: [], readWaits: [], retryMs: [60_000] });
    assert.throws(() => settings.set("other", 1), "the disk does refuse");
    const made = make({}, { settings });
    settings.flush();
    assert.equal(made.link.status().state, "off");
});

test("a new code keeps where the chat was and the files still to come (DEZ-080); after Desconectar nothing is kept", async () => {
    const answers = () => [LINKED(), { status: 200, body: { ok: true, device_id: "dev-2", device_name: "PC do som", access_token: jwt(2e9), refresh_token: "r9" } }];
    const extra = { msgCursor: "2026-11-23T19:03:00Z", files: [{ requestId: "r1", done: [] }], filesAgain: true, library: { sig: "x", count: 3 }, needs: { reason: "revoked" }, noticed: true };
    const t = make({ link: answers() });
    await t.link.ops.link({ code: "K7M-4QX" });
    Object.assign(t.settings.data.gerar, extra);
    await t.link.ops.link({ code: "ABC-DEF" });
    const c = t.settings.data.gerar;
    assert.equal(c.msgCursor, extra.msgCursor);
    assert.deepEqual(c.files, extra.files);
    assert.equal(c.filesAgain, true);
    assert.equal(c.library, undefined, "the library is published again");
    assert.equal(c.needs, undefined);
    assert.equal(c.noticed, undefined);
    const u = make({ link: answers() });
    await u.link.ops.link({ code: "K7M-4QX" });
    Object.assign(u.settings.data.gerar, extra);
    u.link.ops.forget();
    await u.link.ops.link({ code: "ABC-DEF" });
    assert.equal(u.settings.data.gerar.msgCursor, undefined);
    assert.equal(u.settings.data.gerar.files, undefined);
});

test("Buscar agora asks for the pedidos and the chat too, once the GERAR answered (DEZ-083)", async () => {
    const t = make({ link: [LINKED()], touch_keryx_device: [{ status: 200, body: "x" }, "network"] });
    let asked = 0;
    t.link.setCatchUp(async () => { asked += 1; throw new Error("busca"); });
    await t.link.ops.link({ code: "K7M-4QX" });
    assert.equal((await t.link.ops.check()).state, "on");
    assert.equal(asked, 1);
    assert.equal((await t.link.ops.check()).state, "offline");
    assert.equal(asked, 1, "unreachable: nothing to ask");
});

test("a PC with the clock slow never uses a token the GERAR already ended (a download has no second try)", async () => {
    const start = 1_700_000_000_000;
    const t = make({
        link: [{ ...LINKED(start / 1000 + 180 + 3600), date: () => new Date(t.clock() + 180_000).toUTCString() }],
        refresh: [{ status: 200, date: () => new Date(t.clock() + 180_000).toUTCString(), body: { access_token: jwt(2e9), refresh_token: "r2" } }],
    });
    await t.link.ops.link({ code: "K7M-4QX" });
    t.tick(50 * 60_000);
    assert.equal(await t.link.token(), jwt(start / 1000 + 180 + 3600), "ten minutes left there: still good");
    t.tick(10 * 60_000 + 30_000); // ended there 30 s ago; by this PC's own clock it has 2 min 30 s more
    assert.equal(await t.link.token(), jwt(2e9));
    assert.deepEqual(t.g.calls.map((c) => c.kind), ["link", "refresh"]);
});

test("a disk that refuses settings.json never costs the session: renewed, on, and precisa de você said once (EXT-002)", async () => {
    const t = make({
        link: [LINKED(1_700_000_100)],
        refresh: [{ status: 200, body: { access_token: jwt(2e9), refresh_token: "r2", expires_in: 3600 } }],
        touch_keryx_device: [{ status: 200, body: "2026-11-18T19:00:00Z" }, { status: 403, body: { code: "42501", message: "Dispositivo KERYX não autorizado" } }],
    });
    await t.link.ops.link({ code: "K7M-4QX" });
    t.settings.refuses = true;
    t.tick(200_000);
    await t.timers.fire();
    assert.deepEqual(t.g.calls.map((c) => c.kind), ["link", "refresh", "touch_keryx_device"]);
    assert.equal(t.link.status().state, "on");
    assert.equal(t.link.status().lastSeen, "2026-11-18T19:00:00Z");
    assert.equal(t.protect.open(t.settings.data.gerar.refresh), "r2");
    await t.timers.fire();
    assert.equal(t.link.status().state, "needs");
    assert.equal(t.bell.length, 1);
    assert.equal(t.settings.data.gerar.noticed, true);
});

test("the code is spent once the GERAR takes it: a disk that refuses the session still connects, and says it (EXT-002)", async () => {
    const t = make({ link: [LINKED()] });
    t.settings.refuses = true;
    await assert.rejects(t.link.ops.link({ code: "K7M-4QX" }), /EPERM/);
    const s = t.link.status();
    assert.equal(s.state, "on");
    assert.equal(s.device.name, "PC do som");
    assert.equal(t.timers.next().ms, TOUCH_MS);
});

test("the settings file read only as the code is taken: connected over what it held, with nothing to try again (EXT-002)", async () => {
    const t = make({ link: [LINKED()] });
    // As settings.cjs: the first save reads the file, whose values win, and says so.
    const { set } = t.settings;
    t.settings.set = (k) => {
        t.settings.set = set;
        t.settings.data[k] = { device: { id: "old", name: "PC antigo" }, refresh: "old", needs: "revoked", msgCursor: "2026-11-18T18:00:00Z" };
        throw Object.assign(new Error("Os ajustes deste computador só foram lidos agora. Confira e tente de novo."), { status: 503 });
    };
    const s = await t.link.ops.link({ code: "K7M-4QX" });
    assert.deepEqual([s.state, s.device.name], ["on", "PC do som"]);
    assert.equal(t.settings.data.gerar.msgCursor, "2026-11-18T18:00:00Z", "where the chat was read up to stays");
    assert.equal(t.settings.data.gerar.needs, undefined);
});

test("Desconectar and Receber, with a disk that refuses them: done here, then the error (EXT-002)", async () => {
    const t = make({ link: [LINKED()] });
    await t.link.ops.link({ code: "K7M-4QX" });
    t.settings.refuses = true;
    const told = [];
    const heard = createGerarLink({ settings: t.settings, protect: t.protect, config: CONFIG, fetchImpl: t.g.fetchImpl, timers: t.timers, log: () => {}, onStatus: (s) => told.push([s.state, s.receive]) });
    assert.throws(() => heard.ops.setReceive({ on: false }), /EPERM/);
    assert.deepEqual(told.at(-1), ["offline", false], "the search for pedidos hears it, and stops");
    assert.throws(() => heard.ops.forget(), /EPERM/);
    assert.equal(heard.status().state, "off");
    assert.equal(heard.status().device, null);
    assert.equal(told.at(-1)[0], "off");
});

test("a Storage call: as the device, the bytes as they are; its refusal in its words; an expired token renews once", async () => {
    const seen = [];
    let answers = [];
    let refreshes = 0;
    const settings = memorySettings();
    const protect = protection();
    settings.keep("gerar", { device: { id: "dev-1", name: "PC" }, refresh: protect.seal("r1"), receive: true });
    const timers = manualTimers();
    const link = createGerarLink({ settings, protect, config: CONFIG, timers, log: () => {}, now: () => 1_700_000_000_000, fetchImpl: async (url, init) => {
        if (url.includes("/auth/v1/token")) { refreshes += 1; return { status: 200, json: async () => ({ access_token: jwt(2e9), refresh_token: `r${refreshes + 1}` }) }; }
        seen.push({ url, method: init.method, type: init.headers["Content-Type"], body: init.body });
        const a = answers.shift();
        if (a === "network") throw new TypeError("fetch failed");
        return { status: a.status, json: async () => a.body };
    } });
    const bytes = Buffer.from("capa");
    answers = [{ status: 200, body: { Key: "x" } }];
    await link.storage("POST", "object/keryx-covers/a.jpg", { bytes, type: "image/jpeg" });
    assert.deepEqual(seen[0], { url: "https://gerar.example/storage/v1/object/keryx-covers/a.jpg", method: "POST", type: "image/jpeg", body: bytes });
    answers = [{ status: 400, body: { statusCode: "409", error: "Duplicate", message: "The resource already exists" } }];
    await assert.rejects(link.storage("POST", "object/keryx-covers/a.jpg", { bytes, type: "image/jpeg" }), (e) => e.status === 400 && /already exists/.test(e.message));
    answers = [{ status: 400, body: { error: "Unauthorized", message: "jwt expired" } }, { status: 200, body: [] }];
    assert.deepEqual(await link.storage("POST", "object/list/keryx-covers", { json: { prefix: "" } }), []);
    assert.equal(refreshes, 2);
    assert.equal(seen.at(-1).body, "{\"prefix\":\"\"}");
    answers = ["network"];
    await assert.rejects(link.storage("DELETE", "object/keryx-covers", { json: { prefixes: ["a"] } }), (e) => e.code === "offline");
});

// ---- Who the GERAR takes for the desk (2026-12-30) ----
// A GERAR that keeps this computer's row: touch_keryx_device moves
// last_seen_at ("Mesa conectada" for 5 minutes there), a read moves nothing,
// and to a revoked device every table answers 200 with nothing in it.
function deskGerar({ clock, row = { id: "dev-1", revoked_at: null, last_seen_at: null } }) {
    const g = { row, down: false, odd: null, calls: [], events: [{ id: "ev-1", title: "Culto", date: "2026-12-30T18:00:00Z", start_time: "19:00:00", end_time: null, status: "published" }], sent: [] };
    const out = () => !g.row || Boolean(g.row.revoked_at);
    const no = { status: 403, body: { code: "42501", message: "Dispositivo KERYX não autorizado" } };
    g.fetchImpl = async (url, init = {}) => {
        const path = url.replace(CONFIG.url, "");
        g.calls.push(`${init.method} ${path.split("?")[0]}`);
        if (g.down) throw new TypeError("fetch failed");
        const answer = () => {
            if (path === "/functions/v1/keryx-link") return LINKED();
            if (path.startsWith("/auth/")) return { status: 200, body: { access_token: jwt(2e9), refresh_token: "r2" } };
            if (path.endsWith("/rpc/touch_keryx_device")) { if (out()) return no; g.row.last_seen_at = new Date(clock()).toISOString(); return { status: 200, body: g.row.last_seen_at }; }
            if (path === "/rest/v1/keryx_devices?select=id,revoked_at") return g.odd || { status: 200, body: g.row ? [{ id: g.row.id, revoked_at: g.row.revoked_at }] : [] };
            if (path.startsWith("/rest/v1/events?")) return { status: 200, body: out() ? [] : g.events };
            if (path.startsWith("/rest/v1/app_settings?")) return { status: 200, body: [{ church_timezone: "Europe/Luxembourg" }] };
            if (path.endsWith("/rpc/send_event_live_message")) { if (out() || !g.events.some((e) => e.id === JSON.parse(init.body)._event_id)) return no; g.sent.push(JSON.parse(init.body)._text); return { status: 200, body: { id: "gm-1" } }; }
            throw new Error(`unexpected ${path}`);
        };
        const a = answer();
        return { status: a.status, json: async () => a.body };
    };
    return g;
}

// This computer as main.cjs wires it: the link, the queue and the cultos.
function computer({ receive = true, outbox = [], state = {} } = {}) {
    let at = Date.parse("2026-12-30T17:00:00Z");
    const clock = () => at;
    const settings = memorySettings();
    const protect = protection();
    settings.keep("gerar", { device: { id: "dev-1", name: "PC da secretaria" }, refresh: protect.seal("r1"), receive, linkedAt: "2026-12-01T10:00:00Z", outbox, ...state });
    const gerar = deskGerar({ clock });
    const timers = manualTimers();
    const bell = [];
    let queue = null;
    let cultos = null;
    let wasOn = false;
    const link = createGerarLink({
        settings, protect, config: CONFIG, fetchImpl: gerar.fetchImpl, timers, notify: (n) => bell.push(n), dismiss: () => {}, log: () => {}, now: clock,
        onStatus: (s) => { cultos?.follow(); if (queue && s.state === "on" && !wasOn) queue.flush(); wasOn = s.state === "on"; },
    });
    queue = createGerarOutbox({ link, settings, log: () => {}, timers: { setTimeout: () => 1, clearTimeout: () => {} } });
    cultos = createGerarCultos({ link, settings, log: () => {}, now: clock, timers: { setInterval: () => 1, clearInterval: () => {} } });
    link.setPending(() => queue.pending());
    return { link, queue, cultos, gerar, settings, timers, bell, tick: (ms) => { at += ms; }, touches: () => gerar.calls.filter((c) => c.endsWith("touch_keryx_device")).length };
}

test("Receber off, KERYX opened again: on, the reply that waited goes, the cultos are read, a disconnection is noticed, and it never looks like the desk", async () => {
    const t = computer({ receive: false, outbox: [{ type: "chat", eventId: "ev-1", clientMessageId: "c-1", text: "Já subo", rowId: "", id: "q1" }] });
    assert.equal(t.link.status().state, "offline");
    await t.link.start();
    await turn();
    const s = t.link.status();
    assert.deepEqual([s.state, s.receive, s.pending, s.lastSeen], ["on", false, 0, "2026-12-30T17:00:00.000Z"]);
    assert.deepEqual(t.gerar.sent, ["Já subo"]);
    assert.deepEqual(s.cultos.list.map((e) => e.id), ["ev-1"]);
    assert.equal(t.timers.next().ms, TOUCH_MS, "the heartbeat goes on");
    await t.timers.fire();
    await t.link.resume();
    await t.link.ops.check();
    await turn();
    assert.equal(t.gerar.row.last_seen_at, null, "the GERAR never says Mesa conectada for it");
    assert.equal(t.touches(), 0);
    // An administrator disconnects it there: the next beat finds out.
    t.gerar.row.revoked_at = "2026-12-30T17:10:00Z";
    await t.timers.fire();
    assert.deepEqual([t.link.status().state, t.link.status().needs.reason, t.bell.length], ["needs", "revoked", 1]);
    assert.equal(t.timers.next(), undefined, "and nothing is asked again");
});

test("the row gone from the GERAR is precisa de você too; no contact, or an answer that is no list, never is", async () => {
    const gone = computer({ receive: false });
    gone.gerar.row = null;
    await gone.link.start();
    assert.equal(gone.link.status().needs.reason, "revoked");
    for (const odd of [{ status: 200, body: null }, { status: 200, body: { message: "Entre no Wi-Fi" } }, { status: 500, body: null }, "down"]) {
        const t = computer({ receive: false });
        if (odd === "down") t.gerar.down = true;
        else t.gerar.odd = odd;
        await t.link.start();
        assert.deepEqual([t.link.status().state, t.link.status().error, t.bell.length], ["offline", "unreachable", 0]);
        assert.equal(t.timers.next().ms, RETRY_MS[0]);
        await assert.rejects(t.link.stillLinked(), (err) => err.code === "offline" || err.status === 500);
        t.gerar.down = false;
        t.gerar.odd = null;
        await t.timers.fire();
        assert.equal(t.link.status().state, "on");
    }
});

test("Receber turned on is the desk at once; off again, the next beat only asks; the desk renews inside the GERAR's 5 minutes", async () => {
    const t = computer({ receive: false });
    await t.link.start();
    t.link.ops.setReceive({ on: true });
    await turn();
    assert.equal(t.touches(), 1, "not at the next beat");
    assert.equal(t.gerar.row.last_seen_at, "2026-12-30T17:00:00.000Z");
    assert.equal([...t.timers.pending.values()].filter((p) => p.ms !== 20000).length, 1, "one heartbeat");
    assert.equal(TOUCH_MS, 4 * 60 * 1000, "never the whole 5 minutes, or Mesa conectada blinks");
    t.tick(TOUCH_MS);
    await t.timers.fire();
    assert.equal(t.touches(), 2);
    t.link.ops.setReceive({ on: false });
    t.tick(TOUCH_MS);
    await t.timers.fire();
    assert.deepEqual([t.touches(), t.link.status().state, t.gerar.row.last_seen_at], [2, "on", "2026-12-30T17:04:00.000Z"]);
    // The disk refused it: this computer is the desk all the same (EXT-002).
    t.settings.refuses = true;
    assert.throws(() => t.link.ops.setReceive({ on: true }), /EPERM/);
    await turn();
    assert.equal(t.touches(), 3);
});

test("Receber turned on where the GERAR asks for a new code asks nothing", async () => {
    const t = computer({ receive: false, state: { needs: { reason: "revoked" }, noticed: true } });
    t.link.ops.setReceive({ on: true });
    await turn();
    assert.deepEqual(t.gerar.calls, []);
});

// Another call hears the refusal first (the library, a reply, the pedidos), with
// the touch still on its way: a late failure read "Sem contato" for the day, a
// late good answer "on", both with the saved needs that asks nothing again.
test("precisa de você holds whatever a heartbeat still on its way answers", async () => {
    const seen = "2026-11-18T19:00:00Z";
    const answers = { "no network": { fails: true }, "server error": { status: 500, body: null }, "a good answer": { status: 200, body: seen }, "refused too": { status: 403, body: { code: "42501" } } };
    for (const [name, answer] of Object.entries(answers)) {
        const g = gate();
        const late = { wait: g.wait }; // what it answers is only known once the gate opens
        const says = { link: [LINKED()], touch_keryx_device: [late], upsert_keryx_library: [{ status: 403, body: { code: "42501" } }] };
        const t = make(says);
        await t.link.ops.link({ code: "K7M-4QX" });
        t.link.ops.setReceive({ on: false });
        const gone = t.gone.length;
        t.link.ops.setReceive({ on: true });
        await turn();
        await assert.rejects(t.link.rpc("upsert_keryx_library"), (err) => err.pg === "42501");
        t.link.refused("revoked");
        assert.equal(t.link.status().state, "needs");
        Object.assign(late, answer);
        g.open();
        await turn();
        const s = t.link.status();
        assert.deepEqual([s.state, s.needs?.reason, s.error], ["needs", "revoked", null], name);
        assert.deepEqual([t.timers.next(), t.bell.length, t.gone.length - gone], [undefined, 1, 0], `${name}: nothing asked again, and the bell stays`);
        // A new code is the way back, as always.
        says.touch_keryx_device = [{ status: 200, body: seen }];
        await t.link.ops.link({ code: "K7M-4QX" });
        await t.timers.fire();
        assert.deepEqual([t.link.status().state, t.link.status().needs], ["on", null], name);
    }
});

test("a heartbeat from before precisa de você, failing while a new code is traded, does not say there is no contact", async () => {
    const [touch, code] = [gate(), gate()];
    const says = { link: [LINKED()], touch_keryx_device: [{ wait: touch.wait, fails: true }] };
    const t = make(says);
    await t.link.ops.link({ code: "K7M-4QX" });
    t.link.resume();
    await turn();
    t.link.refused("revoked");
    says.link = [{ status: 401, wait: code.wait, body: null }];
    const trading = t.link.ops.link({ code: "K7M-4QX" });
    touch.open();
    await turn();
    assert.deepEqual([t.link.status().state, t.link.status().error, t.timers.next()], ["connecting", null, undefined]);
    code.open();
    await assert.rejects(trading, (err) => err.code === "invalid");
    assert.equal(t.link.status().state, "needs");
});

test("stillLinked: its own row, not revoked; Desconectar meanwhile is no answer", async () => {
    const t = computer();
    await t.link.start();
    const touched = t.touches();
    assert.equal(await t.link.stillLinked(), true);
    t.gerar.row.id = "dev-2";
    assert.equal(await t.link.stillLinked(), false, "another computer's row says nothing of this one");
    t.gerar.row = { id: "dev-1", revoked_at: "2026-12-30T17:01:00Z" };
    assert.equal(await t.link.stillLinked(), false);
    assert.equal(t.touches(), touched);
    const asking = t.link.stillLinked();
    t.link.ops.forget();
    await assert.rejects(asking, (err) => err.code === "offline" || err.code === "needs");
    assert.deepEqual([t.link.status().state, t.settings.data.gerar], ["off", undefined]);
    await assert.rejects(t.link.stillLinked(), (err) => err.code === "needs");
});

test("a reply to a culto deleted in the GERAR is dropped, and asking whether this computer is still in is no touch", async () => {
    const t = computer({ receive: false, outbox: [{ type: "chat", eventId: "ev-gone", clientMessageId: "c-1", text: "Já subo", rowId: "", id: "q1" }] });
    await t.link.start();
    await turn();
    assert.deepEqual([t.link.status().state, t.link.status().pending, t.gerar.sent, t.touches(), t.bell.length], ["on", 0, [], 0, 0]);
});
