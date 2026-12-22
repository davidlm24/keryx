import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { airBusy, nextFile, createStrikes, startLater, GIVES_UP } from "./backfill.js";
import { applyOp, emptyState } from "../../../shared/live-state.mjs";

const memory = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), size: () => JSON.parse(m.get("s") || "{}") }; };

test("airBusy: the Mídia's work waits for what is on the screens or sounds (PERF-008)", () => {
    const at = (...ops) => ops.reduce((s, [op, args], i) => applyOp(s, op, args, 1000 + i), emptyState(1000));
    const song = ["content.show", { kind: "lyrics", title: "Hino", slides: [{ text: "Linha" }] }];
    const clip = ["media.show", { kind: "video", url: "http://127.0.0.1:7700/media/v.mp4", title: "V" }];
    const music = ["audio.show", { kind: "audio", url: "http://127.0.0.1:7700/media/a.mp3", title: "A" }];
    const black = ["screen.set", { mode: "black" }];
    assert.equal(airBusy(null), false);
    assert.equal(airBusy(emptyState(1000)), false, "nothing on air");
    assert.equal(airBusy(at(["background.set", { kind: "image", value: "http://127.0.0.1:7700/media/f.jpg" }])), false, "the papel de parede is not a service");
    assert.equal(airBusy(at(song)), true);
    assert.equal(airBusy(at(song, black)), false, "KERYX open on the Tela preta");
    assert.equal(airBusy(at(clip, black)), true, "it plays on under the cover");
    assert.equal(airBusy(at(clip, black, ["transport", { layer: "media", action: "pause" }])), false);
    assert.equal(airBusy(at(music)), true, "a fundo musical under the sermon");
    assert.equal(airBusy(at(music, ["audio.ended", {}])), false, "a playback that reached its end stays in the player");
    assert.equal(airBusy(at(music, ["transport", { layer: "audio", action: "pause" }])), false);
});

test("nextFile: what is needed now goes first and on air too; one that took the console down goes last", () => {
    const rows = [{ id: "a" }, { id: "b" }, { id: "c" }];
    const is = (...ids) => (m) => ids.includes(m.id);
    assert.equal(nextFile(rows).id, "a");
    assert.equal(nextFile(rows, { urgent: is("c") }).id, "c");
    assert.equal(nextFile(rows, { hold: true }), null);
    assert.equal(nextFile(rows, { hold: true, urgent: is("b") }).id, "b");
    assert.equal(nextFile(rows, { strikes: (m) => (m.id === "a" ? 1 : 0) }).id, "b");
    assert.equal(nextFile([rows[0]], { strikes: () => 1 }).id, "a", "still tried once more");
    assert.equal(nextFile([]), null);
});

test("createStrikes: a file that takes the console down twice is left alone (DEZ-359)", () => {
    const storage = memory();
    // Each window that opens reads what the one before left.
    const open = () => createStrikes(storage, "s");
    let s = open();
    s.begin("p1|a.pdf");
    s.done("p1|a.pdf");
    s.begin("p2|b.pdf");
    s.leave(); // KERYX closed while it was being prepared
    assert.deepEqual(storage.size(), {}, "a finished one and a close leave nothing");

    s.begin("p1|a.pdf"); // and the page died
    s = open();
    assert.deepEqual([s.of("p1|a.pdf"), s.gaveUp("p1|a.pdf")], [1, false], "a power cut does as much: once more");
    s.begin("p1|a.pdf");
    s.leave();
    assert.equal(s.of("p1|a.pdf"), 1, "a close takes back only its own start");
    s.begin("p1|a.pdf");
    s = open();
    assert.equal(s.of("p1|a.pdf"), GIVES_UP);
    assert.equal(s.gaveUp("p1|a.pdf"), true);
    assert.equal(s.gaveUp("p1|other.pdf"), false, "Localizar… gives a new chance");
    s.forget("p1");
    assert.equal(s.gaveUp("p1|a.pdf"), false, "Tentar de novo");
});

test("createStrikes: broken or missing storage never stops the work", () => {
    const broken = createStrikes({ getItem: () => "[1", setItem: () => { throw new Error("full"); } }, "s");
    broken.begin("a|b");
    broken.done("a|b");
    broken.leave();
    assert.equal(broken.gaveUp("a|b"), false);
    const none = createStrikes(undefined, "s");
    none.begin("a|b");
    assert.equal(none.of("a|b"), 0);
});

test("startLater: after the pause, in a free moment, and it can be called off", (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const asked = [];
    const off = [];
    globalThis.requestIdleCallback = (fn, opts) => { asked.push({ fn, opts }); return asked.length; };
    globalThis.cancelIdleCallback = (id) => off.push(id);
    t.after(() => { delete globalThis.requestIdleCallback; delete globalThis.cancelIdleCallback; });
    let ran = 0;
    const cancel = startLater(() => { ran += 1; }, 300);
    t.mock.timers.tick(299);
    assert.equal(asked.length, 0);
    t.mock.timers.tick(1);
    assert.equal(asked[0].opts.timeout, 2000, "never put off for ever");
    cancel();
    assert.deepEqual([ran, off], [0, [1]]);
    startLater(() => { ran += 1; }, 300)();
    t.mock.timers.tick(1000);
    assert.equal(asked.length, 1);
    delete globalThis.requestIdleCallback;
    startLater(() => { ran += 1; }, 300);
    t.mock.timers.tick(300);
    assert.equal(ran, 1);
});

// The rules above do nothing by themselves: the hooks and the console apply them.
test("the three backfills wait for the church's air, and the heavy ones count each start", () => {
    const read = (file) => readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");
    const page = read("pages/Console.jsx");
    assert.match(page, /const airHold = useAirHold\(realAir\);/, "the real air, never the practice's");
    for (const name of ["usePosterBackfill", "useCodecBackfill", "usePagesBackfill"]) {
        assert.match(page, new RegExp(`${name}\\([^)]+, airHold\\)`), name);
        const hook = read(`hooks/${name}.js`);
        assert.match(hook, /return startLater\(/, name);
        if (name === "useCodecBackfill") continue; // a few range reads
        assert.ok(hook.indexOf("strikes.begin(stillKey(row))") > 0 && hook.indexOf("strikes.begin(") < hook.indexOf("strikes.done(stillKey(row))"), name);
    }
    // A PDF sent here, or found again here with Localizar…, does not wait for the air.
    assert.match(read("hooks/usePagesBackfill.js"), /const neededNow = \(m\) => madeHere\.has\(m\.id\)/);
    assert.match(read("components/console/locateFile.js"), /Media\.relocate\([\s\S]{0,200}if \(m\.type === "pdf"\) rememberMadeHere\(m\.id\);/);
});
