// The files attached to a GERAR request (owner 2026-11-18, wave 4; the
// brief's item 6): listed in the GERAR's `attachments` (owner_type
// live_request, the private bucket service-attachments, which the device
// reads through its RLS), downloaded here one at a time to a temporary file,
// copied into the media folder by importMedia (the same door as every file),
// and handed to the console, which makes the Media row and ties the first
// video or audio to the pedido (useGerarImport). The card says "baixando…"
// meanwhile.
//
// Kept in settings.json "gerar".files ([{ requestId, done: [attachment ids],
// got: { id: the file already copied }, tries: { id: n }, failed }]): a
// download cut short (KERYX closed, no internet, a transfer that broke or
// went silent) is done again at the next pass, and a file the console did not
// answer for is only handed over again. Never twice the same attachment.

const fs = require("node:fs");
const fsp = require("node:fs/promises");
const path = require("node:path");
const { pipeline } = require("node:stream/promises");

const KEY = "gerar";
const MAX_BYTES = 1024 * 1024 * 1024; // 1 GB, as the .keryx package
const MAX_QUEUE = 100;
// A transfer with no byte for this long is over (the connection stalled).
const IDLE_MS = 60 * 1000;
// A file that breaks (or that the console cannot write) this many times is a
// failure: it never holds the queue, nor comes down for ever.
const MAX_TRIES = 5;
const enc = encodeURIComponent;
// What the Mídia takes (a video, an audio, a picture, a PDF); any other
// attachment stays in the GERAR (src/lib/console/gerarImport.js gerarMediaType).
const MEDIA_EXT = /\.(mp4|mov|m4v|webm|mkv|mp3|m4a|wav|ogg|aac|flac|jpe?g|png|webp|gif|pdf)$/i;
// A storage path, each segment encoded, its slashes kept.
const storagePath = (p) => String(p || "").split("/").map(enc).join("/");

