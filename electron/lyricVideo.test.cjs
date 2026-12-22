const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const os = require("node:os");
const { EventEmitter } = require("node:events");
const { segments, fadePlan, ffmpegArgs, mediaPathOf, fileNameFor, createLyricVideo } = require("./lyricVideo.cjs");
const { cleanLeftovers } = require("./leftovers.cjs");
const { halfCores } = require("./lowPriority.cjs");

test("segments: the background before the first mark, each slide to the next, the last to the end", () => {
    assert.deepEqual(segments([12, 20, 30], 40), [
        { frame: "bg", from: 0, to: 12 },
        { frame: 0, from: 12, to: 20 },
        { frame: 1, from: 20, to: 30 },
        { frame: 2, from: 30, to: 40 },
    ]);
    assert.deepEqual(segments([0, 10], 25), [{ frame: 0, from: 0, to: 10 }, { frame: 1, from: 10, to: 25 }], "a song that starts on its first slide has no background frame");
    assert.deepEqual(segments([5, null, 15], 20).map((s) => s.frame), ["bg", 0, 2], "a slide with no start is left out");
    assert.deepEqual(segments([5, 50], 30).map((s) => s.frame), ["bg", 0], "a start past the end is left out");
    assert.deepEqual(segments([], 10), [{ frame: "bg", from: 0, to: 10 }]);
    assert.deepEqual(segments([1, 2], 0), []);
});

test("fadePlan: every slide fully in half a fade after its mark, the whole lasting the song", () => {
    const segs = segments([10, 20], 30);
    const p = fadePlan(segs, 0.4);
    assert.equal(p.fade, 0.4);
    assert.deepEqual(p.offsets, [null, 9.8, 19.8]);
    // The stream after each xfade: offset + the next input's length; the last ends at 30.
    assert.ok(Math.abs(p.offsets[2] + p.lens[2] - 30) < 1e-9);
    // Each input is long enough for the fade that leaves it.
    assert.ok(Math.abs(p.lens[0] - (p.offsets[1] + 0.4)) < 1e-9);
    assert.ok(Math.abs(fadePlan(segments([1, 1.3], 10), 0.4).fade - 0.15) < 1e-9, "never more than half the shortest segment");
    assert.equal(fadePlan(segs, 0).fade, 0, "Corte");
});

test("ffmpegArgs: looped PNGs, xfade or concat, the sound mapped, H.264 + AAC for the song's length", () => {
    const segs = segments([10, 20], 30);
    const frameFile = (f) => `F/${f}.png`;
    const soft = ffmpegArgs({ segs, fade: 0.4, frameFile, audio: "A/play.mp3", out: "O/x.mp4", total: 30 });
    const fc = soft[soft.indexOf("-filter_complex") + 1];
    assert.match(fc, /\[s0\]\[s1\]xfade=transition=fade:duration=0\.4:offset=9\.8\[x1\]/);
    assert.match(fc, /\[x1\]\[s2\]xfade=transition=fade:duration=0\.4:offset=19\.8\[v\]/);
    assert.deepEqual(soft.filter((a) => a.endsWith(".png")), ["F/bg.png", "F/0.png", "F/1.png"]);
    assert.ok(soft.includes("3:a:0?"), "the sound is the input after the pictures, optional");
    assert.equal(soft[soft.indexOf("-t", soft.lastIndexOf("-r")) + 1], "30");
    assert.equal(soft.at(-1), "O/x.mp4");
    const cut = ffmpegArgs({ segs, fade: 0, frameFile, audio: null, out: "O/x.mp4", total: 30 });
    assert.match(cut[cut.indexOf("-filter_complex") + 1], /\[s0\]\[s1\]\[s2\]concat=n=3:v=1:a=0\[v\]/);
    assert.ok(!cut.some((a) => /:a:0\?/.test(a)), "no sound: a silent video");
});

test("mediaPathOf: only this computer's media files; fileNameFor: a name Windows takes", () => {
    const dir = path.join("C:", "data", "media");
    assert.equal(mediaPathOf("http://127.0.0.1:7700/media/abc%20d.mp3", dir), path.join(dir, "abc d.mp3"));
    assert.equal(mediaPathOf("keryx-media://x.mp4", dir), path.join(dir, "x.mp4"));
    assert.equal(mediaPathOf("https://youtu.be/abc", dir), null);
    assert.equal(mediaPathOf("http://127.0.0.1:7700/media/../secret", dir), null);
    assert.equal(mediaPathOf("http://127.0.0.1:7700/media/bundled/x.webp", dir), null);
    assert.equal(fileNameFor('Eu vou: "viver"?'), "Eu vou viver · com letra.mp4");
    assert.equal(fileNameFor(""), "Música · com letra.mp4");
});

