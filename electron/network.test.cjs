const test = require("node:test");
const assert = require("node:assert/strict");
const { createNetwork } = require("./network.cjs");

function net(initial = {}, extra = {}) {
    const saved = { ...initial };
    const settings = { get: (k, d) => (k in saved ? saved[k] : d), set: (k, v) => { saved[k] = v; } };
    const quiet = { info() {}, warn() {}, error() {} };
    const n = createNetwork({ store: null, live: null, settings, distDir: "", mediaDir: "", bundledDir: "", logger: quiet, port: 0, ...extra });
    n.saved = saved;
    return n;
}

test("the PIN is shown only on demand, never in info()", async () => {
    const n = net({ network: { pin: "4821", secret: "s" } });
    const info = n.info();
    assert.equal(info.hasPin, true);
    assert.ok(!JSON.stringify(info).includes("4821"), "info() never carries the PIN");
    assert.deepEqual(await n.ops.revealPin(), { pin: "4821" });
    assert.deepEqual(await net({ network: { secret: "s" } }).ops.revealPin(), { pin: "" });
});

test("Telas na rede turned on for the first time comes with a PIN; who already uses it without one stays without (mark 35c)", async () => {
    const lan = () => { const l = { on: false, running: () => l.on, port: () => 7701, clients: () => [], start: async () => { l.on = true; return { port: 7701 }; }, stop() { l.on = false; }, dropRemotes() {}, dropScreens() {} }; return l; };
    const made = net({}, { createServer: lan });
    const info = await made.ops.setEnabled(null, true);
    assert.deepEqual([info.running, info.hasPin], [true, true]);
    const { pin } = await made.ops.revealPin();
    assert.match(pin, /^\d{6}$/);
    assert.ok(!JSON.stringify(info).includes(pin));
    // Off and on again: the same one. Taken out by the church: never made again.
    await made.ops.setEnabled(null, false);
    await made.ops.setEnabled(null, true);
    assert.equal((await made.ops.revealPin()).pin, pin);
    await made.ops.setPin(null, "");
    await made.ops.setEnabled(null, false);
    assert.equal((await made.ops.setEnabled(null, true)).hasPin, false);
    // In use before this version, on or off now, without a PIN: as it was.
    for (const enabled of [true, false]) {
        const old = net({ network: { secret: "s", enabled } }, { createServer: lan });
        await old.startIfEnabled();
        assert.equal((await old.ops.setEnabled(null, true)).hasPin, false);
    }
    // One typed before the first time stays.
    const typed = net({}, { createServer: lan });
    await typed.ops.setPin(null, "4821");
    await typed.ops.setEnabled(null, true);
    assert.equal((await typed.ops.revealPin()).pin, "4821");
});

test("a new PIN asks every screen again; the same one or none leaves them (DEZ-066)", async () => {
    let dropped = 0;
    const lan = { running: () => false, port: () => 0, clients: () => [], stop() {}, dropRemotes() {}, dropScreens: () => { dropped += 1; } };
    const n = net({ network: { secret: "s" } }, { createServer: () => lan });
    await n.ops.setPin(null, "4821");
    assert.equal(dropped, 1);
    await n.ops.setPin(null, "4821");
    assert.equal(dropped, 1, "nothing changed");
    await n.ops.setPin(null, "");
    assert.equal(dropped, 1, "no PIN: nobody has to leave");
    await n.ops.setPin(null, "1357");
    assert.equal(dropped, 2);
    await assert.rejects(n.ops.setPin(null, "12"), /4 a 8/);
    assert.equal(dropped, 2);
});

