// node --test electron/gerarInbox.test.cjs   (npm test)
// What the GERAR sends (owner 2026-11-18, wave 2), with the GERAR faked: its
// tables answer by path, its locks and states by request; the console is a
// function that writes and answers. Nothing reaches the real GERAR.
const test = require("node:test");
const assert = require("node:assert/strict");
const { createGerarInbox } = require("./gerarInbox.cjs");

const EV = { id: "ev-1", title: "Culto de domingo", date: "2026-11-23" };
const req = (id, extra = {}) => ({ id, event_id: "ev-1", requester_name: "Ana", title: `Louvor ${id}`, category: "song", status: "new", version: 1, created_at: "2026-11-23T19:00:00Z", events: EV, keryx_request_links: null, ...extra });
const pgError = (pg, status = 409) => Object.assign(new Error(`pg ${pg}`), { pg, status });

function memorySettings(gerar, refuses = false) {
    const data = { gerar };
    return { data, get: (k, d) => (data[k] === undefined ? d : data[k]), set: (k, v) => { data[k] = v; if (refuses) throw new Error("EPERM: operation not permitted, rename"); }, keep: (k, v) => { data[k] = v; } };
}

// The GERAR. `db`: what the tables hold; `lock(id)`: what inserting a lock does.
function fakeGerar({ requests = [], linked = [], messages = [], lock = () => null, review = () => null, fresh = null } = {}) {
    const calls = [];
    const state = { on: true, receive: true, refused: null };
    const link = {
        status: () => ({ configured: true, state: state.on ? "on" : "needs", device: { id: "dev-1", name: "PC do som" }, receive: state.receive }),
        refused: (reason) => { state.refused = reason; state.on = false; },
        token: async () => "token",
        async rest(method, path, opts = {}) {
            calls.push({ method, path, body: opts.body });
            if (method === "GET" && path.startsWith("event_live_requests?select=*")) return typeof requests === "function" ? requests(path) : requests;
            if (method === "GET" && path.startsWith("event_live_requests?select=status,version")) return fresh ? [fresh] : [];
            if (method === "GET" && path.startsWith("keryx_request_links?")) return linked.filter((l) => path.includes("keryx_message_id=is.null") === (l.keryx_message_id === null));
            if (method === "GET" && path.startsWith("event_live_messages?")) return typeof messages === "function" ? messages(path) : messages;
            if (method === "GET" && path.startsWith("events?")) return [EV];
            if (method === "POST" && path === "keryx_request_links") {
                const err = lock(opts.body.request_id);
                if (err) throw err;
                return null;
            }
            if (method === "PATCH") return null;
            throw new Error(`unexpected ${method} ${path}`);
        },
        async rpc(name, args) {
            calls.push({ method: "RPC", path: name, body: args });
            const err = review(args);
            if (err) throw err;
            return {};
        },
    };
    return { link, calls, state };
}

// The console: writes every item and answers with the row's id.
function fakeConsole({ closed = false } = {}) {
    const got = [];
    const deliver = async ({ items }) => {
        got.push(...items);
        if (closed) return { error: "closed" };
        return { results: items.map((it) => ({ key: it.request ? it.request.id : it.message.id, id: `row-${it.request ? it.request.id : it.message.id}` })) };
    };
    return { got, deliver };
}

const manual = () => ({ setTimeout: () => 1, clearTimeout: () => {}, setInterval: () => 1, clearInterval: () => {} });

function make(g, cons, settings = memorySettings({ device: { id: "dev-1" }, linkedAt: "2026-11-23T18:00:00Z" })) {
    return { inbox: createGerarInbox({ link: g.link, deliver: cons.deliver, settings, log: () => {}, timers: manual() }), settings };
}

