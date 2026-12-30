// Local data store: the Base44-style entity API (list / filter / get / create
// / update / delete / bulk*) over SQLite, plus change events for subscribe().
//
// Pure Node (node:sqlite), no Electron, so it runs the same inside the app,
// in the import script and under `node --test`.
//
// Where the old Supabase adapter and Base44 behaved differently, this follows
// Base44, because that is what the pages were written against:
//   - a filter value of `undefined` is ignored (Base44 sent queries as JSON,
//     which drops it), not turned into IS NULL
//   - $ne / $nin match rows where the field is empty, like Mongo
//   - empty values sort first ascending and last descending (SQLite default)

const crypto = require("node:crypto");
const { DatabaseSync } = require("node:sqlite");
const { isSynced, syncRow, SYNC_ENTITIES, LOCAL_USER_FIELDS, OWN_DATE_FIELDS, READ_FROM, GERAR_CULTO, isGerarCulto, ownDates } = require("./syncScope.cjs");
const { NEVER, newer, versionOf, advance, fileOf, cellsOf, joinRead, readAfter, lineVersions, sentVersions, mergeRow } = require("./fieldVersions.cjs");
const { dbProblem } = require("./dbErrors.cjs");
const { mediaNameOf, relocated } = require("./relocate.cjs");

// Deletes of synced entities leave a mark (entity, id, when) so the delete can
// travel to the church's other computers instead of the row coming back from
// one that still has it. Not an entity: nothing in the app reads it.
const TOMBSTONES = "_tombstone";
// Sync bookkeeping (docs/desktop-architecture.md §8b), none of it an entity:
//   _meta     this database's own values (pc_id: the computer's stable id)
//   _outbox   every change to a synced entity made HERE, in order (seq), for
//             the transport to carry to the other computers
//   _version  the version (at, pc) each synced row is at, so a remote change
//             is compared with the edit it would overwrite, the computer's id
//             breaking ties; `<id>.<column>` where a column's is not the row's
//             (fieldVersions.cjs), and every church field of the profile
//   _read     what KERYX read from the files a row no longer has (a Mídia file
//             swapped, a row deleted), for when one comes back (fieldVersions.cjs)
const META = "_meta";
const OUTBOX = "_outbox";
const VERSIONS = "_version";
const READ = "_read";
// What a newer KERYX on another computer sends that this version cannot
// store yet (an entity it does not know, fields its tables do not have),
// kept as it came and filled in when a version that knows them opens this
// database (replayParked). Without it, an older computer would lose those
// values, and its next edit would erase them everywhere. A row's fields are
// kept one by one (`fields.<name>`; up to 0.2.38 together, `fields`).
const PARKED = "_parked";
const PARKED_LIMIT = 50000;
// When a culto of the GERAR is born if the event does not say: any day, the same everywhere.
const GERAR_BORN = "2000-01-01T00:00:00.000Z";

const SYSTEM_FIELDS = new Set(["id", "created_date", "updated_date", "created_by", "created_by_id"]);
const SQL_TYPES = { text: "TEXT", real: "REAL", integer: "INTEGER", boolean: "INTEGER", json: "TEXT" };

// Lookups the pages make often enough to need an index: a Bible chapter by
// version, book and chapter (31k verses per installed version).
const INDEXES = {
    bible_verse: [["version", "book", "chapter", "verse"]],
};

// Rows that share a sort value come in the order they were made here (rowid),
// except where every computer must show one order: two that each added an item
// at the end of the Setlist hold the same `order`, and the rowid is each
// database's own. What decides then travels with the row.
const TIES = { ServiceItem: ["created_date", "id"] };

const PROFILE_ID = "local";
// The operator profile starts on the KERYX palette, not the lime defaults in
// User.jsonc.
const PROFILE_DEFAULTS = {
    full_name: "Operador",
    language: "pt",
    primary_color: "#7d8470",
    secondary_color: "#c9a86a",
    navbar_primary_color: "#7d8470",
    navbar_secondary_color: "#c9a86a",
    device_mode: "desktop",
};

class StoreError extends Error {
    constructor(message, status = 400) {
        super(message);
        this.name = "StoreError";
        this.status = status;
    }
}

