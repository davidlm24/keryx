// "Achar os cortes da letra" (owner 2026-12-16, mockup "Marcas sem IA",
// quadro D: D1 = C, D2 = B; no AI): in a video that already carries the
// lyrics, each slide of the video comes in at once, so the picture changes
// all of a sudden. The installer's ffmpeg (the YouTube tools' folder, as
// electron/lyricVideo.cjs) measures how much each frame differs from the one
// before — its `scene` score, at 10 frames a second on a 320 px copy, over
// the whole picture or only the band of the text the operator marked
// (`crop`, fractions of the frame) — and the peaks are the CUTS, which
// Marcar os tempos draws on its ruler, snaps Espaço to and can turn into
// marks ("Usar os cortes"; the rules in src/lib/console/videoCuts.js).
//
// A job per reading: start → { id }, poll → { phase, pct, cuts, error },
// cancel. The page polls (the preview server runs this same module over
// HTTP). Only a file of this computer's media folder is read.
const path = require("node:path");
const fs = require("node:fs");
const crypto = require("node:crypto");
const { spawn, spawnSync } = require("node:child_process");
const { lowPriority, halfCores } = require("./lowPriority.cjs");

const FFMPEG = process.platform === "win32" ? "ffmpeg.exe" : "ffmpeg";
const FPS = 10; // frames a second read: a cut is placed within 0,1 s
const WIDTH = 320; // the copy measured: enough for a line of text
const MIN_GAP = 0.4; // two cuts are at least this far apart (the stronger stays)
const ABS_MIN = 0.0015; // under this a change is never a cut (a 1080p frame's small text gives ~0.005)
const NOISE_K = 5; // a cut stands this many times above the picture's usual movement (its 90th percentile)
const PEER_K = 0.25; // and at least this fraction of the typical cut found
const FIRST = 0.2; // the first frames have nothing before them to differ from
const KEEP_JOBS = 8;

// ---------- pure (tested) ----------

// ffmpeg's `metadata=print:file=-` output -> [{ t, score }] in time order:
//   frame:12   pts:12      pts_time:1.2
//   lavfi.scene_score=0.004321
// A score line belongs to the frame line before it; anything else is skipped.
function parseScores(text) {
    const out = [];
    let t = null;
    for (const line of String(text || "").split(/\r?\n/)) {
        const f = /pts_time:\s*(-?[\d.]+)/.exec(line);
        if (f) { t = Number(f[1]); continue; }
        const s = /^lavfi\.scene_score=([\d.eE+-]+)/.exec(line.trim());
        if (s && Number.isFinite(t)) {
            const score = Number(s[1]);
            if (Number.isFinite(score)) out.push({ t: Math.round(t * 1000) / 1000, score });
            t = null;
        }
    }
    out.sort((a, b) => a.t - b.t);
    return out;
}

const quantile = (values, q) => {
    if (!values.length) return 0;
    const v = [...values].sort((a, b) => a - b);
    return v[Math.min(v.length - 1, Math.max(0, Math.floor(q * (v.length - 1))))];
};

// The cuts among the scores: a frame that is the strongest within MIN_GAP on
// both sides, above the noise of this video (NOISE_K × its 90th percentile,
// never under ABS_MIN) and not much weaker than the typical cut found
// (PEER_K × their median) -> [{ t, score }] in time order, scores rounded.
function pickCuts(scores, { minGap = MIN_GAP } = {}) {
    const list = (scores || []).filter((s) => Number.isFinite(s.t) && Number.isFinite(s.score) && s.t >= FIRST);
    if (!list.length) return [];
    const base = Math.max(ABS_MIN, NOISE_K * quantile(list.map((s) => s.score), 0.9));
    const peaks = list.filter((s, i) => {
        if (s.score < base) return false;
        for (let j = i - 1; j >= 0 && s.t - list[j].t < minGap; j--) if (list[j].score > s.score) return false;
        // A tie keeps the first frame of it.
        for (let j = i + 1; j < list.length && list[j].t - s.t < minGap; j++) if (list[j].score >= s.score) return false;
        return true;
    });
    if (!peaks.length) return [];
    const typical = quantile(peaks.map((p) => p.score), 0.5);
    return peaks.filter((p) => p.score >= PEER_K * typical).map((p) => ({ t: p.t, score: Math.round(p.score * 1e5) / 1e5 }));
}

