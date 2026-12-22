// "Exportar vídeo com a letra…" (owner 2026-11-11): a song's slides, drawn as
// the screens draw them with the theme chosen, timed by the song's marks,
// joined with its playback's sound into an MP4 the church can play anywhere
// (another computer, another church, a TV). Desktop only.
//
// How (the owner's pick, "slide images + ffmpeg"):
//   1. A hidden, offscreen 1920×1080 window loads /Render?job=<id>
//      (src/pages/RenderPage.jsx): it asks for the document ("doc"), draws
//      the background alone and then each slide as a still, and after each
//      one asks main to keep that frame ("frame", capturePage → a BMP in a
//      temp folder: its pixels as they are, for compressing one took the
//      process that carries the live changes, once a slide, DEZ-208);
//      "drawn" when the last is kept.
//   2. ffmpeg (the one the installer ships for Baixar para a Mídia,
//      resources/youtube) joins those pictures, each from its mark to the next
//      one's (segments), with a crossfade of `fade` seconds or a cut
//      (ffmpegArgs), and the playback's sound, into H.264 + AAC, 1080p30,
//      under a temporary name beside the path the save dialog gave: only a
//      whole video takes that name (keep), so the one that was there stays
//      through a Cancelar or a failure (DEZ-090).
// Progress goes to every window as keryx:lyricVideo jobs; Cancelar kills
// ffmpeg's tree, and so does closing KERYX (stop); the temp folder and the
// half video go at the end, failed or not, and the ones a crash left go at a
// later launch (leftovers.cjs).
const path = require("node:path");
const fs = require("node:fs");
const os = require("node:os");
const crypto = require("node:crypto");
const { spawn, spawnSync } = require("node:child_process");
const { retrying } = require("./retry.cjs");
const { diskIsFull } = require("./db/dbErrors.cjs");
const { lowPriority, halfCores } = require("./lowPriority.cjs");

const FFMPEG = "ffmpeg.exe";
const FPS = 30;
const MIN_SEGMENT = 0.1;
const WORK = "keryx-video-";
// The half video's path, kept in the temp folder: after a crash it is found
// by it (leftovers.cjs).
const HALF_NOTE = "half.txt";
const KEEP_JOBS = 8; // the ended ones still listed
const HALF = /\.partial\.[^.\\/]+$/;
// ffmpeg's files are still held for a moment after it is killed.
const BUSY_WAITS = [50, 150, 300];

// ---------- pure (tested) ----------

// What is on screen when: the background alone from 0 to the first slide's
// start (when the song does not start on it), then each slide from its start
// to the next one's, the last to the end of the sound. `starts`: each
// slide's start in seconds (every slide carries one on air: withFollowStarts).
// -> [{ frame: "bg" | <slide index>, from, to }]
function segments(starts, total) {
    const out = [];
    const end = Number(total) > 0 ? Number(total) : 0;
    const marks = (starts || []).map((v, i) => ({ i, t: Number.isFinite(v) ? Math.max(0, v) : null })).filter((m) => m.t !== null && m.t < end);
    marks.sort((a, b) => a.t - b.t || a.i - b.i);
    if (!marks.length) return end > 0 ? [{ frame: "bg", from: 0, to: end }] : [];
    if (marks[0].t > MIN_SEGMENT) out.push({ frame: "bg", from: 0, to: marks[0].t });
    marks.forEach((m, k) => {
        const from = k === 0 && out.length === 0 ? 0 : m.t;
        const to = k + 1 < marks.length ? marks[k + 1].t : end;
        if (to - from >= MIN_SEGMENT) out.push({ frame: m.i, from, to });
    });
    return out;
}

// The crossfade's plan: each input's length and where each fade starts, so
// every slide is fully in by its mark plus half the fade and the whole lasts
// `total`. A fade never takes more than half the shortest segment.
// -> { fade, lens: [seconds], offsets: [seconds | null] } (offsets[0] null)
function fadePlan(segs, fade) {
    const shortest = Math.min(...segs.map((s) => s.to - s.from));
    const f = segs.length > 1 && fade > 0 ? Math.max(0, Math.min(fade, shortest / 2)) : 0;
    const offsets = segs.map((s, k) => (k === 0 ? null : Math.max(0, s.from - f / 2)));
    const lens = segs.map((s, k) => {
        const start = k === 0 ? 0 : offsets[k];
        const next = k + 1 < segs.length ? offsets[k + 1] + f : s.to;
        return Math.max(MIN_SEGMENT, next - start);
    });
    return { fade: f, lens, offsets };
}

