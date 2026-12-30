// The GERAR's cultos to choose from, and the ones already used here kept as the
// GERAR has them (owner 2026-12-30: name, day, hour and place are the GERAR's).
//
// The agenda: every event from two days back to eight weeks ahead, in EVERY
// status (a cancelled one left out would read as one that never was), read as
// the device while connected, whatever Receber says: on connecting, every
// READ_MS, when the internet comes back, on Buscar agora, and once when a used
// culto enters its last 30 minutes. Never `notes` nor `cancelled_reason`. The
// Chat's own reading (gerarCultos.cjs, every 5 minutes, near cultos only) hands
// its rows here too, so an hour changed right before a culto arrives in time.
//
// Kept in settings.json "gerarAgenda" (this computer's, never synced; written
// when it changed, and `at` — when it was last read — once an hour and on the
// way out): { from, device, at, tz, list }, stamped with the
// GERAR's address and this computer's id there, so it is never another link's.
// Out of gerarLink.status(): it is long, and that goes to every window at each
// change. The pages ask for it (op "agenda") and hear the event keryx:gerar:agenda.
//
// A used culto is a Service row `gerar-<event id>` (Service.fromGerar). After a
// good reading each one is compared with the ROW and only what differs is
// written (cultoPatch in shared/cultoTime.mjs): nothing differs, nothing is
// written, or two linked computers would answer each other for ever. One of
// another GERAR (a test one) is never touched. This is the only writer of what
// the GERAR says of a culto.
//
// "Not in the GERAR any more" is the one thing never read from silence: a
// computer disconnected there gets the same empty list, with no error. A used
// culto from yesterday on that is missing is asked by its id, in any status;
// only when that has no row either, something else was seen in this same pass,
// and the link says AFTER it that this computer is still in, is it marked gone.
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { ZONE, turn } = require("./gerarCultos.cjs");

const loadTime = () => import(pathToFileURL(path.join(__dirname, "..", "shared", "cultoTime.mjs")).href);

const LINK = "gerar"; // gerarLink.cjs's settings: whose this computer is
const KEY = "gerarAgenda";
const READ_MS = 15 * 60 * 1000;
const RETRY_MS = 5 * 60 * 1000; // after a reading that failed
const TICK_MS = 60 * 1000;
const SOON_MS = 30 * 60 * 1000;
const STAMP_MS = 60 * 60 * 1000; // how old the kept `at` may get
const DAY_MS = 86400000;
const BACK_DAYS = 2;
const AHEAD_DAYS = 56;
const PAGE = 100;
const PAGES = 20;
const GROUP = 50;
// The GERAR's own default (app_settings.church_timezone).
const TZ = "Europe/Luxembourg";
const COLS = ["id", "title", "date", "start_time", "end_time", "location", "status", "series_id", "created_at"];

const sorted = (events) => [...events].sort((a, b) => Date.parse(a.date) - Date.parse(b.date) || (a.id < b.id ? -1 : 1));
const onlyCols = (rows) => rows.filter((e) => e && e.id && e.date).map((e) => Object.fromEntries(COLS.map((k) => [k, e[k] ?? null])));

