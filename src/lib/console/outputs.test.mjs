import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { BROWSER_MIN, netState, remember, forget, sameAnswer, outputHealth, rowStatus, netId, netName, localId, DROP_GRACE_MS, isPhone, screenClients, showsOn, byGroup, groupOf, outputsSummary, outputStatusText, openLocalKeys, closeAllQuestion, rowCompact, rowStatusText, rowShowsMeta, groupFolds, foldedGroupLine } from "./outputs.js";

test("Fechar todas as saídas: only the local windows that exist, and its question", () => {
    const rows = [
        { local: true, key: "/Projection", state: "connected" },
        { local: true, key: "/StageView", state: "reconnecting" },
        { local: true, key: "/LyricProjection", state: "closed" },
        { local: true, key: "/VideoProjection", state: "unused" },
        { local: false, id: "net:1", state: "connected" },
    ];
    assert.deepEqual(openLocalKeys(rows), ["/Projection", "/StageView"], "a screen waiting for its monitor is a window too; network screens never");
    assert.deepEqual(openLocalKeys(null), []);
    const two = closeAllQuestion(["Projeção", "Palco"]);
    assert.equal(two.title, "Fechar as 2 saídas?");
    assert.equal(two.ok, "Fechar todas");
    assert.equal(two.danger, true, "it opens on Cancelar: Enter answers no");
    assert.match(two.text, /^Projeção, Palco fecham:/);
    assert.equal(closeAllQuestion(["Projeção"]).title, "Fechar a saída?");
});

const proj = (open, missing = false) => ({ key: "/Projection", label: "Projeção", open, placement: { mode: "fullscreen", displayId: 2, missing } });
const stage = (open) => ({ key: "/StageView", label: "Palco", open, placement: { mode: "window", displayId: null, missing: false } });
const tv = { ip: "::ffff:192.168.0.24", screen: "/LyricProjection", label: "Letras", agent: "SmartTV", since: "a" };
const at = (h, m) => new Date(2026, 9, 9, h, m).getTime();

test("live with nothing open: amber, never a green zero", () => {
    const h = outputHealth({ outputs: [proj(false), stage(false)], seen: {} });
    assert.deepEqual(h.status, { label: "Nenhuma saída aberta", compact: "Nenhuma tela", state: "warn" });
    assert.deepEqual(h.onAir, { text: "em nenhuma tela", short: "nenhuma tela", warn: true, why: [], filtered: false });
    assert.equal(h.banner, null); // never opened this session: nothing dropped
    assert.equal(h.rows.find((r) => r.key === "/Projection").state, "unused");
});

test("everything there: the count, and what each one shows", () => {
    const seen = remember({}, { outputs: [proj(true)], clients: [tv] }, at(19, 0));
    const h = outputHealth({ outputs: [proj(true), stage(false)], seen, air: "Canto · 2/6" });
    assert.equal(h.status.label, "Saídas · 2 conectadas");
    assert.equal(h.status.compact, "2 telas", "what the top bar shows");
    assert.equal(h.status.state, "");
    assert.deepEqual(h.onAir, { text: "em 2 telas", short: "2 telas", warn: false, why: [], filtered: false });
    assert.equal(h.rows.find((r) => r.key === "/Projection").shows, "Canto · 2/6");
    assert.equal(h.rows.find((r) => !r.local).shows, "Canto · 2/6");
    assert.equal(h.rows.find((r) => !r.local).ip, "192.168.0.24");
});

test("a network screen that drops stays as Desconectada until it comes back", () => {
    let seen = remember({}, { outputs: [proj(true)], clients: [tv] }, at(19, 0));
    seen = remember(seen, { outputs: [proj(true)], clients: [] }, at(19, 42));
    seen = remember(seen, { outputs: [proj(true)], clients: [] }, at(19, 42) + DROP_GRACE_MS);
    const h = outputHealth({ outputs: [proj(true)], seen, air: "Canto" });
    const row = h.rows.find((r) => !r.local);
    assert.equal(row.state, "disconnected");
    assert.equal(h.status.label, "Saídas · 1 com problema");
    assert.equal(h.status.compact, "1 com problema");
    assert.equal(h.status.state, "warn");
    assert.deepEqual(h.onAir, { text: "em 1 de 2 telas", short: "1 de 2 telas", warn: true, why: [], filtered: false });
    assert.equal(h.banner.kind, "disconnected");
    assert.equal(h.banner.title, "Letras desconectada às 19:42");
    assert.equal(h.banner.sub, "Rede · 192.168.0.24 · a outra tela continua no ar");
    // It reconnects (a new "since", same address and page): connected again.
    seen = remember(seen, { outputs: [proj(true)], clients: [{ ...tv, since: "b" }] }, at(19, 43));
    assert.equal(outputHealth({ outputs: [proj(true)], seen }).problems, 0);
});

