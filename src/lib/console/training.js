// O modo treino's own rules (owner 2026-11-30, quadro 1 = C): the console
// works on a copy of the air (src/api/liveClient.js), the church's screens
// stay as they were. Pure and tested.
import PROTOCOL from "../../../shared/remoteProtocol.json" with { type: "json" };

// Why a change of the real air is refused while the console trains: the
// phones' words, said by a detached window too (Janela.jsx, DEZ-171).
export const TRAINING_SAY = PROTOCOL.messages.training;

// What the console gives the air by itself (the papel de parede, the look of
// the picture on the Fundo), once per change: the practice copy starts with
// what the church's screens have, and what changed during the training is
// still owed to them when it ends (DEZ-011). `given` = { real, copy };
// -> { was: what this air was last given, given: now with `value` }.
export function givenTo(given, value, training) {
    if (!training) return { was: given.real, given: { real: value } };
    return { was: "copy" in given ? given.copy : given.real, given: { ...given, copy: value } };
}