// The band of the text, as fractions of the frame -> ffmpeg's crop, or ""
// for the whole picture (none, or not a real band: at least 5 % each way).
function cropFilter(crop) {
    if (!crop || typeof crop !== "object") return "";
    const n = (v) => (Number.isFinite(Number(v)) ? Number(v) : NaN);
    let x = n(crop.x), y = n(crop.y), w = n(crop.w), h = n(crop.h);
    if ([x, y, w, h].some((v) => Number.isNaN(v))) return "";
    x = Math.max(0, Math.min(1, x)); y = Math.max(0, Math.min(1, y));
    w = Math.min(1 - x, w); h = Math.min(1 - y, h);
    if (w < 0.05 || h < 0.05) return "";
    const f = (v) => v.toFixed(4);
    return `crop=iw*${f(w)}:ih*${f(h)}:iw*${f(x)}:ih*${f(y)}`;
}

// ffmpeg's arguments: the video only, its scene score per frame to stdout.
// `threads`: how many may decode it (0 = every core).
function cutsArgs({ input, crop = null, threads = 0 }) {
    const band = cropFilter(crop);
    const vf = [`fps=${FPS}`, `scale=${WIDTH}:-2`, band, "select='gte(scene,0)'", "metadata=print:file=-"].filter(Boolean).join(",");
    return ["-hide_banner", "-nostats", "-nostdin", ...(threads ? ["-threads", String(threads)] : []), "-i", input, "-an", "-sn", "-dn", "-vf", vf, "-f", "null", "-"];
}

// "Duration: 00:03:58.12," in ffmpeg's log -> seconds, or null.
function durationOf(log) {
    const m = /Duration:\s*(\d+):(\d{2}):(\d{2}(?:\.\d+)?)/.exec(String(log || ""));
    return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : null;
}

