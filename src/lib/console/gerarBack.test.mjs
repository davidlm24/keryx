// node --test src/lib/console/gerarBack.test.mjs   (npm test)
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { statusBack, removeBack, removeQuestion, replyBack, replyLine, pushWords, fileAgainSay, REMOVED_NOTE, REFUSED } from "./gerarBack.js";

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

const { createGerarOutbox } = createRequire(import.meta.url)("../../../electron/gerarOutbox.cjs");
const from = { ...ped, sender: "Ana" };
const PC = { id: "dev-1", name: "PC do som" };

test("Excluir… promises the GERAR's cancellation only where the queue takes it: a computer connected to it, precisa de você too", () => {
    const states = {
        conectado: [{ state: "on", device: PC }, true],
        "sem contato": [{ state: "offline", device: PC }, true],
        "precisa de você": [{ state: "needs", device: PC }, true],
        "nunca conectado, ou desconectado aqui": [{ state: "off", device: null }, false],
        "not asked yet, or no desktop": [null, false],
    };
    for (const [name, [status, goes]] of Object.entries(states)) {
        const data = { gerar: { device: status?.device || null } };
        const queue = createGerarOutbox({
            link: { status: () => ({ configured: true, state: "offline", device: data.gerar.device }) },
            settings: { get: (k, d) => data[k] ?? d, set: (k, v) => { data[k] = v; }, keep: (k, v) => { data[k] = v; } },
            store: { call() {} }, log: () => {}, timers: { setTimeout: () => 1, clearTimeout: () => {} },
        });
        assert.equal(queue.add(removeBack(from)).queued, goes, `${name}: the queue`);
        assert.deepEqual(removeQuestion(from, status), {
            title: "Excluir o pedido?",
            text: goes ? "O pedido de Ana sai desta lista e é cancelado no GERAR." : "O pedido de Ana sai desta lista.",
        }, `${name}: the question`);
    }
});

test("Excluir… of what does not go back says nothing of the GERAR, connected or not", () => {
    for (const status of [{ state: "on", device: PC }, null]) {
        assert.equal(removeQuestion({ ...from, gerar_status: "completed" }, status).text, "O pedido de Ana sai desta lista.");
        assert.equal(removeQuestion({ ...from, gerar_status: "cancelled", sender: "" }, status).text, "O pedido de alguém da equipe sai desta lista.");
        assert.equal(removeQuestion({ kind: "pedido", side: "operator" }, status).text, "O pedido que você anotou sai desta lista.");
        assert.deepEqual(removeQuestion({ ...from, kind: "chat" }, status), { title: "Excluir a mensagem?", text: "A mensagem de Ana sai desta lista." });
        assert.equal(removeQuestion({ kind: "chat", side: "operator" }, status).text, "A sua mensagem sai desta lista.");
    }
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
