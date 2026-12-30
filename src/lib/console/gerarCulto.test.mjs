// The culto the Chat talks to (owner 2026-12-22): the cases of the GERAR's
// own src/lib/culto-ativo.test.ts, then what the Chat shows.
import test from "node:test";
import assert from "node:assert/strict";
import { cultoWindow, cultosNear, pickCulto, cultoWhen, chatView, messagePlace, placeWords, chatUnread, chatSeen } from "./gerarCulto.js";

const TZ = "Europe/Luxembourg"; // UTC+1 in winter, +2 in summer
const at = (iso) => Date.parse(iso);
const iso = (ms) => new Date(ms).toISOString();
// Sunday 20 December: 10:00 and 18:30 there.
const manha = { id: "m", title: "Culto de Domingo", date: "2026-12-20T09:00:00Z", start_time: "10:00:00", end_time: "12:00:00", status: "confirmed" };
const noite = { id: "n", title: "Culto de Celebração", date: "2026-12-20T17:30:00Z", start_time: "18:30:00", end_time: "20:30:00", status: "confirmed" };
const both = [noite, manha];

test("near from the midnight of the day before to 3 h after the end", () => {
    const w = cultoWindow(manha, TZ);
    assert.deepEqual([iso(w.from), iso(w.to)], ["2026-12-18T23:00:00.000Z", "2026-12-20T14:00:00.000Z"]);
    assert.equal(cultosNear([manha], w.from - 1, TZ).length, 0);
    assert.equal(cultosNear([manha], w.from, TZ).length, 1);
    assert.equal(cultosNear([manha], w.to - 1, TZ).length, 1);
    assert.equal(cultosNear([manha], w.to, TZ).length, 0);
});

test("no end: 3 h after it starts; no hour: to the end of its day; one that ends past midnight: the day after", () => {
    assert.equal(iso(cultoWindow({ ...manha, end_time: null }, TZ).to), "2026-12-20T12:00:00.000Z");
    assert.equal(iso(cultoWindow({ ...manha, date: "2026-12-19T23:00:00Z", start_time: null, end_time: null }, TZ).to), "2026-12-21T02:00:00.000Z");
    const vigilia = { ...manha, date: "2026-12-20T21:00:00Z", start_time: "22:00", end_time: "01:00" };
    assert.equal(iso(cultoWindow(vigilia, TZ).to), "2026-12-21T03:00:00.000Z");
    assert.equal(cultoWindow({ ...manha, date: null }, TZ), null);
});

test("the nights the clocks change keep the church's hours", () => {
    // 28 March 2027: +1 -> +2 at 02:00 there; 25 October 2026: +2 -> +1.
    const marco = { ...manha, date: "2027-03-28T08:00:00Z" };
    assert.deepEqual([iso(cultoWindow(marco, TZ).from), iso(cultoWindow(marco, TZ).to)], ["2027-03-26T23:00:00.000Z", "2027-03-28T13:00:00.000Z"]);
    const outubro = { ...manha, date: "2026-10-25T09:00:00Z" };
    assert.deepEqual([iso(cultoWindow(outubro, TZ).from), iso(cultoWindow(outubro, TZ).to)], ["2026-10-23T22:00:00.000Z", "2026-10-25T14:00:00.000Z"]);
});

test("two in a day: the earliest until it is over, then the next", () => {
    assert.equal(pickCulto(both, at("2026-12-20T08:00:00Z"), TZ).culto.id, "m");
    assert.equal(pickCulto(both, at("2026-12-20T13:59:00Z"), TZ).culto.id, "m");
    assert.equal(pickCulto(both, at("2026-12-20T14:00:00Z"), TZ).culto.id, "n");
    assert.deepEqual(pickCulto(both, at("2026-12-20T08:00:00Z"), TZ).near.map((e) => e.id), ["m", "n"]);
});

test("today's wins over the tail of last night's; past midnight, with none today, the tail stays", () => {
    const sabado = { ...noite, id: "s", date: "2026-12-19T20:00:00Z", start_time: "21:00", end_time: "23:30" };
    assert.equal(pickCulto([sabado, manha], at("2026-12-19T23:30:00Z"), TZ).culto.id, "m");
    assert.equal(pickCulto([sabado], at("2026-12-19T23:30:00Z"), TZ).culto.id, "s");
});

test("a draft, one being planned or a cancelled one is never chosen; none near is none", () => {
    for (const status of ["draft", "planning", "cancelled"]) assert.equal(pickCulto([{ ...manha, status }], at("2026-12-20T08:00:00Z"), TZ).culto, null, status);
    assert.equal(pickCulto(both, at("2026-12-15T08:00:00Z"), TZ).culto, null);
    assert.equal(pickCulto(undefined, at("2026-12-15T08:00:00Z"), TZ).culto, null);
});

