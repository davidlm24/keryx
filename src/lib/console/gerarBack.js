// What goes back to the GERAR (owner 2026-11-18, wave 3; the brief's "fila
// de volta"): the operator's Atendido, Desfazer and Excluir on a request that
// came from the GERAR, and the operator's chat reply (D7 = A). Pure, tested;
// the queue is the main process's (electron/gerarOutbox.cjs).

const fromGerar = (r) => r?.source === "gerar" && Boolean(r.external_id);
const closedThere = (r) => r?.gerar_status === "cancelled" || r?.gerar_status === "declined";

// Atendido -> completed; Desfazer -> back to in_review. Nothing for a row
// not from the GERAR, nor one the GERAR already closed.
export function statusBack(r, done) {
    if (!fromGerar(r) || r.kind !== "pedido" || closedThere(r)) return null;
    return { type: "status", requestId: String(r.external_id), status: done ? "completed" : "in_review", note: null };
}

// Excluir… -> cancelled, with the note the GERAR shows.
export const REMOVED_NOTE = "Excluído na mesa";
export function removeBack(r) {
    if (!fromGerar(r) || r.kind !== "pedido" || closedThere(r) || r.gerar_status === "completed") return null;
    return { type: "status", requestId: String(r.external_id), status: "cancelled", note: REMOVED_NOTE };
}

// D7 = A: the operator's reply goes to the GERAR culto of the last message
// the GERAR's team sent in this conversation; none = to the phones only. The
// rows reach every computer of the church, but only the one connected to the
// GERAR (`gerar`, its status: a device) sends: another one never says it will.
export function replyTarget(rows = [], gerar = null) {
    if (!gerar?.device) return null;
    let target = null;
    for (const r of rows) if (r?.kind !== "pedido" && fromGerar(r) && r.side !== "operator" && r.gerar_event?.id) target = r.gerar_event;
    return target;
}

// The reply's entry in the queue: idempotent by its client id (the GERAR's
// send_event_live_message keeps the first one).
export function replyBack(row, target, clientMessageId) {
    if (!row?.id || !target?.id || !String(row.text || "").trim()) return null;
    return { type: "chat", eventId: String(target.id), clientMessageId: String(clientMessageId), text: String(row.text).trim().slice(0, 280), rowId: String(row.id) };
}

// What the queue answered (gerarOutbox.cjs add) that the operator must know:
// the disk refused to keep the answer, so it goes only while KERYX is open.
export const pushWords = (out) => (out?.unsaved ? "Não foi possível salvar neste computador a resposta para o GERAR. Deixe o KERYX aberto até ela ir." : "");

// "Tentar de novo" on a pedido whose attached file did not come (owner
// 2026-12-22, mark 34 = A): what the main process answered (electron/main.cjs
// retryFile), in words; "" while it comes, the card says "baixando…" by itself.
export function fileAgainSay(res) {
    if (res?.data?.state === "coming") return "";
    if (res?.data?.state === "gone") return "O arquivo não está mais no GERAR.";
    const code = res?.error?.code;
    if (code === "offline") return "O GERAR não respondeu. Tente de novo quando a internet voltar.";
    return code === "needs" ? "Este computador não está conectado ao GERAR. Conecte em Configurações › Conexões." : "Não foi possível buscar o arquivo no GERAR.";
}

// A reply the GERAR did not take, or that could not wait for it: what its row
// keeps in gerar_status (electron/gerarOutbox.cjs writes the same word).
export const REFUSED = "refused";

// The line under an operator's bubble that goes to the GERAR: sent (its
// GERAR id came back), refused, or waiting.
export function replyLine(r) {
    if (r?.side !== "operator" || !r.gerar_event?.id) return null;
    if (r.external_id) return { tone: "ok", words: "enviada ao GERAR" };
    return r.gerar_status === REFUSED ? { tone: "refused", words: "não foi ao GERAR" } : { tone: "wait", words: "esperando para ir ao GERAR" };
}