test("a PIN the disk refused to keep is in force all the same: the screens leave, and the operator hears the error (DEZ-066, DEZ-438)", async () => {
    let dropped = 0;
    const lan = { running: () => false, port: () => 0, clients: () => [], stop() {}, dropRemotes() {}, dropScreens: () => { dropped += 1; } };
    const saved = { network: { secret: "s" } };
    let refuse = "disk";
    // As settings.cjs: kept in memory and thrown, or (the file only read now) not kept at all.
    const settings = {
        get: (k, d) => saved[k] ?? d,
        set: (k, v) => { if (refuse !== "unread") saved[k] = v; if (refuse) throw Object.assign(new Error("ENOSPC: no space left on device"), { code: "ENOSPC" }); },
    };
    const n = net({}, { settings, createServer: () => lan });
    await assert.rejects(n.ops.setPin(null, "4821"), /ENOSPC/);
    assert.equal(dropped, 1);
    refuse = "unread";
    await assert.rejects(n.ops.setPin(null, "1357"), /ENOSPC/);
    assert.equal(dropped, 1, "the old PIN is still the one in force");
});

test("many wrong codes: one note on the bell, with the place to change that code (SEC-006)", () => {
    const notes = [];
    let wrong = null;
    const lan = { running: () => false, port: () => 0, clients: () => [], stop() {} };
    net({ network: { secret: "s" } }, { createServer: (o) => { wrong = o.onWrongCodes; return lan; }, notify: (n) => notes.push(n) });
    wrong("phones");
    wrong("pin");
    assert.deepEqual(notes.map((n) => [n.key, n.kind, n.action]), [["wrong-codes:phones", "warn", "settings:conexoes"], ["wrong-codes:pin", "warn", "settings:rede"]]);
    assert.match(notes[0].body, /Configurações › Conexões/);
    assert.match(notes[1].body, /Configurações › Telas na rede/);
});

test("controle remoto: off by default; on makes a code and a key; a new code or Desconectar todos signs phones out", async () => {
    const n = net({ network: { secret: "s" } });
    assert.deepEqual(n.info().remote, { enabled: false, hasCode: false });
    await n.ops.setRemote(null, true);
    const first = n.saved.network.remote;
    assert.equal(first.enabled, true);
    assert.match(first.code, /^\d{6}$/);
    assert.match(first.secret, /^[0-9a-f]{64}$/);
    assert.deepEqual(n.info().remote, { enabled: true, hasCode: true });
    assert.ok(!JSON.stringify(n.info()).includes(first.code), "info() never carries the code");
    assert.deepEqual(await n.ops.revealRemoteCode(), { code: first.code });
    // Off and on again keeps the same code (the phones sign in again).
    await n.ops.setRemote(null, false);
    await n.ops.setRemote(null, true);
    assert.equal(n.saved.network.remote.code, first.code);
    await n.ops.disconnectRemotes();
    assert.equal(n.saved.network.remote.code, first.code);
    assert.notEqual(n.saved.network.remote.secret, first.secret, "a new key: every phone's cookie stops working");
    await n.ops.newRemoteCode();
    assert.match(n.saved.network.remote.code, /^\d{6}$/);
    assert.equal(n.saved.network.pin, undefined, "the screens' PIN is untouched");
});

test("equipe: off by default; its own code and key, never the remote's code; each signs out only its phones", async () => {
    const n = net({ network: { secret: "s" } });
    assert.deepEqual(n.info().team, { enabled: false, hasCode: false });
    await n.ops.setRemote(null, true);
    await n.ops.setTeam(null, true);
    const { remote, team } = n.saved.network;
    assert.match(team.code, /^\d{6}$/);
    assert.notEqual(team.code, remote.code, "the code decides the role");
    assert.notEqual(team.secret, remote.secret);
    assert.deepEqual(n.info().team, { enabled: true, hasCode: true });
    assert.ok(!JSON.stringify(n.info()).includes(team.code), "info() never carries the code");
    assert.deepEqual(await n.ops.revealTeamCode(), { code: team.code });
    await n.ops.newTeamCode();
    assert.notEqual(n.saved.network.team.secret, team.secret);
    assert.notEqual(n.saved.network.team.code, n.saved.network.remote.code);
    assert.deepEqual(n.saved.network.remote, remote, "the Controle's code and key stay");
    await n.ops.disconnectTeam();
    assert.deepEqual(n.saved.network.remote, remote);
    await n.ops.setTeam(null, false);
    assert.equal(n.saved.network.team.enabled, false);
    assert.equal(n.saved.network.remote.enabled, true);
});