test("Trocar holds until the one chosen is over, then the KERYX chooses again", () => {
    const seg = { ...noite, id: "g", date: "2026-12-21T19:00:00Z", start_time: "20:00", end_time: "21:00" };
    assert.equal(pickCulto([...both, seg], at("2026-12-20T08:00:00Z"), TZ, "n").culto.id, "n");
    assert.equal(pickCulto([...both, seg], at("2026-12-20T22:29:00Z"), TZ, "n").culto.id, "n");
    assert.equal(pickCulto([...both, seg], at("2026-12-20T22:30:00Z"), TZ, "n").culto.id, "g");
    assert.equal(pickCulto(both, at("2026-12-20T08:00:00Z"), TZ, "gone").culto.id, "m");
});

test("when, in words; only the day when the hour is not known", () => {
    const now = at("2026-12-20T08:00:00Z");
    assert.equal(cultoWhen(manha, now, TZ), "hoje, 10:00");
    assert.equal(cultoWhen({ ...manha, start_time: null }, now, TZ), "hoje");
    assert.equal(cultoWhen(manha, at("2026-12-19T08:00:00Z"), TZ), "amanhã, 10:00");
    assert.equal(cultoWhen(manha, at("2026-12-21T08:00:00Z"), TZ), "ontem, 10:00");
    assert.equal(cultoWhen(manha, at("2026-12-16T08:00:00Z"), TZ), "Dom, 20 de dez, 10:00");
});

const NOW = at("2026-12-20T08:00:00Z");
const status = (extra = {}, cultos = {}) => ({ configured: true, state: "on", device: { id: "d", name: "PC" }, receive: true, error: null, cultos: { list: both, tz: TZ, chosen: null, skew: 0, ...cultos }, ...extra });
const from = (id, event, sentAt, extra = {}) => ({ id, kind: "chat", source: "gerar", side: "team", sender: "Ana", gerar_event: { id: event.id, title: event.title, date: event.date }, sentAt, ...extra });
const phone = (id, sentAt = "2026-12-20T07:50:00Z") => ({ id, kind: "chat", source: "", side: "team", sender: "Léo", sentAt });
const rows = [from("1", manha, "2026-12-20T07:00:00Z"), from("2", noite, "2026-12-20T07:10:00Z")];

test("connected: the strip's culto, its messages alone, and where the message goes", () => {
    const v = chatView({ status: status(), rows, now: NOW });
    assert.deepEqual([v.link, v.culto.id, v.when, v.canSend, v.line, v.mixed], ["culto", "m", "hoje, 10:00", true, null, false]);
    assert.deepEqual(v.rows.map((r) => r.id), ["1"]);
    assert.equal(v.target.id, "m");
    assert.equal(v.near.length, 2);
    assert.deepEqual(chatView({ status: status({}, { chosen: "n" }), rows, now: NOW }).rows.map((r) => r.id), ["2"]);
});

test("the GERAR's clock decides, not a wrong one here", () => {
    assert.equal(chatView({ status: status({}, { skew: 6 * 3600000 }), now: NOW }).culto.id, "n");
});

test("none near: nowhere to write; not connected: read only; not read yet: it says it is looking", () => {
    const none = chatView({ status: status({}, { list: [] }), rows, now: NOW });
    assert.deepEqual([none.link, none.canWrite, none.canSend, none.rows.length, none.target], ["none", false, false, 0, null]);
    for (const st of [undefined, status({ state: "off", device: null }), status({ state: "needs" })]) {
        const v = chatView({ status: st, rows, now: NOW });
        assert.deepEqual([v.link, v.canWrite, v.rows.length], ["off", false, 2], "what the sync brought stays to be read");
        assert.equal(v.line.words, "Este computador não está ligado ao GERAR.");
        assert.equal(chatView({ status: st, rows: [], now: NOW }).line, null, "the empty state says it");
    }
    assert.equal(chatView({ status: status({ cultos: null }), now: NOW }).link, "wait");
    assert.equal(chatView({ status: null, now: NOW }).link, "load");
});

test("no internet: the text stays, the button waits; a start that has not tried yet is not that", () => {
    const words = "Sem internet. O texto fica guardado aqui até a conexão voltar.";
    for (const v of [chatView({ status: status(), online: false, now: NOW }), chatView({ status: status({ state: "offline", error: "unreachable" }), now: NOW })]) {
        assert.deepEqual([v.line.words, v.line.tone, v.canWrite, v.canSend], [words, "warn", true, false]);
    }
    const starting = chatView({ status: status({ state: "offline" }), now: NOW });
    assert.deepEqual([starting.line, starting.canSend], [null, true]);
});