const r3 = (n) => Math.round(n * 1000) / 1000;

// The song's Início (owner 2026-11-28, "Cortar o começo da música"): the
// video leaves out the part before `from` (s in the file). Every time in
// the file's time -> the video's: the slides' starts, the length, the Fim.
// -> { starts, total, end }
function trimmed(starts, total, end, from) {
    const f = Number(from) > 0 && Number(from) < Number(total) ? Number(from) : 0;
    if (!f) return { starts, total, end };
    return {
        starts: (starts || []).map((v) => (Number.isFinite(v) ? Math.max(0, r3(v - f)) : v)),
        total: r3(Number(total) - f),
        end: end ? { ...end, at: Math.max(0, r3(end.at - f)) } : end,
    };
}
// The sound comes in over this much after the Início (songEnd.js START_FADE_MS).
const START_FADE = 0.15;

// A capture's pixels (BGRA, from the top) -> the header that makes them a BMP,
// or null when they are not that size (the PNG then).
function bmpHeader({ width, height }, bytes) {
    if (!(width > 0) || !(height > 0) || bytes !== width * height * 4) return null;
    const h = Buffer.alloc(54);
    h.write("BM", 0, "latin1");
    h.writeUInt32LE(54 + bytes, 2);
    h.writeUInt32LE(54, 10);
    h.writeUInt32LE(40, 14);
    h.writeInt32LE(width, 18);
    h.writeInt32LE(-height, 22); // negative: the first row is the top one
    h.writeUInt16LE(1, 26);
    h.writeUInt16LE(32, 28);
    h.writeUInt32LE(bytes, 34);
    return h;
}

// ffmpeg's arguments: one looped picture per segment, cut (concat) or
// crossfaded (xfade), the sound from the playback (a video's sound stream
// too; none = a silent video), H.264 yuv420p + AAC, `total` seconds, the
// progress on stdout. `frameFile(frame)` -> the picture of "bg" or a slide.
// `end` ({ at, fade } seconds, the song's Fim, owner 2026-11-12): from
// `at` the picture fades to black and the sound out, over `fade`.
// `from` (the song's Início, s in the file): the sound starts there, coming
// in over START_FADE; the times above are already the video's (trimmed).
// `threads`: how many it may use (0 = every core).
function ffmpegArgs({ segs, fade = 0, frameFile, audio, out, total, end = null, from = 0, threads = 0 }) {
    const plan = fadePlan(segs, fade);
    const args = ["-y", "-hide_banner", "-nostats", "-progress", "pipe:1", ...(threads ? ["-filter_complex_threads", String(threads)] : [])];
    segs.forEach((s, k) => args.push("-loop", "1", "-framerate", String(FPS), "-t", String(r3(plan.lens[k])), "-i", frameFile(s.frame)));
    if (audio) args.push(...(from > 0 ? ["-ss", String(r3(from))] : []), "-i", audio);
    const n = segs.length;
    const prep = segs.map((_, k) => `[${k}:v]scale=1920:1080,setsar=1,fps=${FPS},format=yuv420p[s${k}]`);
    let chain;
    if (n === 1) chain = "[s0]copy[v]";
    else if (!plan.fade) chain = `${segs.map((_, k) => `[s${k}]`).join("")}concat=n=${n}:v=1:a=0[v]`;
    else {
        const steps = [];
        for (let k = 1; k < n; k++) {
            const a = k === 1 ? "[s0]" : `[x${k - 1}]`;
            const b = k === n - 1 ? "[v]" : `[x${k}]`;
            steps.push(`${a}[s${k}]xfade=transition=fade:duration=${r3(plan.fade)}:offset=${r3(plan.offsets[k])}${b}`);
        }
        chain = steps.join(";");
    }
    const outFade = end && end.fade > 0 && end.at >= 0;
    if (outFade) chain = `${chain.replace(/\[v\]$/, "[vf]")};[vf]fade=t=out:st=${r3(end.at)}:d=${r3(end.fade)}[v]`;
    args.push("-filter_complex", [...prep, chain].join(";"), "-map", "[v]");
    const af = [from > 0 ? `afade=t=in:st=0:d=${START_FADE}` : "", outFade ? `afade=t=out:st=${r3(end.at)}:d=${r3(end.fade)}:curve=cub` : ""].filter(Boolean).join(",");
    if (audio) args.push("-map", `${n}:a:0?`, ...(af ? ["-af", af] : []), "-c:a", "aac", "-b:a", "192k");
    args.push("-c:v", "libx264", ...(threads ? ["-threads", String(threads)] : []), "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p", "-r", String(FPS), "-t", String(r3(total)), "-movflags", "+faststart", out);
    return args;
}

