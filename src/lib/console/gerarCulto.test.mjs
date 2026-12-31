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

// As the GERAR's Mesa (cultosNaJanela): who is on the team of a culto not
// published yet writes in it there, and the desk has to see it.
test("only a cancelled one is never chosen: a draft or one being planned is, as in the GERAR's Mesa; none near is none", () => {
    const now = at("2026-12-20T08:00:00Z");
    for (const status of ["draft", "planning", "published", "finished", null]) assert.equal(pickCulto([{ ...manha, status }], now, TZ).culto?.id, "m", String(status));
    assert.deepEqual(pickCulto([{ ...manha, status: "cancelled" }, noite], now, TZ).near.map((e) => e.id), ["n"]);
    assert.equal(pickCulto([{ ...manha, status: "cancelled" }], now, TZ).culto, null);
    assert.equal(pickCulto(both, at("2026-12-15T08:00:00Z"), TZ).culto, null);
    assert.equal(pickCulto(undefined, at("2026-12-15T08:00:00Z"), TZ).culto, null);
});

// The Mesa chooses among the cultos that person may open, so one the
// administrator hid, or with nobody on its team, is on no phone. The device may
// open them all: it takes one not published yet only where no published one is.
test("one not published yet never takes the strip from the published one of the day; it waits in Trocar", () => {
    const cedo = { id: "d", title: "Reunião de líderes", date: "2026-12-20T07:00:00Z", start_time: "08:00:00", end_time: "09:00:00", status: "draft" };
    const semHora = { ...cedo, id: "h", date: "2026-12-19T23:00:00Z", start_time: null, end_time: null, status: "planning" };
    // The day before, that morning, during it.
    for (const now of ["2026-12-19T08:00:00Z", "2026-12-20T06:30:00Z", "2026-12-20T09:30:00Z"]) {
        const { culto, near } = pickCulto([cedo, semHora, manha], at(now), TZ);
        assert.equal(culto.id, "m", now);
        assert.deepEqual(near.map((e) => e.id), ["h", "d", "m"], "still seen and opened");
    }
    assert.equal(pickCulto([cedo, manha], at("2026-12-20T06:30:00Z"), TZ, "d").culto.id, "d", "Trocar and Ver open it");
});

// Tomorrow's team reads tomorrow's culto; a draft of today may have nobody.
test("the day before a published culto, a draft of today does not take the strip: it is chosen by itself only with none published near", () => {
    const hoje = { ...manha, id: "d", title: "Reunião de jovens", status: "draft" };
    const semHora = { ...hoje, id: "h", date: "2026-12-19T23:00:00Z", start_time: null, end_time: null, status: "planning" };
    const amanha = { ...noite, id: "a", date: "2026-12-21T17:30:00Z" };
    for (const now of ["2026-12-20T00:30:00Z", "2026-12-20T09:30:00Z", "2026-12-20T13:00:00Z"]) {
        const { culto, near } = pickCulto([hoje, semHora, amanha], at(now), TZ);
        assert.equal(culto.id, "a", now);
        assert.deepEqual(near.map((e) => e.id), ["h", "d", "a"]);
        assert.equal(pickCulto([hoje, amanha], at(now), TZ, "d").culto.id, "d", "Trocar and Ver open it");
        assert.equal(pickCulto([hoje], at(now), TZ).culto.id, "d", "alone");
    }
    assert.equal(pickCulto([hoje], at("2026-12-19T08:00:00Z"), TZ).culto.id, "d", "the day before too");
    // Its team's message is seen, opened and answered all the same.
    const row = from("1", hoje, "2026-12-20T07:30:00Z");
    const v = chatView({ status: status({}, { list: [hoje, amanha] }), rows: [row], now: NOW });
    assert.deepEqual([v.target.id, messagePlace(row, v), placeWords(row, v, NOW), chatUnread([row], v, { base: "", by: {} }).cultos], ["a", "other", " · Reunião de jovens", ["d"]]);
    const open = chatView({ status: status({}, { list: [hoje, amanha], chosen: "d" }), rows: [row], now: NOW });
    assert.deepEqual([open.rows, open.canSend, open.target.id], [[row], true, "d"]);
});

test("with a published one near, those not published yet change nothing: the choice is the Mesa's, among the published", () => {
    const list = [];
    for (const [d, day] of ["2026-12-18", "2026-12-19", "2026-12-20", "2026-12-21"].entries()) {
        for (const [h, start, end] of [[8, "09:00", "10:30"], [18, "19:00", "21:00"], [21, "22:00", "00:30"]]) {
            for (const state of ["draft", "published", "planning", "confirmed"]) list.push({ id: `${d}-${h}-${state}`, title: state, date: `${day}T${String(h).padStart(2, "0")}:00:00Z`, start_time: start, end_time: end, status: state });
        }
    }
    // Three of them at a time, every 3 hours of three days.
    for (let set = 0; set < 48; set += 1) {
        const some = [0, 17, 35].map((n) => list[(set + n) % list.length]);
        const published = some.filter((e) => ["published", "confirmed"].includes(e.status));
        for (let now = at("2026-12-18T00:00:00Z"); now < at("2026-12-21T00:00:00Z"); now += 3 * 3600000) {
            const among = pickCulto(published, now, TZ).culto;
            if (among) assert.equal(pickCulto(some, now, TZ).culto.id, among.id, `${set} ${iso(now)}`);
        }
    }
});

