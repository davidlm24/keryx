const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { createStore } = require("./db/store.cjs");
const schema = require("./db/schema.json");
const { createLanServer, lanAddresses, safeNext, remoteCommand, roleAllows, relayRole, remoteReply, remoteTimeout, remoteReads, createRemoteGate, createCodeBudget, writeFrame, lanHost, SCREEN_ENTITIES, REMOTE_ACTIONS } = require("./lan.cjs");
const PROTOCOL = require("../shared/remoteProtocol.json");
const { createLive, loadLiveRules } = require("./live.cjs");
const { createDevices, hashOf } = require("./phoneDevices.cjs");

async function fixture(config = { pin: "", secret: "s3cret" }, { onRemote = null, heartbeatMs, pairing = false, diskRefuses = false, onClients, now, onWrongCodes } = {}) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "keryx-lan-"));
    const dist = path.join(root, "dist");
    fs.mkdirSync(path.join(dist, "assets"), { recursive: true });
    fs.writeFileSync(path.join(dist, "index.html"), "<!doctype html><html><head><title>KERYX</title></head><body></body></html>");
    fs.writeFileSync(path.join(dist, "assets", "app.js"), "console.log(1)");
    fs.mkdirSync(path.join(dist, "icons"));
    fs.writeFileSync(path.join(dist, "icons", "keryx-512.png"), Buffer.alloc(8));
    fs.writeFileSync(path.join(dist, "remote.webmanifest"), JSON.stringify({
        name: "KERYX · Controle remoto", short_name: "KERYX", start_url: "/Remote", display: "standalone",
        icons: [{ src: "/icons/keryx-512.png", sizes: "512x512", type: "image/png" }],
    }));
    const media = path.join(root, "media");
    fs.mkdirSync(media);
    fs.writeFileSync(path.join(media, "a.png"), Buffer.alloc(1000, 1));
    fs.writeFileSync(path.join(root, "secret.txt"), "nope");
    const store = createStore({ file: ":memory:", schema, log: () => {} });
    const cfg = { ...config };
    // Phones paired by QR (phoneDevices.cjs), kept in cfg as network.cjs keeps them.
    const devices = pairing ? createDevices({ load: () => cfg.devices || [], save: (rows) => { if (diskRefuses) throw Object.assign(new Error("ENOSPC: no space left on device"), { code: "ENOSPC" }); cfg.devices = rows; }, loadInvites: () => cfg.invites || [], saveInvites: (rows) => { cfg.invites = rows; } }) : null;
    const live = createLive({ file: path.join(root, "live.json"), rules: await loadLiveRules(), log: () => {} });
    const lan = createLanServer({ distDir: dist, mediaDir: media, bundledDir: null, store, live, getConfig: () => cfg, devices, onRemote, heartbeatMs, onClients, now, onWrongCodes });
    return { lan, store, live, cfg, devices, media };
}

// Waits for something to happen, never for a time to pass. -> whether it did.
async function until(ok, ms = 2000) {
    const end = Date.now() + ms;
    while (!ok() && Date.now() < end) await new Promise((r) => setTimeout(r, 10));
    return Boolean(ok());
}

// An event stream, kept until its test ends: a Response nobody holds is
// garbage collected, its body cancelled, and the server loses that client.
const held = new Set();
async function listen(t, url, init) {
    const res = await fetch(url, init);
    held.add(res);
    t.after(() => held.delete(res));
    return res;
}

async function started(config, opts) {
    const f = await fixture(config, opts);
    const { port } = await f.lan.start({ port: 0, host: "127.0.0.1" });
    f.base = `http://127.0.0.1:${port}`;
    f.db = (body, headers = { "x-keryx": "1" }) => fetch(`${f.base}/api/db`, {
        method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body),
    });
    return f;
}

const page = (base, p, headers = {}) => fetch(base + p, { redirect: "manual", headers: { accept: "text/html", ...headers } });

test("serves only screen pages and '/', with the network flag injected", async (t) => {
    const f = await started();
    t.after(() => f.lan.stop());
    for (const p of ["/", "/Projection", "/LyricProjection", "/StageView/", "/PastorView", "/CommunicationProjection", "/VideoProjection", "/StreamView"]) {
        const res = await page(f.base, p);
        assert.equal(res.status, 200, p);
        const text = await res.text();
        assert.match(text, /<head><script>window\.keryxLan=true;/, p);
        // A browser too old for the page says so before the app loads (DEZ-450).
        assert.equal(text.includes("Este navegador é antigo demais"), p !== "/StreamView", p);
        assert.equal(text.split("<script").length, text.split("</script>").length, p);
    }
    for (const p of ["/Console", "/Home", "/Settings", "/DeviceView", "/BibleMaterialProjection", "/login"]) {
        const res = await page(f.base, p);
        assert.equal(res.status, 404, `${p} must not be reachable from the network`);
        assert.match(await res.text(), /computador do operador/);
    }
    assert.equal((await page(f.base, "/index.html")).status, 404, "the raw index is not a way around the page list");
});

test("static files: assets yes, nothing outside dist or media", async (t) => {
    const f = await started();
    t.after(() => f.lan.stop());
    assert.equal((await fetch(`${f.base}/assets/app.js`)).status, 200);
    assert.equal((await fetch(`${f.base}/media/a.png`)).status, 200);
    assert.equal((await fetch(`${f.base}/media/missing.png`)).status, 404);
    for (const p of ["/../secret.txt", "/assets/..%2f..%2fsecret.txt", "/media/..%2fsecret.txt", "/media/%2e%2e/secret.txt"]) {
        const res = await fetch(f.base + p);
        assert.notEqual(res.status, 200, p);
    }
    const ranged = await fetch(`${f.base}/media/a.png`, { headers: { Range: "bytes=0-9" } });
    assert.equal(ranged.status, 206);
    assert.equal((await ranged.arrayBuffer()).byteLength, 10);
});

// A phone or a TV that leaves half-way must not keep the file open here, and
// one device must not hold every file KERYX may open (DEZ-057).
test("media: an abandoned file closes; one address gets so many at once, never all of them", async (t) => {
    const f = await started();
    t.after(() => f.lan.stop());
    fs.writeFileSync(path.join(f.media, "clip.mp4"), Buffer.alloc(8 * 1024 * 1024, 7));
    const open = new Set();
    const real = fs.createReadStream;
    t.after(() => { fs.createReadStream = real; });
    fs.createReadStream = (...args) => { const s = real(...args); open.add(s); s.once("close", () => open.delete(s)); return s; };
    const held = [];
    const ask = () => new Promise((resolve, reject) => {
        const req = http.get(`${f.base}/media/clip.mp4`, { agent: false }, (res) => { held.push(req); resolve(res.statusCode); });
        req.on("error", (err) => (held.includes(req) ? undefined : reject(err)));
    });
    for (let i = 0; i < 32; i += 1) assert.equal(await ask(), 200);
    assert.equal(await ask(), 503, "a browser asks for six at a time");
    for (const req of held) req.destroy();
    assert.ok(await until(() => open.size === 0), "every file closed when the device left");
    assert.equal(await ask(), 200, "and it is served again");
    for (const req of held) req.destroy();
});

// A TV that asked for a church font still coming down the sync was told 404 and
// drew Geist until somebody loaded its page again (audit DEZ-277).
test("a church font is a screen's only when its file is here, and the screens hear of it when it comes", async (t) => {
    const f = await started({ pin: "", secret: "s3cret" }, { heartbeatMs: 20 });
    t.after(() => f.lan.stop());
    const font = (title, file) => f.store.call("Media", "create", [{ title, type: "font", category: "font", file_url: `keryx-media://${file}`, font: { family: title } }]);
    fs.writeFileSync(path.join(f.media, "lora.ttf"), "font");
    font("Lora", "lora.ttf");
    const coming = font("Montserrat", "mont.ttf");
    f.store.call("Media", "create", [{ title: "Clipe", type: "video", file_url: "keryx-media://longe.mp4" }]);
    const fonts = async () => (await (await f.db({ entity: "Media", op: "filter", args: [{ category: "font" }] })).json()).data.map((m) => m.title);
    assert.deepEqual(await fonts(), ["Lora"]);
    assert.equal((await (await f.db({ entity: "Media", op: "list", args: [] })).json()).data.length, 2, "only a font waits for its file");
    const res = await listen(t, `${f.base}/api/events?screen=/Projection`);
    let heard = "";
    (async () => { for await (const chunk of res.body) heard += Buffer.from(chunk).toString(); })().catch(() => {});
    assert.ok(await until(() => heard.includes("event: hb")));
    assert.ok(!heard.includes(coming.id), "nothing said while it is not here");
    fs.writeFileSync(path.join(f.media, "mont.ttf"), "font");
    assert.ok(await until(() => heard.includes(coming.id)), "said once it came");
    assert.deepEqual(await fonts(), ["Lora", "Montserrat"]);
    const once = heard.split(coming.id).length;
    await until(() => heard.split("event: hb").length > 6, 500);
    assert.equal(heard.split(coming.id).length, once, "and only once");
});

test("the database is read-only from the network", async (t) => {
    const f = await started();
    t.after(() => f.lan.stop());
    const song = f.store.call("Song", "create", [{ title: "A" }]);
    const device = f.store.call("ProjectionDevice", "create", [{ name: "TV" }]);
    const item = f.store.call("ServiceItem", "create", [{ title: "Hino", serviceId: "s1" }]);

    const listed = await (await f.db({ entity: "ServiceItem", op: "filter", args: [{ serviceId: "s1" }] })).json();
    assert.equal(listed.data[0].title, "Hino");
    const got = await (await f.db({ entity: "ServiceItem", op: "get", args: [item.id] })).json();
    assert.equal(got.data.id, item.id);

    for (const [entity, op, args] of [
        ["ServiceItem", "update", [item.id, { title: "x" }]],
        ["Song", "create", [{ title: "x" }]],
        ["Song", "update", [song.id, { title: "x" }]],
        ["Song", "delete", [song.id]],
        ["User", "update", ["local", { logo_url: "x" }]],
        ["ProjectionDevice", "update", [device.id, { is_online: true }]],
        ["ProjectionDevice", "delete", [device.id]],
        ["Service", "fromGerar", [{ title: "Culto", date: "2026-12-27", gerar: { id: "e1" } }, "2026-12-20T00:00:00Z"]],
        ["VideoSync", "create", [{ video_url: "x" }]],
        ["VideoSync", "update", ["x", { status: "played" }]],
    ]) {
        const res = await f.db({ entity, op, args });
        assert.equal(res.status, 403, `${entity}.${op}`);
    }
    assert.equal(f.store.call("Song", "get", [song.id]).title, "A");
    assert.deepEqual(f.store.call("Service", "list", []), []);

    const missing = await (await f.db({ entity: "ServiceItem", op: "get", args: ["nope"] })).json();
    assert.equal(missing.error.status, 404);
});

// SEC-001: with no PIN (as the church starts) any device on the Wi-Fi is a
// screen, so a screen reads only what its page draws from: never the team's
// names, the children's classes, the chat or the songs.
test("a screen reads only what the screens' pages use, and hears of nothing else", async (t) => {
    const f = await started(undefined, { heartbeatMs: 50 });
    t.after(() => f.lan.stop());
    f.store.call("WorshipTeam", "create", [{ name: "Ana" }]);
    for (const entity of ["OutputPref", "ScreenLayout", "ProjectionTheme", "BackgroundPref", "ServiceItem", "Media"]) assert.equal((await f.db({ entity, op: "list", args: [] })).status, 200, entity);
    assert.equal((await f.db({ entity: "User", op: "get", args: ["me"] })).status, 200);
    for (const entity of ["WorshipTeam", "BibleSchoolClass", "ServiceMessage", "Service", "Song", "SongHistory", "BibleNote", "User", "toString", "__proto__"]) {
        const res = await f.db({ entity, op: "list", args: [] });
        assert.equal(res.status, 403, entity);
        assert.match((await res.json()).error.message, /não lê isso/);
    }
    const events = await listen(t, `${f.base}/api/events?screen=%2FPastorView`);
    f.store.call("WorshipTeam", "create", [{ name: "Segredo da equipe" }]);
    f.store.call("ServiceMessage", "create", [{ serviceId: "s1", kind: "chat", sender: "Ana", text: "Segredo do chat", sentAt: "2026-12-20T22:00:00.000Z" }]);
    f.store.call("Service", "create", [{ title: "Culto", operator_notes: "Segredo da mesa" }]);
    f.store.call("ServiceItem", "create", [{ title: "Próximo hino", serviceId: "s1" }]);
    f.store.call("User", "create", [{ church_name: "Igreja do Teste" }]);
    const text = await framesUntil(events, (x) => x.includes("Igreja do Teste") && x.includes("event: hb"));
    assert.match(text, /Próximo hino/);
    assert.match(text, /Igreja do Teste/);
    assert.doesNotMatch(text, /Segredo/);
});

