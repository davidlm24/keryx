import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

// The words on screen, read from the sources (audit 2026-12-21: names of
// buttons that moved, pt-PT forms, English words). Comments do not count; a
// word an identifier may hold is only looked for where it is said.

const ROOT = fileURLToPath(new URL("../../..", import.meta.url));

function sources(dir, out = []) {
    for (const f of readdirSync(dir)) {
        const p = join(dir, f);
        const at = relative(ROOT, p).replace(/\\/g, "/");
        if (statSync(p).isDirectory()) { if (at !== "src/components/ui" && at !== "electron/fixtures") sources(p, out); }
        else if (/\.(jsx?|mjs|cjs|json|html)$/.test(f) && !/\.test\.|smoke\.cjs$/.test(f)) out.push(at);
    }
    return out;
}
// Comments out, the lines kept where they are ("image/*" and "https://" stay).
const blank = (m) => m.replace(/[^\n]/g, "");
const code = (text) => text.replace(/(^|\n)[ \t]*\{?\/\*[\s\S]*?\*\/\}?/g, blank).replace(/(^|[ \t])\/\/.*$/gm, "");
const files = ["src", "electron", "shared"].flatMap((d) => sources(join(ROOT, d))).map((path) => ({ path, text: code(readFileSync(join(ROOT, path), "utf8")) }));
const read = (path) => files.find((f) => f.path === path).text;

// [what may not be said, what to say, { only: files, not: files }]
function said(rules) {
    const bad = [];
    for (const [re, instead, { only = null, not = [] } = {}] of rules) {
        for (const f of files) {
            if ((only && !only.some((x) => f.path.includes(x))) || not.some((x) => f.path.includes(x))) continue;
            f.text.split("\n").forEach((line, i) => { const m = line.match(re); if (m) bad.push(`${f.path}:${i + 1}: ${m[0]} → ${instead}`); });
        }
    }
    return bad;
}

test("a tooltip promises the double click and Esc only as the church chose them (DEZ-230)", () => {
    assert.deepEqual(said([
        [/^(?!.*dbl(Word|Sends)\().*(duplo clique|dois cliques|2 cliques) (envia|mostra|projeta)/i, "dblWord(…), dblSend.js", { only: ["src/components/"], not: [] }],
        [/title="Enviar ao ar · duplo clique"/, "dblWord(…), dblSend.js"],
        // Over the Mídia the first Esc closes the window; elsewhere it is User.esc_key.
        [/Esc (interrompe|para a música|tira tudo)/, "o botão que para: Parar, no player; Encerrar, no Programa"],
        [/Limpar e Esc/, "Limpar e Encerrar"],
    // A ready message has no "prepare": two clicks always show it.
    ]).filter((x) => !x.includes("Clique coloca no campo")), []);
});
