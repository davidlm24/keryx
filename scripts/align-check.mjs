// Marcas de outra gravação: how well the harmony carries the marks between
// two REAL recordings of the church (plan "Marcas da letra", phase 1; only
// the owner has the pairs). Decodes both files with ffmpeg, runs the same
// code the console runs (src/lib/console/audioAlign.js) and prints, per
// mark, where it landed against where it should have (the playback marked
// by hand), then the median and the worst.
//
//   node scripts/align-check.mjs <referência> <playback> <marcas.json>
//
// marcas.json: { "ref": [...], "play": [...] } — the same slides marked in
// both files, seconds or "m:ss.cc", null for a slide with no mark. "play"
// may be left out: then it only prints where each mark lands.
// ffmpeg: KERYX_FFMPEG, else vendor/youtube/ffmpeg.exe (npm run
// youtube:tools), else the one on the PATH.
// The goal (plan): median ≤ 0,3 s and no mark more than 1 s away, on pairs
// whose structure is the same.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { alignAudio, ALIGN_SR } from "../src/lib/console/audioAlign.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const [refPath, playPath, marksPath] = process.argv.slice(2);
if (!refPath || !playPath || !marksPath) {
    console.error("Uso: node scripts/align-check.mjs <referência> <playback> <marcas.json>");
    process.exit(2);
}

function ffmpegPath() {
    if (process.env.KERYX_FFMPEG) return process.env.KERYX_FFMPEG;
    const vendored = join(root, "vendor", "youtube", process.platform === "win32" ? "ffmpeg.exe" : "ffmpeg");
    return existsSync(vendored) ? vendored : "ffmpeg";
}

// The file as mono float samples at 22 050 Hz.
function decode(file) {
    const res = spawnSync(ffmpegPath(), ["-v", "error", "-i", file, "-ac", "1", "-ar", String(ALIGN_SR), "-f", "f32le", "-"], { maxBuffer: 1 << 30 });
    if (res.error) throw new Error(`ffmpeg não abriu (${res.error.message}). Rode npm run youtube:tools ou ponha o ffmpeg no PATH.`);
    if (res.status !== 0) throw new Error(`ffmpeg não leu ${file}: ${String(res.stderr).trim()}`);
    const buf = res.stdout;
    return new Float32Array(buf.buffer, buf.byteOffset, Math.floor(buf.length / 4));
}

// "1:02.35", "62.35", 62.35 or null -> seconds | null.
function secs(v) {
    if (v === null || v === undefined || v === "") return null;
    if (typeof v === "number") return v;
    const m = /^(?:(\d+):)?(\d+(?:[.,]\d+)?)$/.exec(String(v).trim());
    return m ? (m[1] ? Number(m[1]) * 60 : 0) + Number(m[2].replace(",", ".")) : null;
}
const dec = (v, n = 2) => v.toFixed(n).replace(".", ",");
const fmt = (t) => (Number.isFinite(t) ? `${Math.floor(t / 60)}:${dec(t % 60).padStart(5, "0")}` : "—");

const marks = JSON.parse(readFileSync(marksPath, "utf8"));
const ref = (Array.isArray(marks) ? marks : marks.ref || []).map(secs);
const want = Array.isArray(marks) ? null : (marks.play || null)?.map(secs);

const t0 = Date.now();
const res = alignAudio(decode(refPath), decode(playPath), ref);
const took = ((Date.now() - t0) / 1000).toFixed(1);

const rows = [];
const errs = [];
ref.forEach((r, k) => {
    if (r === null) return;
    const got = res.starts[k];
    const exp = want?.[k] ?? null;
    const err = exp !== null && Number.isFinite(got) ? got - exp : null;
    if (err !== null) errs.push(Math.abs(err));
    rows.push([String(k + 1).padStart(3), fmt(r).padStart(8), fmt(got).padStart(8), fmt(exp).padStart(8), err === null ? "      —" : `${err >= 0 ? "+" : "−"}${dec(Math.abs(err))} s`.padStart(8), res.low[k] ? "confira" : ""]);
});
console.log(`  #  referência  playback  esperado     erro`);
for (const r of rows) console.log(r.join("  "));
console.log("");
console.log(`As gravações ${res.match ? "batem" : "NÃO batem"} · cobertura ${Math.round(res.cover * 100)} % · custo médio ${dec(res.meanD, 3)} · ${took.replace(".", ",")} s`);
if (errs.length) {
    const s = errs.slice().sort((a, b) => a - b);
    const median = s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
    const over = s.filter((e) => e > 1).length;
    console.log(`Erro: mediana ${dec(median)} s · pior ${dec(s[s.length - 1])} s · ${over} acima de 1 s (meta: mediana ≤ 0,3 s, nenhuma acima de 1 s)`);
    process.exitCode = median <= 0.3 && over === 0 ? 0 : 1;
}
