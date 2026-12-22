// Per-machine settings (window placement, ports): a small JSON file in the
// data folder, written atomically. Church content belongs in the database.
//
// It holds what this computer cannot make again (where each screen opens, the
// phones paired, the Google account, the backup folder), so it is written
// with care:
//   - the text reaches the disk (flush) before it takes the file's name, and
//     the file as it was stays in settings.json.bak;
//   - a rename Windows refuses (another program reading the file) is tried
//     again at once (retry.cjs), then in the background: the value is in
//     memory and what asked for it hears the error;
//   - a damaged file is kept aside (settings-corrompido-….json) and the copy
//     takes its place;
//   - a file that could not even be read is never written over: what it holds
//     wins as soon as it opens.

const fs = require("node:fs");
const path = require("node:path");
const { retrying } = require("./retry.cjs");
const { timeStamp } = require("./backup.cjs");

const WAITS = [10, 40, 100];
const READ_WAITS = [50, 150, 400, 900];
const RETRY_MS = [1000, 5000, 30000];

const parse = (text) => {
    const value = JSON.parse(text);
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("não é um objeto");
    return value;
};

function createSettings(file, log = () => {}, { waits = WAITS, readWaits = READ_WAITS, retryMs = RETRY_MS } = {}) {
    const bak = `${file}.bak`;
    let data = {};
    let text = ""; // what the file holds
    let blind = false; // it is there and could not be read yet
    let recovered = null; // null | "bak" | "empty"
    let dirty = false;
    let failures = 0;
    let timer = null;

    const copyOf = () => {
        try { return parse(fs.readFileSync(bak, "utf8")); } catch { return null; }
    };
    const setAside = () => {
        const aside = path.join(path.dirname(file), `settings-corrompido-${timeStamp(new Date())}.json`);
        try {
            retrying(() => fs.renameSync(file, aside), waits);
        } catch {
            try { fs.copyFileSync(file, aside); } catch { /* the copy is a courtesy */ }
        }
    };
    // Throws while the file cannot be read; what is set meanwhile gives way to it.
    const load = (tries) => {
        let raw = null;
        try {
            raw = retrying(() => fs.readFileSync(file, "utf8"), tries);
        } catch (err) {
            if (err.code !== "ENOENT") throw err;
        }
        let disk = null;
        try {
            if (raw !== null) disk = parse(raw);
        } catch (err) {
            log(`[keryx-settings] arquivo ilegível, guardado à parte: ${err.message}`);
            setAside();
        }
        if (disk) {
            text = raw;
        } else {
            disk = copyOf();
            if (disk || raw !== null) {
                recovered = disk ? "bak" : "empty";
                dirty = true;
                log(`[keryx-settings] ${disk ? "ajustes recuperados da cópia anterior" : "sem cópia anterior: a usar os padrões"}`);
            }
        }
        data = { ...data, ...disk };
        blind = false;
    };

    const write = () => {
        const next = JSON.stringify(data, null, 2);
        const tmp = `${file}.tmp`;
        if (text && text !== next) {
            try { fs.writeFileSync(bak, text); } catch { /* the file itself is what matters */ }
        }
        fs.writeFileSync(tmp, next, { flush: true });
        retrying(() => fs.renameSync(tmp, file), waits);
        text = next;
    };
    const save = () => {
        clearTimeout(timer);
        timer = null;
        try {
            if (blind) load(waits);
            if (dirty) write();
            dirty = false;
            if (failures) log("[keryx-settings] ajustes gravados");
            failures = 0;
        } catch (err) {
            if (!failures) log(`[keryx-settings] não foi possível ${blind ? "ler" : "gravar"} os ajustes, a tentar de novo: ${err.message}`);
            arm();
            throw err;
        }
    };
    const quietly = () => { try { save(); } catch { /* logged; another try is armed */ } };
    const arm = () => {
        timer = setTimeout(quietly, retryMs[Math.min(failures, retryMs.length - 1)]);
        timer.unref?.();
        failures += 1;
    };

    try {
        load(readWaits);
    } catch {
        blind = true;
        data = copyOf() || {};
    }
    if (blind || dirty) quietly();

    return {
        get(key, fallback) {
            return data[key] === undefined ? fallback : data[key];
        },
        // Throws when it did not reach the disk; the value is kept, and saved
        // as soon as the disk takes it.
        set(key, value) {
            const seen = blind ? JSON.stringify(data[key]) : null;
            const wasBlind = blind;
            data[key] = value;
            dirty = true;
            save();
            // The file opened only inside this save, and what it holds won
            // over the value: put back when it is what the caller had seen,
            // else said, for a change made over other values would undo them.
            if (!wasBlind || JSON.stringify(data[key]) === JSON.stringify(value)) return;
            if (JSON.stringify(data[key]) !== seen) {
                throw Object.assign(new Error("Os ajustes deste computador só foram lidos agora. Confira e tente de novo."), { status: 503 });
            }
            data[key] = value;
            dirty = true;
            save();
        },
        // set for what the program keeps by itself (a window's place, the
        // version last opened): a disk that refuses it never stops the caller.
        keep(key, value) {
            try { this.set(key, value); } catch { /* logged, and tried again; or the file held another value, which wins */ }
        },
        // On the way out: one more try at what is waiting, never throws.
        flush() {
            if (dirty) quietly();
            clearTimeout(timer);
            timer = null;
        },
        // What this start had to do to read them: null | "bak" | "empty".
        recovered: () => recovered,
        // The file is there and still cannot be read: nothing here says this
        // is a new computer.
        unread: () => blind,
    };
}

// The bell's note for a file that had to be recovered, or null.
function recoveredNote(how) {
    if (how === "bak") {
        return {
            kind: "warn", key: "settings-recovered",
            title: "Os ajustes deste computador foram recuperados",
            body: "O arquivo de ajustes estava danificado e voltou da cópia anterior. Confira Telas e saídas, Conexões e Backup e atualizações em Configurações.",
        };
    }
    if (how === "empty") {
        return {
            kind: "warn", key: "settings-recovered",
            title: "Os ajustes deste computador se perderam",
            body: "O arquivo de ajustes estava danificado e não havia cópia. Confira Telas e saídas, Conexões, Sincronização e Backup e atualizações em Configurações.",
        };
    }
    return null;
}

module.exports = { createSettings, recoveredNote };