test("ffmpegArgs with the song's Fim: the picture to black and the sound out from the mark (2026-11-12)", () => {
    const segs = segments([10, 20], 33);
    const args = ffmpegArgs({ segs, fade: 0.4, frameFile: (f) => `F/${f}.png`, audio: "A/play.mp3", out: "O/x.mp4", total: 33, end: { at: 30, fade: 3 } });
    const fc = args[args.indexOf("-filter_complex") + 1];
    assert.match(fc, /xfade=transition=fade:duration=0\.4:offset=19\.8\[vf\];\[vf\]fade=t=out:st=30:d=3\[v\]$/);
    assert.equal(args[args.indexOf("-af") + 1], "afade=t=out:st=30:d=3:curve=cub");
    // One slide only, no fade: the plain chain, no audio filter.
    const one = ffmpegArgs({ segs: segments([0], 20), fade: 0, frameFile: (f) => `F/${f}.png`, audio: "A/p.mp3", out: "O/y.mp4", total: 20, end: { at: 17, fade: 0 } });
    assert.ok(!one.includes("-af"));
    assert.match(one[one.indexOf("-filter_complex") + 1], /\[s0\]copy\[v\]$/);
});

test("the song's Início: the video leaves out the part before it (2026-11-28)", () => {
    const { trimmed } = require("./lyricVideo.cjs");
    // Every time moves to the video's own: the slides, the length, the Fim.
    assert.deepEqual(trimmed([5, 20, null], 100, { at: 90, fade: 3 }, 4.5), { starts: [0.5, 15.5, null], total: 95.5, end: { at: 85.5, fade: 3 } });
    const same = trimmed([5, 20], 100, null, 0);
    assert.deepEqual(same, { starts: [5, 20], total: 100, end: null }, "no Início: as it was");
    assert.equal(trimmed([5], 10, null, 20).total, 10, "an Início past the end is ignored");
    // ffmpeg: the sound read from the Início (-ss before its -i), coming in over 0.15 s.
    const cut = trimmed([5, 20], 33, { at: 30, fade: 3 }, 4);
    const args = ffmpegArgs({ segs: segments(cut.starts, cut.total), fade: 0, frameFile: (f) => `F/${f}.png`, audio: "A/p.mp3", out: "O/x.mp4", total: cut.total, end: cut.end, from: 4 });
    const i = args.indexOf("A/p.mp3");
    assert.deepEqual(args.slice(i - 3, i + 1), ["-ss", "4", "-i", "A/p.mp3"]);
    assert.equal(args[args.indexOf("-af") + 1], "afade=t=in:st=0:d=0.15,afade=t=out:st=26:d=3:curve=cub");
    assert.equal(args[args.indexOf("-t", i) + 1], "29", "the video lasts the trimmed length");
    // An Início with no Fim: only the fade in.
    const noEnd = ffmpegArgs({ segs: segments([1], 10), fade: 0, frameFile: (f) => `F/${f}.png`, audio: "A/p.mp3", out: "O/y.mp4", total: 10, from: 2 });
    assert.equal(noEnd[noEnd.indexOf("-af") + 1], "afade=t=in:st=0:d=0.15");
    assert.ok(!ffmpegArgs({ segs: segments([1], 10), fade: 0, frameFile: (f) => `F/${f}.png`, audio: "A/p.mp3", out: "O/z.mp4", total: 10 }).includes("-ss"));
});

