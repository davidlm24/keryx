const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const os = require("node:os");
const { EventEmitter } = require("node:events");
const { parseScores, pickCuts, cropFilter, cutsArgs, durationOf, mediaFileOf, createVideoCuts } = require("./videoCuts.cjs");
const { halfCores } = require("./lowPriority.cjs");

// Recorded with the installer's ffmpeg 9.0.2 (vendor/youtube) and cutsArgs'
// filter on two 30 s lyric videos made with ffmpeg itself: the same six lines
// of text coming in at 2.0, 6.5, 11.2, 15.0, 19.8 and 24.3 s, over a slow
// gradient ("calm") and over a moving cellular pattern ("busy"; "busy-crop"
// is the same video read only in the band of the text).
const fixture = (name) => fs.readFileSync(path.join(__dirname, "fixtures", "videoCuts", `${name}.txt`), "utf8");
const LINES = [2, 6.5, 11.2, 15, 19.8, 24.3];

test("parseScores: one score per frame, at the frame's time", () => {
    const s = parseScores("frame:0    pts:0       pts_time:0\nlavfi.scene_score=0.000000\r\nframe:1    pts:1       pts_time:0.1\nlavfi.scene_score=0.000426\nnoise\nlavfi.scene_score=0.9\n");
    assert.deepEqual(s, [{ t: 0, score: 0 }, { t: 0.1, score: 0.000426 }], "a score with no frame line before it is skipped");
    assert.equal(parseScores(fixture("calm")).length, 300, "30 s at 10 frames a second");
    assert.deepEqual(parseScores(""), []);
});

test("pickCuts: a lyric video over a still background gives exactly its text changes", () => {
    assert.deepEqual(pickCuts(parseScores(fixture("calm"))).map((c) => c.t), LINES);
    assert.ok(pickCuts(parseScores(fixture("calm"))).every((c) => c.score > 0.005));
});

test("pickCuts: a moving background gives a cut too many; the band of the text, exactly the changes (D1 = C)", () => {
    const busy = pickCuts(parseScores(fixture("busy"))).map((c) => c.t);
    assert.equal(busy.length, 7);
    for (const t of LINES) assert.ok(busy.some((c) => Math.abs(c - t) <= 0.11), `the change at ${t} s is found`);
    assert.deepEqual(pickCuts(parseScores(fixture("busy-crop"))).map((c) => c.t), LINES);
});

test("pickCuts: the stronger of two close peaks stays; nothing at the very start; nothing in a still video", () => {
    const flat = Array.from({ length: 100 }, (_, i) => ({ t: i / 10, score: 0.0002 }));
    assert.deepEqual(pickCuts(flat), []);
    const at = (list, t, score) => { list[Math.round(t * 10)] = { t, score }; return list; };
    const two = at(at(at(flat.map((s) => ({ ...s })), 3, 0.01), 3.2, 0.02), 0.1, 0.5);
    assert.deepEqual(pickCuts(two).map((c) => c.t), [3.2], "0,2 s apart: one cut, the stronger; the first frames never count");
    const apart = at(at(flat.map((s) => ({ ...s })), 3, 0.01), 3.5, 0.02);
    assert.deepEqual(pickCuts(apart).map((c) => c.t), [3, 3.5]);
    assert.deepEqual(pickCuts(at(flat.map((s) => ({ ...s })), 5, 0.001)), [], "under the floor it is never a cut");
    assert.deepEqual(pickCuts([]), []);
});

test("cropFilter: fractions of the frame, at least 5 % each way, inside the picture", () => {
    assert.equal(cropFilter({ x: 0.1, y: 0.58, w: 0.8, h: 0.2 }), "crop=iw*0.8000:ih*0.2000:iw*0.1000:ih*0.5800");
    assert.equal(cropFilter({ x: 0.5, y: 0.9, w: 0.8, h: 0.5 }), "crop=iw*0.5000:ih*0.1000:iw*0.5000:ih*0.9000", "clamped to the picture");
    assert.equal(cropFilter({ x: 0, y: 0, w: 0.02, h: 1 }), "");
    assert.equal(cropFilter(null), "");
    assert.equal(cropFilter({ x: "a", y: 0, w: 1, h: 1 }), "");
});

test("cutsArgs: the video only, at 10 frames a second, the scores to stdout", () => {
    const args = cutsArgs({ input: "C:/m/a.mp4" });
    assert.deepEqual(args.slice(0, 5), ["-hide_banner", "-nostats", "-nostdin", "-i", "C:/m/a.mp4"]);
    assert.equal(args[args.indexOf("-vf") + 1], "fps=10,scale=320:-2,select='gte(scene,0)',metadata=print:file=-");
    assert.ok(args.includes("-an"));
    assert.deepEqual(args.slice(-3), ["-f", "null", "-"]);
    const band = cutsArgs({ input: "a.mp4", crop: { x: 0.1, y: 0.6, w: 0.8, h: 0.2 } });
    assert.equal(band[band.indexOf("-vf") + 1], "fps=10,scale=320:-2,crop=iw*0.8000:ih*0.2000:iw*0.1000:ih*0.6000,select='gte(scene,0)',metadata=print:file=-");
});

test("durationOf: ffmpeg's Duration line", () => {
    assert.equal(durationOf("  Duration: 00:03:58.12, start: 0.000000, bitrate: 174 kb/s"), 238.12);
    assert.equal(durationOf("nothing"), null);
});