// Drift: every row a screen's page (and what it imports) reads is in that list.
test("SCREEN_ENTITIES: what the outputs' code reads, and nothing it does not", () => {
    const { OUTPUT_PAGES } = require("../scripts/bundle-budget.cjs");
    const root = path.join(__dirname, "..");
    const find = (from, to) => {
        const base = to.startsWith("@/") ? path.join(root, "src", to.slice(2)) : to.startsWith(".") ? path.resolve(path.dirname(from), to) : null;
        return base && ["", ".js", ".jsx", ".mjs"].map((x) => base + x).find((x) => /\.(m?js|jsx)$/.test(x) && fs.existsSync(x));
    };
    const seen = new Set();
    const queue = [...Object.values(OUTPUT_PAGES), "src/hooks/useFonts.js"].map((x) => path.join(root, x));
    const read = new Set();
    while (queue.length) {
        const file = queue.pop();
        if (!file || seen.has(file)) continue;
        seen.add(file);
        const code = fs.readFileSync(file, "utf8");
        for (const m of code.matchAll(/(?:from\s*|import\s*\(?\s*)["']([^"']+)["']/g)) queue.push(find(file, m[1]));
        for (const m of code.matchAll(/entities\.([A-Z]\w+)(?:\?)?\.(?:list|filter|get)\b/g)) read.add(m[1]);
    }
    assert.ok(seen.size > 100, "the pages' code was walked");
    assert.deepEqual([...read].sort(), [...SCREEN_ENTITIES].sort());
});

test("/api/db needs the custom header, valid JSON and a sane size", async (t) => {
    const f = await started();
    t.after(() => f.lan.stop());
    assert.equal((await f.db({ entity: "Song", op: "list", args: [] }, {})).status, 403, "no x-keryx header: a cross-site form post");
    const bad = await fetch(`${f.base}/api/db`, { method: "POST", headers: { "x-keryx": "1" }, body: "{not json" });
    assert.equal(bad.status, 400);
    const huge = await fetch(`${f.base}/api/db`, { method: "POST", headers: { "x-keryx": "1" }, body: "x".repeat(2 * 1024 * 1024) }).catch(() => ({ status: 413 }));
    assert.equal(huge.status, 413);
    assert.equal((await fetch(`${f.base}/api/db`)).status, 405);
});

test("a screen says which page it shows; unknown pages are not recorded", async (t) => {
    const f = await started();
    t.after(() => f.lan.stop());
    const a = new AbortController();
    const b = new AbortController();
    await listen(t, `${f.base}/api/events?screen=%2FStageView`, { signal: a.signal });
    await listen(t, `${f.base}/api/events?screen=%2FConsole`, { signal: b.signal });
    const seen = f.lan.clients().map((c) => [c.screen, c.label]).sort();
    assert.deepEqual(seen, [["", ""], ["/StageView", "Palco"]]);
    a.abort();
    b.abort();
    assert.ok(await until(() => f.lan.clients().length === 0), "a screen that leaves leaves the list");
});

test("store changes reach /api/events", async (t) => {
    const f = await started();
    t.after(() => f.lan.stop());
    const controller = new AbortController();
    const res = await listen(t, `${f.base}/api/events`, { signal: controller.signal });
    assert.equal(res.headers.get("content-type"), "text/event-stream");
    const reader = res.body.getReader();
    assert.equal(f.lan.clients().length, 1);
    f.store.call("ServiceItem", "create", [{ title: "Grande", serviceId: "s1", order: 2 }]);
    let text = "";
    while (!text.includes("Grande")) text += new TextDecoder().decode((await reader.read()).value);
    const frame = text.split("\n").find((l) => l.startsWith("data: "));
    const change = JSON.parse(frame.slice(6));
    assert.equal(change.entity, "ServiceItem");
    assert.equal(change.type, "create");
    assert.equal(change.data.order, 2);
    controller.abort();
    assert.ok(await until(() => f.lan.clients().length === 0));
});

test("the live state: readable at /api/live, streamed as 'live' events, never writable", async (t) => {
    const f = await started();
    t.after(() => f.lan.stop());
    f.live.call("content.show", { title: "Hino", slides: ["Santo, santo, santo"], style: { background_image: "keryx-media://fundo.png" } });
    const res = await fetch(`${f.base}/api/live`);
    assert.equal(res.status, 200);
    const { data } = await res.json();
    assert.equal(data.rev, f.live.get().rev);
    assert.equal(data.content.slides[0].text, "Santo, santo, santo");
    assert.equal(data.content.style.background_image, "keryx-media://fundo.png", "the screen maps media URLs itself");
    assert.equal(typeof data.serverNow, "number");
    // What was on air before stays on the computer: 9 passages in a row made
    // each frame 104 kB instead of 12 (PERF-004).
    assert.equal("history" in data, false);
    for (const method of ["POST", "PUT", "DELETE"]) {
        const refused = await fetch(`${f.base}/api/live`, { method, headers: { "x-keryx": "1" }, body: method === "DELETE" ? undefined : "{}" });
        assert.equal(refused.status, 405, method);
    }

    const controller = new AbortController();
    const events = await listen(t, `${f.base}/api/events`, { signal: controller.signal });
    const reader = events.body.getReader();
    f.live.call("content.show", { title: "Outro", slides: ["Aleluia"] });
    let text = "";
    while (!text.includes("Aleluia")) text += new TextDecoder().decode((await reader.read()).value);
    const lines = text.split("\n");
    const at = lines.indexOf("event: live");
    assert.ok(at >= 0, "named live event");
    const shown = JSON.parse(lines[at + 1].slice(6));
    assert.equal(shown.rev, data.rev + 1);
    assert.equal("history" in shown, false);
    assert.equal(f.live.get().history.length, 1, "the console keeps it");
    controller.abort();
});

test("with a PIN: pages redirect to the PIN form, APIs say 401, the right PIN sets a cookie", async (t) => {
    const f = await started({ pin: "4321", secret: "s3cret" });
    t.after(() => f.lan.stop());
    const redirect = await page(f.base, "/LyricProjection?ch=1");
    assert.equal(redirect.status, 303);
    assert.equal(redirect.headers.get("location"), "/lan/pin?next=%2FLyricProjection%3Fch%3D1");
    assert.equal((await f.db({ entity: "Media", op: "list", args: [] })).status, 401);
    assert.equal((await listen(t, `${f.base}/api/events`)).status, 401);
    assert.equal((await fetch(`${f.base}/api/live`)).status, 401);
    assert.equal((await fetch(`${f.base}/media/a.png`)).status, 401);

    const form = await (await page(f.base, "/lan/pin?next=%2FStageView")).text();
    assert.match(form, /name="next" value="\/StageView"/);
    assert.match(form, /<title>KERYX</, "nothing wrong yet");
    assert.doesNotMatch(form, /aria-invalid/);

    const post = (pin, next = "/StageView") => fetch(`${f.base}/lan/pin`, {
        method: "POST", redirect: "manual", headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ pin, next }).toString(),
    });
    const wrong = await post("0000");
    assert.equal(wrong.status, 401);
    assert.equal(wrong.headers.get("set-cookie"), null);
    saysItsError(await wrong.text(), "PIN incorreto");

    const right = await post("4321");
    assert.equal(right.status, 303);
    assert.equal(right.headers.get("location"), "/StageView");
    const cookie = right.headers.get("set-cookie").split(";")[0];
    assert.match(right.headers.get("set-cookie"), /HttpOnly/);
    assert.equal((await page(f.base, "/StageView", { cookie })).status, 200);
    assert.equal((await f.db({ entity: "Media", op: "list", args: [] }, { "x-keryx": "1", cookie })).status, 200);

    // Changing the PIN signs every screen out.
    f.cfg.pin = "9999";
    assert.equal((await page(f.base, "/StageView", { cookie })).status, 303);

    // An open redirect through "next" is refused.
    const evil = await post("9999", "//evil.example/x");
    assert.equal(evil.headers.get("location"), "/");
});

test("five wrong PINs lock that address out for a while", async (t) => {
    const f = await started({ pin: "1234", secret: "s" });
    t.after(() => f.lan.stop());
    const post = (pin) => fetch(`${f.base}/lan/pin`, {
        method: "POST", redirect: "manual", headers: { "content-type": "application/x-www-form-urlencoded" }, body: `pin=${pin}`,
    });
    for (let i = 0; i < 5; i++) assert.equal((await post("0000")).status, 401);
    assert.equal((await post("1234")).status, 429, "even the right PIN waits out the lockout");
});

test("stop closes the event streams and frees the port", async (t) => {
    const f = await started();
    const res = await listen(t, `${f.base}/api/events`);
    const reader = res.body.getReader();
    f.lan.stop();
    let done = false;
    while (!done) ({ done } = await reader.read().catch(() => ({ done: true })));
    assert.equal(f.lan.running(), false);
});

// SEC-001: a site on the internet whose name is pointed at this computer (DNS
// rebinding) would read as "the same site"; it always needs a name of its own.
test("only an address or a name of the local network is answered", async (t) => {
    for (const ok of ["192.168.1.20:7701", "127.0.0.1:7701", "10.0.0.5", "localhost:7701", "PC-DA-IGREJA", "pc-da-igreja:7701", "pc.local:7701", "pc.local.", "pc.lan", "pc.home.arpa", "pc.igreja.local:7701", "[::1]:7701", undefined]) assert.equal(lanHost(ok), true, String(ok));
    for (const no of ["evil.example", "evil.example:7701", "192.168.1.20.evil.example", "local.evil.com", "evil.com.", "1.2.3.4.5", "", ".local", "pc..local", "pc.local@evil.com"]) assert.equal(lanHost(no), false, no);
    const f = await started();
    t.after(() => f.lan.stop());
    const ask = (p, host, headers = {}) => new Promise((resolve, reject) => {
        http.get(f.base + p, { headers: { ...headers, host }, agent: false }, (res) => {
            let body = "";
            res.setEncoding("utf8").on("data", (d) => { body += d; }).on("end", () => resolve({ status: res.statusCode, body }));
        }).on("error", reject);
    });
    for (const p of ["/api/live", "/media/a.png", "/assets/app.js", "/lan/pin", "/"]) assert.equal((await ask(p, "evil.example")).status, 421, p);
    assert.match((await ask("/", "evil.example", { accept: "text/html" })).body, /<h1>/);
    assert.equal((await ask("/api/live", new URL(f.base).host)).status, 200);
});

test("lanAddresses: private IPv4 only, home/church Wi-Fi ranges first", () => {
    const list = lanAddresses({
        "vEthernet (WSL)": [{ family: "IPv4", address: "172.24.0.1", internal: false }],
        "Wi-Fi": [{ family: "IPv4", address: "192.168.1.20", internal: false }, { family: "IPv6", address: "fe80::1", internal: false }],
        Loopback: [{ family: "IPv4", address: "127.0.0.1", internal: true }],
        Public: [{ family: "IPv4", address: "8.8.8.8", internal: false }],
        Corp: [{ family: "IPv4", address: "10.0.0.5", internal: false }],
    });
    assert.deepEqual(list.map((a) => a.address), ["192.168.1.20", "10.0.0.5", "172.24.0.1"]);
});

test("safeNext keeps same-site paths only", () => {
    assert.equal(safeNext("/StageView?x=1"), "/StageView?x=1");
    assert.equal(safeNext("//evil.example"), "/");
    assert.equal(safeNext("/\\evil.example"), "/");
    assert.equal(safeNext("https://evil.example"), "/");
    assert.equal(safeNext(null), "/");
});

test("screens() carries the operator name for an output (OutputPref.name)", async () => {
    const f = await fixture();
    f.store.call("OutputPref", "create", [{ screen_path: "/StageView", name: "  Monitor da banda  " }]);
    f.store.call("OutputPref", "create", [{ screen_path: "/PastorView", name: "" }]);
    const named = f.lan.screens();
    assert.equal(named.find((s) => s.path === "/StageView").label, "Monitor da banda");
    assert.equal(named.find((s) => s.path === "/PastorView").label, "Pastor", "an empty name keeps the factory label");
    const broken = f.lan; const real = f.store.call.bind(f.store);
    f.store.call = () => { throw new Error("db quebrou"); };
    assert.equal(broken.screens().find((s) => s.path === "/StageView").label, "Palco", "a store error falls back to the factory labels");
    f.store.call = real;
});

