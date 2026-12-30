const test = require("node:test");
const assert = require("node:assert/strict");
const { createDevices, deviceName, cleanName, normalizeDevices, hashOf, TICKET_MS, MAX_DEVICES, STALE_MS, SAVE_EVERY_MS } = require("./phoneDevices.cjs");

function fixture(rows = []) {
    let saved = rows;
    let writes = 0;
    const clock = { t: Date.parse("2026-11-08T12:00:00Z") };
    const d = createDevices({ load: () => saved, save: (r) => { saved = r; writes += 1; }, now: () => clock.t });
    return { d, clock, saved: () => saved, writes: () => writes };
}

test("a ticket is for one door, opens the page without being spent, and pairs one phone only", () => {
    const { d, saved } = fixture();
    const t = d.ticket("control");
    assert.match(t.ticket, /^[A-Za-z0-9_-]{22}$/);
    assert.deepEqual(d.peek(t.ticket), { role: "control" });
    assert.deepEqual(d.peek(t.ticket), { role: "control" }, "looking is free (WhatsApp's preview)");
    assert.equal(d.status(t.ticket).state, "waiting");
    const made = d.redeem(t.ticket, { name: "  Celular\tdo João ", agent: "Mozilla/5.0 (Linux; Android 14) Chrome/130 Mobile" });
    assert.equal(made.device.name, "Celular do João");
    assert.equal(made.device.role, "control");
    assert.match(made.cookie, /^[a-f0-9]{16}\.[A-Za-z0-9_-]{43}$/);
    assert.equal(d.redeem(t.ticket, {}), null, "spent");
    assert.equal(d.peek(t.ticket), null);
    assert.deepEqual(d.status(t.ticket), { state: "done", device: { id: made.device.id, name: "Celular do João", role: "control" } });
    // Only the key's hash is kept.
    const row = saved()[0];
    assert.equal(row.hash, hashOf(made.cookie.split(".")[1]));
    assert.ok(!JSON.stringify(saved()).includes(made.cookie.split(".")[1]));
    assert.ok(!("hash" in d.list()[0]), "the console never sees the hash");
    for (const role of ["admin", "team"]) assert.throws(() => d.ticket(role), /Porta/, role);
});

// The worship team's phones left KERYX (2026-12-30): settings.json keeps what
// an older version wrote, and nothing here waits for a save to forget it.
test("phones and invites of the Equipe are ignored as they are read; its invite is only recognised", () => {
    const clock = { t: Date.parse("2026-12-30T12:00:00Z") };
    const row = (id, role) => ({ id: id.repeat(16), role, name: `Celular ${id}`, hash: hashOf("k".repeat(43)), createdAt: "2026-12-29T12:00:00.000Z", lastSeen: "2026-12-29T12:00:00.000Z", agent: "" });
    const file = {
        rows: [row("a", "team"), row("b", "control"), row("c", "pulpit")],
        invites: [{ hash: hashOf("convite-da-equipe"), role: "team", expires: clock.t + 3600000 }, { hash: hashOf("convite-velho"), role: "team", expires: clock.t - 1 }],
    };
    const before = JSON.stringify(file);
    const d = createDevices({
        load: () => file.rows, save: (r) => { file.rows = r; }, loadInvites: () => file.invites, saveInvites: (r) => { file.invites = r; },
        now: () => clock.t, log: () => {},
    });
    assert.deepEqual(d.list().map((x) => x.role).sort(), ["control", "pulpit"]);
    assert.equal(d.peek("convite-da-equipe"), null);
    assert.equal(d.redeem("convite-da-equipe", { name: "Ana" }), null);
    assert.equal(d.wasTeam("convite-da-equipe"), true);
    for (const other of ["convite-velho", "nada", "", undefined]) assert.equal(d.wasTeam(other), false, String(other));
    assert.equal(JSON.stringify(file), before, "with nothing written");
    assert.equal(d.check(`${"a".repeat(16)}.${"k".repeat(43)}`), null, "its key opens nothing");
    assert.equal(d.check(`${"b".repeat(16)}.${"k".repeat(43)}`)?.role, "control");
    // An invite made or spent meanwhile does not take the recognition away.
    const inv = d.ticket("control", { invite: true });
    assert.equal(d.wasTeam(inv.ticket), false);
    assert.equal(d.wasTeam("convite-da-equipe"), true);
    d.redeem(inv.ticket, { name: "Celular do João" });
    assert.equal(d.wasTeam("convite-da-equipe"), true);
    clock.t += 3600001;
    assert.equal(d.wasTeam("convite-da-equipe"), false, "expired as any other");
});

