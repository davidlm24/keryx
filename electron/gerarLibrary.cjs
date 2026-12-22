// The KERYX library in the GERAR (owner 2026-11-18, contract C8; covers and
// lyric names since 2026-12-22, the GERAR's claude-1490 and its
// adr-mesa-keryx.md, decision 8): an index of the Mídia's videos, audios and
// YouTube links, so whoever makes a request in the GERAR can pick one, and
// the request comes back tied to the file (ServiceMessage.mediaId).
//
// What goes: a file of the category Louvor, or of any category with a
// "letra sincronizada" (shared/lyricMarks.mjs): id, title, kind, duration,
// the cover (its still, into the private bucket keryx-covers), the YouTube id
// and the NAMES of those lyrics. Never a lyric's text or times, a file, a
// file name, a description, a path, another category's name, a background, a
// font or a picture. Only the computer connected with "Receber os pedidos" on
// publishes (the one that imports), so the index has one writer.
//
// When: when that becomes true (connecting, Receber turned on), and 30 s
// after the Mídia or the songs stop changing. How, in this order: the covers
// the bucket lacks, upsert_keryx_library in pages of 500, prune_keryx_library
// with the whole list of ids that stay (never an empty one: refused, 22023),
// then the covers no item uses are deleted (never before the upsert: one of
// them may be in use again). An index the same as the last one published is
// not sent again.
//
// A cover that did not go up leaves its item without the key `cover_path`
// (the GERAR keeps the one it has) and the index is not taken as published:
// again in RETRY_MS. A still that is not on this computer yet (the sync
// brings it) leaves the key out too, and is only looked for again.
//
// A GERAR before claude-1490 (list_unused_keryx_covers does not exist there,
// PGRST202; the count of saved items does not tell) gets the index of before,
// Louvor alone and no new field, and is asked again every RETRY_MS. 42501 =
// precisa de você (gerarLink.refused); no internet = the next change or
// connection tries again.

const crypto = require("node:crypto");
const fsp = require("node:fs/promises");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { youtubeId } = require("./youtube.cjs");

const loadMarks = () => import(pathToFileURL(path.join(__dirname, "..", "shared", "lyricMarks.mjs")).href);

const KEY = "gerar";
const PAGE = 500;
const WAIT_MS = 30 * 1000;
const RETRY_MS = 5 * 60 * 1000;
const BUCKET = "keryx-covers";
const COVER_MAX = 512 * 1024;
const COVER_LIST = 1000;
const LYRICS_MAX = 10;
const LOCAL = "keryx-media://";
// The Mídia's old category keys, read as the church's names (mediaCategories.js).
const OLD_KEYS = { sermon: "Pregação", worship: "Louvor", announcement: "Avisos", testimony: "Testemunho", other: "Outros" };
const NOT_MEDIA = new Set(["background", "font"]);

// Control characters become spaces (by code, not a regex: no-control-regex);
// a cut never leaves half of an emoji (the GERAR refuses the whole page).
const clean = (v, max) => Array.from(String(v ?? ""), (ch) => { const c = ch.charCodeAt(0); return c < 32 || c === 127 ? " " : ch; }).join("").replace(/\s+/g, " ").trim().slice(0, max).replace(/[\uD800-\uDBFF]$/, "").trim();
const listOf = (v) => (Array.isArray(v) ? v : []);
const byName = (a, b) => a.localeCompare(b, "pt-BR");
const isLouvor = (m) => clean(OLD_KEYS[m.category] || m.category, 60).toLocaleLowerCase("pt-BR") === "louvor";