test("the drop time is kept, not moved by later polls", () => {
    let seen = remember({}, { clients: [tv] }, at(19, 0));
    seen = remember(seen, { clients: [] }, at(19, 42));
    seen = remember(seen, { clients: [] }, at(19, 42) + DROP_GRACE_MS);
    const again = remember(seen, { clients: [] }, at(19, 50));
    assert.equal(again, seen); // nothing changed: the same object, no re-render
    assert.equal(again[netId(tv)].droppedAt, at(19, 42), "when it was first missed");
});

test("a screen that misses a poll is still online: it drops only 10 s later", () => {
    let seen = remember({}, { outputs: [proj(true)], clients: [tv] }, at(19, 0));
    // The event stream retries in ~3 s: one poll without it is no drop.
    seen = remember(seen, { outputs: [proj(true)], clients: [] }, at(19, 42));
    assert.equal(seen[netId(tv)].droppedAt, null);
    assert.equal(seen[netId(tv)].missingAt, at(19, 42));
    let h = outputHealth({ outputs: [proj(true)], seen });
    assert.equal(h.problems, 0);
    assert.equal(h.banner, null, "no banner blinks");
    assert.equal(h.status.compact, "2 telas");
    // Back at the next poll: as if it never left.
    const back = remember(seen, { outputs: [proj(true)], clients: [{ ...tv, since: "b" }] }, at(19, 42) + 5000);
    assert.equal(back[netId(tv)].missingAt, null);
    assert.equal(outputHealth({ outputs: [proj(true)], seen: back }).problems, 0);
    // Still gone at 5 s: online; at 10 s: Desconectada, at the time it left.
    seen = remember(seen, { outputs: [proj(true)], clients: [] }, at(19, 42) + 5000);
    assert.equal(seen[netId(tv)].droppedAt, null);
    seen = remember(seen, { outputs: [proj(true)], clients: [] }, at(19, 42) + DROP_GRACE_MS);
    h = outputHealth({ outputs: [proj(true)], seen });
    assert.equal(h.rows.find((r) => !r.local).state, "disconnected");
    assert.equal(h.banner.title, "Letras desconectada às 19:42");
    // Its return is still seen at once.
    seen = remember(seen, { outputs: [proj(true)], clients: [{ ...tv, since: "c" }] }, at(19, 43));
    assert.equal(outputHealth({ outputs: [proj(true)], seen }).problems, 0);
});

test("a phone on /Remote is never a screen: no row, no count, no banner when it sleeps", () => {
    const phone = { ip: "::ffff:192.168.0.31", screen: "/Remote", role: "control", label: "Controle remoto", agent: "Android Mobile", since: "a" };
    const pulpit = { ...phone, ip: "::ffff:192.168.0.32", role: "pulpit" };
    assert.equal(isPhone(phone), true);
    assert.equal(isPhone(tv), false);
    assert.deepEqual(screenClients([tv, phone, pulpit]), [tv]);
    assert.deepEqual(screenClients(null), []);
    let seen = remember({}, { outputs: [proj(true)], clients: [tv, phone, pulpit] }, at(19, 0));
    assert.deepEqual(Object.keys(seen).sort(), [localId("/Projection"), netId(tv)].sort());
    let h = outputHealth({ outputs: [proj(true)], seen });
    assert.equal(h.status.compact, "2 telas", "the projector and the TV, not the phones");
    assert.equal(h.rows.length, 1 + 1);
    // The phone's browser goes to the background for a minute: nothing.
    seen = remember(seen, { outputs: [proj(true)], clients: [tv] }, at(19, 30));
    seen = remember(seen, { outputs: [proj(true)], clients: [tv] }, at(19, 31));
    h = outputHealth({ outputs: [proj(true)], seen });
    assert.equal(h.problems, 0);
    assert.equal(h.banner, null);
});

test("a poll that could not read the network judges no screen gone", () => {
    const seen = remember({}, { clients: [tv] }, at(19, 0));
    const after = remember(seen, { outputs: [proj(true)], clients: null }, at(19, 1));
    assert.equal(after[netId(tv)].droppedAt, null);
    assert.equal(after[localId("/Projection")].droppedAt, null);
});

