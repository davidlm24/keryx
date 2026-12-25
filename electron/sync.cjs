// Sync between the church's computers (docs/desktop-architecture.md §8b). No
// server: each computer writes its own changes to a shared store and reads
// everyone else's. The store is electron/syncStore/ — the hidden
// appDataFolder of the church's Google account (Google Drive direto) — and
// it has Drive's rules: objects written whole and never appended, names that
// are not unique, a listing that may lag a write.
//
//   changes/<pc>/<seq>.jsonl   one pass's outbox entries (up to `batch`), one
//                              JSON object a line, each signed, and a last
//                              line {"keryx":"end","lines":n} that says the
//                              object is all there; a new object every
//                              time, <seq> never used twice by its computer
//   state/<pc>.json            what that computer has read of everyone's
//                              changes and the media its rows use, for the
//                              cleanup; replaced whole
//   computers/<pc>.json        who that computer is; replaced whole
//   keryx-sync.json            the account's key file (syncPairing.cjs)
//   media/<file>               the media files those rows use, by their uuid
//                              name, never overwritten; collected once no
//                              computer uses one (collect())
//
// What this computer has read is kept in its own database (_meta
// "sync.state", never synced), so a restart goes on where it was: per
// computer, the numbers (<seq>) of the changes objects read to their end
// line, as ranges (`seen[pc].done`), plus the ids of the extra objects read
// when two share a name (`seen[pc].dup`); and, for an object read only part
// of the way, how far (`part[id].at`, bytes past its last whole line). An
// object without its end line is cut short (a write that failed, a damaged
// object): it is read as far as it goes and again when it grows; one with
// its end is never read again. Two objects of one name (a Drive upload made
// twice) are each read. Entries are idempotent through store.applyRemote
// (last edit wins per row), which is what makes reading twice, late or out of
// order harmless. A last line without its newline is left for the next pass,
// never skipped.
//
// The text first, the files in their own lanes: a pass writes and reads the
// changes and never waits for a media file. A row goes out saying the size of
// the files it names, and those files wait in `uploads` (in the same state,
// saved before the outbox is pruned, for nothing else would remember them);
// a row that comes in notes its files as `missing` before it is applied, and
// one that is here and in nobody's media/ as owed (given up on when the row
// here changed its file, then named again by a later change of another). One
// lane sends, another brings, a file at a time and the small ones first,
// beside the passes. A write Drive refuses (an account that is full) never
// stops the reading either.
//
// Only computers that entered with the church's account count (PCs
// verificados, electron/syncPairing.cjs): the store holds the account's key
// file, every line and every state object is signed with that key, and what
// does not verify is counted for its computer, never applied (nor counted
// by the cleanup). Without the key nothing is read or written and the
// outbox waits; this computer writes the file back when it is missing or
// damaged, and a key there that is not this one's ("mismatch") is
// syncControl's to join again by itself. A computer another one took out
// (Desconectar: the key file's removed list) stops, and the others skip its
// changes, until someone enters with the account on it again.
//
// Pure Node over the store and a sync store, so it runs under node --test.

const fs = require("node:fs");
const path = require("node:path");
const { isSynced, SYNC_ENTITIES, READ_FROM } = require("./db/syncScope.cjs");
const { dbProblem, diskIsFull, dbMessage } = require("./db/dbErrors.cjs");
const { freeSpaceOf } = require("./mediaImport.cjs");
const { keysFor, readPairing, writePairing, matches, pairingFile, removedOf, secretOf } = require("./syncPairing.cjs");
const { changesName, parseChanges, PC_DIR } = require("./syncStore/index.cjs");

const fsp = fs.promises;

const STATE_KEY = "sync.state";
const BATCH = 500;
// How long the first change of a burst waits for the rest before they go,
// as one object (a pass comes 3 s after each change).
const WRITE_WAIT_MS = 20 * 1000;
// Media named by rows that has not arrived yet, retried every pass (a whole
// library, on a computer that has just entered).
const MISSING_LIMIT = 20000;
// What the screens draw without asking whether it has arrived (the profile's
// own pictures, the church's fonts) travels before its row, up to this size.
const EAGER_BYTES = 8 * 1024 * 1024;
// A full account is asked again for room this much later, or when someone asks.
const FULL_RETRY_MS = 10 * 60 * 1000;
// What a file that comes down leaves free on this computer's disk: the
// database, the settings and Windows itself write there, during the service.
const DISK_RESERVE = 1024 * 1024 * 1024;
// A lane working through many small files saves and says so this often.
const LANE_SAY_MS = 1000;
// computers/<pc>.json: { pc, name, version, bibles, at, sig } — who the
// computer is (its Windows name, its KERYX version, the Bible editions
// installed on it: their names only, never the text), signed like a line,
// rewritten when any of them changes and twice a day (so "visto" stays true
// without a write every pass).
const COMPUTER_REFRESH_MS = 12 * 60 * 60 * 1000;
// The cleanup of media/: how often it looks, how long a file must have been
// unused by every computer before it goes, and how many collected names a
// computer keeps announcing (so one that still uses one puts it back).
const GC_EVERY_MS = 10 * 60 * 1000;
const GC_GRACE_MS = 7 * 24 * 60 * 60 * 1000;
const COLLECTED_LIMIT = 500;
// The state object's format: 2 since the store (an older KERYX wrote byte
// cursors by file name, which say nothing about objects).
const STATE_V = 2;
// Compaction (compact()): this computer's changes objects older than this
// become one, at most this often, so a year of passes is not thousands of
// objects on Drive.
const COMPACT_AGE_MS = 14 * 24 * 60 * 60 * 1000;
const COMPACT_EVERY_MS = 14 * 24 * 60 * 60 * 1000;
// keryx-media://<file> in a row; the app's own files (keryx-media://bundled/…)
// ship with every copy and never travel.
const MEDIA_REF = /keryx-media:\/\/([A-Za-z0-9][A-Za-z0-9._-]*)(?![A-Za-z0-9._/-])/g;

// The end line; a compacted object's also says which numbers it holds.
const endLine = (n, range = null) => `${JSON.stringify(range ? { keryx: "end", lines: n, range } : { keryx: "end", lines: n })}\n`;
const isEnd = (e) => Boolean(e && typeof e === "object" && e.keryx === "end");
// The lines an object holds before its end line (at `end`), blank ones aside.
const linesBefore = (buf, end) => buf.toString("utf8", 0, end).split("\n").filter((l) => l.trim()).length;
// An object that says it is all there, and is.
function isWhole(buf) {
    const start = buf.lastIndexOf(0x0a, buf.length - 2) + 1;
    try {
        const e = JSON.parse(buf.toString("utf8", start));
        return buf[buf.length - 1] === 0x0a && isEnd(e) && linesBefore(buf, start) === e.lines;
    } catch {
        return false;
    }
}
const computerName = (pc) => `computers/${pc}.json`;
const stateName = (pc) => `state/${pc}.json`;
const mediaName = (name) => `media/${name}`;
// A local download on its way, kept to go on from after a cut.
const tempOf = (name) => `.${name}.sync.partial`;

function mediaRefs(row) {
    if (!row) return [];
    const names = new Set();
    for (const m of JSON.stringify(row).matchAll(MEDIA_REF)) {
        if (!m[1].endsWith(".partial")) names.add(m[1]);
    }
    return [...names];
}

async function sizeOf(file) {
    try {
        const st = await fsp.stat(file);
        return st.isFile() ? st.size : -1;
    } catch {
        return -1;
    }
}

// -- Ranges of numbers ([[from, to], …], sorted, apart) ----------------------

// n, or the numbers n..to.
function addRange(ranges, n, to = n) {
    const out = [];
    let lo = n;
    let hi = to;
    for (const [a, b] of Array.isArray(ranges) ? ranges : []) {
        if (b < lo - 1 || a > hi + 1) out.push([a, b]);
        else {
            lo = Math.min(lo, a);
            hi = Math.max(hi, b);
        }
    }
    out.push([lo, hi]);
    return out.sort((x, y) => x[0] - y[0]);
}

const inRanges = (ranges, n) => (Array.isArray(ranges) ? ranges : []).some(([a, b]) => n >= a && n <= b);
const rangeWithin = ([a, b], ranges) => (Array.isArray(ranges) ? ranges : []).some(([x, y]) => a >= x && b <= y);

