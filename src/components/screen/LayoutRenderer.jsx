import React, { useEffect, useMemo, useRef, useState } from "react";
import ScreenRenderer from "./ScreenRenderer";
import LiveVideo from "@/components/projection/LiveVideo";
import VideoStill from "./VideoStill";
import { useLiveNow } from "@/hooks/useLiveState";
import AlertBar from "./AlertBar";
import ChordedLines, { twinFor, Transpose } from "@/components/network/ChordedLines";
import { hasInlineChords } from "@/lib/chords";
import { transposeChords, transposeKey } from "@/utils/chordTranspose";
import { stageLines } from "@/lib/activity";
import { typeLabel } from "@/lib/console/setlist";
import { FONT_MAP, typography } from "@/lib/deviceStyles";
import { fontStack } from "@/lib/fonts";
import { useBoxFit } from "@/hooks/useBoxFit";
import { layoutContext, elementState, elementText, elementItems, noItemsText, elementHasContent, elementLabel, grownRect, alertDock, layoutHasTimer, layoutTicks, slidePage, fillLook, coversDrawing, TEXT_TYPES } from "@/lib/layouts";
import { ALERT_DEFAULTS } from "@/lib/outputPrefs";
import { stageCue, timesLeft, timesWord } from "@shared/live-state.mjs";
import "@/components/network/net.css";

// The Mensagem ao palco's strip, in cqw like the Aviso rápido's M.
const STAGE_H = 5.4;
import "./layout.css";

const isUrl = (v) => typeof v === "string" && (v.startsWith("http") || v.startsWith("data:") || v.startsWith("/"));
// Every family a theme offers (Rodada C, fase d2: the designs knew three).
const FONT = { ...FONT_MAP, mono: 'ui-monospace, "Cascadia Mono", Consolas, monospace' };