test("an output window that closes is Fechada with Reabrir; it clears when reopened", () => {
    let seen = remember({}, { outputs: [proj(true)] }, at(19, 0));
    seen = remember(seen, { outputs: [proj(false)] }, at(19, 30));
    let h = outputHealth({ outputs: [proj(false)], seen });
    assert.equal(h.rows[0].state, "closed");
    assert.equal(h.banner.kind, "closed");
    assert.equal(h.banner.title, "Projeção fechada às 19:30");
    assert.deepEqual(h.onAir, { text: "em nenhuma tela", short: "nenhuma tela", warn: true, why: [], filtered: false });
    seen = remember(seen, { outputs: [proj(true)] }, at(19, 31));
    h = outputHealth({ outputs: [proj(true)], seen });
    assert.equal(h.rows[0].state, "connected");
    assert.equal(h.banner, null);
});

test("a renderer that died repeatedly is failed, not counted as an open output", () => {
    const failed = { ...proj(true), failure: { at: at(19, 30), reason: "crashed" } };
    const h = outputHealth({ outputs: [failed], seen: remember({}, { outputs: [failed] }, at(19, 0)) });
    assert.equal(h.rows[0].state, "failed");
    assert.equal(h.rows[0].shows, null);
    assert.equal(h.connected, 0);
    assert.equal(h.banner.kind, "failed");
    assert.equal(h.banner.title, "Projeção parou de responder");
    assert.equal(rowStatus(h.rows[0]).text, "Falhou");
});

test("closed on purpose: forgotten, no warning", () => {
    let seen = remember({}, { outputs: [proj(true)] }, at(19, 0));
    seen = forget(seen, localId("/Projection"));
    seen = remember(seen, { outputs: [proj(false)] }, at(19, 5));
    const h = outputHealth({ outputs: [proj(false)], seen });
    assert.equal(h.rows[0].state, "unused");
    assert.equal(h.banner, null);
    assert.equal(forget(seen, "nada"), seen);
});

test("the projector on the wrong monitor wins the banner", () => {
    let seen = remember({}, { outputs: [proj(true)], clients: [tv] }, at(19, 0));
    seen = remember(seen, { outputs: [proj(true, true)], clients: [] }, at(19, 10));
    seen = remember(seen, { outputs: [proj(true, true)], clients: [] }, at(19, 10) + DROP_GRACE_MS);
    const h = outputHealth({ outputs: [proj(true, true)], seen, tries: 3 });
    assert.equal(h.banner.kind, "reconnecting");
    assert.equal(h.banner.tries, 3);
    assert.equal(h.problems, 2);
});

// DEZ-282: Letras waiting for a TV that is off held the only banner, so the
// Projeção failing over it changed no word in the top bar.
const letras = (missing) => ({ key: "/LyricProjection", label: "Letras", open: true, placement: { mode: "fullscreen", displayId: 3, missing } });
test("the banner is the Projeção's before any other output's, whatever its problem and whichever came last", () => {
    const waiting = letras(true);
    const failed = { ...proj(true), failure: { at: at(19, 30), reason: "crashed" } };
    let h = outputHealth({ outputs: [waiting, failed], seen: remember({}, { outputs: [failed, waiting] }, at(19, 0)) });
    assert.deepEqual([h.banner.row.key, h.banner.kind, h.banner.more], ["/Projection", "failed", 1]);
    // Closed outside the console.
    let seen = remember({}, { outputs: [proj(true), waiting] }, at(19, 0));
    seen = remember(seen, { outputs: [proj(false), waiting] }, at(19, 20));
    h = outputHealth({ outputs: [proj(false), waiting], seen });
    assert.deepEqual([h.banner.row.key, h.banner.kind, h.banner.more], ["/Projection", "closed", 1]);
    // A TV of the hall that drops after it does not take its place.
    seen = remember({}, { outputs: [failed], clients: [tv] }, at(19, 0));
    seen = remember(seen, { outputs: [failed], clients: [] }, at(19, 42));
    seen = remember(seen, { outputs: [failed], clients: [] }, at(19, 42) + DROP_GRACE_MS);
    h = outputHealth({ outputs: [failed], seen });
    assert.deepEqual([h.banner.row.key, h.banner.kind, h.banner.more], ["/Projection", "failed", 1]);
});

