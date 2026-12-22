import React, { useLayoutEffect, useRef } from "react";
import { createPool } from "@/lib/mediaPool";

// The Fundo's clip while it plays (an output, the Programa monitor): muted,
// on a loop, in an element that goes from the screen to the copy fading out
// over the next one (both change places in one React commit), so the fade
// starts on the frame the church was seeing. A new element had nothing to
// show until the file loaded, and then began at the start (DEZ-205). A pool of
// its own: the media's (LiveVideo) holds the videos on air, by the same urls.
const clips = createPool({
    create: (url) => Object.assign(document.createElement("video"), { className: "ks-bg-video", muted: true, loop: true, playsInline: true, autoplay: true, src: url }),
    dispose(el) { el.removeAttribute("src"); el.load(); },
});

export default function FundoVideo({ src, style }) {
    const box = useRef(null), clip = useRef(null);
    useLayoutEffect(() => {
        const el = clip.current = clips.claim(src);
        box.current.append(el);
        el.play().catch(() => { /* taken out before it started */ });
        return () => clips.release(el);
    }, [src]);
    // The Fundo on air follows its own settings (bgLook) while it plays.
    useLayoutEffect(() => { Object.assign(clip.current.style, { filter: "", transform: "" }, style); });
    return <div ref={box} className="ks-layer" />;
}
