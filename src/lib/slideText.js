// What a slide's text needs before it is drawn (ScreenRenderer): whether
// there is any, which of the two lyric transitions may split it into pieces,
// its capitals once it is split, and how the last words leave when the slide
// after them has none. Pure and tiny: every output loads it.
import { currentSlide, mainLayer } from "../../shared/live-state.mjs";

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

// What each transition lasts when the theme chose no length (screen.css).
export const NATURAL_MS = { fade: 400, slide: 350, focus: 360, lines: 300, cut: 0 };
// The theme's transition in ms, 0 for Corte ("none": an old theme's).
export const transitionMs = (style) => (["cut", "none"].includes(style?.transition) ? 0 : Number(style?.transition_ms) || NATURAL_MS[style?.transition] || 400);

// The song's beginning drawn as its title (introMode "title").
export const introTitle = (content) => Boolean(content.intro && content.introMode === "title" && content.title);

// A song with only the background on screen: a slide with no words and no
// picture ([Instrumental]), or the introduction.
const blank = (content) => {
    const slide = currentSlide(content);
    return content.kind === "lyrics" && !introTitle(content) && !slide?.text && !slide?.image_url;
};

// The last words fade out into a blank slide, in the theme's own time (owner
// 2026-12-26; the one exception to "moving the slide never fades", exitFade.js):
// `was` is what the screen drew before `now`, `out` what is fading already.
// -> { from: the content whose words leave, ms, at, gone } or null (nothing
// leaves: a cut, another item, words that come in, a screen that opened on the
// blank). `at`: when it began; `gone`: how much of it went by already.
export function wordsOut(was, now, out, at = 0) {
    if (!was || !now || was.startedAt !== now.startedAt || !blank(now)) return null;
    if (blank(was)) return out;
    const ms = transitionMs({ ...was.style, ...currentSlide(was)?.style });
    return ms ? { from: was, ms, at, gone: 0 } : null;
}

// The screen taken off (Esc, Tela preta) while they were still leaving: its
// ghost, on the blank `now`, goes on with the fade `out` from where it was;
// `room`: the time the ghost has, when its own fade leaves the words alone
// (nothingAfter) — what is left of them goes faster rather than be cut.
export function wordsLeft(out, now, at, room = Infinity) {
    if (!out || at >= out.at + out.ms || !wordsOut(out.from, now)) return null;
    const done = (at - out.at) / out.ms;
    const ms = Math.round(Math.min(out.ms, room / (1 - done)));
    return { ...out, ms, gone: Math.round(done * ms) };
}

// The screen `was` left for `now` with no words after its own: Esc, Limpar,
// Encerrar, the song's Fim, or a song that begins with only the background.
// Not under a clip (nobody saw the words), nor for whatever takes their place
// (a picture, a timer, Tela preta): there the whole screen fades, as ever. A
// screen black by its own Sem item da lista (`ruled`, applyRule) has nothing.
export function nothingAfter(was, now) {
    const layer = mainLayer(now);
    return !was.video && (layer === "none" || (layer === "black" && Boolean(now.ruled)) || (layer === "content" && now.content.startedAt !== was.content.startedAt && blank(now.content)));
}

// The slide on air (`key`) since `at`; `rapid`: it came less than 300 ms after
// the one before, so a transition made of pieces is left out. Timed by the slide
// on air: words still leaving into a blank (`leaving`) keep what they had, and
// after the introduction ("…:i") there were no words to replace.
export const slideKey = (content) => `${content.startedAt}:${content.intro ? "i" : content.index}`;
export const slideChange = (was, key, at, leaving) =>
    (was.key === key ? was : { key, at, rapid: leaving ? was.rapid : at - was.at < 300 && !was.key.endsWith("i") }); // the first one: {} has no `at`

// The words that leave last leave as they came in (owner 2026-12-26): each
// letter out of focus (Foco aleatório), each line closing (Revelar por linha),
// all inside the exit's own time. `effect`: lyricsEffect; `came`: the
// slideChange of the words `key`, leaving since `at`. "" fades them whole:
// drawn whole, after a rapid change, or still coming in (they would jump).
export const leavesIn = (effect, came, key, style, at) =>
    (effect && came.key === key && !came.rapid && at - came.at >= transitionMs(style) ? effect : "");
