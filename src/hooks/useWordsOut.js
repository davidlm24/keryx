import { useRef, useState } from "react";
import { wordsOut, wordsLeft } from "@/lib/slideText";

// What a screen draws of the content on air: the content itself, but for the
// moment the song reaches a blank slide — the last words stay, going
// transparent in the theme's time (wordsOut), then the blank is drawn. The
// same element fades, so words still coming in never jump. `on` false: a cut,
// but for a screen's ghost: `left`, a ref the screen shares with it, tells the
// words that were leaving, which go on from where they were.
//   -> { shown: the content to draw, leaving: the style while it fades (or
//        null), onAnimationEnd: for the element that wears it }
export function useWordsOut(content, on = true, left = null) {
    const track = useRef({ was: null, out: null }).current;
    const [, redraw] = useState(0);
    const [ghost] = useState(() => (!on && left ? wordsLeft(left.current, content, performance.now()) : null));
    track.out = on ? wordsOut(track.was, content, track.out, performance.now()) : ghost;
    if (on && left && track.out) left.current = track.out;
    track.was = content;
    const { out } = track;
    return {
        shown: out ? out.from : content,
        leaving: out && { animation: `ks-out ${out.ms}ms linear ${-Math.round(out.gone)}ms forwards` },
        // Not the words' own entrance, which bubbles up here.
        onAnimationEnd: (e) => { if (track.out && e.target === e.currentTarget) { track.out = null; redraw((n) => n + 1); } },
    };
}
