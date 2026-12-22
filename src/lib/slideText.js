// What a slide's text needs before it is drawn (ScreenRenderer): whether
// there is any, which of the two lyric transitions may split it into pieces,
// and its capitals once it is split. Pure and tiny: every output loads it.

// Whether a slide has words to draw. The introduction and a part with no
// lyrics ([Ministração], a solo) have none, so no text element either: a
// theme's band or block stayed on the screen, an empty box (DEZ-103).
// `more`: a second edition, or the slide's twin — a screen with Anotações
// draws the musicians' note of a part with no lyrics ("// só violão").
export const drawsText = (slide, more) => Boolean(slide?.text || more);

// Foco aleatório ("focus") and Revelar por linha ("lines") animate pieces of
// the lyrics; "" is every other case, drawn whole. Letters in degradê are
// always whole: their colour is the text element's background cut by the
// letters (background-clip: text), and a piece with a mask or a filter is a
// layer of its own that the cut leaves out — the lyrics were invisible on
// the projector (DEZ-132). They fade in instead (Esmaecer).
export const lyricsEffect = (content, style, still) =>
    (!still && content.kind === "lyrics" && !style.text_color_2 && ["focus", "lines"].includes(style.transition) ? style.transition : "");

// The theme's capitals (text_case) written into the words, as the CSS writes
// them, for lyrics split into letters: each letter is then a box of its own,
// and to the CSS every box starts a word ("capitalize" gave ALL CAPITALS).
// A word goes on through its accents, digits and one apostrophe (d'água); found
// whole, with no lookbehind: an older tablet or TV on the network has none.
export const cased = (text, how) => (how === "upper" ? text.toUpperCase()
    : how === "capitalize" ? text.replace(/[\p{L}\p{N}](?:['’]?[\p{L}\p{M}\p{N}])*/gu, (w) => w[0].toUpperCase() + w.slice(1)) : text);
