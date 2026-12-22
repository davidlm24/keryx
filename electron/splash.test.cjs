"use strict";
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { SIZE, STEPS, splashEnabled, splashBounds, stepOf, fontFile, createSplash, GIVE_UP_MS } = require("./splash.cjs");

test("splash: off in a smoke run and with KERYX_NO_SPLASH=1, on otherwise", () => {
    assert.equal(splashEnabled({}), true);
    assert.equal(splashEnabled({ KERYX_SMOKE: "1" }), false);
    assert.equal(splashEnabled({ KERYX_NO_SPLASH: "1" }), false);
});

test("splash: centred in the console's box, never larger than it", () => {
    assert.deepEqual(splashBounds({ x: 0, y: 0, width: 1920, height: 1040 }), { x: 700, y: 360, width: SIZE.width, height: SIZE.height });
    // The console on a second monitor to the left: the splash follows it.
    assert.deepEqual(splashBounds({ x: -1366, y: 0, width: 1366, height: 728 }), { x: -943, y: 204, width: 520, height: 320 });
    assert.deepEqual(splashBounds({ x: 10, y: 10, width: 400, height: 300 }), { x: 10, y: 10, width: 400, height: 300 });
});

test("splash: the steps move forward, in pt-BR, ending before the console", () => {
    // The order main.cjs runs them in (the opening backup waits for the outputs, 2026-11-30): out of it, the bar goes back.
    const main = fs.readFileSync(path.join(__dirname, "main.cjs"), "utf8");
    const order = [...main.matchAll(/splash\.step\("(\w+)"\)/g)].map((m) => m[1]);
    assert.deepEqual(Object.keys(STEPS), order);
    let last = 0;
    for (const id of order) {
        const s = stepOf(id);
        assert.ok(s.at > last && s.at < 1, id);
        assert.match(s.text, /…$/, id);
        last = s.at;
    }
    assert.equal(stepOf("nope"), null);
});

test("splash: the Geist file, from the source in dev or the built asset installed", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "keryx-splash-"));
    try {
        assert.equal(fontFile(root), null);
        fs.mkdirSync(path.join(root, "dist", "assets"), { recursive: true });
        fs.writeFileSync(path.join(root, "dist", "assets", "Geist-Variable-Bj2R_7yk.woff2"), "");
        assert.equal(fontFile(root), path.join(root, "dist", "assets", "Geist-Variable-Bj2R_7yk.woff2"));
        fs.mkdirSync(path.join(root, "src", "assets", "fonts"), { recursive: true });
        fs.writeFileSync(path.join(root, "src", "assets", "fonts", "Geist-Variable.woff2"), "");
        assert.equal(fontFile(root), path.join(root, "src", "assets", "fonts", "Geist-Variable.woff2"));
    } finally {
        fs.rmSync(root, { recursive: true, force: true });
    }
    // The real repository has the source file.
    assert.ok(fontFile(path.join(__dirname, "..")));
});

test("splash: the page's colours are the design system's tokens", () => {
    const html = fs.readFileSync(path.join(__dirname, "splash.html"), "utf8");
    const tokens = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "docs", "design-system", "tokens.json"), "utf8"));
    const colors = Object.fromEntries(tokens.color.tokens.map((t) => [t.name, t.value]));
    for (const name of ["bg-0", "fg-1", "brand", "on-brand", "brand-gradient"]) {
        assert.ok(colors[name], `token ${name}`);
        assert.ok(html.includes(`--${name}: ${colors[name]};`), `splash.html --${name} = ${colors[name]}`);
    }
});

// DEZ-031: a slow start (a big database, a slow disk) passed the minute, the
// splash went away and, being the only window, took KERYX with it.
test("splash: it gives up only on a console that never shows, never on a long step before it", (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    let destroyed = false;
    class FakeWindow {
        constructor() { this.webContents = { once() {}, executeJavaScript: async () => true }; }
        once() {}
        loadFile() { return Promise.resolve(); }
        isDestroyed() { return destroyed; }
        destroy() { destroyed = true; }
    }
    const splash = createSplash({ BrowserWindow: FakeWindow, box: { x: 0, y: 0, width: 1920, height: 1040 }, version: "0.2.38", appPath: os.tmpdir() });
    splash.step("data");
    splash.step("backup");
    t.mock.timers.tick(10 * GIVE_UP_MS);
    assert.equal(destroyed, false, "still saying what KERYX is busy with");
    splash.step("console");
    t.mock.timers.tick(GIVE_UP_MS - 1);
    assert.equal(destroyed, false);
    t.mock.timers.tick(1);
    assert.equal(destroyed, true);
});

// PERF-010: nobody could tell, from the church's log, which step of a slow
// opening took the time.
test("splash: as it goes, one line says how long each step took", async () => {
    let ms = 1000;
    class FakeWindow {
        constructor() { this.webContents = { once() {}, executeJavaScript: async () => true }; }
        once() {}
        loadFile() { return Promise.resolve(); }
        isDestroyed() { return false; }
        destroy() {}
    }
    const lines = [];
    const splash = createSplash({ BrowserWindow: FakeWindow, box: { x: 0, y: 0, width: 1920, height: 1040 }, version: "0.2.38", appPath: os.tmpdir(), took: (m) => lines.push(m), now: () => ms });
    ms += 250; await splash.step("data");
    ms += 640; await splash.step("live");
    ms += 90; await splash.step("console");
    ms += 2100;
    splash.close();
    splash.close();
    assert.deepEqual(lines, ["[keryx-abertura] 3080 ms: data 640, live 90, console 2100"]);
    await splash.step("console");
    assert.equal(lines.length, 1);
    const main = fs.readFileSync(path.join(__dirname, "main.cjs"), "utf8");
    assert.match(main, /createSplash\(\{[^\n]*took: /, "main keeps it in the day's log");
});
