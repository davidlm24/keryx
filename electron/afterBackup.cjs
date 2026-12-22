// What KERYX starts by itself once it is open, after the opening backup
// (audit PERF-010): the copy first, so the day's backup is the church as it
// was found, then each part in turn (the Bíblias' downloads, the sync, the
// GERAR), all of which write to the store. Nobody waits for this: the console
// opens meanwhile. A backup that fails says so itself (the bell); a part that
// fails is logged and the next ones start all the same; with KERYX closing
// (`left`), none does.
async function afterBackup({ backup, parts, left = () => false, log = () => {} }) {
    try { await backup(); } catch { /* logged, and in the bell */ }
    for (const part of parts) {
        if (left()) return;
        try { part(); } catch (err) { log(`[keryx] ao abrir: ${(err && err.stack) || err}`); }
    }
}

module.exports = { afterBackup };