test("the Equipe's paired phones stay in settings.json as they were through every save: an older KERYX put back finds them", () => {
    const at = "2026-11-08T11:00:00.000Z";
    const row = (id, role) => ({ id, role, name: `Celular ${id.slice(0, 2)}`, hash: hashOf("k".repeat(43)), createdAt: at, lastSeen: at, agent: "" });
    const hers = [row("a".repeat(16), "team"), row("b".repeat(16), "team")];
    const { d, clock, saved } = fixture([hers[0], row("c".repeat(16), "control"), hers[1], row("d".repeat(16), "pulpit")]);
    const kept = () => saved().filter((x) => x.role === "team");
    d.check(`${"c".repeat(16)}.${"k".repeat(43)}`); // a tap saves its "visto há…"
    assert.deepEqual(kept(), hers);
    d.rename("c".repeat(16), "Celular do João");
    d.remove("d".repeat(16));
    for (let i = 0; i < MAX_DEVICES + 2; i += 1) { clock.t += 1000; d.redeem(d.ticket("control").ticket, { name: `P${i}` }); }
    assert.deepEqual([kept(), d.list().length, saved().length], [hers, MAX_DEVICES, MAX_DEVICES + 2], "out of the thirty");
    d.removeRole("control");
    d.flush();
    assert.deepEqual([saved(), d.list()], [hers, []]);
});

test("a ticket expires after 5 minutes; cancel and unknown read as expired", () => {
    const { d, clock } = fixture();
    const t = d.ticket("pulpit");
    clock.t += TICKET_MS + 1;
    assert.equal(d.peek(t.ticket), null);
    assert.equal(d.redeem(t.ticket, {}), null);
    assert.equal(d.status(t.ticket).state, "expired");
    const u = d.ticket("pulpit");
    d.cancel(u.ticket);
    assert.equal(d.peek(u.ticket), null);
    assert.equal(d.status("nope").state, "expired");
    // Four open at most: the oldest goes.
    const many = [1, 2, 3, 4, 5].map(() => d.ticket("control").ticket);
    assert.equal(d.peek(many[0]), null);
    assert.ok(d.peek(many[4]));
});

test("check: the right key only; it marks the phone seen and saves at most every 10 minutes", () => {
    const { d, clock, writes } = fixture();
    const { device, cookie } = d.redeem(d.ticket("pulpit").ticket, { agent: "iPhone Safari" });
    const before = writes();
    assert.equal(d.check(cookie).id, device.id);
    assert.equal(d.check(`${device.id}.${"A".repeat(43)}`), null, "a wrong key");
    assert.equal(d.check("junk"), null);
    assert.equal(d.check(""), null);
    clock.t += 60000;
    d.check(cookie);
    assert.equal(writes(), before, "seen in memory only");
    assert.equal(d.list()[0].lastSeen, new Date(clock.t).toISOString(), "the console sees it at once");
    clock.t += SAVE_EVERY_MS;
    d.check(cookie);
    assert.equal(writes(), before + 1);
});

// DEZ-438: lastSeen is saved inside the check of every request of the phone.
test("a disk that refuses the save never turns the phone away; one try every 10 minutes, saved once it can", () => {
    const start = Date.parse("2026-11-08T12:00:00Z");
    const clock = { t: start };
    let saved = [];
    let refuse = false;
    let tries = 0;
    const logs = [];
    const d = createDevices({
        load: () => saved, now: () => clock.t, log: (m) => logs.push(m),
        save: (r) => { tries += 1; if (refuse) throw Object.assign(new Error("ENOSPC: no space left"), { code: "ENOSPC" }); saved = r; },
    });
    const { device, cookie } = d.redeem(d.ticket("control").ticket, { agent: "Android" });
    refuse = true;
    tries = 0;
    clock.t += SAVE_EVERY_MS;
    assert.equal(d.check(cookie)?.id, device.id, "the phone is still itself");
    clock.t += 1000;
    assert.equal(d.check(cookie)?.id, device.id);
    assert.equal(tries, 1, "not one try per tap");
    assert.match(logs.join(), /ENOSPC/);
    assert.doesNotThrow(() => d.flush(), "nor does it hold the way out");
    // What the operator asks for still says it failed.
    assert.throws(() => d.rename(device.id, "Celular da Ana"), /ENOSPC/);
    refuse = false;
    clock.t += SAVE_EVERY_MS;
    d.check(cookie);
    assert.equal(saved[0].lastSeen, new Date(clock.t).toISOString());
});