// The controle remoto: off by default, its own code (never optional), a
// closed list of commands the console runs; no other site can send them.
const REMOTE = { pin: "", secret: "s3cret", remote: { enabled: true, code: "246813", secret: "r3mote" } };
async function remoteSignedIn(f) {
    const res = await fetch(`${f.base}/lan/remote-code`, { method: "POST", redirect: "manual", headers: { "content-type": "application/x-www-form-urlencoded" }, body: "code=246813" });
    assert.equal(res.status, 303);
    assert.equal(res.headers.get("location"), "/Remote");
    assert.match(res.headers.get("set-cookie"), /HttpOnly/);
    assert.match(res.headers.get("set-cookie"), /SameSite=Lax/);
    return res.headers.get("set-cookie").split(";")[0];
}
const send = (f, body, headers = {}) => fetch(`${f.base}/api/remote`, { method: "POST", headers: { "content-type": "application/json", "x-keryx": "1", ...headers }, body: JSON.stringify(body) });

test("remote: off unless turned on; the page and the API are not there", async (t) => {
    const f = await started({ pin: "", secret: "s" }, { onRemote: async () => ({ ok: true }) });
    t.after(() => f.lan.stop());
    assert.equal((await page(f.base, "/Remote")).status, 404);
    assert.equal((await send(f, { action: "next" })).status, 404);
    assert.equal((await page(f.base, "/lan/remote-code")).status, 404);
});

test("remote: the code is required even when the screens have no PIN", async (t) => {
    const calls = [];
    const f = await started(REMOTE, { onRemote: async (action, args) => { calls.push([action, args]); return { ok: true, message: "Feito." }; } });
    t.after(() => f.lan.stop());
    const redirect = await page(f.base, "/Remote");
    assert.equal(redirect.status, 303);
    assert.equal(redirect.headers.get("location"), "/lan/remote-code");
    assert.equal((await send(f, { action: "next" })).status, 401, "no cookie: no command");
    assert.equal(calls.length, 0);
    // The screens' cookie (no PIN here) is not the remote's.
    const wrong = await fetch(`${f.base}/lan/remote-code`, { method: "POST", redirect: "manual", headers: { "content-type": "application/x-www-form-urlencoded" }, body: "code=111111" });
    assert.equal(wrong.status, 401);
    const cookie = await remoteSignedIn(f);
    const remotePage = await page(f.base, "/Remote", { cookie });
    assert.equal(remotePage.status, 200);
    const remoteHtml = await remotePage.text();
    assert.match(remoteHtml, /rel="manifest" href="\/remote\.webmanifest"/);
    assert.match(remoteHtml, /rel="apple-touch-icon" href="\/icons\/keryx-512\.png"/);
    const manifest = await fetch(`${f.base}/remote.webmanifest`, { headers: { cookie } });
    assert.equal(manifest.status, 200);
    assert.match(manifest.headers.get("content-type"), /application\/manifest\+json/);
    assert.equal((await manifest.json()).start_url, "/Remote");
    assert.equal((await fetch(`${f.base}/icons/keryx-512.png`, { headers: { cookie } })).status, 200);
    const ok = await send(f, { action: "next" }, { cookie });
    assert.equal(ok.status, 200);
    assert.deepEqual(await ok.json(), { data: { message: "Feito." } });
    assert.deepEqual(calls, [["next", {}]]);
    // A new code (or Desconectar todos: a new key) signs every phone out.
    f.cfg.remote = { ...f.cfg.remote, code: "135791" };
    assert.equal((await send(f, { action: "next" }, { cookie })).status, 401);
    f.cfg.remote = { ...f.cfg.remote, code: "246813", secret: "other" };
    assert.equal((await send(f, { action: "next" }, { cookie })).status, 401);
});

test("remote: another site cannot send commands with the phone's cookie", async (t) => {
    const calls = [];
    const f = await started(REMOTE, { onRemote: async (a) => { calls.push(a); return { ok: true }; } });
    t.after(() => f.lan.stop());
    const cookie = await remoteSignedIn(f);
    assert.equal((await send(f, { action: "black" }, { cookie, "x-keryx": "" })).status, 403, "no custom header");
    assert.equal((await send(f, { action: "black" }, { cookie, origin: "http://evil.example" })).status, 403, "another origin");
    assert.equal((await send(f, { action: "black" }, { cookie, origin: f.base })).status, 200, "its own origin");
    assert.deepEqual(calls, ["black"]);
});

test("remote: only the listed commands, with checked arguments", async (t) => {
    const calls = [];
    const f = await started(REMOTE, { onRemote: async (a, args) => { calls.push([a, args]); return { ok: true, data: a === "state" ? { items: [] } : undefined }; } });
    t.after(() => f.lan.stop());
    const cookie = await remoteSignedIn(f);
    assert.equal((await send(f, { action: "deleteEverything" }, { cookie })).status, 400);
    assert.equal((await send(f, { action: "sendItem", args: { itemId: "../x" } }, { cookie })).status, 400);
    assert.equal((await send(f, { action: "bibleSend", args: { ref: "x".repeat(41) } }, { cookie })).status, 400);
    assert.equal((await send(f, { action: "sendItem", args: { itemId: "abc-123", extra: 1 } }, { cookie })).status, 200);
    const state = await send(f, { action: "state" }, { cookie });
    assert.deepEqual((await state.json()).data.result, { items: [] });
    assert.deepEqual(calls, [["sendItem", { itemId: "abc-123" }], ["state", {}]], "extra arguments never reach the console");
    assert.throws(() => remoteCommand(null, "control"), (err) => err.status === 400);
    assert.deepEqual(remoteCommand({ action: "bibleFind", args: { ref: "  jo 3 16 " } }, "control"), { action: "bibleFind", args: { ref: "jo 3 16" }, v: 1 });
});

test("remote: the console's refusal and its silence reach the phone", async (t) => {
    let mode = "refuse";
    const f = await started(REMOTE, { onRemote: () => (mode === "refuse" ? { ok: false, message: "Telas travadas.", status: 423 } : new Promise(() => {})) });
    t.after(() => f.lan.stop());
    const cookie = await remoteSignedIn(f);
    const refused = await send(f, { action: "next" }, { cookie });
    assert.equal(refused.status, 423);
    assert.equal((await refused.json()).error.message, "Telas travadas.");
    mode = "silent";
    const silent = await send(f, { action: "next" }, { cookie });
    assert.equal(silent.status, 504);
    assert.equal((await silent.json()).error.message, "O console não respondeu.");
});

test("remote: a signed-in phone reads the live state even with a screens PIN; five wrong codes lock out", async (t) => {
    const f = await started({ ...REMOTE, pin: "4321" }, { onRemote: async () => ({ ok: true }) });
    t.after(() => f.lan.stop());
    const cookie = await remoteSignedIn(f);
    assert.equal((await fetch(`${f.base}/api/live`, { headers: { cookie } })).status, 200);
    assert.equal((await fetch(`${f.base}/api/live`)).status, 401, "without either code: no");
    const post = (code) => fetch(`${f.base}/lan/remote-code`, { method: "POST", redirect: "manual", headers: { "content-type": "application/x-www-form-urlencoded" }, body: `code=${code}` });
    for (let i = 0; i < 5; i++) assert.equal((await post("000000")).status, 401);
    assert.equal((await post("246813")).status, 429);
});

// -- Protocol v2 (shared/remoteProtocol.json; Rodada G6 PR1) -----------------

test("remote: every action of the contract, and only those", () => {
    assert.deepEqual([...REMOTE_ACTIONS].sort(), Object.keys(PROTOCOL.actions).sort());
    assert.equal(remoteTimeout("next"), 3000);
    assert.equal(remoteTimeout("bibleSend"), 8000);
    assert.equal(remoteReads("state"), true);
    assert.equal(remoteReads("library"), true);
    assert.equal(remoteReads("black"), false);
});

test("remote: args checked by type, unknown keys dropped, v passed on", () => {
    const ok = (body) => remoteCommand(body, "control");
    const bad = (body) => assert.throws(() => remoteCommand(body, "control"), (err) => err.status === 400, JSON.stringify(body));
    // enum, int, bool, id, str (trimmed; empty = absent)
    assert.deepEqual(ok({ v: 2, action: "library", args: { tab: "songs", q: "  graça ", skip: 0, limit: 50, fav: true, junk: 1 } }),
        { action: "library", args: { tab: "songs", q: "graça", skip: 0, limit: 50, fav: true }, v: 2 });
    assert.deepEqual(ok({ v: 2, action: "library", args: { tab: "media", q: "   " } }).args, { tab: "media" });
    bad({ v: 2, action: "library", args: {} });
    bad({ v: 2, action: "library", args: { tab: "everything" } });
    bad({ v: 2, action: "library", args: { tab: "songs", limit: 51 } });
    bad({ v: 2, action: "library", args: { tab: "songs", skip: 1.5 } });
    bad({ v: 2, action: "library", args: { tab: "songs", fav: "yes" } });
    bad({ v: 2, action: "library", args: { tab: "songs", q: "x".repeat(41) } });
    bad({ v: 2, action: "goto", args: { index: 2000 } });
    bad({ v: 2, action: "goto", args: { index: "3" } });
    assert.deepEqual(ok({ v: 2, action: "goto", args: { index: 3 } }).args, { index: 3 });
    // The item the slide was tapped for (its startedAt), DEZ-412.
    assert.deepEqual(ok({ v: 2, action: "goto", args: { index: 3, of: 1797000000000 } }).args, { index: 3, of: 1797000000000 });
    assert.deepEqual(ok({ v: 2, action: "next", args: { of: 1797000000000 } }).args, { of: 1797000000000 });
    bad({ v: 2, action: "sendMedia", args: { kind: "song", id: "a b" } });
    assert.deepEqual(ok({ v: 2, action: "timerAdjust", args: { deltaMs: -60000 } }).args, { deltaMs: -60000 });
    bad({ v: 2, action: "timerAdjust", args: { deltaMs: -300000 } });
    bad({ v: 2, action: "lock", args: {} });
    // black/logo: on omitted toggles (version 1 pages)
    assert.deepEqual(ok({ action: "black" }), { action: "black", args: {}, v: 1 });
    assert.deepEqual(ok({ v: 2, action: "black", args: { on: false } }).args, { on: false });
    // oneOf: a reference XOR a book and chapter; a message XOR a preset
    assert.deepEqual(ok({ v: 2, action: "bibleSend", args: { book: "João", chapter: 3, verseStart: 16, version: "NVI" } }).args, { book: "João", chapter: 3, verseStart: 16, version: "NVI" });
    const list = { book: "Romanos", chapter: 8, verseStart: 28, verseEnd: 39, verses: "28,38-39" };
    for (const action of ["bibleSend", "setlist.add"]) assert.deepEqual(ok({ v: 2, action, args: list }).args, list, action);
    bad({ v: 2, action: "bibleSend", args: { ...list, verses: "1,".repeat(30) } });
    bad({ v: 2, action: "bibleSend", args: { book: "João" } });
    bad({ v: 2, action: "bibleSend", args: { ref: "jo 3 16", book: "João", chapter: 3 } });
    bad({ v: 2, action: "bibleSend", args: { version: "NVI" } });
    bad({ v: 2, action: "bibleSend", args: { book: "João", chapter: 151 } });
    assert.deepEqual(ok({ v: 2, action: "alert", args: { presetId: "p1" } }).args, { presetId: "p1" });
    bad({ v: 2, action: "alert", args: { message: "Oi", presetId: "p1" } });
    bad({ v: 2, action: "alert", args: {} });
    // the envelope
    bad({ v: 2, action: "next", args: [] });
    bad({ v: "2", action: "next" });
    bad({ v: 2, action: "reveal" });
});

test("remote: refusals carry their code; an unknown code never reaches the phone", () => {
    assert.deepEqual(remoteReply({ ok: false, status: 423, code: "locked", message: "Telas travadas." }),
        { status: 423, body: { error: { message: "Telas travadas.", status: 423, code: "locked" } } });
    assert.deepEqual(remoteReply({ ok: false, message: "Não.", code: "whatever" }), { status: 409, body: { error: { message: "Não.", status: 409 } } });
    assert.deepEqual(remoteReply({ ok: true, message: "x".repeat(300), data: { a: 1 } }).body.data, { message: "x".repeat(200), result: { a: 1 } });
});

