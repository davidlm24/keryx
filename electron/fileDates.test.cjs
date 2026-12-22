// The church is in Brazil: at 21:30 of a Sunday UTC is already Monday (audit
// DEZ-327). Its own file, so the time zone below is this process's alone.
process.env.TZ = "America/Sao_Paulo";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createStore } = require("./db/store.cjs");
const schema = require("./db/schema.json");
const { createSystem } = require("./system.cjs");
const { exportAll, stageImport, confirmPendingImport, applyPendingImport } = require("./archive.cjs");
const { createSettings } = require("./settings.cjs");

const SUNDAY = new Date("2026-12-20T21:30:15-03:00");
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "keryx-dates-"));
const quiet = { info() {}, warn() {}, error() {} };

// A system over a temp data folder whose dialogs are `dialog`.
function sys(dialog) {
    const dataDir = tmp();
    const store = createStore({ file: path.join(dataDir, "keryx.db"), schema, log: () => {} });
    const system = createSystem({
        app: { getVersion: () => "0.0.0", isPackaged: false }, dialog, shell: {}, BrowserWindow: { getFocusedWindow: () => null }, store, dataDir, mediaDir: path.join(dataDir, "media"),
        settings: { get: (k, d) => d, set() {} }, outputs: null, updater: { state: () => ({ status: "disabled" }), enabled: () => false }, logger: quiet, screen: {},
    });
    return { system, store, dataDir };
}

test("Exportar tudo and Salvar diagnóstico offer the church's date", async (t) => {
    t.mock.timers.enable({ apis: ["Date"], now: SUNDAY });
    const offered = [];
    const { system, store } = sys({ showSaveDialog: async (_w, o) => { offered.push(o.defaultPath); return { canceled: true }; } });
    await system.ops.exportAll(null);
    await system.ops.diagnostics(null);
    assert.deepEqual(offered, ["keryx-exportacao-2026-12-20.zip", "keryx-diagnostico-2026-12-20.zip"]);
    store.close();
});

test("importing says the day of the export as it was here", async () => {
    const asked = [];
    const zipFile = path.join(tmp(), "e.zip");
    const { system, store, dataDir } = sys({
        showOpenDialog: async () => ({ canceled: false, filePaths: [zipFile] }),
        showMessageBox: async (_w, o) => { asked.push(o); return { response: o.cancelId }; },
    });
    await exportAll({ store, mediaDir: path.join(dataDir, "media"), target: zipFile, now: SUNDAY });
    await system.ops.importAll(null);
    assert.match(asked[0].detail, /exportado em 20\/12\/2026/);
    store.close();
});

test("the data an import replaced, and a damaged settings.json, are set aside under the church's time", async (t) => {
    const from = tmp();
    const store = createStore({ file: path.join(from, "keryx.db"), schema, log: () => {} });
    const zipFile = path.join(tmp(), "e.zip");
    await exportAll({ store, mediaDir: path.join(from, "media"), target: zipFile });
    store.close();
    const dataDir = tmp();
    await stageImport({ zipFile, dataDir });
    confirmPendingImport(dataDir, { now: SUNDAY });
    assert.equal(path.basename(applyPendingImport(dataDir, SUNDAY).archived), "before-import-20261220-213015");

    t.mock.timers.enable({ apis: ["Date"], now: SUNDAY });
    const file = path.join(tmp(), "settings.json");
    fs.writeFileSync(file, "{ nope");
    createSettings(file, () => {}, []);
    assert.ok(fs.existsSync(path.join(path.dirname(file), "settings-corrompido-20261220-213015.json")));
});
