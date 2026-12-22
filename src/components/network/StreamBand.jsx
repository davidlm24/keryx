import React from "react";
import { bandStyles } from "@/lib/streamCaption";

// The Transmissão band: the caption (streamCaption) as OBS lays it over the
// camera, styled by the page's options (streamOptions: the band's colour and
// opacity, the text size, the position, the reference). The page and the
// preview in Configurações draw this same piece; `unit` is what its sizes are
// in (bandStyles), so the preview is the output.
export default function StreamBand({ caption, opts, scale = 1, unit }) {
    if (!caption) return null;
    const { band, text, ref } = bandStyles(opts, caption.text, scale, unit);
    return (
        <div key={caption.key} className="kx-stream-band" style={{
            position: "absolute", ...band, color: "#fff",
            textAlign: "center", animation: "kx-stream-in 240ms ease-out",
        }}>
            <div style={{ ...text, lineHeight: 1.22, fontWeight: 500, whiteSpace: "pre-line", textWrap: "balance" }}>{caption.text}</div>
            {opts.show_ref && caption.ref && <div style={{ ...ref, letterSpacing: "0.04em", color: "rgba(255,255,255,0.72)" }}>{caption.ref}</div>}
        </div>
    );
}