test("remote: a burst of 10, then 8 a second; 4 waiting per phone, 8 in all", () => {
    let now = 1000;
    const gate = createRemoteGate(() => now);
    const turns = [];
    for (let i = 0; i < 4; i++) turns.push(gate.take("a"));
    assert.ok(turns.every((x) => x.ok));
    const fifth = gate.take("a");
    assert.deepEqual([fifth.ok, fifth.status, fifth.code], [false, 429, "rate"], "4 waiting on the console");
    for (const x of turns) x.done();
    for (let i = 0; i < 5; i++) gate.take("a").done();
    assert.equal(gate.take("a").ok, true, "the 10th");
    assert.equal(gate.take("a").status, 429, "past the burst");
    now += 125;
    assert.equal(gate.take("a").ok, true, "one more after 1/8 s");
    // 8 waiting in all, from any phones (a's last two still wait)
    const many = ["b", "b", "b", "b", "c", "c"].map((ip) => gate.take(ip));
    assert.ok(many.every((x) => x.ok));
    assert.equal(gate.waiting(), 8);
    const busy = gate.take("d");
    assert.deepEqual([busy.status, busy.code], [503, "busy"]);
});

test("remote: too many taps from one phone answer 429; codes and v reach the console", async (t) => {
    const seen = [];
    const f = await started(REMOTE, { onRemote: async (a, args, meta) => { seen.push([a, meta.v]); return a === "next" ? { ok: false, status: 423, code: "locked", message: "Telas travadas." } : { ok: true }; } });
    t.after(() => f.lan.stop());
    const cookie = await remoteSignedIn(f);
    const locked = await send(f, { v: 2, action: "next" }, { cookie });
    assert.equal(locked.status, 423);
    assert.equal((await locked.json()).error.code, "locked");
    assert.deepEqual(seen, [["next", 2]]);
    // All at once: the bucket refills 8 a second, so a sequential loop that is
    // slow under a busy machine could stay below the limit; 30 taps in flight
    // together cannot (10 in the burst, 4 waiting at most).
    const burst = await Promise.all(Array.from({ length: 30 }, () => send(f, { action: "state" }, { cookie })));
    const limited = burst.find((res) => res.status === 429);
    assert.ok(limited, "the burst ran out");
    assert.equal(limited.headers.get("retry-after"), "1");
    assert.equal((await limited.json()).error.code, "rate");
});

// Reads an event stream until match(text) (or ms pass).
async function framesUntil(res, match, ms = 2000) {
    const reader = res.body.getReader();
    let text = "";
    const until = Date.now() + ms;
    while (!match(text) && Date.now() < until) {
        const next = await Promise.race([reader.read(), new Promise((r) => setTimeout(() => r({ value: null }), Math.max(0, until - Date.now())))]);
        if (next.value) text += new TextDecoder().decode(next.value);
        if (next.done) break;
    }
    return text;
}

test("remote: a phone with only the remote's code reads only what its page uses", async (t) => {
    const f = await started({ ...REMOTE, pin: "4321" }, { onRemote: async () => ({ ok: true }), heartbeatMs: 100 });
    t.after(() => f.lan.stop());
    const cookie = await remoteSignedIn(f);
    f.store.call("Song", "create", [{ title: "Hino", lyrics: "x" }]);
    const db = (body, c = cookie) => f.db(body, { "x-keryx": "1", cookie: c });
    assert.equal((await db({ entity: "User", op: "get", args: ["me"] })).status, 200, "the church's profile");
    assert.equal((await db({ entity: "Song", op: "list", args: [] })).status, 403, "not the songs");
    assert.equal((await db({ entity: "Media", op: "list", args: [] })).status, 403, "nor what the screens read");
    assert.equal((await db({ entity: "User", op: "list", args: [] })).status, 403, "not a list");
    assert.equal((await fetch(`${f.base}/api/screens`, { headers: { cookie } })).status, 401);
    assert.equal((await fetch(`${f.base}/api/live`, { headers: { cookie } })).status, 200);
    assert.equal((await fetch(`${f.base}/media/a.png`, { headers: { cookie } })).status, 200);
    // Its event stream: the live state, the heartbeat and the profile only.
    const controller = new AbortController();
    t.after(() => controller.abort());
    const events = await listen(t, `${f.base}/api/events?screen=%2FRemote`, { headers: { cookie }, signal: controller.signal });
    f.store.call("Song", "create", [{ title: "Segredo", lyrics: "x" }]);
    f.store.call("User", "create", [{ church_name: "Igreja do Teste" }]);
    f.live.call("screen.set", { mode: "black" });
    const text = await framesUntil(events, (x) => x.includes("Igreja do Teste") && x.includes("event: live") && x.includes("event: hb"));
    assert.match(text, /Igreja do Teste/);
    assert.match(text, /event: live/);
    assert.match(text, /event: hb\ndata: \{"t":\d+\}/);
    assert.doesNotMatch(text, /Segredo/);
    // With the PIN too, everything as before.
    const pin = await fetch(`${f.base}/lan/pin`, { method: "POST", redirect: "manual", headers: { "content-type": "application/x-www-form-urlencoded" }, body: "pin=4321" });
    const both = `${cookie}; ${pin.headers.get("set-cookie").split(";")[0]}`;
    assert.equal((await db({ entity: "Media", op: "list", args: [] }, both)).status, 200);
    assert.equal((await fetch(`${f.base}/api/screens`, { headers: { cookie: both } })).status, 200);
});

test("event streams: a client that stopped reading is dropped, not one with much to read", () => {
    const client = (waiting) => ({ res: { writableLength: waiting, sent: 0, gone: false, write() { this.sent += 1; }, destroy() { this.gone = true; } } });
    const MB = 1024 * 1024;
    const slow = client(MB);
    assert.equal(writeFrame(slow, "data: x\n\n", 1000), true, "a burst just went out");
    assert.equal(writeFrame(slow, "data: x\n\n", 9000), true);
    assert.equal(writeFrame(slow, "data: x\n\n", 11000), false, "10 s without catching up");
    assert.equal(slow.res.gone, true);
    assert.equal(slow.res.sent, 2);
    // It caught up in between: a later burst starts the count again.
    const fine = client(MB);
    writeFrame(fine, "data: x\n\n", 1000);
    fine.res.writableLength = 10;
    assert.equal(writeFrame(fine, "data: y\n\n", 11000), true);
    fine.res.writableLength = MB;
    assert.equal(writeFrame(fine, "data: z\n\n", 12000), true);
    assert.equal(writeFrame(client(17 * MB), "data: x\n\n", 1000), false, "never past 16 MB");
});

// DEZ-065: an import or a sync writes hundreds of rows in one go, and every
// screen on the network fell at once ("Reconectando…" over the projection).
test("event streams: hundreds of rows at once reach every screen, none is dropped", async (t) => {
    const f = await started();
    t.after(() => f.lan.stop());
    const streams = [await listen(t, `${f.base}/api/events?screen=%2FPastorView`), await listen(t, `${f.base}/api/events?screen=%2FStageView`)];
    f.store.call("ServiceItem", "bulkCreate", [Array.from({ length: 500 }, (_, i) => ({ title: `Item ${i}`, serviceId: "s1", notes: "x".repeat(3000) }))]);
    for (const res of streams) {
        const text = await framesUntil(res, (x) => x.includes('"Item 499"'));
        assert.equal(text.match(/"title":"Item \d+"/g).length, 500);
    }
    assert.equal(f.lan.clients().length, 2);
});

test("remote: the phone's page is a home-screen app; the screens' pages are not", async (t) => {
    const f = await started(REMOTE, { onRemote: async () => ({ ok: true }) });
    t.after(() => f.lan.stop());
    const cookie = await remoteSignedIn(f);
    const remote = await (await page(f.base, "/Remote", { cookie })).text();
    assert.match(remote, /<meta name="theme-color" content="#0d0d0c">/);
    assert.match(remote, /apple-mobile-web-app-capable/);
    assert.match(remote, /window\.keryxLan=true/);
    assert.doesNotMatch(await (await page(f.base, "/Projection")).text(), /theme-color/);
});

// -- KERYX no celular: the sign-in page and its switches ----------------------

// A refused code is said to a screen reader too (DEZ-223): the title is read
// when the page loads, the field is invalid and described by the message.
const saysItsError = (html, error) => {
    assert.match(html, new RegExp(`<title>${error}`));
    assert.match(html, /<input [^>]*autocomplete="off"[^>]* aria-invalid="true" aria-describedby="err"/);
    assert.match(html, new RegExp(`<p id="err" class="err">${error}`));
};
// Every 127.x.y.z is this computer: an address each.
const postFrom = (f, from, p, body) => new Promise((resolve, reject) => {
    const req = http.request(f.base + p, { method: "POST", localAddress: from, agent: false, headers: { "content-type": "application/x-www-form-urlencoded" } }, (res) => {
        let text = "";
        res.setEncoding("utf8").on("data", (d) => { text += d; }).on("end", () => resolve({ status: res.statusCode, text, location: res.headers.location }));
    });
    req.on("error", reject);
    req.end(body);
});
const postCode = (f, body, headers = {}) => fetch(`${f.base}/lan/remote-code`, { method: "POST", redirect: "manual", headers: { "content-type": "application/x-www-form-urlencoded", ...headers }, body });

test("controle: it runs every action of the contract, the args still checked", () => {
    for (const action of REMOTE_ACTIONS) assert.equal(roleAllows(action, "control"), true, action);
    assert.deepEqual(remoteCommand({ v: 2, action: "library", args: { tab: "media" } }, "control").args, { tab: "media" });
    assert.deepEqual(remoteCommand({ v: 2, action: "library", args: { tab: "pieces" } }, "control").args, { tab: "pieces" });
    assert.throws(() => remoteCommand({ v: 2, action: "setlist.add", args: { book: "João", chapter: 3 } }, "control"), (err) => err.status === 400, "a passage needs its verses");
    assert.throws(() => remoteCommand({ v: 2, action: "setlist.add", args: { kind: "song", id: "s1", book: "João" } }, "control"), (err) => err.status === 400);
    assert.deepEqual(remoteCommand({ v: 2, action: "setlist.add", args: { book: "João", chapter: 3, verseStart: 16 } }, "control").args, { book: "João", chapter: 3, verseStart: 16 });
    assert.deepEqual(remoteCommand({ v: 2, action: "setlist.add", args: { kind: "media", id: "m1" } }, "control").args, { kind: "media", id: "m1" });
});

test("celular: the code signs in as the Controle, whatever side the form says; the page is one form", async (t) => {
    const f = await started(REMOTE, { onRemote: async () => ({ ok: true }) });
    t.after(() => f.lan.stop());
    const html = await (await page(f.base, "/lan/remote-code")).text();
    assert.match(html, /<h1>KERYX no celular<\/h1>/);
    assert.match(html, /Código do controle/);
    assert.match(html, /<input id="code" name="code"[^>]* autofocus/);
    assert.doesNotMatch(html, /Equipe|equipe|Como você vai usar|type="radio"/);
    assert.doesNotMatch(await (await page(f.base, "/lan/remote-code?role=<b>")).text(), /<b>/);
    // No side (the page of now) and the sides of a page of before.
    for (const body of ["code=246813", "role=control&code=246813", "role=admin&code=246813"]) {
        const res = await postCode(f, body);
        assert.equal(res.status, 303, body);
        assert.equal(res.headers.get("location"), "/Remote");
        assert.match(res.headers.get("set-cookie"), /^keryx_remote=[0-9a-f]{64}; .*keryx_team=; Path=\/; Max-Age=0.*keryx_side=control; /, body);
        assert.equal((await send(f, { v: 2, action: "next" }, { cookie: res.headers.get("set-cookie").split(";")[0] })).status, 200);
    }
    const wrong = await postCode(f, "code=000000");
    assert.equal(wrong.status, 401);
    assert.equal(wrong.headers.get("set-cookie"), null);
    saysItsError(await wrong.text(), "Código incorreto");
    // The side cookie never signs in: alone it is no phone.
    assert.equal((await send(f, { v: 2, action: "state" }, { cookie: "keryx_side=control" })).status, 401);
});

test("celular: the main switch closes the door and keeps its cookies' key", async (t) => {
    const f = await started(REMOTE, { onRemote: async () => ({ ok: true }) });
    t.after(() => f.lan.stop());
    const control = await remoteSignedIn(f);
    f.cfg.phones = { enabled: false };
    assert.equal((await send(f, { v: 2, action: "state" }, { cookie: control })).status, 404);
    assert.equal((await page(f.base, "/lan/remote-code")).status, 404);
    assert.equal((await postCode(f, "code=246813")).status, 404);
    // Back on: the same cookie works again (Desligar is not Trocar o código).
    f.cfg.phones = { enabled: true };
    assert.equal((await send(f, { v: 2, action: "state" }, { cookie: control })).status, 200);
    // Never set = on (a church from before the switch).
    delete f.cfg.phones;
    assert.equal((await send(f, { v: 2, action: "state" }, { cookie: control })).status, 200);
});

