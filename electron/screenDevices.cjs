// The screens on the network (a TV, a tablet on the stage), each by an id of
// its own (owner 2026-11-15, mockup "Palco com vídeo e telas na rede", R1–R3
// = A): the operator names one ("TV do palco"), chooses from the console
// which page it shows, and KERYX remembers that page for when it comes back.
//
//   - the id: random letters and digits the screen's page keeps in its own
//     localStorage (keryx.screenId) and sends with its event stream
//     (/api/events?screen=…&id=…). It names a screen, it opens nothing: the
//     screens' PIN still decides who may watch.
//   - a screen: { name, page, lastSeen } in settings.json "network".screens,
//     this computer's alone (never synced). `page` is the page the operator
//     chose ("" = none: the screen stays where it is); a page picked on the
//     device itself, from its start page, becomes the remembered one too.
//   - shared: two windows of one browser (a PC with two TVs, two OBS sources)
//     say the same id. Found together on different pages (lan.cjs
//     findShared), no page is kept for it and each is known by its address
//     and page, until SHARED_MS after they were last seen together.
//   - lastSeen moves in memory and is saved at most every 10 minutes per
//     screen; a screen not seen for 180 days leaves by itself; 30 at most
//     (the oldest seen goes first). A clock that starts in the past never
//     makes one look forgotten (seenClock.cjs).
//
// Pure Node, unit tested (screenDevices.test.cjs).

const { createSeenClock } = require("./seenClock.cjs");

const ID_RE = /^[a-z0-9]{12,32}$/;
const MAX_SCREENS = 30;
const STALE_MS = 180 * 24 * 60 * 60 * 1000;
const SHARED_MS = 14 * 24 * 60 * 60 * 1000;
const SAVE_EVERY_MS = 10 * 60 * 1000;
const NAME_MAX = 40;

const validId = (id) => typeof id === "string" && ID_RE.test(id);

// A name typed in the console: one line, no control characters, 40 at most.
function cleanName(value) {
    // eslint-disable-next-line no-control-regex
    const one = String(value ?? "").replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim();
    return [...one].slice(0, NAME_MAX).join("").trim();
}

// The saved map, checked: valid ids, pages among `pages` only, none stale,
// MAX_SCREENS at most (the most recently seen kept). alive: the ids seen in
// this run, never stale.
function normalizeScreens(saved, pages, now = Date.now(), alive = new Set()) {
    const seen = (s) => Date.parse(s.lastSeen || "") || 0;
    const rows = Object.entries(saved && typeof saved === "object" && !Array.isArray(saved) ? saved : {})
        .filter(([id, s]) => validId(id) && s && typeof s === "object")
        .map(([id, s]) => [id, { name: cleanName(s.name), page: pages.has(s.page) ? s.page : "", lastSeen: typeof s.lastSeen === "string" ? s.lastSeen : "", ...(typeof s.shared === "string" ? { shared: s.shared } : {}) }])
        .filter(([id, s]) => alive.has(id) || now - seen(s) < STALE_MS)
        .sort((a, b) => seen(b[1]) - seen(a[1]))
        .slice(0, MAX_SCREENS);
    return Object.fromEntries(rows);
}

// load() -> the saved map; save(map) writes it; pages: the paths a screen may
// show (lan.cjs NETWORK_SCREENS); floor: the clock is wrong before it
// (seenClock.cjs); now() for the tests.
function createScreens({ load, save, pages, now = () => Date.now(), floor = 0, log = () => {} } = {}) {
    const clock = createSeenClock({ now, floor });
    const allowed = new Set(pages || []);
    const savedAt = new Map(); // id -> when its lastSeen was last written
    const pending = new Map(); // id -> lastSeen not written yet
    const read = () => normalizeScreens(load(), allowed, now(), clock.alive);
    const write = (map) => save(normalizeScreens(map, allowed, now(), clock.alive));
    const stamp = (id, map) => clock.seen(id, map[id]?.lastSeen, Object.values(map).map((s) => s.lastSeen));
    const change = (id, patch) => {
        if (!validId(id)) return null;
        const map = read();
        const was = map[id] || { name: "", page: "", lastSeen: "" };
        map[id] = { ...was, ...patch, lastSeen: stamp(id, map) };
        pending.delete(id);
        savedAt.set(id, now());
        write(map);
        return map[id];
    };
    // What a screen does by itself (it connected) never fails for a disk that
    // refuses the save: it would lose its stream.
    const quietly = (fn) => { try { fn(); } catch (err) { log(`[keryx-lan] as telas na rede não foram guardadas: ${err.message}`); } };
    return {
        validId,
        get: (id) => (validId(id) ? read()[id] || null : null),
        list: () => read(),
        // The page the operator chose for this screen ("" or "/" = none).
        setPage: (id, page) => change(id, { page: allowed.has(page) ? page : "" }),
        // The page picked on the screen itself, from its start page.
        picked: (id, page) => quietly(() => change(id, { page: allowed.has(page) ? page : "" })),
        // Two windows say this id, and since when nobody saw them together
        // (lan.cjs findShared, at a heartbeat: nobody asked for it).
        share: (id) => quietly(() => change(id, { page: "", shared: stamp(id, read()) })),
        shared: (id) => validId(id) && now() - (Date.parse(read()[id]?.shared || "") || 0) < SHARED_MS,
        rename: (id, name) => change(id, { name: cleanName(name) }),
        // A screen connected: its lastSeen, saved now if it is new or was
        // last written over SAVE_EVERY_MS ago.
        seen(id) {
            if (!validId(id)) return;
            const map = read();
            if (!map[id] || now() - (savedAt.get(id) || 0) >= SAVE_EVERY_MS) { quietly(() => change(id, {})); return; }
            pending.set(id, stamp(id, map));
        },
        // On stop: the lastSeen kept in memory.
        flush() {
            if (!pending.size) return;
            const map = read();
            for (const [id, at] of pending) if (map[id]) map[id] = { ...map[id], lastSeen: at };
            pending.clear();
            quietly(() => write(map));
        },
    };
}

module.exports = { createScreens, normalizeScreens, cleanName, validId, MAX_SCREENS, NAME_MAX };
