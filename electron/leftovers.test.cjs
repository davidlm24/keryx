const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { cleanLeftovers } = require("./leftovers.cjs");

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "keryx-left-"));
const put = (dir, name, text = "x") => { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, name), text); return name; };

test("what a crash left half-copied goes; the library, the sync's own and anything else stay (DEZ-094)", () => {
    const dataDir = tmp();
    const tmpDir = tmp();
    const mediaDir = path.join(dataDir, "media");
    const id = crypto.randomUUID();
    put(mediaDir, `.${id}.mp4.partial`, "meio vídeo");
    put(mediaDir, `.${id}.partial`);
    const stay = [
        put(mediaDir, `${id}.mp4`), put(mediaDir, "antigo.partial"), put(mediaDir, ".notas.partial"),
        put(mediaDir, `.${id}.mp4.sync.partial`), put(mediaDir, `.${id}.sync.partial`), // a synced file comes down in parts, over days
    ];
    put(path.join(dataDir, "youtube", "dl", "m1"), "video.f137.mp4.part");
    put(path.join(dataDir, "youtube"), "yt-dlp.exe");
    put(path.join(dataDir, "gerar-anexos"), "a1.part");
    const day = 24 * 3600 * 1000;
    const now = Date.now();
    for (const [name, age] of [["keryx-video-velho", 2 * day], ["keryx-video-agora", 0], ["outro-programa", 9 * day]]) {
        put(path.join(tmpDir, name), "f.png");
        fs.utimesSync(path.join(tmpDir, name), new Date(now - age), new Date(now - age));
    }
    const logged = [];
    const out = cleanLeftovers({ dataDir, mediaDir, tmpDir, now, log: (m) => logged.push(m) });
    assert.deepEqual(fs.readdirSync(mediaDir).sort(), stay.sort());
    assert.deepEqual(fs.readdirSync(path.join(dataDir, "youtube")).sort(), ["dl", "yt-dlp.exe"]);
    assert.deepEqual(fs.readdirSync(path.join(dataDir, "youtube", "dl")), []);
    assert.deepEqual(fs.readdirSync(path.join(dataDir, "gerar-anexos")), []);
    assert.deepEqual(fs.readdirSync(tmpDir).sort(), ["keryx-video-agora", "outro-programa"]);
    assert.equal(out, 5);
    assert.equal(logged.length, 1);
});

test("nothing there yet, or a file that will not go: no error", () => {
    assert.equal(cleanLeftovers({ dataDir: path.join(tmp(), "novo"), mediaDir: path.join(tmp(), "novo"), tmpDir: path.join(tmp(), "novo") }), 0);
    const dataDir = tmp();
    put(path.join(dataDir, "gerar-anexos"), "a1.part");
    const { rmSync } = fs;
    fs.rmSync = () => { throw Object.assign(new Error("EBUSY"), { code: "EBUSY" }); };
    try {
        assert.equal(cleanLeftovers({ dataDir, mediaDir: dataDir, tmpDir: dataDir }), 0);
    } finally {
        fs.rmSync = rmSync;
    }
});
