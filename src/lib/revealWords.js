// What → does on an activity not fully revealed, by its kind (ACTIVITY_KINDS):
// [the phone's "Próximo: …", its button]. The Escola's button (revealAction,
// school.js) says the same. Apart, with no imports: the phone's first load
// has it (scripts/bundle-budget.cjs).
const ANSWER = ["revelar a resposta", "Revelar"];
export const REVEAL_WORDS = {
    choice: ANSWER,
    truefalse: ANSWER,
    blanks: ["revelar a próxima palavra", "Revelar"],
    memorize: ["apagar mais palavras", "Apagar palavras"],
    discussion: ["iniciar o timer", "Iniciar timer"],
};