test("past midnight in a published culto, one of the new day not published yet does not take its place", () => {
    const vigilia = { ...noite, id: "v", date: "2026-12-19T21:00:00Z", start_time: "22:00", end_time: "00:30" };
    const now = at("2026-12-19T23:15:00Z"); // 00:15 there
    assert.equal(pickCulto([vigilia, { ...manha, status: "draft" }], now, TZ).culto.id, "v");
    assert.equal(pickCulto([vigilia, manha], now, TZ).culto.id, "m", "a published one does, as in the Mesa");
    assert.equal(pickCulto([vigilia, { ...manha, status: "draft" }], at("2026-12-20T02:30:00Z"), TZ).culto.id, "m", "3 h after its end");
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
    assert.deepEqual([v.link, v.culto.id, v.when, v.canSend, v.line], ["culto", "m", "hoje, 10:00", true, null]);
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

test("a message of a culto not published yet is seen, opened and answered", () => {
    const draft = { ...manha, status: "draft" };
    const open = (v) => [v.culto.id, v.rows.map((r) => r.id), v.canSend, v.target.id];
    assert.deepEqual(open(chatView({ status: status({}, { list: [draft] }), rows, now: NOW })), ["m", ["1"], true, "m"]);
    // Beside a published one of the day: the toast names it with Ver, Trocar has its dot.
    const v = chatView({ status: status({}, { list: [draft, noite] }), rows, now: NOW });
    assert.deepEqual([v.culto.id, messagePlace(rows[0], v), placeWords(rows[0], v, NOW)], ["n", "other", " · Culto de Domingo"]);
    assert.deepEqual(chatUnread(rows, v, { base: "", by: {} }).cultos, ["m"]);
    assert.deepEqual(open(chatView({ status: status({}, { list: [draft, noite], chosen: "m" }), rows, now: NOW })), ["m", ["1"], true, "m"]);
});

// What the Equipe's phones wrote here over the Wi-Fi (until 2026-12-30), and
// the operator's answers to it, are of no culto of the GERAR. Nobody is there
// to read an answer, and the shared Setlist lives for months.
test("a message with no culto shows only on a computer not connected to the GERAR, and never opens the field", () => {
    const old = [phone("p1", "2026-11-01T09:59:00Z"), { id: "o", kind: "chat", source: "", side: "operator", sender: "Operador", sentAt: "2026-11-01T10:00:00Z" }, phone("p2")];
    const all = [...old, ...rows];
    const linked = [status(), status({ state: "offline" }), status({ state: "offline", error: "unreachable" }), status({}, { list: [] }), status({ cultos: null })];
    for (const st of linked) {
        const v = chatView({ status: st, rows: all, now: NOW });
        assert.ok(!v.rows.some((r) => old.includes(r)), `${st.state} ${v.link}`);
        assert.deepEqual(old.map((r) => messagePlace(r, v)), ["away", "away", "away"], "no Ver, no dot");
        assert.equal(chatUnread(old, v, { base: "", by: {} }).any, false);
        assert.equal(placeWords(old[0], v, NOW), "");
        assert.equal(v.canWrite, v.link === "culto");
    }
    const none = chatView({ status: status({}, { list: [] }), rows: old, now: NOW });
    assert.deepEqual([none.rows, none.line, none.canWrite, none.canSend, none.target], [[], null, false, false, null], "the empty state says there is no culto");
    // Not asked yet: said of neither side, so nothing blinks on a desk.
    assert.deepEqual(chatView({ status: null, rows: all, now: NOW }).rows.map((r) => r.id), ["1", "2"]);
    for (const st of [undefined, status({ state: "off", device: null }), status({ state: "needs" })]) {
        const v = chatView({ status: st, rows: all, now: NOW });
        assert.deepEqual([v.rows.length, v.canWrite, v.canSend, v.target, v.line], [all.length, false, false, null, { words: "Este computador não está ligado ao GERAR.", tone: "quiet" }]);
        assert.equal(messagePlace(old[0], v), "here");
        assert.equal(chatUnread(old, v, { base: "", by: {} }).count, 2, "shown here, so one nobody read lights the dot");
        assert.equal(chatUnread(old, v, chatSeen(v, { base: "", by: {} })).any, false);
    }
});

test("a message of another culto: its name in the toast; Ver only when it can be opened", () => {
    const v = chatView({ status: status(), rows, now: NOW });
    assert.deepEqual(rows.map((r) => messagePlace(r, v)), ["here", "other"]);
    assert.equal(placeWords(rows[1], v, NOW), " · Culto de Celebração");
    assert.equal(placeWords(rows[0], v, NOW), "");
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
