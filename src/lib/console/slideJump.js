// Where 1 to 9 and R go on the song on air (audit UX-018, owner 2026-12-22,
// mark 16 = A; the keys are keys.js slideKey): the slide with that number, as
// the cards of No ar and Slides show it, or the start of the next refrão.
// Only with lyrics on air: in a passage the numbers are the verses'.
// Pure, tested (slideJump.test.mjs).
import { CHORUS_RE } from "../songParts.js";
import { partOf } from "./songTheme.js";

// By the part's name, else the slide's own mark: "Pré-refrão" is not one
// (is_chorus counts it, it only colours the card).
const chorusName = (slide) => { const name = partOf(slide); return CHORUS_RE.test(name) && !/^p(r[ée]|[óo]s)[-\s]?(refr|cor|cho)/i.test(name) ? name : ""; };

// content: live.content; to: 1–9 | "chorus" (slideKey).
// -> { index } | { say: why it goes nowhere } | null (not a song: no key here)
export function slideJump(content, to) {
    const slides = content?.kind === "lyrics" ? content.slides || [] : [];
    if (!slides.length || !to) return null;
    if (to !== "chorus") return to <= slides.length ? { index: to - 1 } : { say: `A letra no ar tem ${slides.length} slide${slides.length === 1 ? "" : "s"}.` };
    // Where a refrão starts: one of two slides is one, sung again from its first.
    const starts = slides.flatMap((s, i) => (chorusName(s) && chorusName(s) !== chorusName(slides[i - 1]) ? [i] : []));
    if (!starts.length) return { say: "A música no ar não tem refrão marcado." };
    // In the introduction slide 1 is still to come.
    const now = content.intro ? -1 : content.index;
    return { index: starts.find((i) => i > now) ?? starts[0] };
}
