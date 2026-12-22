// A local output as a line of Verificar tudo, from the row outputHealth
// (outputs.js) makes for the top bar and Saídas: one that stopped responding
// is never "Pronto" here while the bar says it failed, and the monitor is the
// number Identificar telas shows ("Tela 2"), never Windows' id (audit
// 2026-12-21, DEZ-285). -> { state, meta, action } (action: its button). Pure.
export function outputLine(row) {
    if (row.state === "failed") return { state: "miss", meta: "Parou de responder", action: "Reabrir" };
    if (row.state === "reconnecting") return { state: "warn", meta: "A tela está desligada · a saída aparece quando ela ligar", action: "Telas e saídas" };
    if (row.state !== "connected") return { state: row.key === "/Projection" ? "warn" : "info", meta: "Fechada", action: "Abrir" };
    return { state: "ok", meta: row.meta === "Janela" ? "Numa janela" : /^Tela \d/.test(row.meta) ? `Tela cheia · ${row.meta}` : row.meta, action: "Identificar" };
}
