import { useRef, useState } from "react";
import { wordsOut } from "@/lib/slideText";

// What a screen draws of the content on air: the content itself, but for the
// moment the song reaches a blank slide — the last words stay, going
// transparent in the theme's time (wordsOut), then the blank is drawn. The
// same element fades, so words still coming in never jump. `on` false: a cut.
//   -> { shown: the content to draw, leaving: the style while it fades (or
//        null), onAnimationEnd: for the element that wears it }
export function useWordsOut(content, on = true) {
    const track = useRef({ was: null, out: null }).current;
    const [, redraw] = useState(0);
    track.out = on ? wordsOut(track.was, content, track.out) : null;
    track.was = content;
    const { out } = track;
    return {
        shown: out ? out.from : content,
        leaving: out && { animation: `ks-out ${out.ms}ms linear forwards` },
        // Not the words' own entrance, which bubbles up here.
        onAnimationEnd: (e) => { if (track.out && e.target === e.currentTarget) { track.out = null; redraw((n) => n + 1); } },
    };
}