// -- The Equipe left KERYX (2026-12-30): what its phones still carry ----------

// settings.json as an older version left it, its door open.
const WAS_TEAM = { ...REMOTE, team: { enabled: true, code: "975310", secret: "t3am" } };
// What its cookie was made of: a real one, of a phone that was in.
const teamCookie = (cfg) => `keryx_team=${require("node:crypto").createHmac("sha256", cfg.team.secret).update(`keryx-team:${cfg.team.code}`).digest("hex")}`;

test("equipe: its code, its cookie and its pairing open nothing, with its door still open in the settings", async (t) => {
    const calls = [];
    const secret = "k".repeat(43);
    const at = new Date(Date.now() - 86400000).toISOString();
    const device = { id: "0123456789abcdef", role: "team", name: "Tablet do louvor", hash: hashOf(secret), createdAt: at, lastSeen: at, agent: "Android" };
    const f = await started({ ...WAS_TEAM, pin: "4321", devices: [device] }, { pairing: true, onRemote: async (a) => { calls.push(a); return { ok: true }; } });
    t.after(() => f.lan.stop());
    for (const body of ["code=975310", "role=control&code=975310"]) {
        const res = await postCode(f, body);
        assert.deepEqual([res.status, res.headers.get("location"), res.headers.get("set-cookie")], [303, "/lan/remote-code?role=team", null], body);
    }
    for (const cookie of [teamCookie(f.cfg), `keryx_dev=${device.id}.${secret}`, "keryx_side=team"]) {
        for (const action of ["state", "next", "end", "library"]) assert.equal((await send(f, { v: 2, action, args: action === "library" ? { tab: "songs" } : {} }, { cookie })).status, 401, `${cookie.slice(0, 12)} ${action}`);
        assert.equal((await page(f.base, "/Remote", { cookie })).headers.get("location"), "/lan/remote-code");
        // Nor what a signed-in phone reads past the screens' PIN.
        assert.equal((await fetch(`${f.base}/api/live`, { headers: { cookie } })).status, 401);
        assert.equal((await f.db({ entity: "User", op: "get", args: ["me"] }, { "x-keryx": "1", cookie })).status, 401);
    }
    assert.deepEqual(calls, []);
    // Its actions are not actions any more, for anyone.
    const control = await remoteSignedIn(f);
    for (const action of ["chat.send", "request.send", "requests", "songText"]) assert.equal((await send(f, { v: 2, action }, { cookie: control })).status, 400, action);
});

test("equipe: a page of before posting role=team never enters and is no wrong code; the sign-in address keeps who it was", async (t) => {
    const said = [];
    const f = await started(WAS_TEAM, { onRemote: async () => ({ ok: true }), onWrongCodes: (which) => said.push(which) });
    t.after(() => f.lan.stop());
    // Neither its own code nor the Controle's enters by that side, and no
    // number of them locks this address out.
    for (let i = 0; i < 40; i += 1) {
        const res = await postCode(f, `role=team&code=${i % 2 ? "975310" : "246813"}`);
        assert.equal(res.status, 303);
        assert.equal(res.headers.get("location"), "/lan/remote-code?role=team");
        assert.equal(res.headers.get("set-cookie"), null);
    }
    assert.deepEqual(said, []);
    assert.equal((await postCode(f, "code=246813")).status, 303, "the Controle's code still enters from here");
    // The address remembers it on the phone, so the next request knows it.
    const there = await page(f.base, "/lan/remote-code?role=team");
    assert.equal(there.status, 200);
    assert.match(there.headers.get("set-cookie"), /^keryx_side=team; Path=\/; Max-Age=31536000; HttpOnly; SameSite=Lax$/);
    // Whoever says it was the Equipe is still counted at the Controle's code.
    for (let i = 0; i < 5; i += 1) assert.equal((await postCode(f, "code=000000", { cookie: "keryx_side=team" })).status, 401);
    assert.equal((await postCode(f, "code=246813", { cookie: "keryx_side=team" })).status, 429);
});

// The first culto after the update: the team opens /Remote as always and types
// the code it knows, on phones that kept nothing (a new browser).
test("equipe: her old code typed in the Controle's form never closes it for the others, nor rings the alarm", async (t) => {
    const said = [];
    const f = await started(WAS_TEAM, { onRemote: async () => ({ ok: true }), onWrongCodes: (which) => said.push(which) });
    t.after(() => f.lan.stop());
    const type = (n, code) => postFrom(f, `127.0.0.${n}`, "/lan/remote-code", `code=${code}`);
    for (let phone = 2; phone < 10; phone += 1) {
        for (let i = 0; i < 5; i += 1) { const res = await type(phone, "975310"); assert.deepEqual([res.status, res.location], [303, "/lan/remote-code?role=team"], `${phone} ${i}`); }
        assert.equal((await type(phone, "246813")).status, 429, "each phone still has its five tries");
    }
    assert.deepEqual([said, (await type(20, "246813")).location], [[], "/Remote"], "the Controle's operator enters");
    // No Equipe in the settings: an empty code is a wrong one, as any.
    for (const team of [undefined, { enabled: false }]) { f.cfg.team = team; assert.equal((await type(21, "")).status, 401); }
});

test("equipe: with every door closed its phones are still sent to the sign-in address, and nobody else is", async (t) => {
    const f = await started({ ...WAS_TEAM, remote: { ...WAS_TEAM.remote, enabled: false } }, { pairing: true, onRemote: async () => ({ ok: true }) });
    t.after(() => f.lan.stop());
    f.cfg.invites = [];
    for (const phones of [undefined, { enabled: true }, { enabled: false }]) {
        f.cfg.phones = phones;
        for (const cookie of [teamCookie(f.cfg), "keryx_side=team", "keryx_side=team; keryx_remote=velho"]) {
            assert.equal((await send(f, { v: 2, action: "state" }, { cookie })).status, 401, cookie.slice(0, 15));
            const home = await page(f.base, "/Remote", { cookie });
            assert.deepEqual([home.status, home.headers.get("location")], [303, "/lan/remote-code"], "the icon on its home screen");
        }
        // The Controle's phones, and any device: it is off, as always.
        for (const cookie of ["", "keryx_side=control", `keryx_dev=${"a".repeat(16)}.${"A".repeat(43)}`]) {
            assert.equal((await send(f, { v: 2, action: "state" }, { cookie })).status, 404, cookie.slice(0, 15));
            assert.equal((await page(f.base, "/Remote", { cookie })).status, 404);
        }
        // The page itself is the one of always: nothing here.
        assert.equal((await page(f.base, "/lan/remote-code")).status, 404);
        const asked = await page(f.base, "/lan/remote-code?role=team");
        assert.equal(asked.status, 404);
        assert.match(asked.headers.get("set-cookie"), /^keryx_side=team; /);
        assert.equal((await postCode(f, "role=team&code=975310")).headers.get("location"), "/lan/remote-code?role=team");
        assert.equal((await postCode(f, "role=control&code=246813")).status, 404);
    }
});

test("equipe: an invite of hers, still in its 24 h, goes to the sign-in address; it pairs nobody and is no wrong ticket", async (t) => {
    const f = await started(WAS_TEAM, { pairing: true, onRemote: async () => ({ ok: true }) });
    t.after(() => f.lan.stop());
    f.cfg.invites = [{ hash: hashOf("convite-da-equipe"), role: "team", expires: Date.now() + 3600000 }];
    const kept = JSON.stringify(f.cfg);
    for (const remote of [f.cfg.remote, { ...f.cfg.remote, enabled: false }]) {
        f.cfg.remote = remote;
        const res = await page(f.base, "/lan/pair?t=convite-da-equipe");
        assert.deepEqual([res.status, res.headers.get("location")], [303, "/lan/remote-code?role=team"]);
        for (let i = 0; i < 6; i += 1) {
            const post = await fetch(`${f.base}/lan/pair`, form("t=convite-da-equipe&name=Ana"));
            assert.deepEqual([post.status, post.headers.get("location"), post.headers.get("set-cookie")], [303, "/lan/remote-code?role=team", null]);
        }
    }
    f.cfg.remote = WAS_TEAM.remote;
    assert.equal(JSON.stringify(f.cfg), kept, "nothing written");
    assert.deepEqual(f.devices.list(), []);
    assert.equal((await fetch(`${f.base}/lan/pair`, form(`t=${f.devices.ticket("control").ticket}&name=x`))).status, 303, "this address is not locked out");
    // Any other link that is not good says so, as before.
    assert.equal((await page(f.base, "/lan/pair?t=nope")).status, 410);
});

// With no PIN any device hears the screens' stream, so a page left open came
// back as "Tela na rede" in the console, then as "1 com problema".
test("the phones' page has no stream without a role: signed out it is no screen of the console's", async (t) => {
    const f = await started(WAS_TEAM, { pairing: true, onRemote: async () => ({ ok: true }) });
    t.after(() => f.lan.stop());
    const phone = await remoteSignedIn(f);
    const stream = (cookie) => listen(t, `${f.base}/api/events?screen=%2FRemote&id=abcdefgh12345678&win=zzzzzzzz12345678`, cookie ? { headers: { cookie } } : {});
    for (const cookie of [teamCookie(f.cfg), "keryx_side=team", "keryx_remote=velho", ""]) {
        assert.equal((await stream(cookie)).status, 401, cookie.slice(0, 15));
        assert.deepEqual(f.lan.clients(), [], cookie.slice(0, 15));
    }
    // The Controle's own, once its door closes.
    f.cfg.phones = { enabled: false };
    assert.equal((await stream(phone)).status, 401);
    f.cfg.phones = { enabled: true };
    assert.equal((await stream(phone)).status, 200);
    assert.deepEqual(f.lan.clients().map((c) => [c.screen, c.role]), [["/Remote", "control"]]);
});

test("equipe: a valid Controle or Púlpito wins over everything that phone kept of the Equipe", async (t) => {
    const f = await started(WAS_TEAM, { pairing: true, onRemote: async (action, _args, ctx) => ({ ok: true, data: action === "state" ? { role: ctx.role } : undefined }) });
    t.after(() => f.lan.stop());
    const was = `${teamCookie(f.cfg)}; keryx_side=team`;
    const roleOf = async (cookie) => { const res = await send(f, { v: 2, action: "state" }, { cookie }); assert.equal(res.status, 200); return (await res.json()).data.result.role; };
    for (const [role, cookie] of [["control", await remoteSignedIn(f)], ["control", (await paired(f, "control")).cookie], ["pulpit", (await paired(f, "pulpit")).cookie]]) {
        const all = `${was}; ${cookie}`;
        assert.equal(await roleOf(all), role);
        // Its page forgets the Equipe for good; one with nothing of hers is left alone.
        const home = await page(f.base, "/Remote", { cookie: all });
        assert.equal(home.status, 200);
        assert.match(home.headers.get("set-cookie"), /^keryx_team=; Path=\/; Max-Age=0; .*keryx_side=control; Path=\/; Max-Age=31536000; /, role);
        assert.equal((await page(f.base, "/Remote", { cookie: `keryx_side=control; ${cookie}` })).headers.get("set-cookie"), null, role);
        // An old "Equipe…" link: back to its own page, no code asked.
        const back = await page(f.base, "/lan/remote-code?role=team", { cookie: all });
        assert.deepEqual([back.status, back.headers.get("location")], [303, "/Remote"], role);
        assert.equal(back.headers.get("set-cookie"), null, "and it is not marked as the Equipe's");
    }
});

