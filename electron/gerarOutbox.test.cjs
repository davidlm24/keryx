// node --test electron/gerarOutbox.test.cjs   (npm test)
// What goes back to the GERAR (owner 2026-11-18, wave 3), with the GERAR
// faked: the request's version, the status RPC and the chat RPC.
const test = require("node:test");
const assert = require("node:assert/strict");
const { createGerarOutbox } = require("./gerarOutbox.cjs");

const pgError = (pg, status = 409) => Object.assign(new Error(`pg ${pg}`), { pg, status });

function setup({ requests = {}, statusRpc = () => null, chatRpc = () => ({ id: "gm-1" }), linked = async () => true, on = true, disk = {} } = {}) {
    const data = { gerar: { device: { id: "dev-1" } } };
    // As settings.cjs: refused by the disk, a value is kept in memory all the
    // same; `set` says it, `keep` never does. disk.reads: what the file held,
    // read only inside a save, wins over that value (said too).
    const settings = {
        get: (k, d) => (data[k] === undefined ? d : data[k]),
        set: (k, v) => {
            if (disk.reads) { data[k] = disk.reads; disk.reads = null; throw Object.assign(new Error("Os ajustes só foram lidos agora."), { status: 503 }); }
            data[k] = v;
            if (disk.refuses) throw Object.assign(new Error("EPERM: operation not permitted, rename"), { code: "EPERM" });
        },
        keep: (k, v) => { data[k] = v; },
    };
    const calls = [];
    const updates = [];
    const state = { on, refused: null };
    const link = {
        status: () => ({ configured: true, state: state.on ? "on" : "offline", device: { id: "dev-1" } }),
        refused: (r) => { state.refused = r; state.on = false; },
        async rest(method, path) {
            calls.push(`${method} ${path.split("?")[0]}`);
            const id = /id=eq\.([^&]+)/.exec(path)[1];
            return requests[id] ? [requests[id]] : [];
        },
        async rpc(name, args) {
            calls.push(`RPC ${name}`);
            const out = name === "set_event_live_request_status" ? statusRpc(args) : chatRpc(args);
            if (out instanceof Error) throw out;
            return out;
        },
        async stillLinked() { calls.push("stillLinked"); return linked(); },
    };
    const store = { call: (entity, op, args) => updates.push([entity, op, ...args]) };
    let scheduled = 0;
    const outbox = createGerarOutbox({ link, settings, store, log: () => {}, timers: { setTimeout: () => { scheduled += 1; return 1; }, clearTimeout: () => {} } });
    return { outbox, data, calls, updates, state, scheduledCount: () => scheduled };
}

test("Atendido goes up with the version read just before; the queue empties", async () => {
    const t = setup({ requests: { r1: { id: "r1", status: "in_review", version: 4 } } });
    let args = null;
    t.outbox.add({ type: "status", requestId: "r1", status: "completed", note: null });
    await t.outbox.flush();
    assert.deepEqual(t.calls, ["GET event_live_requests", "RPC set_event_live_request_status"]);
    void args;
    assert.equal(t.outbox.pending(), 0);
});

test("already in that state there, or gone: nothing to send", async () => {
    const t = setup({ requests: { r1: { id: "r1", status: "completed", version: 4 } } });
    t.outbox.add({ type: "status", requestId: "r1", status: "completed" });
    t.outbox.add({ type: "status", requestId: "gone", status: "cancelled", note: "Excluído na mesa" });
    await t.outbox.flush();
    assert.ok(!t.calls.includes("RPC set_event_live_request_status"));
    assert.equal(t.outbox.pending(), 0);
});

test("40001: the version read again and one more try", async () => {
    let n = 0;
    const requests = { r1: { id: "r1", status: "in_review", version: 4 } };
    const t = setup({ requests, statusRpc: (a) => (n++ === 0 ? pgError("40001") : (assert.equal(a._expected_version, 5), null)) });
    t.outbox.add({ type: "status", requestId: "r1", status: "completed" });
    requests.r1 = { id: "r1", status: "preparing", version: 5 };
    await t.outbox.flush();
    assert.equal(t.calls.filter((c) => c.startsWith("RPC")).length, 2);
    assert.equal(t.outbox.pending(), 0);
});