// Until 2026-12-30 the worship team's phones wrote here over the Wi-Fi, with
// no culto of the GERAR. What they wrote is still read; nobody is there to
// answer, so it opens no field and no button.
test("an old message of the Equipe's phones is still read, and never opens the field", () => {
    const withPhone = [...rows, phone("p")];
    const on = chatView({ status: status(), rows: withPhone, now: NOW });
    assert.deepEqual([on.rows.map((r) => r.id), on.mixed, on.line], [["1", "p"], true, null]);
    const cases = [
        [{ status: status({}, { list: [] }) }, "none", "Nenhum culto perto. O chat manda para o culto de hoje ou para o próximo do GERAR. Quando houver um, você escreve aqui."],
        [{ status: undefined }, "off", "Este computador não está ligado ao GERAR."],
    ];
    for (const [args, link, words] of cases) {
        const v = chatView({ rows: withPhone, now: NOW, ...args });
        assert.deepEqual([v.link, v.line, v.canWrite, v.canSend, v.target], [link, { words, tone: "quiet" }, false, false, null], link);
        assert.ok(v.rows.some((r) => r.id === "p"));
    }
    const cut = chatView({ rows: withPhone, now: NOW, status: status(), online: false });
    assert.deepEqual([cut.canWrite, cut.canSend, cut.line.words], [true, false, "Sem internet. O texto fica guardado aqui até a conexão voltar."]);
});

// The shared Setlist lives for months: what the phones wrote in November came
// before the first message of every culto of the GERAR after it.
test("a message with no culto leaves the conversation a day after it was written, but where there is no culto to talk to", () => {
    const reply = { id: "o", kind: "chat", source: "", side: "operator", sender: "Operador", sentAt: "2026-11-01T10:00:00Z" };
    const old = [phone("p1", "2026-11-01T09:59:00Z"), reply, phone("p2", iso(NOW - 24 * 3600000)), phone("p3", "")];
    const today = phone("p4", iso(NOW - 24 * 3600000 + 1000));
    const all = [...old, today, ...rows];
    const on = chatView({ status: status(), rows: all, now: NOW });
    assert.deepEqual(on.rows.map((r) => r.id), ["p4", "1"]);
    assert.deepEqual(old.map((r) => messagePlace(r, on)), ["away", "away", "away", "away"], "no Ver, no dot");
    assert.equal(messagePlace(today, on), "here");
    assert.equal(chatUnread(old, on, { base: "", by: {} }).any, false);
    assert.equal(placeWords(old[0], on, NOW), "");
    // Once it is gone, the GERAR's wear no badge.
    assert.equal(chatView({ status: status(), rows: [...old, ...rows], now: NOW }).mixed, false);
    const none = chatView({ status: status({}, { list: [] }), rows: old, now: NOW });
    assert.deepEqual([none.rows, none.line], [[], null], "the empty state says there is no culto");
    // Not connected, everything stays to be read.
    assert.equal(chatView({ status: undefined, rows: all, now: NOW }).rows.length, all.length);
    assert.equal(chatView({ status: null, rows: all, now: NOW }).rows.length, all.length);
});

test("a message of another culto: its name in the toast; Ver only when it can be opened", () => {
    const v = chatView({ status: status(), rows, now: NOW });
    assert.deepEqual(rows.map((r) => messagePlace(r, v)), ["here", "other"]);
    assert.equal(placeWords(rows[1], v, NOW), " · Culto de Celebração");
    assert.equal(placeWords(rows[0], v, NOW), "");
    assert.equal(messagePlace(phone("p"), v), "here");
    const natal = { id: "x", title: "Culto de Natal", date: "2026-12-24T20:00:00Z" };
    assert.equal(messagePlace(from("9", natal, ""), v), "away");
    assert.equal(placeWords(from("9", natal, ""), v, NOW), " · Culto de Natal, 24/12 · aparece no Chat na véspera");
    assert.equal(placeWords(from("9", { ...natal, date: "2026-12-10T20:00:00Z" }, ""), v, NOW), " · Culto de Natal, 10/12");
});

test("the dots: reading one culto leaves the other's; one not near lights nothing", () => {
    const v = chatView({ status: status(), rows, now: NOW });
    const all = [...rows, from("9", { id: "x", title: "Natal", date: "2026-12-24T20:00:00Z" }, "2026-12-20T07:30:00Z")];
    assert.deepEqual(chatUnread(all, v, { base: "", by: {} }), { any: true, cultos: ["n"], count: 2, others: 1 });
    const seen = chatSeen(v, { base: "", by: {} });
    assert.deepEqual(seen, { base: "", by: { m: "2026-12-20T07:00:00Z" } });
    assert.deepEqual(chatUnread(all, v, seen), { any: true, cultos: ["n"], count: 1, others: 1 });
    assert.equal(chatSeen(v, seen), null, "nothing new: nothing written");
    const other = chatView({ status: status({}, { chosen: "n" }), rows, now: NOW });
    assert.deepEqual(chatUnread(all, other, chatSeen(other, seen)), { any: false, cultos: [], count: 0, others: 0 });
    assert.deepEqual(chatUnread(all, v, { base: "2026-12-20T07:15:00Z", by: {} }), { any: false, cultos: [], count: 0, others: 0 }, "the one mark of before still counts");
});
