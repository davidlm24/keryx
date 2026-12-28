// Which button a question (useConfirm, ConfirmDialog.jsx) focuses when it
// opens (audit C-10): Cancelar when its action cannot be taken back, so
// Enter, the operator's reflex for Enviar ao ar, never deletes or throws
// work away; Tab or a click reaches the action, and Esc answers no either
// way, as the native close guard does (closeGuard.cjs). Excluir (it
// deletes, copy rules) and Descartar (unsaved changes) say it by their verb;
// any other action says it with `danger: true` (Trocar o código, Juntar…),
// and `danger: false` overrides the verb. Without `ok` the action is Excluir.
const DESTROYS = /^(Excluir|Descartar)\b/;

// Leaving an editor with changes (vistoria de UX 2026-12-07, Fase C, owner's
// marks C1 = A, C2 = A): three answers — Salvar (`save`), Descartar and
// Continuar editando (no). It opens on Continuar editando: Descartar makes it
// a question that cannot be taken back (focusesCancel), so a reflex Enter
// never throws work away nor leaves. `save`: the page's word for it
// ("Aplicar" in Marcar os tempos, whose draft goes back to the song editor).
// The dialog answers "save", true (Descartar) or false (Continuar).
export const unsavedQuestion = (text, { save = "Salvar", title = "Mudanças não salvas" } = {}) => ({ title, text, ok: "Descartar", save, no: "Continuar editando" });

export function focusesCancel(request = {}) {
    if (request.info) return true; // its one button
    if (typeof request.danger === "boolean") return request.danger;
    return DESTROYS.test(request.ok || "Excluir");
}
