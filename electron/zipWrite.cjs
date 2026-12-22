// One way to write a zip, for the three that do: Exportar tudo (archive.cjs),
// the .keryx package (keryxPackage.cjs) and the diagnostic (system.cjs).
//
// yazl says that a file could not be read, or changed while it was read, on
// the ZipFile itself, never on its output: watching only the output waited
// for ever (DEZ-044). Here the error ends the zip, and it carries the entry
// it stopped at (`err.entry`), so the caller can say which file or leave it
// out.
//
// Pure Node (no Electron), so it is unit tested.
const fs = require("node:fs");
const { pipeline } = require("node:stream/promises");
const yazl = require("yazl");

// parts: [{ entry, buffer } | { entry, file, compress }], in order.
async function writeZip(target, parts) {
    const zip = new yazl.ZipFile();
    let at = null; // the file being read: yazl reads one at a time
    let reading = null;
    const fail = (err) => zip.outputStream.destroy(Object.assign(err, { entry: at }));
    zip.on("error", fail);
    const written = pipeline(zip.outputStream, fs.createWriteStream(target));
    written.catch(() => {}); // awaited below, once every part is in
    try {
        for (const { entry, buffer, file, compress = true } of parts) {
            if (buffer) { zip.addBuffer(buffer, entry); continue; }
            const { size, mtime } = await fs.promises.stat(file).catch((err) => { at = entry; throw Object.assign(err, { entry }); });
            zip.addReadStreamLazy(entry, { size, mtime, compress }, (cb) => {
                at = entry;
                // The size it had: one that grows meanwhile is taken up to there.
                reading = size ? fs.createReadStream(file, { end: size - 1 }) : fs.createReadStream(file);
                reading.on("error", fail);
                cb(null, reading);
            });
        }
        zip.end();
    } catch (err) {
        fail(err);
    }
    try {
        await written;
    } finally {
        reading?.destroy();
    }
}

// The same, going on without what cannot be read: `partsWithout(left)` gives
// the parts again (the manifest says what stayed out), and only an entry
// `mayLeave` allows is dropped; anything else, or too many, ends it.
// -> the entries left out, in the order they failed.
async function writeZipLeaving(target, partsWithout, mayLeave, tries = 10) {
    const left = [];
    for (;;) {
        try {
            await writeZip(target, partsWithout(left));
            return left;
        } catch (err) {
            if (!err.entry || !mayLeave(err.entry) || left.includes(err.entry) || left.length >= tries) throw err;
            left.push(err.entry);
        }
    }
}

module.exports = { writeZip, writeZipLeaving };
