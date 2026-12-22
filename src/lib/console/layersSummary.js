// Camadas folded: what is there, in one line of its header (audit
// 2026-12-08, F2 = A). Only what is ON is said, the Fundo first: whose it is
// (fundoNow), then the logo no canto, the overlays on air, and the two states
// an operator must not miss with the list out of sight — the text hidden and
// the Fundo hidden or locked. Shown only while the panel is folded: an open
// panel's header is its name and its buttons (owner 2026-10-30).
import { layerHidden, layerLocked } from "../../../shared/live-state.mjs";
import { fundoNow } from "./defaultFundo.js";

const FUNDO = { culto: "Fundo do culto", setlist: "Fundo da Setlist", igreja: "Fundo da igreja", item: "Fundo do item" };

export function layersSummary(live) {
    const now = fundoNow(live);
    const fundo = now ? FUNDO[now.from] || "Fundo" : "sem fundo";
    const marks = [now && layerHidden(live, "background") ? "oculto" : "", layerLocked(live, "background") ? "travado" : ""].filter(Boolean);
    const overlays = (live?.overlays || []).filter((o) => o && o.enabled !== false && String(o.content || "").trim()).length;
    return [
        marks.length ? `${fundo} ${marks.join(" e ")}` : fundo,
        live?.logo?.visible ? "logo no canto" : "",
        overlays ? `${overlays} ${overlays === 1 ? "sobreposição" : "sobreposições"}` : "",
        live?.content && layerHidden(live, "content") ? "texto oculto" : "",
    ].filter(Boolean).join(" · ");
}