// A layout (src/lib/layouts.js) drawn on a screen: the Palco or Pastor
// output, a network screen, the console's Prévia rail (`embed`) and the
// editor's canvas (`ghost`: each element at the rect it edits, never grown;
// what is not drawn now is the editor's to outline — owner 2026-12-16, E1 =
// A: it was drawn faint over the rest). Sized in container units from its own box, so
// every surface shows the same picture in proportion; `scale` is the
// output's Escala do texto. `children` go on top. A Projeção element draws
// `screenState` (the output's view of the live state, src/lib/outputPrefs.js
// prefState; the live state itself by default) with ScreenRenderer, playing
// sound when `audio`; with a timer element in the layout it leaves the
// full-screen tool layer out (the timer is in the element instead).
// `alert`: the Aviso rápido this screen draws (Rodada E3), over the whole
// drawing in the screen's look, never inside the Projeção element; left
// undefined (the Pastor), the element draws what its state has, as before.
// Without `nowMs` (the console's previews and the editor's canvas) it keeps
// its own clock, ticking only while something in it counts (layoutTicks), so
// its clocks and timers count by themselves and the rest is drawn once.
// `motion`: an embedded drawing plays its Projeção element (a video Fundo, a
// moving generator, the transitions) only when asked — the Multiview's
// moving tile; every other preview is a still frame (owner 2026-11-09).
// `teacher`: the Palco's or the Pastor's drawing, with an Escola question's
// answer; left out, it is the class's (layoutContext, DEZ-343).
export default function LayoutRenderer({ layout, live, screenState, alert, stage, nowMs: givenNow, logoUrl = "", upcoming = [], hasService, church = null, scale = 1, teacher = false, embed = false, motion = false, ghost = false, audio = false, children }) {
    const ownNow = useLiveNow(1000, givenNow === undefined && layoutTicks(layout, live, stage));
    const nowMs = givenNow ?? ownNow;
    // `scale` (Escala do texto) rides along so the lyrics' fit is measured again.
    const ctx = useMemo(() => ({ ...layoutContext({ live, now: nowMs, upcoming, hasService, church, elements: layout.elements, teacher }), scale, givenNow, teacher }), [live, nowMs, givenNow, upcoming, hasService, church, scale, layout.elements, teacher]);
    const base = screenState === undefined ? live : screenState;
    const screen = useMemo(() => {
        let s = base?.tool && layoutHasTimer(layout) ? { ...base, tool: null } : base;
        if (alert !== undefined && s?.alert) s = { ...s, alert: null };
        return s;
    }, [base, layout, alert]);
    // A new song starts untransposed (the Cifra and the chorded words).
    const [transpose, setTranspose] = useState(0);
    const songKey = ctx.content?.startedAt ?? null;
    useEffect(() => { setTranspose(0); }, [songKey]);

    const bg = layout.background;
    const songImage = bg.song_image && isUrl(ctx.song?.background_image) ? ctx.song.background_image : "";
    const image = songImage || (isUrl(bg.image) ? bg.image : "");
    const style = { ...(scale !== 1 ? { "--kp-text": scale } : {}), ...(bg.color ? { background: bg.color } : {}) };
    // Each element's state now (elementState; a band reads its neighbours').
    const states = {};
    for (const el of layout.elements) states[el.id] = elementState(el, ctx, { logoUrl, elements: layout.elements });
    const isShown = (o) => states[o.id] === "shown";
    // The Aviso rápido beside a band at its edge (owner 2026-11-12): above
    // the Palco's bar, the lyrics making room; a pill stays in the middle.
    const look = { ...ALERT_DEFAULTS, ...(alert?.look || {}) };
    const dock = alert?.message && look.style !== "pill" ? alertDock(layout.elements, look.position, isShown) : null;
    const cut = new Set(dock?.cut || []);
    const cutSide = look.position === "bottom" ? "bottom" : "top";
    const kaH = { s: 4.6, m: 6, l: 7.8 }[look.size] || 6;
    // The Mensagem ao palco (`stage`: the Palco and the Pastor pass the live
    // state's; owner 2026-11-30): a strip under the top band, the lyrics
    // making room as for the Aviso rápido, only while there is one — any
    // design, the church's saved ones included.
    const cue = stage === undefined ? null : stageCue(stage, nowMs);
    const cueDock = cue ? alertDock(layout.elements, "top", isShown) : null;
    const cueCut = new Set(cueDock?.cut || []);
    const covered = coversDrawing(screen, { teacher, ghost });
    return (
        <div className={`kl ${embed ? "kl-box" : "kl-fill"}`} style={style}>
            {image && <div className="kl-bg" style={{ backgroundImage: `url(${image})`, "--kl-dim": bg.dim }} />}
            {layout.elements.map((el) => {
                // An element hidden by its eye, left out by its rule or with
                // nothing to say is out of the drawing (the editor outlines it).
                const state = states[el.id];
                if (state !== "shown") return null;
                // "Ocupa o lugar vazio": on the screen only (the editor keeps the rect it edits).
                const rect = el.grow && !ghost ? grownRect(el, layout.elements, isShown) : el;
                const byCue = cueCut.has(el.id);
                return <Element key={el.id} el={el} rect={rect} cut={byCue ? "top" : cut.has(el.id) ? cutSide : ""} kaH={byCue ? STAGE_H : kaH} ctx={ctx} state={state} logoUrl={logoUrl} embed={embed} motion={motion} transpose={transpose} setTranspose={setTranspose} screen={screen} audio={audio} />;
            })}
            {alert && !covered && (dock && (dock.top || dock.bottom)
                ? <div className="kl-alert" style={{ top: `${dock.top}%`, bottom: `${dock.bottom}%` }}><AlertBar alert={alert} /></div>
                : <AlertBar alert={alert} />)}
            {cue && (
                <div className="kl-alert" style={{ top: `${cueDock?.top || 0}%` }}>
                    <div className={`kl-stage ${cue.over ? "is-over" : ""} ${cue.flash ? "is-flash" : ""}`} role="status">
                        <b>Palco</b><span className="kl-stage-t">{cue.text}</span>{cue.clock && <span className="kl-stage-c">{cue.clock}</span>}
                    </div>
                </div>
            )}
            {covered && <div className="kl-screen kl-cover"><ScreenRenderer fill state={screen} now={ctx.givenNow} logoUrl={logoUrl} preview={embed} /></div>}
            {children}
        </div>
    );
}

