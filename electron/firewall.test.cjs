const test = require("node:test");
const assert = require("node:assert/strict");
const { createFirewall, firewallVerdict, allowArgs } = require("./firewall.cjs");

test("firewallVerdict: the 30/10 case — a Private Wi-Fi, KERYX allowed only on Public", () => {
    const v = firewallVerdict({ categories: ["Private"], rules: [{ action: "Allow", profile: "Public" }, { action: "Allow", profile: "Public" }] });
    assert.deepEqual(v, { blocked: true, profiles: ["Private"], shut: ["Private"] });
});

test("firewallVerdict: allowed where the computer is, Any included", () => {
    assert.equal(firewallVerdict({ categories: ["Private"], rules: [{ action: "Allow", profile: "Private, Public" }] }).blocked, false);
    assert.equal(firewallVerdict({ categories: ["Public", "Private"], rules: [{ action: "Allow", profile: "Any" }] }).blocked, false);
    assert.equal(firewallVerdict({ categories: ["DomainAuthenticated"], rules: [{ action: "Allow", profile: "Domain" }] }).blocked, false);
});

test("firewallVerdict: no rule at all is blocked; a Block rule wins over an Allow", () => {
    assert.equal(firewallVerdict({ categories: ["Private"], rules: [] }).blocked, true);
    assert.deepEqual(firewallVerdict({ categories: ["Private"], rules: [{ action: "Allow", profile: "Any" }, { action: "Block", profile: "Private" }] }).shut, ["Private"]);
});

test("firewallVerdict: no network, nothing to say", () => {
    assert.deepEqual(firewallVerdict({ categories: [], rules: [] }), { blocked: false, profiles: [], shut: [] });
    assert.equal(firewallVerdict().blocked, false);
});

test("allowArgs: one elevated step — KERYX's rule for every network, then away with the Block rules and the older ones", () => {
    const args = allowArgs("C:\\Program Files\\KERYX\\KERYX.exe");
    assert.match(args, /^-NoProfile -NonInteractive -ExecutionPolicy Bypass -Command "[^"]+"$/, "the script is one argument");
    assert.match(args, /\$exe = 'C:\\Program Files\\KERYX\\KERYX\.exe';/);
    assert.match(args, /-Command "\$ErrorActionPreference = 'Stop'; /, "any error ends it before the line that removes");
    assert.match(args, /New-NetFirewallRule -DisplayName 'KERYX' -Direction Inbound -Action Allow .*-Profile Private,Public,Domain -Program \$exe -ErrorAction Stop;/);
    // Only this program's, only what comes in, and never the rule just made.
    assert.match(args, /-Program \$exe .*\| Where-Object \{[^}]*Direction -eq 'Inbound'[^}]*\$_\.Name -ne \$new\.Name[^}]*Action -eq 'Block' -or \$_\.DisplayName -eq 'KERYX'[^}]*\} \| Remove-NetFirewallRule/);
    assert.ok(args.indexOf("New-NetFirewallRule") < args.indexOf("Remove-NetFirewallRule"), "a rule that cannot be made takes nothing away");
});

test("allowArgs: an odd path never leaves its quotes", () => {
    assert.match(allowArgs("C:\\Louvor & Cia\\KERYX.exe"), /\$exe = 'C:\\Louvor & Cia\\KERYX\.exe';/);
    assert.match(allowArgs("C:\\D'Ávila\\K.exe"), /\$exe = 'C:\\D''Ávila\\K\.exe';/);
    // PowerShell ends a '…' string at a curly quote too.
    assert.match(allowArgs("C:\\D\u2019Ávila\\K.exe"), /\$exe = 'C:\\D\u2019\u2019Ávila\\K\.exe';/);
    assert.throws(() => allowArgs('C:\\x" & calc'), /inválido/);
});

test("check: reads PowerShell's JSON (one rule comes as an object), the path in the environment", async () => {
    const calls = [];
    const exec = (file, args, opts, done) => { calls.push(opts.env.KERYX_FW_ARG); done(null, '{"categories":"Private","rules":{"action":"Allow","profile":"Public"}}'); };
    const fw = createFirewall({ platform: "win32", exe: "C:\\K\\KERYX.exe", exec });
    assert.deepEqual(await fw.check(), { blocked: true, profiles: ["Private"], shut: ["Private"], supported: true });
    assert.equal(calls[0], "C:\\K\\KERYX.exe");
    await fw.check();
    assert.equal(calls.length, 1, "cached for a moment");
});

test("check: a failure or another system says nothing", async () => {
    const broken = createFirewall({ platform: "win32", exec: (f, a, o, done) => done(new Error("no powershell")) });
    assert.equal((await broken.check()).blocked, false);
    assert.equal((await createFirewall({ platform: "linux" }).check()).supported, false);
});

// A Windows of our own: the rules it holds, and what the elevated step does to them.
function fakeWindows(rules) {
    const seen = [];
    const exec = (file, args, opts, done) => {
        const arg = opts.env.KERYX_FW_ARG;
        seen.push(arg);
        if (!args.some((a) => /RunAs/.test(a))) return done(null, JSON.stringify({ categories: ["Private"], rules }));
        if (/advfirewall firewall add|New-NetFirewallRule/.test(arg)) rules.push({ action: "Allow", profile: "Private, Public, Domain", name: "KERYX", fresh: true });
        if (/Remove-NetFirewallRule/.test(arg)) rules.splice(0, rules.length, ...rules.filter((r) => r.fresh || (r.action !== "Block" && r.name !== "KERYX")));
        for (const r of rules) delete r.fresh;
        done(null, "");
    };
    return { seen, rules, fw: createFirewall({ platform: "win32", exe: "C:\\K\\KERYX.exe", exec }) };
}

test("allow: elevated, then a fresh check; a refusal throws in pt-BR", async () => {
    const { fw, seen } = fakeWindows([{ action: "Allow", profile: "Public" }]);
    assert.equal((await fw.check()).blocked, true);
    assert.equal((await fw.allow()).blocked, false);
    assert.match(seen[1], /C:\\K\\KERYX.exe/);
    const no = createFirewall({ platform: "win32", exec: (f, a, o, done) => done(new Error("canceled by the user")) });
    await assert.rejects(no.allow(), /não liberou/);
});

test("allow: Windows' own Block rules (Cancelar on its question) go too, and a second click piles nothing up", async () => {
    const { fw, rules } = fakeWindows([{ action: "Block", profile: "Private" }, { action: "Block", profile: "Public" }]);
    assert.equal((await fw.check()).blocked, true);
    assert.equal((await fw.allow()).blocked, false, "the Block rules won over the new Allow");
    await fw.allow();
    assert.deepEqual(rules.map((r) => r.action), ["Allow"]);
});
