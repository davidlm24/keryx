// O modo treino's own rules (owner 2026-11-30, quadro 1 = C): the console
// works on a copy of the air (src/api/liveClient.js), the church's screens
// stay as they were. Pure and tested.
import PROTOCOL from "../../../shared/remoteProtocol.json" with { type: "json" };

// Why a change of the real air is refused while the console trains: the
// phones' words, said by a detached window too (Janela.jsx, DEZ-171).
export const TRAINING_SAY = PROTOCOL.messages.training;
