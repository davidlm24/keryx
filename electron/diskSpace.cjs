// The disk the data folder is on, almost full: the bell says so while there is
// still room to act (audit 2026-12-22, DEZ-440). Before, the free space was
// looked at only when a file came in, and the refusal was the first sign; a
// disk with nothing left stops every write (the setlist, the notes, the
// settings, the backup) in the middle of a service. Looked at when KERYX
// opens, every hour, and a moment after a file enters the Mídia.
const { freeSpaceOf, formatSize } = require("./mediaImport.cjs");

const DISK_LOW = "disk-low";
const LOW_BYTES = 5 * 1024 ** 3;
// The note goes only with this much more, so it does not come and go.
const CLEAR_BYTES = LOW_BYTES + 1024 ** 3;
const EVERY_MS = 60 * 60 * 1000;
const SOON_MS = 30 * 1000;

function createDiskWatch({ dir, notify, dismiss, freeSpace = freeSpaceOf, everyMs = EVERY_MS, soonMs = SOON_MS }) {
    let told = null; // not known yet: a note of the last run may be there
    let timer = null;
    let soon = null;

    async function check() {
        const free = await freeSpace(dir);
        if (free < LOW_BYTES && !told) {
            told = true;
            notify({
                key: DISK_LOW,
                kind: "warn",
                title: "O disco deste computador está quase cheio",
                body: `Há ${formatSize(free)} livres. Libere espaço no Windows: com o disco cheio, o KERYX não guarda mais nada nem recebe vídeos novos.`,
                action: "settings:backup",
            });
        } else if (free >= CLEAR_BYTES && told !== false) {
            told = false;
            dismiss(DISK_LOW);
        }
        return free;
    }

    // Something entered the Mídia: look again shortly.
    function poke() {
        clearTimeout(soon);
        soon = setTimeout(() => { check().catch(() => {}); }, soonMs);
        soon.unref?.();
    }

    function start() {
        timer = setInterval(() => { check().catch(() => {}); }, everyMs);
        timer.unref?.();
        return check();
    }

    function stop() {
        clearInterval(timer);
        clearTimeout(soon);
    }

    return { check, poke, start, stop };
}

module.exports = { createDiskWatch, DISK_LOW, LOW_BYTES };
