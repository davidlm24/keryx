import { useRef, useState } from "react";
import { wordsOut, wordsLeft } from "@/lib/slideText";

// The style of what leaves (`out`): its fade, or the end its pieces wait for.
export const wordsFade = (name, out) => ({ animation: `${name} ${out.ms}ms linear ${-out.gone}ms forwards` });

// What a screen draws of the content on air: the content itself, but for the
// moment the song reaches a blank slide — the last words stay, going
// transparent in the theme's time (wordsOut), then the blank is drawn. The
// same element fades, so words still coming in never jump. `on` false: a cut.
// A screen's ghost says how long it has (`exit`, 0: the words are not its
// last; null: not a ghost) and shares the ref `left` with the screen: the
// words that were leaving into a blank go on from where they were (`out`), and
// how the words on it came in (`came`, slideChange) says how they leave.
//   -> { shown: the content to draw, out: what is leaving, or null — wordsOut's,
//        and in a ghost `own` (it leaves the words alone), `whole` (they leave
//        with it, unless in pieces) and `came` —, onAnimationEnd: for the
//        element that wears the fade }
export function useWordsOut(content, on = true, left = null, exit = null) {
    const track = useRef({ was: null, out: null }).current;
    const [, redraw] = useState(0);
    const [ghost] = useState(() => {
        if (exit === null) return null;
        const at = performance.now(), { out, came } = left.current;
        const going = wordsLeft(out, content, at, exit || undefined) || (exit && { from: content, ms: exit, gone: 0, at, whole: true });
        return going ? { ...going, own: exit > 0, came } : null;
    });
    track.out = on ? wordsOut(track.was, content, track.out, performance.now()) : ghost;
    if (on && left && track.out) left.current.out = track.out;
    track.was = content;
    return {
        shown: track.out ? track.out.from : content,
        out: track.out,
        // Not the words' own entrance, which bubbles up here.
        onAnimationEnd: (e) => { if (track.out && e.target === e.currentTarget) { track.out = null; redraw((n) => n + 1); } },
    };
}
