import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// "Duplo clique: Só prepara" (User.double_click, V6 = A of the vistoria of
// 2026-12-07): every list whose double click sends on air asks dblSends()
// first. The mensagens prontas did not, and a volunteer who double clicks by
// habit put "Kids, sala 3" over the lyrics (DEZ-229). A new double click asks
// dblSends(), or says here why it never sends.
const NEVER_SENDS = [
    ["components/console/kx.jsx", "onResetSize"], // the window's bar: its size
    ["components/console/kx.jsx", "onDoubleClick"], // Row: what its list gave
    ["components/console/kx.jsx", "onReset?.()"], // a splitter
    ["components/console/kx.jsx", "e.stopPropagation()"], // Tentar de novo, over the Prévia's screen
    ["components/console/CenterPanel.jsx", "e.stopPropagation()"], // the pill over the Prévia
    ["components/console/CenterPanel.jsx", "onSend"], // the Prévia's own screen, not a row
    ["components/console/Rundown.jsx", "e.stopPropagation()"], // Cancelar, over its row
    ["components/console/MediaView.jsx", "e.stopPropagation()"], // the name being typed
    ["components/console/MediaView.jsx", "setRenaming("],
    ["components/console/LyricsSearch.jsx", ""], // imports the lyrics
    ["components/console/SyncMarks.jsx", "takeChosen"], // the marks of that recording
    ["components/console/SyncView.jsx", "editSlideAt("], // the slide opens as a field
    ["components/console/ThemeStrip.jsx", "onTileDouble("], // the click waiting goes, the editor opens
    ["components/console/library/BackgroundLibrary.jsx", ""], // chooses, for whoever asked
    ["components/editor/LocalFontsDialog.jsx", ""],
    ["components/editor/ScreenEditor.jsx", "setSel("],
    ["components/editor/ThemeEditor.jsx", "PLACE_DEFAULT"],
];

const src = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const files = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return e.name === "ui" ? [] : files(p);
    return /\.jsx$/.test(e.name) ? [p] : [];
});
// The code inside each `name={…}` of a file.
function handlers(code, name) {
    const out = [];
    for (let at = code.indexOf(`${name}={`); at >= 0; at = code.indexOf(`${name}={`, at + 1)) {
        let end = at + name.length + 1;
        const from = end + 1;
        for (let depth = 0; end < code.length; end += 1) {
            if (code[end] === "{") depth += 1;
            else if (code[end] === "}" && (depth -= 1) === 0) break;
        }
        out.push(code.slice(from, end).trim());
    }
    return out;
}

test("a double click that sends on air follows the church's choice", () => {
    const stray = [];
    let asked = 0;
    for (const p of files(src)) {
        const file = path.relative(src, p).split(path.sep).join("/");
        const code = fs.readFileSync(p, "utf8");
        for (const h of handlers(code, "onDoubleClick")) {
            // Library.jsx's rows are memoized: the list reads it once and hands it down.
            if (/^!dblSends\(\) \?/.test(h) || (/^dbl \?/.test(h) && /\bdbl = [^;]*dblSends\(\)/.test(code))) { asked += 1; continue; }
            if (!NEVER_SENDS.some(([f, has]) => f === file && h.includes(has))) stray.push(`${file}: ${h}`);
        }
    }
    assert.deepEqual(stray, [], "read dblSends() (src/components/console/dblSend.js), or say in NEVER_SENDS why it does not send");
    assert.ok(asked > 10, "the check reads the handlers");
});

// The words too: a tooltip promised "dois cliques mostram nas telas" in every choice.
test("no tooltip promises a double click that only prepares", () => {
    const stray = [];
    for (const p of files(src)) {
        fs.readFileSync(p, "utf8").split("\n").forEach((line, i) => {
            if (/(dois cliques|2 cliques|duplo clique)[^"'`<]*\b(envia|enviam|mostram|projetam)\b|Enviar ao ar · duplo clique/i.test(line) && !/dblWord\(|dblSends\(\) \?/.test(line)) stray.push(`${path.relative(src, p).split(path.sep).join("/")}:${i + 1}`);
        });
    }
    assert.deepEqual(stray, [], "through dblWord (dblSend.js)");
});
