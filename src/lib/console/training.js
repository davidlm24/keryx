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

// What of the church's settings the console puts on the screens as it saves
// them (Configurações › Igreja's logo, the Tela ociosa's Logo | Preto): in
// the modo treino that went to the copy only, so leaving sends to the
// church's screens what changed since it started (DEZ-179; useConsole
// stopTraining). Two sets of preferences -> [[op, args]].
const LOGO = { logo_corner: "corner", logo_size: "size", logo_width: "width", logo_opacity: "opacity", logo_margin: "margin" };
// As Igreja sends them: a default opacity or margin is none.
const LOGO_NONE = { logo_opacity: 1, logo_margin: 3 };
export function owedSettings(before, now) {
    if (!before || !now) return [];
    const ops = [];
    const logo = {};
    for (const [pref, key] of Object.entries(LOGO)) if (now[pref] !== before[pref]) logo[key] = now[pref] === LOGO_NONE[pref] ? null : now[pref];
    if (Object.keys(logo).length) ops.push(["logo.set", logo]);
    if (now.idle_mode !== before.idle_mode && (now.idle_mode === "logo" || now.idle_mode === "black")) ops.push(["idle.set", { mode: now.idle_mode }]);
    return ops;
}
