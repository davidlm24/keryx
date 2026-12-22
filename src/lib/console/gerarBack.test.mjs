// node --test src/lib/console/gerarBack.test.mjs   (npm test)
import test from "node:test";
import assert from "node:assert/strict";
import { statusBack, removeBack, replyTarget, replyBack, replyLine, pushWords, fileAgainSay, REMOVED_NOTE, REFUSED } from "./gerarBack.js";

const ped = { id: "row-1", kind: "pedido", source: "gerar", external_id: "req-1", gerar_status: "in_review" };

test("Atendido and Desfazer go back to the GERAR; a phone's pedido or one closed there does not", () => {
    assert.deepEqual(statusBack(ped, true), { type: "status", requestId: "req-1", status: "completed", note: null });
    assert.deepEqual(statusBack(ped, false), { type: "status", requestId: "req-1", status: "in_review", note: null });
    assert.equal(statusBack({ ...ped, source: "" }, true), null);
    assert.equal(statusBack({ ...ped, gerar_status: "cancelled" }, true), null);
    assert.equal(statusBack({ ...ped, kind: "chat" }, true), null);
});

test("Excluir… cancels it in the GERAR with a note; never one already closed or completed", () => {
    assert.deepEqual(removeBack(ped), { type: "status", requestId: "req-1", status: "cancelled", note: REMOVED_NOTE });
    assert.equal(removeBack({ ...ped, gerar_status: "declined" }), null);
    assert.equal(removeBack({ ...ped, gerar_status: "completed" }), null);
    assert.equal(removeBack({ ...ped, source: "" }), null);
});

test("D7 = A: the reply goes to the culto of the GERAR's last message here; none = the phones only", () => {
    const evA = { id: "ev-a", title: "Culto A" };
    const evB = { id: "ev-b", title: "Culto B" };
    const rows = [
        { kind: "chat", source: "gerar", external_id: "m1", side: "team", gerar_event: evA },
        { kind: "chat", source: "", side: "team" },
        { kind: "pedido", source: "gerar", external_id: "r1", side: "team", gerar_event: evB },
        { kind: "chat", source: "gerar", external_id: "m2", side: "team", gerar_event: evB },
        { kind: "chat", side: "operator", gerar_event: evA, external_id: "x" },
    ];
    const here = { state: "on", device: { id: "d" } };
    assert.deepEqual(replyTarget(rows, here), evB);
    assert.equal(replyTarget([{ kind: "chat", source: "", side: "team" }], here), null);
    assert.equal(replyTarget(rows.slice(0, 3), here).id, "ev-a", "a pedido is not a message to answer");
});

test("the reply's queue entry, and its line under the bubble", () => {
    const row = { id: "row-9", side: "operator", text: " Subindo agora " };
    assert.deepEqual(replyBack(row, { id: "ev-b" }, "c-1"), { type: "chat", eventId: "ev-b", clientMessageId: "c-1", text: "Subindo agora", rowId: "row-9" });
    assert.equal(replyBack(row, null, "c-1"), null);
    assert.deepEqual(replyLine({ side: "operator", gerar_event: { id: "ev-b" } }), { tone: "wait", words: "esperando para ir ao GERAR" });
    assert.deepEqual(replyLine({ side: "operator", gerar_event: { id: "ev-b" }, external_id: "m-77" }), { tone: "ok", words: "enviada ao GERAR" });
    assert.deepEqual(replyLine({ side: "operator", gerar_event: { id: "ev-b" }, gerar_status: REFUSED }), { tone: "refused", words: "não foi ao GERAR" }, "refused there, or never queued: it never says it waits (DEZ-081)");
    assert.equal(replyLine({ side: "operator", gerar_event: { id: "ev-b" }, gerar_status: REFUSED, external_id: "m-77" }).tone, "ok", "it was on its way when the computer left the GERAR, and arrived");
    assert.equal(replyLine({ side: "operator" }), null);
    assert.equal(replyLine({ side: "team", gerar_event: { id: "ev-b" } }), null);
});

test("a computer with no GERAR connected never promises to send the reply there", () => {
    const rows = [{ kind: "chat", source: "gerar", external_id: "m1", side: "team", gerar_event: { id: "ev-a" } }];
    assert.equal(replyTarget(rows, null), null);
    assert.equal(replyTarget(rows, { state: "off", device: null }), null);
    assert.equal(replyTarget(rows, { state: "offline", device: { id: "d" } }).id, "ev-a", "no internet now: it waits in the queue");
    assert.equal(replyTarget(rows, { state: "needs", device: { id: "d" } }).id, "ev-a", "waiting for a new code: too");
});

test("an answer the disk refused to keep: the operator hears to leave KERYX open; one kept, or not queued, says nothing here (EXT-002)", () => {
    assert.match(pushWords({ queued: true, unsaved: true }), /Deixe o KERYX aberto/);
    for (const out of [{ queued: true }, { queued: false }, null, undefined]) assert.equal(pushWords(out), "");
});

test("Tentar de novo: what the console says when the file is not on its way (mark 34)", () => {
    assert.equal(fileAgainSay({ data: { state: "coming" } }), "", "the card says baixando…");
    assert.equal(fileAgainSay({ data: { state: "gone" } }), "O arquivo não está mais no GERAR.");
    assert.match(fileAgainSay({ error: { code: "offline" } }), /quando a internet voltar/);
    assert.match(fileAgainSay({ error: { code: "needs" } }), /não está conectado ao GERAR/);
    for (const res of [null, undefined, { error: { code: "42501" } }]) assert.equal(fileAgainSay(res), "Não foi possível buscar o arquivo no GERAR.");
});
