// What the Prévia would look like on air: the stage applied with the live
// state's own rules to a copy of the current look (background, logo,
// overlays) — or, for another slide of what is on air, to a copy of what is
// on air. Never sent. Pure (tested).
import { applyOp, emptyState } from "../../../shared/live-state.mjs";
import { stageOp } from "./stage.js";
import { applyWithFundo } from "./backgroundSpec.js";

// These cover the item on air without taking it off (live-state.mjs): a
// Projeção whose drawing keeps the timer in a corner, or whose rule leaves the
// picture out, goes on showing it (DEZ-296). A text hidden in Camadas stays so.
const COVERS = ["tool", "piece", "media", "video"];
const under = (cur) => ({ content: cur?.content || null, media: cur?.media || null, hiddenLayers: (cur?.hiddenLayers || []).filter((k) => k === "content") });

// `stamp(op, args)` gives a stage the look the console will send it with.
export function previewDoc(stage, cur, now, stamp) {
    if (!stage) return null;
    if (stage.airSlide && cur?.content) {
        // A preview, never sent: the lock (which refuses goTo) does not apply to it,
        // nor does a clip over the slides (it would hide the slide chosen).
        try { return applyOp({ ...cur, locked: false, video: null }, "content.goTo", { index: stage.index }, now); } catch { return cur; }
    }
    const base = { ...emptyState(now), background: cur?.background || null, lockedLayers: cur?.lockedLayers || [], logo: cur?.logo || emptyState().logo, overlays: cur?.overlays || [], ...(COVERS.includes(stage.kind) ? under(cur) : {}) };
    try {
        if (stage.video) return applyOp(base, "content.show", { title: stage.title, slides: [{ text: "" }] }, now);
        const [op, args] = stageOp(stage);
        // As send does it: the item's background replaces the Fundo.
        return applyWithFundo(base, op, stamp ? stamp(op, args) : args, now);
    } catch {
        return { ...base, content: null, media: null };
    }
}