test("after the Projeção: what failed or closed here, then what waits for its monitor, then the network's", () => {
    const video = (open) => ({ key: "/VideoProjection", label: "Vídeo", open, placement: { mode: "window", displayId: null, missing: false } });
    let seen = remember({}, { outputs: [letras(true), video(true)], clients: [{ ...tv, screen: "/Projection", label: "Projeção" }] }, at(19, 0));
    seen = remember(seen, { outputs: [letras(true), video(false)], clients: [] }, at(19, 10));
    seen = remember(seen, { outputs: [letras(true), video(false)], clients: [] }, at(19, 10) + DROP_GRACE_MS);
    let h = outputHealth({ outputs: [letras(true), video(false)], seen });
    assert.deepEqual([h.banner.row.key, h.banner.kind, h.banner.more], ["/VideoProjection", "closed", 2]);
    seen = forget(seen, localId("/VideoProjection"));
    h = outputHealth({ outputs: [letras(true), video(false)], seen, tries: 4 });
    assert.deepEqual([h.banner.row.key, h.banner.kind, h.banner.more], ["/LyricProjection", "reconnecting", 1], "a TV on the network showing the Projeção is no projector of this computer");
    h = outputHealth({ outputs: [letras(false), video(false)], seen });
    assert.equal(h.banner.kind, "disconnected");
});

test("Telas travadas: blue status unless something is wrong; the Programa still says where it is", () => {
    const seen = remember({}, { outputs: [proj(true)] }, at(19, 0));
    let h = outputHealth({ outputs: [proj(true)], seen, locked: true });
    assert.deepEqual(h.status, { label: "Telas travadas", compact: "Travadas", state: "rh" });
    assert.deepEqual(h.onAir, { text: "em 1 tela", short: "1 tela", warn: false, why: [], filtered: false });
    // A dropped output still wins: amber over blue.
    const dropped = remember(seen, { outputs: [proj(false)] }, at(19, 1));
    h = outputHealth({ outputs: [proj(false)], seen: dropped, locked: true });
    assert.equal(h.status.state, "warn");
    // Unlocked is the default.
    assert.equal(outputHealth({ outputs: [proj(true)], seen }).status.label, "Saídas · 1 conectada");
});

test("a removed output is no row, no count, no banner; its network screen still is", () => {
    // Palco removed while a TV on the network shows /StageView.
    const palcoTv = { ip: "::ffff:192.168.0.40", screen: "/StageView", label: "Palco", agent: "SmartTV", since: "a" };
    const seen = remember({}, { outputs: [proj(true)], clients: [palcoTv] }, at(19, 0));
    const h = outputHealth({ outputs: [proj(true), { ...stage(false), removed: true }], seen, air: "Canto" });
    assert.ok(!h.rows.some((r) => r.local && r.key === "/StageView"), "no local row");
    assert.equal(h.status.label, "Saídas · 2 conectadas", "the projector and the network TV");
    assert.equal(h.banner, null);
    assert.equal(h.rows.find((r) => !r.local).screen, "/StageView", "the network screen stays");
    // Even one that was open and dropped: removed wins, no Fechada nag.
    let dropped = remember({}, { outputs: [stage(true)] }, at(19, 0));
    dropped = remember(dropped, { outputs: [stage(false)] }, at(19, 30));
    assert.equal(outputHealth({ outputs: [{ ...stage(false), removed: true }], seen: dropped }).banner, null);
});

test("the Saídas popover's short rows: the state said once (J1 = A)", () => {
    const local = (state, extra = {}) => ({ local: true, key: "/StageView", name: "Palco", state, meta: "Janela", ...extra });
    const st = (r) => rowStatus(r);
    // Closed with nothing to tell: one line.
    assert.equal(rowCompact(local("unused"), st(local("unused"))), true);
    // Closed after a drop, failed, open or a network screen: the full row.
    const dropped = local("closed", { droppedAt: Date.now() });
    assert.equal(rowCompact(dropped, st(dropped)), false);
    assert.equal(rowCompact(local("failed", { failure: { at: Date.now() } }), st(local("failed", { failure: { at: Date.now() } }))), false);
    assert.equal(rowCompact(local("connected"), st(local("connected"))), false);
    assert.equal(rowCompact({ local: false, state: "connected" }, rowStatus({ local: false, state: "connected" })), false);
    // Open: where it is instead of "Aberta", and no meta line saying it again.
    const open = local("connected", { meta: "Tela 2" });
    assert.equal(rowStatusText(open, st(open)), "Tela 2");
    assert.equal(rowShowsMeta(open, st(open)), false);
    assert.equal(rowStatusText(open, rowStatus(open, { locked: true })), "Aberta · travada", "locked keeps its words");
    assert.equal(rowShowsMeta(open, rowStatus(open, { locked: true })), true);
    // A group all short folds, never the Público.
    const palco = [local("unused"), local("unused", { key: "/PastorView", name: "Pastor" })];
    assert.equal(groupFolds("palco", palco, st), true);
    assert.equal(groupFolds("publico", palco, st), false);
    assert.equal(groupFolds("palco", [local("unused"), open], st), false);
    assert.equal(groupFolds("palco", [], st), false);
    assert.equal(foldedGroupLine(palco), "2 fechadas");
    assert.equal(foldedGroupLine([palco[0]]), "1 fechada");
});