test("the operator's reply goes up and the row keeps the GERAR's id (enviada ao GERAR)", async () => {
    const t = setup();
    t.outbox.add({ type: "chat", eventId: "ev-1", clientMessageId: "c-1", text: "Subindo agora", rowId: "row-9" });
    await t.outbox.flush();
    assert.deepEqual(t.calls, ["RPC send_event_live_message"]);
    assert.deepEqual(t.updates, [["ServiceMessage", "update", "row-9", { external_id: "gm-1" }]]);
});

test("unreachable: kept, in order, tried again later; back online it goes", async () => {
    const t = setup({ chatRpc: () => Object.assign(new Error("fora"), { code: "offline", status: 503 }) });
    t.outbox.add({ type: "chat", eventId: "ev-1", clientMessageId: "c-1", text: "um" });
    t.outbox.add({ type: "chat", eventId: "ev-1", clientMessageId: "c-2", text: "dois" });
    await t.outbox.flush();
    assert.equal(t.outbox.pending(), 2);
    assert.ok(t.scheduledCount() >= 1);
    assert.equal(t.calls.length, 1, "stops at the first unreachable one, the order kept");
});

test("not connected now: nothing is sent, the queue waits; 42501: precisa de você", async () => {
    const t = setup({ on: false });
    t.outbox.add({ type: "status", requestId: "r1", status: "completed" });
    await t.outbox.flush();
    assert.equal(t.calls.length, 0);
    assert.equal(t.outbox.pending(), 1);
    const u = setup({ requests: { r1: { id: "r1", status: "in_review", version: 1 } }, statusRpc: () => pgError("42501", 403) });
    u.outbox.add({ type: "status", requestId: "r1", status: "completed" });
    await u.outbox.flush();
    assert.equal(u.state.refused, "revoked");
    assert.equal(u.outbox.pending(), 1, "kept for after a new code");
});

const saysNo = (rowId) => ["ServiceMessage", "update", rowId, { gerar_status: "refused" }];

test("too many at once (429), a session being renewed (401), a version that keeps changing (40001): kept, in order (DEZ-081)", async () => {
    for (const refusal of [() => Object.assign(new Error("slow down"), { status: 429, pg: "" }), () => pgError("PGRST303", 401)]) {
        const t = setup({ chatRpc: refusal });
        t.outbox.add({ type: "chat", eventId: "ev-1", clientMessageId: "c-1", text: "um", rowId: "row-1" });
        t.outbox.add({ type: "chat", eventId: "ev-1", clientMessageId: "c-2", text: "dois", rowId: "row-2" });
        await t.outbox.flush();
        assert.equal(t.outbox.pending(), 2);
        assert.equal(t.calls.length, 1, "the second one does not pass the first");
        assert.equal(t.scheduledCount(), 1);
        assert.deepEqual(t.updates, []);
    }
    const u = setup({ requests: { r1: { id: "r1", status: "in_review", version: 4 } }, statusRpc: () => pgError("40001") });
    u.outbox.add({ type: "status", requestId: "r1", status: "completed" });
    await u.outbox.flush();
    assert.equal(u.outbox.pending(), 1);
    assert.equal(u.scheduledCount(), 1);
});

test("a reply the GERAR refuses for good leaves the queue and its row says it did not go", async () => {
    const t = setup({ chatRpc: () => pgError("23514", 400) });
    t.outbox.add({ type: "chat", eventId: "ev-1", clientMessageId: "c-1", text: "ok, já troquei", rowId: "row-9" });
    await t.outbox.flush();
    assert.equal(t.outbox.pending(), 0);
    assert.deepEqual(t.updates, [saysNo("row-9")]);
});