test("a new request: locked with this device, handed to the console, its id written back, in_review in the GERAR", async () => {
    const g = fakeGerar({ requests: [req("r1")] });
    const cons = fakeConsole();
    const { inbox } = make(g, cons);
    await inbox.pass();
    const steps = g.calls.filter((c) => c.method !== "GET").map((c) => `${c.method} ${c.path}`);
    assert.deepEqual(steps, ["POST keryx_request_links", "PATCH keryx_request_links?request_id=eq.r1", "RPC set_event_live_request_status"]);
    assert.deepEqual(g.calls.find((c) => c.method === "POST").body, { request_id: "r1", device_id: "dev-1" });
    assert.deepEqual(g.calls.find((c) => c.method === "PATCH").body, { keryx_message_id: "row-r1" });
    assert.deepEqual(g.calls.find((c) => c.method === "RPC").body, { _request_id: "r1", _status: "in_review", _expected_version: 1, _note: null });
    assert.equal(cons.got.length, 1);
    assert.equal(cons.got[0].type, "request");
    assert.deepEqual(cons.got[0].request.events, EV, "the culto rides with it");
});

test("another computer took it (23505): nothing comes here, and it is not tried again", async () => {
    const g = fakeGerar({ requests: [req("r1")], lock: () => pgError("23505") });
    const cons = fakeConsole();
    const { inbox } = make(g, cons);
    await inbox.pass();
    await inbox.pass();
    assert.equal(cons.got.length, 0);
    assert.equal(g.calls.filter((c) => c.method === "POST").length, 1, "one try");
});

test("a lock of this computer without its row (KERYX closed in between) is finished, without locking again", async () => {
    const g = fakeGerar({ requests: [req("r2", { keryx_request_links: { device_id: "dev-1", keryx_message_id: null } }), req("r3", { keryx_request_links: { device_id: "dev-1", keryx_message_id: "x" } })], linked: [{ request_id: "r2", keryx_message_id: null, event_live_requests: req("r2") }] });
    const cons = fakeConsole();
    const { inbox } = make(g, cons);
    await inbox.pass();
    assert.equal(g.calls.filter((c) => c.method === "POST").length, 0);
    assert.deepEqual(cons.got.map((i) => i.request.id), ["r2"], "the finished one is left alone");
    assert.ok(g.calls.some((c) => c.method === "PATCH" && c.path.endsWith("eq.r2")));
});

test("the console closed: locked, nothing written back; the next pass finishes it", async () => {
    const g = fakeGerar({ requests: [req("r4")] });
    const cons = fakeConsole({ closed: true });
    const { inbox } = make(g, cons);
    await inbox.pass();
    assert.equal(g.calls.filter((c) => c.method === "PATCH" || c.method === "RPC").length, 0);
});

test("40001 (the version changed): read it and try once more; a request already past new is left as is", async () => {
    let n = 0;
    const g = fakeGerar({ requests: [req("r5"), req("r6", { status: "preparing" })], review: () => (n++ === 0 ? pgError("40001") : null), fresh: { status: "new", version: 3 } });
    const cons = fakeConsole();
    const { inbox } = make(g, cons);
    await inbox.pass();
    const rpcs = g.calls.filter((c) => c.method === "RPC");
    assert.equal(rpcs.length, 2, "r5 twice, r6 never");
    assert.equal(rpcs[1].body._expected_version, 3);
});

test("a 42501 on a read: precisa de você, and the inbox stops", async () => {
    const g = fakeGerar();
    g.link.rest = async () => { throw pgError("42501", 403); };
    const cons = fakeConsole();
    const { inbox } = make(g, cons);
    inbox.start();
    await inbox.pass();
    assert.equal(g.state.refused, "revoked");
    assert.equal(inbox.running(), false);
});

test("the chat: only the team's, handed with its culto, and the cursor moves to the newest", async () => {
    const messages = [
        { id: "m1", event_id: "ev-1", side: "team", sender_name: "Ana", text: "oi", created_at: "2026-11-23T19:01:00Z" },
        { id: "m2", event_id: "ev-1", side: "desk", sender_name: "PC do som", text: "ok", created_at: "2026-11-23T19:02:00Z" },
        { id: "m3", event_id: "ev-1", side: "team", sender_name: "Rui", text: "som?", created_at: "2026-11-23T19:03:00Z" },
    ];
    const g = fakeGerar({ messages });
    const cons = fakeConsole();
    const { inbox, settings } = make(g, cons);
    await inbox.pass();
    assert.deepEqual(cons.got.map((i) => i.message.id), ["m1", "m3"]);
    assert.equal(settings.data.gerar.msgCursor, "2026-11-23T19:03:00Z");
    const query = g.calls.filter((c) => c.path.startsWith("event_live_messages?")).pop().path;
    assert.match(query, /created_at=gt\.2026-11-23T18%3A00%3A00Z/, "from the connection, the first time");
    await inbox.pass();
    assert.match(g.calls.filter((c) => c.path.startsWith("event_live_messages?")).pop().path, /gt\.2026-11-23T19%3A03%3A00Z/);
});

