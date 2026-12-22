// The church is in Brazil: at 21:30 of a Sunday UTC is already Monday (audit
// DEZ-327). Its own file, so the time zone below is this process's alone.
process.env.TZ = "America/Sao_Paulo";
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { packageFileName } from "./keryxPackage.js";
import { fileName } from "./outputsFile.js";

const SUNDAY = new Date("2026-12-20T21:30:00-03:00");
const ROOT = fileURLToPath(new URL("../../", import.meta.url));

test("a file saved on Sunday night is named Sunday", () => {
    assert.equal(packageFileName("songs", [{}, {}], SUNDAY), "keryx-2-musicas-2026-12-20.keryx");
    assert.equal(fileName(SUNDAY), "keryx-saidas-2026-12-20.json");
});

test("no day is cut out of toISOString: localDate in the pages, dayStamp in the main process", () => {
    const wrong = [];
    for (const dir of ["src", "shared", "electron"]) {
        for (const name of fs.readdirSync(path.join(ROOT, dir), { recursive: true })) {
            if (!/\.(jsx?|mjs|cjs)$/.test(name) || /\.test\./.test(name)) continue;
            const text = fs.readFileSync(path.join(ROOT, dir, name), "utf8");
            if (/toISOString\(\)\s*\.(slice|substring|substr|split|replace)\(/.test(text)) wrong.push(`${dir}/${name}`.replaceAll("\\", "/"));
        }
    }
    assert.deepEqual(wrong, []);
});