// One Media row -> its index item, or null when it does not go. `lyrics`: the
// names of its synced lyrics; null = a GERAR before claude-1490 (the item of
// then: Louvor alone, no new field).
function libraryItem(m, lyrics = null) {
    if (!m || !m.id || NOT_MEDIA.has(m.category) || m.type === "font") return null;
    const url = String(m.file_url || "");
    const kind = m.type === "audio" ? "audio" : m.type === "video" ? (/youtu\.?be/i.test(url) ? "youtube" : "video") : null;
    if (!kind) return null;
    const title = clean(m.title, 180);
    if (!title) return null;
    // The GERAR enforces both rules too, but what never belongs there never leaves.
    const louvor = isLouvor(m);
    if (!louvor && !(lyrics && lyrics.length)) return null;
    const d = Number(m.duration);
    const item = {
        media_id: String(m.id).slice(0, 160),
        title,
        kind,
        duration_seconds: Number.isFinite(d) && d > 0 ? Math.min(86400, Math.round(d)) : null,
        // The church's own spelling, as before; another category's name stays here.
        category: louvor ? clean(OLD_KEYS[m.category] || m.category, 60) : null,
        updated_at: m.updated_date || m.created_date || new Date(0).toISOString(),
    };
    if (!lyrics) return item;
    return { ...item, ...(kind === "youtube" ? { youtube_id: youtubeId(url) || null } : {}), lyric_titles: lyrics };
}

// A row's files: its own and its versions' (Media.takes) — a song on any of
// them is its lyric, as syncedSongsForMedia reads it (videoSound.js).
const filesOf = (m) => [...new Set([m && m.file_url, ...listOf(m && m.takes).map((t) => t && t.file_url)].filter(Boolean))];

// The names of the lyrics synced to each row: Media row -> [names].
function lyricNames(songs, syncedToMarks) {
    const byFile = new Map();
    for (const s of listOf(songs)) {
        const title = s && s.audio_url && syncedToMarks(s) ? clean(s.title, 180) : "";
        if (title) byFile.set(s.audio_url, [...(byFile.get(s.audio_url) || []), title]);
    }
    return (m) => [...new Set(filesOf(m).flatMap((url) => byFile.get(url) || []))].sort(byName).slice(0, LYRICS_MAX);
}

// The index of a whole Mídia, in a stable order (by id). `namesOf`: lyricNames'.
function libraryIndex(rows = [], namesOf = null) {
    return rows.map((m) => libraryItem(m, namesOf ? namesOf(m) : null)).filter(Boolean).sort((a, b) => a.media_id.localeCompare(b.media_id));
}