test("what this computer brought keeps the GERAR's state (status items)", async () => {
    const g = fakeGerar({ linked: [{ request_id: "r7", event_live_requests: req("r7", { status: "cancelled" }) }] });
    const cons = fakeConsole();
    const { inbox } = make(g, cons);
    await inbox.pass();
    assert.deepEqual(cons.got.map((i) => [i.type, i.request.status]), [["status", "cancelled"]]);
});

test("Receber off (or not connected): nothing is asked", async () => {
    const g = fakeGerar({ requests: [req("r8")] });
    g.state.receive = false;
    const cons = fakeConsole();
    const { inbox } = make(g, cons);
    inbox.follow();
    await inbox.pass();
    assert.equal(g.calls.length, 0);
    assert.equal(inbox.running(), false);
});

test("Realtime: a message and a request come at once, a change updates the state, a closed new one is ignored", async () => {
    const g = fakeGerar();
    const cons = fakeConsole();
    let handler = null;
    const realtime = { subscribe: async (fn) => { handler = fn; return { unsubscribe() {} }; } };
    const settings = memorySettings({ device: { id: "dev-1" }, linkedAt: "2026-11-23T18:00:00Z" });
    const inbox = createGerarInbox({ link: g.link, deliver: cons.deliver, settings, realtime, log: () => {}, timers: manual() });
    inbox.start();
    await new Promise((r) => setImmediate(r));
    handler({ table: "event_live_messages", eventType: "INSERT", new: { id: "m9", event_id: "ev-1", side: "team", sender_name: "Ana", text: "oi", created_at: "2026-11-23T19:10:00Z" } });
    handler({ table: "event_live_requests", eventType: "INSERT", new: { ...req("r9"), events: undefined } });
    handler({ table: "event_live_requests", eventType: "INSERT", new: req("r10", { status: "cancelled" }) });
    handler({ table: "event_live_requests", eventType: "UPDATE", new: req("r9", { status: "completed" }) });
    await new Promise((r) => setTimeout(r, 10));
    const kinds = cons.got.map((i) => `${i.type}:${(i.request || i.message).id}`);
    assert.ok(kinds.includes("message:m9"));
    assert.ok(kinds.includes("request:r9"));
    assert.ok(kinds.includes("status:r9"));
    assert.ok(!kinds.some((k) => k.endsWith("r10")));
    assert.deepEqual(cons.got.find((i) => i.type === "request").request.events, EV, "the culto read when Realtime did not bring it");
    inbox.stop();
});

test("what this computer brought queues its files (wave 4)", async () => {
    const g = fakeGerar({ requests: [req("r11")] });
    const cons = fakeConsole();
    const queued = [];
    let ran = 0;
    const files = { queue: (id) => queued.push(id), run: async () => { ran += 1; } };
    const settings = memorySettings({ device: { id: "dev-1" }, linkedAt: "2026-11-23T18:00:00Z" });
    const inbox = createGerarInbox({ link: g.link, deliver: cons.deliver, settings, files, log: () => {}, timers: manual() });
    await inbox.pass();
    assert.deepEqual(queued, ["r11"]);
    assert.ok(ran >= 1);
});

// The GERAR's chat as it answers: after the cursor asked for, oldest first.
const chatOf = (messages) => (path) => {
    const at = decodeURIComponent(/created_at=gt\.([^&]+)/.exec(path)[1]);
    return messages.filter((m) => m.created_at > at).sort((a, b) => (a.created_at < b.created_at ? -1 : 1));
};
const msg = (id, at) => ({ id, event_id: "ev-1", side: "team", sender_name: "Ana", text: id, created_at: `2026-11-23T${at}Z`, events: EV });
const settle = () => new Promise((r) => setTimeout(r, 10));