test("rename, remove, Desconectar todos of one door; flush saves what was only seen", () => {
    const { d, clock, saved } = fixture();
    const a = d.redeem(d.ticket("control").ticket, { name: "A" });
    const b = d.redeem(d.ticket("pulpit").ticket, { name: "B" });
    const c = d.redeem(d.ticket("pulpit").ticket, { name: "C" });
    d.rename(a.device.id, "Celular do Davi");
    assert.equal(d.list().find((x) => x.id === a.device.id).name, "Celular do Davi");
    assert.throws(() => d.rename(a.device.id, "   "), /nome/);
    assert.throws(() => d.rename("0000000000000000", "x"), /não está/);
    assert.equal(d.remove(b.device.id), true);
    assert.equal(d.check(b.cookie), null, "disconnected: its key no longer opens");
    assert.deepEqual(d.removeRole("pulpit"), [c.device.id]);
    assert.deepEqual(d.list().map((x) => x.id), [a.device.id]);
    clock.t += 1000;
    d.check(a.cookie);
    d.flush();
    assert.equal(saved()[0].lastSeen, new Date(clock.t).toISOString());
});

test("a phone not seen for 180 days leaves by itself; 30 at most, the oldest seen first (M2 = A)", () => {
    const now = Date.parse("2026-11-08T12:00:00Z");
    const row = (i, daysAgo) => ({ id: i.toString(16).padStart(16, "0"), role: "control", name: `P${i}`, hash: "a".repeat(64), createdAt: "", lastSeen: new Date(now - daysAgo * 86400000).toISOString() });
    assert.deepEqual(normalizeDevices([row(1, 10), row(2, 181), { id: "x" }, null], now).map((d) => d.name), ["P1"]);
    const many = Array.from({ length: 35 }, (_, i) => row(i + 1, i));
    const kept = normalizeDevices(many, now);
    assert.equal(kept.length, MAX_DEVICES);
    assert.equal(kept.at(-1).name, "P30");
    assert.ok(STALE_MS === 180 * 86400000);
});

// DEZ-320: a PC with a dead battery starts years behind, and Windows corrects
// the clock minutes later. That morning must not sign the church's phones out.
test("a clock in the past never makes a phone look forgotten", () => {
    let saved = [];
    const clock = { t: Date.parse("2026-12-18T19:00:00Z") };
    const built = Date.parse("2026-12-01T00:00:00Z");
    const open = (floor = built) => createDevices({ load: () => saved, save: (r) => { saved = r; }, now: () => clock.t, floor });
    const friday = open();
    const a = friday.redeem(friday.ticket("pulpit").ticket, { name: "Pastor" });
    const b = friday.redeem(friday.ticket("control").ticket, { name: "Celular" });
    // Sunday, the clock at 2021: the phone's page asks, another one is paired.
    clock.t = Date.parse("2021-01-01T00:00:00Z");
    const sunday = open();
    assert.equal(sunday.check(a.cookie).lastSeen, "2026-12-18T19:00:00.000Z", "never backwards");
    const c = sunday.redeem(sunday.ticket("control").ticket, { name: "Tablet" });
    assert.equal(c.device.createdAt, "2026-12-18T19:00:00.000Z", "the latest date known, not 2021");
    sunday.flush();
    // Corrected, in that same run and in the next one.
    clock.t = Date.parse("2026-12-20T18:00:00Z");
    for (const run of [sunday, open()]) for (const x of [a, b, c]) assert.ok(run.check(x.cookie), x.device.name);
    assert.equal(saved.length, 3);
    assert.equal(sunday.check(a.cookie).lastSeen, "2026-12-20T18:00:00.000Z", "and the right date again");
});

test("a clock in the past, nothing known to compare: a phone seen in this run stays", () => {
    let saved = [];
    const clock = { t: Date.parse("2021-01-01T00:00:00Z") };
    const d = createDevices({ load: () => saved, save: (r) => { saved = r; }, now: () => clock.t });
    const a = d.redeem(d.ticket("control").ticket, { name: "Celular" });
    clock.t = Date.parse("2026-12-20T18:00:00Z");
    assert.ok(d.check(a.cookie));
    assert.equal(saved[0].lastSeen, "2026-12-20T18:00:00.000Z");
});