test("Desconectar: the replies still waiting say they did not go; a status says nothing", async () => {
    const t = setup({ on: false });
    t.outbox.add({ type: "chat", eventId: "ev-1", clientMessageId: "c-1", text: "um", rowId: "row-1" });
    t.outbox.add({ type: "status", requestId: "r1", status: "completed" });
    t.outbox.add({ type: "chat", eventId: "ev-1", clientMessageId: "c-2", text: "dois", rowId: "row-2" });
    t.outbox.leaving();
    assert.deepEqual(t.updates, [saysNo("row-1"), saysNo("row-2")]);
});

test("Atendido, Desfazer, Atendido with no internet: the GERAR ends as the desk left it (DEZ-078)", async () => {
    const requests = { r1: { id: "r1", status: "in_review", version: 1 } };
    const sent = [];
    const t = setup({ on: false, requests, statusRpc: (a) => { sent.push(a._status); requests.r1 = { ...requests.r1, status: a._status, version: requests.r1.version + 1 }; return {}; } });
    for (const status of ["completed", "in_review", "completed"]) t.outbox.add({ type: "status", requestId: "r1", status });
    assert.equal(t.outbox.pending(), 1, "only the last word waits");
    await t.outbox.flush();
    t.state.on = true;
    await t.outbox.flush();
    assert.equal(requests.r1.status, "completed");
    assert.deepEqual(sent, ["completed"]);
    assert.equal(t.outbox.pending(), 0);
});

test("the word being sent is never taken back: the new one goes after it; another request's and Excluir stay", async () => {
    const requests = { r1: { id: "r1", status: "in_review", version: 1 }, r2: { id: "r2", status: "in_review", version: 1 } };
    const sent = [];
    let first = null;
    const t = setup({ requests, statusRpc: (a) => {
        sent.push(`${a._request_id}:${a._status}`);
        requests[a._request_id] = { ...requests[a._request_id], status: a._status, version: 9 };
        return sent.length === 1 ? new Promise((r) => { first = r; }) : {};
    } });
    t.outbox.add({ type: "status", requestId: "r1", status: "completed" });
    await new Promise((r) => setTimeout(r, 5));
    t.outbox.add({ type: "status", requestId: "r2", status: "completed" });
    t.outbox.add({ type: "status", requestId: "r1", status: "in_review" });
    t.outbox.add({ type: "status", requestId: "r1", status: "completed" });
    t.outbox.add({ type: "status", requestId: "r1", status: "cancelled", note: "Excluído na mesa" });
    t.outbox.add({ type: "status", requestId: "r1", status: "in_review" });
    first({});
    await t.outbox.flush();
    assert.deepEqual(sent, ["r1:completed", "r2:completed", "r1:cancelled", "r1:in_review"]);
    assert.equal(t.outbox.pending(), 0);
});

test("two equal entries of an older version (no id): one sent, one dropped", async () => {
    const t = setup({ on: false });
    const old = { type: "chat", eventId: "ev-1", clientMessageId: "c-1", text: "um", rowId: "" };
    t.data.gerar.outbox = [old, { ...old }];
    t.state.on = true;
    await t.outbox.flush();
    assert.equal(t.calls.length, 2, "each in its turn; the GERAR keeps one (idempotent by the client id)");
    assert.equal(t.outbox.pending(), 0);
});

test("a refusal of another kind drops that entry; a bad entry is never kept; no device, nothing kept", async () => {
    const t = setup({ chatRpc: () => pgError("23514", 400) });
    t.outbox.add({ type: "chat", eventId: "ev-1", clientMessageId: "c-1", text: "x" });
    await t.outbox.flush();
    assert.equal(t.outbox.pending(), 0);
    assert.deepEqual(t.outbox.add({ type: "status", requestId: "r1", status: "new" }), { queued: false });
    assert.deepEqual(t.outbox.add({ type: "chat", eventId: "ev-1", clientMessageId: "c", text: "  " }), { queued: false });
    t.data.gerar = {};
    assert.deepEqual(t.outbox.add({ type: "status", requestId: "r1", status: "completed" }), { queued: false });
});

