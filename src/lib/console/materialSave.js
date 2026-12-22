// A material of the Escola bíblica saved while it is on air (Console.jsx
// materialSaved, as songSaved for a song; DEZ-344): the screens take the
// correction at once, on the same question, with what was revealed. Before,
// only the Prévia did, from question 1: the wrong answer stayed on the
// projector. Pure: tested in materialSave.test.mjs. Console only.
import { wordsOf } from "../activity.js";
import { stageFromMaterial } from "./stage.js";
import { fundoOps } from "./backgroundSpec.js";

// For each of the slides now, which of the old ones it is (-1: a new one):
// the same words and picture (a repeated one: the same copy), else the one it
// shares most of its words with, at least half, still beside one of the
// neighbours it had: a new question that only begins like one taken out from
// elsewhere ("Quem foi a…") is not that one.
const lower = (s) => wordsOf(s?.text).map((w) => w.toLowerCase());
const same = (a, b) => (a?.text || "") === (b?.text || "") && (a?.image_url || "") === (b?.image_url || "");
const beside = (kept, i) => [kept.slice(0, i).findLast((k) => k >= 0), kept.slice(i + 1).find((k) => k >= 0)];
export function keptSlides(old, now) {
    const was = old || [];
    const free = new Set(was.keys());
    const from = (now || []).map((s) => { const k = [...free].find((o) => same(was[o], s)); free.delete(k); return k ?? -1; });
    const still = was.map((_, o) => (free.has(o) ? -1 : o));
    const pairs = [];
    from.forEach((k, i) => {
        if (k >= 0) return;
        const words = lower(now[i]), sides = beside(from, i);
        for (const o of free) {
            const left = lower(was[o]), all = Math.max(left.length, words.length);
            const shared = words.filter((w) => { const at = left.indexOf(w); if (at >= 0) left.splice(at, 1); return at >= 0; }).length;
            if (all && shared / all >= 0.5 && beside(still, o).some((n, side) => n === sides[side])) pairs.push([shared / all, i, o]);
        }
    });
    // The closest two first, each slide once.
    for (const [, i, o] of pairs.sort((a, b) => b[0] - a[0])) if (from[i] < 0 && free.delete(o)) from[i] = o;
    return from;
}

// The slide on air among the new ones; taken out, the one now in its place.
function placeOf(from, index) {
    const at = from.indexOf(index);
    if (at >= 0) return at;
    let after = -1;
    from.forEach((k, i) => { if (k >= 0 && k < index) after = i; });
    return Math.max(0, Math.min(after + 1, from.length - 1));
}

// Whether what was revealed of `a` is still known of `b`: the same kind of
// activity in the same words, or, on air, those words mended. A quiz question
// with other words and none of its options is another question.
const stillKnown = (a, b, onAir) => a.activity?.kind === b.activity?.kind
    && (a.text === b.text || (onAir && (!a.activity?.options || a.activity.options.some((o) => b.activity.options.includes(o)))));

// -> null (it is not what is on air; it is a video or a picture now, those are
// sent again by hand; or it cannot go on air as it is, and saving said why:
// savedSay), or { index, ops }: the slide it stays on and the
// change, one for the screens (liveOps). `restyled`: its colours or its
// background changed too, so it is dressed as a send dresses it (`stamp`);
// else the look on air stays as the operator left it.
export function materialSavedOnAir(live, row, { stamp, restyled = false } = {}) {
    const on = live?.content;
    if (!row?.id || on?.ref?.materialId !== row.id) return null;
    const stage = stageFromMaterial(row);
    if (stage.op !== "content.show" || stage.missing || stage.blocked) return null;
    const kept = keptSlides(on.slides, stage.slides);
    const index = placeOf(kept, on.index);
    // Any other starts hidden: no answer shows before it is given.
    const from = kept.map((k, i) => (k >= 0 && stillKnown(on.slides[k], stage.slides[i], i === index) ? k : -1));
    const ops = restyled ? fundoOps("content.show", stamp("content.show", { ...stage.args, index }), live) : [["content.show", stage.args]];
    const { slides, title, stage: notes, style } = ops.pop()[1];
    return { index, ops: [...ops, ["content.update", { slides, title, stage: notes, index, from, ...(restyled ? { style } : {}) }]] };
}
