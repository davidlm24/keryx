export function verifyMediaState(row, state) {
    if (!row) return { state: "miss", meta: "Item não encontrado na biblioteca." };
    if (row.syncing) return { state: "warn", meta: "Arquivo chegando pela sincronização · verifique de novo quando terminar." };
    if (row.missing) return { state: "miss", meta: "Arquivo não encontrado neste computador · abra a Mídia para localizar." };
    if (state === "net") return { state: "warn", meta: "Arquivo na internet · precisa de conexão durante o culto; acesso ao site não confirmado." };
    if (state === "ok") return { state: "ok", meta: "Arquivo encontrado neste computador." };
    return { state: "miss", meta: "Arquivo não encontrado neste computador." };
}