function Element({ el, rect = el, cut = "", kaH = 6, ctx, state, logoUrl, embed, motion, transpose, setTranspose, screen, audio }) {
    const shown = state !== "off" && state !== "rule";
    const has = state === "shown" || (state !== "empty" && elementHasContent(el, ctx, { logoUrl }));
    // A presentation's page in "Letra atual" / "Próximo slide" (Rodada F3): its picture.
    const page = el.type === "current" ? slidePage(ctx.current) : el.type === "next" ? slidePage(ctx.next) : "";
    const showPage = page && !(el.type === "next" && el.props.show === "text");
    const body = !has ? null : el.type === "band" ? <span className="kl-band-in" /> : showPage ? <img className="kl-page" src={page} alt="" /> : TEXT_TYPES.has(el.type) ? <TextBody el={el} ctx={ctx} transpose={transpose} /> : <Body el={el} ctx={ctx} logoUrl={logoUrl} embed={embed} motion={motion} transpose={transpose} setTranspose={setTranspose} screen={screen} audio={audio} cut={cut} />;
    const label = elementLabel(el, ctx);
    // The text bar's look (Rodada P, P8-3): italic, capitals, justify,
    // spacing and outline on the element; the underline on its body only
    // (is-u), since a decoration cannot be taken off the label under it.
    const { textDecoration, ...typo } = typography(el);
    const style = {
        ...typo,
        left: `${rect.x}%`, top: `${rect.y}%`, width: `${rect.w}%`, height: `${rect.h}%`,
        ...(cut ? { "--ka-h": `${kaH}cqw` } : {}),
        ...fillLook(el),
        "--s": el.size, fontFamily: fontStack(el.font, FONT), fontWeight: el.weight === "bold" ? 700 : 400,
        ...(el.color ? { color: el.color } : {}),
        // Its own opacity, only while it draws (hidden/ghost keep the
        // faint class's).
        ...(shown && has && Number(el.opacity) < 1 ? { opacity: el.opacity } : {}),
    };
    return (
        <div className={`kl-el kl-${el.type} kl-al-${el.align} kl-va-${el.valign} ${el.box ? "is-box" : ""} ${el.inline ? "is-inline" : ""} ${cut ? `is-cut-${cut}` : ""} ${el.type === "band" ? (el.y <= 0.5 ? "is-top" : el.y + el.h >= 99.5 ? "is-bottom" : "") : ""} ${textDecoration ? "is-u" : ""} ${!shown || body === null ? `is-hidden is-${shown ? "empty" : state}` : ""}`} style={style} data-el={el.id}>
            {label && el.type !== "band" && <small className="kl-lab">{label}</small>}
            {body}
        </div>
    );
}

// A text element's string; "Rótulo ao lado" splits a two-line one (the
// title and its artist) into the line and a smaller sub, all on one line.
// The Palco's `big` timer shrinks to its box: an hour, or a text (DEZ-290).
function TextBody({ el, ctx, transpose }) {
    const ref = useRef(null);
    let text = elementText(el, ctx);
    useBoxFit(ref, `${String(text).replace(/\d/g, 0)}:${el.size}:${el.font}:${ctx.scale}`, Boolean(el.props.big), true);
    // The Tom as the band plays it (the Cifra's transposition).
    if (el.type === "song_key" && transpose) text = transposeKey(text, transpose);
    if (!el.inline) return <div className="kl-v" ref={ref}>{text}</div>;
    const [head, ...rest] = String(text).split("\n");
    return <div className="kl-v">{head}{rest.length > 0 && <span className="kl-sub">{rest.join(" · ")}</span>}</div>;
}

// The count under the lyrics, on a clock of its own: it changes at the mark.
function Times({ live }) {
    const now = useLiveNow(250);
    return <span className="ns-line ns-times">{timesWord(timesLeft(live, now)?.n)}</span>;
}