test("a live message never jumps over the ones not brought yet (DEZ-075)", async () => {
    const messages = [msg("a", "19:01:00"), msg("b", "19:02:00")];
    const g = fakeGerar({ messages: chatOf(messages) });
    const got = [];
    let mute = true;
    const cons = { deliver: async ({ items }) => { if (mute) return { error: "timeout" }; got.push(...items.map((i) => i.message.id)); return { results: [] }; } };
    const { inbox, settings } = make(g, cons);
    inbox.start();
    await inbox.pass(); // the console is still loading: nothing taken, the cursor stays
    mute = false;
    messages.push(msg("c", "19:03:00"));
    inbox._onChange({ table: "event_live_messages", eventType: "INSERT", new: { ...msg("c", "19:03:00"), events: undefined } });
    await settle();
    assert.deepEqual(got, ["a", "b", "c"], "all three, in order, as soon as the live one came");
    assert.equal(settings.data.gerar.msgCursor, "2026-11-23T19:03:00Z");
    await inbox.pass();
    assert.deepEqual(got, ["a", "b", "c"], "never handed over again: one the operator deleted would come back");
    inbox.stop();
});

test("a live message behind the cursor (two sent at once) still comes, once; the desk's own asks nothing", async () => {
    const messages = [msg("b", "19:02:00.200")];
    const g = fakeGerar({ messages: chatOf(messages) });
    const got = [];
    const cons = { deliver: async ({ items }) => { got.push(...items.map((i) => i.message.id)); return { results: [] }; } };
    const { inbox } = make(g, cons);
    inbox.start();
    await inbox.pass();
    const late = msg("a", "19:02:00.100");
    messages.push(late);
    inbox._onChange({ table: "event_live_messages", eventType: "INSERT", new: late });
    await settle();
    inbox._onChange({ table: "event_live_messages", eventType: "INSERT", new: msg("b", "19:02:00.200") });
    await settle();
    assert.deepEqual(got, ["b", "a"]);
    const asked = g.calls.length;
    inbox._onChange({ table: "event_live_messages", eventType: "INSERT", new: { ...msg("d", "19:05:00"), side: "desk" } });
    await settle();
    assert.equal(g.calls.length, asked);
    inbox.stop();
});

test("a long backlog comes page by page, with no hole when a live message arrives in the middle", async () => {
    const at = (i) => new Date(Date.parse("2026-11-23T19:00:00Z") + i * 1000).toISOString();
    const messages = Array.from({ length: 250 }, (_, i) => ({ ...msg(`m${i}`, "00:00:00"), created_at: at(i) }));
    const paged = chatOf(messages);
    const g = fakeGerar({ messages: (path) => paged(path).slice(0, 200) });
    const got = [];
    const cons = { deliver: async ({ items }) => { got.push(...items.map((i) => i.message.id)); return { results: [] }; } };
    const { inbox } = make(g, cons);
    inbox.start();
    inbox._onChange({ table: "event_live_messages", eventType: "INSERT", new: messages[249] });
    await settle();
    assert.equal(new Set(got).size, 250);
    assert.equal(got.length, 250, "each one once");
    inbox.stop();
});

test("a live message that finds the console closed waits for the next pass", async () => {
    const messages = [];
    const g = fakeGerar({ messages: chatOf(messages) });
    const got = [];
    let mute = true;
    const cons = { deliver: async ({ items }) => { if (mute) return { error: "closed" }; got.push(...items.map((i) => i.message.id)); return { results: [] }; } };
    const { inbox } = make(g, cons);
    inbox.start();
    await inbox.pass();
    messages.push(msg("a", "19:01:00"));
    inbox._onChange({ table: "event_live_messages", eventType: "INSERT", new: messages[0] });
    await settle();
    mute = false;
    await inbox.pass();
    assert.deepEqual(got, ["a"]);
    inbox.stop();
});