// A media URL (keryx-media://<file>, the page's http://127.0.0.1:<port>/media/<file>
// or /media/<file>) -> the path in the media folder; null for anything else
// (a YouTube link, the web, a bundled file, a name that climbs out).
function mediaFileOf(url, mediaDir) {
    const s = String(url || "");
    const m = /^keryx-media:\/\/(.+)$/.exec(s) || /^(?:https?:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?)?\/media\/(.+)$/.exec(s);
    if (!m) return null;
    let name;
    try { name = decodeURIComponent(m[1].split(/[?#]/)[0]); } catch { return null; }
    if (!name || name.includes("..") || name.startsWith("bundled/") || path.isAbsolute(name)) return null;
    return path.join(mediaDir, name);
}

// ---------- the controller ----------

// ffmpeg's whole tree goes (Windows: taskkill /T), as Exportar vídeo's Cancelar.
function killTree(p) {
    if (process.platform !== "win32") { p.kill(); return; }
    try { spawnSync("taskkill", ["/PID", String(p.pid), "/T", "/F"], { windowsHide: true }); } catch { p.kill(); }
}

function createVideoCuts({ toolsDir, mediaDir, log = console, run = spawn, kill = killTree, lower = lowPriority }) {
    const jobs = new Map();
    const ffmpegPath = () => path.join(toolsDir, FFMPEG);
    const hasFfmpeg = () => { try { return fs.existsSync(ffmpegPath()); } catch { return false; } };
    const view = (j) => ({ id: j.id, phase: j.phase, pct: j.pct, cuts: j.phase === "done" ? j.cuts : [], error: j.error || "" });
    const fail = (j, message) => { if (j.phase !== "reading") return; j.phase = "failed"; j.error = message; j.proc = null; };
    // Never one still reading: its ffmpeg would run on with nothing to stop it.
    const prune = () => { for (const [id, j] of jobs) { if (jobs.size <= KEEP_JOBS) return; if (j.phase !== "reading") jobs.delete(id); } };

    function start({ url, crop = null, duration = null } = {}) {
        if (!hasFfmpeg()) throw Object.assign(new Error("Este KERYX não trouxe o ffmpeg: os cortes do vídeo não podem ser lidos aqui."), { status: 503 });
        const file = mediaFileOf(url, mediaDir);
        if (!file) throw Object.assign(new Error("Só um vídeo do computador tem os cortes lidos."), { status: 400 });
        if (!fs.existsSync(file)) throw Object.assign(new Error("O arquivo do vídeo não está neste computador."), { status: 404 });
        const id = crypto.randomUUID();
        const j = { id, phase: "reading", pct: 0, cuts: [], error: "", proc: null, total: Number(duration) > 0 ? Number(duration) : null };
        jobs.set(id, j);
        prune();
        let out = "";
        let pending = "";
        let err = "";
        const proc = run(ffmpegPath(), cutsArgs({ input: file, crop, threads: halfCores() }), { windowsHide: true });
        lower(proc);
        j.proc = proc;
        proc.stdout.on("data", (d) => {
            const s = d.toString();
            out += s;
            // Progress: the last frame's time over the length.
            pending = (pending + s).slice(-200);
            const all = [...pending.matchAll(/pts_time:\s*([\d.]+)/g)];
            if (all.length && j.total) j.pct = Math.min(99, Math.round((Number(all[all.length - 1][1]) / j.total) * 100));
        });
        proc.stderr.on("data", (d) => {
            err = (err + d.toString()).slice(-6000);
            if (!j.total) j.total = durationOf(err);
        });
        proc.on("error", (e) => fail(j, `O ffmpeg não abriu: ${e.message}`));
        proc.on("close", (code) => {
            j.proc = null;
            if (j.phase !== "reading") return;
            if (code !== 0) { log.warn?.(`[keryx-cuts] ffmpeg ${code}: ${err}`); fail(j, "O ffmpeg não conseguiu ler este vídeo."); return; }
            j.cuts = pickCuts(parseScores(out));
            j.phase = "done";
            j.pct = 100;
        });
        return { id };
    }

    const ops = {
        status: () => ({ ffmpeg: hasFfmpeg() }),
        start,
        poll: ({ id } = {}) => {
            const j = jobs.get(id);
            if (!j) throw Object.assign(new Error("Leitura não encontrada."), { status: 404 });
            return view(j);
        },
        cancel: ({ id } = {}) => {
            const j = jobs.get(id);
            if (!j || j.phase !== "reading") return { ok: false };
            j.phase = "canceled";
            const p = j.proc;
            j.proc = null;
            if (p) kill(p);
            return { ok: true };
        },
    };
    const stop = () => { for (const j of jobs.values()) if (j.phase === "reading") ops.cancel({ id: j.id }); };
    return { ops, stop, hasFfmpeg, jobs };
}

// IPC: keryx:videoCuts { op, args } — status, start, poll, cancel.
function registerVideoCuts({ ipcMain, isTrusted, cuts, log = console }) {
    ipcMain.handle("keryx:videoCuts", async (event, payload) => {
        if (!isTrusted(event)) return { error: { message: "Origem não autorizada.", status: 403 } };
        const { op, args } = payload || {};
        if (!Object.prototype.hasOwnProperty.call(cuts.ops, op)) return { error: { message: `Operação desconhecida: ${op}.`, status: 400 } };
        try {
            return { data: await cuts.ops[op](args || {}) };
        } catch (err) {
            if (!err.status) log.error?.(`[keryx-cuts] ${op}: ${err && err.stack}`);
            return { error: { message: err.message || "Falha ao ler os cortes.", status: err.status || 500 } };
        }
    });
}

module.exports = { parseScores, pickCuts, cropFilter, cutsArgs, durationOf, mediaFileOf, createVideoCuts, registerVideoCuts, FPS, MIN_GAP };