// "Letra atual": the slide on air, shrunk until it fits its box whole
// (owner 2026-11-12: a long slide was cut at the bottom; useBoxFit); in the
// introduction its name, and an Escola question's answer under it.
function CurrentBody({ el, ctx, song, embed, transpose, setTranspose, cut = "" }) {
    const intro = Boolean(ctx.current?.intro);
    // The musicians' notes ("// suave") show unless the element says no (an
    // old design never named them: the Letra atual is the musicians').
    const chorded = !intro ? twinFor(song, ctx.index, ctx.current.text, { chords: el.props.chords, annotations: el.props.annotations !== false }) : null;
    const answer = intro ? [] : stageLines(ctx.current?.activity, ctx.step);
    const ref = useRef(null);
    // A song's line stays one line, as on the projection (a passage wraps).
    // Chords ride over the syllables and may wrap; a twin with notes only keeps the rule.
    const withChords = Boolean(chorded) && hasInlineChords(chorded);
    const oneLine = !intro && !withChords && (ctx.content?.kind ?? "lyrics") === "lyrics";
    // How many times still (//5x): never on a public screen. Standing still it
    // is the musicians' note it was written as, and goes with the Anotações.
    const rep = ctx.teacher && timesLeft(ctx.live, ctx.now);
    const times = rep && (rep.counts || el.props.annotations !== false);
    useBoxFit(ref, `${ctx.current.text || ""}:${ctx.index}:${intro}:${Boolean(chorded)}:${transpose}:${el.size}:${el.w}:${el.h}:${el.font}:${cut}:${ctx.scale}:${answer}:${Boolean(times)}`, true, oneLine);
    return (
        <>
            <div className="kl-v" ref={ref}>{chorded ? <ChordedLines chorded={chorded} transpose={transpose} songKey={song.song_key} /> : (ctx.current.text || (ctx.current.label ? <span className="ns-part">{ctx.current.label}</span> : ""))}{times && (rep.counts ? <Times live={ctx.live} /> : <span className="ns-line ns-note">{timesWord(rep.n)}</span>)}{answer.length > 0 && <span className="ns-answer">{answer.map((l) => <span key={l} className={l.startsWith("✓") || l.startsWith("Resposta") ? "is-right" : ""}>{l}</span>)}</span>}</div>
            {withChords && !embed && <aside className="kl-trans ns-trans" aria-label="Transposição"><Transpose value={transpose} onChange={setTranspose} /></aside>}
        </>
    );
}

// "Progresso dos slides" (owner 2026-11-14, mockup "Pontos do Palco"): while
// the lyrics follow a time (marks, Por tempo, the letra automática running)
// each slide is a segment, the passed ones full, the one on air filling with
// the time it has, in amber for its last seconds, with the time left; the
// first segment is the introduction when the song has one. Without a time
// (a slide moved by hand, a song with no marks, paused) the dots of before:
// nothing here pretends to know. `line` (the Palco's bar): the segments along
// the element's top edge, the time at its right.
const left = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
function Progress({ el, ctx, embed }) {
    const p = ctx.progress;
    const line = Boolean(el.props.line);
    const label = `Slide ${ctx.index + 1} de ${ctx.slides.length}`;
    // The bar's line without a time (owner 2026-11-16): the same segments
    // along the top, the passed ones full and the one on air lit, nothing
    // filling — never dots beside the Próximo, squeezed by a long title.
    if (!p && line) {
        return (
            <div className="kl-prog is-line" aria-label={label}>
                <div className="kl-segs">{ctx.slides.map((_, i) => <span key={i} className={`kl-seg ${i < ctx.index ? "is-done" : i === ctx.index && !ctx.intro ? "is-cur is-lit" : ""}`} />)}</div>
            </div>
        );
    }
    if (!p) return <div className="kl-dots" aria-label={label}>{ctx.slides.map((_, i) => <i key={i} className={i === ctx.index ? "is-on" : i < ctx.index ? "is-done" : ""} />)}</div>;
    const hasIntro = Number.isFinite(ctx.slides[0]?.start) && ctx.slides[0].start > 0;
    const seg = (i) => {
        const state = i < p.index ? "is-done" : i === p.index ? "is-cur" : "";
        return <span key={i} className={`kl-seg ${state} ${i === p.index && p.warn ? "is-warn" : ""} ${i === -1 ? "is-intro" : ""}`}>{i === p.index && <i className={`kl-fill ${embed ? "" : "is-smooth"}`} style={{ width: `${(p.frac * 100).toFixed(2)}%` }} />}</span>;
    };
    const rest = ctx.slides.map((_, i) => seg(i));
    const showLeft = p.left !== null && (line || el.w >= 18);
    return (
        <div className={`kl-prog ${line ? "is-line" : ""}`} aria-label={label}>
            <div className="kl-segs">{hasIntro && seg(-1)}{rest}</div>
            {showLeft && <span className={`kl-left ${p.warn ? "is-warn" : ""}`}>{left(Math.ceil(p.left))}</span>}
        </div>
    );
}

