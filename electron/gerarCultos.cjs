// The GERAR's cultos the chat may go to (owner 2026-12-22, "uma porta só";
// the GERAR's adr-mesa-keryx.md, decision 9): read as the device while
// connected — two days back to two days ahead, as the GERAR's own Mesa reads
// them, and the church's time zone —, every READ_MS and on Buscar agora. Which
// one the strip shows is src/lib/console/gerarCulto.js.
//
// Only a cancelled one is left out, as the Mesa does: whoever is on the team of
// a culto not published yet writes in it, and the desk has to see and answer.
//
// Kept in settings.json "gerar" (this computer's, never synced): cultos = {
// list, tz }, so a KERYX opened without internet still says which culto it
// is, and culto = the id chosen with Trocar (over by itself once its time is).
//
// Every read also brings what a used culto's row needs (FACTS) and hands it to
// the agenda (gerarAgenda.cjs, `onRead`): an hour changed minutes before.

const KEY = "gerar";
const READ_MS = 5 * 60 * 1000;
const DAY_MS = 86400000;
const LIMIT = 40;
const HIDDEN = "cancelled";
// The GERAR's own default (app_settings.church_timezone).
const TZ = "Europe/Luxembourg";
const COLS = ["id", "title", "date", "start_time", "end_time", "status"];
const FACTS = ["location", "series_id", "created_at"];

// The latest row, as the agenda and the GERAR's own functions read it.
const ZONE = "app_settings?select=church_timezone&order=updated_at.desc.nullslast&limit=1";

// The order in which this reading and the agenda's ask and take their answers:
// both start in the same minute, and a number never goes back as a clock does.
let turns = 0;
const turn = () => (turns += 1);

function createGerarCultos({ link, settings, onRead = null, log = console.warn, now = () => Date.now(), timers = { setInterval, clearInterval } }) {
    let every = null;
    let reading = null;

    const cfg = () => {
        const c = settings.get(KEY, null);
        return c && typeof c === "object" ? c : {};
    };
    const wanted = () => {
        const s = link.status();
        return s.configured && s.state === "on" && Boolean(s.device);
    };

    async function load() {
        const device = cfg().device && cfg().device.id;
        const at = now() + ((link.skew && link.skew()) || 0);
        const day = (ms) => encodeURIComponent(new Date(ms).toISOString());
        const asked = turn();
        const rows = await link.rest("GET", `events?select=${[...COLS, ...FACTS].join(",")}&status=neq.${HIDDEN}&date=gte.${day(at - 2 * DAY_MS)}&date=lte.${day(at + 2 * DAY_MS)}&order=date.asc&limit=${LIMIT}`);
        if (!Array.isArray(rows)) return;
        const zone = await link.rest("GET", ZONE).catch((err) => {
            if (err.code === "offline" || err.code === "needs") throw err;
            log(`[gerar] fuso da igreja: ${err.status || ""} ${err.pg || ""} ${err.message}`);
            return null;
        });
        const c = cfg();
        // Desconectar, or another code, meanwhile.
        if (!c.device || c.device.id !== device) return;
        const tz = (Array.isArray(zone) && zone[0] && zone[0].church_timezone) || (c.cultos && c.cultos.tz) || TZ;
        const list = rows.filter((e) => e && e.id && e.date && e.status !== HIDDEN).map((e) => Object.fromEntries(COLS.map((k) => [k, e[k] ?? null])));
        const cultos = { list, tz };
        if (JSON.stringify(c.cultos) !== JSON.stringify(cultos)) settings.keep(KEY, { ...c, cultos });
        if (link.changed) link.changed();
        if (onRead) onRead({ rows, tz: (Array.isArray(zone) && zone[0] && zone[0].church_timezone) || "", asked });
    }

    // One read at a time. A refusal is only said: the touch is the test of
    // whether this computer is still in (gerarLink.cjs).
    function read() {
        if (!wanted()) return Promise.resolve();
        if (!reading) {
            reading = load()
                .catch((err) => { if (err.code !== "offline" && err.code !== "needs") log(`[gerar] cultos: ${err.status || ""} ${err.pg || ""} ${err.message}`); })
                .finally(() => { reading = null; });
        }
        return reading;
    }

    function stop() {
        if (every) timers.clearInterval(every);
        every = null;
    }

    return {
        read,
        // Trocar: one of the list, or null (KERYX chooses again).
        choose(id) {
            const c = cfg();
            if (!c.device) return;
            const known = Boolean(id) && Boolean(c.cultos) && (c.cultos.list || []).some((e) => e.id === id);
            const { culto, ...rest } = c;
            if (id && !known) return;
            if ((culto || null) === (id || null)) return;
            settings.keep(KEY, id ? { ...rest, culto: String(id) } : rest);
            if (link.changed) link.changed();
        },
        // The link's status changed: read while it is on.
        follow() {
            if (!wanted()) { stop(); return; }
            if (every) return;
            every = timers.setInterval(() => { read(); }, READ_MS);
            read();
        },
        stop,
    };
}

module.exports = { createGerarCultos, READ_MS, ZONE, turn };
