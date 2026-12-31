import React, { Suspense, lazy } from "react";
import "./screen.css";
import GeneratorBackground from "./GeneratorBackground";
import VideoStill from "./VideoStill";
import FundoVideo from "./FundoVideo";
import AlertBar from "./AlertBar";
import { mainLayer, currentSlide, nextSlide, toolTime, airedAt, layerHidden, layerLocked, LAYER_ORDER } from "@shared/live-state.mjs";
import { FONT_MAP, getTextEffect, typography } from "@/lib/deviceStyles";
import { sizeCqw } from "@/lib/textSize";
import { fontStack } from "@/lib/fonts";
import LiveMediaView from "@/components/projection/LiveMediaView";
import LiveVideo from "@/components/projection/LiveVideo";
import { noticeTime, fileAt, clockOf, noticeHasGround } from "@/lib/console/notice";
import { ringBell } from "@/lib/bell";
import { usePrefs } from "@/hooks/useUser";
import { verseSegments, withoutVerseMarks } from "@/lib/verseMarks";
import { refLine, refVersion } from "@/lib/bibleDisplay";
import { fitScale, fitSearch, clampShift, lineRoom, LINE_MIN } from "@/lib/screenFit";
import { drawsText, lyricsEffect, cased, introTitle, slideKey, slideChange, nothingAfter, leavesIn } from "@/lib/slideText";
import ChordedLines, { twinFor } from "@/components/network/ChordedLines";
// An Escola bíblica activity is rare on air: its view loads on demand, out
// of every output's first load (scripts/bundle-budget.cjs; its stylesheet
// stays in App.jsx's list). One that did not come draws the slide's text.
const ActivityView = lazy(() => import("./ActivityView").catch(() => ({ default: ({ content }) => <Content content={content} showTitle={false} still /> })));
// A song in Karaokê (owner 2026-12-26): its drawing comes on demand too, asked
// for as soon as such a song is on air or prepared (its introduction covers the
// wait). Until it is here, and if it cannot come, the slide is drawn whole, as
// any song's; it is asked for again at the next slide.
let Karaoke = null, karaokeComing = null;
const bringKaraoke = () => { karaokeComing ||= import("./Karaoke").then((m) => { Karaoke = m.default; }).catch(() => { karaokeComing = null; }); return karaokeComing; };
import { useContentFit, watchFit } from "@/hooks/useBoxFit";
import { useExitGhost } from "@/hooks/useExitGhost";
import { useWordsOut } from "@/hooks/useWordsOut";
import { useLiveNow } from "@/hooks/useLiveState";
import { screenExitMs, pageExitMs, bgOf } from "@/lib/exitFade";
import { idleBackground, idleLookOf, idleMedia, idleText } from "@shared/idleLook.mjs";

// The projected screen as a pure function of a live-state document (or a
// console's local copy of one): the projector window renders it full-screen
// (fill) and the console's monitors render it in a box, so a preview is the
// output scaled down. `now` is the live clock (useLiveNow) for timers and
// countdowns; without one (the console's monitors and previews) the screen
// keeps its own, ticking only while it draws something that counts, so the
// console around it never re-renders by the second; a fixed `now` is a still
// frame. `preview` keeps media from playing (a poster instead) and
// audio silent. `plain` draws a song in Karaokê slide by slide (the Palco, the
// Pastor). `motion` is the console's Programa monitor: still a muted
// preview, but videos (the media layer and the video channel) really play,
// in step with the screens, so the monitor mirrors the projector; every
// other preview draws the clip's poster over the rest, as the clip is there.
//
// Transições (owner 2026-10-16, Rodada F2): what leaves the screen fades
// out over what is under it — Esc and Limpar, Tela preta and Logo coming
// and going, a video a new sound stopped — for as long as the live state
// says (src/lib/exitFade.js). The screen drawn before stays on top as a
// ghost going transparent, its video still playing as its volume comes down.
// What a clip of the video channel covered never fades there: nobody saw it.
// The outputs always fade (the audience sees them, whatever this computer's
// reduced-motion setting); the console's Programa monitor fades unless the
// operator asked for less motion; a still preview cuts.
export default function ScreenRenderer(props) {
    const { state, logoUrl = "", preview = false, motion = false, fill = false, className = "" } = props;
    const cls = `ks ${fill ? "ks-fill" : "ks-box"} ${className}`;
    const ghost = useExitGhost(state, state?.rev, preview ? screenExitMs : pageExitMs, !preview || (motion && !calmComputer()));
    const left = React.useRef({ came: {} }); // the words drawn, for their ghost: `out`, leaving into a blank slide (useWordsOut), and how they came in (slideChange)
    const ownNow = useLiveNow(1000, props.now === undefined && countsTime(state));
    const now = props.now ?? ownNow;
    if (!state) return <div className={cls}><Idle logoUrl={logoUrl} /></div>;
    return (
        <div className={cls}>
            <Screen {...props} now={now} left={left} />
            {ghost && (
                <div key={ghost.key} className="ks-ghost" style={{ animationDuration: `${ghost.ms}ms` }} aria-hidden="true">
                    <Screen {...props} now={now} left={left} state={ghost.from} ghost={ghost} under={state} />
                </div>
            )}
        </div>
    );
}

// Whether a screen draws something that counts by the second: a clock, a
// timer or stopwatch, an aviso (its countdown, its files in turn), an
// activity (Discussão's timer).
function countsTime(state) {
    const layer = state ? mainLayer(state) : "none";
    if (layer === "tool") return state.tool.mode !== "freetext";
    if (layer === "communication") return true;
    return layer === "content" && Boolean(currentSlide(state.content)?.activity);
}

const calmComputer = () => typeof window !== "undefined" && Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);