// What capturePage gives: 2 × 1 pixels, BGRA. Compressing it to a PNG on the
// main process is what held the live changes back (DEZ-208).
const shot = (over = {}) => ({
    getSize: () => ({ width: 2, height: 1 }),
    toBitmap: () => Buffer.from([1, 2, 3, 255, 4, 5, 6, 255]),
    toPNG: () => assert.fail("a PNG compressed on the main process"),
    ...over,
});
// The exporter over a temp folder, a window that draws nothing and an ffmpeg
// that only starts.
function rig({ held = [], image = shot() } = {}) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "keryx-lyricvideo-test-"));
    const toolsDir = path.join(root, "tools");
    const tmpRoot = path.join(root, "tmp");
    fs.mkdirSync(toolsDir);
    fs.mkdirSync(tmpRoot);
    fs.writeFileSync(path.join(toolsDir, "ffmpeg.exe"), "");
    const out = path.join(root, "Culto.mp4");
    const wins = [];
    class Win {
        constructor() {
            this.gone = false;
            this.webContents = Object.assign(new EventEmitter(), { capturePage: async () => image });
            wins.push(this);
        }
        loadURL() { return Promise.resolve(); }
        isDestroyed() { return this.gone; }
        destroy() { this.gone = true; }
    }
    const killed = [];
    const procs = [];
    const lowered = [];
    const told = [];
    const video = createLyricVideo({
        BrowserWindow: Win, dialog: { showSaveDialog: async () => ({ filePath: out }) }, url: "http://127.0.0.1/Render", webPreferences: {},
        toolsDir, mediaDir: root, tmpRoot, log: { warn() {}, error() {} }, emit: (job) => told.push(job),
        spawnProc: (exe, args) => {
            fs.writeFileSync(args.at(-1), "the new video");
            const proc = Object.assign(new EventEmitter(), { pid: 1, args, stdout: new EventEmitter(), stderr: new EventEmitter() });
            procs.push(proc);
            return proc;
        },
        killTree: (proc) => killed.push(proc.pid),
        lower: (proc) => lowered.push(proc.pid),
        // A name another program holds open: Windows refuses the rename.
        rename: (from, to) => {
            if (held.includes(path.basename(to))) throw Object.assign(new Error("EBUSY"), { code: "EBUSY" });
            fs.renameSync(from, to);
        },
    });
    const song = { title: "Canto", doc: { content: { slides: [{ text: "a", start: 0 }] } }, total: 30, fade: 0 };
    const works = () => fs.readdirSync(tmpRoot);
    const encoding = async () => {
        await video.start(song);
        const id = [...video.jobs.keys()].at(-1);
        const event = { sender: wins.at(-1).webContents };
        await video.frame(event, { id, frame: "bg" });
        await video.frame(event, { id, frame: 0 });
        video.drawn(event, { id });
        return id;
    };
    // What is beside the video: the one there before, a part of the new one.
    const beside = () => fs.readdirSync(root).filter((n) => n.endsWith(".mp4"));
    return { video, out, wins, killed, song, works, encoding, root, tmpRoot, procs, lowered, told, beside };
}

// DEZ-035: closing KERYX in the middle left the half video and the drawn
// slides behind.
test("closing KERYX during an export takes the half video, the drawn slides and ffmpeg with it", async () => {
    const r = rig();
    await r.encoding();
    assert.equal(r.works().length, 1);
    r.video.stop();
    assert.deepEqual(r.killed, [1]);
    assert.deepEqual(r.works(), []);
    assert.equal(fs.existsSync(r.out), false, "an MP4 cut short plays nowhere");
    r.video.stop(); // nothing left: nothing to do
    assert.deepEqual(r.killed, [1]);
});

// DEZ-362: what a console that loaded again asks for.
test("list gives the export being made, which cancel stops, and says where each one got to", async () => {
    const r = rig();
    const { id } = await r.video.start(r.song);
    assert.deepEqual(r.video.ops.list(), [{ id, title: "Canto", phase: "frames", pct: 0, error: "", out: r.out, beside: false }]);
    r.video.ops.cancel({ id });
    const next = await r.encoding();
    assert.deepEqual(r.video.ops.list().map((j) => [j.id, j.phase]), [[id, "canceled"], [next, "encode"]]);
    assert.deepEqual(r.video.ops.cancel({ id: next }), { ok: true });
    assert.deepEqual(r.killed, [1]);
    assert.deepEqual(r.video.ops.list().map((j) => j.phase), ["canceled", "canceled"]);
});

test("stopped, or canceled, before ffmpeg wrote anything: the file already there under that name stays", async () => {
    for (const how of ["stop", "cancel"]) {
        const r = rig();
        fs.writeFileSync(r.out, "last week's");
        const { id } = await r.video.start(r.song);
        if (how === "stop") r.video.stop(); else r.video.ops.cancel({ id });
        assert.equal(fs.readFileSync(r.out, "utf8"), "last week's", how);
        assert.deepEqual(r.works(), []);
        assert.equal(r.wins[0].gone, true);
    }
});