// The file of a song's playback: its media URL (the page's
// http://127.0.0.1:<port>/media/<file>, or keryx-media://<file>) -> the path
// in the media folder; null for anything else (a YouTube link, the web).
function mediaPathOf(url, mediaDir) {
    const s = String(url || "");
    const m = /^keryx-media:\/\/(.+)$/.exec(s) || /^https?:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?\/media\/(.+)$/.exec(s);
    if (!m) return null;
    const name = decodeURIComponent(m[1].split(/[?#]/)[0]);
    if (!name || name.includes("..") || name.startsWith("bundled/")) return null;
    return path.join(mediaDir, name);
}

// The half video beside the one chosen: the same ending, by which ffmpeg
// picks the container.
function halfOf(out, id) {
    const { dir, name, ext } = path.parse(out);
    return path.join(dir, `${name}.${String(id).slice(0, 8)}.partial${ext || ".mp4"}`);
}

// The name the save dialog proposes.
const fileNameFor = (title) => `${String(title || "Música").replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim() || "Música"} · com letra.mp4`;

// ---------- the controller ----------

const taskkill = (proc) => { try { spawnSync("taskkill", ["/PID", String(proc.pid), "/T", "/F"], { windowsHide: true }); } catch { proc.kill(); } };

// spawnProc, killTree and lower are ffmpeg's and rename the file system's,
// injected by the tests.
function createLyricVideo({ BrowserWindow, dialog, url, webPreferences, toolsDir, mediaDir, emit = () => {}, log = console, tmpRoot = os.tmpdir(), spawnProc = spawn, killTree = taskkill, lower = lowPriority, rename = fs.renameSync }) {
    const jobs = new Map();
    const ffmpegPath = () => path.join(toolsDir, FFMPEG);
    const hasFfmpeg = () => { try { return fs.existsSync(ffmpegPath()); } catch { return false; } };
    const view = (j) => ({ id: j.id, title: j.title, phase: j.phase, pct: j.pct, error: j.error || "", out: j.out, beside: Boolean(j.beside) });
    const running = (j) => j.phase === "frames" || j.phase === "encode";
    const tell = (j, patch) => {
        Object.assign(j, patch);
        if (!running(j)) j.doc = null;
        emit(view(j));
    };
    const prune = () => { for (const [id, j] of jobs) { if (jobs.size <= KEEP_JOBS) return; if (!running(j)) jobs.delete(id); } };

    function cleanup(j) {
        if (j.win && !j.win.isDestroyed()) j.win.destroy();
        j.win = null;
        // The half video first: the folder's note is how a later launch finds it.
        for (const it of [j.half, j.dir]) {
            if (it) try { retrying(() => fs.rmSync(it, { recursive: true, force: true }), BUSY_WAITS); } catch { return; /* leftovers.cjs takes them another day */ }
        }
    }
    // Canceled, or KERYX closing: nothing of it stays, and what the church
    // had under that name does.
    function abandon(j) {
        tell(j, { phase: "canceled" });
        if (j.proc) killTree(j.proc);
        cleanup(j);
    }
    // The whole video takes the name chosen. With the old one open in a player
    // (Windows refuses the rename) the new one stays beside it under a free
    // name, or under the one it has: never lost. -> its path, or null when
    // there is nothing to keep (the pen drive is out).
    function keep(j) {
        const { dir, name, ext } = path.parse(j.out);
        const free = () => { for (let n = 2; ; n += 1) { const to = path.join(dir, `${name} (${n})${ext}`); if (!fs.existsSync(to)) return to; } };
        for (const pick of [() => j.out, free]) {
            const to = pick();
            try { retrying(() => rename(j.half, to), BUSY_WAITS); return to; } catch (err) { log.warn(`[keryx-video] ${to}: ${err && err.message}`); }
        }
        if (!fs.existsSync(j.half)) return null;
        const as = j.half;
        j.half = null; // cleanup leaves it
        return as;
    }
    function fail(j, message) {
        if (j.phase === "done" || j.phase === "failed" || j.phase === "canceled") return;
        log.warn(`[keryx-video] ${j.title}: ${message}`);
        tell(j, { phase: "failed", error: message });
        cleanup(j);
    }

    async function start({ title, doc, total, fade, audioUrl, end = null, start: from = null }, owner) {
        if (!hasFfmpeg()) throw Object.assign(new Error("Este KERYX não trouxe o ffmpeg: o vídeo com a letra não pode ser feito aqui."), { status: 503 });
        const slides = doc?.content?.slides || [];
        if (!slides.length) throw Object.assign(new Error("A música não tem slides."), { status: 400 });
        const len = Number(total);
        if (!(len > 0)) throw Object.assign(new Error("A música não tem duração: preencha a duração ou escolha o playback."), { status: 400 });
        const audio = audioUrl ? mediaPathOf(audioUrl, mediaDir) : null;
        if (audioUrl && (!audio || !fs.existsSync(audio))) throw Object.assign(new Error("O arquivo do playback não está neste computador."), { status: 404 });
        const save = await dialog.showSaveDialog(owner || undefined, {
            title: "Salvar o vídeo com a letra",
            defaultPath: path.join(require("node:os").homedir(), "Videos", fileNameFor(title)),
            filters: [{ name: "Vídeo MP4", extensions: ["mp4"] }],
        });
        if (save.canceled || !save.filePath) return { canceled: true };
        const id = crypto.randomUUID();
        const dir = fs.mkdtempSync(path.join(tmpRoot, WORK));
        const endAt = end && Number(end.at) > 0 && Number(end.at) < len ? { at: Number(end.at), fade: Math.max(0, Math.min(10, Number(end.fade) || 0)) } : null;
        const startAt = Number(from) > 0 && Number(from) < len ? Number(from) : 0;
        const j = { id, title: title || "Música", doc, total: len, fade: Number(fade) || 0, end: endAt, from: startAt, audio, out: save.filePath, dir, phase: "frames", pct: 0, frames: new Map(), win: null, proc: null, half: null };
        jobs.set(id, j);
        prune();
        tell(j, {});
        const win = new BrowserWindow({
            show: false, width: 1920, height: 1080, useContentSize: true, frame: false, skipTaskbar: true, focusable: false,
            backgroundColor: "#000000", title: "KERYX · vídeo com a letra",
            webPreferences: { ...webPreferences, offscreen: true, backgroundThrottling: false },
        });
        j.win = win;
        win.webContents.on("render-process-gone", () => fail(j, "A página que desenha os slides parou."));
        win.loadURL(`${url}?job=${encodeURIComponent(id)}`).catch((err) => fail(j, `Não foi possível desenhar os slides: ${err.message}`));
        return { id };
    }

    function encode(j) {
        // Without the part before the Início: the video's own times.
        const cut = trimmed((j.doc.content.slides || []).map((s) => s.start), j.total, j.end, j.from);
        const segs = segments(cut.starts, cut.total);
        if (!segs.length) return fail(j, "Nada a gravar: confira as marcas.");
        const frameFile = (frame) => j.frames.get(String(frame));
        if (segs.some((s) => !frameFile(s.frame))) return fail(j, "Um slide não foi desenhado.");
        j.half = halfOf(j.out, j.id);
        try { fs.writeFileSync(path.join(j.dir, HALF_NOTE), j.half); } catch { /* only a crash needs it */ }
        const args = ffmpegArgs({ segs, fade: j.fade, frameFile, audio: j.audio, out: j.half, total: cut.total, end: cut.end, from: j.from, threads: halfCores() });
        tell(j, { phase: "encode", pct: 0 });
        const proc = spawnProc(ffmpegPath(), args, { windowsHide: true });
        lower(proc);
        j.proc = proc;
        let err = "";
        let buf = "";
        proc.stdout.on("data", (d) => {
            buf += d.toString();
            const lines = buf.split(/\r?\n/);
            buf = lines.pop();
            for (const line of lines) {
                const m = /^out_time_(?:us|ms)=(\d+)/.exec(line);
                if (m) tell(j, { pct: Math.min(99, Math.round((Number(m[1]) / 1e6 / cut.total) * 100)) });
            }
        });
        proc.stderr.on("data", (d) => { err = (err + d.toString()).slice(-4000); });
        proc.on("error", (e) => fail(j, `O ffmpeg não abriu: ${e.message}`));
        proc.on("close", (code) => {
            j.proc = null;
            if (j.phase === "canceled") return;
            if (code === 0) {
                const out = keep(j);
                if (!out) { fail(j, "Não foi possível salvar o vídeo na pasta escolhida."); return; }
                tell(j, { phase: "done", pct: 100, beside: out !== j.out, out });
                cleanup(j);
            } else { log.warn(`[keryx-video] ffmpeg ${code}: ${err}`); fail(j, "O ffmpeg não conseguiu fazer o vídeo."); }
        });
    }

    const ops = {
        status: () => ({ ffmpeg: hasFfmpeg() }),
        list: () => [...jobs.values()].map(view),
        // From the hidden page: the document to draw.
        doc: ({ id }) => {
            const j = jobs.get(id);
            if (!j?.doc) throw Object.assign(new Error("Trabalho não encontrado."), { status: 404 });
            return { doc: j.doc, count: (j.doc.content?.slides || []).length };
        },
        cancel: ({ id }) => {
            const j = jobs.get(id);
            if (!j || j.phase === "done" || j.phase === "failed") return { ok: false };
            abandon(j);
            return { ok: true };
        },
    };

    // The hidden page's calls carry the sender, whose frame is captured.
    async function frame(event, { id, frame }) {
        const j = jobs.get(id);
        if (!j || j.phase !== "frames" || !j.win || event.sender !== j.win.webContents) return { ok: false };
        const image = await event.sender.capturePage();
        const pixels = image.toBitmap();
        const header = bmpHeader(image.getSize(), pixels.length);
        const file = path.join(j.dir, `${frame === "bg" ? "bg" : `slide-${Number(frame)}`}.${header ? "bmp" : "png"}`);
        // Cancelar may take the folder before or while this is written.
        try {
            if (j.phase === "frames") await fs.promises.writeFile(file, header ? [header, pixels] : image.toPNG());
        } catch (err) {
            if (diskIsFull(err)) fail(j, "Falta espaço no disco deste computador para desenhar os slides. Libere espaço e tente de novo.");
            else if (j.phase === "frames") throw err;
        }
        if (!running(j)) cleanup(j);
        if (j.phase !== "frames") return { ok: false };
        j.frames.set(String(frame), file);
        const count = (j.doc.content?.slides || []).length + 1;
        tell(j, { pct: Math.round((j.frames.size / count) * 100) });
        return { ok: true };
    }
    function drawn(event, { id }) {
        const j = jobs.get(id);
        if (!j || j.phase !== "frames" || !j.win || event.sender !== j.win.webContents) return { ok: false };
        if (j.win && !j.win.isDestroyed()) j.win.destroy();
        j.win = null;
        encode(j);
        return { ok: true };
    }

    // KERYX is closing: what is being made goes.
    function stop() {
        for (const j of jobs.values()) if (running(j)) abandon(j);
    }

    return { ops, start, frame, drawn, stop, hasFfmpeg, jobs };
}

// IPC: keryx:lyricVideo { op, args } — start (the console, the save dialog
// over its window), status, list, cancel, and from the hidden page doc,
// frame and drawn.
function registerLyricVideo({ ipcMain, BrowserWindow, isTrusted, video, log = console }) {
    ipcMain.handle("keryx:lyricVideo", async (event, payload) => {
        if (!isTrusted(event)) return { error: { message: "Origem não autorizada.", status: 403 } };
        const { op, args } = payload || {};
        try {
            if (op === "start") return { data: await video.start(args || {}, BrowserWindow.fromWebContents(event.sender)) };
            if (op === "frame") return { data: await video.frame(event, args || {}) };
            if (op === "drawn") return { data: video.drawn(event, args || {}) };
            if (!Object.prototype.hasOwnProperty.call(video.ops, op)) return { error: { message: `Operação desconhecida: ${op}.`, status: 400 } };
            return { data: await video.ops[op](args || {}) };
        } catch (err) {
            if (!err.status) log.error(`[keryx-video] ${op}: ${err && err.stack}`);
            return { error: { message: err.message || "Falha no vídeo.", status: err.status || 500 } };
        }
    });
}

module.exports = { segments, fadePlan, ffmpegArgs, trimmed, mediaPathOf, fileNameFor, createLyricVideo, registerLyricVideo, FPS, WORK, HALF_NOTE, HALF };