test("mediaFileOf: only a file of the media folder", () => {
    const dir = path.join("C:", "data", "media");
    assert.equal(mediaFileOf("keryx-media://a%20b.mp4", dir), path.join(dir, "a b.mp4"));
    assert.equal(mediaFileOf("http://127.0.0.1:7700/media/x.mp4?v=2", dir), path.join(dir, "x.mp4"));
    assert.equal(mediaFileOf("/media/x.mp4", dir), path.join(dir, "x.mp4"));
    assert.equal(mediaFileOf("http://localhost:5173/media/x.mp4", dir), path.join(dir, "x.mp4"));
    assert.equal(mediaFileOf("https://www.youtube.com/watch?v=abc", dir), null);
    assert.equal(mediaFileOf("keryx-media://bundled/backgrounds/a.webp", dir), null);
    assert.equal(mediaFileOf("keryx-media://../secret.txt", dir), null);
    assert.equal(mediaFileOf("http://example.com/media/x.mp4", dir), null);
});

// A fake ffmpeg: what it prints and how it ends, in order.
function fakeRun(script) {
    const calls = [];
    const run = (exe, args) => {
        const p = new EventEmitter();
        p.stdout = new EventEmitter();
        p.stderr = new EventEmitter();
        p.pid = 4242;
        p.kill = () => { p.killed = true; };
        calls.push({ exe, args, p });
        setImmediate(() => script(p));
        return p;
    };
    return { run, calls };
}
const tmp = () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "keryx-cuts-"));
    fs.mkdirSync(path.join(dir, "tools"));
    fs.mkdirSync(path.join(dir, "media"));
    fs.writeFileSync(path.join(dir, "tools", process.platform === "win32" ? "ffmpeg.exe" : "ffmpeg"), "");
    fs.writeFileSync(path.join(dir, "media", "v.mp4"), "");
    return dir;
};
const until = async (fn) => { for (let i = 0; i < 50 && !fn(); i++) await new Promise((r) => setTimeout(r, 5)); };

test("createVideoCuts: a reading runs ffmpeg on the file and gives its cuts", async () => {
    const dir = tmp();
    const { run, calls } = fakeRun((p) => {
        p.stderr.emit("data", Buffer.from("  Duration: 00:00:30.00, start: 0\n"));
        p.stdout.emit("data", Buffer.from(fixture("calm")));
        p.emit("close", 0);
    });
    const lowered = [];
    const cuts = createVideoCuts({ toolsDir: path.join(dir, "tools"), mediaDir: path.join(dir, "media"), run, lower: (p) => lowered.push(p.pid), log: { warn() {}, error() {} } });
    assert.deepEqual(cuts.ops.status(), { ffmpeg: true });
    const { id } = cuts.ops.start({ url: "keryx-media://v.mp4" });
    assert.equal(calls[0].args[calls[0].args.indexOf("-i") + 1], path.join(dir, "media", "v.mp4"));
    // DEZ-207: never at the projector's own priority, nor on every core.
    assert.deepEqual(lowered, [4242]);
    const threads = calls[0].args.indexOf("-threads");
    assert.ok(threads >= 0 && threads < calls[0].args.indexOf("-i"), "the video's decoder");
    assert.equal(calls[0].args[threads + 1], String(halfCores()));
    await until(() => cuts.ops.poll({ id }).phase !== "reading");
    const got = cuts.ops.poll({ id });
    assert.equal(got.phase, "done");
    assert.equal(got.pct, 100);
    assert.deepEqual(got.cuts.map((c) => c.t), LINES);
    fs.rmSync(dir, { recursive: true, force: true });
});

test("createVideoCuts: refusals, a failed ffmpeg and Cancelar", async () => {
    const dir = tmp();
    const log = { warn() {}, error() {} };
    const none = createVideoCuts({ toolsDir: path.join(dir, "nowhere"), mediaDir: path.join(dir, "media"), log });
    assert.deepEqual(none.ops.status(), { ffmpeg: false });
    assert.throws(() => none.ops.start({ url: "keryx-media://v.mp4" }), (e) => e.status === 503);
    const failing = createVideoCuts({ toolsDir: path.join(dir, "tools"), mediaDir: path.join(dir, "media"), log, run: fakeRun((p) => p.emit("close", 1)).run });
    assert.throws(() => failing.ops.start({ url: "https://youtu.be/x" }), (e) => e.status === 400);
    assert.throws(() => failing.ops.start({ url: "keryx-media://gone.mp4" }), (e) => e.status === 404);
    const { id } = failing.ops.start({ url: "keryx-media://v.mp4" });
    await until(() => failing.ops.poll({ id }).phase !== "reading");
    assert.equal(failing.ops.poll({ id }).phase, "failed");
    assert.match(failing.ops.poll({ id }).error, /ffmpeg/);
    const killed = [];
    const slow = createVideoCuts({ toolsDir: path.join(dir, "tools"), mediaDir: path.join(dir, "media"), log, run: fakeRun(() => {}).run, kill: (p) => killed.push(p.pid) });
    const job = slow.ops.start({ url: "keryx-media://v.mp4" });
    assert.equal(slow.ops.cancel(job).ok, true);
    assert.equal(slow.ops.poll(job).phase, "canceled");
    assert.deepEqual(killed, [4242], "its ffmpeg is stopped");
    assert.equal(slow.ops.cancel(job).ok, false);
    assert.throws(() => slow.ops.poll({ id: "nope" }), (e) => e.status === 404);
    // Only ended readings are forgotten: one running keeps its Cancelar and its stop().
    const first = slow.ops.start({ url: "keryx-media://v.mp4" });
    for (let i = 0; i < 12; i++) slow.ops.cancel(slow.ops.start({ url: "keryx-media://v.mp4" }));
    assert.equal(slow.ops.poll(first).phase, "reading");
    assert.ok(slow.jobs.size <= 9, String(slow.jobs.size));
    slow.stop();
    assert.equal(slow.ops.poll(first).phase, "canceled");
    fs.rmSync(dir, { recursive: true, force: true });
});
