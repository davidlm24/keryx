// Words the console says in more than one place, so they stay the same.
// (the 2026-10-09 presenter proposal, "Copy"; the README keeps
// shortcuts in tooltips, never printed on buttons.)

export const SEND_LABEL = "Enviar ao ar";
export const LOCKED_TIP = "Telas travadas · destrave em Saídas";

// The tooltip of every button that sends the Prévia (or the Bíblia's
// selection): Enter works once nothing is focused, Ctrl+Enter from anywhere
// except a text field.
export const SEND_TIP = `${SEND_LABEL} · Enter (Ctrl+Enter fora de campos de texto)`;

export const sendTip = (locked) => (locked ? LOCKED_TIP : SEND_TIP);

// The Biblioteca header's door to the Mídia (vistoria 2026-12-07, Fase D):
// the tabs here prepare and send; the Mídia is where the files are organised.
export const MEDIA_DOOR_TIP = "Abrir a Mídia: organizar os arquivos, categorias e detalhes · as abas da Biblioteca preparam e enviam";