test("KERYX no celular: the main switch over the two doors; off keeps each door's code and choice", async () => {
    const n = net({ network: { secret: "s" } });
    assert.deepEqual(n.info().phones, { enabled: false }, "off by default: no door open");
    // On with no door open opens both, with codes never equal.
    await n.ops.setPhones(null, true);
    const { remote, team, phones } = n.saved.network;
    assert.deepEqual(phones, { enabled: true });
    assert.equal(remote.enabled, true);
    assert.equal(team.enabled, true);
    assert.notEqual(remote.code, team.code);
    assert.deepEqual(n.info().phones, { enabled: true });
    assert.ok(!JSON.stringify(n.info()).includes(remote.code) && !JSON.stringify(n.info()).includes(team.code), "info() never carries a code");
    // Off: both doors closed by the switch, their codes, keys and switches kept.
    await n.ops.setTeam(null, false);
    await n.ops.setPhones(null, false);
    assert.deepEqual(n.info().phones, { enabled: false });
    assert.equal(n.saved.network.remote.code, remote.code);
    assert.equal(n.saved.network.remote.secret, remote.secret);
    assert.equal(n.saved.network.remote.enabled, true);
    assert.equal(n.saved.network.team.enabled, false);
    // On again: only the door that was open (the Equipe stays off).
    await n.ops.setPhones(null, true);
    assert.equal(n.saved.network.team.enabled, false);
    assert.deepEqual(n.info().phones, { enabled: true });
    // Opening a door turns the main switch on.
    await n.ops.setPhones(null, false);
    await n.ops.setTeam(null, true);
    assert.deepEqual(n.saved.network.phones, { enabled: true });
    // Every door closed: the switch reads off.
    await n.ops.setTeam(null, false);
    await n.ops.setRemote(null, false);
    assert.deepEqual(n.info().phones, { enabled: false });
});

test("KERYX no celular: a church from before the switch keeps its open doors", () => {
    const n = net({ network: { secret: "s", team: { enabled: true, code: "975310", secret: "t" } } });
    assert.deepEqual(n.info().phones, { enabled: true });
});

test("parear por QR: a ticket only for an open door; info() lists the phones, never a key; Desconectar todos takes them, a new code keeps them", async () => {
    const n = net({ network: { secret: "s" } });
    await assert.rejects(() => n.ops.pairStart(null, { role: "control" }), /Ligue o Controle/);
    await assert.rejects(() => n.ops.pairStart(null, { role: "x" }), /Porta/);
    await n.ops.setRemote(null, true);
    await n.ops.setTeam(null, true);
    const t = await n.ops.pairStart(null, { role: "control" });
    assert.match(t.path, /^\/lan\/pair\?t=[A-Za-z0-9_-]{22}$/);
    assert.equal((await n.ops.pairStatus(null, { ticket: t.ticket })).state, "waiting");
    const inv = await n.ops.pairStart(null, { role: "team", invite: true });
    assert.equal(inv.invite, true);
    assert.ok(inv.expires - Date.now() > 23 * 3600 * 1000, "an invite lasts 24 h (N9)");
    assert.equal(n.saved.network.invites.length, 1);
    assert.ok(!JSON.stringify(n.saved.network).includes(inv.ticket), "only its hash is kept");
    await n.ops.pairCancel(null, { ticket: t.ticket });
    assert.equal((await n.ops.pairStatus(null, { ticket: t.ticket })).state, "expired");
    assert.deepEqual(n.info().devices, []);
    // A phone paired (as lan.cjs would, through the same store).
    n.saved.network = { ...n.saved.network, devices: [
        { id: "a".repeat(16), role: "control", name: "Celular do Davi", hash: "1".repeat(64), createdAt: new Date().toISOString(), lastSeen: new Date().toISOString(), agent: "" },
        { id: "b".repeat(16), role: "team", name: "Tablet do louvor", hash: "2".repeat(64), createdAt: new Date(Date.now() - 60000).toISOString(), lastSeen: new Date(Date.now() - 60000).toISOString(), agent: "" },
    ] };
    const listed = n.info().devices;
    assert.deepEqual(listed.map((d) => [d.name, d.role, d.online]), [["Celular do Davi", "control", false], ["Tablet do louvor", "team", false]]);
    assert.ok(!JSON.stringify(n.info()).includes("1".repeat(64)), "never the hash");
    await n.ops.renameDevice(null, { id: "a".repeat(16), name: "Celular da Ana" });
    assert.equal(n.info().devices[0].name, "Celular da Ana");
    await n.ops.newRemoteCode();
    assert.equal(n.info().devices.length, 2, "M1 = A: a new code keeps the paired phones");
    await n.ops.disconnectTeam();
    assert.deepEqual(n.info().devices.map((d) => d.role), ["control"], "Desconectar todos takes that door's");
    await n.ops.removeDevice(null, { id: "a".repeat(16) });
    assert.deepEqual(n.info().devices, []);
});