test("rowStatus: one switch and one text per row", () => {
    const local = (state, droppedAt = null) => ({ local: true, state, droppedAt });
    assert.deepEqual(rowStatus(local("connected")), { switchOn: true, text: "Aberta", tone: "ok", hint: null });
    assert.deepEqual(rowStatus(local("connected"), { locked: true }), { switchOn: true, text: "Aberta · travada", tone: "rh", hint: null });
    assert.deepEqual(rowStatus(local("reconnecting")), { switchOn: true, text: "Tela desligada", tone: "warn", hint: "volta sozinha quando ela ligar" });
    assert.deepEqual(rowStatus(local("unused")), { switchOn: false, text: "Fechada", tone: "off", hint: null });
    const closed = rowStatus(local("closed", at(19, 42)));
    assert.equal(closed.switchOn, false);
    assert.equal(closed.text, "Fechada");
    assert.equal(closed.hint, "caiu às 19:42");
    // Network rows have no switch.
    assert.equal(rowStatus({ local: false, state: "connected" }).switchOn, null);
    const off = rowStatus({ local: false, state: "disconnected", droppedAt: at(19, 42) });
    assert.equal(off.text, "Desconectada às 19:42");
    assert.equal(off.tone, "warn");
});

test("a network screen on a browser below the minimum: connected, said in orange, never a banner (DEZ-450, mark 12)", () => {
    const palco = (old, extra) => ({ ip: "::ffff:192.168.0.40", screen: "/StageView", label: "Palco", agent: "SmartTV", since: "a", ...(old ? { old } : {}), ...extra });
    const health = (clients) => outputHealth({ outputs: [proj(true)], seen: remember({}, { outputs: [proj(true)], clients }, at(19, 0)), air: "Canto" });
    const row = (h) => h.rows.find((r) => !r.local);
    for (const old of [1, 2]) {
        const h = health([palco(old)]);
        const st = rowStatus(row(h));
        assert.deepEqual([st.switchOn, st.text, st.tone], [null, "Conectada · navegador antigo", "warn"]);
        assert.ok(st.hint.includes(BROWSER_MIN), st.hint);
        assert.equal(rowStatus(row(h), { locked: true }).tone, "warn", "the lock does not hide it");
        assert.deepEqual([h.status.compact, h.banner, h.problems], ["2 telas", null, 0], "nothing dropped");
        // The one that only draws a few tints plain shows the item; the one
        // behind the notice shows nothing of it.
        assert.equal(h.onAir.short, old === 1 ? "2 telas" : "1 tela");
        assert.equal(row(h).shows, old === 1 ? "atual, próximo e relógio" : null);
    }
    // Another output closes: only the screens that show something "go on air".
    const closed = (old) => {
        const seen = remember({}, { outputs: [proj(true)], clients: [palco(old)] }, at(19, 0));
        return outputHealth({ outputs: [proj(false)], seen: remember(seen, { outputs: [proj(false)], clients: [palco(old)] }, at(19, 5)), air: "Canto" }).banner.sub;
    };
    assert.equal(closed(1), "Reabrir mostra de novo o que está no ar · a outra tela continua no ar");
    assert.equal(closed(2), "Reabrir mostra de novo o que está no ar");
    const fine = health([palco(0)]);
    assert.deepEqual(rowStatus(row(fine)), { switchOn: null, text: "Conectada", tone: "ok", hint: null });
    // The browser was changed on the same TV: the row follows.
    const seen = remember({}, { clients: [palco(2)] }, at(19, 0));
    assert.equal(rowStatus(row(outputHealth({ seen: remember(seen, { clients: [palco(0)] }, at(19, 1)) }))).tone, "ok");
});