test("a download that takes long never holds the search for requests and chat (DEZ-083)", async () => {
    const g = fakeGerar({ requests: [req("r12")] });
    const cons = fakeConsole();
    const files = { queue: () => {}, run: () => new Promise(() => {}) };
    const settings = memorySettings({ device: { id: "dev-1" }, linkedAt: "2026-11-23T18:00:00Z" });
    const inbox = createGerarInbox({ link: g.link, deliver: cons.deliver, settings, files, log: () => {}, timers: manual() });
    const asked = () => g.calls.filter((c) => c.path.startsWith("event_live_requests?select=*")).length;
    let passes = 0;
    inbox.pass().then(() => { passes += 1; });
    await settle();
    inbox.pass().then(() => { passes += 1; });
    await settle();
    assert.equal(asked(), 2);
    assert.equal(passes, 2);
});

test("the session refused while a file came down: the inbox stops", async () => {
    const g = fakeGerar();
    const cons = fakeConsole();
    const files = { queue: () => {}, run: async () => { throw pgError("42501", 403); } };
    const settings = memorySettings({ device: { id: "dev-1" }, linkedAt: "2026-11-23T18:00:00Z" });
    const inbox = createGerarInbox({ link: g.link, deliver: cons.deliver, settings, files, log: () => {}, timers: manual() });
    inbox.start();
    await inbox.pass();
    await settle();
    assert.equal(g.state.refused, "revoked");
    assert.equal(inbox.running(), false);
});

// The window of active requests, as the GERAR answers it: ordered, cut at the limit.
const windowOf = (requests) => (path) => {
    const desc = /order=created_at\.desc/.test(path);
    const limit = Number(/limit=(\d+)/.exec(path)[1]);
    return [...requests].sort((a, b) => (a.created_at < b.created_at ? -1 : 1) * (desc ? -1 : 1)).slice(0, limit);
};

test("hundreds of requests nobody closed never hide a new one (DEZ-084)", async () => {
    const day = (n) => new Date(Date.parse("2026-03-01T19:00:00Z") + n * 3600000).toISOString();
    const old = Array.from({ length: 200 }, (_, i) => req(`old${i}`, { status: "in_review", created_at: day(i), keryx_request_links: { device_id: "dev-1", keryx_message_id: `row${i}` } }));
    const g = fakeGerar({ requests: windowOf([...old, req("n2", { created_at: day(302) }), req("n1", { created_at: day(301) })]) });
    const cons = fakeConsole();
    const { inbox } = make(g, cons);
    await inbox.pass();
    assert.deepEqual(cons.got.map((i) => i.request.id), ["n1", "n2"], "in the order they were made");
});

test("an unfinished lock older than that window is still finished; one closed in the GERAR meanwhile is not", async () => {
    const g = fakeGerar({ linked: [{ request_id: "r20", keryx_message_id: null, event_live_requests: req("r20") }, { request_id: "r21", keryx_message_id: null, event_live_requests: req("r21", { status: "cancelled" }) }] });
    const cons = fakeConsole();
    const { inbox } = make(g, cons);
    await inbox.pass();
    assert.deepEqual(cons.got.map((i) => `${i.type}:${i.request.id}`), ["request:r20"]);
    assert.ok(g.calls.some((c) => c.method === "PATCH" && c.path.endsWith("eq.r20")));
});

test("a request being handed over is not handed over by the pass that runs meanwhile", async () => {
    const g = fakeGerar({ requests: [req("r22", { keryx_request_links: { device_id: "dev-1", keryx_message_id: null } })], linked: [{ request_id: "r22", keryx_message_id: null, event_live_requests: req("r22") }] });
    const got = [];
    let answer = null;
    const cons = { deliver: ({ items }) => { got.push(...items.map((i) => i.request.id)); return new Promise((r) => { answer = () => r({ results: [{ key: "r22", id: "row" }] }); }); } };
    const { inbox } = make(g, cons);
    inbox.start();
    inbox._onChange({ table: "event_live_requests", eventType: "INSERT", new: req("r22") });
    await settle();
    assert.deepEqual(got, ["r22"]);
    answer();
    await settle();
    inbox.stop();
});