// DEZ-090: ffmpeg wrote straight over the video chosen, so Cancelar took last
// week's file and a failure left an MP4 that does not open under its name.
test("an export that does not end leaves the video that was there, and nothing of its own", async () => {
    const ways = {
        cancel: (r, id) => r.video.ops.cancel({ id }),
        stop: (r) => r.video.stop(),
        "exit 1": (r) => r.procs[0].emit("close", 1),
        "never opened": (r) => r.procs[0].emit("error", new Error("ENOENT")),
    };
    for (const [how, end] of Object.entries(ways)) {
        const r = rig();
        fs.writeFileSync(r.out, "last week's");
        const id = await r.encoding();
        end(r, id);
        assert.equal(fs.readFileSync(r.out, "utf8"), "last week's", how);
        assert.deepEqual(r.beside(), ["Culto.mp4"], `${how}: no half video beside it`);
        assert.deepEqual(r.works(), [], how);
    }
});

test("an export that ends takes the name chosen, over the one that was there", async () => {
    const r = rig();
    fs.writeFileSync(r.out, "last week's");
    await r.encoding();
    assert.match(path.basename(r.procs[0].args.at(-1)), /^Culto\..+\.mp4$/, "ffmpeg picks the container by the ending");
    assert.equal(fs.readFileSync(r.out, "utf8"), "last week's", "untouched while it is made");
    r.procs[0].emit("close", 0);
    assert.equal(fs.readFileSync(r.out, "utf8"), "the new video");
    assert.deepEqual(r.beside(), ["Culto.mp4"]);
    assert.deepEqual([r.told.at(-1).phase, r.told.at(-1).out, r.told.at(-1).beside], ["done", r.out, false]);
});

// DEZ-207: an export during the service took every core at the projector's own
// priority.
test("the encode runs one priority down, on half the cores", async () => {
    const r = rig();
    await r.encoding();
    assert.deepEqual(r.lowered, [1]);
    const { args } = r.procs[0];
    const half = String(halfCores());
    assert.equal(args[args.indexOf("-c:v") + 2], "-threads");
    assert.deepEqual([args[args.indexOf("-threads") + 1], args[args.indexOf("-filter_complex_threads") + 1]], [half, half]);
    r.video.stop();
});

// DEZ-208.
test("a slide is kept as it was drawn, uncompressed, off the main thread", async () => {
    const r = rig();
    const { id } = await r.video.start(r.song);
    const event = { sender: r.wins[0].webContents };
    assert.deepEqual(await r.video.frame(event, { id, frame: "bg" }), { ok: true });
    const dir = path.join(r.tmpRoot, r.works()[0]);
    const bmp = fs.readFileSync(path.join(dir, "bg.bmp"));
    assert.equal(bmp.toString("latin1", 0, 2), "BM");
    assert.deepEqual([bmp.length, bmp.readUInt32LE(2), bmp.readUInt32LE(10)], [62, 62, 54]);
    assert.deepEqual([bmp.readInt32LE(18), bmp.readInt32LE(22), bmp.readUInt16LE(28)], [2, -1, 32], "2 wide, 1 high from the top, 32 bits");
    assert.deepEqual([...bmp.subarray(54)], [1, 2, 3, 255, 4, 5, 6, 255]);
    r.video.stop();
    // Pixels that are not the size it says (another scale): the PNG, never a broken picture.
    const odd = rig({ image: shot({ getSize: () => ({ width: 1, height: 1 }), toPNG: () => Buffer.from("png") }) });
    await odd.encoding();
    assert.ok(odd.procs[0].args.some((a) => a.endsWith("slide-0.png")));
    odd.video.stop();
});

test("the disk full while the slides are drawn: it says so, at once", async (t) => {
    const r = rig();
    const { id } = await r.video.start(r.song);
    t.mock.method(fs.promises, "writeFile", async () => { throw Object.assign(new Error("ENOSPC"), { code: "ENOSPC" }); });
    assert.deepEqual(await r.video.frame({ sender: r.wins[0].webContents }, { id, frame: "bg" }), { ok: false });
    assert.equal(r.told.at(-1).phase, "failed");
    assert.match(r.told.at(-1).error, /Falta espaço no disco/);
    assert.deepEqual(r.works(), []);
});

