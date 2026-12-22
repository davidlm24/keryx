// node --test electron/afterBackup.test.cjs   (npm test)
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { afterBackup } = require("./afterBackup.cjs");

const later = () => { let end; const done = new Promise((resolve, reject) => { end = { resolve, reject }; }); return { done, ...end }; };
const parts = (ran, fails = "") => ["bibles", "sync", "gerar"].map((name) => () => { if (name === fails) throw new Error("não abriu"); ran.push(name); });

test("what writes by itself waits for the opening backup, in its order", async () => {
    const ran = [];
    const copy = later();
    const begun = afterBackup({ backup: () => { ran.push("backup"); return copy.done; }, parts: parts(ran) });
    assert.deepEqual(ran, ["backup"], "the copy starts at once: nothing of this session is in it");
    await new Promise((r) => setImmediate(r));
    assert.deepEqual(ran, ["backup"]);
    copy.resolve();
    await begun;
    assert.deepEqual(ran, ["backup", "bibles", "sync", "gerar"]);
});

test("a backup that fails, or a part that does, never keeps the others from starting", async () => {
    for (const backup of [() => Promise.reject(new Error("disco cheio")), () => { throw new Error("disco cheio"); }]) {
        const ran = [];
        await afterBackup({ backup, parts: parts(ran) });
        assert.deepEqual(ran, ["bibles", "sync", "gerar"]);
    }
    const ran = [];
    const said = [];
    await afterBackup({ backup: () => null, parts: parts(ran, "sync"), log: (m) => said.push(m) });
    assert.deepEqual(ran, ["bibles", "gerar"]);
    assert.match(said[0], /não abriu/);
});

test("KERYX closed during the copy: nothing starts over a store already closed", async () => {
    const ran = [];
    let quitting = false;
    const copy = later();
    const begun = afterBackup({ backup: () => copy.done, parts: parts(ran), left: () => quitting });
    quitting = true;
    copy.resolve();
    await begun;
    assert.deepEqual(ran, []);
});

// PERF-010: the console waited for the whole copy (seconds on a slow pen
// drive), the Bíblias, the sync and the GERAR.
test("the console opens without waiting for the backup, but for a restore's answer", () => {
    const main = fs.readFileSync(path.join(__dirname, "main.cjs"), "utf8");
    const begun = main.indexOf("const begun = afterBackup({");
    const made = main.indexOf("const win = createMainWindow(settings)");
    assert.ok(begun > main.indexOf("outputs.openAtLaunch("), "the congregation's screens still come first");
    assert.ok(begun < made, "the copy starts before the console can write");
    const between = main.slice(begun, made);
    assert.deepEqual(between.match(/.*await .*/g).map((l) => l.trim()), [
        "if (afterImport?.swapped) await begun;",
        'if (splash) await splash.step("console");',
    ]);
    assert.doesNotMatch(main.slice(made), /\b(?:sync|gerar|bibleSetup)\.start\(/);
});