// A picture's type by its first bytes (never its name): what the bucket takes.
function coverType(b) {
    if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { ext: "jpg", mime: "image/jpeg" };
    if (b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { ext: "png", mime: "image/png" };
    if (b.length > 12 && b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP") return { ext: "webp", mime: "image/webp" };
    return null;
}

const signature = (items) => crypto.createHash("sha256").update(JSON.stringify(items)).digest("hex");
// The Storage says a name it already has with a 400, not a 409.
const already = (err) => Boolean(err) && (err.status === 409 || /already exists|duplicate/i.test(`${err.message} ${err.pg || ""}`));
const missingRpc = (err) => Boolean(err) && err.pg === "PGRST202";

function createGerarLibrary({ link, store, settings, mediaDir = "", log = console.warn, timers = { setTimeout, clearTimeout }, now = () => Date.now() }) {
    let timer = null;
    let retryTimer = null;
    let running = null;
    let again = false;
    const said = new Set();

    const once = (key, words) => { if (!said.has(key)) log(words); said.add(key); };
    const cfg = () => {
        const c = settings.get(KEY, null);
        return c && typeof c === "object" ? c : {};
    };
    const wanted = () => {
        const s = link.status();
        return s.configured && s.state === "on" && Boolean(s.device) && s.receive;
    };
    const rowsOf = (entity) => listOf(store.call(entity, "list", []));

    const scheduleRetry = () => {
        if (retryTimer) return;
        retryTimer = timers.setTimeout(() => {
            retryTimer = null;
            publish();
        }, RETRY_MS);
    };

    // A row's cover on this computer: { file, name, mime } | null (none it can
    // have) | "missing" (its file is not here yet). Read again only when it changed.
    const covers = new Map(); // file -> { at, size, cover }
    async function coverOf(m) {
        const url = String((m && m.thumbnail_url) || "");
        const base = url.startsWith(LOCAL) ? url.slice(LOCAL.length) : "";
        // The church's own files only, right under the media folder.
        if (!mediaDir || !base || base !== path.basename(base) || base.includes("\\")) return null;
        const file = path.join(mediaDir, base);
        const st = await fsp.stat(file).catch(() => null);
        if (!st || !st.isFile()) return "missing";
        const had = covers.get(file);
        if (had && had.at === st.mtimeMs && had.size === st.size) return had.cover;
        let cover = null;
        if (st.size > 0 && st.size <= COVER_MAX) {
            const bytes = await fsp.readFile(file).catch(() => null);
            if (!bytes) return "missing";
            const type = coverType(bytes);
            if (type) cover = { file, name: `${crypto.createHash("sha256").update(bytes).digest("hex")}.${type.ext}`, mime: type.mime };
        }
        covers.set(file, { at: st.mtimeMs, size: st.size, cover });
        return cover;
    }

    // Each item with its `cover_path` (a YouTube link's cover is YouTube's own).
    async function withCovers(items, byId) {
        const files = new Map(); // name -> cover
        let missing = false;
        const out = [];
        for (const item of items) {
            const cover = item.kind === "youtube" ? null : await coverOf(byId.get(item.media_id));
            if (cover === "missing") { missing = true; out.push(item); continue; }
            if (cover) files.set(cover.name, cover);
            out.push({ ...item, cover_path: cover ? cover.name : null });
        }
        return { items: out, files, missing };
    }

    // What this GERAR knows: false = before claude-1490.
    async function knowsCovers() {
        try {
            await link.rpc("list_unused_keryx_covers", {});
            return true;
        } catch (err) {
            if (!missingRpc(err)) throw err;
            once("old", "[gerar] biblioteca: o GERAR ainda não tem as capas e as letras (list_unused_keryx_covers)");
            return false;
        }
    }

    // The names the bucket has, so a cover goes up once.
    async function stored() {
        const names = new Set();
        for (let offset = 0; ; offset += COVER_LIST) {
            const page = listOf(await link.storage("POST", `object/list/${BUCKET}`, { json: { prefix: "", limit: COVER_LIST, offset, sortBy: { column: "name", order: "asc" } } }));
            for (const f of page) if (f && f.name) names.add(f.name);
            if (page.length < COVER_LIST) return names;
        }
    }

    // -> the names that did not go up.
    async function upload(files) {
        const failed = new Set();
        if (!files.size) return failed;
        const have = await stored().catch((err) => { if (stops(err)) throw err; return new Set(); });
        for (const cover of files.values()) {
            if (have.has(cover.name)) continue;
            try {
                await link.storage("POST", `object/${BUCKET}/${cover.name}`, { bytes: await fsp.readFile(cover.file), type: cover.mime });
            } catch (err) {
                if (already(err)) continue;
                if (stops(err)) throw err;
                failed.add(cover.name);
                once(`cover:${cover.name}`, `[gerar] capa não enviada: ${err.status || ""} ${err.message}`);
            }
        }
        return failed;
    }
    // No internet, or this computer out: nothing else would go either.
    const stops = (err) => err.code === "offline" || err.code === "needs";

    // The covers no item uses. Never what stops a publication.
    async function sweep() {
        try {
            const names = listOf(await link.rpc("list_unused_keryx_covers", {})).map((x) => (typeof x === "string" ? x : x && x.list_unused_keryx_covers)).filter(Boolean);
            if (names.length) await link.storage("DELETE", `object/${BUCKET}`, { json: { prefixes: names } });
        } catch (err) {
            if (!stops(err)) once("sweep", `[gerar] capas sem uso: ${err.status || ""} ${err.pg || ""} ${err.message}`);
        }
    }

    // The items, then the ids that stay. -> whether the GERAR saved them all.
    async function put(items) {
        let whole = true;
        for (let i = 0; i < items.length; i += PAGE) {
            const page = items.slice(i, i + PAGE);
            const saved = await link.rpc("upsert_keryx_library", { _items: page });
            if (typeof saved === "number" && saved < page.length) whole = false;
        }
        if (items.length) await link.rpc("prune_keryx_library", { _keep: items.map((x) => x.media_id) });
        return whole;
    }

    async function send() {
        const device = cfg().device && cfg().device.id;
        const { syncedToMarks } = await loadMarks();
        const media = rowsOf("Media");
        const last = cfg().library;
        const published = (sig) => Boolean(last) && last.sig === sig;
        const keep = (items, sig) => {
            const c = cfg();
            if (c.device && c.device.id === device) settings.keep(KEY, { ...c, library: { count: items.length, at: new Date(now()).toISOString(), sig } });
            if (link.changed) link.changed();
        };

        const full = await withCovers(libraryIndex(media, lyricNames(rowsOf("Song"), syncedToMarks)), new Map(media.filter((m) => m && m.id).map((m) => [String(m.id).slice(0, 160), m])));
        // Looked for again: by the time it is here nothing else may change.
        if (full.missing) scheduleRetry();
        const sig = signature(full.items);
        if (published(sig)) return false;

        if (!(await knowsCovers())) {
            // As before, and asked again: the migration may arrive with
            // nothing changing here.
            scheduleRetry();
            const items = libraryIndex(media);
            const old = signature(items);
            if (published(old)) return false;
            await put(items);
            keep(items, old);
            return true;
        }

        const failed = await upload(full.files);
        const items = failed.size ? full.items.map((item) => { if (!failed.has(item.cover_path)) return item; const { cover_path, ...rest } = item; void cover_path; return rest; }) : full.items;
        const whole = await put(items);
        if (failed.size || !whole) scheduleRetry();
        else keep(items, sig);
        await sweep();
        return true;
    }

    // One publication at a time; a call while one runs waits for it, and what
    // changed meanwhile goes right after (the same index again is not sent).
    function publish() {
        if (!wanted()) return Promise.resolve(false);
        if (running) { again = true; return running; }
        running = send()
            .catch((err) => {
                if (err && err.pg === "42501") link.refused("revoked");
                // The GERAR without C8 yet (no such function): said once.
                else if (missingRpc(err)) {
                    once("c8", "[gerar] biblioteca: o GERAR ainda não tem o C8 (upsert_keryx_library)");
                    // A migration may arrive while the KERYX keeps the same
                    // media signature. Retry without requiring the operator
                    // to edit the library, reconnect, or restart the app.
                    scheduleRetry();
                }
                else if (!(err && (err.code === "offline" || err.code === "needs"))) log(`[gerar] biblioteca: ${err && err.status ? err.status : ""} ${err && err.pg ? err.pg : ""} ${err && err.message}`);
                return false;
            })
            .finally(() => {
                running = null;
                if (again) { again = false; publish(); }
            });
        return running;
    }

    return {
        publish,
        // The Mídia or a song changed: publish once it stops changing for WAIT_MS.
        schedule() {
            if (timer) timers.clearTimeout(timer);
            timer = timers.setTimeout(() => { timer = null; publish(); }, WAIT_MS);
        },
        // Forget what was published (a new device starts its index over).
        reset() {
            const c = cfg();
            if (c.library) { const { library, ...rest } = c; void library; settings.keep(KEY, rest); }
        },
        stop() {
            if (timer) timers.clearTimeout(timer);
            if (retryTimer) timers.clearTimeout(retryTimer);
            timer = null;
            retryTimer = null;
            again = false;
        },
    };
}

module.exports = { createGerarLibrary, libraryItem, libraryIndex, lyricNames, coverType, PAGE, RETRY_MS, COVER_MAX };