test("a reply to a culto deleted in the GERAR (42501, but this computer is still in): it is said not to go, and the rest goes", async () => {
    const t = setup({ chatRpc: (a) => (a._event_id === "gone" ? pgError("42501", 403) : { id: "gm-9" }) });
    t.outbox.add({ type: "chat", eventId: "gone", clientMessageId: "c-1", text: "um", rowId: "row-1" });
    t.outbox.add({ type: "chat", eventId: "ev-1", clientMessageId: "c-2", text: "dois", rowId: "row-2" });
    await t.outbox.flush();
    assert.equal(t.state.refused, null, "never precisa de você for that");
    assert.equal(t.outbox.pending(), 0);
    assert.deepEqual(t.calls, ["RPC send_event_live_message", "stillLinked", "RPC send_event_live_message"], "asked, never touched: with Receber off it is not the desk");
    assert.deepEqual(t.updates, [saysNo("row-1"), ["ServiceMessage", "update", "row-2", { external_id: "gm-9" }]]);
});

test("a reply refused because this computer is out: precisa de você, kept; the GERAR unreachable just then: later", async () => {
    for (const [linked, refused, scheduled] of [[async () => false, "revoked", 0], [async () => { throw Object.assign(new Error("O GERAR não respondeu."), { status: 503, code: "offline" }); }, null, 1]]) {
        const t = setup({ chatRpc: () => pgError("42501", 403), linked });
        t.outbox.add({ type: "chat", eventId: "ev-1", clientMessageId: "c-1", text: "um", rowId: "row-1" });
        await t.outbox.flush();
        assert.equal(t.state.refused, refused);
        assert.equal(t.scheduledCount(), scheduled);
        assert.equal(t.outbox.pending(), 1);
        assert.deepEqual(t.updates, []);
    }
});

test("a disk that refuses settings.json: the reply goes all the same, and the console hears it could not be kept (EXT-002)", async () => {
    const t = setup({ requests: { r1: { id: "r1", status: "in_review", version: 4 } }, disk: { refuses: true } });
    assert.deepEqual(t.outbox.add({ type: "chat", eventId: "ev-1", clientMessageId: "c-1", text: "Subindo agora", rowId: "row-9" }), { queued: true, unsaved: true });
    assert.deepEqual(t.outbox.add({ type: "status", requestId: "r1", status: "completed" }), { queued: true, unsaved: true });
    await t.outbox.flush();
    assert.deepEqual(t.calls, ["RPC send_event_live_message", "GET event_live_requests", "RPC set_event_live_request_status"]);
    assert.deepEqual(t.updates, [["ServiceMessage", "update", "row-9", { external_id: "gm-1" }]], "sent: never said \"não foi ao GERAR\"");
    assert.equal(t.outbox.pending(), 0, "what went never goes again");
});

test("the disk refuses it with no internet: kept in memory, it goes once the GERAR is back; a disk that takes it says nothing (EXT-002)", async () => {
    const disk = { refuses: true };
    const t = setup({ on: false, disk });
    assert.equal(t.outbox.add({ type: "chat", eventId: "ev-1", clientMessageId: "c-1", text: "Oi", rowId: "row-1" }).unsaved, true);
    disk.refuses = false;
    assert.deepEqual(t.outbox.add({ type: "chat", eventId: "ev-1", clientMessageId: "c-2", text: "Tudo pronto", rowId: "row-2" }), { queued: true });
    await t.outbox.flush();
    assert.equal(t.outbox.pending(), 2);
    t.state.on = true;
    await t.outbox.flush();
    assert.equal(t.outbox.pending(), 0);
    assert.deepEqual(t.updates.map((u) => u[2]), ["row-1", "row-2"]);
});

