import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const src = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const files = fs.readdirSync(src, { recursive: true }).filter((f) => f.endsWith(".jsx"));

// onClick={remove} hands `remove` the click, so a first argument with a
// default ((k = cls) =>) never takes it: Excluir turma… asked about
// "undefined" and deleted nothing (DEZ-173). Such a handler goes in an arrow.
test("a handler whose first argument has a default is never handed the click", () => {
    const wrong = [];
    for (const f of files) {
        const code = fs.readFileSync(path.join(src, f), "utf8");
        for (const [, name] of code.matchAll(/const (\w+) = (?:useCallback\()?(?:async )?\(\w+ = /g)) {
            if (new RegExp(`\\bon(?:Click|DoubleClick|ContextMenu)=\\{${name}\\}`).test(code)) wrong.push(`${f}: ${name}`);
        }
    }
    assert.deepEqual(wrong, []);
});