test("names: what a phone calls itself, and what a person types", () => {
    assert.equal(deviceName("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) AppleWebKit Version/17 Mobile Safari/604"), "iPhone · Safari");
    assert.equal(deviceName("Mozilla/5.0 (Linux; Android 14; SM-A54) AppleWebKit Chrome/130 Mobile Safari/537"), "Android · Chrome");
    assert.equal(deviceName("Mozilla/5.0 (Linux; Android 13) SamsungBrowser/23 Chrome/115 Safari/537"), "Tablet Android · Samsung Internet");
    assert.equal(deviceName(""), "Celular");
    assert.equal(cleanName("a\nb\u0000c"), "a b c");
    assert.equal(cleanName("x".repeat(60)).length, 40);
});

test("an invite link (N9): 24 hours, one phone, kept as a hash so it outlives a restart", () => {
    const { INVITE_MS, MAX_INVITES } = require("./phoneDevices.cjs");
    let saved = [];
    let invites = [];
    const clock = { t: Date.parse("2026-11-08T12:00:00Z") };
    const make = () => createDevices({ load: () => saved, save: (r) => { saved = r; }, loadInvites: () => invites, saveInvites: (r) => { invites = r; }, now: () => clock.t });
    const d = make();
    // The Púlpito is a role of its own (no code, quadro 4 = C).
    const pul = d.redeem(d.ticket("pulpit").ticket, { name: "Pr. João" });
    assert.equal(pul.device.role, "pulpit");
    assert.equal(d.check(pul.cookie).role, "pulpit");
    assert.throws(() => d.ticket("admin"), (err) => err.status === 400);
    const inv = d.ticket("control", { invite: true });
    assert.equal(inv.invite, true);
    assert.equal(inv.expires - clock.t, INVITE_MS);
    assert.ok(!JSON.stringify(invites).includes(inv.ticket), "never the ticket itself");
    // A restart: a new store reads the same invite.
    clock.t += 20 * 3600 * 1000;
    const again = make();
    assert.deepEqual(again.peek(inv.ticket), { role: "control", invite: true });
    assert.deepEqual(again.peek(inv.ticket), { role: "control", invite: true }, "looking is free (WhatsApp's preview)");
    const made = again.redeem(inv.ticket, { name: "Celular da Bia" });
    assert.equal(made.device.role, "control");
    assert.equal(again.redeem(inv.ticket, {}), null, "one phone");
    assert.deepEqual(invites, []);
    // Past 24 hours: gone.
    const late = again.ticket("control", { invite: true });
    clock.t += INVITE_MS + 1;
    assert.equal(again.peek(late.ticket), null);
    // 20 at most: the oldest goes.
    const many = Array.from({ length: MAX_INVITES + 2 }, () => again.ticket("control", { invite: true }).ticket);
    assert.equal(invites.length, MAX_INVITES);
    assert.equal(again.peek(many[0]), null);
    assert.ok(again.peek(many.at(-1)));
});

test("Conectar on the phone, with a disk that refuses the save: it gets its key all the same, and an invite is still for one phone (EXT-003)", () => {
    const kept = { rows: [], invites: [] };
    let refuse = "";
    // As settings.cjs: in memory all the same ("disk"), or not kept at all (the file only read now).
    const save = (k) => (v) => { if (refuse !== "unread") kept[k] = v; if (refuse) throw new Error("EPERM: operation not permitted, rename"); };
    const d = createDevices({ load: () => kept.rows, save: save("rows"), loadInvites: () => kept.invites, saveInvites: save("invites"), log: () => {} });
    const inv = d.ticket("pulpit", { invite: true }).ticket;
    const second = d.ticket("pulpit", { invite: true }).ticket;
    const qr = d.ticket("control").ticket;
    refuse = "disk";
    const phone = d.redeem(qr, { name: "Celular do João" });
    assert.equal(d.check(phone.cookie).name, "Celular do João");
    assert.equal(d.status(qr).state, "done");
    assert.equal(d.redeem(inv, {}).device.role, "pulpit");
    assert.equal(d.redeem(inv, {}), null, "one phone");
    refuse = "unread";
    assert.throws(() => d.redeem(second, {}), /EPERM/, "the invite would still be good for another");
    assert.throws(() => d.redeem(d.ticket("control").ticket, {}), /EPERM/, "a key nobody kept is worth nothing");
});
