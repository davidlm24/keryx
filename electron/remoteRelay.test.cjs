const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createRemoteRelay } = require("./remoteRelay.cjs");
const { createLive, loadLiveRules } = require("./live.cjs");
const { REMOTE_ACTIONS, remoteCommand } = require("./lan.cjs");
const PROTOCOL = require("../shared/remoteProtocol.json");

const RESTARTING = "O console está reiniciando. Tente de novo em instantes.";

async function fixture({ window = true } = {}) {
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "keryx-relay-")), "live.json");
    const live = createLive({ file, rules: await loadLiveRules(), log: () => {} });
    live.call("content.show", { title: "Hino", slides: ["a", "b"] });
    live.call("alert.show", { message: "Carro com farol aceso" });
    const sent = [];
    const f = { live, sent, window };
    f.relay = createRemoteRelay({ live: () => live, send: (c) => { if (!f.window) return false; sent.push(c); return true; }, now: () => 5000 });
    return f;
}
// How long the phone waited is what matters: an answer with no console is at once.
const atOnce = (promise) => Promise.race([promise, new Promise((r) => setTimeout(r, 200, "waited"))]);

test("with the console up a command goes to it and its answer comes back", async () => {
    const { relay, live, sent } = await fixture();
    relay.listening(true);
    const p = relay.command("end", {}, { ip: "::ffff:10.0.0.2", v: 2, role: "control" });
    assert.deepEqual(sent, [{ id: 1, action: "end", args: {}, v: 2, role: "control", at: 5000 }]);
    assert.ok(live.get().content, "the console runs it, not main");
    relay.answer({ id: 1, ok: true, message: "Projeção encerrada.", data: { undo: true }, extra: 1 });
    assert.deepEqual(await p, { ok: true, message: "Projeção encerrada.", status: undefined, code: undefined, data: { undo: true } });
    relay.answer({ id: 1, ok: false }); // answered already: nothing to do
    assert.equal(relay.acted(), false);
});

test("with the console down, Encerrar, Tela preta, Logo, Limpar, Tirar o aviso and Travar run here", async () => {
    const { relay, live, sent } = await fixture();
    relay.listening(true);
    relay.gone();
    const run = (action, args = {}) => atOnce(relay.command(action, args, { v: 2, role: "control" }));

    assert.deepEqual(await run("black", { on: true }), { ok: true, message: "Celular: Tela preta ligado." });
    assert.equal(live.get().screen, "black");
    assert.equal((await run("black", { on: true })).ok, true);
    assert.equal(live.get().screen, "black", "asked again it stays");
    assert.deepEqual(await run("black"), { ok: true, message: "Celular: Tela preta desligado." }, "an old page toggles");
    assert.equal(live.get().screen, "show");
    await run("logo", { on: true });
    assert.equal(live.get().screen, "logo");
    await run("logo", { on: false });

    assert.equal((await run("alertClear")).ok, true);
    assert.equal(live.get().alert, null);
    assert.equal((await run("alertClear")).code, "nothing");

    assert.equal((await run("clear")).message, "Celular: limpou o texto.");
    assert.equal(live.get().content, null);

    live.call("content.show", { title: "Outro", slides: ["a"] });
    assert.equal((await run("lock", { locked: true })).ok, true);
    assert.equal(live.get().locked, true);
    // Everything comes off with the screens locked, as from the console.
    assert.deepEqual(await run("end"), { ok: true, message: "Projeção encerrada.", data: { undo: false } });
    assert.equal(live.get().content, null);

    assert.deepEqual(sent, [], "nothing waits for the page that is coming back");
    assert.equal(relay.acted(), true);
    assert.equal(relay.acted(), false, "told once");
    // Another fall is another story.
    await run("black", { on: true });
    relay.listening(true);
    relay.hung(true);
    assert.equal(relay.acted(), false);
});

test("everything else is told at once to try again, and changes nothing", async () => {
    const { relay, live } = await fixture();
    const rev = live.get().rev;
    const direct = new Set(["end", "black", "logo", "clear", "alertClear", "lock"]);
    for (const action of REMOTE_ACTIONS) {
        if (direct.has(action)) continue;
        assert.deepEqual(await atOnce(relay.command(action, {}, { role: "control" })), { ok: false, message: RESTARTING, status: 503, code: "busy" }, action);
    }
    // Travar only: Destravar lets new things on air again.
    assert.equal((await atOnce(relay.command("lock", { locked: false }, { role: "control" }))).message, RESTARTING);
    assert.equal(live.get().rev, rev);
    assert.equal(PROTOCOL.messages.restarting, RESTARTING);
});