test("Cancelar while a slide is being kept: nothing of it comes back", async () => {
    const r = rig();
    const { id } = await r.video.start(r.song);
    const keeping = r.video.frame({ sender: r.wins[0].webContents }, { id, frame: "bg" });
    await Promise.resolve();
    r.video.ops.cancel({ id });
    assert.deepEqual(await keeping, { ok: false });
    assert.deepEqual(r.works(), []);
    assert.equal(r.told.at(-1).phase, "canceled");
});

test("only the last exports are remembered, never their slides; one being made always is", async () => {
    const r = rig();
    const { id: open } = await r.video.start(r.song);
    for (let i = 0; i < 12; i++) {
        const { id } = await r.video.start(r.song);
        r.video.ops.cancel({ id });
        assert.equal(r.video.jobs.get(id).doc, null);
    }
    assert.ok(r.video.jobs.size <= 9, String(r.video.jobs.size));
    assert.equal(r.video.jobs.get(open).phase, "frames");
    assert.ok(r.video.ops.doc({ id: open }).doc);
    assert.throws(() => r.video.ops.doc({ id: [...r.video.jobs.keys()].at(-1) }), (e) => e.status === 404);
    r.video.stop();
});

test("the old video open in a player: the new one is kept under a free name, and says so", async () => {
    const r = rig({ held: ["Culto.mp4"] });
    fs.writeFileSync(r.out, "last week's");
    fs.writeFileSync(path.join(r.root, "Culto (2).mp4"), "another one");
    await r.encoding();
    r.procs[0].emit("close", 0);
    const end = r.told.at(-1);
    assert.deepEqual([end.phase, path.basename(end.out), end.beside], ["done", "Culto (3).mp4", true]);
    assert.equal(fs.readFileSync(end.out, "utf8"), "the new video");
    assert.equal(fs.readFileSync(r.out, "utf8"), "last week's");
    assert.deepEqual(r.beside().sort(), ["Culto (2).mp4", "Culto (3).mp4", "Culto.mp4"]);
});

test("what a KERYX that died left in the temp folder goes a day later, and nothing else does", async () => {
    const r = rig();
    const old = path.join(r.tmpRoot, "keryx-video-old");
    fs.mkdirSync(old);
    fs.writeFileSync(path.join(old, "bg.png"), "x");
    const twoDays = new Date(Date.now() - 2 * 86400000);
    fs.utimesSync(old, twoDays, twoDays);
    const other = path.join(r.tmpRoot, "another-program");
    fs.mkdirSync(other);
    fs.utimesSync(other, twoDays, twoDays);
    await r.video.start(r.song);
    cleanLeftovers({ dataDir: r.root, mediaDir: r.root, tmpDir: r.tmpRoot });
    assert.equal(fs.existsSync(old), false);
    assert.equal(fs.existsSync(other), true);
    assert.equal(r.works().length, 2, "the export under way keeps its folder");
    r.video.stop();
});

test("the half video of a KERYX that died goes with its folder; a file of the church named there never does", async () => {
    const r = rig();
    fs.writeFileSync(r.out, "last week's");
    await r.encoding();
    const twoDays = new Date(Date.now() - 2 * 86400000);
    const dir = path.join(r.tmpRoot, r.works()[0]);
    const clean = () => { fs.utimesSync(dir, twoDays, twoDays); cleanLeftovers({ dataDir: r.root, mediaDir: r.root, tmpDir: r.tmpRoot }); };
    assert.equal(r.beside().length, 2, "ffmpeg died with KERYX: its part is there");
    clean();
    assert.deepEqual([r.beside(), r.works()], [["Culto.mp4"], []]);
    fs.mkdirSync(dir);
    fs.writeFileSync(path.join(dir, "half.txt"), r.out);
    clean();
    assert.deepEqual([r.beside(), r.works()], [["Culto.mp4"], []]);
});

test("the new video held by an antivirus: kept under the name it has", async () => {
    const r = rig({ held: ["Culto.mp4", "Culto (2).mp4"] });
    await r.encoding();
    r.procs[0].emit("close", 0);
    const end = r.told.at(-1);
    assert.deepEqual([end.phase, end.beside, r.beside()], ["done", true, [path.basename(end.out)]]);
    assert.equal(fs.readFileSync(end.out, "utf8"), "the new video");
});