test("Telas na rede's row: its state, its page when the title is its name, its address", () => {
    const since = new Date(2026, 9, 9, 18, 55).toISOString();
    const tvs = [
        { ip: "192.168.0.40", screen: "/StageView", label: "Palco", since, screenId: "tvdopalco0001", name: "TV do palco", old: 2 },
        { ip: "192.168.0.41", screen: "/StageView", label: "Palco", since, screenId: "tablet00000001", name: "" },
        { ip: "192.168.0.42", screen: "/LyricProjection", label: "Letras", since },
        { ip: "192.168.0.43", screen: "", label: "", since },
        // Its page throws while drawing (screenGuard.js): never "Conectada", in
        // green, beside Saídas' "Falhou"; also on a browser below the minimum.
        { ip: "192.168.0.44", screen: "/StageView", label: "Palco", since, screenId: "tvdopalco0002", name: "TV da galeria", failed: true },
        { ip: "192.168.0.45", screen: "/StageView", label: "Palco", since, failed: true, old: 1 },
    ];
    const min = "O mínimo é Chrome 111 ou Safari 16.4.", broken = "A página parou de desenhar; ela tenta de novo sozinha.";
    assert.deepEqual(tvs.map(netState), [
        { warn: true, hint: `Não mostra a projeção. ${min}`, text: "Conectada · navegador antigo", rest: "192.168.0.40 · desde 18:55" },
        { warn: false, hint: null, text: "Conectada · Palco", rest: "192.168.0.41 · ainda sem nome · desde 18:55" },
        { warn: false, hint: null, text: "Conectada", rest: "192.168.0.42 · desde 18:55" },
        { warn: false, hint: null, text: "Conectada", rest: "192.168.0.43 · desde 18:55" },
        { warn: true, hint: broken, text: "Falhou", rest: "192.168.0.44 · desde 18:55" },
        { warn: true, hint: broken, text: "Falhou", rest: "192.168.0.45 · desde 18:55" },
    ]);
    // The two places never say a different thing of one screen.
    for (const cl of tvs) {
        const [row] = outputHealth({ seen: remember({}, { clients: [cl] }, at(19, 0)) }).rows;
        assert.deepEqual([rowStatus(row).tone === "warn", rowStatus(row).hint], [netState(cl).warn, netState(cl).hint], cl.ip);
        assert.ok(netState(cl).text.startsWith(rowStatus(row).text), cl.ip);
    }
});

test("the oldest browser the documents name is the one the console says (DEZ-456)", () => {
    for (const file of ["docs/requisitos.md", "docs/checklist-pc-igreja.md", "docs/desktop-architecture.md", "README.md"]) {
        const text = readFileSync(new URL(`../../../${file}`, import.meta.url), "utf8");
        for (const browser of BROWSER_MIN.split(" ou ")) assert.ok(text.includes(browser), `${file}: ${browser}`);
    }
});

test("what a page shows", () => {
    assert.equal(showsOn("/Projection", "Tela preta"), "Tela preta");
    assert.equal(showsOn("/StageView", "x"), "atual, próximo e relógio");
    assert.equal(showsOn("/VideoProjection", "x"), "Só os vídeos enviados");
    assert.equal(showsOn("/Desconhecida", ""), "nada");
});

test("outputs group by what they are for: Público, Palco, Transmissão", () => {
    const stream = { ...tv, ip: "::ffff:192.168.0.30", screen: "/StreamView", label: "Transmissão", agent: "OBS" };
    const seen = remember({}, { outputs: [proj(true), stage(true)], clients: [tv, stream] }, at(19, 0));
    const h = outputHealth({ outputs: [proj(true), stage(true)], seen, air: "Canto" });
    const groups = byGroup(h.rows, (r) => (r.local ? r.key : r.screen));
    assert.deepEqual(groups.map((g) => [g.label, g.items.map((r) => r.name)]), [
        ["Público", ["Projeção", "Letras"]],
        ["Palco", ["Palco"]],
        ["Transmissão", ["Transmissão"]],
    ]);
    assert.equal(h.rows.find((r) => r.screen === "/StreamView").shows, "só o texto, em legenda");
    // Empty groups are left out; an unknown page counts as Público.
    assert.deepEqual(byGroup([{ p: "/Nova" }], (x) => x.p).map((g) => g.key), ["publico"]);
    assert.equal(groupOf("/PastorView"), "palco");
});

