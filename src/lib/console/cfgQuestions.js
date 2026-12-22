// Configurações' questions before something that cannot be taken back (UX-101:
// they were a second click on the same button, which stayed armed for as long
// as the page did): one useConfirm each, opening on Cancelar (confirm.js), so
// a reflex Enter answers no. What Importar and Restaurar ask is the main
// process's native question (electron/system.cjs), which also says when
// something is on air. Pure, tested.

export const codeQuestion = (door) => ({
    title: `Trocar o código ${door === "team" ? "da Equipe" : "do Controle"}?`,
    text: "Os celulares que digitaram este código saem agora e vão pedir o novo. Os conectados por QR continuam.",
    ok: "Trocar o código", danger: true,
});

export const dropQuestion = (door) => ({
    title: `Desconectar todos os aparelhos ${door === "team" ? "da Equipe" : "do Controle"}?`,
    text: "Os conectados por QR também saem. Para voltar, cada um escaneia um QR novo ou digita o código.",
    ok: "Desconectar todos", danger: true,
});

// Only over a PIN that exists: the first one takes nobody out.
export const pinQuestion = (value) => value
    ? { title: "Trocar o PIN?", text: "Os aparelhos conectados saem agora e vão pedir o PIN novo.", ok: "Trocar o PIN", danger: true }
    : { title: "Tirar o PIN?", text: "Qualquer aparelho na rede da igreja vai poder ver as telas.", ok: "Tirar o PIN", danger: true };

// Instalar e reiniciar with something on air.
export const installQuestion = () => ({
    title: "Instalar e reiniciar agora?",
    text: "Há algo no ar: o KERYX fecha e as telas apagam até ele abrir de novo.",
    ok: "Instalar e reiniciar", danger: true,
});

// Fewer days than there are backups: the older ones go.
export const keepQuestion = (days) => ({
    title: `Manter só os últimos ${days} dias?`,
    text: "Os backups mais antigos são apagados no próximo backup.",
    ok: `Manter ${days} dias`, danger: true,
});

export const resetQuestion = (screen) => ({
    title: `Restaurar os ajustes de ${screen}?`,
    text: "Os ajustes desta tela voltam ao padrão. O desenho fica.",
    ok: "Restaurar", danger: true,
});
