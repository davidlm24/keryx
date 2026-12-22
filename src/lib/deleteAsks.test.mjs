import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Excluir deletes for good, so it always asks first (useConfirm, the copy
// rules). The mensagens prontas and the saved timers went at the first click
// on the × beside them (UX-021). A file that deletes a row of the store has
// the question in it, or says here why not.
const NO_QUESTION = {
    "components/console/useBibleNotes.js": "a favourite is taken off by its star, a note by emptying it",
    "components/console/setlistActions.js": "takes items out of a Setlist, asked with takeOutQuestion by who calls it",
};

const src = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const files = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return e.name === "ui" ? [] : files(p);
    return /\.jsx?$/.test(e.name) ? [p] : [];
});

// The row's own delete, and a culto's with its items (bulkDelete.js).
const DELETES = /entities(\.\w+|\[\w+\])\.delete\(|\bdeleteCulto\(/;
// Most Excluir go through deleteSeveral, which asks with the `confirm` it is
// given and deletes nothing on a no (deleteRows.js).
const SHARED = /\bdeleteSeveral\(/;
const SHARED_MUTE = /\bdeleteSeveral\((?!\{\s*confirm\b)/;

test("what deletes a row asks first", () => {
    const stray = [];
    let seen = 0;
    for (const p of ["components", "pages", "hooks"].flatMap((d) => files(path.join(src, d)))) {
        const code = fs.readFileSync(p, "utf8");
        if (!DELETES.test(code) && !SHARED.test(code)) continue;
        seen += 1;
        const file = path.relative(src, p).split(path.sep).join("/");
        const asks = !DELETES.test(code) || /await (confirm|confirmAsk|ask|askConfirm|askCtx)\(/.test(code) || NO_QUESTION[file];
        if (!asks || SHARED_MUTE.test(code)) stray.push(file);
    }
    assert.deepEqual(stray, [], "ask with useConfirm (ConfirmDialog.jsx) before the delete");
    assert.ok(seen > 10, "the check finds the deletes");
});

test("the quick lists: each × asks before its own delete", () => {
    const code = fs.readFileSync(path.join(src, "components/console/QuickTools.jsx"), "utf8");
    const deletes = code.split("\n").map((l, i, all) => (/\.delete\(/.test(l) ? all.slice(Math.max(0, i - 2), i + 1).join("\n") : null)).filter(Boolean);
    assert.equal(deletes.length, 2);
    for (const d of deletes) assert.match(d, /await confirm\(deleteQuestion\(/);
});