test("sameAnswer: a poll that finds the windows as they were changes nothing", () => {
    const answer = { displays: [{ id: 1, primary: true }, { id: 2 }], outputs: [proj(true), stage(false)] };
    // Every poll's answer is a new object from IPC, with the same content.
    const again = JSON.parse(JSON.stringify(answer));
    assert.notEqual(again, answer);
    assert.equal(sameAnswer(answer, again), true);
    assert.equal(sameAnswer(answer, answer), true);
    // A window opened or closed, a monitor gone, a name changed: each is new.
    assert.equal(sameAnswer(answer, { ...answer, outputs: [proj(true), stage(true)] }), false);
    assert.equal(sameAnswer(answer, { ...answer, outputs: [proj(true, true), stage(false)] }), false);
    assert.equal(sameAnswer(answer, { ...answer, displays: [{ id: 1, primary: true }] }), false);
    assert.equal(sameAnswer(answer, { ...answer, outputs: [{ ...proj(true), label: "Telão" }, stage(false)] }), false);
    // The first answer is never the same as nothing.
    assert.equal(sameAnswer(null, answer), false);
    assert.equal(sameAnswer(answer, null), false);
});

test("Saídas' summary: how many outputs and how many open (a removed one is no row)", () => {
    assert.equal(outputsSummary([proj(true), stage(true), stage(false)]), "3 saídas · 2 abertas");
    assert.equal(outputsSummary([proj(true)]), "1 saída · 1 aberta");
    assert.equal(outputsSummary([proj(false), { ...stage(true), removed: true }]), "1 saída · nenhuma aberta");
    assert.equal(outputsSummary([]), "0 saídas · nenhuma aberta");
    assert.equal(outputsSummary(null), "0 saídas · nenhuma aberta");
});

test("an output's status line: a missing display, full screen on a numbered one, a window", () => {
    assert.equal(outputStatusText({ mode: "fullscreen", displayId: 2, missing: true }, 2), "A tela está desligada · a saída aparece quando ela ligar");
    assert.equal(outputStatusText({ mode: "fullscreen", displayId: 2 }, 2), "Tela cheia na Tela 2");
    assert.equal(outputStatusText({ mode: "fullscreen", displayId: 9 }, 0), "Tela cheia");
    assert.equal(outputStatusText({ mode: "window" }), "Abre numa janela");
    assert.equal(outputStatusText(undefined), "Abre numa janela");
});

test("a screen whose rule leaves out the item on air does not count as showing it (P2 = A)", () => {
    const outputs = [proj(true), { key: "/VideoProjection", label: "Vídeo", open: true, placement: { mode: "fullscreen", displayId: 3, missing: false } }];
    const seen = remember({}, { outputs, clients: [] }, at(19, 0));
    const leaving = [{ page: "/VideoProjection", name: "Vídeo", kind: "Letras", receives: "Vídeos" }];
    const h = outputHealth({ outputs, seen, air: "Grande é o Senhor", leaving });
    assert.equal(h.connected, 2);
    assert.deepEqual(h.onAir, { text: "em 1 de 2 telas", short: "1 de 2 telas", warn: true, why: ["Vídeo não mostra Letras (recebe: Vídeos)"], filtered: true });
    // A network screen of the same page counts once in why, every time in the sum.
    const tvVideo = { ip: "::ffff:192.168.0.30", screen: "/VideoProjection", label: "TV", agent: "SmartTV", since: "a" };
    const seen2 = remember({}, { outputs, clients: [tvVideo] }, at(19, 0));
    const h2 = outputHealth({ outputs, seen: seen2, leaving });
    assert.equal(h2.onAir.short, "1 de 3 telas");
    assert.deepEqual(h2.onAir.why, ["Vídeo não mostra Letras (recebe: Vídeos)"]);
    // Every screen leaves it out: nenhuma, never "0".
    const h3 = outputHealth({ outputs: [outputs[1]], seen: remember({}, { outputs: [outputs[1]], clients: [] }, at(19, 0)), leaving });
    assert.equal(h3.onAir.short, "nenhuma de 1 tela");
    // A closed output that would leave it out changes nothing.
    const h4 = outputHealth({ outputs: [proj(true)], seen: remember({}, { outputs: [proj(true)], clients: [] }, at(19, 0)), leaving });
    assert.deepEqual(h4.onAir, { text: "em 1 tela", short: "1 tela", warn: false, why: [], filtered: false });
});