// One line per row and moment: two writes of the same row in the same
// millisecond (a create and its first update) have the same date, and the
// other computers would take only the first. The later one wins; the
// profile's entries carry only the fields they set, so they are merged.
function coalesce(entries, pc) {
    const out = [];
    const where = new Map();
    for (const e of entries) {
        const line = { seq: e.seq, entity: e.entity, id: e.id, op: e.op, row: e.row, at: e.at, pc, versions: e.versions };
        const key = `${e.entity}\u0000${e.id}\u0000${e.at}`;
        const i = where.get(key);
        if (i === undefined) {
            where.set(key, out.length);
            out.push(line);
            continue;
        }
        const prev = out[i];
        if (e.entity === "User" && prev.op === "upsert" && e.op === "upsert") line.row = { ...prev.row, ...e.row };
        out[i] = line;
    }
    return out;
}

// What a line's file is to the screens (EAGER_BYTES).
const drawnAtOnce = (e) => e.entity === "User" || (e.entity === "Media" && e.row?.category === "font");

// What stopped a pass, as the page says it. This computer's own disk in its
// words: a full one with what the next passes do by themselves.
const reasonOf = (err) => (dbProblem(err) ? dbMessage(err).message : (err && err.message) || String(err));
const passError = (err) => (diskIsFull(err)
    ? "O disco deste computador está cheio. Libere espaço para o KERYX voltar a sincronizar."
    : `Não foi possível sincronizar: ${reasonOf(err)}`);

// The answers that end a pass and a lane: Drive or the sign-in is gone.
const stops = (err) => ["offline", "auth", "config"].includes(err && err.code);

// The next file of a queue ([{ name, size }]): the smallest not tried yet.
function nextFile(queue, tried) {
    let best = null;
    for (const f of queue) {
        if (!tried.has(f.name) && (!best || (f.size ?? Infinity) < (best.size ?? Infinity))) best = f;
    }
    return best;
}

const isEntry = (e, pc) => e && typeof e === "object" && !Array.isArray(e)
    && typeof e.entity === "string" && (e.op === "upsert" || e.op === "delete")
    && String(e.pc || "").toLowerCase() === pc;

// The Bible editions a computer object lists: short names ("NVI"), a few.
const BIBLES_LIMIT = 20;
const editionList = (v) => (Array.isArray(v)
    ? [...new Set(v.filter((x) => typeof x === "string" && /^[A-Za-z0-9]{1,12}$/.test(x)).map((x) => x.toUpperCase()))].sort().slice(0, BIBLES_LIMIT)
    : []);

// The computer an object's name belongs to (changes/, computers/, state/).
const pcOfName = (name) => {
    const m = /^(?:changes|computers|state)\/([^/.]+)/.exec(String(name));
    return m && PC_DIR.test(m[1]) ? m[1].toLowerCase() : null;
};

// Objects by the computer they belong to.
function byPc(list) {
    const out = new Map();
    for (const o of list) {
        const pc = pcOfName(o.name);
        if (!pc) continue;
        if (!out.has(pc)) out.set(pc, []);
        out.get(pc).push(o);
    }
    return out;
}

// A computer object: { name, version, bibles, at, verified } (verified only
// with `keys`; without, the name is shown as the store says it), or null.
async function readComputer(shared, obj, keys = null) {
    let text;
    try {
        const bytes = await shared.read(obj.id);
        if (!bytes) return null;
        text = bytes.toString("utf8").trim();
    } catch {
        return null;
    }
    let info;
    try {
        info = JSON.parse(text);
    } catch {
        return null;
    }
    if (!info || typeof info !== "object") return null;
    const verified = keys ? keys.verify(text) : null;
    if (keys && !verified) return { name: null, version: null, bibles: [], at: null, verified: false };
    const str = (v, n) => (typeof v === "string" ? v.slice(0, n) : null);
    return { name: str(info.name, 80), version: str(info.version, 40), bibles: editionList(info.bibles), at: str(info.at, 40), verified };
}

// Of a computer's objects of one name (a copy may sit beside it): the
// verified one, the newest by what it says.
async function bestComputer(shared, objs, keys) {
    let best = null;
    for (const o of objs) {
        const who = await readComputer(shared, o, keys);
        if (!who) continue;
        if (!best || (who.verified && !best.verified) || (Boolean(who.verified) === Boolean(best.verified) && String(who.at || "") > String(best.at || ""))) best = who;
    }
    return best;
}

// The state a restored database goes on with ("Voltar todos", an import used
// everywhere): what it had read of the others, so their later changes are read
// again, but the numbers this computer has written since, from the database it
// replaced (`live`), or its own objects would look unfinished. -> null: nothing
// to carry.
function stateAfterRestore(restored, live, pc) {
    if (!live?.out || live.out.pc !== String(pc).toLowerCase()) return null;
    const same = restored && restored.store === live.store && restored.pairing === live.pairing;
    return { ...(same ? restored : { store: live.store, pairing: live.pairing }), out: live.out };
}

// The state of a database a backup took the place of as KERYX opened
// (dataRescue.cjs), with no "Voltar todos" asked: what this computer sent after
// that backup is only in its own objects now, so they are read once as another
// computer's are (readOwn), but for the ones that backup already held.
function stateAfterRescue(restored, pc) {
    const me = String(pc).toLowerCase();
    const s = restored && typeof restored === "object" ? restored : {};
    const had = s.out?.pc === me ? s.out.whole : s.seen?.[me]?.done;
    return { ...s, reread: true, seen: { ...s.seen, [me]: { done: Array.isArray(had) ? had : [], dup: {} } } };
}

// A list of files kept in the state: [{ name, size }].
const filesIn = (v) => (Array.isArray(v) ? v.filter((m) => m && typeof m.name === "string") : []);

const emptyGc = () => ({ at: null, candidates: {}, marks: {}, collected: [] });

