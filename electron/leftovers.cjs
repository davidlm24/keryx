// What a crash, a power cut or closing KERYX in the middle of a copy leaves on
// the disk (DEZ-094): each is removed by the job that made it, so one cut
// short stayed for good, up to several GB no screen lists. Cleaned once at
// launch, before anything can import or download again.
//
// Pure Node (no Electron), so it is unit tested.
const fs = require("node:fs");
const path = require("node:path");
const { WORK, HALF_NOTE, HALF } = require("./lyricVideo.cjs");

// mediaImport.cjs's temporary name: ".<uuid>[.ext].partial". The sync's own
// (".<file>.sync.partial") goes on from where it stopped: never touched.
const IMPORT = /^\.[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}(\.[A-Za-z0-9]+)?\.partial$/;
const halfImport = (name) => IMPORT.test(name) && !name.endsWith(".sync.partial");
// Another KERYX (a test run) may be exporting a video right now.
const TEMP_AGE_MS = 24 * 3600 * 1000;

const list = (dir) => { try { return fs.readdirSync(dir); } catch { return []; } };

// The half video an export left beside the place the church chose, by the note
// in its temp folder; only a name the export gives, never the church's own.
function halfVideo(dir) {
    try { const half = fs.readFileSync(path.join(dir, HALF_NOTE), "utf8"); return path.isAbsolute(half) && HALF.test(half) && fs.existsSync(half) ? [half] : []; } catch { return []; }
}

// -> how many things went.
function cleanLeftovers({ dataDir, mediaDir, tmpDir, now = Date.now(), log = () => {} }) {
    const old = (dir) => { try { const st = fs.statSync(dir); return st.isDirectory() && now - st.mtimeMs > TEMP_AGE_MS; } catch { return false; } };
    const found = [
        ...list(mediaDir).filter(halfImport).map((n) => path.join(mediaDir, n)),
        ...[path.join(dataDir, "youtube", "dl"), path.join(dataDir, "gerar-anexos")].flatMap((dir) => list(dir).map((n) => path.join(dir, n))),
        ...list(tmpDir).filter((n) => n.startsWith(WORK)).map((n) => path.join(tmpDir, n)).filter(old).flatMap((dir) => [...halfVideo(dir), dir]),
    ];
    let gone = 0;
    for (const file of found) {
        try {
            fs.rmSync(file, { recursive: true, force: true });
            gone += 1;
        } catch { /* held: the next launch */ }
    }
    if (gone) log(`[keryx-limpeza] ${gone} ${gone === 1 ? "resto de cópia interrompida apagado" : "restos de cópias interrompidas apagados"}`);
    return gone;
}

module.exports = { cleanLeftovers };