test("equipe: a phone of the Controle or the Púlpito is not hers while its door is closed either", async (t) => {
    const f = await started(WAS_TEAM, { pairing: true, onRemote: async () => ({ ok: true }) });
    t.after(() => f.lan.stop());
    const was = `${teamCookie(f.cfg)}; keryx_side=team`;
    const mine = [await remoteSignedIn(f), (await paired(f, "control")).cookie, (await paired(f, "pulpit")).cookie];
    for (const closed of [{ phones: { enabled: false } }, { remote: { ...f.cfg.remote, enabled: false } }]) {
        const open = { phones: f.cfg.phones, remote: f.cfg.remote };
        Object.assign(f.cfg, closed);
        for (const cookie of mine) {
            const all = `${was}; ${cookie}`;
            // As any phone of the Controle's: it is off, and it waits.
            assert.equal((await send(f, { v: 2, action: "state" }, { cookie: all })).status, 404);
            assert.equal((await page(f.base, "/Remote", { cookie: all })).status, 404);
            const asked = await page(f.base, "/lan/remote-code?role=team", { cookie });
            assert.deepEqual([asked.status, asked.headers.get("set-cookie")], [404, null], "an old link does not make it hers");
        }
        Object.assign(f.cfg, open);
        for (const cookie of mine) assert.equal((await send(f, { v: 2, action: "state" }, { cookie: `${was}; ${cookie}` })).status, 200, "back on: nothing to type");
    }
    // Disconnected by the operator, what is left is only the Equipe's.
    f.devices.removeRole("pulpit");
    f.cfg.phones = { enabled: false };
    assert.equal((await send(f, { v: 2, action: "state" }, { cookie: `${was}; ${mine[2]}` })).status, 401);
    // A Controle never opened here has no code nor key.
    for (const remote of [undefined, { enabled: false }]) {
        f.cfg.remote = remote;
        assert.equal((await send(f, { v: 2, action: "state" }, { cookie: `${was}; ${mine[0]}` })).status, 401);
    }
});

// -- Parear por QR (owner 2026-11-08, marks M1–M5 = A) -----------------------

const form = (body) => ({ method: "POST", redirect: "manual", headers: { "content-type": "application/x-www-form-urlencoded" }, body });
async function paired(f, role = "control", name = "Celular do João") {
    const { ticket } = f.devices.ticket(role);
    const res = await fetch(`${f.base}/lan/pair`, form(`t=${ticket}&name=${encodeURIComponent(name)}`));
    assert.equal(res.status, 303);
    assert.equal(res.headers.get("location"), "/Remote");
    const set = res.headers.get("set-cookie");
    assert.match(set, /keryx_dev=[a-f0-9]{16}\.[A-Za-z0-9_-]{43}; Max-Age=34560000; Path=\/; HttpOnly; SameSite=Lax/);
    assert.match(set, /keryx_remote=; Max-Age=0/);
    // What it kept of the Equipe goes.
    assert.match(set, /keryx_team=; Max-Age=0/);
    assert.match(set, /keryx_side=control/);
    return { ticket, cookie: set.split(";")[0] };
}

test("parear: the QR's page never spends the ticket; Conectar does, once; a phone enters with its own key", async (t) => {
    const f = await started(REMOTE, { pairing: true, onRemote: async (action) => ({ ok: true, data: action === "state" ? { v: 2, role: "control" } : undefined }) });
    t.after(() => f.lan.stop());
    const { ticket } = f.devices.ticket("control");
    for (let i = 0; i < 2; i += 1) {
        const res = await page(f.base, `/lan/pair?t=${ticket}`, { "user-agent": "Mozilla/5.0 (Linux; Android 14) Chrome/130 Mobile Safari" });
        assert.equal(res.status, 200);
        const text = await res.text();
        assert.match(text, /Conectar este aparelho ao KERYX/);
        assert.match(text, /value="Android · Chrome"/);
        assert.match(text, /Controle/);
    }
    const res = await fetch(`${f.base}/lan/pair`, form(`t=${ticket}&name=${encodeURIComponent("<b>Celular</b>")}`));
    assert.equal(res.status, 303);
    const cookie = res.headers.get("set-cookie").split(";")[0];
    // Spent: the link and the button say so (board 3c).
    const again = await fetch(`${f.base}/lan/pair`, form(`t=${ticket}&name=x`));
    assert.equal(again.status, 410);
    const gone = await again.text();
    assert.match(gone, /convite já foi usado ou venceu/);
    // An invite lasts a day, a QR 5 minutes: the page says neither (DEZ-234).
    assert.match(gone, /Configurações › Conexões › Conectar um aparelho…/);
    assert.doesNotMatch(gone, /5 minutos/);
    assert.equal((await page(f.base, `/lan/pair?t=${ticket}`)).status, 410);
    assert.equal((await page(f.base, "/lan/pair?t=nope")).status, 410);
    // Five wrong tickets: a wait, never "já foi usado" about one that may be good.
    for (let i = 0; i < 4; i += 1) await fetch(`${f.base}/lan/pair`, form("t=nope&name=x"));
    const locked = await fetch(`${f.base}/lan/pair`, form(`t=${ticket}&name=x`));
    assert.equal(locked.status, 429);
    const wait = await locked.text();
    assert.match(wait, /Aguarde um minuto/);
    assert.doesNotMatch(wait, /já foi usado/);
    // In, as the Controle, and the state tells it its name (M5 = A).
    assert.equal((await page(f.base, "/Remote", { cookie })).status, 200);
    const state = await (await send(f, { v: 2, action: "state" }, { cookie })).json();
    assert.deepEqual(state.data.result.device, { name: "<b>Celular</b>" });
    assert.equal((await send(f, { v: 2, action: "next" }, { cookie })).status, 200);
    // A phone that typed the code is not told a name.
    const coded = await remoteSignedIn(f);
    assert.equal((await (await send(f, { v: 2, action: "state" }, { cookie: coded })).json()).data.result.device, undefined);
    // The name a person typed is escaped on the page.
    const other = f.devices.ticket("control").ticket;
    const shown = await (await page(f.base, `/lan/pair?t=${other}`, { "user-agent": "\"><script>x</script>" })).text();
    assert.ok(!shown.includes("<script>x"), "nothing from the phone runs on the page");
});

test("parear: a closed door refuses the paired phone and its QR; open again, no scan", async (t) => {
    const f = await started({ ...REMOTE, pin: "4321" }, { pairing: true, onRemote: async () => ({ ok: true }) });
    t.after(() => f.lan.stop());
    const { cookie } = await paired(f, "control");
    assert.equal((await send(f, { v: 2, action: "state" }, { cookie })).status, 200);
    assert.equal((await fetch(`${f.base}/api/screens`, { headers: { cookie } })).status, 401, "only what its page reads");
    const { ticket } = f.devices.ticket("control");
    for (const shut of [{ remote: { ...f.cfg.remote, enabled: false } }, { phones: { enabled: false } }]) {
        const before = { remote: f.cfg.remote, phones: f.cfg.phones };
        Object.assign(f.cfg, shut);
        assert.equal((await send(f, { v: 2, action: "state" }, { cookie })).status, 404);
        assert.equal((await page(f.base, `/lan/pair?t=${ticket}`)).status, 404);
        // Back on: the same phone (Desligar is not Desconectar).
        Object.assign(f.cfg, before);
        assert.equal((await send(f, { v: 2, action: "state" }, { cookie })).status, 200);
        assert.equal((await page(f.base, `/lan/pair?t=${ticket}`)).status, 200);
    }
});

test("parear: a new code keeps the paired phones (M1 = A); Desconectar ends that phone's stream and key", async (t) => {
    const f = await started(REMOTE, { pairing: true, onRemote: async () => ({ ok: true }), heartbeatMs: 100 });
    t.after(() => f.lan.stop());
    const { cookie } = await paired(f, "control", "Celular do Davi");
    const coded = await remoteSignedIn(f);
    // Trocar o código: the code's cookie stops, the paired phone goes on.
    f.cfg.remote = { ...f.cfg.remote, code: "135790", secret: "n3w" };
    assert.equal((await send(f, { v: 2, action: "state" }, { cookie: coded })).status, 401);
    assert.equal((await send(f, { v: 2, action: "state" }, { cookie })).status, 200);
    // Its stream is listed with its device, then dropped alone.
    const events = await listen(t, `${f.base}/api/events?screen=/Remote`, { headers: { cookie } });
    const reader = events.body.getReader();
    await reader.read();
    const id = f.devices.list()[0].id;
    assert.deepEqual(f.lan.clients().filter((cl) => cl.screen === "/Remote").map((cl) => [cl.deviceId, cl.label]), [[id, "Controle"]]);
    f.devices.remove(id);
    f.lan.dropDevice(id);
    let done = false;
    for (let i = 0; i < 10 && !done; i += 1) done = (await reader.read()).done;
    assert.equal(done, true, "the stream ends");
    assert.equal(f.lan.clients().length, 0);
    assert.equal((await send(f, { v: 2, action: "state" }, { cookie })).status, 401);
    assert.equal((await page(f.base, "/Remote", { cookie })).headers.get("location"), "/lan/remote-code");
});

test("parear: the Controle's code typed later wins over a Púlpito's pairing, which stays underneath", async (t) => {
    const f = await started(REMOTE, { pairing: true, onRemote: async (action, _args, ctx) => ({ ok: true, data: action === "state" ? { role: ctx.role } : undefined }) });
    t.after(() => f.lan.stop());
    const { cookie } = await paired(f, "pulpit");
    const both = `${cookie}; ${await remoteSignedIn(f)}`;
    assert.equal((await (await send(f, { v: 2, action: "state" }, { cookie: both })).json()).data.result.role, "control");
    // The code changed: back to the pairing, no scan.
    f.cfg.remote = { ...f.cfg.remote, code: "864201", secret: "x" };
    assert.equal((await (await send(f, { v: 2, action: "state" }, { cookie: both })).json()).data.result.role, "pulpit");
});

// SEC-006: five wrong codes and a minute out is per address, and one device
// can have many on a Wi-Fi.
test("wrong codes from every address together: 30 in 10 minutes close the form for 10", () => {
    const MIN = 60000;
    let now = 0;
    const budget = createCodeBudget(() => now);
    for (let i = 0; i < 40; i += 1) assert.equal(budget.missed("a", "111111"), false, "one address counts 10 at most");
    for (let i = 0; i < 19; i += 1) assert.equal(budget.missed(`b${i}`, "111111"), false);
    assert.equal(budget.closed("111111"), false);
    assert.equal(budget.missed("c", "111111"), true, "the 30th closes it, said once");
    assert.equal(budget.closed("111111"), true);
    now += 10 * MIN - 1;
    assert.equal(budget.closed("111111"), true);
    now += 1;
    assert.equal(budget.closed("111111"), false);
    // Spread over time they never add up.
    for (let i = 0; i < 100; i += 1) { now += MIN; assert.equal(budget.missed(`d${i}`, "111111"), false); }
    // A new code: what was tried says nothing about it, and nobody waits.
    for (let i = 0; i < 30; i += 1) budget.missed(`e${i}`, "111111");
    assert.equal(budget.closed("111111"), true);
    assert.equal(budget.closed("222222"), false);
});

test("wrong codes from many addresses close that sign-in alone; who is in, a QR and the other form go on", async (t) => {
    const said = [];
    const f = await started({ ...REMOTE, pin: "4321" }, { pairing: true, onRemote: async () => ({ ok: true }), onWrongCodes: (which) => said.push(which) });
    t.after(() => f.lan.stop());
    const inside = await remoteSignedIn(f);
    const post = (from, p, body) => postFrom(f, from, p, body);
    const guess = async (p, body) => { for (let i = 2; i < 8; i += 1) for (let n = 0; n < 5; n += 1) assert.equal((await post(`127.0.0.${i}`, p, body)).status, 401); };
    await guess("/lan/remote-code", "code=000000");
    const closed = await post("127.0.0.9", "/lan/remote-code", "code=246813");
    assert.equal(closed.status, 429, "the right code too, or the guessing would go on");
    assert.match(closed.text, /Aguarde 10 minutos/);
    assert.deepEqual(said, ["phones"]);
    assert.equal((await send(f, { v: 2, action: "next" }, { cookie: inside })).status, 200);
    assert.equal((await fetch(`${f.base}/lan/pair`, form(`t=${f.devices.ticket("control").ticket}&name=x`))).status, 303);
    assert.equal((await post("127.0.0.9", "/lan/pin", "pin=4321")).status, 303, "the screens' PIN has its own count");
    // A code changed on the computer opens it at once.
    f.cfg.remote = { ...f.cfg.remote, code: "135791" };
    assert.equal((await post("127.0.0.9", "/lan/remote-code", "code=135791")).status, 303);
    await guess("/lan/pin", "pin=0000");
    assert.match((await post("127.0.0.9", "/lan/pin", "pin=4321")).text, /Aguarde 10 minutos/);
    assert.deepEqual(said, ["phones", "pin"]);
});