// One screen of a live-state view. As a ghost (the screen before a change,
// fading out over `under`, the screen now) it starts nothing of its own — no
// entrance transition, no chime or track, no playlist moving on — and leaves
// out what the screen under it draws the same way (its Fundo, its Aviso
// rápido); its media keeps playing, its volume going down with the fade.
function Screen({ state, now, logoUrl = "", preview = false, motion = false, audio = !preview, ghost = null, under = null, left, plain = false }) {
    // The item's title on top of the slide: the item's choice (style.title),
    // else the theme's, stamped at send; this legacy church pref is only the
    // fallback for content no theme dressed (Rodada B 2026-10-14).
    const showTitle = usePrefs().show_item_title;
    const layer = mainLayer(state);
    if (layer === "black") return <div className="ks-black" />;
    const underLayer = under ? mainLayer(under) : null;
    // Over everything but the Tela preta, the Logo included (owner 2026-12-27,
    // DEZ-390). A ghost leaves it to the screen under it, unless that one is
    // black: there it goes out with the rest. The key keeps the bar the same
    // one as the Logo comes and goes, so it does not make its entrance again.
    const alertBar = (!ghost || underLayer === "black") && <AlertBar key="alert" alert={ghost && state.alert ? { ...state.alert, look: { ...(state.alert.look || {}), entrance: "none" } } : state.alert} />;
    if (layer === "logo") return <><div className="ks-logo-screen">{logoUrl && <img src={logoUrl} alt="" />}</div>{alertBar}</>;

    const still = (preview && !motion) || Boolean(ghost);
    const sound = audio && !ghost;
    const covered = underLayer === "black" || underLayer === "logo";
    const sameFundo = Boolean(ghost) && !covered && bgKey(state, layer) === bgKey(under, underLayer);
    const fadeOut = ghost ? { at: ghost.at, until: ghost.until } : null;
    // The look layers stack in the program's one order, top first (LAYER_ORDER).
    const z = (k) => 10 * (LAYER_ORDER.length - LAYER_ORDER.indexOf(k));
    // Nothing on air: the Fundo layer stays on screen (Esc takes the text
    // and the media, not the Fundo); the idle look only when there is none.
    const fundo = Boolean(state.background) && !layerHidden(state, "background");
    return (
        <>
            {!sameFundo && <div className="ks-z" style={{ zIndex: z("background") }}><Background state={state} layer={layer} preview={preview} motion={motion} /></div>}
            <div className="ks-z" style={{ zIndex: z("content") }}>
                {layer === "none" && !fundo && !sameFundo && (state.idle === "black" ? <div className="ks-black" /> : <Idle logoUrl={logoUrl} wallpaper={state.idle === "background" ? state.idleUrl : null} dim={state.idleDim} blur={state.idleBlur} look={state.idleLook} preview={preview} motion={motion} />)}
                {layer === "content" && !layerHidden(state, "content") && (state.content.kind === "presentation"
                    ? <Presentation content={state.content} still={still} />
                    : currentSlide(state.content)?.activity
                    ? <Suspense fallback={null}><ActivityView content={state.content} now={now} audio={sound} look={activityLook(state.content, showTitle, still)} /></Suspense>
                    : <Lyrics content={state.content} plain={plain} showTitle={showTitle} still={still} fades={!still && !(preview && calmComputer())} left={left} exit={ghost && (nothingAfter(state, under) ? ghost.ms : 0)} />)}
                {layer === "tool" && <Tool tool={state.tool} now={now} />}
                {layer === "tool" && sound && state.tool.bell && now >= state.tool.endsAt && now - state.tool.endsAt < 4000 && <Chime key={state.tool.endsAt} />}
                {layer === "communication" && <Communication comm={state.communication} now={now} logoUrl={logoUrl} preview={preview} motion={motion} audio={sound} />}
                {layer === "media" && (preview ? <MediaPoster media={state.media} motion={motion} /> : <LiveMediaView media={state.media} fadeOut={fadeOut} muted={!audio} />)}
            </div>
            {!preview && sound && layer === "content" && state.content.audio && (
                <audio key={state.content.startedAt} src={state.content.audio} autoPlay className="hidden" />
            )}
            {/* An output that hides the song's words (OutputPref Mostrar) still plays its track. */}
            {!preview && sound && state.track?.src && !(layer === "content" && state.content?.audio) && (
                <audio key={state.track.startedAt} src={state.track.src} autoPlay className="hidden" />
            )}
            {state.logo?.visible && logoUrl && layer !== "media" && !isPresentation(state, layer) && (
                <div className="ks-z" style={{ zIndex: z("logo") }}><img className={`ks-logo ks-${state.logo.size} ks-${state.logo.corner}`} style={logoLook(state.logo)} src={logoUrl} alt="" /></div>
            )}
            {preview && state.video && !(ghost && under?.video?.shownAt === state.video.shownAt && !covered) && (
                <div className="ks-vidcover"><MediaPoster media={state.video} motion={motion} /></div>
            )}
            <Overlays overlays={state.overlays} z={z("overlays")} />
            {alertBar}
        </>
    );
}

// What a view draws under its main layer (Background, and the idle look with
// nothing on air), as a key: a ghost leaves it out when the screen under it
// draws the same (a video Fundo would start over in the ghost).
function bgKey(state, layer) {
    if (!state) return "";
    // A presentation draws on black, as a picture of the Mídia (Background).
    if (layer === "media" || isPresentation(state, layer)) return "black";
    const hidden = layerHidden(state, "background");
    if (layer === "none") return state.background && !hidden ? `fundo:${bgOf(state)}` : `idle:${state.idle}:${state.idleUrl}:${state.idleDim}:${state.idleBlur}:${JSON.stringify(state.idleLook ?? null)}`;
    if (hidden && layer === "content") return "black";
    const cs = layer === "content" ? slideStyle(state.content) : null;
    const own = layer === "content" ? (layerLocked(state, "background") ? null : cs.background_image || cs.background_color)
        : layer === "tool" ? state.tool.style?.background_image
        : (state.communication.item.background_image || state.communication.item.background_color);
    if (own) return `own:${own}:${cs?.background_dim ?? ""}:${cs?.background_blur ?? ""}`;
    if (hidden || layer === "communication") return "black";
    return state.background ? `fundo:${bgOf(state)}` : "default";
}