test("only the Controle has the exception", async () => {
    const { relay, live } = await fixture();
    for (const role of ["team", "pulpit"]) {
        for (const action of ["end", "black", "clear"]) assert.equal((await atOnce(relay.command(action, {}, { role }))).message, RESTARTING, role);
        assert.throws(() => remoteCommand({ v: 2, action: "end" }, role), (e) => e.status === 403, "and lan.cjs refuses it before");
    }
    assert.ok(live.get().content);
});

test("a role nobody knows, or none, is refused at once: neither the console nor the exception runs it", async () => {
    for (const up of [true, false]) {
        const { relay, live, sent } = await fixture();
        relay.listening(up);
        const { rev } = live.get();
        for (const meta of [undefined, {}, { role: "" }, { role: null }, { role: "admin" }, { role: "toString" }]) {
            for (const action of ["end", "black", "next", "state"]) {
                assert.deepEqual(await atOnce(relay.command(action, {}, meta)), { ok: false, message: PROTOCOL.messages.forbidden, status: 403, code: "forbidden" }, `${JSON.stringify(meta)} ${action}`);
            }
        }
        assert.deepEqual(sent, []);
        assert.equal(live.get().rev, rev);
        assert.equal(relay.acted(), false);
    }
});

test("a page that stopped answering is down until it answers again; one that opens is until it listens", async () => {
    const { relay, sent } = await fixture();
    const goes = async () => {
        const before = sent.length;
        relay.command("next", {}, { role: "control" });
        return sent.length > before;
    };
    assert.equal(await goes(), false, "still opening");
    relay.listening(true);
    assert.equal(await goes(), true);
    relay.hung(true);
    assert.equal(await goes(), false);
    relay.hung(false);
    assert.equal(await goes(), true, "the same page goes on listening");
    relay.listening(false); // its error page
    assert.equal(await goes(), false);
    relay.hung(true);
    relay.gone();
    relay.listening(true);
    assert.equal(await goes(), true, "a new page is not the one that hung");
});

test("with no window at all the emergency still works, the rest says the console is closed", async () => {
    const f = await fixture({ window: false });
    f.relay.listening(true);
    assert.equal((await atOnce(f.relay.command("library", {}, { role: "control" }))).message, PROTOCOL.messages.consoleClosed);
    assert.equal((await atOnce(f.relay.command("end", {}, { role: "control" }))).ok, true);
    assert.equal(f.live.get().content, null);
});

// The wiring main.cjs and preload.cjs do, where no test can run them.
test("main tells the relay when the console's page goes and when it listens", () => {
    const main = fs.readFileSync(path.join(__dirname, "main.cjs"), "utf8");
    const crash = main.slice(main.indexOf("function recoverFromCrashes"), main.indexOf("function guardWindow"));
    assert.match(crash, /render-process-gone[\s\S]*?remoteRelay\?\.gone\(\)[\s\S]*?limiter\.allow/, "before anything else is decided");
    assert.match(crash, /"unresponsive"[\s\S]*?remoteRelay\?\.hung\(true\)/);
    assert.match(crash, /"responsive"[\s\S]*?remoteRelay\?\.hung\(false\)/);
    // A navigation that is refused (will-navigate) starts all the same, and the
    // page goes on listening: marked gone there, its phones would be told
    // "reiniciando" until KERYX is opened again.
    assert.match(main, /mainWindow\.webContents\.on\("did-navigate", \(\) => remoteRelay\?\.gone\(\)\)/);
    const starts = main.slice(main.indexOf('"did-start-navigation"'), main.indexOf('"did-navigate"'));
    assert.ok(starts && !starts.includes("remoteRelay"));
    assert.match(main, /ipcMain\.on\("keryx:remote:listening"/);
    const preload = fs.readFileSync(path.join(__dirname, "preload.cjs"), "utf8");
    const remote = preload.slice(preload.indexOf("remote: {"), preload.indexOf("janela: {"));
    assert.match(remote, /keryx:remote:listening", true\)[\s\S]*?keryx:remote:listening", false\)/);
});
