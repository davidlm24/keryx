// True in a training window ("Simular numa janela", src/api/trainingLive.js):
// an output path with ?treino=1. Tiny on purpose: every output loads it.
export const isTrainingWindow = (loc = globalThis.location) => Boolean(loc) && /[?&]treino=1(&|$)/.test(loc.search) && !/^\/(Console|Janela|Editor)?\/?$/i.test(loc.pathname);