function createGerarFiles({ link, settings, config, deliver, importFile, tmpDir, failedBefore = null, fetchImpl = globalThis.fetch, log = console.warn, timers = { setTimeout, clearTimeout } }) {
    let running = null;

    const cfg = () => {
        const c = settings.get(KEY, null);
        return c && typeof c === "object" ? c : {};
    };
    const list = () => (Array.isArray(cfg().files) ? cfg().files : []);
    const save = (next) => {
        const c = cfg();
        if (!c.device) return;
        settings.set(KEY, { ...c, files: next.slice(-MAX_QUEUE) });
    };
    const update = (requestId, fn) => save(list().map((e) => (e.requestId === requestId ? fn(e) : e)));
    const remove = (requestId) => save(list().filter((e) => e.requestId !== requestId));

    // Say the pedido's file state on its card ("downloading" | "failed" | "").
    const tell = (requestId, state) => deliver({ items: [{ type: "fileState", requestId, state }] }).catch(() => null);

    // offline = the GERAR cannot be reached (the queue stops); again = this
    // file broke (tried again later, the queue goes on).
    const offline = () => Object.assign(new Error("O GERAR não respondeu."), { code: "offline" });
    const broke = () => Object.assign(new Error("O arquivo parou no meio do caminho."), { code: "again" });
    // What `work` answers, or `late` when it says nothing for IDLE_MS.
    const within = (work, late) => new Promise((resolve, reject) => {
        const t = timers.setTimeout(() => reject(late()), IDLE_MS);
        work.then(resolve, () => reject(late())).finally(() => timers.clearTimeout(t));
    });
    // The body piece by piece: an error here is the network's; one of the
    // disk comes from the file being written, and is a failure.
    async function* pieces(body) {
        const reader = body.getReader();
        try {
            for (;;) {
                const { done, value } = await within(reader.read(), broke);
                if (done) return;
                yield value;
            }
        } finally {
            reader.cancel().catch(() => {});
        }
    }

    async function download(att) {
        const token = await link.token();
        const url = `${config.url}/storage/v1/object/authenticated/${enc(att.bucket_id || "service-attachments")}/${storagePath(att.storage_path)}`;
        const ctrl = new AbortController();
        const res = await within(fetchImpl(url, { headers: { apikey: config.anonKey, Authorization: `Bearer ${token}` }, signal: ctrl.signal }), offline)
            .catch((err) => { ctrl.abort(); throw err; });
        if (res.status === 401 || res.status === 403) throw Object.assign(new Error("O GERAR recusou o arquivo."), { status: res.status, code: "refused" });
        if (res.status === 404 || res.status === 400) throw Object.assign(new Error("O arquivo não está mais no GERAR."), { status: res.status, code: "gone" });
        if (res.status !== 200 || !res.body) throw Object.assign(new Error("O GERAR não respondeu."), { status: res.status, code: "offline" });
        const declared = Number(res.headers && res.headers.get && res.headers.get("content-length")) || 0;
        if (declared > MAX_BYTES) throw Object.assign(new Error("O arquivo passa de 1 GB."), { code: "big" });
        await fsp.mkdir(tmpDir, { recursive: true });
        const tmp = path.join(tmpDir, `${att.id}.part`);
        try {
            await pipeline(pieces(res.body), fs.createWriteStream(tmp));
            const name = att.file_name || path.basename(att.storage_path || "arquivo");
            // importMedia answers { data: { fileName } } | { error }.
            const out = await importFile({ sourcePath: tmp, name });
            const fileName = out && !out.error && out.data && out.data.fileName;
            if (!fileName) throw Object.assign(new Error((out && out.error && out.error.message) || "O arquivo não foi salvo."), { code: "import" });
            const size = (await fsp.stat(tmp).catch(() => null))?.size || declared || 0;
            return { fileName, name, size };
        } finally {
            await fsp.rm(tmp, { force: true }).catch(() => {});
        }
    }

    // KERYX 0.2.33 to 0.2.38 took every copy for a failure, so no attachment
    // ever came and the queue forgot it: the requests THIS computer brought
    // (its links in the GERAR) whose card says "arquivo não veio", or still
    // "baixando…" (failedBefore: their GERAR ids), go through the queue again,
    // once (`filesAgain`).
    async function again() {
        if (!failedBefore || !cfg().device || cfg().filesAgain) return;
        try {
            const ids = [...new Set(failedBefore() || [])].slice(-MAX_QUEUE);
            const rows = ids.length ? await link.rest("GET", `keryx_request_links?select=request_id&device_id=eq.${enc(cfg().device.id)}&request_id=in.(${ids.map(enc).join(",")})`) : [];
            const mine = new Set((Array.isArray(rows) ? rows : []).map((r) => r && r.request_id));
            for (const id of ids) if (mine.has(id)) queue(id);
        } catch (err) {
            // No answer, or this device out: the next pass asks again. Anything
            // else never holds the files that come now.
            if (err.code === "offline" || err.code === "needs" || err.pg === "42501") throw err;
            log(`[gerar] anexos de antes: ${err.message}`);
        }
        if (cfg().device) settings.set(KEY, { ...cfg(), filesAgain: true });
    }

    // One request's files. true = the queue goes on; false = nobody is there
    // (the GERAR, or the console): it stops, and starts here at the next pass.
    async function one({ requestId }) {
        const now = () => list().find((e) => e.requestId === requestId) || {};
        const note = (key, id, value) => update(requestId, (e) => ({ ...e, [key]: { ...e[key], [id]: value } }));
        const atts = await link.rest("GET", `attachments?select=id,file_name,storage_path,bucket_id,kind&owner_type=eq.live_request&owner_id=eq.${enc(requestId)}&order=created_at.asc`);
        const todo = (Array.isArray(atts) ? atts : []).filter((a) => a && a.id && a.storage_path && MEDIA_EXT.test(a.file_name || a.storage_path) && !(now().done || []).includes(a.id));
        if (todo.length) {
            await tell(requestId, "downloading");
            update(requestId, (e) => ({ ...e, told: true }));
        }
        let waits = false;
        for (const att of todo) {
            let failure = null;
            let file = (now().got || {})[att.id];
            try {
                if (!file) {
                    file = await download(att);
                    note("got", att.id, file);
                }
                const res = await deliver({ items: [{ type: "file", requestId, attachmentId: att.id, ...file }] }).catch(() => null);
                // Closed, or no answer in time: kept, handed over again.
                if (!res || (res.error && res.error !== "refused")) return false;
                if (res.error) throw Object.assign(new Error("O console não guardou o arquivo."), { code: "again" });
            } catch (err) {
                if (err.code === "offline") return false;
                if (err.code === "needs" || err.pg === "42501") throw err;
                failure = err;
            }
            if (failure) {
                const tries = ((now().tries || {})[att.id] || 0) + 1;
                if (failure.code === "again" && tries < MAX_TRIES) {
                    note("tries", att.id, tries);
                    waits = true;
                    continue;
                }
                log(`[gerar] anexo ${att.id}: ${failure.message}`);
                update(requestId, (e) => ({ ...e, failed: true }));
            }
            update(requestId, (e) => ({ ...e, done: [...(e.done || []), att.id] }));
        }
        if (waits) return true;
        // The card's last word: with no answer it is said again at the next pass.
        if (todo.length || now().told || (now().done || []).length) {
            const said = await tell(requestId, now().failed ? "failed" : "");
            if (!said || (said.error && said.error !== "refused")) return false;
        }
        remove(requestId);
        return true;
    }

    // A request this computer brought: its files come down next.
    function queue(requestId) {
        if (!requestId || list().some((e) => e.requestId === requestId)) return;
        save([...list(), { requestId: String(requestId), done: [] }]);
    }

    return {
        queue,
        // One pass over the queue, one file at a time; stops when the GERAR
        // cannot be reached.
        run() {
            if (running) return running;
            running = (async () => {
                await again();
                for (const entry of list()) {
                    const ok = await one(entry);
                    if (!ok) return;
                }
            })().finally(() => { running = null; });
            return running;
        },
        // Desconectar…: the queue goes with the session, so no card is left
        // saying "baixando…" (a file on its way still arrives, and says so).
        leaving() { for (const e of list()) if (e.told) tell(e.requestId, "failed"); },
        pending: () => list().length,
    };
}

module.exports = { createGerarFiles, MAX_BYTES, IDLE_MS, MAX_TRIES };