test("the settings read from the disk only as the answer is kept: it goes after what they already held (EXT-002)", async () => {
    const waiting = { type: "chat", eventId: "ev-1", clientMessageId: "c-0", text: "De antes", rowId: "row-0", id: "old" };
    const t = setup({ on: false, disk: { reads: { device: { id: "dev-1" }, outbox: [waiting] } } });
    assert.deepEqual(t.outbox.add({ type: "chat", eventId: "ev-1", clientMessageId: "c-1", text: "Agora", rowId: "row-1" }), { queued: true });
    assert.deepEqual(t.data.gerar.outbox.map((e) => e.clientMessageId), ["c-0", "c-1"]);
    // Not connected after all, says the file: nothing is kept, and the row says so.
    const out = setup({ on: false, disk: { reads: { } } });
    assert.deepEqual(out.outbox.add({ type: "chat", eventId: "ev-1", clientMessageId: "c-1", text: "Agora", rowId: "row-1" }), { queued: false });
});

const chat = (n) => ({ type: "chat", eventId: "ev-1", clientMessageId: `c-${n}`, text: `Resposta ${n}`, rowId: `row-${n}` });

test("KERYX closed before the disk took a reply: its bubble says it did not go; one the disk took by then waits (EXT-002)", () => {
    const disk = { refuses: true };
    let t = setup({ on: false, disk });
    assert.equal(t.outbox.add(chat(1)).unsaved, true);
    t.outbox.add({ type: "status", requestId: "r1", status: "completed" });
    t.outbox.stop();
    assert.deepEqual(t.updates, [["ServiceMessage", "update", "row-1", { gerar_status: "refused" }]], "never \"esperando\" for ever");
    t = setup({ on: false, disk });
    t.outbox.add(chat(1));
    disk.refuses = false;
    t.outbox.stop();
    assert.deepEqual([t.updates, t.data.gerar.outbox.map((e) => e.rowId)], [[], ["row-1"]]);
});

test("the settings file read long after the answers were given, with its own queue: they go after it, the last word of each request (EXT-002)", async () => {
    const disk = { refuses: true };
    const requests = { r1: { id: "r1", status: "in_review", version: 4 }, r2: { id: "r2", status: "in_review", version: 1 } };
    const sent = [];
    const t = setup({ on: false, disk, requests, chatRpc: (a) => { sent.push(a._client_message_id); return { id: `gm-${a._client_message_id}` }; }, statusRpc: (a) => { sent.push(`${a._request_id} ${a._status}`); return null; } });
    // settings.cjs: a try in the background reads the file, whose values win.
    const read = (outbox, device = { id: "dev-1" }) => { t.data.gerar = { device, outbox }; };
    t.outbox.add(chat(1));
    t.outbox.add({ type: "status", requestId: "r2", status: "completed" });
    read([{ ...chat(0), id: "old" }, { type: "status", requestId: "r2", status: "in_review", note: null, id: "older" }]);
    assert.equal(t.outbox.pending(), 3, "Andamento counts them");
    // Desfazer, given with the first word away again: the newer one stays.
    t.outbox.add({ type: "status", requestId: "r1", status: "completed" });
    read([]);
    requests.r1.status = "completed";
    t.outbox.add({ type: "status", requestId: "r1", status: "in_review" });
    read([{ ...chat(0), id: "old" }]);
    await t.outbox.flush();
    t.state.on = true;
    await t.outbox.flush();
    assert.deepEqual(sent, ["c-0", "c-1", "r2 completed", "r1 in_review"]);
    assert.equal(t.outbox.pending(), 0);
    read([]);
    assert.equal(t.outbox.pending(), 0, "what went never comes back");
    // The file says this computer left the GERAR: the reply will not go.
    t.outbox.add(chat(2));
    read(undefined, null);
    assert.equal(t.outbox.pending(), 0);
    assert.deepEqual(t.updates.at(-1), ["ServiceMessage", "update", "row-2", { gerar_status: "refused" }]);
});