test("a PC with the clock off: the console gets the difference, and the first read of the chat asks in the GERAR's time (DEZ-324)", async () => {
    const g = fakeGerar({ requests: [req("r30")], messages: [msg("a", "17:58:00")] });
    g.link.skew = () => -180000; // the PC is 3 min fast
    const cons = fakeConsole();
    const { inbox, settings } = make(g, cons); // linked at 18:00:00 of the PC = 17:57:00 there
    await inbox.pass();
    assert.deepEqual(cons.got.map((i) => [i.type, i.skew]), [["request", -180000], ["message", -180000]]);
    assert.ok(g.calls.find((c) => c.path.startsWith("event_live_messages?")).path.includes("created_at=gt.2026-11-23T17%3A57%3A00.000Z"));
    assert.equal(settings.data.gerar.msgCursor, "2026-11-23T17:58:00Z", "the cursor keeps the GERAR's own time");
});

test("Desconectar while the chat was being handed over: the cursor is not written back", async () => {
    const g = fakeGerar({ messages: [msg("a", "19:01:00")] });
    const settings = memorySettings({ device: { id: "dev-1" }, linkedAt: "2026-11-23T18:00:00Z" });
    const cons = { deliver: async () => { settings.data.gerar = null; return { results: [] }; } };
    const { inbox } = make(g, cons, settings);
    await inbox.pass();
    assert.equal(settings.data.gerar, null);
});

test("requests another computer took (the GERAR hides its locks) never hold a new one, nor the chat (DEZ-084)", async () => {
    const old = Array.from({ length: 150 }, (_, i) => req(`o${i}`, { status: "in_review", created_at: "2026-11-01T19:00:00Z" }));
    const g = fakeGerar({ requests: [...old, req("n1"), req("p1", { status: "preparing" })], messages: [msg("a", "19:01:00")], lock: (id) => (id.startsWith("o") ? pgError("23505") : null) });
    const cons = fakeConsole();
    const { inbox } = make(g, cons);
    await inbox.pass();
    assert.deepEqual(cons.got.map((i) => (i.request || i.message).id), ["n1", "a", "p1"], "one a person moved on in the GERAR still comes, last");
    const posts = g.calls.filter((c) => c.method === "POST").map((c) => c.body.request_id);
    assert.equal(posts[0], "n1", "before the refusals");
    await inbox.pass();
    assert.equal(g.calls.filter((c) => c.method === "POST").length, posts.length + 2, "the refused ones are asked once");
});

test("a new code while the locks are being made: no lock with the old id (it would read as this computer being out)", async () => {
    const settings = memorySettings({ device: { id: "dev-1" }, linkedAt: "2026-11-23T18:00:00Z" });
    const g = fakeGerar({ requests: [req("r40"), req("r41")], lock: () => { settings.data.gerar = { device: { id: "dev-2" }, linkedAt: "2026-11-23T19:30:00Z" }; return null; } });
    const { inbox } = make(g, fakeConsole(), settings);
    await inbox.pass();
    const posts = g.calls.filter((c) => c.method === "POST").map((c) => c.body);
    assert.deepEqual(posts, [{ request_id: "r40", device_id: "dev-1" }]);
    assert.equal(g.state.refused, null);
});

test("Realtime: a request that changed (a file attached to it) asks for its files; a closed one does not", async () => {
    const g = fakeGerar();
    let ran = 0;
    const files = { queue: () => {}, run: async () => { ran += 1; } };
    const settings = memorySettings({ device: { id: "dev-1" }, linkedAt: "2026-11-23T18:00:00Z" });
    const inbox = createGerarInbox({ link: g.link, deliver: fakeConsole().deliver, settings, files, log: () => {}, timers: manual() });
    inbox.start();
    await inbox.pass();
    await settle();
    const before = ran;
    inbox._onChange({ table: "event_live_requests", eventType: "UPDATE", new: req("r50", { status: "completed" }) });
    assert.equal(ran, before);
    inbox._onChange({ table: "event_live_requests", eventType: "UPDATE", new: req("r50", { status: "in_review" }) });
    assert.equal(ran, before + 1);
    inbox.stop();
});