test("a full-screen output names its monitor by its number, never Electron's id (2026-11-08)", () => {
    const big = { ...proj(true), placement: { mode: "fullscreen", displayId: 2779098405, missing: false } };
    const displays = [{ id: 1, primary: true }, { id: 2779098405 }];
    assert.equal(outputHealth({ outputs: [big], displays }).rows[0].meta, "Tela 2");
    assert.equal(outputHealth({ outputs: [big] }).rows[0].meta, "Tela cheia");
    assert.equal(outputHealth({ outputs: [stage(true)], displays }).rows[0].meta, "Janela");
});

test("network screens by their own id: changing the page keeps the row; its name (2026-11-15, R2 = A)", () => {
    const tv = { ip: "::ffff:192.168.0.12", screen: "/LyricProjection", label: "Letras", agent: "SmartTV", screenId: "tvdopalco0001", name: "" };
    assert.equal(netId(tv), "net:tvdopalco0001");
    assert.equal(netId({ ip: "192.168.0.12", screen: "/StageView" }), "net:192.168.0.12|/StageView", "no id: by address and page, as before");
    assert.equal(netName(tv), "Tela na rede · 192.168.0.12");
    assert.equal(netName({ ...tv, name: "TV do palco" }), "TV do palco");
    assert.equal(netName({ ip: "192.168.0.12", label: "Palco" }), "Palco", "no id: the page's name, as before");
    let seen = remember({}, { clients: [tv] }, 1000);
    seen = remember(seen, { clients: [{ ...tv, screen: "/StageView", label: "Palco" }] }, 2000);
    const rows = Object.values(seen).filter((v) => v.kind === "net");
    assert.equal(rows.length, 1, "one row whatever the page");
    assert.equal(rows[0].screen, "/StageView");
    assert.equal(rows[0].page, "Palco");
    const row = outputHealth({ outputs: [], seen, air: null }).rows.find((r) => r.screenId === "tvdopalco0001");
    assert.equal(row.name, "Tela na rede · 192.168.0.12");
});

// DEZ-293: two windows of one PC's browser, found to share one id.
test("two windows on one PC: a row each, no false drop when they part, and the one that goes away is reported", () => {
    const pc = (screen, more) => ({ ip: "192.168.0.30", screen, label: screen.slice(1), since: "a", ...more });
    const id = "pcdosalao0001";
    // At first, one row: they say the same id.
    let seen = remember({}, { clients: [pc("/LyricProjection", { screenId: id, name: "TV do salão" })] }, at(19, 0));
    const both = [pc("/LyricProjection", { sharedId: id }), pc("/StageView", { sharedId: id })];
    seen = remember(seen, { clients: both }, at(19, 1));
    seen = remember(seen, { clients: both }, at(19, 2));
    assert.deepEqual(Object.keys(seen).sort(), both.map(netId).sort());
    assert.equal(outputHealth({ outputs: [], seen }).rows.length, 2);
    seen = remember(seen, { clients: [both[1]] }, at(19, 3));
    seen = remember(seen, { clients: [both[1]] }, at(19, 3) + DROP_GRACE_MS);
    assert.equal(seen[netId(both[0])].droppedAt, at(19, 3));
    assert.equal(seen[netId(both[1])].droppedAt, null);
});

// DEZ-263: a screen on the network whose page throws while drawing.
test("a network screen that stopped drawing is Falhou, a problem, never a connected screen", () => {
    let seen = remember({}, { clients: [tv] }, at(19, 0));
    seen = remember(seen, { clients: [{ ...tv, failed: true }] }, at(19, 5));
    const h = outputHealth({ outputs: [proj(true)], seen });
    const row = h.rows.find((r) => !r.local);
    assert.equal(row.state, "failed");
    assert.equal(h.status.compact, "1 com problema");
    assert.equal(h.onAir.text, "em 1 de 2 telas");
    assert.equal(h.banner.title, "Letras parou de responder");
    assert.deepEqual([rowStatus(row).text, rowStatus(row).tone], ["Falhou", "warn"]);
    const later = remember(seen, { clients: [{ ...tv, failed: true }] }, at(19, 6));
    assert.equal(later, seen, "the same failure: the alert rings once");
    // Its stream from before the reload still listed beside the new one.
    const both = remember(seen, { clients: [tv, { ...tv, failed: true }] }, at(19, 6));
    assert.equal(both[netId(tv)].failedAt, seen[netId(tv)].failedAt);
    seen = remember(seen, { clients: [tv] }, at(19, 7));
    assert.equal(outputHealth({ outputs: [proj(true)], seen }).problems, 0);
});