// DEZ-066: the streams already open outlived the new PIN, which the page says
// every device will be asked for.
test("a new PIN: the screens watching are asked for it; a phone comes back hearing only its own", async (t) => {
    const f = await started({ ...REMOTE }, { onRemote: async () => ({ ok: true }), heartbeatMs: 50, pairing: true });
    t.after(() => f.lan.stop());
    const phone = await remoteSignedIn(f);
    const watch = (screen, cookie) => listen(t, `${f.base}/api/events?screen=${encodeURIComponent(screen)}`, cookie ? { headers: { cookie } } : {});
    const tv = await watch("/StageView");
    const early = await watch("/Remote", phone);
    f.cfg.pin = "4321";
    f.lan.dropScreens();
    assert.deepEqual(f.lan.clients(), [], "the phone's too: with no PIN it heard every screen's row");
    for (const res of [tv, early]) await res.text(); // ends
    assert.equal((await watch("/StageView")).status, 401);
    const back = await watch("/Remote", phone);
    const own = await watch("/StageView", phone);
    assert.equal(back.status, 200);
    f.store.call("ServiceItem", "create", [{ title: "Segredo", serviceId: "s1" }]);
    f.store.call("User", "create", [{ church_name: "Igreja do Teste" }]);
    assert.doesNotMatch(await framesUntil(back, (x) => x.includes("Igreja do Teste") && x.includes("event: hb")), /Segredo/);
    f.lan.dropScreens();
    assert.equal(f.lan.clients().length, 2, "a phone signed in under the PIN stays");
    // Desconectar todos takes that phone's stream on a screen's page too.
    f.lan.dropRemotes("pulpit");
    f.lan.dropRemotes();
    assert.equal(f.lan.clients().length, 2, "another side's, or nobody's");
    f.lan.dropRemotes("control");
    assert.deepEqual(f.lan.clients(), []);
    await own.text();
    // And Desconectar… of one phone paired by QR.
    const { cookie } = await paired(f, "control");
    const other = await watch("/StageView", cookie);
    assert.equal(f.lan.clients().length, 1);
    f.lan.dropDevice(f.devices.list()[0].id);
    assert.deepEqual(f.lan.clients(), []);
    await other.text();
});

// DEZ-321: Windows correcting the PC's clock in the middle of the service
// refused every tap of the phone, Encerrar and Tela preta included, for as
// long as the correction.
test("the PC's clock set back never refuses a phone nor stretches a lockout", async (t) => {
    let now = 500000;
    const gate = createRemoteGate(() => now);
    assert.equal(gate.take("a").ok, true);
    now -= 120000;
    const again = gate.take("a");
    assert.equal(again.ok, true);
    again.done();
    // And the gate does not follow the PC's clock at all.
    const wall = Date.now;
    t.after(() => { Date.now = wall; });
    const own = createRemoteGate();
    own.take("a").done();
    Date.now = () => wall() - 120000;
    assert.equal(own.take("a").ok, true);
    Date.now = wall;

    let tick = 0;
    const f = await started(REMOTE, { now: () => tick });
    t.after(() => f.lan.stop());
    const sign = async () => (await fetch(`${f.base}/lan/remote-code`, form("code=000000"))).status;
    const pin = async () => (await fetch(`${f.base}/lan/pin`, form("pin=0000"))).status;
    f.cfg.pin = "4321";
    for (const ask of [sign, pin]) {
        for (let i = 0; i < 5; i += 1) assert.equal(await ask(), 401);
        assert.equal(await ask(), 429);
        Date.now = () => wall() + 120000;
        assert.equal(await ask(), 429, "the PC's clock says nothing here");
        Date.now = wall;
        tick += 61000;
        assert.equal(await ask(), 401, "a minute later, again");
        tick += 61000;
    }
});

// DEZ-063: a phone paired by QR never had a code, so an old link to the
// Controle's side must not ask it for one.
test("parear: ?role=control on a phone already in goes to its page; the plain page still asks", async (t) => {
    const f = await started(REMOTE, { pairing: true, onRemote: async () => ({ ok: true }) });
    t.after(() => f.lan.stop());
    const { cookie } = await paired(f, "control");
    const back = await page(f.base, "/lan/remote-code?role=control", { cookie });
    assert.deepEqual([back.status, back.headers.get("location"), back.headers.get("set-cookie")], [303, "/Remote", null]);
    const form = async (path, c) => { const res = await page(f.base, path, c ? { cookie: c } : {}); assert.equal(res.status, 200, path); assert.match(await res.text(), /name="code"/, path); };
    await form("/lan/remote-code", cookie);
    await form("/lan/remote-code?role=control");
    await form("/lan/remote-code?role=control", `keryx_dev=${"a".repeat(16)}.${"A".repeat(43)}`);
    // A Púlpito asking for the Controle: its code, never given by the pairing.
    await form("/lan/remote-code?role=control", (await paired(f, "pulpit")).cookie);
    // Disconnected: the code, as anyone.
    f.devices.removeRole("control");
    await form("/lan/remote-code?role=control", cookie);
});

test("screens by their own id: the console sends one to a page, and it goes back there when it connects again (2026-11-15)", async (t) => {
    const { createScreens } = require("./screenDevices.cjs");
    const f = await fixture();
    const box = { saved: {} };
    const screens = createScreens({ load: () => box.saved, save: (m) => { box.saved = m; if (box.refuse) throw new Error("EPERM: operation not permitted, rename"); }, pages: ["/Projection", "/StageView", "/LyricProjection"] });
    const lan = createLanServer({ distDir: path.join(path.dirname(f.live.file || os.tmpdir()), "dist"), mediaDir: os.tmpdir(), bundledDir: null, store: f.store, live: f.live, getConfig: () => f.cfg, screens });
    const { port } = await lan.start({ port: 0, host: "127.0.0.1" });
    const base = `http://127.0.0.1:${port}`;
    t.after(() => { lan.stop(); f.lan.stop(); });
    const ID = "tvdopalco0001";
    const a = new AbortController();
    const res = await listen(t, `${base}/api/events?screen=%2FLyricProjection&id=${ID}`, { signal: a.signal });
    const row = lan.clients().find((c) => c.screenId === ID);
    assert.equal(row.screen, "/LyricProjection");
    assert.equal(row.name, "");
    assert.equal(row.failed, undefined);
    assert.equal(lan.navigate(ID, "/Console"), null, "only a page the network serves");
    assert.equal(lan.navigate("bad id", "/StageView"), null);
    assert.equal(lan.navigate(ID, "/StageView"), 1);
    const text = await framesUntil(res, (s) => s.includes("event: nav"));
    assert.match(text, /event: nav\ndata: \{"path":"\/StageView"\}/);
    a.abort();
    // The disk refuses to keep the page: the screen goes there all the same, then the error (EXT-003).
    const g = new AbortController();
    const kept = await listen(t, `${base}/api/events?screen=%2FStageView&id=${ID}`, { signal: g.signal });
    box.refuse = true;
    assert.throws(() => lan.navigate(ID, "/Projection"), /EPERM/);
    box.refuse = false;
    assert.match(await framesUntil(kept, (s) => s.includes("event: nav")), /"path":"\/Projection"/);
    g.abort();
    screens.setPage(ID, "/StageView");
    // Connecting again on another page (a TV turned on again): sent back.
    const b = new AbortController();
    const again = await listen(t, `${base}/api/events?screen=%2F&id=${ID}`, { signal: b.signal });
    assert.match(await framesUntil(again, (s) => s.includes("event: nav")), /"path":"\/StageView"/);
    b.abort();
    // A page that throws while drawing says so (DEZ-263, src/lib/screenGuard.js).
    const e = new AbortController();
    await listen(t, `${base}/api/events?screen=%2FStageView&id=${ID}&failed=1`, { signal: e.signal });
    assert.equal(lan.clients().find((cl) => cl.screenId === ID && cl.failed)?.screen, "/StageView");
    e.abort();
    // A browser below the minimum says so (DEZ-450): 1 draws, 2 is covered by
    // the notice; anything else is not an answer.
    for (const [said, kept] of [["1", 1], ["2", 2], ["9", undefined]]) {
        const o = new AbortController();
        await listen(t, `${base}/api/events?screen=%2FPastorView&id=tvantiga0000${said}&old=${said}`, { signal: o.signal });
        assert.equal(lan.clients().find((cl) => cl.screenId === `tvantiga0000${said}`).old, kept, said);
        o.abort();
    }
    // A page picked on the device itself becomes the one kept; no nav.
    const c = new AbortController();
    const picked = await listen(t, `${base}/api/events?screen=%2FProjection&id=${ID}&picked=1`, { signal: c.signal });
    assert.doesNotMatch(await framesUntil(picked, (s) => s.includes("event: nav"), 300), /event: nav/);
    assert.equal(screens.get(ID).page, "/Projection");
    c.abort();
    // A phone never takes an id, signed in or not.
    const PHONE = "celulardodavi1";
    f.cfg.remote = REMOTE.remote;
    const cookie = await remoteSignedIn({ base });
    const d = new AbortController();
    assert.equal((await listen(t, `${base}/api/events?screen=%2FRemote&id=${PHONE}`, { signal: d.signal, headers: { cookie } })).status, 200);
    assert.ok(await until(() => lan.clients().some((cl) => cl.screen === "/Remote")));
    assert.ok(!lan.clients().some((cl) => cl.screen === "/Remote" && cl.screenId));
    assert.equal((await fetch(`${base}/api/events?screen=%2FRemote&id=${PHONE}`)).status, 401);
    assert.equal(box.saved[PHONE], undefined);
    d.abort();
    assert.ok(await until(() => lan.clients().length === 0));
});

// DEZ-293: a PC with two TVs opens two windows of one browser, which share
// the id kept in localStorage; each says its own &win= too.
test("two windows of one browser: no page of the other's, each its own row; a TV turned on again is still sent back", async (t) => {
    const { createScreens } = require("./screenDevices.cjs");
    const f = await fixture();
    const box = { saved: {} };
    const screens = createScreens({ load: () => box.saved, save: (m) => { box.saved = m; }, pages: ["/Projection", "/StageView", "/LyricProjection"] });
    const lan = createLanServer({ distDir: os.tmpdir(), mediaDir: os.tmpdir(), bundledDir: null, store: f.store, live: f.live, getConfig: () => f.cfg, screens, heartbeatMs: 30, sharedMs: 300 });
    const { port } = await lan.start({ port: 0, host: "127.0.0.1" });
    t.after(() => { lan.stop(); f.lan.stop(); });
    const ID = "pcdosalao0001";
    const open = async (screen, win, more = "") => {
        const c = new AbortController();
        const before = lan.clients().length;
        const res = await listen(t, `http://127.0.0.1:${port}/api/events?screen=${encodeURIComponent(screen)}&id=${ID}&win=${win}${more}`, { signal: c.signal });
        assert.equal(lan.clients().length, before + 1);
        return { res, close: async () => { const n = lan.clients().length; c.abort(); assert.ok(await until(() => lan.clients().length === n - 1)); } };
    };
    const nav = (s) => s.includes("event: nav");
    const [A, B, C] = ["janelaaaaaaa1", "janelabbbbbb2", "janelacccccc3"];

    // One screen: the page picked is kept, and the same window reconnecting
    // while its old stream is still open is still one screen.
    let a = await open("/StageView", A, "&picked=1");
    assert.equal(screens.get(ID).page, "/StageView");
    const twice = await open("/Projection", A);
    assert.match(await framesUntil(twice.res, nav), /"path":"\/StageView"/);
    await twice.close();

    // The TV turned on again before its dead stream was noticed: sent back
    // to its page as soon as that one goes.
    const rebooted = await open("/", B);
    assert.doesNotMatch(await framesUntil(rebooted.res, nav, 100), /event: nav/);
    await a.close();
    await rebooted.close();
    a = await open("/StageView", A);
    const again = await open("/", B);
    const told = framesUntil(again.res, nav, 1000);
    await a.close();
    assert.match(await told, /"path":"\/StageView"/);
    await again.close();

    // Two that stay: the second is never sent to the first's page.
    a = await open("/StageView", A);
    let b = await open("/LyricProjection", C, "&picked=1");
    assert.equal(screens.get(ID).page, "/StageView", "nor is its page kept for both");
    assert.doesNotMatch(await framesUntil(b.res, nav, 500), /event: nav/);
    const rows = () => lan.clients().map((c) => [c.screen, c.screenId, c.sharedId]).sort();
    assert.deepEqual(rows(), [["/LyricProjection", undefined, ID], ["/StageView", undefined, ID]], "each by its address and page");
    assert.equal(screens.get(ID).page, "", "the page kept is nobody's");
    assert.equal(lan.navigate(ID, "/Projection"), 0, "one order never moves both");
    assert.equal(screens.get(ID).page, "");
    // The browser reopened: whichever window comes first stays where it is.
    await a.close();
    await b.close();
    b = await open("/LyricProjection", "janeladddddd4", "&picked=1");
    a = await open("/StageView", "janelaeeeeee5");
    assert.doesNotMatch(await framesUntil(b.res, nav, 100), /event: nav/);
    assert.doesNotMatch(await framesUntil(a.res, nav, 100), /event: nav/);
    assert.equal(screens.get(ID).page, "");
    assert.equal(rows().length, 2);
    await a.close();
    await b.close();
});