// getStore() -> the sync store (syncStore/), or null (off). getPairing() ->
// { id, key } (the account's key and its file's id, syncPairing.cjs), or
// null (this computer has not joined yet). describe({ bibles: true }) -> { name,
// version, bibles }: this computer as the others list it. onStatus(status, done): after
// every pass (done: it read everything, even when something it wrote was
// refused); onFiles(): the files still to come, or to go, changed. held():
// no pass runs while it is true, whoever asks (a restore's answer still to
// be carried out, syncControl.cjs).
function createSyncEngine({
    store, mediaDir, getStore = null, getPairing = () => null, describe = null, log = console.warn, batch = BATCH, now = () => new Date(), onStatus = null, onFiles = null, held = () => false,
    gcEveryMs = GC_EVERY_MS, gcGraceMs = GC_GRACE_MS, writeWaitMs = WRITE_WAIT_MS,
    compactAgeMs = COMPACT_AGE_MS, compactEveryMs = COMPACT_EVERY_MS,
    freeSpace = freeSpaceOf, reserve = DISK_RESERVE,
}) {
    const pc = String(store.pcId).toLowerCase();
    // A complete line that is not JSON, by object: the object's size when it
    // was seen. Skipped once the object stops changing (it was not still
    // arriving).
    const unreadable = new Map();
    let status = { state: "off", folder: null, pc };
    // The state in use (loadState): the pass and the two lanes change the same
    // object, each in one go, and save it. Before the first pass, what the
    // last run left: the media files rows here name and that have not arrived,
    // for the windows to say "Baixando…".
    let live = (() => {
        const saved = store.getMeta(STATE_KEY);
        return { missing: filesIn(saved?.missing), uploads: filesIn(saved?.uploads) };
    })();
    // The two lanes under way (their promises), and whether a pass came since
    // each last looked (then what it tried is tried again).
    let sending = null;
    let bringing = null;
    let sendFresh = false;
    let bringFresh = false;
    // Files sent in this run: a listing that lags may not show them yet. And
    // the ones a line of the log already said do not go up.
    const sentNow = new Set();
    const refused = new Set();
    let sentTo = null; // the store they went to
    // The files this computer's disk has no room for (name -> bytes), and
    // what was free when it last looked.
    const tooBig = new Map();
    let freeNow = 0;
    let looked = false; // the lane went through what was missing, in this run
    // When the account was found full and the size it refused (a small file may
    // still fit: that says nothing of the room for the big one), and when the
    // windows last heard.
    let fullAt = null;
    let fullSize = 0;
    let toldAt = 0;
    // The media the rows here use, worked out again after a change.
    let refs = null;
    store.onChange((event) => {
        if (isSynced(event.entity)) refs = null;
    });
    // The state object last written, so an unchanged one is not written again.
    let published = "";
    let lastLogged = "";
    let applying = false;
    let running = null;
    let settled = null; // the pass under way and the files after it
    let again = false;
    let timer = null;
    let debounce = null;
    let unsubscribe = null;
    let keys = null; // keysFor the pairing in use, made again when it changes
    // When the outbox was first seen waiting (this run), and the pass that
    // comes when the wait is over.
    let pendingSince = null;
    let waitTimer = null;
    let flushAsked = false;
    // Changes objects that compaction joined in this pass.
    let compacted = 0;
    // The media files coming down now ([{ name, size, tmp, done }]; done: the
    // download's promise): the lane's, and a small one a pass brings before its
    // row. The first is the cloud's "Chegando · 64 %": how far it got is the
    // hidden file's size.
    const arriving = [];

    // The store in use, or null (off).
    function current() {
        return getStore ? getStore() || null : null;
    }

    const setStatus = (next, done = false) => {
        status = { pc, ...next };
        if (onStatus) {
            try {
                onStatus(view(), done);
            } catch { /* a listener's problem */ }
        }
    };

    // The status with what the lanes know now. `busy`: a pass runs or a file
    // goes or comes (the cloud's dot pulses); full: the account has no room
    // for what waits here; noRoom: this computer's disk has none for what is
    // coming ({ files, need: their bytes, free, lacks: what to free }; null:
    // it has; undefined: not known yet).
    const view = () => ({
        ...status,
        busy: Boolean(running || sending || bringing),
        ...(status.missingMedia === undefined ? {} : { missingMedia: live.missing.length, unsentMedia: live.uploads.length, full: fullAt !== null, noRoom: live.missing.length && !looked ? undefined : noRoom() }),
    });

    function noRoom() {
        const sizes = live.missing.map((m) => tooBig.get(m.name)).filter((n) => n !== undefined);
        const need = sizes.reduce((a, b) => a + b, 0);
        return sizes.length ? { files: sizes.length, need, free: freeNow, lacks: Math.max(0, need + reserve - freeNow) } : null;
    }

    // The files still to come, or to go, changed: saved, and the windows told.
    // Losing the last of them is harmless (a file that is here, or there, is
    // taken off the list at the next try).
    function filesChanged(atOnce = false) {
        const t = Date.now();
        if (!atOnce && t - toldAt < LANE_SAY_MS) return;
        toldAt = t;
        saveState(live);
        if (onFiles) {
            try {
                onFiles();
            } catch { /* a listener's problem */ }
        }
    }

    const logOnce = (message) => {
        if (message === lastLogged) return;
        lastLogged = message;
        if (message) log(`[keryx-sync] ${message}`);
    };

    // What was read and the writer's number belong to one store; another
    // starts over (reading twice is harmless). The writer's state is also
    // this computer's: a database brought from elsewhere drops it. Another
    // key (the account's changed, or the computer joined again) reads
    // everything again: lines skipped under the old key may verify now. A
    // state an older KERYX saved for its shared folder is another store's:
    // it starts over.
    function loadState(key, pairing) {
        const saved = store.getMeta(STATE_KEY);
        const reread = saved?.reread === true;
        const fresh = { store: key, pairing, seen: {}, part: {}, peers: {}, out: null, missing: [], uploads: [], me: null, removed: [], gc: emptyGc(), reread };
        if (!saved || saved.store !== key) return fresh;
        const gc = saved.gc && typeof saved.gc === "object" ? saved.gc : {};
        const sameCode = saved.pairing === pairing;
        const part = sameCode && saved.part && typeof saved.part === "object" ? saved.part : {};
        const out = saved.out && saved.out.pc === pc ? saved.out : null;
        const marks = gc.marks && typeof gc.marks === "object" ? gc.marks : {};
        return {
            store: key,
            pairing,
            seen: sameCode && saved.seen && typeof saved.seen === "object" ? saved.seen : {},
            part,
            peers: sameCode && saved.peers && typeof saved.peers === "object" ? saved.peers : {},
            me: sameCode && saved.me && saved.me.pc === pc ? saved.me : null,
            removed: sameCode && Array.isArray(saved.removed) ? saved.removed : [],
            out,
            missing: filesIn(saved.missing),
            uploads: filesIn(saved.uploads),
            gc: {
                at: typeof gc.at === "string" ? gc.at : null,
                candidates: gc.candidates && typeof gc.candidates === "object" ? gc.candidates : {},
                marks,
                collected: Array.isArray(gc.collected) ? gc.collected : [],
            },
            reread,
        };
    }
    const saveState = (state) => store.setMeta(STATE_KEY, state);
    const seenOf = (state, from) => {
        const t = state.seen[from] || (state.seen[from] = { done: [], dup: {} });
        if (!Array.isArray(t.done)) t.done = [];
        if (!t.dup || typeof t.dup !== "object") t.dup = {};
        return t;
    };

    // -- Out: this computer's outbox to the store ------------------------------

    // Whether a file is in media/, or on its way there from here.
    const travels = (media, state, name) => media.has(name) || sentNow.has(name) || state.uploads.some((u) => u.name === name);

    // The media a row names and this computer has: { file: size }, so a reader
    // knows when one has arrived whole. What is not in media/ yet waits in
    // `uploads` for its lane; the little the screens draw at once goes now.
    async function shipMedia(shared, media, state, line) {
        const sizes = {};
        for (const name of mediaRefs(line.row)) {
            const local = path.join(mediaDir, name);
            const size = await sizeOf(local);
            if (size < 0) continue;
            sizes[name] = size;
            if (travels(media, state, name)) continue;
            if (drawnAtOnce(line) && size <= EAGER_BYTES) {
                try {
                    const made = await shared.upload(mediaName(name), local);
                    media.set(name, made ? [made] : []);
                    sentNow.add(name);
                    continue;
                } catch (err) {
                    if (stops(err)) throw err;
                }
            }
            state.uploads.push({ name, size });
        }
        return Object.keys(sizes).length ? sizes : undefined;
    }

    // One new object per batch. Its number is kept before it is written, so
    // it is never used twice (a crash after the write sends the same entries
    // again under the next one, which nobody minds), and it is past every
    // number of this computer the store shows (its database brought back
    // from a backup). A burst of edits is one object: the outbox waits until
    // its first entry has waited writeWaitMs, or a batch is full, or the
    // pass is asked to flush (Sincronizar agora, a join); a pass then comes
    // by itself when the wait is over.
    async function writeOut(shared, state, own, media, flush) {
        // This computer's objects that were reserved and never confirmed
        // whole (KERYX closed mid-write, or Drive locked the file): never
        // finished, they would hold every computer's cleanup back for good.
        // Their entries are still in the outbox (it is pruned only after the
        // confirmation), so they go again under a new number. One that is
        // whole all the same is confirmed, never removed: KERYX closed before
        // it kept Drive's answer, or its database came back from a backup, and
        // then what it holds may be nowhere else.
        const whole = state.out?.whole || [];
        for (let i = own.length - 1; i >= 0; i--) {
            const p = parseChanges(own[i].name);
            const seq = p?.seq || 0;
            if (!p || p.range || !state.out?.first || seq < state.out.first || seq > state.out.n || inRanges(whole, seq)) continue;
            try {
                const buf = await shared.read(own[i].id);
                if (buf && isWhole(buf)) {
                    state.out.whole = addRange(state.out.whole, seq);
                    continue;
                }
                await shared.remove(own[i].id);
                own.splice(i, 1);
            } catch { /* locked: next pass */ }
        }
        const waiting = store.outbox(0, batch);
        if (!waiting.length) {
            pendingSince = null;
            return 0;
        }
        const t = now().getTime();
        if (pendingSince === null) pendingSince = t;
        const left = writeWaitMs - (t - pendingSince);
        if (!flush && waiting.length < batch && left > 0) {
            passLater(left);
            return 0;
        }
        let sent = 0;
        for (;;) {
            const entries = store.outbox(0, batch);
            if (!entries.length) break;
            const lines = coalesce(entries, pc);
            for (const line of lines) {
                if (line.op !== "upsert") continue;
                const sizes = await shipMedia(shared, media, state, line);
                if (sizes) line.media = sizes;
            }
            const text = lines.map((line) => keys.sign(JSON.stringify(line)) + "\n").join("") + endLine(lines.length);
            const onStore = own.reduce((n, o) => Math.max(n, parseChanges(o.name)?.hi || 0), 0);
            const seq = Math.max(state.out?.n || 0, onStore) + 1;
            state.out = { ...state.out, pc, n: seq, first: state.out?.first || seq, whole: state.out?.whole || [] };
            saveState(state);
            own.push(await shared.putNew(changesName(pc, seq), Buffer.from(text), { pc, seq: String(seq) }));
            state.out.whole = addRange(state.out.whole, seq);
            saveState(state);
            // Only what is in the store, whole, is forgotten.
            store.pruneOutbox(entries[entries.length - 1].seq);
            sent += lines.length;
        }
        pendingSince = null;
        return sent;
    }

    function passLater(ms) {
        if (!timer) return; // not started (a test, or a pass asked by hand)
        clearTimeout(waitTimer);
        waitTimer = setTimeout(() => { pass(); }, Math.max(0, ms) + 50);
        waitTimer.unref?.();
    }

    // This computer's object, when what it says changed, it is gone, or it
    // is half a day old.
    async function writeComputer(shared, state) {
        if (!describe) return;
        let me;
        try {
            me = describe({ bibles: true }) || {};
        } catch {
            return;
        }
        const name = String(me.name || "").slice(0, 80);
        const version = String(me.version || "").slice(0, 40);
        const bibles = editionList(me.bibles);
        const last = state.me;
        const at = now();
        const fresh = last && last.name === name && last.version === version && String(last.bibles || []) === String(bibles)
            && at - Date.parse(last.at || 0) < COMPUTER_REFRESH_MS;
        if (fresh && (await shared.list(computerName(pc))).some((o) => o.name === computerName(pc))) return;
        const body = { pc, name, version, bibles, at: at.toISOString() };
        await shared.putWhole(computerName(pc), Buffer.from(keys.sign(JSON.stringify(body)) + "\n"));
        state.me = { pc, name, version, bibles, at: body.at };
    }

    // -- In: everyone else's changes -------------------------------------------

    function noteMissing(state, name, size) {
        const at = state.missing.findIndex((m) => m.name === name);
        if (at >= 0) state.missing.splice(at, 1);
        state.missing.push({ name, size: Number.isFinite(size) ? size : null });
        if (state.missing.length > MISSING_LIMIT) state.missing.splice(0, state.missing.length - MISSING_LIMIT);
    }

    // A file from media/ into the media folder, when it is there whole (the
    // size its row said; of two objects of the name, one that has it).
    // Through a hidden name, kept after a cut so the next try goes on from
    // it. -> true when the file is here now; false when it did not come, "cut"
    // when it stopped on its way. One the disk has no room for (its bytes and
    // the reserve) is not begun, and what it had here gives its room back. A
    // pass and the lane that want the same file share one download: two would
    // write over each other in the same hidden file.
    function fetchFile(shared, media, name, expected) {
        const same = arriving.find((a) => a.name === name);
        if (same) return same.done;
        const mine = { name, size: null, tmp: path.join(mediaDir, tempOf(name)), done: null };
        arriving.push(mine);
        mine.done = bringOne(shared, media, name, expected, mine).finally(() => { arriving.splice(arriving.indexOf(mine), 1); });
        return mine.done;
    }

    async function bringOne(shared, media, name, expected, mine) {
        const local = path.join(mediaDir, name);
        if ((await sizeOf(local)) >= 0) return true;
        let cut = false;
        const objs = [];
        for (const o of media.get(name) || []) {
            if (o.size == null) {
                const st = await shared.stat(o.id).catch(() => null);
                if (!st) continue;
                o.size = st.size;
            }
            if (expected == null || o.size === expected) objs.push(o);
        }
        if (!objs.length) return false;
        await fsp.mkdir(mediaDir, { recursive: true });
        const { tmp } = mine;
        const roomLeft = async () => {
            freeNow = await freeSpace(mediaDir);
            return freeNow;
        };
        const giveUp = async (o) => {
            tooBig.set(name, o.size);
            for (const f of [tmp, `${tmp}.id`]) await fsp.rm(f, { force: true }).catch(() => {});
        };
        for (const o of objs) {
            const kept = (await fsp.readFile(`${tmp}.id`, "utf8").catch(() => "")).trim() === o.id ? Math.max(0, await sizeOf(tmp)) : 0;
            if (o.size - kept + reserve > (await roomLeft())) {
                await giveUp(o);
                continue;
            }
            mine.size = o.size;
            try {
                await shared.download(o.id, tmp, { room: async () => (await roomLeft()) >= reserve });
            } catch (err) {
                if (stops(err)) throw err;
                if (diskIsFull(err)) await giveUp(o);
                if (err && err.code === "cut") cut = true;
                continue; // cut or locked: retried, from where it stopped
            }
            if ((await sizeOf(tmp)) !== o.size) {
                await fsp.rm(tmp, { force: true }).catch(() => {});
                continue;
            }
            if ((await sizeOf(local)) < 0) await fsp.rename(tmp, local);
            await fsp.rm(tmp, { force: true }).catch(() => {});
            tooBig.delete(name);
            return true;
        }
        return cut ? "cut" : false;
    }

    // The files a row names and that are not here: noted, for the lane that
    // brings them, before the row is applied. The little the screens draw at
    // once is fetched now. Those that are here go in `held`: { name, size }.
    async function noteMedia(shared, media, state, entry, held) {
        if (entry.op !== "upsert") return false;
        let noted = false;
        for (const name of mediaRefs(entry.row)) {
            const size = await sizeOf(path.join(mediaDir, name));
            if (size >= 0) {
                held.push({ name, size });
                continue;
            }
            const expected = entry.media && Number.isFinite(entry.media[name]) ? entry.media[name] : null;
            if (expected != null && expected <= EAGER_BYTES && drawnAtOnce(entry)) {
                try {
                    if ((await fetchFile(shared, media, name, expected)) === true) continue;
                } catch { /* locked or offline: retried */ }
            }
            noteMissing(state, name, expected);
            noted = true;
        }
        return noted;
    }

    // The files a row here names and the line that has just been applied to it
    // did not: a file that came back brought the still read from it
    // (fieldVersions.cjs). Owed from here, or still to come, like any other.
    async function noteBrought(state, entries, held) {
        let noted = false;
        for (const { entity, id, row } of entries) {
            if (!READ_FROM[entity]) continue;
            const said = new Set(mediaRefs(row));
            for (const name of mediaRefs(store.call(entity, "filter", [{ id }])[0])) {
                if (said.has(name)) continue;
                const size = await sizeOf(path.join(mediaDir, name));
                if (size >= 0) held.push({ name, size });
                else if (!state.missing.some((m) => m.name === name)) {
                    noteMissing(state, name, null);
                    noted = true;
                }
            }
        }
        return noted;
    }

    async function applyBatch(shared, media, state, entries, totals) {
        if (!entries.length) return;
        let noted = false;
        const held = [];
        for (const entry of entries) noted = (await noteMedia(shared, media, state, entry, held)) || noted;
        // Said before the rows are: "Baixando…", not "Arquivo não encontrado".
        if (noted) filesChanged(true);
        applying = true;
        try {
            const r = store.applyRemote(entries, { own: state.reread });
            totals.applied += r.applied;
            totals.skipped += r.skipped;
            totals.failed += r.failed;
        } finally {
            applying = false;
        }
        if (await noteBrought(state, entries, held)) filesChanged(true);
        // A file a row names, on this disk and not in media/: this computer
        // owed it and gave it up when no row here named it any more. Nobody
        // else may have it. After the rows, or the lane would let it go again.
        for (const { name, size } of held) if (!travels(media, state, name)) state.uploads.push({ name, size });
    }

    // Reads one changes object from where it was left. Stops at a last line
    // still without its newline, and at an unreadable line until the object
    // has stopped growing or a later line shows it went on; at its end line
    // it is done for good, when it holds the lines it says (else it is read
    // again from there at the next pass). `alone`: the only object of its
    // name (else it is remembered by its id; one read part of the way stays
    // read by its id, even if a copy of it was read whole and went). Its
    // size is asked only here, for an object not read whole. -> false when
    // it is gone.
    // A compacted object (seq..hi) counts as read when all its numbers are;
    // else it is read once, and then they all are.
    async function readObject(shared, media, state, obj, from, alone, totals) {
        const { seq, hi } = parseChanges(obj.name);
        const seen = seenOf(state, from);
        const part = state.part[obj.id];
        if (alone ? rangeWithin([seq, hi], seen.done) && !part : seen.dup[obj.id]) return true;
        if (obj.size == null) {
            let st;
            try {
                st = await shared.stat(obj.id);
            } catch {
                return true; // locked: next pass
            }
            if (!st) return false;
            Object.assign(obj, st);
        }
        let offset = part ? Number(part.at) || 0 : 0;
        if (part && obj.size === offset) return true;
        // Shorter than what was read: replaced by another copy. Read it again.
        if (obj.size < offset) offset = 0;
        let buf;
        try {
            buf = await shared.read(obj.id);
        } catch {
            return true; // locked by the sync service: next pass
        }
        if (!buf) return false;
        if (buf.length < offset) offset = 0;
        let pos = offset;
        let pending = [];
        let ended = false;
        const flush = async () => {
            await applyBatch(shared, media, state, pending, totals);
            pending = [];
            if (ended) {
                delete state.part[obj.id];
                seen.done = addRange(seen.done, seq, hi);
                if (!alone) seen.dup[obj.id] = 1;
            } else {
                state.part[obj.id] = { pc: from, seq, at: pos };
            }
            saveState(state);
        };
        while (pos < buf.length) {
            const nl = buf.indexOf(0x0a, pos);
            if (nl < 0) break;
            const start = pos;
            const text = buf.toString("utf8", pos, nl).trim();
            let entry = null;
            if (text) {
                try {
                    entry = JSON.parse(text);
                } catch {
                    const later = buf.indexOf(0x0a, nl + 1) >= 0;
                    if (!later && unreadable.get(obj.id) !== buf.length) {
                        unreadable.set(obj.id, buf.length);
                        break;
                    }
                    totals.bad += 1;
                    logOnce(`linha ilegível ignorada em ${obj.name}`);
                }
            }
            pos = nl + 1;
            if (isEnd(entry)) {
                if (linesBefore(buf, start) === entry.lines) ended = true;
                else {
                    // Lines missing (a copy cut short and closed): not done.
                    pos = start;
                    logOnce(`objeto incompleto em ${obj.name}: lido de novo na próxima passada`);
                }
                break;
            }
            if (isEntry(entry, from)) {
                // Signed with this church's key, or not taken at all.
                const peer = state.peers[from] || (state.peers[from] = { ok: 0, rejected: 0, last: null });
                if (keys.verify(text)) {
                    delete entry.sig;
                    pending.push(entry);
                    peer.ok += 1;
                    peer.last = "ok";
                } else {
                    peer.rejected += 1;
                    peer.last = "rejected";
                    totals.rejected += 1;
                    logOnce(`linhas sem a assinatura da conta ignoradas em ${obj.name}`);
                }
            }
            if (pending.length >= batch) await flush();
        }
        await flush();
        return true;
    }

    // After a rescue (stateAfterRescue): this computer's own objects, until
    // each was read to its end (one cut short never will be). What was edited
    // here since is newer, and stays.
    async function readOwn(shared, media, state, objs, totals) {
        const count = new Map();
        for (const o of objs) count.set(o.name, (count.get(o.name) || 0) + 1);
        let left = 0;
        for (const o of [...objs].sort((a, b) => parseChanges(a.name).seq - parseChanges(b.name).seq)) {
            if (!(await readObject(shared, media, state, o, pc, count.get(o.name) === 1, totals))) continue;
            const { seq, hi } = parseChanges(o.name);
            const seen = seenOf(state, pc);
            if (!state.part[o.id] && !seen.dup[o.id] && !rangeWithin([seq, hi], seen.done)) left += 1;
        }
        if (left) return;
        state.reread = false;
        delete state.seen[pc];
        delete state.peers[pc];
        for (const [id, p] of Object.entries(state.part)) if (p.pc === pc) delete state.part[id];
        saveState(state);
    }

    async function readIn(shared, media, state) {
        const totals = { applied: 0, skipped: 0, failed: 0, bad: 0, rejected: 0 };
        const out = new Map(state.removed.map((r) => [r.pc, r]));
        const listed = (await shared.list("changes/", { quick: true })).filter((o) => parseChanges(o.name));
        const changes = byPc(listed);
        // Every changes object there now (a mark's objects that went are not waited for).
        const present = new Set(listed.map((o) => o.id));
        const who = byPc(await shared.list("computers/"));
        const states = byPc(await shared.list("state/"));
        const pcs = new Set([...changes.keys(), ...who.keys(), ...states.keys()]);
        const computers = [];
        if (state.reread) await readOwn(shared, media, state, changes.get(pc) || [], totals);
        for (const from of pcs) {
            if (from === pc) continue;
            const seen = { pc: from, name: null, version: null, bibles: [], seen: null, signed: null, files: 0, lastChange: 0 };
            const info = await bestComputer(shared, (who.get(from) || []).filter((o) => o.name === computerName(from)), keys);
            if (info) {
                seen.signed = info.verified;
                if (info.verified) Object.assign(seen, { name: info.name, version: info.version, bibles: info.bibles, seen: info.at });
            }
            // Taken out: listed, never read, until someone enters on it again.
            if (out.has(from)) {
                seen.removed = { at: out.get(from).at, by: out.get(from).by };
                computers.push(seen);
                continue;
            }
            // In order, the first made first among objects of one name.
            const objs = (changes.get(from) || []).sort((a, b) => (parseChanges(a.name).seq - parseChanges(b.name).seq) || a.created - b.created);
            const count = new Map();
            for (const o of objs) count.set(o.name, (count.get(o.name) || 0) + 1);
            for (const o of objs) {
                present.add(o.id);
                if (!(await readObject(shared, media, state, o, from, count.get(o.name) === 1, totals))) continue;
                seen.files += 1;
                seen.lastChange = Math.max(seen.lastChange, o.modified || 0);
            }
            // When it last wrote: its newest object (one stat, not one an object).
            const newest = objs[objs.length - 1];
            if (newest && newest.modified == null) {
                const st = await shared.stat(newest.id).catch(() => null);
                if (st) seen.lastChange = Math.max(seen.lastChange, st.modified || 0);
            }
            computers.push(seen);
        }
        // verified: the last line read from it carried this church's
        // signature (false: it writes without the key, or with an old one);
        // with no line read yet, its computer object says; null: nothing at
        // all. name, version, bibles, seen: from its computer object, only
        // when signed.
        return {
            totals,
            present,
            computers: computers.map(({ signed, ...c }) => {
                const peer = state.peers[c.pc];
                return {
                    ...c,
                    lastChange: c.lastChange ? new Date(c.lastChange).toISOString() : null,
                    verified: peer && peer.last ? peer.last === "ok" : signed,
                    rejected: peer ? peer.rejected : 0,
                };
            }),
        };
    }

    // -- The cleanup of media/ ---------------------------------------------------
    //
    // media/ only grows as rows bring files; a video deleted on every
    // computer would hold the space for ever. A file there goes only when it
    // has been unused for gcGraceMs by every computer and every computer has
    // read past the moment it became unused — which is when each of them had
    // taken the deletes that freed it. Each computer says both in its own
    // state object (written after it reads): `read`, what it has read, and
    // `refs`, the media its rows use. A computer that has written changes
    // and no state object (one not yet run), or only an older KERYX's (whose
    // byte cursors say nothing about objects), holds every file. Only the
    // shared copy goes: the media folder of each computer is never touched.
    // A computer that still uses a file someone collected (a row edited while
    // it was away) puts it back from its own media folder: the names
    // collected are announced in the state object (`collected`). The state
    // object is signed like a line: only computers with the account's key
    // count, and a computer taken out (Desconectar) holds nothing back.

    // The media every row here names (the church's content only).
    function liveRefs() {
        if (refs) return refs;
        const names = new Set();
        for (const entity of SYNC_ENTITIES) {
            let rows = [];
            try {
                rows = store.call(entity, "list", []);
            } catch { /* not in this schema */ }
            for (const row of rows) for (const name of mediaRefs(row)) names.add(name);
        }
        refs = names;
        return names;
    }

    // And the ones named only by what a newer KERYX sent, kept here for the
    // update: this computer may be the only one that has them, or nothing
    // would ask for them afterwards.
    const parkedRefs = () => new Set(store.parkedRows().flatMap(mediaRefs));

    const readOf = (state) => ({ seen: state.seen, part: state.part });

    async function publish(shared, state, names) {
        const body = { v: STATE_V, pc, read: readOf(state), refs: [...names].sort(), collected: state.gc.collected };
        const text = JSON.stringify(body);
        // Unchanged and still there (someone may have deleted it).
        if (text === published && (await shared.list(stateName(pc))).some((o) => o.name === stateName(pc))) return;
        await shared.putWhole(stateName(pc), Buffer.from(keys.sign(JSON.stringify({ ...body, at: now().toISOString() }))));
        published = text;
    }

    // The other computers that count: every one with a state object or whose
    // lines verified, and the newest signed state object each wrote (null:
    // none yet, which holds every file). A computer taken out, or one whose
    // lines never verified (no key, an old one), does not count. An older
    // KERYX's state object keeps its refs and its collected names, and holds
    // every file (its `read` cannot be compared with objects).
    async function readManifests(shared, state) {
        const seen = new Map();
        const out = new Set(state.removed.map((r) => r.pc));
        const listed = byPc(await shared.list("state/"));
        const pcs = new Set([...listed.keys(), ...Object.keys(state.peers)]);
        for (const from of pcs) {
            if (from === pc || out.has(from)) continue;
            let best = null;
            for (const o of (listed.get(from) || []).filter((x) => x.name === stateName(from))) {
                let text = null;
                try {
                    text = (await shared.read(o.id))?.toString("utf8").trim() || null;
                } catch { /* locked: as none */ }
                let manifest = null;
                if (text && keys.verify(text)) {
                    try {
                        manifest = JSON.parse(text);
                    } catch { /* not JSON: as none */ }
                }
                if (!manifest || String(manifest.pc || "").toLowerCase() !== from) continue;
                if (manifest.v !== STATE_V) manifest = { ...manifest, read: null };
                if (!best || String(manifest.at || "") > String(best.at || "")) best = manifest;
            }
            if (!best && state.peers[from]?.last !== "ok") continue;
            seen.set(from, best);
        }
        return seen;
    }

    // What has been read now, as every computer must have read it before a
    // file goes: for each computer, the numbers read to their end, and the
    // objects read part of the way (how far, while they are there). This
    // computer's own objects: those confirmed whole (`out.whole`), and the
    // files an older KERYX appended to before it (by their size); one never
    // confirmed is not counted (it is removed, its entries go again).
    async function markNow(state, own, there, shared) {
        const mark = {};
        for (const [from, t] of Object.entries(state.seen)) mark[from] = { done: (t.done || []).map((r) => [...r]), part: {} };
        for (const [id, p] of Object.entries(state.part)) {
            if (there.has(id)) (mark[p.pc] ||= { done: [], part: {} }).part[id] = [p.seq, p.at];
        }
        const first = state.out?.first || Infinity;
        const confirmed = state.out?.whole || [];
        const mine = { done: [], part: {} };
        for (const o of own) {
            const p = parseChanges(o.name);
            if (!p?.seq) continue;
            // A compacted object holds only confirmed numbers.
            if (p.range) {
                mine.done = addRange(mine.done, p.seq, p.hi);
                continue;
            }
            if (p.seq >= first) {
                if (inRanges(confirmed, p.seq)) mine.done = addRange(mine.done, p.seq);
                continue;
            }
            const size = o.size ?? (await shared.stat(o.id).catch(() => null))?.size;
            if (size != null) mine.part[o.id] = [p.seq, size];
        }
        mark[pc] = mine;
        return mark;
    }

    // Whether `read` (a computer's) covers the mark, the computer's own
    // objects aside. An object read part of the way that is no longer there
    // (`there`: the changes objects listed now) is not waited for: nobody
    // can read it any more, and what it held went again under another number
    // (this computer's, never confirmed) or was its writer's alone to hold.
    function readPast(who, read, mark, there) {
        if (!read || typeof read !== "object" || !read.seen || typeof read.seen !== "object") return false;
        const part = read.part && typeof read.part === "object" ? read.part : {};
        return Object.entries(mark).every(([owner, m]) => {
            if (owner === who) return true;
            const done = read.seen[owner]?.done || [];
            return (m.done || []).every((r) => rangeWithin(r, done))
                && Object.entries(m.part || {}).every(([id, [seq, size]]) => !there.has(id) || inRanges(done, seq) || (Number(part[id]?.at) || 0) >= size);
        });
    }

    // -- Compaction of this computer's old changes objects ----------------------
    //
    // A pass with changes is one new object (Drive's rules), so a busy year
    // would leave thousands. Every compactEveryMs, the run of this computer's
    // own objects, confirmed whole and older than compactAgeMs, that every
    // computer that counts has read (its v2 state's `read` covers each of
    // their numbers; one with no state, or an older KERYX's, holds them all)
    // becomes one object, changes/<pc>/<lo>-<hi>.jsonl: the last line per
    // row (by its date; a delete stays a delete) and every User line (the
    // profile merges field by field), as they were signed, ending in
    // {"keryx":"end","lines":n,"range":[lo,hi]}. It is read back to check it
    // is whole, and only then are the objects it replaces removed; a
    // compaction cut short leaves both, and the next one removes the
    // leftovers. Readers take it as read when they have read all its
    // numbers, else read it once (entries are idempotent). A run stops before
    // a confirmed number the listing does not show (lagging), and before an
    // earlier compacted object, so no number is claimed without its lines.
    // -> how many objects went.
    async function compact(shared, state, own, manifests, there) {
        const out = state.out;
        if (!out?.first || !(out.whole || []).length) return 0;
        const parsed = (o) => parseChanges(o.name);
        const ranges = own.filter((o) => parsed(o)?.range);
        const drop = async (o) => {
            await shared.remove(o.id);
            there.delete(o.id);
            own.splice(own.indexOf(o), 1);
        };
        // What a compaction cut short left behind.
        for (const o of own.filter((x) => !parsed(x)?.range)) {
            const seq = parsed(o)?.seq;
            if (seq >= out.first && ranges.some((r) => seq >= parsed(r).seq && seq <= parsed(r).hi)) await drop(o).catch(() => {});
        }
        const t = now().getTime();
        if (out.compactAt && t - Date.parse(out.compactAt) < compactEveryMs) return 0;
        const singles = own
            .filter((o) => { const p = parsed(o); return p && !p.range && p.seq >= out.first && inRanges(out.whole, p.seq); })
            .sort((a, b) => (parsed(a).seq - parsed(b).seq) || ((a.created || 0) - (b.created || 0)));
        if (singles.length < 2) return 0;
        // The old ones: the numbers rise with the time, so the last old one
        // is found by halves (a few stats where the listing has no dates).
        const createdOf = async (o) => {
            if (o.created == null) {
                const st = await shared.stat(o.id).catch(() => null);
                if (!st) return Infinity;
                Object.assign(o, st);
            }
            return o.created;
        };
        const cutoff = t - compactAgeMs;
        let lo = 0;
        let hi = singles.length;
        while (lo < hi) {
            const mid = (lo + hi) >> 1;
            if ((await createdOf(singles[mid])) <= cutoff) lo = mid + 1;
            else hi = mid;
        }
        const readers = [...manifests.values()];
        if (readers.some((m) => !m || !m.read || typeof m.read !== "object" || !m.read.seen)) return 0;
        const listed = new Set(singles.map((o) => parsed(o).seq));
        const firstSeq = parsed(singles[0]).seq;
        let run = [];
        for (const o of singles.slice(0, lo)) {
            const seq = parsed(o).seq;
            if (!readers.every((m) => inRanges(m.read.seen[pc]?.done, seq))) break;
            if (ranges.some((r) => parsed(r).seq > firstSeq && parsed(r).seq <= seq)) break;
            const prev = run.length ? parsed(run[run.length - 1]).seq : seq;
            let gap = false;
            for (let s = prev + 1; s < seq; s++) if (inRanges(out.whole, s) && !listed.has(s)) gap = true;
            if (gap) break;
            run.push(o);
        }
        if (run.length < 2) return 0;
        const kept = [];
        const last = new Map();
        for (const o of run) {
            const buf = await shared.read(o.id).catch(() => null);
            if (!buf) return 0;
            let count = 0;
            let ended = false;
            for (const raw of buf.toString("utf8").split("\n")) {
                const text = raw.trim();
                if (!text) continue;
                let e;
                try {
                    e = JSON.parse(text);
                } catch {
                    return 0;
                }
                if (isEnd(e)) {
                    ended = e.lines === count;
                    break;
                }
                count += 1;
                if (!isEntry(e, pc)) continue;
                if (e.entity === "User") {
                    kept.push(text);
                    continue;
                }
                const key = `${e.entity}\u0000${e.id}`;
                const was = last.get(key);
                if (was && String(e.at) < String(was.at)) continue;
                if (was) kept[was.i] = null;
                last.set(key, { i: kept.length, at: e.at });
                kept.push(text);
            }
            if (!ended) return 0;
        }
        const lines = kept.filter(Boolean);
        const loSeq = parsed(run[0]).seq;
        const hiSeq = parsed(run[run.length - 1]).seq;
        const bytes = Buffer.from(lines.map((l) => `${l}\n`).join("") + endLine(lines.length, [loSeq, hiSeq]));
        const made = await shared.putNew(changesName(pc, loSeq, hiSeq), bytes, { pc, seq: String(loSeq), hi: String(hiSeq) });
        const back = await shared.read(made.id).catch(() => null);
        if (!back || !back.equals(bytes)) {
            await shared.remove(made.id).catch(() => {});
            return 0;
        }
        own.push(made);
        there.add(made.id);
        state.out = { ...state.out, compactAt: now().toISOString() };
        saveState(state);
        let gone = 0;
        for (const o of run) {
            try {
                await drop(o);
                gone += 1;
            } catch { /* the next compaction removes it */ }
        }
        logOnce(`${gone} objetos de mudanças juntados em ${made.name}`);
        return gone;
    }

    async function collect(shared, state, names, media, own, there) {
        const gc = state.gc;
        const at = now();
        const manifests = await readManifests(shared, state);

        // Put back what someone collected that a row here still uses.
        const announced = [...gc.collected, ...[...manifests.values()].flatMap((m) => (m && Array.isArray(m.collected) ? m.collected : []))];
        for (const c of announced) {
            const name = c && typeof c.name === "string" ? c.name : null;
            if (!name || media.has(name) || !names.has(name) || state.uploads.some((u) => u.name === name)) continue;
            const size = await sizeOf(path.join(mediaDir, name));
            if (size < 0) continue;
            sentNow.delete(name);
            state.uploads.push({ name, size });
        }

        const used = new Set(names);
        for (const m of manifests.values()) for (const name of (m && Array.isArray(m.refs) ? m.refs : [])) used.add(name);
        const files = [...media.keys()].filter((n) => (media.get(n) || []).length);
        const present = new Set(files);
        for (const name of Object.keys(gc.candidates)) {
            if (used.has(name) || !present.has(name)) delete gc.candidates[name];
        }
        let mark = null;
        for (const name of files) {
            if (used.has(name) || gc.candidates[name]) continue;
            if (!mark) {
                mark = at.toISOString();
                gc.marks[mark] = await markNow(state, own, there, shared);
            }
            gc.candidates[name] = { since: mark, mark };
        }

        let removed = 0;
        const everyone = [[pc, readOf(state)], ...[...manifests].map(([who, m]) => [who, m && m.read && typeof m.read === "object" ? m.read : null])];
        for (const [name, c] of Object.entries(gc.candidates)) {
            if (at.getTime() - Date.parse(c.since) < gcGraceMs) continue;
            const marked = gc.marks[c.mark];
            if (!marked || !everyone.every(([who, read]) => readPast(who, read, marked, there))) continue;
            try {
                for (const o of media.get(name) || []) await shared.remove(o.id);
            } catch {
                continue; // locked by the sync service: next time
            }
            media.delete(name);
            sentNow.delete(name);
            delete gc.candidates[name];
            gc.collected.push({ name, at: at.toISOString() });
            removed += 1;
        }
        if (gc.collected.length > COLLECTED_LIMIT) gc.collected.splice(0, gc.collected.length - COLLECTED_LIMIT);
        const inUse = new Set(Object.values(gc.candidates).map((c) => c.mark));
        for (const key of Object.keys(gc.marks)) if (!inUse.has(key)) delete gc.marks[key];
        try {
            compacted += await compact(shared, state, own, manifests, there);
        } catch (err) {
            logOnce(`junção das mudanças antigas adiada: ${err && err.message}`);
        }
        gc.at = at.toISOString();
        return removed;
    }

    const gcDue = (state) => !state.gc.at || now().getTime() - Date.parse(state.gc.at) >= gcEveryMs;

    // media/ by name: the objects of each (a name may have two).
    async function mediaIndex(shared) {
        const media = new Map();
        for (const o of await shared.list("media/", { quick: true })) {
            const name = o.name.slice("media/".length);
            if (!name || name.includes("/")) continue;
            if (!media.has(name)) media.set(name, []);
            media.get(name).push(o);
        }
        return media;
    }

    // -- The files, beside the passes ---------------------------------------------

    // Whether a lane goes on: the same store, and a computer that still syncs.
    function laneOn(shared) {
        if (["off", "unpaired", "removed", "mismatch", "auth", "offline"].includes(status.state)) return false;
        try {
            return current()?.key === shared.key;
        } catch {
            return false;
        }
    }

    // What this computer still owes media/ (`uploads`), one file at a time.
    // One no row names any more, or already there, is let go; one Drive refuses
    // stays for the next pass; a full account stops the lane (and only it).
    async function sendFiles(shared) {
        const tried = new Set();
        let media = null;
        for (;;) {
            if (sendFresh) {
                sendFresh = false;
                tried.clear();
                media = null;
            }
            const next = nextFile(live.uploads, tried);
            if (!next || !laneOn(shared)) break;
            const { name } = next;
            tried.add(name);
            media ||= await mediaIndex(shared);
            const local = path.join(mediaDir, name);
            if ((liveRefs().has(name) || parkedRefs().has(name)) && !media.has(name) && (await sizeOf(local)) >= 0) {
                try {
                    await shared.upload(mediaName(name), local);
                } catch (err) {
                    if (stops(err)) break;
                    if (err && err.code === "quota") {
                        fullAt = now().getTime();
                        fullSize = next.size || 0;
                        logOnce(`envio de mídia parado: ${err.message}`);
                        break;
                    }
                    if (!refused.has(name)) log(`[keryx-sync] ${name} não subiu: ${err && err.message}`);
                    refused.add(name);
                    continue;
                }
                // Another account came in meanwhile: this file is owed there.
                if (!laneOn(shared)) break;
                sentNow.add(name);
                if ((next.size || 0) >= fullSize) fullAt = null;
            }
            live.uploads = live.uploads.filter((u) => u.name !== name);
            fullNow();
            filesChanged();
        }
    }

    // The account stays full until a file as big as the one it refused went
    // up, or none that big waits: not at every small one that still fits, or
    // the bell would come and go.
    function fullNow() {
        if (!live.uploads.some((u) => (u.size || 0) >= fullSize)) fullAt = null;
    }

    // What the rows here name and has not come (`missing`), one file at a
    // time; one cut on its way goes on at once while it moves, then waits
    // for the next pass like one that is not in media/ yet.
    async function bringFiles(shared) {
        const tried = new Set();
        let media = null;
        for (;;) {
            if (bringFresh) {
                bringFresh = false;
                tried.clear();
                media = null;
            }
            const next = nextFile(live.missing, tried);
            if (!next || !laneOn(shared)) break;
            const { name, size } = next;
            tried.add(name);
            media ||= await mediaIndex(shared);
            let here = false;
            try {
                here = await fetchFile(shared, media, name, size);
                if (here === "cut") here = await fetchFile(shared, media, name, size);
            } catch (err) {
                if (stops(err)) break;
            }
            if (here !== true) continue;
            live.missing = live.missing.filter((m) => m.name !== name);
            filesChanged();
        }
    }

    // After a pass: each lane goes on, or starts. A full account waits.
    function startFiles(shared, flush) {
        const lane = (work) => work(shared)
            .catch((err) => { logOnce(`arquivos: ${err && err.message}`); });
        const ended = () => {
            try {
                filesChanged(true);
            } catch { /* KERYX is closing: the database went first */ }
        };
        sendFresh = true;
        bringFresh = true;
        if (!sending && live.uploads.length && (flush || fullAt === null || now().getTime() - fullAt >= FULL_RETRY_MS)) {
            sending = lane(sendFiles).then(ended).finally(() => { sending = null; });
        }
        if (!bringing && live.missing.length) {
            bringing = lane(bringFiles).then(() => { looked = true; }).then(ended).finally(() => { bringing = null; });
        }
    }

    // -- A pass ----------------------------------------------------------------

    async function once(flush) {
        let shared = null;
        try {
            shared = current();
        } catch { /* settings unreadable: off */ }
        if (!shared) {
            setStatus({ state: "off", folder: null });
            return;
        }
        const where = shared.where;
        const at = now().toISOString();
        let pairing = null;
        try {
            pairing = getPairing();
        } catch { /* unreadable: as if no key */ }
        // A store but no key yet: nothing is read or written (the outbox waits).
        if (!pairing || !pairing.id || !pairing.key) {
            setStatus({ state: "unpaired", folder: where, lastPass: at, error: null });
            return;
        }
        if (!keys || keys.id !== pairing.id || keys.key !== pairing.key) {
            keys = { ...keysFor(pairing.key, pairing.id), key: pairing.key };
            published = "";
        }
        let up = false;
        try {
            up = await shared.available();
        } catch (err) {
            // Drive: the sign-in is gone or refused (googleAuth.cjs). Said
            // as it is; nothing is asked of Google until someone enters.
            if (err && (err.code === "auth" || err.code === "config")) {
                setStatus({ ...status, state: "auth", folder: where, lastPass: at, error: err.message });
                logOnce(`entrada no Google: ${err.message}`);
                return;
            }
        }
        if (!up) {
            setStatus({ ...status, state: "offline", folder: where, lastPass: at, error: "O Google Drive não respondeu." });
            logOnce(`indisponível: ${where}`);
            return;
        }
        try {
            // The account's key file: this key's, written back when it is
            // missing or damaged (with the same key and the list it kept), or
            // another key's — then this computer neither reads nor writes
            // until it joins that one (syncControl.cjs does, by itself).
            const code = await readPairing(shared);
            if (code.state === "bad" && code.reason !== "content") {
                setStatus({ ...status, state: "offline", folder: where, lastPass: at, error: "O Google Drive não entregou o arquivo da sincronização. Tentando de novo." });
                return;
            }
            let state = null;
            if (code.state !== "ok" || (matches(code.file, keys) && !secretOf(code.file)?.equals(pairing.key))) {
                state = live = loadState(shared.key, pairing.id);
                if (code.state === "ok") state.removed = removedOf(code.file, keys) || state.removed;
                const file = pairingFile(keys, pc, now(), state.removed, code.state === "ok" ? code.file.made : null, pairing.key);
                if (code.state === "missing") await writePairing(shared, file);
                else await writePairing(shared, file, { replace: true });
                logOnce(code.state === "missing" ? "arquivo da sincronização refeito" : "arquivo da sincronização danificado: refeito");
            } else if (!matches(code.file, keys)) {
                setStatus({ ...status, state: "mismatch", folder: where, lastPass: at, error: "A chave da sincronização mudou nesta conta. Entrando de novo com ela." });
                logOnce("a chave da conta não é a deste computador");
                return;
            }
            if (!state) {
                state = live = loadState(shared.key, pairing.id);
                state.removed = removedOf(code.file, keys) || [];
            }
            const me = state.removed.find((r) => r.pc === pc);
            if (me) {
                saveState(state);
                setStatus({ ...status, state: "removed", folder: where, lastPass: at, removed: { at: me.at, by: me.by }, error: "Este computador foi desconectado da sincronização. Entre com a conta da igreja nele para voltar." });
                logOnce("este computador foi desconectado da sincronização");
                return;
            }
            if (sentTo !== shared.key) {
                sentTo = shared.key;
                sentNow.clear();
                fullAt = null;
            }
            const own = (await shared.list(`changes/${pc}/`, { quick: true })).filter((o) => parseChanges(o.name)?.pc === pc);
            const media = await mediaIndex(shared);
            // What Drive refuses to take (an account that is full) waits, and
            // is said at the end; reading does not depend on it.
            let failed = null;
            const writing = async (job) => {
                try {
                    return await job();
                } catch (err) {
                    if (stops(err)) throw err;
                    failed = failed || err;
                    return 0;
                }
            };
            const sent = await writing(() => writeOut(shared, state, own, media, flush));
            await writing(() => writeComputer(shared, state));
            const { totals, computers, present } = await readIn(shared, media, state);
            for (const o of own) present.add(o.id);
            // A file no row names any more is neither waited for nor owed.
            const names = liveRefs();
            const kept = state.missing.length || state.uploads.length ? parkedRefs() : names;
            for (const m of state.missing) {
                if (names.has(m.name) || kept.has(m.name) || arriving.some((a) => a.name === m.name)) continue;
                for (const f of [tempOf(m.name), `${tempOf(m.name)}.id`]) await fsp.rm(path.join(mediaDir, f), { force: true }).catch(() => {});
            }
            state.missing = state.missing.filter((m) => names.has(m.name) || kept.has(m.name));
            state.uploads = state.uploads.filter((u) => names.has(u.name) || kept.has(u.name));
            compacted = 0;
            const collected = gcDue(state) ? await collect(shared, state, names, media, own, present) : 0;
            saveState(state);
            await writing(() => publish(shared, state, names));
            if (failed?.code === "quota") {
                if (fullAt === null) fullSize = 0;
                fullAt = now().getTime();
            } else fullNow();
            const { bad, rejected, ...received } = totals;
            setStatus({
                state: failed ? "error" : "ok",
                folder: where,
                lastPass: at,
                lastOk: failed ? status.lastOk : at,
                error: failed ? passError(failed) : null,
                diskFull: diskIsFull(failed),
                sent,
                received,
                bad,
                rejected,
                missingMedia: state.missing.length,
                collectedMedia: collected,
                compactedObjects: compacted,
                computers,
            }, true);
            logOnce(failed ? `erro: ${reasonOf(failed)}` : "");
            startFiles(shared, flush);
        } catch (err) {
            const message = reasonOf(err);
            // Drive gone mid-pass (the internet, the sign-in): the states a
            // pass would have said at its start; what is not done waits.
            const code = err && err.code;
            if (code === "offline" || code === "auth" || code === "config") {
                setStatus({ ...status, state: code === "offline" ? "offline" : "auth", folder: where, lastPass: at, error: message });
                logOnce(`indisponível: ${message}`);
                return;
            }
            setStatus({ ...status, state: "error", folder: where, lastPass: at, error: passError(err), diskFull: diskIsFull(err) });
            logOnce(`erro: ${message}`);
        }
    }

    // One pass at a time; asked for while one runs, another follows it.
    // { flush: true }: the outbox goes now, without waiting for the rest of
    // a burst (Sincronizar agora, a join, leaving), and a full account is
    // asked again. The answer comes when the files that were on their way
    // are done too; { files: false }, as soon as the text has gone and come.
    function pass({ flush = false, files = true } = {}) {
        if (held()) return Promise.resolve(view());
        flushAsked = flushAsked || flush;
        if (running) again = true;
        else {
            running = (async () => {
                try {
                    do {
                        again = false;
                        const flushNow = flushAsked;
                        flushAsked = false;
                        await once(flushNow);
                    } while (again);
                } finally {
                    running = null;
                }
                return view();
            })();
            settled = running.then(() => Promise.all([sending, bringing])).then(view);
        }
        return files ? settled : running;
    }

    let debounceMs = 3000;
    function poke() {
        clearTimeout(debounce);
        debounce = setTimeout(() => { pass(); }, debounceMs);
        debounce.unref?.();
    }

    // On a timer (others' changes arrive whenever they reach the store) and
    // a moment after a local change to the church's content. Without a
    // store each pass ends at once.
    function start({ intervalMs = 30000, debounce: wait = 3000 } = {}) {
        stop();
        debounceMs = wait;
        timer = setInterval(() => { pass(); }, intervalMs);
        timer.unref?.();
        unsubscribe = store.onChange((event) => {
            if (!applying && isSynced(event.entity)) poke();
        });
        poke();
    }

    function stop() {
        clearInterval(timer);
        clearTimeout(debounce);
        clearTimeout(waitTimer);
        timer = null;
        if (unsubscribe) unsubscribe();
        unsubscribe = null;
    }

    // The media files rows here name that have not come down yet (none with
    // sync off: then a file that is not here is simply not found).
    function missing() {
        try {
            if (!current()) return [];
        } catch {
            return [];
        }
        return live.missing.map((m) => m.name);
    }

    // -> { name, size, got } while a media file comes down, else null.
    function coming() {
        const a = arriving.find((x) => x.size !== null);
        if (!a) return null;
        let got = 0;
        try {
            got = fs.statSync(a.tmp).size;
        } catch { /* not started */ }
        return { name: a.name, size: a.size, got };
    }

    return { pass, poke, start, stop, status: view, missing, arriving: coming };
}

module.exports = { createSyncEngine, mediaRefs, coalesce, addRange, inRanges, endLine, stateAfterRestore, stateAfterRescue, STATE_KEY };