test("a disk that refuses settings.json never cuts the pass short: the chat moves on, and what comes after it too (EXT-002)", async () => {
    const at = (n) => `2026-11-23T19:0${n}:00Z`;
    const g = fakeGerar({
        messages: [{ id: "m1", event_id: "ev-1", side: "team", sender_name: "Ana", text: "oi", created_at: at(1) }],
        requests: [req("r1", { status: "in_review" })], // after the chat (catchUp)
    });
    const cons = fakeConsole();
    const { inbox, settings } = make(g, cons, memorySettings({ device: { id: "dev-1" }, linkedAt: "2026-11-23T18:00:00Z" }, true));
    await inbox.pass();
    assert.deepEqual(cons.got.map((i) => i.type), ["message", "request"]);
    assert.equal(settings.data.gerar.msgCursor, at(1));
});

// PERF-010: supabase-js (65 modules, a quarter of a second of main) was loaded
// at every opening, before the projector's window, with or without the GERAR.
test("supabase-js is loaded only when the GERAR's Realtime is first followed", async () => {
    const Module = require("node:module");
    const { supabaseRealtime } = require("./gerarInbox.cjs");
    const load = Module._load;
    const channel = { on: () => channel, subscribe: () => channel };
    const client = { realtime: { setAuth: async () => {} }, channel: () => channel, removeChannel() {} };
    const made = [];
    let loads = 0;
    Module._load = function (name, ...rest) {
        if (name !== "@supabase/supabase-js") return load.call(this, name, ...rest);
        loads += 1;
        return { createClient: (...args) => { made.push(args.slice(0, 2)); return client; } };
    };
    try {
        const realtime = supabaseRealtime({ config: { url: "https://gerar.test", anonKey: "anon" }, link: { token: async () => "t" } });
        await realtime.reauth();
        assert.equal(loads, 0, "opening KERYX, or a church with no GERAR");
        await realtime.subscribe(() => {});
        await realtime.subscribe(() => {});
        assert.deepEqual(made, [["https://gerar.test", "anon"]], "one client");
        assert.equal(loads, 1);
    } finally {
        Module._load = load;
    }
    const main = require("node:fs").readFileSync(require("node:path").join(__dirname, "main.cjs"), "utf8");
    assert.doesNotMatch(main, /@supabase\//, "main never loads it by itself");
});

// The real supabase-js over a socket that is not one: what leaves this PC.
test("Realtime with either public key: the key in the address alone, the channel joined as this device", async () => {
    const { supabaseRealtime } = require("./gerarInbox.cjs");
    const anon = ["e30", Buffer.from(JSON.stringify({ role: "anon" })).toString("base64url"), "x"].join(".");
    const Real = globalThis.WebSocket;
    try {
        for (const anonKey of ["sb_publishable_0123456789abcdefghijkl_01234567", anon]) {
            const opened = [];
            const sent = [];
            globalThis.WebSocket = class {
                constructor(...args) {
                    opened.push(args);
                    this.readyState = 0;
                    setImmediate(() => { this.readyState = 1; this.onopen(); });
                }
                send(data) {
                    const m = JSON.parse(data);
                    sent.push(m);
                    setImmediate(() => this.onmessage && this.onmessage({ data: JSON.stringify({ topic: m.topic, event: "phx_reply", ref: m.ref, payload: { status: "ok", response: {} } }) }));
                }
                close() { this.readyState = 3; }
            };
            let token = "device-1";
            const realtime = supabaseRealtime({ config: { url: "https://gerar.test", anonKey }, link: { token: async () => token } });
            const channel = await realtime.subscribe(() => {});
            // Left open, its heartbeat would hold the test run after a failure.
            try {
                for (let i = 0; i < 200 && !sent.length; i += 1) await new Promise((r) => setTimeout(r, 5));
                const [address, ...rest] = opened[0];
                assert.equal(new URL(address).searchParams.get("apikey"), anonKey);
                assert.deepEqual(rest, [], "no header carries the key");
                assert.equal(sent[0].event, "phx_join");
                assert.equal(sent[0].payload.access_token, "device-1");
                await new Promise((r) => setTimeout(r, 20));
                token = "device-2";
                await realtime.reauth();
                assert.equal(sent.at(-1).event, "access_token");
                assert.equal(sent.at(-1).payload.access_token, "device-2", "renewed, still this device");
                assert.ok(!JSON.stringify(sent).includes(anonKey), "the key is never a session");
            } finally {
                await channel.unsubscribe();
            }
        }
    } finally {
        globalThis.WebSocket = Real;
    }
});
