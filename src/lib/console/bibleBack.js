// "Antes: Hino de exemplo · 2/6 · Voltar" in the Bíblia's No ar column
// (vistoria de UX 2026-12-07, Fase A; owner's mark F1 = A): the pastor asks
// for a verse in the middle of a song, and afterwards the operator goes back
// to the song where it stopped, in one click, without leaving the Bíblia
// (Voltar ao anterior lives only in the Programa's pill). The line shows only
// while a passage is on air AND it came in over something else: the entry of
// live.history that the passage — or the run of passages before it — took
// the place of. Nothing was replaced (the air was empty, or Esc came in
// between): no line. Pure, tested (bibleBack.test.mjs). Console only.
import { mainLayer } from "../../../shared/live-state.mjs";

const isPassage = (h) => h?.layer === "content" && h.data?.kind === "bible";

// The history entry to go back to, or null.
export function backFromBible(live) {
    const c = live?.content;
    if (!c || c.kind !== "bible" || mainLayer(live) !== "content") return null;
    // Each entry was remembered at the moment the next thing came in: walk
    // back while that chain holds, through the passages, to what they covered.
    let cameInAt = c.startedAt;
    for (const h of live.history || []) {
        if (!Number.isFinite(cameInAt) || h.at !== cameInAt) return null;
        if (!isPassage(h)) return h;
        cameInAt = h.data?.startedAt;
    }
    return null;
}

// What the line says: the item's name and, for slides, where it stopped.
export function backLabel(entry) {
    if (!entry) return "";
    const d = entry.data || {};
    const title = entry.title || d.title || "Item anterior";
    const n = entry.layer === "content" && Array.isArray(d.slides) ? d.slides.length : 0;
    return n > 1 ? `${title} · ${(d.index || 0) + 1}/${n}` : title;
}
