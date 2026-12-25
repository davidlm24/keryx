// A window whose page kept dying: three reloads in a minute did not bring it
// back (createReloadLimiter in outputs-manager.cjs), so it stops reloading by
// itself. Whose window it is says what comes next (recoverFromCrashes in
// main.cjs): an output is "Falhou" in Saídas and the bell says it; the
// console cannot say it was the console that fell, for the bell is drawn in
// it, so Windows asks (owner's mark 3 of 2026-12-22 = A); any other, the bell.
const afterLimit = ({ console: isConsole = false, output = null }) => (isConsole ? "ask" : output ? "markFailed" : "notify");

// The question over the blank console. The screens never stopped (the live
// state is main's), so Esc is the answer that keeps them: reopening.
const consoleQuestion = {
    type: "warning",
    title: "KERYX",
    message: "O console parou de responder",
    detail: "As telas continuam mostrando o último item.",
    buttons: ["Reabrir o console", "Fechar o KERYX"],
    defaultId: 0,
    cancelId: 0,
    noLink: true,
};

module.exports = { afterLimit, consoleQuestion };
