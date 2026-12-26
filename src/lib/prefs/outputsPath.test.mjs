// The one-time moves of the old preferences (migrate.js, useMigratePrefs.js)
// are the console's alone: no screen loads them (scripts/bundle-budget.cjs has
// the outputs' budget), and leaving them out changes nothing a screen reads.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { prefsOf } from "./schema.js";
import { LEGACY, migrateLocalPrefs, withLocalPrefs } from "./migrate.js";

const { OUTPUT_PAGES } = createRequire(import.meta.url)("../../../scripts/bundle-budget.cjs");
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

// An old computer with every old key, over a profile no version of the moves
// has marked.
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

test("prefs: the console and a detached page load them before they draw", () => {
    for (const page of ["src/pages/Console.jsx", "src/pages/Janela.jsx"]) assert.match(fs.readFileSync(path.join(root, page), "utf8"), /^import .*"@\/hooks\/useMigratePrefs";/m, page);
});

test("prefs: an old profile reads the same in the console as before, and on a screen in all it draws", () => {
    assert.deepEqual(Object.keys(migrateLocalPrefs({ full_name: "Operador" }, old)).sort(), MOVED, "all the old moves fill");
    const church = { full_name: "Operador", show_item_title: false, youtube_hide_title: false, chime_on: false, chime_volume: 60, letter_keys: "shift", esc_key: "ask", clear_transition: "cut", enter_transition: "cut", transition_type: "slide", transition_ms: 200 };
    for (const user of [null, church, { ...church, prefs_version: 1 }, { ...church, prefs_version: 2 }, { ...church, bible_version: "NAA", prefs_version: null }]) {
        const desk = prefsOf(withLocalPrefs(user, old));
        assert.equal(desk.bible_version, user?.bible_version || "ARA", "the row's value wins, else this computer's");
        assert.deepEqual([desk.bible_book_names, desk.import_lines, desk.console_density, desk.console_hidden_modules], ["full", 4, "compact", ["camadas"]]);
        const screen = prefsOf(user);
        for (const key of Object.keys(desk)) if (!MOVED.includes(key)) assert.deepEqual(screen[key], desk[key], key);
    }
    // A profile already marked is read as it is, whatever this computer keeps.
    const done = { ...church, prefs_version: 3 };
    assert.equal(withLocalPrefs(done, old), done);
    assert.deepEqual(prefsOf(withLocalPrefs(done, old)), prefsOf(done));
});