// As settings.cjs with a disk that refuses the file: the value is in memory,
// and whoever asked hears the error.
function refusing(network) {
    const saved = { network };
    const settings = {
        get: (k, d) => saved[k] ?? d,
        set: (k, v) => { saved[k] = v; throw Object.assign(new Error("EPERM: operation not permitted, rename"), { code: "EPERM" }); },
        keep: (k, v) => { saved[k] = v; },
    };
    const did = [];
    let up = true;
    const lan = {
        running: () => up, port: () => 7701, clients: () => [], NETWORK_SCREENS: [],
        start: async () => { up = true; did.push("start"); return { port: 7701 }; }, stop: () => { up = false; did.push("stop"); },
        dropRemotes: (role) => did.push(role), dropDevice: (id) => did.push(id), dropScreens: () => did.push("screens"),
    };
    const n = net({}, { settings, createServer: () => lan });
    return { ops: n.ops, info: n.info, saved, did };
}
// Seen at the same moment: the list is newest first, and a tick between two
// of them swapped their order.
const SEEN = new Date().toISOString();
const PHONE = (id, role) => ({ id: id.repeat(16), role, name: `Celular ${id}`, hash: "1".repeat(64), createdAt: SEEN, lastSeen: SEEN, agent: "" });
const OPEN = () => ({ secret: "s", enabled: true, remote: { enabled: true, code: "111111", secret: "r" }, team: { enabled: true, code: "222222", secret: "t" }, devices: [PHONE("a", "control"), PHONE("b", "pulpit"), PHONE("c", "team")] });

test("Desconectar todos, a new code or a door off, with a disk that refuses it: every phone leaves at the first press, then the error (EXT-003)", async () => {
    let t = refusing(OPEN());
    await assert.rejects(t.ops.disconnectRemotes(), /EPERM/);
    assert.deepEqual(t.did, ["control", "pulpit"]);
    assert.deepEqual(t.saved.network.devices.map((d) => d.role), ["team"], "the paired phones went too");
    assert.notEqual(t.saved.network.remote.secret, "r", "the cookies of before stop working");

    t = refusing(OPEN());
    await assert.rejects(t.ops.disconnectTeam(), /EPERM/);
    assert.deepEqual(t.did, ["team"]);
    assert.deepEqual(t.saved.network.devices.map((d) => d.role), ["control", "pulpit"]);

    t = refusing(OPEN());
    await assert.rejects(t.ops.newRemoteCode(), /EPERM/);
    await assert.rejects(t.ops.newTeamCode(), /EPERM/);
    assert.deepEqual(t.did, ["control", "team"]);

    t = refusing(OPEN());
    await assert.rejects(t.ops.setRemote(null, false), /EPERM/);
    assert.deepEqual(t.did, ["control", "pulpit"]);
    await assert.rejects(t.ops.setTeam(null, false), /EPERM/);
    assert.deepEqual(t.did, ["control", "pulpit", "team"]);

    t = refusing(OPEN());
    await assert.rejects(t.ops.setPhones(null, false), /EPERM/);
    assert.deepEqual(t.did, ["control", "pulpit", "team"]);

    t = refusing(OPEN());
    await assert.rejects(t.ops.removeDevice(null, { id: "a".repeat(16) }), /EPERM/);
    assert.deepEqual(t.did, ["a".repeat(16)]);
});