// Two tabs are not two screens: a tablet opens a new one at every link or QR.
test("two tabs of one page are one screen, with its name and its Mostra; a duplicated tab on another page is not", async (t) => {
    const { createScreens } = require("./screenDevices.cjs");
    const f = await fixture();
    const box = { saved: {} };
    const screens = createScreens({ load: () => box.saved, save: (m) => { box.saved = m; }, pages: ["/Projection", "/StageView", "/LyricProjection"] });
    const lan = createLanServer({ distDir: os.tmpdir(), mediaDir: os.tmpdir(), bundledDir: null, store: f.store, live: f.live, getConfig: () => f.cfg, screens, heartbeatMs: 30, sharedMs: 200 });
    const { port } = await lan.start({ port: 0, host: "127.0.0.1" });
    t.after(() => { lan.stop(); f.lan.stop(); });
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const open = async (id, screen, win) => {
        const c = new AbortController();
        await listen(t, `http://127.0.0.1:${port}/api/events?screen=${encodeURIComponent(screen)}&id=${id}&win=${win}`, { signal: c.signal });
        return c;
    };
    const TABLET = "tabletdopalco1";
    screens.rename(TABLET, "Tablet do palco");
    screens.setPage(TABLET, "/StageView");
    const open1 = [await open(TABLET, "/StageView", "janelaaaaaaa1"), await open(TABLET, "/StageView", "janelabbbbbb2"), await open(TABLET, "/", "janelacccccc3")];
    await wait(400);
    assert.ok(!screens.shared(TABLET));
    assert.deepEqual(lan.clients().map((c) => c.name), ["Tablet do palco", "Tablet do palco", "Tablet do palco"]);
    assert.equal(screens.get(TABLET).page, "/StageView");
    assert.equal(lan.navigate(TABLET, "/Projection"), 3);
    // "Duplicar guia" copies the window's own id with the page.
    const PC = "pcdosalao0002";
    const copy = "janelaigual12";
    const open2 = [await open(PC, "/StageView", copy), await open(PC, "/LyricProjection", copy)];
    assert.ok(await until(() => screens.shared(PC)));
    assert.equal(lan.navigate(PC, "/Projection"), 0);
    // The mark ran out with both still there: said again.
    box.saved = { ...box.saved, [PC]: { ...box.saved[PC], shared: "2020-01-01T00:00:00.000Z" } };
    assert.ok(await until(() => screens.shared(PC)));
    for (const c of [...open1, ...open2]) c.abort();
    assert.ok(await until(() => lan.clients().length === 0));
});

// DEZ-293 with DEZ-321: how long two streams stayed together is time gone by,
// never the PC's clock, which Windows corrects by hours or years.
test("a TV turned on again while the PC's clock is corrected is still one screen", async (t) => {
    const { createScreens } = require("./screenDevices.cjs");
    const wall = Date.now;
    t.after(() => { Date.now = wall; });
    const f = await fixture();
    const box = { saved: {} };
    let tick = 0;
    const screens = createScreens({ load: () => box.saved, save: (m) => { box.saved = m; }, pages: ["/StageView", "/LyricProjection"] });
    const lan = createLanServer({ distDir: os.tmpdir(), mediaDir: os.tmpdir(), bundledDir: null, store: f.store, live: f.live, getConfig: () => f.cfg, screens, heartbeatMs: 20, sharedMs: 45000, now: () => tick });
    const { port } = await lan.start({ port: 0, host: "127.0.0.1" });
    t.after(() => { lan.stop(); f.lan.stop(); });
    const TV = "tvdopalco0009";
    const open = (screen, win) => listen(t, `http://127.0.0.1:${port}/api/events?screen=${encodeURIComponent(screen)}&id=${TV}&win=${win}`);
    await open("/StageView", "janelaaaaaaa1");
    const last = await open("/LyricProjection", "janelabbbbbb2");
    Date.now = () => wall() + 86400000;
    const beats = await framesUntil(last, (s) => s.split("event: hb").length > 3);
    assert.ok(beats.split("event: hb").length > 3);
    assert.equal(screens.shared(TV), false);
    Date.now = wall;
    tick += 46000;
    assert.ok(await until(() => screens.shared(TV)), "two that did stay");
});

// O Púlpito (owner 2026-11-30, quadro 4 = C): a phone paired from the
// Controle's card, no code; it runs only state and the slides of the item on
// air, under the Controle's door.
test("púlpito: only the slides of the item on air, under the Controle's door", async (t) => {
    const calls = [];
    const f = await started({ ...REMOTE, pin: "4321" }, { pairing: true, onRemote: async (action, _args, meta) => { calls.push([action, meta.role]); return { ok: true, data: action === "state" ? { v: 2, role: "pulpit" } : undefined }; } });
    t.after(() => f.lan.stop());
    // Its QR's page says Púlpito.
    const peek = f.devices.ticket("pulpit").ticket;
    assert.match(await (await page(f.base, `/lan/pair?t=${peek}`)).text(), /Púlpito/);
    const { cookie } = await paired(f, "pulpit", "Celular do Pr. João");
    assert.equal(f.devices.list()[0].role, "pulpit");
    const state = await (await send(f, { v: 2, action: "state" }, { cookie })).json();
    assert.deepEqual(state.data.result.device, { name: "Celular do Pr. João" });
    for (const action of ["next", "prev"]) assert.equal((await send(f, { v: 2, action }, { cookie })).status, 200, action);
    assert.deepEqual(calls.map(([, role]) => role), ["pulpit", "pulpit", "pulpit"], "the console hears who asked");
    // Nothing else: not a slide by number, the screens, the Setlist, the library.
    for (const body of [
        { action: "goto", args: { index: 2 } }, { action: "black", args: { on: true } }, { action: "end" }, { action: "clear" },
        { action: "sendNext" }, { action: "library", args: { tab: "songs" } }, { action: "bibleFind", args: { ref: "jo 3 16" } },
        { action: "lock", args: { locked: false } }, { action: "stageCue", args: { text: "Oi" } },
    ]) {
        // The tap gate (8 a second) comes first: one at its pace.
        await new Promise((r) => setTimeout(r, 140));
        assert.equal((await send(f, { v: 2, ...body }, { cookie })).status, 403, body.action);
    }
    assert.equal(calls.length, 3, "a refused command never reaches the console");
    assert.equal((await fetch(`${f.base}/api/screens`, { headers: { cookie } })).status, 401, "only what its page reads");
    assert.equal((await fetch(`${f.base}/api/live`, { headers: { cookie } })).status, 200, "the live state: the slide, the next, the stage message");
    // Listed as Púlpito.
    const events = new AbortController();
    t.after(() => events.abort());
    await listen(t, `${f.base}/api/events?screen=/Remote`, { headers: { cookie }, signal: events.signal });
    assert.ok(f.lan.clients().some((cl) => cl.role === "pulpit" && cl.label === "Púlpito"));
    // The Controle's door off: the Púlpito is out too, and its QR.
    f.cfg.remote = { ...f.cfg.remote, enabled: false };
    assert.equal((await send(f, { v: 2, action: "next" }, { cookie })).status, 404);
    assert.equal((await page(f.base, `/lan/pair?t=${f.devices.ticket("pulpit").ticket}`)).status, 404);
    f.cfg.remote = { ...f.cfg.remote, enabled: true };
    assert.equal((await send(f, { v: 2, action: "next" }, { cookie })).status, 200);
});

test("púlpito: roleAllows and remoteCommand", () => {
    for (const action of ["state", "next", "prev"]) assert.equal(roleAllows(action, "pulpit"), true, action);
    for (const action of REMOTE_ACTIONS) {
        if (["state", "next", "prev"].includes(action)) continue;
        assert.equal(roleAllows(action, "pulpit"), false, action);
    }
    assert.throws(() => remoteCommand({ v: 2, action: "goto", args: { index: 1 } }, "pulpit"), (err) => err.status === 403 && err.code === "forbidden");
    assert.deepEqual(remoteCommand({ v: 2, action: "next" }, "pulpit").args, {});
});

// Deny by default: a role left over from another version is never the Controle.
const ODD_ROLES = [undefined, null, "", "admin", "team", "toString", "Control", " control", ["control"], 1, true];
// What main hands the console: the role lan.cjs found, the Púlpito included
// (it arrived as the Controle and drew the Controle's page, 2026-12-01).
test("relayRole: control and pulpit go as they are; anything else is nobody", () => {
    assert.equal(relayRole("pulpit"), "pulpit");
    assert.equal(relayRole("control"), "control");
    for (const odd of ODD_ROLES) assert.equal(relayRole(odd), "", String(odd));
});

test("a role nobody knows, or none, runs nothing", () => {
    for (const odd of ODD_ROLES) {
        for (const action of REMOTE_ACTIONS) {
            assert.equal(roleAllows(action, odd), false, `${String(odd)} ${action}`);
            assert.throws(() => remoteCommand({ v: 2, action, args: {} }, odd), (err) => err.status === 403 && err.code === "forbidden", `${String(odd)} ${action}`);
        }
    }
    assert.equal(roleAllows("next"), false);
    assert.throws(() => remoteCommand({ action: "end" }), (err) => err.status === 403, "a version 1 command too");
});

test("a phone whose pairing says a role nobody knows is signed out, with every door open", async (t) => {
    const calls = [];
    const f = await started(REMOTE, { pairing: true, onRemote: async (a) => { calls.push(a); return { ok: true }; } });
    t.after(() => f.lan.stop());
    Object.assign(f.devices, { check: () => ({ id: "d1", role: "admin", name: "Celular" }), peek: () => ({ role: "admin" }), redeem: () => { throw new Error("spent"); } });
    const cookie = "keryx_dev=d1.key";
    for (const action of ["state", "next", "end"]) assert.equal((await send(f, { v: 2, action }, { cookie })).status, 401, action);
    assert.equal((await page(f.base, "/Remote", { cookie })).status, 303);
    assert.equal((await page(f.base, "/lan/pair?t=x")).status, 410, "nor is there a page to pair it");
    assert.equal((await fetch(`${f.base}/lan/pair`, form("t=x"))).status, 410);
    assert.deepEqual(calls, []);
});

// DEZ-438: the full disk of a service day; the phone was paired weeks ago.
test("parear: with a disk that refuses every save the paired phone still opens its page, watches and commands", async (t) => {
    const secret = "k".repeat(43);
    const at = new Date(Date.now() - 86400000).toISOString();
    const row = { id: "0123456789abcdef", role: "control", name: "Celular do João", hash: hashOf(secret), createdAt: at, lastSeen: at, agent: "Android" };
    const f = await started({ ...REMOTE, devices: [row] }, { pairing: true, diskRefuses: true, onRemote: async () => ({ ok: true }) });
    t.after(() => f.lan.stop());
    const cookie = `keryx_dev=${row.id}.${secret}`;
    assert.equal((await page(f.base, "/Remote", { cookie })).status, 200);
    const res = await fetch(`${f.base}/api/remote`, { method: "POST", headers: { "content-type": "application/json", "x-keryx": "1", cookie }, body: JSON.stringify({ v: 2, action: "next", args: {} }) });
    assert.equal(res.status, 200);
    const stream = await listen(t, `${f.base}/api/events?screen=/Remote`, { headers: { cookie } });
    assert.equal(stream.status, 200);
    assert.equal(f.lan.clients()[0].deviceId, row.id);
    await stream.body.cancel();
});

test("the server says how many screens and phones are connected as they come and go (DEZ-032)", async (t) => {
    const counts = [];
    const f = await started(undefined, { onClients: (n) => counts.push(n) });
    t.after(() => f.lan.stop());
    const open = async () => { const c = new AbortController(); const res = await listen(t, `${f.base}/api/events?screen=/StageView`, { signal: c.signal }); assert.equal(res.status, 200); return c; };
    const now = async (n) => { await until(() => counts.at(-1) === n); return counts.at(-1); };
    const a = await open();
    const b = await open();
    assert.deepEqual(counts, [1, 2]);
    a.abort();
    assert.equal(await now(1), 1);
    b.abort();
    assert.equal(await now(0), 0);
    await open().catch(() => {});
    f.lan.stop();
    assert.equal(await now(0), 0, "turned off: nobody is connected");
});