// The video on air in a "Com vídeo no ar" element (the Palco's, owner
// 2026-11-15): the file or the YouTube link itself, muted (the sound engine
// plays the sound), in step with the console, contained in the element's own
// box — whichever layer plays it (videoOnAir). A still in the editor's canvas
// and the console's previews.
function PalcoVideo({ video, embed, motion }) {
    if (embed && !motion) {
        return (
            <div className="kl-vid">
                {video.poster ? <img className="kl-vid-v" src={video.poster} alt="" draggable={false} /> : video.kind === "video" ? <VideoStill src={video.url} className="kl-vid-v" /> : null}
            </div>
        );
    }
    return <div className="kl-vid"><LiveVideo item={video} muted className="kl-vid-v" /></div>;
}

function Body({ el, ctx, logoUrl, embed, motion, transpose, setTranspose, screen, audio, cut }) {
    const song = ctx.song || {};
    switch (el.type) {
        case "screen":
            if (el.when === "video" && ctx.video) return <PalcoVideo video={ctx.video} embed={embed} motion={motion} />;
            return <ScreenRenderer fill state={screen} now={ctx.givenNow} logoUrl={logoUrl} preview={embed} motion={embed && motion} audio={audio && !embed} />;
        case "current":
            return <CurrentBody el={el} ctx={ctx} song={song} embed={embed} transpose={transpose} setTranspose={setTranspose} cut={cut} />;
        case "chords":
            return (
                <>
                    {!embed && <div className="kl-trans-row ns-chords-h"><Transpose value={transpose} onChange={setTranspose} /></div>}
                    <pre className="kl-pre">{transposeChords(song.chords, transpose, song.song_key)}</pre>
                </>
            );
        case "next_items": {
            const items = elementItems(el, ctx);
            if (!items.length) return <p className="kl-empty">{noItemsText(ctx)}</p>;
            return (
                <div className="kl-list">
                    {items.map((it, i) => (
                        <div key={it.id || i} className={`kl-item ${i === 0 ? "is-next" : ""}`}>
                            <b>{it.title || typeLabel(it.type)}</b>
                            <span>{typeLabel(it.type)}</span>
                        </div>
                    ))}
                </div>
            );
        }
        case "monitor": {
            // The congregation's screen, plus the chords and part names when
            // the element asks (the Pastor's Cifra / Nome da parte); its
            // video plays, muted, when it asks too (the Pastor's Vídeo,
            // owner 2026-11-15), only on the screen itself.
            const live = ctx.live?.content && (el.props.chords || el.props.labels || el.props.annotations) ? { ...ctx.live, content: { ...ctx.live.content, show: { chords: Boolean(el.props.chords), labels: Boolean(el.props.labels), annotations: Boolean(el.props.annotations) } } } : ctx.live;
            return <div className="kl-mon"><ScreenRenderer state={live} now={ctx.givenNow} logoUrl={logoUrl} preview motion={Boolean(el.props.video) && !embed} audio={false} /></div>;
        }
        case "progress":
            return <Progress el={el} ctx={ctx} embed={embed} />;
        case "logo":
            return <img className="kl-img is-contain" src={logoUrl} alt="" />;
        case "image":
            return isUrl(el.props.url) ? <img className={`kl-img ${el.props.fit === "contain" ? "is-contain" : ""}`} src={el.props.url} alt="" /> : null;
        default:
            return null;
    }
}