// Nothing on air: the operator's wallpaper (cover, no logo over it: it was
// chosen instead of the logo), else the default gradient with the logo.
// The corner logo's own look (Camadas): opacity, a free width (% of the
// width) and its distance from the corner; without them, the CSS defaults.
function logoLook(logo) {
    const out = {};
    if (logo.opacity != null) out.opacity = logo.opacity;
    if (logo.width != null) { out.width = `${logo.width}cqw`; out.height = `${logo.width}cqw`; }
    if (logo.margin != null) {
        const m = `${logo.margin}cqw`;
        const [v, h] = String(logo.corner || "bottom-right").split("-");
        out[v] = m;
        out[h] = m;
    }
    return out;
}

// The Tela ociosa (Editor de telas › Tela ociosa, shared/idleLook.mjs): its
// fundo (the KERYX gradient unless a colour or a gradient of its own), the
// logo at its size and the words under it. No look = as it always was. A
// file of the library (Rodada Q6) is drawn under the logo, darkened by its
// dim; its video plays as the Fundo's does (an output and the Programa
// monitor; a still elsewhere), a plain element, never the media pool.
function Idle({ logoUrl, wallpaper, dim, blur, look, preview, motion }) {
    if (wallpaper) {
        // The wallpaper as it is, unless Aparência › Fundos gave it a dim or a blur.
        const look = bgLook({ kind: "image", dim: dim ?? 0, blur });
        return <><div className="ks-bg-img ks-idle-wall" style={{ backgroundImage: `url("${String(wallpaper).replace(/"/g, "%22")}")`, ...(blur ? { filter: look.image.filter, transform: look.image.transform } : {}) }} />{look.dim}</>;
    }
    const l = idleLookOf(look);
    const bg = idleBackground(l);
    const file = idleMedia(l);
    const size = l?.logo || "m";
    const words = idleText(l);
    const fileLook = file ? bgLook({ kind: file.kind, dim: file.dim }) : null;
    return (
        <>
            {file ? <>
                {file.kind === "video"
                    ? (!preview || motion ? <video key={file.value} className="ks-bg-video" style={fileLook.media} src={file.value} autoPlay loop muted playsInline /> : <VideoStill src={file.value} style={fileLook.media} />)
                    : <div className="ks-bg-img" style={{ backgroundImage: `url("${String(file.value).replace(/"/g, "%22")}")`, ...fileLook.image }} />}
                {fileLook.dim}
            </> : bg ? <div className="ks-bg-idle" style={{ background: bg }} /> : <div className="ks-bg-default" />}
            <div className={`ks-idle is-${size}`}>
                {logoUrl && size !== "none" && <img src={logoUrl} alt="" />}
                {words && <p className="ks-idle-text" style={{ fontFamily: FONT_MAP.sans }}>{words}</p>}
            </div>
        </>
    );
}

// Old rows saved Tailwind-style gradients ("to br"), which CSS ignores.
const SIDE = { t: "top", b: "bottom", l: "left", r: "right" };
const cssBackground = (v) => (typeof v === "string" ? v.replace(/\bto ([tblr])([tblr])?\b/g, (_m, a, b) => `to ${[a, b].filter(Boolean).map((x) => SIDE[x]).join(" ")}`) : v);

const isUrl = (v) => typeof v === "string" && (v.startsWith("http") || v.startsWith("data:") || v.startsWith("blob:") || v.startsWith("/"));

// The background under the content: the item's own (a song's image, a tool's
// or piece's), else the background layer, else the default gradient. Media
// and communication pieces with their own imagery paint over it.
// The content's style on the slide on screen: a song part with a theme of its
// own (slide.style, src/lib/console/songTheme.js) lays its look over the song's.
const slideStyle = (content) => {
    const own = currentSlide(content)?.style;
    return own ? { ...(content.style || {}), ...own } : content.style || {};
};

function Background({ state, layer, preview, motion }) {
    if (layer === "media" || isPresentation(state, layer)) return <div className="ks-black" />;
    // An aviso draws its own picture or colour, else black: never the Fundo
    // (owner 2026-11-09, noticeHasGround in notice.js).
    if (layer === "communication" && !noticeHasGround(state.communication.item)) return <div className="ks-black" />;
    // Camadas' eye on the Fundo: no Fundo, and no picture of a song's own
    // either; a tool's own look stays (it is its own, not the Fundo's).
    const hidden = layerHidden(state, "background");
    if (hidden && layer !== "tool" && layer !== "communication") return <div className="ks-black" />;
    const cs = layer === "content" ? slideStyle(state.content) : null;
    // The Fundo held by Camadas' padlock: a song's (or a part's) own
    // picture is not drawn over it. Avisos and tools keep their own look.
    const own = layer === "content" ? (layerLocked(state, "background") ? null : cs.background_image || cssBackground(cs.background_color))
        : layer === "tool" ? state.tool.style?.background_image
        : layer === "communication" ? (state.communication.item.background_image || cssBackground(state.communication.item.background_color))
        : null;
    const bg = own || null;
    const liveBg = !bg && !hidden && state.background ? state.background : null;
    if (bg) {
        if (isUrl(bg)) {
            // The item's own picture, with the dim and blur its background
            // brought from Fundos (style.background_dim/_blur).
            const st = layer === "content" ? cs : layer === "tool" ? state.tool.style : layer === "communication" ? state.communication.item : null;
            const look = bgLook({ kind: "image", dim: st?.background_dim, blur: st?.background_blur });
            return <><div className="ks-bg-img" style={{ backgroundImage: `url(${bg})`, ...(st?.background_blur ? { filter: look.image.filter, transform: look.image.transform } : {}) }} />{look.dim}</>;
        }
        return <div className="ks-layer" style={{ background: bg }} />;
    }
    if (liveBg) {
        if (liveBg.kind === "color") return <div className="ks-layer" style={{ background: liveBg.value }} />;
        const look = bgLook(liveBg);
        // A generated background: computed on the screen (GeneratorBackground),
        // moving on an output and on the Programa monitor, still elsewhere.
        if (liveBg.kind === "generator" && liveBg.gen) return <><GeneratorBackground gen={liveBg.gen} animate={!preview || motion} />{look.dim}</>;
        // A video plays the same way (Rodada O, item 11): on an output and the
        // Programa monitor; the Prévia, thumbnails and samples draw its still,
        // so one file is not decoded once per preview.
        if (liveBg.kind === "video") return <>{!preview || motion ? <FundoVideo src={liveBg.value} style={look.media} /> : <VideoStill src={liveBg.value} style={look.media} />}{look.dim}</>;
        return <><div className="ks-bg-img" style={{ backgroundImage: `url(${liveBg.value})`, ...look.image }} />{look.dim}</>;
    }
    return hidden ? <div className="ks-black" /> : <div className="ks-bg-default" />;
}