function createGerarAgenda({ link, store, settings, from, stillLinked = async () => false, onChange = null, log = console.warn, now = () => Date.now(), timers = { setInterval, clearInterval } }) {
    const address = String(from || "").replace(/\/+$/, ""); // as cultoFromEvent writes it
    let every = null;
    let reading = null; // { device, done }
    let triedAt = -Infinity;
    let nextAt = 0;
    let readAt = 0; // the last good reading, in this PC's time (0 = the one kept)
    const takenAt = new Map(); // event id -> the turn its facts were taken at

    const deviceId = () => { const c = settings.get(LINK, null); return (c && c.device && c.device.id) || ""; };
    const wanted = () => { const s = link.status(); return s.configured && s.state === "on" && Boolean(s.device); };
    // The GERAR's time.
    const there = () => now() + ((link.skew && link.skew()) || 0);

    // ---- What is kept ----
    const kept = () => {
        const k = settings.get(KEY, null);
        return k && Array.isArray(k.list) && k.from === address && k.device && k.device === deviceId() ? k : null;
    };
    const view = () => { const k = kept(); return k ? { list: k.list, tz: k.tz, from: k.from, at: new Date(readAt || Date.parse(k.at)).toISOString() } : null; };
    const tell = () => { if (onChange) onChange(view()); };
    // The same list read again: not a write each time, but KERYX opened without
    // internet must not say that a list read last night is days old.
    const apart = (k, at) => Math.abs(at - Date.parse(k.at));
    function keep(list, tz, at) {
        const k = kept();
        const same = k && k.tz === tz && JSON.stringify(k.list) === JSON.stringify(list);
        if (!same || (at && apart(k, at) >= STAMP_MS)) settings.keep(KEY, { from: address, device: deviceId(), at: new Date(at || readAt || (k && Date.parse(k.at)) || now()).toISOString(), tz, list });
        if (at) readAt = at;
        if (!same || at) tell();
    }
    // Desconectar, or another code: the list of the link before goes.
    function sweep() {
        if (!settings.get(KEY, null) || kept()) return;
        settings.keep(KEY, null);
        readAt = 0;
        tell();
    }

    // Of a reading, the events it may speak for. The Chat's and the agenda's
    // cross: one asked before the other's answer was taken may be the older of
    // the two, and what that other said stays until the next reading.
    const taken = (e) => takenAt.get(e.id) || 0;
    function take(events, asked) {
        const mine = events.filter((e) => taken(e) <= asked);
        const at = turn();
        for (const e of mine) takenAt.set(e.id, at);
        return mine;
    }

    // ---- The cultos used here, in step ----
    // `bare`: also a row with no facts of the GERAR, which one written by a
    // KERYX 0.2.40 after a delete comes back as. Only for an event just read.
    const used = (t, query, bare = false) => store.call("Service", "filter", [query])
        .filter((r) => t.isGerarCulto(r.id) && (r.gerar && r.gerar.id ? r.gerar.from === address : bare));
    function write(row, patch) {
        if (!patch) return;
        try { store.call("Service", "update", [row.id, patch]); } catch (err) { log(`[gerar] culto ${row.id}: ${err.message}`); }
    }
    function apply(t, events, tz) {
        const byRow = new Map(events.map((e) => [t.gerarCultoId(e.id), e]));
        if (!byRow.size) return;
        for (const row of used(t, { id: { $in: [...byRow.keys()] } }, true)) {
            const want = t.cultoFromEvent(byRow.get(row.id), tz, address);
            write(row, want && t.cultoPatch(row, want, tz, there()));
        }
    }
    // Used, from yesterday on (its day in the row or in the GERAR), and not among
    // the ones just read.
    function missing(t, events, tz) {
        const read = new Set(events.map((e) => e.id));
        const since = t.nextDay(t.dayOf(there(), tz), -1);
        const dayThere = (r) => { const at = Date.parse(r.gerar.date || ""); return Number.isFinite(at) ? t.dayOf(at, tz) : ""; };
        return used(t, {}).filter((r) => !read.has(r.gerar.id) && (r.date >= since || dayThere(r) >= since));
    }

    // ---- Reading ----
    async function ask(what) {
        const rows = await link.rest("GET", what);
        if (!Array.isArray(rows)) throw new Error("resposta que não é uma lista");
        return rows;
    }
    async function events() {
        const at = there();
        const day = (ms) => encodeURIComponent(new Date(ms).toISOString());
        const query = `events?select=${COLS.join(",")}&date=gte.${day(at - BACK_DAYS * DAY_MS)}&date=lte.${day(at + AHEAD_DAYS * DAY_MS)}&order=date.asc,id.asc&limit=${PAGE}`;
        const all = new Map();
        for (let page = 0; page < PAGES; page += 1) {
            const rows = await ask(`${query}&offset=${page * PAGE}`);
            for (const e of onlyCols(rows)) all.set(e.id, e);
            // A full page is never the end.
            if (rows.length < PAGE) return sorted(all.values());
        }
        throw new Error(`mais de ${PAGE * PAGES} cultos`);
    }
    const good = (t, tz) => { try { return Boolean(tz) && Boolean(t.dayOf(0, tz)); } catch { return false; } };
    async function zone(t) {
        const k = kept();
        try {
            const rows = await ask(ZONE);
            const tz = rows[0] ? rows[0].church_timezone : (k && k.tz) || TZ;
            if (good(t, tz)) return tz;
        } catch (err) {
            if (err.code === "offline" || err.code === "needs") throw err;
            log(`[gerar] fuso da igreja: ${err.status || ""} ${err.pg || ""} ${err.message}`);
        }
        // Never a guess: it would write a wrong hour in every culto used.
        if (!k) throw new Error("sem o fuso da igreja");
        return k.tz;
    }
    async function byId(ids) {
        const found = [];
        for (let i = 0; i < ids.length; i += GROUP) {
            found.push(...await ask(`events?select=${COLS.join(",")}&id=in.(${ids.slice(i, i + GROUP).map(encodeURIComponent).join(",")})`));
        }
        return found;
    }

    async function load(device) {
        const t = await loadTime();
        const mine = () => deviceId() === device;
        const at = now();
        const asked = turn();
        const list = await events();
        const tz = await zone(t);
        // An empty list is also what a computer disconnected there gets.
        if (!list.length && !(await stillLinked())) return;
        if (!mine()) return;
        const k = kept();
        const fresh = take(list, asked);
        const ids = new Set(fresh.map((e) => e.id));
        const late = k ? k.list.filter((e) => !ids.has(e.id) && taken(e) > asked) : list.filter((e) => !ids.has(e.id));
        keep(sorted([...fresh, ...late]), tz, at);
        apply(t, fresh, tz);

        const absent = missing(t, list, tz);
        if (!absent.length) return;
        const again = turn();
        const found = await byId(absent.map((r) => r.gerar.id));
        if (!mine()) return;
        apply(t, take(onlyCols(found), again), tz);
        const here = new Set(found.map((e) => e.id));
        const gone = absent.filter((r) => !here.has(r.gerar.id) && t.cultoState(r.gerar.status) !== "gone");
        // Nothing seen at all is a GERAR that shows this computer nothing.
        if (!gone.length || !(list.length + found.length) || (await stillLinked()) !== true || !mine()) return;
        for (const row of used(t, { id: { $in: gone.map((r) => r.id) } })) write(row, t.cultoGone(row, tz, there()));
    }

    // One reading at a time of each link. A refusal is only said: whether this
    // computer is still in is the heartbeat's to find out (gerarLink.cjs).
    function read() {
        if (!wanted()) return Promise.resolve();
        const device = deviceId();
        if (reading && reading.device === device) return reading.done;
        triedAt = now();
        nextAt = triedAt + READ_MS;
        const mine = { device };
        mine.done = load(device)
            .catch((err) => {
                nextAt = now() + RETRY_MS;
                if (err.code !== "offline" && err.code !== "needs") log(`[gerar] agenda: ${err.status || ""} ${err.pg || ""} ${err.message}`);
            })
            .finally(() => { if (reading === mine) reading = null; });
        reading = mine;
        return mine.done;
    }

    // What the Chat's reading brought (gerarCultos.cjs): the near cultos in the
    // agenda and in their rows. `tz` "" = the zone was not read this time;
    // `asked` = the turn it was asked at.
    async function near({ rows, tz, asked = turn() } = {}) {
        const device = deviceId();
        const t = await loadTime();
        const k = kept();
        const zoneNow = good(t, tz) ? tz : k && k.tz;
        if (!device || deviceId() !== device || !zoneNow || !Array.isArray(rows)) return;
        const brought = onlyCols(rows);
        const fresh = take(brought, asked);
        if (k) {
            const ids = new Set(fresh.map((e) => e.id));
            keep(sorted([...k.list.filter((e) => !ids.has(e.id)), ...fresh]), zoneNow);
        }
        apply(t, fresh, zoneNow);
        // A published one that should be near and did not come, used here or only
        // offered, was cancelled, moved away or deleted: the whole agenda says
        // which, now.
        const at = there();
        const came = new Set(brought.map((e) => e.id));
        const known = [...missing(t, brought, zoneNow).map((r) => r.gerar), ...(k ? k.list : []).filter((e) => !came.has(e.id))];
        if (known.some((e) => { const w = t.cultoWindow(e, zoneNow); return t.cultoState(e.status) === "published" && w && w.from <= at && at < w.to; })) read();
    }

    async function tick() {
        if (!wanted()) return;
        const t = await loadTime();
        const at = there();
        const lately = triedAt + (at - now());
        // The hour of a used culto may still change in its last half hour.
        const soon = () => used(t, {}).some((r) => { const start = r.gerar.start_time ? Date.parse(r.gerar.date) : NaN; return start - SOON_MS <= at && at < start && lately < start - SOON_MS; });
        // `nextAt` far ahead: the PC's clock was put back.
        if (now() >= nextAt || nextAt - now() > READ_MS || soon()) await read();
    }

    function stop() {
        if (every) timers.clearInterval(every);
        every = null;
        const k = kept();
        if (k && readAt && apart(k, readAt)) settings.keep(KEY, { ...k, at: new Date(readAt).toISOString() });
    }

    return {
        view,
        read,
        near: (what) => near(what).catch((err) => log(`[gerar] cultos usados: ${err.message}`)),
        // The link's status changed: read as it comes on, then by the clock.
        follow() {
            sweep();
            if (!wanted()) { stop(); return; }
            if (every) return;
            every = timers.setInterval(() => { tick().catch((err) => log(`[gerar] agenda: ${err.message}`)); }, TICK_MS);
            read();
        },
        tick,
        stop,
    };
}

module.exports = { createGerarAgenda, READ_MS, RETRY_MS, TICK_MS };