const quote = (ident) => '"' + String(ident).replace(/"/g, '""') + '"';
const isPlainObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const isTruthyFlag = (v) => v === true || v === 1 || v === "true" || v === "1";

function encode(column, value) {
    if (value === undefined || value === null) return null;
    // Dates survive IPC as Date objects; store them as ISO strings.
    if (value instanceof Date) value = Number.isNaN(value.getTime()) ? null : value.toISOString();
    if (value === null) return null;
    switch (column.type) {
        case "boolean":
            return isTruthyFlag(value) ? 1 : 0;
        case "json":
            return JSON.stringify(value);
        case "real":
        case "integer":
            if (typeof value === "number") return Number.isFinite(value) ? value : null;
            if (typeof value === "boolean") return value ? 1 : 0;
            if (typeof value === "string" && value.trim() !== "" && Number.isFinite(Number(value))) return Number(value);
            return typeof value === "string" ? value : null;
        default:
            if (typeof value === "string") return value;
            if (typeof value === "object") return JSON.stringify(value);
            return String(value);
    }
}

// A list column is always read as a list (its shape: build-schema.cjs
// listShape), whatever was written in it: a .keryx package, a JSON or another
// computer of the sync may bring a text or a null where the pages call .map,
// and one such row took the console down on every computer, with no way back
// (DEZ-086). Not a list = empty; a list of values holds no object (its place
// stays, empty); in a list of objects, only objects, each declared field one
// value or a list, else gone. The row on disk stays as it is.
const isObject = (v) => v !== null && typeof v === "object";
const values = (list) => (list.some(isObject) ? list.map((v) => (isObject(v) ? null : v)) : list);
function asList(shape, value) {
    if (!Array.isArray(value)) return null;
    if (shape === true) return values(value);
    return value.filter(isPlainObject).map((entry) => {
        let out = entry;
        for (const [k, kind] of Object.entries(shape)) {
            const v = entry[k];
            if (!isObject(v) && (kind === "value" || v == null)) continue;
            const kept = kind === "list" && Array.isArray(v) ? values(v) : undefined;
            if (kept === v) continue;
            if (out === entry) out = { ...entry };
            if (kept) out[k] = kept;
            else delete out[k];
        }
        return out;
    });
}

function decode(column, value) {
    if (value === null || value === undefined) return null;
    if (column.type === "boolean") return value === 1 || value === true;
    if (column.type === "json" && typeof value === "string") {
        let parsed = value;
        try {
            // Healed before its shape is checked: a list that came as JSON's text is that list.
            parsed = healed(column, JSON.parse(value));
        } catch { /* not JSON: as it is */ }
        return column.list ? asList(column.list, parsed) : parsed;
    }
    return value;
}

// A JSON column sent by a KERYX older than it, up to 0.2.38 (that version had
// gone back over a newer database), arrives as JSON's text: read as what it holds.
function healed(column, value) {
    if (column.type !== "json" || typeof value !== "string" || !/^\s*[[{]/.test(value)) return value;
    try {
        return JSON.parse(value);
    } catch {
        return value;
    }
}

function toIso(value) {
    if (!value) return null;
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

// One that does not open is let go of: Windows never moves a file somebody
// holds, and a backup may take its place (dataRescue.cjs).
function createStore({ file, schema, log = console.warn }) {
    const db = new DatabaseSync(file);
    try {
        return storeOver(db, { schema, log });
    } catch (err) {
        db.close();
        throw err;
    }
}

function storeOver(db, { schema, log }) {
    db.exec("PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;");

    // Substring match for $regex that ignores case and accents, so "coracao"
    // finds "Coração" (SQLite's LIKE folds ASCII case only).
    const fold = (text) => String(text).normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("pt-BR");
    // The needle is the same for every row of a query: folded once.
    let needleRaw = null, needleFolded = "";
    db.function("keryx_contains", { deterministic: true }, (value, needle) => {
        if (value === null || needle === null) return 0;
        if (needle !== needleRaw) { needleRaw = needle; needleFolded = fold(needle); }
        return fold(value).includes(needleFolded) ? 1 : 0;
    });

    const statements = new Map();
    const prepare = (sql) => {
        let stmt = statements.get(sql);
        if (!stmt) {
            stmt = db.prepare(sql);
            statements.set(sql, stmt);
        }
        return stmt;
    };

    const listeners = new Set();
    const warned = new Set();

    // -- Schema: create missing tables and add missing columns. Additive only;
    // a renamed or removed field leaves its old column in place.
    const strangers = {}; // entity -> the table's columns this version does not know (a newer KERYX made them)
    const arrived = []; // [entity, table, column] added now to rows that were already here
    for (const [entity, def] of Object.entries(schema.entities)) {
        const columns = Object.entries(def.columns).map(([name, col]) =>
            name === "id" ? `${quote(name)} TEXT PRIMARY KEY` : `${quote(name)} ${SQL_TYPES[col.type]}`);
        db.exec(`CREATE TABLE IF NOT EXISTS ${quote(def.table)} (${columns.join(", ")})`);
        const existing = new Set(db.prepare(`PRAGMA table_info(${quote(def.table)})`).all().map((r) => r.name));
        for (const [name, col] of Object.entries(def.columns)) {
            if (existing.has(name)) continue;
            db.exec(`ALTER TABLE ${quote(def.table)} ADD COLUMN ${quote(name)} ${SQL_TYPES[col.type]}`);
            if (isSynced(entity) && entity !== "User") arrived.push([entity, def.table, name]);
        }
        strangers[entity] = [...existing].filter((name) => !def.columns[name]);
        for (const columns of INDEXES[def.table] || []) {
            const name = `${def.table}_${columns.join("_")}`;
            db.exec(`CREATE INDEX IF NOT EXISTS ${quote(name)} ON ${quote(def.table)} (${columns.map(quote).join(", ")})`);
        }
    }
    db.exec(`CREATE TABLE IF NOT EXISTS ${quote(TOMBSTONES)} (entity TEXT NOT NULL, id TEXT NOT NULL, deleted_at TEXT NOT NULL, PRIMARY KEY (entity, id))`);
    db.exec(`CREATE TABLE IF NOT EXISTS ${quote(META)} (key TEXT PRIMARY KEY, value TEXT)`);
    db.exec(`CREATE TABLE IF NOT EXISTS ${quote(OUTBOX)} (seq INTEGER PRIMARY KEY AUTOINCREMENT, entity TEXT NOT NULL, id TEXT NOT NULL, op TEXT NOT NULL, row TEXT, at TEXT NOT NULL, pc TEXT NOT NULL)`);
    db.exec(`CREATE TABLE IF NOT EXISTS ${quote(VERSIONS)} (entity TEXT NOT NULL, id TEXT NOT NULL, at TEXT NOT NULL, pc TEXT NOT NULL, PRIMARY KEY (entity, id))`);
    db.exec(`CREATE TABLE IF NOT EXISTS ${quote(READ)} (entity TEXT NOT NULL, id TEXT NOT NULL, read TEXT NOT NULL, PRIMARY KEY (entity, id))`);
    db.exec(`CREATE TABLE IF NOT EXISTS ${quote(PARKED)} (entity TEXT NOT NULL, id TEXT NOT NULL, kind TEXT NOT NULL, op TEXT, row TEXT, at TEXT NOT NULL, pc TEXT NOT NULL, PRIMARY KEY (entity, id, kind))`);
    if (!db.prepare(`PRAGMA table_info(${quote(OUTBOX)})`).all().some((c) => c.name === "versions")) db.exec(`ALTER TABLE ${quote(OUTBOX)} ADD COLUMN versions TEXT`);
    // A column that has just arrived is empty because nobody here knew it, not
    // because someone emptied it: it goes to the others as such.
    for (const [entity, table, name] of arrived) db.prepare(`INSERT OR IGNORE INTO ${quote(VERSIONS)} (entity, id, at, pc) SELECT ?, id || ?, '', '' FROM ${quote(table)}`).run(entity, `.${name}`);

    // This computer's id: made once, kept in the database.
    let pcId = db.prepare(`SELECT value FROM ${quote(META)} WHERE key = 'pc_id'`).get()?.value;
    if (!pcId) {
        pcId = crypto.randomUUID();
        db.prepare(`INSERT INTO ${quote(META)} (key, value) VALUES ('pc_id', ?)`).run(pcId);
    }

    const entityDef = (entity) => {
        const def = schema.entities[entity];
        if (!def) throw new StoreError(`Entidade desconhecida: ${entity}.`, 400);
        return def;
    };

    const decodeRow = (def, row) => {
        if (!row) return null;
        const out = {};
        for (const [name, value] of Object.entries(row)) {
            const col = def.columns[name];
            out[name] = col ? decode(col, value) : value;
        }
        return out;
    };

    // Unknown fields are dropped, not rejected: forms carry stray UI state and
    // a failed save mid-service is worse than a field that wasn't stored.
    function prepareWrite(entity, def, data, keepSystem) {
        if (!isPlainObject(data)) throw new StoreError("Dados inválidos.", 400);
        const out = {};
        for (const [key, value] of Object.entries(data)) {
            if (value === undefined) continue;
            const col = def.columns[key];
            if (!col) {
                const tag = `${entity}.${key}`;
                if (!warned.has(tag)) {
                    warned.add(tag);
                    log(`[keryx-db] campo desconhecido ignorado: ${tag}`);
                }
                continue;
            }
            if (!keepSystem && SYSTEM_FIELDS.has(key)) continue;
            out[key] = encode(col, value);
        }
        return out;
    }

    function getRow(def, id) {
        return decodeRow(def, prepare(`SELECT * FROM ${quote(def.table)} WHERE id = ?`).get(String(id)));
    }

    function insert(entity, def, data, { keepSystem = false, replace = false, readBack = true } = {}) {
        const row = prepareWrite(entity, def, data, keepSystem);
        const now = new Date().toISOString();
        if (row.id == null || row.id === "") row.id = crypto.randomUUID();
        row.created_date = toIso(row.created_date) || now;
        row.updated_date = toIso(row.updated_date) || row.created_date;
        for (const [name, col] of Object.entries(def.columns)) {
            if (!(name in row) && col.default !== undefined) row[name] = encode(col, col.default);
        }
        const names = Object.keys(row);
        const verb = replace ? "INSERT OR REPLACE" : "INSERT";
        try {
            prepare(`${verb} INTO ${quote(def.table)} (${names.map(quote).join(", ")}) VALUES (${names.map(() => "?").join(", ")})`)
                .run(...names.map((n) => row[n]));
        } catch (err) {
            if (/UNIQUE constraint failed/.test(err.message)) throw new StoreError("Já existe um registro com este id.", 409);
            throw err;
        }
        // A row that exists again is no longer deleted.
        if (isSynced(entity)) prepare(`DELETE FROM ${quote(TOMBSTONES)} WHERE entity = ? AND id = ?`).run(entity, String(row.id));
        return readBack ? getRow(def, row.id) : null;
    }

    // `at`: the row's new date; null leaves the one it has.
    function update(entity, def, id, data, at = new Date().toISOString(), keepSystem = false) {
        const row = prepareWrite(entity, def, data, keepSystem);
        if (at) row.updated_date = at;
        const names = Object.keys(row);
        const result = prepare(`UPDATE ${quote(def.table)} SET ${names.map((n) => `${quote(n)} = ?`).join(", ")} WHERE id = ?`)
            .run(...names.map((n) => row[n]), String(id));
        if (result.changes === 0) throw new StoreError("Registro não encontrado.", 404);
        return getRow(def, id);
    }

    // -- Sync: outbox and versions ---------------------------------------------

    // The profile's church fields a write sets. The profile is one row of
    // independent preferences, so it syncs field by field: each field has its
    // own version (`local.<field>` in _version) and travels alone.
    const churchFields = (def, data) => Object.keys(data || {})
        .filter((key) => def.columns[key] && data[key] !== undefined && !SYSTEM_FIELDS.has(key) && !LOCAL_USER_FIELDS.has(key));
    const fieldKey = (field) => `${PROFILE_ID}.${field}`;

    function setVersion(entity, id, at, pc) {
        prepare(`INSERT OR REPLACE INTO ${quote(VERSIONS)} (entity, id, at, pc) VALUES (?, ?, ?, ?)`).run(entity, String(id), at, pc);
    }

    const getVersion = (entity, id) => {
        const v = prepare(`SELECT at, pc FROM ${quote(VERSIONS)} WHERE entity = ? AND id = ?`).get(entity, String(id));
        return v ? { at: v.at, pc: v.pc } : null;
    };

    // The versions of a row and of the columns apart from it (fieldVersions.cjs).
    function versionsHere(entity, id, row) {
        const own = prepare(`SELECT id, at, pc FROM ${quote(VERSIONS)} WHERE entity = ? AND id > ? AND id < ?`).all(entity, `${id}.`, `${id}/`);
        return { row: localVersion(entity, id, row), fields: Object.fromEntries(own.map((v) => [v.id.slice(id.length + 1), { at: v.at, pc: v.pc }])), read: readHere(entity, id) };
    }

    function readHere(entity, id) {
        if (!OWN_DATE_FIELDS[entity]) return {};
        const kept = prepare(`SELECT read FROM ${quote(READ)} WHERE entity = ? AND id = ?`).get(entity, id);
        return kept ? JSON.parse(kept.read) : {};
    }

    function setRead(entity, id, read) {
        if (!OWN_DATE_FIELDS[entity]) return;
        if (Object.keys(read || {}).length) prepare(`INSERT OR REPLACE INTO ${quote(READ)} (entity, id, read) VALUES (?, ?, ?)`).run(entity, id, JSON.stringify(read));
        else prepare(`DELETE FROM ${quote(READ)} WHERE entity = ? AND id = ?`).run(entity, id);
    }

    function setVersions(entity, id, v) {
        setVersion(entity, id, v.row.at, v.row.pc);
        prepare(`DELETE FROM ${quote(VERSIONS)} WHERE entity = ? AND id > ? AND id < ?`).run(entity, `${id}.`, `${id}/`);
        for (const [field, x] of Object.entries(v.fields)) setVersion(entity, `${id}.${field}`, x.at, x.pc);
        setRead(entity, id, v.read);
    }

    // The columns a whole write leaves as they were unless it says them: `own`,
    // the row's with a date of their own (ownDates), and a newer KERYX's.
    const apartOf = (entity, own = []) => [...own, ...(strangers[entity] || [])];

    // The columns a row keeps once deleted, for an edit later than the delete:
    // its own, and all of a culto of the GERAR, which may come back whole
    // (wholeCulto).
    const keptOf = (entity, def, own) => entity === "Service" && own.length
        ? Object.keys(def.columns).filter((f) => f !== "id" && f !== "updated_date")
        : own.filter((f) => def.columns[f]);

    // The versions after a local write of `data` at `at` over `was` (none: a
    // new row). Only columns with a date of their own (`own`): the row stays at its own.
    // `swapped`: the row as it was, when the write gives it another file: what
    // was read from the old one stays with it, and what the row holds now is
    // said of the new one.
    function written(entity, def, data, at, was, own = [], swapped = null) {
        const me = { at, pc: pcId };
        const said = Object.keys(data).filter((f) => def.columns[f] && data[f] !== undefined && !SYSTEM_FIELDS.has(f));
        if (!was) return advance({ row: NEVER, fields: {} }, me, Object.keys(def.columns), apartOf(entity));
        if (swapped) {
            const file = READ_FROM[entity];
            return { ...advance(was, me, [...said, ...own], apartOf(entity, own)), read: readAfter(swapped, was, own, file, fileOf(data, file)) };
        }
        if (!said.length || !said.every((f) => own.includes(f))) return advance(was, me, said, apartOf(entity, own));
        return { row: was.row, fields: { ...was.fields, ...Object.fromEntries(said.map((f) => [f, me])) }, read: was.read };
    }

    // The row as it travels: never a column of a newer KERYX, which would go
    // undecoded (audit DEZ-416); a receiver keeps what a line does not mention.
    const outgoing = (entity, def, row) => syncRow(entity, Object.fromEntries(Object.entries(row).filter(([f]) => def.columns[f])));
    const outgoingVersions = (def, v, line) => {
        const known = Object.fromEntries(Object.entries(v.fields).filter(([f]) => def.columns[f]));
        return JSON.stringify(lineVersions({ row: v.row, fields: known, read: v.read }, line)) ?? null;
    };

    // Whether local changes go to the outbox: only while this computer syncs
    // (main says so, electron/syncControl.cjs). Off, the outbox would grow
    // forever; joining sends everything anyway (snapshot). Versions are kept
    // either way.
    let recording = true;

    // A local change, in the same transaction as the write itself: `data` is
    // what the write set (the whole row for a create), `versions` the row's
    // after it. A profile write that touches only this computer's fields (a new
    // density) records nothing.
    function record(entity, def, op, row, at, data = row, versions = written(entity, def, data, at)) {
        if (!isSynced(entity)) return;
        let body = null;
        let sent = null;
        if (entity === "User") {
            const fields = churchFields(def, data);
            if (!fields.length) return;
            body = { id: row.id };
            for (const field of fields) {
                body[field] = row[field];
                setVersion(entity, fieldKey(field), at, pcId);
            }
        } else {
            if (op === "upsert") body = outgoing(entity, def, row);
            sent = outgoingVersions(def, versions, { at, pc: pcId });
            setVersions(entity, String(row.id), versions);
        }
        if (!recording) return;
        prepare(`INSERT INTO ${quote(OUTBOX)} (entity, id, op, row, at, pc, versions) VALUES (?, ?, ?, ?, ?, ?, ?)`)
            .run(entity, String(row.id), op, body && JSON.stringify(body), at, pcId, sent);
    }

    // The version a row (or its delete) is at here. The recorded one wins a
    // tie with the row's own date (a remote change keeps its computer); a
    // later date on the row is a write that bypassed the outbox (importRows).
    function localVersion(entity, id, row) {
        let best = getVersion(entity, id);
        const mark = prepare(`SELECT deleted_at FROM ${quote(TOMBSTONES)} WHERE entity = ? AND id = ?`).get(entity, id);
        const dated = [row && { at: toIso(row.updated_date) || "", pc: pcId }, mark && { at: mark.deleted_at, pc: pcId }];
        for (const v of dated) if (v && (!best || v.at > best.at)) best = v;
        return best;
    }

    // The date of a write made here: now, but always after the versions it
    // replaces. The clocks of the church's computers disagree (summer time set
    // by hand, a dead battery): dated before what is here, an edit would be
    // dropped by every other computer as an old one, and a delete undone.
    function dateAfter(versions) {
        let ms = Date.now();
        for (const v of versions) ms = Math.max(ms, (Date.parse(v?.at || "") || 0) + 1);
        return new Date(Math.min(ms, 8.64e15)).toISOString();
    }

    // Every date of the row counts, a column's too: an older KERYX compares
    // the lines' dates alone. And its other files': this write may bring one back.
    const afterAll = (v) => dateAfter([v.row, ...Object.values(v.fields), ...Object.values(v.read).flatMap((cells) => Object.values(cells).map((c) => ({ at: c[1] })))]);
    // The date of the line that carries a row as it is: the latest of them.
    const latest = (v) => Object.values(v.fields).reduce((max, x) => (x.at > max ? x.at : max), v.row.at);

    // An edit made here: the write, its version and its line for the others.
    function edit(entity, def, id, data) {
        if (!isSynced(entity) || entity === "User" || !isPlainObject(data)) {
            const at = dateAfter(entity === "User" ? churchFields(def, data).map((f) => getVersion("User", fieldKey(f))) : []);
            const row = update(entity, def, id, data, at);
            record(entity, def, "upsert", row, at, data);
            return row;
        }
        const here = prepare(`SELECT updated_date FROM ${quote(def.table)} WHERE id = ?`).get(String(id));
        if (!here) throw new StoreError("Registro não encontrado.", 404);
        const was = versionsHere(entity, String(id), here);
        const at = afterAll(was);
        const file = READ_FROM[entity];
        const swaps = file && data[file] !== undefined;
        const before = swaps || entity === "Service" ? getRow(def, id) : null;
        const versions = written(entity, def, data, at, was, ownDates(entity, id, before), swaps && fileOf(before, file) !== fileOf(data, file) ? before : null);
        const row = update(entity, def, id, data, versions.row.at === at ? at : null);
        record(entity, def, "upsert", row, at, data, versions);
        return row;
    }

    // A delete made here, of the row as it is (`old`): inside a transaction.
    function remove(entity, def, old) {
        const id = String(old.id);
        const was = versionsHere(entity, id, old);
        const at = afterAll(was);
        prepare(`DELETE FROM ${quote(def.table)} WHERE id = ?`).run(id);
        if (!isSynced(entity)) return;
        prepare(`INSERT OR REPLACE INTO ${quote(TOMBSTONES)} (entity, id, deleted_at) VALUES (?, ?, ?)`)
            .run(entity, id, at);
        record(entity, def, "delete", old, at, null, { row: { at, pc: pcId }, fields: {}, read: readAfter(old, was, keptOf(entity, def, ownDates(entity, id, old)), READ_FROM[entity]) });
    }

    // A culto of the GERAR made here, or made again after a delete, inside a
    // transaction: `incoming` at the versions `sent`, over what the deleted row
    // kept, column by column, the newer of each.
    function bearCulto(def, id, incoming, sent) {
        const columns = Object.keys(def.columns).filter((f) => f !== "id" && f !== "updated_date");
        const { taken, versions } = mergeRow({ columns: [...columns, ...(strangers.Service || [])], old: null, mine: versionsHere("Service", id, null), incoming, sent, apart: columns });
        const row = insert("Service", def, { ...taken, id, updated_date: versions.row.at }, { keepSystem: true });
        record("Service", def, "upsert", row, latest(versions), row, versions);
        return row;
    }
    // Just after a delete, never now: whatever was chosen on another computer
    // since then is later than the row that comes back.
    const justAfter = (at) => new Date(Date.parse(at) + 1).toISOString();

    // A culto of the GERAR that a KERYX 0.2.40 deleted, whole again: each column
    // at the version it had, so what another computer knows better, or chose
    // since, still wins. null = it is here, or nothing is known of it. Inside a
    // transaction.
    function wholeCulto(id) {
        const def = entityDef("Service");
        if (!isGerarCulto(id) || getRow(def, id)) return null;
        const { row: gone, read } = versionsHere("Service", id, null);
        if (!gone || !read[""]?.title || !read[""].date) return null;
        return bearCulto(def, id, {}, { row: { at: justAfter(gone.at), pc: pcId }, fields: {}, read: {} });
    }
    // In use here: the church's active one, or with a setlist.
    const cultoInUse = (id) => getRow(entityDef("User"), PROFILE_ID)?.active_service_id === id
        || Boolean(prepare(`SELECT 1 FROM ${quote(entityDef("ServiceItem").table)} WHERE "serviceId" = ? LIMIT 1`).get(id));
    const deletedCultos = () => prepare(`SELECT id FROM ${quote(TOMBSTONES)} WHERE entity = 'Service' AND id > ? AND id < ?`)
        .all(GERAR_CULTO, `${GERAR_CULTO}~`).map((t) => t.id);

    // -- Reads ----------------------------------------------------------------

    function inList(sqlCol, col, values, params, negate) {
        if (!Array.isArray(values)) throw new StoreError("$in/$nin precisam de uma lista.", 400);
        if (values.length === 0) return negate ? "1" : "0";
        for (const v of values) params.push(encode(col, v));
        const list = `${sqlCol} IN (${values.map(() => "?").join(", ")})`;
        return negate ? `(${sqlCol} IS NULL OR NOT ${list})` : list;
    }

    function compileOperator(sqlCol, col, op, value, params) {
        switch (op) {
            case "$eq":
                if (value === null) return `${sqlCol} IS NULL`;
                params.push(encode(col, value));
                return `${sqlCol} = ?`;
            case "$ne":
                params.push(encode(col, value));
                return `${sqlCol} IS NOT ?`;
            case "$gt":
            case "$gte":
            case "$lt":
            case "$lte":
                params.push(encode(col, value));
                return `${sqlCol} ${{ $gt: ">", $gte: ">=", $lt: "<", $lte: "<=" }[op]} ?`;
            case "$in":
                return inList(sqlCol, col, value, params, false);
            case "$nin":
                return inList(sqlCol, col, value, params, true);
            case "$regex":
                params.push(value instanceof RegExp ? value.source : String(value));
                return `keryx_contains(${sqlCol}, ?) = 1`;
            case "$options":
                return "1";
            case "$exists":
                return value ? `${sqlCol} IS NOT NULL` : `${sqlCol} IS NULL`;
            default:
                throw new StoreError(`Operador '${op}' não é suportado.`, 400);
        }
    }

    function compileFilter(entity, def, query, params) {
        if (query === undefined || query === null) return "";
        if (!isPlainObject(query)) throw new StoreError("Filtro inválido.", 400);
        const parts = [];
        for (const [field, value] of Object.entries(query)) {
            if (value === undefined) continue;
            if (field.startsWith("$")) throw new StoreError(`Filtro '${field}' não é suportado.`, 400);
            const col = def.columns[field];
            if (!col) throw new StoreError(`Campo '${field}' não existe em ${entity}.`, 400);
            const sqlCol = quote(field);
            if (value === null) {
                parts.push(`${sqlCol} IS NULL`);
            } else if (Array.isArray(value)) {
                parts.push(inList(sqlCol, col, value, params, false));
            } else if (value instanceof RegExp) {
                parts.push(compileOperator(sqlCol, col, "$regex", value, params));
            } else if (isPlainObject(value)) {
                for (const [op, v] of Object.entries(value)) parts.push(compileOperator(sqlCol, col, op, v, params));
            } else {
                params.push(encode(col, value));
                parts.push(`${sqlCol} = ?`);
            }
        }
        return parts.join(" AND ");
    }

    function compileOrder(entity, def, sort) {
        if (typeof sort !== "string" || sort.trim() === "") return " ORDER BY rowid";
        const desc = sort.startsWith("-");
        const field = sort.replace(/^[-+]/, "");
        if (!def.columns[field]) throw new StoreError(`Campo '${field}' não existe em ${entity}.`, 400);
        const dir = desc ? "DESC" : "ASC";
        return ` ORDER BY ${[field, ...(TIES[entity] || [])].map((f) => `${quote(f)} ${dir}`).join(", ")}, rowid ${dir}`;
    }

    function compileRange(limit, skip, params) {
        const n = Number(limit);
        const offset = Math.max(0, Math.floor(Number(skip) || 0));
        if (Number.isFinite(n) && n > 0) {
            params.push(Math.floor(n), offset);
            return " LIMIT ? OFFSET ?";
        }
        if (offset > 0) {
            params.push(offset);
            return " LIMIT -1 OFFSET ?";
        }
        return "";
    }

    // Both read forms Base44 offered: positional (sort, limit, skip) returns an
    // array; an options object ({ sort, limit, skip }) returns a page.
    function read(entity, def, query, sort, limit, skip) {
        const paged = isPlainObject(sort);
        const opts = paged ? sort : { sort, limit, skip };
        const params = [];
        const where = compileFilter(entity, def, query, params);
        const sql = `SELECT * FROM ${quote(def.table)}`
            + (where ? ` WHERE ${where}` : "")
            + compileOrder(entity, def, opts.sort)
            + compileRange(opts.limit, opts.skip, params);
        const rows = prepare(sql).all(...params).map((r) => decodeRow(def, r));
        return paged ? { items: rows, next_cursor: null } : rows;
    }

    // -- Writes, events, transactions -------------------------------------------

    function emit(events) {
        for (const event of events) {
            for (const listener of listeners) {
                try {
                    listener(event);
                } catch (err) {
                    log(`[keryx-db] erro num ouvinte de alterações: ${err.message}`);
                }
            }
        }
    }

    const event = (entity, type, data) => ({ entity, type, id: data.id, data, timestamp: new Date().toISOString() });

    function transaction(fn) {
        db.exec("BEGIN");
        try {
            const result = fn();
            db.exec("COMMIT");
            return result;
        } catch (err) {
            // On a full disk or an I/O error SQLite has already rolled back:
            // its refusal of a second one must not hide the reason.
            try { db.exec("ROLLBACK"); } catch { /* nothing left to undo */ }
            throw err;
        }
    }

    // What one edit may hold together (saveTimeline).
    const TOGETHER = new Set(["Song", "Media", "ServiceItem", "ServiceTemplate", "ServiceMessage"]);

    const ops = {
        list(entity, def, [sort, limit, skip]) {
            return read(entity, def, undefined, sort, limit, skip);
        },
        filter(entity, def, [query, sort, limit, skip]) {
            return read(entity, def, query, sort, limit, skip);
        },
        get(entity, def, [id]) {
            const row = getRow(def, id);
            if (!row) throw new StoreError("Registro não encontrado.", 404);
            return row;
        },
        create(entity, def, [data]) {
            const row = transaction(() => {
                const created = insert(entity, def, data);
                record(entity, def, "upsert", created, created.updated_date);
                return created;
            });
            emit([event(entity, "create", row)]);
            return row;
        },
        // The first use of a culto of the GERAR (owner 2026-12-30): `culto` is
        // what cultoFromEvent (shared/cultoTime.mjs) answers, `readAt` when the
        // GERAR said it. One row per event on every computer: "gerar-<event id>".
        // One that is here is returned as it is. A new one is born at the
        // event's own date, never now: two computers that use it before they
        // hear of each other make the same row, and what was chosen on the first
        // wins over the second's empty columns. Those are nobody's (`pc` ""), so
        // each has a version apart from the row's, which an edit of another column
        // leaves alone (advance, on a 0.2.40 too): one click on the second must not
        // make them newer than the first's plan. Only the GERAR's columns are as
        // new as the reading. One deleted (a KERYX 0.2.40) comes back just after
        // the delete, but its empty columns stay at the event's date: what was
        // planned here fills them, and what was planned on a computer not heard
        // of yet (the church, offline, in the middle of it) wins over them.
        fromGerar(entity, def, [culto, readAt]) {
            const { gerar, title, date, startTime, location } = isPlainObject(culto) ? culto : {};
            if (entity !== "Service" || !isPlainObject(gerar) || typeof gerar.id !== "string" || !/^[A-Za-z0-9_-]+$/.test(gerar.id) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new StoreError("Culto do GERAR inválido.", 400);
            const id = `${GERAR_CULTO}${gerar.id}`;
            const here = getRow(def, id);
            if (here) return here;
            const row = transaction(() => {
                const born = toIso(gerar.created_at) || GERAR_BORN;
                const gone = versionsHere(entity, id, null).row;
                const said = { title: title || "", date, startTime: startTime || "", location: location || "", gerar };
                const now = new Date().toISOString();
                const read = toIso(readAt) || born;
                const blank = Object.fromEntries(Object.entries(def.columns).map(([f, col]) => [f, col.default ?? null]));
                const fields = Object.fromEntries(Object.keys(blank).map((f) => [f, f in said ? { at: read < now ? read : now, pc: pcId } : { at: born, pc: "" }]));
                return bearCulto(def, id, { ...blank, ...said, created_date: born }, { row: { at: gone && gone.at >= born ? justAfter(gone.at) : born, pc: pcId }, fields, read: {} });
            });
            emit([event(entity, "create", row)]);
            return row;
        },
        bulkCreate(entity, def, [rows]) {
            if (!Array.isArray(rows)) throw new StoreError("bulkCreate precisa de uma lista.", 400);
            const created = transaction(() => rows.map((data) => {
                const row = insert(entity, def, data);
                record(entity, def, "upsert", row, row.updated_date);
                return row;
            }));
            emit(created.map((row) => event(entity, "create", row)));
            return created;
        },
        update(entity, def, [id, data]) {
            const row = transaction(() => edit(entity, def, id, data));
            emit([event(entity, "update", row)]);
            return row;
        },
        // One edit of several rows, all or nothing: a file with its songs, and
        // what points at a file that becomes another row (takeWrites.js). A
        // row is refused when it changed since it was read (`stamp`). `op`:
        // "create" (with the id its maker chose, so the others can name it),
        // "delete", else an update.
        saveTimeline(entity, def, [rows]) {
            if (entity !== "Media" || !Array.isArray(rows)) throw new StoreError("Edição inválida.", 400);
            const events = transaction(() => rows.map(({ entity: kind, id, op = "update", stamp, expected, patch }) => {
                if (!TOGETHER.has(kind) || !["create", "update", "delete"].includes(op) || (op !== "delete" && !isPlainObject(patch))) throw new StoreError("Item de edição inválido.", 400);
                const target = entityDef(kind);
                if (op === "create") {
                    if (typeof id !== "string" || !id) throw new StoreError("Item de edição inválido.", 400);
                    const row = insert(kind, target, { ...patch, id }, { keepSystem: true });
                    record(kind, target, "upsert", row, row.updated_date);
                    return event(kind, "create", row);
                }
                if (kind === "Song" && id === null) {
                    const row = insert(kind, target, patch);
                    record(kind, target, "upsert", row, row.updated_date);
                    return event(kind, "create", row);
                }
                const before = getRow(target, id);
                if (!before || before.updated_date !== stamp) {
                    const unchanged = before && kind === "Media" && isPlainObject(expected)
                        && ["file_url", "title", "description", "category", "source_url", "start_at", "end_at", "end_fade", ...Object.keys(patch)]
                            .every((field) => (before[field] ?? null) === (expected[field] ?? null));
                    if (!unchanged) throw new StoreError("O arquivo ou a música mudou. Confira a edição antes de salvar.", 409);
                }
                if (op === "delete") {
                    remove(kind, target, before);
                    return event(kind, "delete", before);
                }
                return event(kind, "update", edit(kind, target, id, patch));
            }));
            emit(events);
            return events.map(({ entity, data }) => ({ entity, data }));
        },
        // Localizar…: the Mídia row's `patch`, and `from` changed to `to` in every row that names it (relocate.cjs),
        // together. -> { row, moved: { <entity>: rows } }, that row not counted. `stamp`: the row's date when a patch
        // made from what it held (its versions) was built; refused when it changed since, as in saveTimeline.
        relocate(entity, def, [id, patch, { from, to, stamp } = {}]) {
            if (entity !== "Media") throw new StoreError("Edição inválida.", 400);
            if (stamp !== undefined && getRow(def, id)?.updated_date !== stamp) throw new StoreError("O arquivo mudou. Tente de novo.", 409);
            // Never an empty name: it is in every row.
            const file = mediaNameOf(to) && mediaNameOf(from);
            const moved = {};
            const events = transaction(() => {
                const out = [event(entity, "update", edit(entity, def, id, patch))];
                for (const kind of file ? [...SYNC_ENTITIES, "OutputPref", "ScreenLayout"].sort() : []) {
                    const target = entityDef(kind);
                    const texts = Object.entries(target.columns).filter(([k, c]) => (c.type === "text" || c.type === "json") && !SYSTEM_FIELDS.has(k)).map(([k]) => `instr(${quote(k)}, ?1)`);
                    if (!texts.length) continue;
                    for (const found of prepare(`SELECT * FROM ${quote(target.table)} WHERE ${texts.join(" OR ")}`).all(file)) {
                        const change = relocated(kind, decodeRow(target, found), file, to);
                        if (!change) continue;
                        out.push(event(kind, "update", edit(kind, target, found.id, change)));
                        if (kind !== entity || found.id !== id) moved[kind] = (moved[kind] || 0) + 1;
                    }
                }
                return out;
            });
            emit(events);
            return { row: getRow(def, id), moved };
        },
        bulkUpdate(entity, def, [rows]) {
            if (!Array.isArray(rows)) throw new StoreError("bulkUpdate precisa de uma lista.", 400);
            const updated = transaction(() => rows.map((r) => {
                if (!isPlainObject(r) || r.id == null) throw new StoreError("Cada item precisa de um id.", 400);
                const { id, ...changes } = r;
                return edit(entity, def, id, changes);
            }));
            emit(updated.map((row) => event(entity, "update", row)));
            return updated;
        },
        delete(entity, def, [id]) {
            // An unknown id is quiet (Base44), no id at all is a caller's mistake.
            if (id === undefined || id === null || id === "") throw new StoreError("Registro não encontrado.", 400);
            const old = getRow(def, id);
            if (old) {
                transaction(() => remove(entity, def, old));
                emit([event(entity, "delete", old)]);
            }
            return { success: true };
        },
    };

    function call(entity, op, args = []) {
        const def = entityDef(entity);
        const fn = Object.prototype.hasOwnProperty.call(ops, op) ? ops[op] : null;
        if (!fn) throw new StoreError(`Operação desconhecida: ${op}.`, 400);
        if (!Array.isArray(args)) throw new StoreError("Argumentos inválidos.", 400);
        return fn(entity, def, args);
    }

    // wholeCulto alone, for the tests: the app never asks, one in use comes back
    // as its delete is heard (applyRemote), any other as it is used (fromGerar).
    function bringBackCulto(id) {
        const row = transaction(() => wholeCulto(String(id)));
        if (row) emit([event("Service", "create", row)]);
        return row;
    }

    // Import keeps ids and timestamps so cross-references survive; re-running
    // replaces rows with the same id. Emits no events and records nothing.
    function importRows(entity, rows) {
        const def = entityDef(entity);
        transaction(() => { for (const data of rows) insert(entity, def, data, { keepSystem: true, replace: true, readBack: false }); });
        return rows.length;
    }

    // Removes every row of a computer's own entity whose column is `value`
    // (an edition's 31k verses at once, Configurações › Bíblias › Excluir…).
    // Never for a synced entity: those deletes must travel. Emits no events
    // and records nothing, like importRows. `limit`: at most that many, so the
    // caller can take turns (bibleWrite.cjs). -> the number of rows removed.
    function dropRows(entity, column, value, { limit = null } = {}) {
        const def = entityDef(entity);
        if (isSynced(entity)) throw new StoreError(`${entity} é sincronizada: apague linha por linha.`, 400);
        if (!def.columns[column]) throw new StoreError(`Campo '${column}' não existe em ${entity}.`, 400);
        const some = limit ? ` AND rowid IN (SELECT rowid FROM ${quote(def.table)} WHERE ${quote(column)} = ? LIMIT ?)` : "";
        return Number(transaction(() => prepare(`DELETE FROM ${quote(def.table)} WHERE ${quote(column)} = ?${some}`).run(value, ...(limit ? [value, limit] : []))).changes);
    }

    // The rows of `from` take the place of the rows of `to`, in one short
    // transaction: a book of a staged edition over the old one's
    // (bibleWrite.cjs). Their ids start with that value. `only`: { book: … }.
    // Never for a synced entity; emits nothing. -> the number of rows moved.
    function swapRows(entity, column, from, to, only = {}) {
        const def = entityDef(entity);
        if (isSynced(entity)) throw new StoreError(`${entity} é sincronizada: apague linha por linha.`, 400);
        for (const c of [column, ...Object.keys(only)]) if (!def.columns[c]) throw new StoreError(`Campo '${c}' não existe em ${entity}.`, 400);
        const where = [column, ...Object.keys(only)].map((c) => `${quote(c)} = ?`).join(" AND ");
        return transaction(() => {
            prepare(`DELETE FROM ${quote(def.table)} WHERE ${where}`).run(to, ...Object.values(only));
            return Number(prepare(`UPDATE ${quote(def.table)} SET ${quote(column)} = ?, id = ? || substr(id, ?) WHERE ${where}`)
                .run(to, to, String(from).length + 1, from, ...Object.values(only)).changes);
        });
    }

    // The single local operator profile behind auth.me() and entities.User.
    db.prepare(`INSERT OR IGNORE INTO ${quote(schema.entities.User.table)} (id, created_date, updated_date, ${Object.keys(PROFILE_DEFAULTS).map(quote).join(", ")}) VALUES (?, ?, ?, ${Object.keys(PROFILE_DEFAULTS).map(() => "?").join(", ")})`)
        .run(PROFILE_ID, new Date().toISOString(), new Date().toISOString(), ...Object.values(PROFILE_DEFAULTS));

    // { value: rowCount } for one column, e.g. installed Bible versions;
    // `only` counts the rows with those values ({ version: "NVI" }).
    function countBy(entity, column, only = {}) {
        const def = entityDef(entity);
        for (const c of [column, ...Object.keys(only)]) if (!def.columns[c]) throw new StoreError(`Campo '${c}' não existe em ${entity}.`, 400);
        const where = Object.keys(only).map((c) => `${quote(c)} = ?`).join(" AND ");
        const rows = prepare(`SELECT ${quote(column)} AS value, COUNT(*) AS n FROM ${quote(def.table)}${where ? ` WHERE ${where}` : ""} GROUP BY ${quote(column)}`).all(...Object.values(only));
        return Object.fromEntries(rows.filter((r) => r.value !== null).map((r) => [r.value, r.n]));
    }

    // Deletes of synced entities after `since` (ISO; none = all), oldest first.
    function tombstones(since) {
        const after = toIso(since);
        const sql = `SELECT entity, id, deleted_at FROM ${quote(TOMBSTONES)}`
            + (after ? " WHERE deleted_at > ?" : "") + " ORDER BY deleted_at, entity, id";
        return prepare(sql).all(...(after ? [after] : [])).map((r) => ({ ...r }));
    }

    // Forgets the marks older than `before` (every computer has seen them).
    function pruneTombstones(before) {
        const until = toIso(before);
        if (!until) throw new StoreError("Data inválida.", 400);
        prepare(`DELETE FROM ${quote(READ)} WHERE EXISTS (SELECT 1 FROM ${quote(TOMBSTONES)} t WHERE t.entity = ${quote(READ)}.entity AND t.id = ${quote(READ)}.id AND t.deleted_at < ?)`).run(until);
        return Number(prepare(`DELETE FROM ${quote(TOMBSTONES)} WHERE deleted_at < ?`).run(until).changes);
    }

    // This computer's changes after `after` (a seq; none = all), oldest
    // first, at most `limit`: { seq, entity, id, op: upsert|delete, row, at, pc }
    // and `versions` where some column is not at that date (fieldVersions.cjs).
    function outbox(after = 0, limit) {
        const n = Math.floor(Number(limit));
        const sql = `SELECT seq, entity, id, op, row, at, pc, versions FROM ${quote(OUTBOX)} WHERE seq > ? ORDER BY seq`
            + (n > 0 ? " LIMIT ?" : "");
        return prepare(sql).all(Math.floor(Number(after)) || 0, ...(n > 0 ? [n] : []))
            .map(({ versions, ...r }) => ({ ...r, row: r.row === null ? null : JSON.parse(r.row), ...(versions ? { versions: JSON.parse(versions) } : {}) }));
    }

    // Forgets the changes up to `seq` (the transport has written them).
    function pruneOutbox(seq) {
        const upTo = Math.floor(Number(seq));
        if (!Number.isFinite(upTo)) throw new StoreError("Sequência inválida.", 400);
        return Number(prepare(`DELETE FROM ${quote(OUTBOX)} WHERE seq <= ?`).run(upTo).changes);
    }

    // Everything this computer holds of the church's content, into the outbox
    // (docs/desktop-architecture.md §8b, the first join): what joining the
    // sync, or a new code, sends to the others, since the outbox only holds
    // what changed after it started recording. Whatever the outbox held is
    // forgotten first: the rows are the state it led to. Each row goes at the
    // version it is at here (`_version`, else its date), so the other
    // computers' newer copies still win, and every delete at its tombstone's
    // date. The profile only sends the church fields this computer set (a
    // version of their own, or a value other than the factory one), at their
    // own versions: a fresh install never sends its defaults over the
    // church's logo. `bump`: the rows go as edits made now (a backup restored
    // for every computer; after the version each is at, dateAfter), deletes
    // still at their dates. Returns the count.
    function snapshot({ bump = false } = {}) {
        const now = new Date().toISOString();
        return transaction(() => {
            prepare(`DELETE FROM ${quote(OUTBOX)}`).run();
            const put = prepare(`INSERT INTO ${quote(OUTBOX)} (entity, id, op, row, at, pc, versions) VALUES (?, ?, ?, ?, ?, ?, ?)`);
            let n = 0;
            for (const entity of SYNC_ENTITIES) {
                const def = schema.entities[entity];
                if (!def) continue;
                if (entity === "User") {
                    n += snapshotProfile(def, put, bump, now);
                    continue;
                }
                for (const raw of prepare(`SELECT * FROM ${quote(def.table)} ORDER BY rowid`).all()) {
                    const row = decodeRow(def, raw);
                    let v = versionsHere(entity, String(row.id), row);
                    let at = latest(v) || now;
                    if (bump) {
                        at = afterAll(v);
                        v = advance(v, { at, pc: pcId }, Object.keys(def.columns), apartOf(entity));
                        setVersions(entity, String(row.id), v);
                    }
                    put.run(entity, String(row.id), "upsert", JSON.stringify(outgoing(entity, def, row)), at, pcId, outgoingVersions(def, v, { at, pc: pcId }));
                    n += 1;
                }
            }
            for (const mark of prepare(`SELECT entity, id, deleted_at FROM ${quote(TOMBSTONES)} ORDER BY deleted_at`).all()) {
                if (!isSynced(mark.entity)) continue;
                const mine = { at: mark.deleted_at, pc: pcId };
                put.run(mark.entity, mark.id, "delete", null, mark.deleted_at, pcId, outgoingVersions(schema.entities[mark.entity], { row: mine, fields: {}, read: readHere(mark.entity, mark.id) }, mine));
                n += 1;
            }
            return n;
        });
    }

    // What the database this one replaced (`file`: before-import-<time>/, after
    // a backup restored for every computer) holds and this one does not: every
    // row of the church's content made after the backup, taken as it was — its
    // own date and versions, the columns' too, so a newer edit from another
    // computer still wins — and sent. A row deleted here after that date stays
    // deleted. The profile is the backup's. -> how many came.
    function adoptFrom(file) {
        const from = new DatabaseSync(file, { readOnly: true });
        try {
            const tables = new Set(from.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((t) => t.name));
            const kept = tables.has(VERSIONS) ? from.prepare(`SELECT id, at, pc FROM ${quote(VERSIONS)} WHERE entity = ? AND (id = ? OR (id > ? AND id < ?))`) : null;
            const others = tables.has(READ) ? from.prepare(`SELECT read FROM ${quote(READ)} WHERE entity = ? AND id = ?`) : null;
            const events = transaction(() => {
                const made = [];
                for (const entity of SYNC_ENTITIES) {
                    const def = schema.entities[entity];
                    if (!def || entity === "User" || !tables.has(def.table)) continue;
                    const here = new Set(prepare(`SELECT id FROM ${quote(def.table)}`).all().map((r) => r.id));
                    const had = new Set(from.prepare(`PRAGMA table_info(${quote(def.table)})`).all().map((c) => c.name));
                    // Columns only one of the two databases has: nobody said them.
                    const unsaid = [...Object.keys(def.columns).filter((f) => !had.has(f)), ...strangers[entity]];
                    for (const { id } of from.prepare(`SELECT id FROM ${quote(def.table)}`).all()) {
                        if (here.has(id)) continue;
                        const row = pick(decodeRow(def, from.prepare(`SELECT * FROM ${quote(def.table)} WHERE id = ?`).get(id)), Object.keys(def.columns));
                        // versionsHere, as that database has them.
                        const v = { row: { at: toIso(row.updated_date) || new Date().toISOString(), pc: pcId }, fields: {} };
                        for (const x of kept?.all(entity, id, `${id}.`, `${id}/`) || []) {
                            const field = x.id.slice(id.length + 1);
                            if (def.columns[field]) v.fields[field] = { at: x.at, pc: x.pc };
                            else if (!field && x.at >= v.row.at) v.row = { at: x.at, pc: x.pc };
                        }
                        for (const f of unsaid) v.fields[f] = NEVER;
                        v.read = joinRead(readHere(entity, id), JSON.parse(others?.get(entity, id)?.read || "{}"));
                        const deleted = prepare(`SELECT deleted_at FROM ${quote(TOMBSTONES)} WHERE entity = ? AND id = ?`).get(entity, id);
                        if (deleted && deleted.deleted_at >= v.row.at) continue;
                        const back = insert(entity, def, row, { keepSystem: true, replace: true });
                        setVersions(entity, id, v);
                        if (recording) {
                            const at = latest(v);
                            prepare(`INSERT INTO ${quote(OUTBOX)} (entity, id, op, row, at, pc, versions) VALUES (?, ?, ?, ?, ?, ?, ?)`)
                                .run(entity, id, "upsert", JSON.stringify(outgoing(entity, def, back)), at, pcId, outgoingVersions(def, v, { at, pc: pcId }));
                        }
                        made.push(event(entity, "create", back));
                    }
                }
                return made;
            });
            emit(events);
            return events.length;
        } finally {
            from.close();
        }
    }

    function snapshotProfile(def, put, bump, now) {
        const row = getRow(def, PROFILE_ID);
        if (!row) return 0;
        const byAt = new Map();
        for (const field of churchFields(def, row)) {
            const value = row[field];
            // Empty with a version of its own is a preference someone cleared
            // here: it goes as cleared. With none, nobody ever set it.
            let at = getVersion("User", fieldKey(field))?.at;
            if (!at) {
                if (value === null || value === undefined) continue;
                const factory = field in PROFILE_DEFAULTS ? PROFILE_DEFAULTS[field] : def.columns[field].default;
                if (factory !== undefined && JSON.stringify(factory) === JSON.stringify(value)) continue;
                at = toIso(row.updated_date) || now;
            }
            if (bump) {
                at = dateAfter([{ at }]);
                setVersion("User", fieldKey(field), at, pcId);
            }
            if (!byAt.has(at)) byAt.set(at, { id: PROFILE_ID });
            byAt.get(at)[field] = value;
        }
        for (const [at, body] of byAt) put.run("User", PROFILE_ID, "upsert", JSON.stringify(body), at, pcId, null);
        return byAt.size;
    }

    // Keeps what this version cannot store: a whole change of an entity it
    // does not know ("row"), or one field of a row its table lacks
    // ("fields.<name>"), the newest of each winning.
    function park(entity, id, kind, op, row, at, pc) {
        const was = prepare(`SELECT at, pc FROM ${quote(PARKED)} WHERE entity = ? AND id = ? AND kind = ?`).get(entity, id, kind);
        if (was && !newer({ at, pc }, was)) return;
        if (!was && Number(prepare(`SELECT COUNT(*) AS n FROM ${quote(PARKED)}`).get().n) >= PARKED_LIMIT) {
            if (!warned.has(PARKED)) {
                warned.add(PARKED);
                log("[keryx-db] dados de uma versão mais nova do KERYX demais para guardar; atualize este computador");
            }
            return;
        }
        prepare(`INSERT OR REPLACE INTO ${quote(PARKED)} (entity, id, kind, op, row, at, pc) VALUES (?, ?, ?, ?, ?, ?, ?)`)
            .run(entity, id, kind, op, row == null ? null : JSON.stringify(row), at, pc);
    }

    // What is parked and still has something to give after an update: the
    // changes of unknown entities, and the fields of rows that are here (one
    // entry per row, whatever fields of it wait).
    function parkedRows() {
        const rows = new Map();
        for (const p of prepare(`SELECT entity, id, kind, row FROM ${quote(PARKED)} WHERE row IS NOT NULL`).all()) {
            const def = schema.entities[p.entity];
            if (p.kind !== "row" && !(def && prepare(`SELECT 1 FROM ${quote(def.table)} WHERE id = ?`).get(p.id))) continue;
            const key = JSON.stringify([p.entity, p.id]);
            try {
                rows.set(key, { ...rows.get(key), ...JSON.parse(p.row) });
            } catch { /* unreadable: replayParked drops it */ }
        }
        return [...rows.values()];
    }

    // The fields of a remote row this version's table does not have.
    const unknownFields = (def, row) => Object.keys(row || {}).filter((k) => !def.columns[k] && !SYSTEM_FIELDS.has(k) && row[k] !== undefined);
    const pick = (row, keys) => Object.fromEntries(keys.map((k) => [k, row[k]]));
    // Each at its own version: a change with only some of them drops none.
    function parkFields(entity, id, row, names, sent) {
        for (const f of names) {
            const v = versionOf(sent, f);
            park(entity, id, `fields.${f}`, "upsert", { [f]: row[f] }, v.at, v.pc);
        }
    }

    // What a line says was read from the row's other files, as this version keeps it.
    const knownRead = (def, apart, read) => Object.fromEntries(Object.entries(read).map(([file, cells]) => [file, Object.fromEntries(Object.entries(cells)
        .filter(([f]) => apart.includes(f))
        .map(([f, [value, at, pc]]) => [f, [healed(def.columns[f], value), at, pc]]))]));

    // One remote change, inside applyRemote's transaction. Returns false when
    // it is not taken (unknown, ours, or not newer than what is here), else
    // { event } (null when a delete found nothing to delete). An entity this
    // version does not know is parked, not taken.
    function applyOne(change, own = false) {
        if (!isPlainObject(change)) return false;
        const { entity, op } = change;
        if (op !== "upsert" && op !== "delete") return false;
        const at = toIso(change.at);
        const pc = change.pc == null ? "" : String(change.pc);
        if (!at || !pc || (pc === pcId && !own) || change.id == null || change.id === "" || typeof entity !== "string") return false;
        const early = Math.round((Date.parse(at) - Date.now()) / 60_000);
        if (early > 5 && !warned.has(`clock ${pc}`)) {
            warned.add(`clock ${pc}`);
            log(`[keryx-db] o relógio do computador ${pc} está uns ${early} min à frente do daqui: confira a data e a hora dos dois`);
        }
        const sent = sentVersions(change.versions, { at, pc }, toIso);
        if (!schema.entities[entity]) {
            if (/^[A-Z][A-Za-z0-9]{0,63}$/.test(entity)) park(entity, String(change.id), "row", op, isPlainObject(change.row) ? change.row : null, sent.row.at, sent.row.pc);
            return false;
        }
        if (!isSynced(entity)) return false;
        const def = entityDef(entity);
        if (entity === "User") return applyProfile(def, change, at, pc);
        const id = String(change.id);
        const old = getRow(def, id);
        const mine = versionsHere(entity, id, old);
        const dated = ownDates(entity, id, old || change.row);
        const apart = keptOf(entity, def, dated);
        const file = READ_FROM[entity];
        sent.read = knownRead(def, apart, sent.read);

        const gone = op === "delete";
        if (gone && (!mine.row || newer({ at, pc }, mine.row))) {
            if (old) prepare(`DELETE FROM ${quote(def.table)} WHERE id = ?`).run(id);
            prepare(`INSERT OR REPLACE INTO ${quote(TOMBSTONES)} (entity, id, deleted_at) VALUES (?, ?, ?)`).run(entity, id, at);
            setVersions(entity, id, { row: { at, pc }, fields: {}, read: joinRead(old ? readAfter(old, mine, apart, file) : mine.read, sent.read) });
            return { event: old ? event(entity, "delete", old) : null };
        }
        // An edit is later than the delete, and brings the row back there. An
        // older KERYX that does not know a column of OWN_DATE_FIELDS did not keep
        // what it was at: the edit's line may hold an older one, so the row goes
        // again as it is here, at its own versions (no edit, and nothing answers it).
        if (gone && old && dated.some((f) => def.columns[f] && !Object.values(sent.read).some((cells) => f in cells))) {
            record(entity, def, "upsert", old, afterAll(mine), old, mine);
        }
        // What the delete says was read from the row's files still counts.
        if (gone && !Object.keys(sent.read).length) return false;

        if (!gone && !isPlainObject(change.row)) return false;
        // Over what is here, column by column: a sender on an older version
        // does not know every column, and what it does not mention stays (a
        // sender that knows a column always sends it, empty or not). What this
        // one does not know is kept even when the row here is newer: no edit
        // made here said anything of it (audit DEZ-417).
        const incoming = gone ? {} : syncRow(entity, change.row);
        const asSent = { ...incoming };
        // Kept, not taken: the column, when this table has it (a newer KERYX was
        // here), stays at the version of what it holds until it is filled in.
        for (const [f, value] of Object.entries(incoming)) {
            if (def.columns[f]) incoming[f] = healed(def.columns[f], value);
            else delete incoming[f];
        }
        if (!old && mine.row && !newer(sent.row, mine.row)) { // deleted here, later
            setRead(entity, id, joinRead(mine.read, sent.read, { [fileOf(incoming, file)]: cellsOf(incoming, sent, apart) }));
            return false;
        }
        parkFields(entity, id, asSent, unknownFields(def, asSent), sent);
        if (!toIso(incoming.created_date)) delete incoming.created_date;
        const columns = [...Object.keys(def.columns), ...(strangers[entity] || [])].filter((f) => f !== "id" && f !== "updated_date");
        const { taken, versions, rowNewer } = mergeRow({ columns, old, mine, incoming, sent, apart, file });
        if (!rowNewer && !Object.keys(taken).length) {
            setRead(entity, id, versions.read);
            return false;
        }
        const row = old
            ? update(entity, def, id, taken, rowNewer ? sent.row.at : null, true)
            : insert(entity, def, { ...taken, id, updated_date: sent.row.at }, { keepSystem: true, replace: true });
        // A culto of the GERAR that came back from a delete: the KERYX 0.2.40 that
        // deleted it kept nothing and refused what was older than its delete, so it
        // hears again of a column known better here than on the line that brings
        // the culto back, or that comes late from another 0.2.40.
        const better = entity === "Service" && dated.length && (old
            ? !rowNewer && !("gerar" in incoming)
            : apart.some((f) => f in incoming && newer(versionOf(versions, f), versionOf(sent, f))));
        if (better) record(entity, def, "upsert", row, afterAll(versions), row, versions);
        else setVersions(entity, id, versions);
        return { event: event(entity, old ? "update" : "create", row) };
    }

    // The profile, field by field: each church field the change carries is
    // taken when it is newer than that field here; this computer's fields are
    // never touched (even when a sender's copy carries them), and every
    // computer's profile is the one local row, never deleted.
    function applyProfile(def, change, at, pc) {
        if (change.op !== "upsert" || !isPlainObject(change.row)) return false;
        const extra = unknownFields(def, change.row).filter((k) => !LOCAL_USER_FIELDS.has(k));
        parkFields("User", PROFILE_ID, change.row, extra, { row: { at, pc }, fields: {} });
        const taken = {};
        for (const field of churchFields(def, change.row)) {
            const here = getVersion("User", fieldKey(field));
            if (here && !newer({ at, pc }, here)) continue;
            taken[field] = change.row[field];
            setVersion("User", fieldKey(field), at, pc);
        }
        if (!Object.keys(taken).length) return false;
        return { event: event("User", "update", update("User", def, PROFILE_ID, taken)) };
    }

    // Changes from the other computers (their outbox entries). Last edit wins
    // per row against the local row's date or delete, the computer's id
    // breaking ties; what is taken emits its change event so open windows
    // refresh, and is never recorded in this computer's outbox (no echo; the
    // exceptions are a row an older KERYX deleted without its place, applyOne,
    // and a culto of the GERAR in use here that one deleted: whole again before
    // anyone sees it gone, whether or not the pass gets to its end).
    // A change that fails is rolled back alone and counted; the disk's own
    // fault (full, unreadable) stops them all, and the transport asks again.
    // This computer's own entries say nothing new and are left out, but after a
    // backup took this database's place (`own`: sync.cjs readOwn).
    function applyRemote(changes, { own = false } = {}) {
        if (!Array.isArray(changes)) throw new StoreError("applyRemote precisa de uma lista.", 400);
        const result = { applied: 0, skipped: 0, failed: 0 };
        const alone = (what, fn) => {
            db.exec("SAVEPOINT keryx_remote");
            try {
                const done = fn();
                db.exec("RELEASE keryx_remote");
                return done;
            } catch (err) {
                if (dbProblem(err)) throw err;
                db.exec("ROLLBACK TO keryx_remote; RELEASE keryx_remote");
                result.failed += 1;
                log(`[keryx-db] alteração remota ignorada (${what?.entity} ${what?.id}): ${err.message}`);
                return null;
            }
        };
        const events = transaction(() => {
            const heard = changes.flatMap((change) => {
                const done = alone(change, () => applyOne(change, own));
                if (done === false) result.skipped += 1;
                else if (done) result.applied += 1;
                return done?.event ? [done.event] : [];
            });
            const back = deletedCultos().filter(cultoInUse)
                .map((id) => alone({ entity: "Service", id }, () => wholeCulto(id))).filter(Boolean);
            if (!back.length) return heard;
            const ids = new Set(back.map((row) => row.id));
            const was = new Set(heard.filter((e) => e.entity === "Service" && e.type === "delete").map((e) => e.id));
            return [...heard.filter((e) => e.entity !== "Service" || !ids.has(e.id)), ...back.map((row) => event("Service", was.has(row.id) ? "update" : "create", row))];
        });
        emit(events);
        return result;
    }

    // What was parked and this version now knows (KERYX was updated): a
    // parked change of an entity applied as it came; parked fields filled
    // into the row at the version they came with (this computer never had them,
    // so the latest value seen is the best there is), so what is older loses to
    // them later. The rest stays parked. Runs when the store opens.
    function fillParked(p, def, row, known) {
        const here = getRow(def, p.id);
        if (!here) return; // deleted since
        const at = { at: p.at, pc: p.pc };
        const mine = p.entity === "User" ? null : versionsHere(p.entity, p.id, here);
        // Up to 0.2.38 ("fields") nothing said which was newer: filled in as it came.
        const names = known.filter((f) => p.kind === "fields" || newer(at, (mine ? versionOf(mine, f) : getVersion("User", fieldKey(f))) || NEVER));
        if (!names.length) return;
        prepare(`UPDATE ${quote(def.table)} SET ${names.map((n) => `${quote(n)} = ?`).join(", ")} WHERE id = ?`)
            .run(...names.map((n) => encode(def.columns[n], healed(def.columns[n], row[n]))), p.id);
        for (const f of names) setVersion(p.entity, mine ? `${p.id}.${f}` : fieldKey(f), p.at, p.pc);
    }

    function replayParked() {
        const rows = prepare(`SELECT entity, id, kind, op, row, at, pc FROM ${quote(PARKED)}`).all();
        let done = 0;
        for (const p of rows) {
            const def = schema.entities[p.entity];
            if (!def) continue;
            const drop = () => prepare(`DELETE FROM ${quote(PARKED)} WHERE entity = ? AND id = ? AND kind = ?`).run(p.entity, p.id, p.kind);
            let row = null;
            try {
                row = p.row == null ? null : JSON.parse(p.row);
            } catch { /* unreadable: dropped below */ }
            try {
                if (p.kind === "row") {
                    transaction(() => {
                        if (isSynced(p.entity)) applyOne({ entity: p.entity, id: p.id, op: p.op, row, at: p.at, pc: p.pc });
                        drop();
                    });
                    done += 1;
                    continue;
                }
                const known = Object.keys(row || {}).filter((k) => def.columns[k]);
                if (!known.length) {
                    if (!row) drop();
                    continue;
                }
                const left = Object.keys(row).filter((k) => !def.columns[k]);
                transaction(() => {
                    fillParked(p, def, row, known);
                    if (left.length) prepare(`UPDATE ${quote(PARKED)} SET row = ? WHERE entity = ? AND id = ? AND kind = ?`).run(JSON.stringify(pick(row, left)), p.entity, p.id, p.kind);
                    else drop();
                });
                done += 1;
            } catch (err) {
                log(`[keryx-db] dado guardado de outra versão não aplicado (${p.entity} ${p.id}): ${err.message}`);
            }
        }
        if (done) log(`[keryx-db] ${done} registro(s) de uma versão mais nova do KERYX aplicados agora`);
        return done;
    }
    replayParked();

    // This database's own bookkeeping (_meta, never synced): the transport's
    // cursors and file numbers. Values are JSON; null removes the key. The
    // computer's id is not settable.
    function getMeta(key) {
        const value = prepare(`SELECT value FROM ${quote(META)} WHERE key = ?`).get(String(key))?.value;
        if (value == null) return null;
        try {
            return JSON.parse(value);
        } catch {
            return null;
        }
    }

    function setMeta(key, value) {
        if (String(key) === "pc_id") throw new StoreError("pc_id não pode ser alterado.", 400);
        if (value == null) prepare(`DELETE FROM ${quote(META)} WHERE key = ?`).run(String(key));
        else prepare(`INSERT OR REPLACE INTO ${quote(META)} (key, value) VALUES (?, ?)`).run(String(key), JSON.stringify(value));
    }

    // A consistent copy of the whole database while it is in use (VACUUM INTO
    // takes its own read transaction); the target must not exist.
    function backupTo(target) {
        db.prepare("VACUUM INTO ?").run(target);
    }

    return {
        call,
        importRows,
        dropRows,
        swapRows,
        countBy,
        tombstones,
        bringBackCulto,
        pruneTombstones,
        outbox,
        pruneOutbox,
        snapshot,
        adoptFrom,
        applyRemote,
        replayParked,
        parkedRows,
        parkedCount: () => Number(prepare(`SELECT COUNT(*) AS n FROM ${quote(PARKED)}`).get().n),
        // The changes still waiting to go (Sincronização's "7 mudanças esperando").
        outboxCount: () => Number(prepare(`SELECT COUNT(*) AS n FROM ${quote(OUTBOX)}`).get().n),
        setRecording: (on) => { recording = Boolean(on); },
        isRecording: () => recording,
        pcId,
        getMeta,
        setMeta,
        backupTo,
        onChange(listener) {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
        close() {
            db.close();
        },
    };
}

module.exports = { createStore, StoreError, PROFILE_ID };
