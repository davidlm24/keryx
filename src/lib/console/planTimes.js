// What a culto's plan (setlist.js plan) says in one line: Planejar o culto's
// Setlist header and the PDF. "termina às" only when the plan has hours — the
// church's Previsão do culto on and a start time in the culto (owner
// 2026-12-22, mark 19 = A). Out of setlist.js, which the outputs load.
import { clockAt, total } from "./setlist.js";

export const planSays = (p) => `${p.count} ${p.count === 1 ? "item" : "itens"} · ${total(p.seconds)}${p.ends === null ? "" : ` · termina às ${clockAt(p.ends)}`}`;