test("the switches, with a disk that refuses them: what is in force is what they say, then the error (EXT-003)", async () => {
    const t = refusing(OPEN());
    await assert.rejects(t.ops.setEnabled(null, false), /EPERM/);
    assert.deepEqual(t.did, ["stop"]);
    await assert.rejects(t.ops.setEnabled(null, true), /EPERM/);
    assert.deepEqual(t.did, ["stop", "start"]);
    const closed = refusing({ secret: "s", phones: { enabled: false } });
    await assert.rejects(closed.ops.setPhones(null, true), /EPERM/);
    assert.deepEqual(closed.info().phones, { enabled: true }, "both doors opened, not only the switch");
    assert.equal(closed.saved.network.team.enabled, true);
    const one = refusing({ secret: "s", phones: { enabled: false } });
    await assert.rejects(one.ops.setTeam(null, true), /EPERM/);
    assert.deepEqual(one.info().phones, { enabled: true });
});

test("opening a door while the settings file is only read now: its own values stay, and no other door opens (EXT-003)", async () => {
    // As settings.cjs: the first save reads the file, whose values win, and says so.
    const late = (file) => {
        const saved = { network: { secret: "s" } };
        let read = false;
        const settings = {
            get: (k, d) => saved[k] ?? d,
            set: (k, v) => {
                if (read) { saved[k] = v; return; }
                read = true;
                saved.network = file;
                throw Object.assign(new Error("Os ajustes deste computador só foram lidos agora. Confira e tente de novo."), { status: 503 });
            },
        };
        return { n: net({}, { settings }), saved };
    };
    const closed = () => ({ secret: "s", phones: { enabled: false }, remote: { enabled: false, code: "111111", secret: "r" }, team: { enabled: true, code: "222222", secret: "t" } });
    let t = late(closed());
    await assert.rejects(t.n.ops.setRemote(null, true), /só foram lidos agora/);
    assert.deepEqual(t.saved.network, closed(), "the Equipe, left on under the main switch, does not open");
    t = late({ ...closed(), remote: { ...closed().remote, enabled: true }, team: { ...closed().team, enabled: false } });
    await assert.rejects(t.n.ops.setPhones(null, true), /só foram lidos agora/);
    assert.equal(t.saved.network.team.enabled, false);
    // The same press again does what it says.
    await t.n.ops.setPhones(null, true);
    assert.deepEqual([t.saved.network.phones.enabled, t.saved.network.remote.enabled, t.saved.network.team.enabled], [true, true, false]);
    // Celulares off keeps each door's own switch: the door asked for is on in
    // the file, and the press refused opened both by turning Celulares on.
    const off = () => ({ ...closed(), remote: { ...closed().remote, enabled: true } });
    for (const op of ["setRemote", "setTeam"]) {
        t = late(off());
        await assert.rejects(t.n.ops[op](null, true), /só foram lidos agora/);
        assert.deepEqual(t.saved.network, off(), op);
        assert.deepEqual(t.n.info().phones, { enabled: false });
        await t.n.ops[op](null, true);
        assert.deepEqual(t.n.info().phones, { enabled: true }, "asked again, over what the page now shows");
    }
    // A church from before the main switch, its doors off.
    const before = () => ({ secret: "s", remote: closed().remote, team: { ...closed().team, enabled: false } });
    t = late(before());
    await assert.rejects(t.n.ops.setPhones(null, true), /só foram lidos agora/);
    assert.deepEqual(t.saved.network, before());
});
