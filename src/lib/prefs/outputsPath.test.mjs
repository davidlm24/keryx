// The one-time moves of the old preferences (migrate.js, useMigratePrefs.js)
// are the console's alone: no screen loads them (scripts/bundle-budget.cjs has
// the outputs' budget), and leaving them out changes nothing a screen reads. Nor
// does a screen load the console's modules that only shared a file with
// something it draws (the pill, the player, the planner: airTitle.js and
// setlistTypes.js are what it needs of them).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { prefsOf } from "./schema.js";
import { LEGACY, PREFS_VERSION, migrateLocalPrefs, withLocalPrefs } from "./migrate.js";

const require = createRequire(import.meta.url);
const { OUTPUT_PAGES } = require("../../../scripts/bundle-budget.cjs");
const { createStore, PROFILE_ID } = require("../../../electron/db/store.cjs");
const schema = require("../../../electron/db/schema.json");
const root = fileURLToPath(new URL("../../../", import.meta.url));

// Every file the pages load: what is imported statically and, but for App.jsx's
// list of pages, what they fetch later with import().
const IMPORT = /(?:^|[\s;}])(?:import|export)\s*(?:[\w$*{][^"'`;]*?\sfrom\s*)?["']([^"'\n]+)["']/g;
const LATER = /\bimport\(\s*["']([^"'\n]+)["']/g;
function resolve(from, spec) {
    const base = spec.startsWith("@/") ? path.join(root, "src", spec.slice(2))
        : spec.startsWith("@shared/") ? path.join(root, "shared", spec.slice(8))
            : spec.startsWith(".") ? path.join(path.dirname(from), spec) : null;
    if (!base) return null; // a package, or the design system's stylesheets
    const file = ["", ".js", ".jsx", ".mjs", "/index.js"].map((end) => base + end).find((f) => fs.existsSync(f) && fs.statSync(f).isFile());
    assert.ok(file, `${path.relative(root, from)} imports ${spec}, which is not a file`);
    return file;
}
function filesOf(pages) {
    const seen = new Map();
    const stack = pages.map((p) => path.join(root, p));
    while (stack.length) {
        const file = stack.pop();
        if (seen.has(file) || !/\.(js|jsx|mjs)$/.test(file)) continue;
        const code = fs.readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/.*$/gm, "$1");
        seen.set(file, code);
        const specs = [...code.matchAll(IMPORT), ...(path.basename(file) === "App.jsx" ? [] : code.matchAll(LATER))];
        for (const [, spec] of specs) { const next = resolve(file, spec); if (next) stack.push(next); }
    }
    return new Map([...seen].map(([f, code]) => [path.relative(root, f).split(path.sep).join("/"), code]));
}

// An old computer with every old key.
const storage = {
    [LEGACY.bible]: JSON.stringify({ version: "ARA", bookNames: "full" }),
    [LEGACY.importLines]: "4",
    [LEGACY.layout("Operador")]: JSON.stringify({ density: "compact", hidden: { camadas: true } }),
};
const old = { getItem: (key) => storage[key] ?? null };
const MOVED = ["bible_book_names", "bible_version", "console_density", "console_hidden_modules", "import_lines"];

test("prefs: no screen loads the old one-time moves, nor reads a field they fill", () => {
    const files = filesOf(["src/main.jsx", ...Object.values(OUTPUT_PAGES), "src/pages/SoundEngine.jsx", "src/pages/RenderPage.jsx"]);
    assert.ok(files.has("src/hooks/useUser.js") && files.has("src/lib/prefs/schema.js") && files.has("src/components/screen/ScreenRenderer.jsx"), "the walk reaches what a screen reads");
    for (const file of ["src/hooks/useMigratePrefs.js", "src/lib/prefs/migrate.js"]) assert.equal(files.has(file), false, `a screen loads ${file}`);
    const reads = new RegExp(`\\b(${MOVED.join("|")})\\b`);
    for (const [file, code] of files) if (file !== "src/lib/prefs/schema.js") assert.doesNotMatch(code, reads, `${file} is a screen's and reads a field only the console fills on an old profile`);
});

test("the first load: a screen carries none of the console's pill, player and planner", () => {
    const { "/Remote": _phone, ...pages } = OUTPUT_PAGES; // the Controle has a player of its own
    const files = filesOf(["src/main.jsx", ...Object.values(pages), "src/pages/SoundEngine.jsx", "src/pages/RenderPage.jsx"]);
    for (const file of ["airTitle.js", "setlistTypes.js"]) assert.ok(files.has(`src/lib/console/${file}`), `the walk reaches ${file}`);
    for (const file of ["caption.js", "player.js", "setlist.js"]) assert.equal(files.has(`src/lib/console/${file}`), false, `a screen loads ${file}`);
});

test("prefs: the console and a detached page load them before they draw", () => {
    for (const page of ["src/pages/Console.jsx", "src/pages/Janela.jsx"]) assert.match(fs.readFileSync(path.join(root, page), "utf8"), /^import .*"@\/hooks\/useMigratePrefs";/m, page);
});

// The profile as the database gives it: every column there, null where nothing
// was ever written.
function profile(patch) {
    const store = createStore({ file: ":memory:", schema, log: () => {} });
    if (patch) store.call("User", "update", [PROFILE_ID, patch]);
    return { row: () => store.call("User", "get", [PROFILE_ID]), save: (p) => store.call("User", "update", [PROFILE_ID, p]) };
}
const church = { show_item_title: false, youtube_hide_title: false, chime_on: false, chime_volume: 60, letter_keys: "shift", esc_key: "ask", clear_transition: "cut", enter_transition: "cut", transition_type: "slide", transition_ms: 200 };
const moved = (prefs) => MOVED.map((key) => prefs[key]);
const HERE = ["full", "ARA", "compact", ["camadas"], 4]; // this computer's old values, in MOVED's order
const NEW = ["short", "NVI", "auto", [], 0]; // the defaults

test("prefs: an old profile's row reads the same on a screen and in the console, until the moves are written", () => {
    for (const patch of [null, church, { ...church, prefs_version: 1 }, { ...church, prefs_version: 2 }, { ...church, bible_version: "NAA" }]) {
        const { row, save } = profile(patch);
        const before = row();
        for (const key of MOVED) if (!patch?.[key]) assert.equal(before[key], null, `${key} comes empty, not absent`);
        assert.deepEqual(prefsOf(withLocalPrefs(before, old)), prefsOf(before), "the row, its empty fields too, is laid over the old values");
        // Nothing of the old computer is lost: the move still finds the empty
        // fields, and what the church has in the database wins.
        const bible = patch?.bible_version || "ARA";
        save({ ...migrateLocalPrefs(before, old), prefs_version: PREFS_VERSION });
        const after = row();
        assert.deepEqual(moved(prefsOf(after)), HERE.map((v, i) => (MOVED[i] === "bible_version" ? bible : v)));
        for (const key of Object.keys(prefsOf(after))) if (!MOVED.includes(key)) assert.deepEqual(prefsOf(after)[key], prefsOf(before)[key], key);
        // A profile already marked is read as it is, whatever this computer keeps.
        assert.equal(withLocalPrefs(after, old), after);
    }
});

test("prefs: this computer's old values fill the console only before the row is read, and nothing a screen draws", () => {
    // No copy yet, or the copy of a KERYX from before these fields existed.
    for (const copy of [null, { full_name: "Operador", ...church }]) {
        const desk = prefsOf(withLocalPrefs(copy, old));
        const screen = prefsOf(copy);
        assert.deepEqual([moved(desk), moved(screen)], [HERE, NEW]);
        for (const key of Object.keys(desk)) if (!MOVED.includes(key)) assert.deepEqual(screen[key], desk[key], key);
    }
});