// The Fundo layer's own look (Camadas): fit, which part shows, blur (px at
// 1920 wide, so in cqw) and how dark; without them, the old look (cover,
// centred, .45 dark for pictures, none for videos).
const PX = 100 / 1920; // 1px of a 1920-wide screen, in cqw
function bgLook(bg) {
    const blur = bg.blur ? { filter: `blur(${(bg.blur * PX).toFixed(3)}cqw)`, transform: "scale(1.06)" } : {};
    const pos = bg.position || "center";
    const dim = bg.dim ?? (bg.kind === "video" || bg.kind === "generator" ? 0 : 0.45);
    return {
        image: { backgroundSize: bg.fit || "cover", backgroundPosition: pos, backgroundRepeat: "no-repeat", ...blur },
        media: { objectFit: bg.fit || "cover", objectPosition: pos, ...blur },
        dim: dim > 0 ? <div className="ks-bg-dim" style={{ background: `rgba(0, 0, 0, ${dim})` }} /> : null,
    };
}

const ANIM = { fade: "ks-anim-fade", slide: "ks-anim-slide", zoom: "ks-anim-zoom", crossfade: "ks-anim-fade", none: "", cut: "" };

function AnimatedLyrics({ text, effect }) {
    const lines = text.split("\n");
    const perLetter = effect === "focus" && Array.from(text).length <= 240;
    const segmenter = perLetter && typeof Intl.Segmenter === "function"
        ? new Intl.Segmenter(undefined, { granularity: "grapheme" }) : null;
    const graphemes = (value) => segmenter
        ? Array.from(segmenter.segment(value), (part) => part.segment)
        : Array.from(value);
    // Same sequence for the same text on the console and on every output.
    let seed = 2166136261;
    if (perLetter) for (const char of text) seed = Math.imul(seed ^ char.codePointAt(0), 16777619);
    const delay = () => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return seed / 4294967296;
    };
    return lines.map((line, lineIndex) => {
        const content = perLetter
            ? line.split(/(\s+)/).map((word, wordIndex) => {
                if (!word.trim()) return word && <span key={wordIndex} className="ks-blank">{word}</span>;
                return <span key={wordIndex} className="ks-word">{graphemes(word).map((character, index) => (
                    <span key={index} className="ks-letter" style={{ "--ks-delay": delay() }}>{character}</span>
                ))}</span>;
            })
            : line;
        return <React.Fragment key={lineIndex}>
            {lineIndex > 0 && "\n"}
            <span className={effect === "lines" ? "ks-reveal-line" : !perLetter ? "ks-focus-line" : undefined}
                style={{ "--ks-delay": lines.length > 1 ? lineIndex / lines.length : 0 }}>{content}</span>
        </React.Fragment>;
    });
}

function textStyle(style) {
    const color = style.text_color || "#ffffff";
    const base = { fontFamily: fontStack(style.font_family) };
    if (style.text_color_2) {
        return { ...base, backgroundImage: `linear-gradient(to right, ${color}, ${style.text_color_2})`, WebkitBackgroundClip: "text", backgroundClip: "text", WebkitTextFillColor: "transparent", color };
    }
    return { ...base, color, ...getTextEffect(style.text_effect || "shadow", color) };
}

