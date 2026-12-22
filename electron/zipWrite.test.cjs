const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const yauzl = require("yauzl");
const { writeZip } = require("./zipWrite.cjs");

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "keryx-zip-"));
const within = (promise, ms = 5000) => {
    let timer;
    return Promise.race([promise, new Promise((_, no) => { timer = setTimeout(() => no(new Error("ainda esperando")), ms); })]).finally(() => clearTimeout(timer));
};
const read = (file) => new Promise((resolve, reject) => {
    const out = {};
    yauzl.open(file, { lazyEntries: true }, (err, zip) => {
        if (err) return reject(err);
        zip.on("entry", (e) => zip.openReadStream(e, (bad, stream) => {
            if (bad) return reject(bad);
            const chunks = [];
            stream.on("data", (c) => chunks.push(c)).on("end", () => { out[e.fileName] = Buffer.concat(chunks).toString(); zip.readEntry(); }).on("error", reject);
        }));
        zip.on("end", () => resolve(out)).on("error", reject);
        zip.readEntry();
    });
});

test("buffers and files, compressed or not, an empty one too", async () => {
    const dir = tmp();
    fs.writeFileSync(path.join(dir, "a.mp4"), "vídeo");
    fs.writeFileSync(path.join(dir, "vazio.txt"), "");
    const target = path.join(dir, "x.zip");
    await within(writeZip(target, [
        { entry: "manifest.json", buffer: Buffer.from("{}") },
        { entry: "media/a.mp4", file: path.join(dir, "a.mp4"), compress: false },
        { entry: "media/vazio.txt", file: path.join(dir, "vazio.txt") },
    ]));
    assert.deepEqual(await read(target), { "manifest.json": "{}", "media/a.mp4": "vídeo", "media/vazio.txt": "" });
});

test("a file that is gone, or a folder in its place, ends the zip and is named", async () => {
    const dir = tmp();
    fs.mkdirSync(path.join(dir, "pasta.mp4"));
    fs.writeFileSync(path.join(dir, "a.mp4"), "a");
    for (const [name, code] of [["sumiu.mp4", "ENOENT"], ["pasta.mp4", undefined]]) {
        const parts = [{ entry: "media/a.mp4", file: path.join(dir, "a.mp4") }, { entry: `media/${name}`, file: path.join(dir, name) }];
        await assert.rejects(within(writeZip(path.join(dir, "x.zip"), parts)), (err) => {
            assert.equal(err.entry, `media/${name}`, err.message);
            if (code) assert.equal(err.code, code);
            return true;
        });
    }
});

test("a file that grows while it is read is taken as it was; one cut short ends the zip", async () => {
    const dir = tmp();
    const log = path.join(dir, "hoje.log");
    fs.writeFileSync(log, "linha 1\n");
    const target = path.join(dir, "x.zip");
    // Grows (or shrinks) between the size and the reading: the first file is
    // still being written out then.
    const big = path.join(dir, "big.bin");
    fs.writeFileSync(big, Buffer.alloc(8 * 1024 * 1024, 7));
    const parts = [{ entry: "big.bin", file: big, compress: false }, { entry: "hoje.log", file: log }];
    const run = writeZip(target, parts);
    setTimeout(() => fs.appendFileSync(log, "linha 2\n"), 0);
    await within(run);
    assert.match((await read(target))["hoje.log"], /^linha 1\n/);

    const stat = fs.promises.stat;
    fs.promises.stat = async (f) => { const st = await stat(f); return f === log ? { size: st.size + 50, mtime: st.mtime } : st; };
    try {
        await assert.rejects(within(writeZip(target, parts)), (err) => err.entry === "hoje.log");
    } finally {
        fs.promises.stat = stat;
    }
});

test("a target that cannot be written rejects too", async () => {
    const dir = tmp();
    fs.writeFileSync(path.join(dir, "a.mp4"), "a");
    await assert.rejects(within(writeZip(path.join(dir, "nao", "existe.zip"), [{ entry: "a", file: path.join(dir, "a.mp4") }])), /ENOENT/);
});
