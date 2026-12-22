// The Edge Function that takes the reports (supabase/functions/relato), run
// here with a table, a bucket and an e-mail service in memory: Node takes the
// types off, and its two imports are answered below. Nothing goes out.
import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { registerHooks } from "node:module";
import { reportOutcome } from "./support.mjs";

registerHooks({
    resolve(spec, context, next) {
        if (spec.startsWith("jsr:")) return { url: "data:text/javascript,", shortCircuit: true };
        if (spec.startsWith("npm:@supabase/")) return { url: "data:text/javascript,export const createClient = () => globalThis.relatoFake;", shortCircuit: true };
        return next(spec, context);
    },
});

let handler = null;
const env = { SUPABASE_URL: "https://x", SUPABASE_SERVICE_ROLE_KEY: "k", RESEND_API_KEY: "r", REPORT_NOTIFY_TO: "dono@exemplo.com" };
globalThis.Deno = { env: { get: (k) => env[k] }, serve: (fn) => { handler = fn; } };
await import("../supabase/functions/relato/index.ts");

const HOUR = 3600 * 1000;
const PC = "3f6c2a10-1b2c-4d3e-8f90-1234567890ab";
// `rows` already in the table: [{ install_id, hoursAgo }].
function service(t, { rows = [], broken = false } = {}) {
    const table = rows.map((r) => ({ id: crypto.randomUUID(), install_id: r.install_id, received_at: Date.now() - (r.hoursAgo ?? 1) * HOUR }));
    const zips = [];
    const mails = [];
    globalThis.relatoFake = {
        from: () => ({
            select: () => {
                const tests = [];
                const found = () => table.filter((r) => tests.every((ok) => ok(r)));
                const q = {
                    eq: (k, v) => { tests.push((r) => r[k] === v); return q; },
                    gte: (k, v) => { tests.push((r) => r[k] >= Date.parse(v)); return q; },
                    maybeSingle: async () => ({ data: found()[0] || null }),
                    then: (done) => done(broken ? { count: null, error: { message: "" } } : { count: found().length, error: null }),
                };
                return q;
            },
            insert: async (row) => { table.push({ ...row, received_at: Date.now() }); return { error: null }; },
        }),
        storage: { from: () => ({ upload: async (name) => { zips.push(name); return { error: null }; } }) },
    };
    t.mock.method(globalThis, "fetch", async (_url, init) => { mails.push(JSON.parse(init.body)); return { ok: true }; });
    const post = async (report = {}) => {
        const form = new FormData();
        form.set("report", JSON.stringify({ id: crypto.randomUUID(), text: "O vídeo travou", install: PC, ...report }));
        form.set("diag", new File([new Uint8Array([0x50, 0x4b, 3, 4])], "diagnostico.zip"));
        const res = await handler(new Request("https://x/functions/v1/relato", { method: "POST", body: form }));
        const body = await res.json();
        return { status: res.status, body, app: reportOutcome(res.status, body).status };
    };
    return { post, table, zips, mails };
}
const many = (n, row = {}) => Array.from({ length: n }, () => ({ install_id: crypto.randomUUID(), ...row }));

test("relato: a church's report is saved with its zip, and the owner gets the e-mail", async (t) => {
    const s = service(t);
    const id = crypto.randomUUID();
    const r = await s.post({ id });
    assert.deepEqual([r.status, r.app, r.body.id], [200, "sent", id]);
    assert.deepEqual([s.table.length, s.table[0].diag_path, s.zips.length, s.mails.length], [1, `${id}.zip`, 1, 1]);
    // Sent again (the answer was lost): the same answer, and nothing twice.
    assert.equal((await s.post({ id })).status, 200);
    assert.deepEqual([s.table.length, s.mails.length], [1, 1]);
});

test("relato: no install id, or one that is not the app's, is refused before anything is kept (DEZ-085)", async (t) => {
    const s = service(t);
    for (const install of [undefined, "", "  ", 7, "qualquer"]) assert.equal((await s.post({ install })).status, 400);
    assert.deepEqual([s.table.length, s.zips.length, s.mails.length], [0, 0, 0]);
});

test("relato: a computer's own limit is a refusal, and of the last 24 hours alone", async (t) => {
    const s = service(t, { rows: many(9, { install_id: PC }).concat(many(5, { install_id: PC, hoursAgo: 25 })) });
    assert.equal((await s.post()).status, 200);
    const r = await s.post();
    assert.deepEqual([r.status, r.body.code, r.app], [429, "rate", "refused"]);
});

test("relato: a flood with made-up ids: the texts alone, one e-mail about it, then the app's reports wait in its queue (DEZ-085)", async (t) => {
    const s = service(t, { rows: many(29) });
    for (let i = 0; i < 4; i += 1) assert.equal((await s.post({ install: crypto.randomUUID() })).status, 200);
    assert.deepEqual([s.table.length, s.zips.length], [33, 1], "the 30th with its zip, the others only the text");
    assert.equal(s.table.at(-1).diag_path, null);
    assert.equal(s.mails.length, 2);
    assert.match(s.mails[1].subject, /muitos relatos/);

    const full = service(t, { rows: many(300) });
    const r = await full.post();
    assert.deepEqual([r.status, r.app], [503, "queued"], "never a refusal: a refused report is not tried again");
    assert.deepEqual([full.table.length, full.zips.length, full.mails.length], [300, 0, 0]);
});

test("relato: the table not answering keeps the report in the app's queue", async (t) => {
    t.mock.method(console, "error", () => {});
    const s = service(t, { broken: true });
    const r = await s.post();
    assert.deepEqual([r.app, s.table.length, s.zips.length], ["queued", 0, 0]);
});
