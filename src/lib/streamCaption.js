// The Transmissão screen (/StreamView, an OBS Browser Source): what the
// lower third shows, from the live state. Text only (owner's decision
// 2026-10-10): lyrics, Bible passages with their reference and text slides.
// Media, videos, avisos and tools stay off the stream (OBS has the camera),
// and Tela preta, Logo, Limpar, Encerrar and the text hidden in Camadas
// clear it. Pure: tested in streamCaption.test.mjs.
import { mainLayer, currentSlide, layerHidden, revealStep } from "../../shared/live-state.mjs";
import { classText } from "./activity.js";
import { withoutVerseMarks as withoutMarks } from "./verseMarks.js";
import { refLine } from "./bibleDisplay.js";
import { bandBackground } from "./outputPrefs.js";

// -> null (nothing on the stream) or { key, kind, text, ref }:
//   key  changes with every slide (for the fade between them);
//   text the slide's text (lyrics keep their line breaks), without the words
//        an Escola activity still hides, as on the projector (DEZ-330);
//   ref  the passage's reference for Bible slides, else "".
export const streamCaption = (state) => captionOf(streamContent(state));

// The content the stream is showing, or null; its caption.
export const streamContent = (state) => (!state || mainLayer(state) !== "content" || state.video || layerHidden(state, "content") ? null : state.content);
export function captionOf(content) {
    const slide = currentSlide(content);
    const raw = classText(slide, revealStep(content)).trim();
    if (!raw) return null;
    const bible = content.kind === "bible";
    const text = bible ? withoutMarks(slide.text, slide.marks || slide.label) : raw;
    if (!text) return null;
    return {
        key: `${content.startedAt || 0}:${content.index || 0}`,
        kind: content.kind,
        text,
        // The reference as the church wants it on screen (style.ref_line).
        ref: bible ? refLine(String(slide.ref || content.title || "").trim(), content.style?.ref_line) : "",
    };
}

// The text's size step, so a long passage still fits the band: "l" up to
// ~90 characters, "m" up to ~180, "s" beyond.
export const captionSize = (text) => {
    const n = String(text || "").length;
    return n <= 90 ? "l" : n <= 180 ? "m" : "s";
};

// The band's styles (StreamBand.jsx) from the page's options (streamOptions:
// colour and opacity, text size, position). `u`: "v" on the page, which fills
// its window (vw, vh: OBS 28 to 30, on Chromium 103, have no container
// units), "cq" in Configurações' preview, a box: the same numbers in both.
const SIZE = { l: 3.4, m: 2.7, s: 2.1 };
export function bandStyles(opts, words, scale = 1, u = "v") {
    const w = (n) => `${n}${u}w`;
    const size = opts.size === "auto" ? captionSize(words) : opts.size;
    const place = opts.position === "middle" ? { top: "50%", transform: "translateY(-50%)" } : { [opts.position]: `6${u}h` };
    return {
        band: { left: w(6), right: w(6), ...place, padding: `${w(1.4)} ${w(2.2)}`, borderRadius: w(0.6), background: bandBackground(opts) },
        text: { fontSize: `calc(${w(SIZE[size])} * ${scale})` },
        ref: { marginTop: w(0.6), fontSize: `calc(${w(1.5)} * ${scale})` },
    };
}