// Camadas' extra text look: how see-through, how wide, a box
// behind it (a band across the screen or a block around the text) and a fine
// vertical nudge (% of the screen's height, in cqw); the theme's typography
// (weight, italic, capitals, underline, justify, line and letter spacing,
// outline) is typography().
const rgba = (hex, a) => { const n = parseInt(String(hex || "#000000").slice(1), 16); return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`; };
function textExtra(style) {
    const out = typography(style);
    if (style.text_opacity != null) out.opacity = style.text_opacity;
    if (style.text_max_width != null) out.maxWidth = `${style.text_max_width}%`;
    if (style.text_box === "block" || style.text_box === "band") {
        out.boxDecorationBreak = "clone";
        out.WebkitBoxDecorationBreak = "clone";
        if (!style.text_color_2) out.backgroundColor = rgba(style.text_box_color, style.text_box_opacity ?? 0.55);
        out.padding = style.text_box === "band" ? "1.4cqw var(--ks-br) 1.4cqw var(--ks-bl)" : "1.2cqw 2.4cqw";
        out.borderRadius = style.text_box === "band" ? 0 : "1cqw";
        if (style.text_box === "band") { out.alignSelf = "stretch"; out.marginInline = "calc(-1 * var(--ks-bl)) calc(-1 * var(--ks-br))"; out.maxWidth = "none"; }
    }
    return out;
}

// Bible slides carry "16 Porque Deus… 17 Porque…": the numbers become marks.
// Which ones is src/lib/verseMarks.js (by: the slide's marks, else its label).
function verseNodes(text, numbers, by) {
    if (numbers === "hide") return withoutVerseMarks(text, by);
    const segs = verseSegments(text, by);
    if (segs.length === 1 && segs[0].n === null) return text;
    return segs.flatMap((x, i) => (x.n === null ? [x.text] : [<sup key={i}>{x.n}</sup>, x.text]));
}

// The text always fits the screen (owner 2026-10-29, mockup "O texto sempre
// cabe na tela", F1–F4 = A). Two measures, after layout and again when the
// screen is resized, the text's size changes (an output's Escala) or the
// fonts arrive:
// - width, a song only: one line of the lyrics is one line on screen (owner
//   2026-10-14); when the longest does not fit the text's box the slide's
//   font shrinks (fitScale, down to FIT_MIN), and only a line too long even
//   then wraps. The natural width is a hidden copy (`probe`, white-space pre);
// - height, every text: the slide's whole column (part name, picture, text,
//   the two editions, the reference) fits the safe area — .ks-content's
//   padding inside the output's Margens — at the largest share of its size
//   that does (fitSearch, by halves: a smaller font rewraps). It is
//   --ks-size times that share, and --ks-h for the small lines.
// The theme's fine nudge then moves the text only inside that area
// (clampShift). Nothing is ever cut at the screen's edge.
const FIT_MIN = LINE_MIN;
const NO_FIT = { scale: 1, wrap: false, h: 1, shift: null };
// The theme's Margem (owner 2026-10-30, M = A): text_margin cqw each side,
// 7/8 of it above and below; none set = screen.css's 8cqw / 7cqw.
function marginVars(m) {
    if (m === "" || m == null) return {};
    const n = Math.min(20, Math.max(0, Number(m)));
    return Number.isFinite(n) ? { "--ks-mx": `${n}cqw`, "--ks-my": `${((n * 7) / 8).toFixed(2)}cqw` } : {};
}

function useFit(on, lines, size, nudge, deps) {
    const boxRef = React.useRef(null);
    const textRef = React.useRef(null);
    const probeRef = React.useRef(null);
    const [fit, setFit] = React.useState(NO_FIT);
    const measure = React.useCallback(() => {
        const box = boxRef.current;
        if (!on || !box) return;
        const text = textRef.current;
        const set = (h) => { box.style.setProperty("--ks-size", `${size * h}cqw`); box.style.setProperty("--ks-h", String(h)); };
        set(1);
        box.style.translate = "none";
        // Width: the song's longest line (as before the height).
        let scale = 1, wrap = false;
        const probe = probeRef.current, span = probe?.previousElementSibling;
        if (lines && text && probe && span) {
            span.style.fontSize = "";
            text.classList.remove("is-wrap");
            const bs = getComputedStyle(box), ts = getComputedStyle(text);
            const contentW = box.clientWidth - parseFloat(bs.paddingLeft) - parseFloat(bs.paddingRight);
            const avail = lineRoom(contentW, ts);
            const natural = probe.offsetWidth;
            scale = fitScale(avail, natural, FIT_MIN);
            wrap = natural * scale > avail + 1;
            if (scale < 1) span.style.fontSize = `${scale}em`;
            text.classList.toggle("is-wrap", wrap);
        }
        // Height: the column's items (a display: contents wrapper holds them).
        const bs = getComputedStyle(box), r = box.getBoundingClientRect();
        const areaTop = r.top + parseFloat(bs.paddingTop), areaBottom = r.bottom - parseFloat(bs.paddingBottom);
        const items = [...(box.firstElementChild?.children || [])];
        const extent = () => {
            let top = Infinity, bottom = -Infinity;
            for (const el of items) { const b = el.getBoundingClientRect(); if (b.height) { top = Math.min(top, b.top); bottom = Math.max(bottom, b.bottom); } }
            return top === Infinity ? { top: areaTop, bottom: areaTop } : { top, bottom };
        };
        const room = areaBottom - areaTop;
        const h = items.length ? fitSearch((f) => { set(f); const e = extent(); return e.bottom - e.top <= room + 1; }) : 1;
        set(h);
        // The nudge, % of the screen's height in cqw (width units), in px.
        const screenW = box.closest(".ks")?.getBoundingClientRect().width || r.width;
        const e = extent();
        const shift = nudge ? Math.round(clampShift((nudge * 0.5625 * screenW) / 100, e.top, e.bottom, areaTop, areaBottom)) : 0;
        box.style.translate = shift ? `0 ${shift}px` : "";
        setFit((f) => (Math.abs(f.scale - scale) > 0.004 || f.wrap !== wrap || Math.abs(f.h - h) > 0.004 || f.shift !== shift ? { scale, wrap, h, shift } : f));
    }, [on, lines, size, nudge]);
    // The box (a resize, the output's Margens) and the text itself (the
    // output's Escala changes its size, not the box's).
    React.useLayoutEffect(() => (on ? watchFit(measure, boxRef.current, textRef.current) : undefined), [on, measure, ...deps]);
    return { boxRef, textRef, probeRef, fit: on ? fit : NO_FIT };
}

// The words of the item on air: a song in Karaokê (content.stage.karaoke) in its
// column, anything else its slide (Content). Never the column on a screen with
// Cifra, Anotações or Nome da parte, for a slide with a picture, in letters in
// degradê (one gradient over the whole text), nor `plain` (the Palco's and the
// Pastor's drawings). The column owns how the words come, go and leave: neither
// the theme's transition nor the fade into a blank slide is played over it.
function Lyrics({ plain, ...props }) {
    const { content, showTitle, still, fades, left, exit } = props;
    const on = !plain && content.kind === "lyrics" && Boolean(content.stage?.karaoke);
    // The slide drawn whole while the drawing was coming, and for how long: only
    // that one is taken over as it stands, anything after it comes in as ever.
    const [late, redraw] = React.useState({});
    const drawn = React.useRef({});
    const key = slideKey(content);
    if (drawn.current.key !== key) drawn.current = { key, at: performance.now() };
    React.useEffect(() => {
        if (!on || Karaoke) return undefined;
        let here = true;
        bringKaraoke().then(() => { if (here && Karaoke) redraw({ key: drawn.current.key, ms: performance.now() - drawn.current.at }); });
        return () => { here = false; };
    }, [on, content.index]);
    const style = slideStyle(content);
    const { chords, labels, annotations } = content.show || {};
    if (!on || !Karaoke || chords || labels || annotations || introTitle(content) || currentSlide(content)?.image_url || style.text_color_2) return <Content {...props} />;
    return <Karaoke content={content} titled={style.title === "hide" ? false : style.title === "show" || showTitle} still={still} calm={!still && !fades} ghost={exit !== null} late={late.key === key ? late.ms : 0} left={left}
        look={{ text: textStyle(style), extra: textExtra(style), vars: marginVars(style.text_margin), band: style.text_box === "band", nudge: style.text_nudge || 0, size: sizeCqw(style.font_size), pos: style.text_position || "middle", align: style.text_align || "center" }} />;
}

// still: a preview that does not move (the Prévia, thumbnails, samples) —
// the text without its transition; the Programa and the outputs keep it.
// content.show (an output's own settings, prefState): `labels` draws the
// part's name over the slide, `chords` the lyrics' chords over the syllables.
// fades: the last words fade out into a blank slide (useWordsOut); without it
// (a still, a monitor asked for less motion) they cut; a ghost ends the fade it
// caught half way (`left`).
// exit: null but in a ghost: how long it has when no words come after its own
// (nothingAfter), else 0. In a theme on Foco aleatório or Revelar por linha the
// words then leave in pieces, as they came (leavesIn; owner 2026-12-26): the
// letters and lines run the exit themselves (.ks-leaves) and the ghost fades
// only what is around them (.ks-own), so nothing on them fades twice. A blank
// slide does the same in the theme's time, on the element already drawn.
function Content({ content: now, showTitle = true, still = false, fades = false, left, exit = null }) {
    const { shown: content, out, time, onAnimationEnd } = useWordsOut(now, fades, left, exit);
    const style = slideStyle(content);
    // The item's own choice (Camadas) wins over the church's (showTitle).
    const current = currentSlide(content); // null in the introduction
    const slide = current || { text: "" };
    // A part with no lyrics (Ministração, a solo): only the background, no title.
    const silent = content.kind === "lyrics" && !slide.text && !slide.image_url;
    const titled = silent ? false : style.title === "hide" ? false : style.title === "show" ? true : showTitle;
    // A number in cqw (Rodada HF2); a preset's name reads as its number.
    const size = sizeCqw(style.font_size);
    const align = style.text_align || "center";
    const pos = style.text_position || "middle";
    const change = React.useRef({});
    change.current = slideChange(change.current, slideKey(now), performance.now(), out);
    React.useEffect(() => { if (left && exit === null && !out) left.current.came = change.current; });
    const effect = lyricsEffect(content, style, still && !out);
    const leaves = out ? leavesIn(effect, out.came || left.current.came, slideKey(content), style, out.at) : "";
    const textEffect = still ? leaves : change.current.rapid ? "" : effect;
    const anim = still || textEffect || (change.current.rapid && ["focus", "lines"].includes(style.transition))
        ? "" : ANIM[style.transition ?? "fade"] ?? "ks-anim-fade";
    const bible = content.kind === "bible";
    const lyrics = content.kind === "lyrics";
    const show = content.show || {};
    const chorded = lyrics && current ? twinFor(content.stage, content.index, slide.text, { chords: show.chords, annotations: show.annotations }) : null;
    const reference = slide.ref || content.ref?.reference || content.title;
    const key = `${content.startedAt}:${content.index}`;
    // Two editions: each block says its sigla, so the reference drops it.
    const pair = bible && slide.pair?.text ? slide.pair : null;
    const refMode = pair && style.ref_line !== "none" ? "plain" : style.ref_line;
    const words = drawsText(slide, pair || chorded);
    const split = leaves && words;
    const goes = out && (split || !out.whole);
    const leave = goes ? `${split ? "ks-leaves" : "ks-goes"} ${out.own ? "ks-own" : ""}` : "";
    const { boxRef, textRef, probeRef, fit } = useFit(words, lyrics, size, style.text_nudge || 0, [key, slide.text, pair?.text, chorded, show.labels, refMode, style.pair, style.font_family, style.text_max_width, style.text_box, style.text_case, style.font_weight, style.font_style, style.letter_spacing, style.line_height, style.text_outline_px, style.text_position, style.verse_numbers, style.text_margin]);
    const body = bible ? verseNodes(slide.text, style.verse_numbers, slide.marks || slide.label) : chorded ? <ChordedLines chorded={chorded} effect={textEffect} /> : slide.text;
    // Before the first measure the nudge is as the theme says (cqw); then
    // the measured one, held inside the safe area (px).
    const shift = fit.shift === null ? (style.text_nudge ? `0 ${(style.text_nudge * 0.5625).toFixed(2)}cqw` : null) : fit.shift ? `0 ${fit.shift}px` : null;
    // The song's beginning as its title (owner 2026-11-12, introMode
    // "title"): its name, the artist under it, in the theme's look; a long
    // name shrinks until it fits the safe area (T = A).
    const introOn = introTitle(content);
    const introRef = React.useRef(null);
    useContentFit(introRef, `${content.startedAt}:${content.title}:${content.artist || ""}:${size}:${style.font_family}:${style.text_margin}`, introOn);
    if (introOn) {
        return (
            <div ref={introRef} className={`ks-content ks-al-center ks-pos-middle ${leave}`} style={{ "--ks-size": `calc(${size}cqw * var(--fit, 1))`, ...marginVars(style.text_margin), ...time }} onAnimationEnd={onAnimationEnd}>
                <div key={`${content.startedAt}:intro`} className={anim} style={{ display: "contents" }}>
                    <div className="ks-text ks-intro" style={{ ...textStyle(style), ...textExtra(style) }}>
                        <span>{content.title}</span>
                        {content.artist && <span className="ks-intro-artist">{content.artist}</span>}
                    </div>
                </div>
            </div>
        );
    }
    return (
        <>
            {!bible && titled && content.title && <div className={`ks-title ${goes ? "ks-goes" : ""}`} style={{ fontFamily: fontStack(style.font_family), ...time }}>{content.title}</div>}
            <div ref={boxRef} className={`ks-content ks-al-${align} ks-pos-${pos} ${bible ? "ks-bible" : ""} ${leave}`} style={{ "--ks-size": `${size * fit.h}cqw`, "--ks-h": fit.h, ...marginVars(style.text_margin), ...(shift ? { translate: shift } : {}), ...time }} onAnimationEnd={onAnimationEnd}>
                <div key={key} className={anim} style={{ display: "contents", ...(style.transition_ms ? { "--ks-tr": `${Math.round(style.transition_ms)}ms` } : {}) }}>
                    {show.labels && !bible && slide.label && <div className="ks-chorus">{slide.label}</div>}
                    {isUrl(slide.image_url) && <img className={`ks-slide-img ${slide.text ? "" : "is-alone"}`} src={slide.image_url} alt="" />}
                    {/* A second edition (slide.pair, Rodada P): two blocks, beside
                        or under each other (style.pair), each with its sigla. */}
                    {pair ? (
                        <div className={`ks-pair is-${style.pair || "side"}`}>
                            {[[body, refVersion(reference)], [verseNodes(pair.text, style.verse_numbers, pair.marks || slide.label), pair.version]].map(([b, v], i) => (
                                <div key={i} className="ks-text" style={{ ...textStyle(style), ...textExtra(style) }}>{b}{v && <span className="ks-sigla">{v}</span>}</div>
                            ))}
                        </div>
                    ) : words && (
                        <div ref={textRef} className={`ks-text ${lyrics ? `ks-lines ${fit.wrap ? "is-wrap" : ""}` : ""}`} style={{ ...textStyle(style), ...textExtra(style) }}>
                            {lyrics ? <>
                                <span className={`ks-fit ${textEffect ? "ks-lyrics-animated" : ""}`} style={fit.scale < 1 ? { fontSize: `${fit.scale}em` } : undefined}>{textEffect && !chorded ? <AnimatedLyrics text={cased(slide.text, style.text_case)} effect={textEffect} /> : body}</span>
                                <span ref={probeRef} className="ks-fit-probe" aria-hidden="true">{chorded ? <ChordedLines chorded={chorded} /> : body}</span>
                            </> : body}
                        </div>
                    )}
                    {bible && refLine(reference, refMode) && <div className="ks-ref" style={{ color: style.text_color || "#ffffff" }}>{refLine(reference, refMode)}</div>}
                </div>
            </div>
        </>
    );
}

// A presentation (a PDF's pages, Rodada F3): the page on air whole on the
// screen, on black, as the PDF draws it — no theme, no item title, no Fundo
// behind it (Background) and no corner logo over it, as a picture of the
// Mídia. It fades in when it goes on air; a page turns at once, as in a PDF
// viewer (a fade through black flashed between white pages), with the next
// page already loaded. Previews show it without the fade.
const isPresentation = (state, layer) => layer === "content" && state.content?.kind === "presentation";
function Presentation({ content, still = false }) {
    const slide = currentSlide(content);
    const next = nextSlide(content);
    if (!isUrl(slide?.image_url)) return null;
    return (
        <div key={content.startedAt} className={`ks-pres ${still ? "" : "ks-anim-fade"}`}>
            <img src={slide.image_url} alt={slide.label || content.title || ""} />
            {!still && isUrl(next?.image_url) && <img className="ks-pres-next" src={next.image_url} alt="" aria-hidden="true" />}
        </div>
    );
}

// The theme's look for an Escola bíblica activity (ActivityView.jsx): the
// same font, colour, effect, size, title and transition as the text.
function activityLook(content, showTitle, still) {
    const style = slideStyle(content);
    return {
        text: textStyle(style), font: { fontFamily: fontStack(style.font_family) }, color: style.text_color || "#ffffff", size: `${sizeCqw(style.font_size)}cqw`,
        titled: style.title === "hide" ? false : style.title === "show" ? true : showTitle, upper: style.text_case === "upper",
        anim: still ? "" : ANIM[style.transition ?? "fade"] ?? "ks-anim-fade",
    };
}

// A free text on screen: shrinks until it fits the safe area (T = A).
function FreeText({ text, color }) {
    const boxRef = React.useRef(null);
    useContentFit(boxRef, String(text || ""));
    return <div ref={boxRef} className="ks-tool"><div className="ks-free" style={color}>{text}</div></div>;
}

function Tool({ tool, now }) {
    const style = tool.style || {};
    const color = { color: style.text_color || "#ffffff", fontFamily: fontStack(style.font_family) };
    if (tool.mode === "freetext") return <FreeText text={tool.text} color={color} />;
    if (tool.mode === "clock") {
        const d = new Date(now);
        return (
            <div className="ks-tool" style={color}>
                <div className="ks-tool-v">{d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}</div>
                <div className="ks-tool-date">{d.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" })}</div>
            </div>
        );
    }
    const ms = toolTime(tool, now);
    const done = tool.mode === "timer" && ms === 0;
    return (
        <div className="ks-tool" style={color}>
            <div className="ks-tool-lab">{tool.mode === "timer" ? "Tempo restante" : "Cronômetro"}</div>
            <div className={`ks-tool-v ${done ? "ks-done" : ""}`}>{clockOf(ms)}</div>
        </div>
    );
}

// Communication pieces (CommunicationVideo rows, src/lib/console/notice.js):
// the time counts from the shared start, so every screen shows the same
// second. The piece brings its own look — text size, font, colour, effect
// and position, a background image, colour, video or a loop of files, the
// church logo in a corner — and, on outputs that play sound (`audio`), its
// background audio and the alert chime.
const NOTICE_CQW = { small: "3.4cqw", medium: "4.2cqw", large: "5cqw", xlarge: "6.2cqw", xxlarge: "7.6cqw" };

function Communication({ comm, now, logoUrl, preview, motion, audio }) {
    const item = comm.item || {};
    const boxRef = React.useRef(null);
    const elapsed = Math.max(0, now - airedAt(comm));
    const t = noticeTime(item, elapsed);
    const urgent = item.type === "countdown" && t !== null && t > 0 && t <= 10_000;
    const file = fileAt(item.files, elapsed);
    const video = file?.file.type === "video" ? file.file.url : !file && isUrl(item.background_video) ? item.background_video : null;
    const picture = file?.file.type === "image" ? file.file.url : null;
    const playing = !preview || motion;
    const ts = textStyle(item);
    const heading = item.text || (item.type === "countdown" || item.type === "timer" ? "" : item.title);
    // A long aviso shrinks until it fits the safe area (T = A); the count
    // ticking never re-measures, only the aviso, its text and its look.
    useContentFit(boxRef, `${comm.startedAt}:${heading}:${item.subtext || ""}:${item.font_size || ""}:${item.type || ""}:${t !== null}`);
    return (
        <>
            {picture && <><div key={file.index} className="ks-bg-img" style={{ backgroundImage: `url(${picture})` }} /><div className="ks-bg-dim" /></>}
            {video && <><video key={`${video}${file?.index ?? ""}`} className="ks-bg-video" src={video} autoPlay={playing} loop={!file || file.count === 1} muted playsInline preload="metadata" /><div className="ks-bg-dim" /></>}
            {audio && !comm.hushed && isUrl(item.background_audio) && <audio key={comm.startedAt} src={item.background_audio} autoPlay loop className="hidden" />}
            {audio && item.sound_alert && <Chime key={comm.startedAt} />}
            <div ref={boxRef} className={`ks-comm ks-comm-${item.type || "announcement"} ks-al-${item.text_position_h || "center"} ks-pos-${item.text_position_v || "middle"}`} style={{ "--ks-size": `calc(${NOTICE_CQW[item.font_size] || NOTICE_CQW.large} * var(--fit, 1))` }}>
                {item.type === "attention" && <div className="ks-comm-flag">Atenção</div>}
                {heading && <div className="ks-comm-t" style={ts}>{heading}</div>}
                {t !== null && <div className={`ks-comm-big ${urgent ? "ks-urgent" : ""}`} style={ts}>{clockOf(t)}</div>}
                {item.subtext && <div className="ks-comm-s" style={ts}>{item.subtext}</div>}
            </div>
            {item.show_logo && logoUrl && <img className={`ks-logo ks-medium ks-${item.logo_position || "top-left"}`} src={logoUrl} alt="" />}
            {comm.playlist && <div className="ks-media-count">{comm.playlistIndex + 1} / {comm.playlist.length}</div>}
        </>
    );
}

// The church's chime (on or off, its volume: Configurações, on the profile).
function Chime() {
    const prefs = usePrefs();
    React.useEffect(() => { ringBell({ on: prefs.chime_on, volume: prefs.chime_volume }); }, []); // eslint-disable-line react-hooks/exhaustive-deps
    return null;
}

const KIND_LABEL = { video: "Vídeo", youtube: "YouTube", image: "Imagem", gif: "GIF", pdf: "Apresentação", powerpoint: "Apresentação", audio: "Áudio" };

function MediaPoster({ media, motion = false }) {
    const image = media.kind === "image" || media.kind === "gif";
    const moving = motion && (media.kind === "video" || media.kind === "youtube");
    return (
        <div className="ks-media">
            {image && <img src={media.url} alt="" />}
            {moving && <LiveVideo item={media} muted className="ks-vidcover-v" />}
            {!image && !moving && media.poster && <><img src={media.poster} alt="" /><div className="ks-media-chip">{KIND_LABEL[media.kind] || media.kind}</div></>}
            {!image && !moving && !media.poster && <><div className="ks-media-kind">{KIND_LABEL[media.kind] || media.kind}</div><div className="ks-media-t">{media.title || media.url}</div></>}
            {media.playlist && <div className="ks-media-count">{media.playlistIndex + 1} / {media.playlist.length}</div>}
        </div>
    );
}

function Overlays({ overlays, z }) {
    const shown = (overlays || []).filter((o) => o && o.enabled !== false);
    if (shown.length === 0) return null;
    return (
        <div className="ks-overlays" style={{ zIndex: z }}>
            {shown.map((o) => {
                const style = { left: `${o.x ?? 0}%`, top: `${o.y ?? 0}%`, width: `${o.width ?? 20}%`, opacity: o.opacity ?? 1, zIndex: o.z_index ?? 10 };
                if (o.type === "logo" || o.type === "image") return <div key={o.id} className="ks-ov" style={style}><img src={o.content} alt="" /></div>;
                if (o.type === "announcement" || o.type === "text") return <div key={o.id} className="ks-ov ks-ov-text" style={style}>{o.content}</div>;
                return null;
            })}
        </div>
    );
}
