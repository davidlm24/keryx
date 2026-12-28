import React, { useEffect, useMemo, useRef, useState } from "react";
import { dblSends, dblWord } from "./dblSend";
import Icon from "./Icon";
import { Btn, Empty, IconBtn, SrState, StateTag, onTabsKey } from "./kx";
import { useContextMenu } from "./ContextMenu";
import useKeepInView, { useFocusFollows } from "./useKeepInView";
import ClipTitle from "./ClipTitle";
import { stageAt, stageAirSlide, liveStageId } from "@/lib/console/stage";
import { lyricsOnAir } from "@/lib/console/dock";
import { menuItem } from "@/lib/console/menuLabels";
import { columnSource } from "@/lib/console/lastOnAir";
import SlideEditPop, { songOfStage, songOnAir } from "./SlideEditPop";
import { useLiveNow } from "@/hooks/useLiveState";
import { timesLeft, timesWord } from "@shared/live-state.mjs";

// The item in hand (owner 2026-10-14, as in Holyrics): the Prévia's slides
// whenever it holds an item, even one of a single slide; with nothing
// prepared, what is on air. What is on air stays in view in the No ar module
// (OnAirPanel). A click prepares (that slide goes to the Prévia); a double
// click puts that slide on air, besides "Enviar ao ar" and the arrows.
// `airTabs`: the No ar module is not on screen (the medium and narrow
// consoles, or in the tray): while lyrics are on air and another item is in
// the Prévia, the column has two tabs, No ar and Prévia (owner 2026-10-14,
// the small-screen review), so what is on air is one click away instead of a
// strip across the window. The tab only changes what the column shows; the
// keys do as always (←/→ on air, ↑/↓ the Prévia).
// With nothing prepared and nothing on air, the item Esc (or Limpar) took off
// stays (owner 2026-10-23, Rodada Q7, S4 = A; `c.last`, lastOnAir.js): a
// band says it left the air, no slide is green, the one where it stopped has
// the grey ring and "parou aqui"; a click prepares a slide, a double click
// sends it, and the footer's buttons move the "parou aqui".
export const handIsPrev = (prev) => Boolean(prev && !prev.theme && prev.slides.length);

export default function SlidesPanel({ c, onGo, airTabs = false, onSongSaved, onOpenSong }) {
    const menu = useContextMenu();
    const { cur, prev } = c;
    const air = cur?.content;
    const airId = liveStageId(cur);
    const fromPrev = handIsPrev(prev);
    // Another item in the Prévia while lyrics are on air: the two tabs.
    const twoItems = airTabs && fromPrev && lyricsOnAir(cur) && !(prev.airSlide || prev.id === airId);
    const [side, setSide] = useState("prev");
    // A new item prepared shows itself; the No ar tab is a click away.
    useEffect(() => { setSide("prev"); }, [prev?.id]);
    const showAir = twoItems && side === "air";
    const hand = fromPrev && !showAir;
    const source = columnSource({ hand, air, last: c.last });
    const gone = source === "last";
    // The kept item as a stage (its bookkeeping out), for the Prévia and a send.
    const lastStage = useMemo(() => { if (!c.last) return null; const { stopped: _s, key: _k, ...st } = c.last; return st; }, [c.last]);
    const slides = useMemo(() => (hand ? prev.slides : gone ? c.last.slides : air ? air.slides : []), [hand, prev, air, gone, c.last]);
    // The introduction (only the background until the first mark): no slide on air yet.
    const airAt = air && !air.intro ? air.index : -1;
    const index = hand ? prev.index : gone ? c.last.stopped : airAt;
    // The Prévia holds the item that is on air (another slide of it): mark both.
    const airIndex = hand && air && (prev.airSlide || prev.id === airId) ? airAt : -1;
    const listRef = useRef(null);
    // "Editar este slide…" (2026-11-12): the song these slides are of, and the
    // box open on one of them ({ songId, index, anchor }).
    const songId = hand ? songOfStage(prev) : gone ? songOfStage(c.last) : songOnAir(air);
    const [editing, setEditing] = useState(null);
    useEffect(() => { setEditing(null); }, [songId]);
    const editAt = (i, el) => { if (songId && onSongSaved) setEditing({ songId, index: i, anchor: el }); };

    // The slide in hand (or on air) and its neighbours stay in view: the
    // column moves at the next-to-last card (0.2.18, useKeepInView).
    useKeepInView(listRef, hand ? ".is-prev" : gone ? ".is-stopped" : ".is-air", [index, slides, hand, gone]);
    // A slide focused with Tab follows the green selection (↑/↓), so Enter
    // prepares the one highlighted.
    useFocusFollows(listRef, ".kx-slide", hand ? ".kx-slide.is-prev" : gone ? ".kx-slide.is-stopped" : ".kx-slide.is-air", [index, hand, gone]);

    const airWord = "is-air";
    const airLabel = c.training ? "Treino" : "No ar";
    const pos = slides.length ? `${hand ? "prévia" : gone ? "parou" : airLabel.toLowerCase()} ${index + 1}/${slides.length}` : "";
    // Where the air is: the footer's arrows move it, whatever the column shows.
    const airPos = air?.slides?.length ? `${air.index + 1}/${air.slides.length}` : "";
    const pick = (i) => {
        if (hand) c.setPrev(stageAt(prev, i));
        else if (gone) c.setPrev(stageAt(lastStage, i));
        else if (air && i !== air.index) c.setPrev(stageAirSlide(air, i, airId));
    };
    const go = (i) => {
        if (hand) onGo?.(stageAt(prev, i));
        else if (gone) onGo?.(stageAt(lastStage, i));
        else if (air) c.goTo(i);
    };

    return (
        <>
            {twoItems && (
                <div className="dock-tabs slides-tabs" role="tablist" aria-label="O que a coluna mostra" onKeyDown={onTabsKey}>
                    <button type="button" role="tab" aria-selected={showAir} tabIndex={showAir ? 0 : -1} className={`dock-tab ${showAir ? "is-on" : ""}`} onClick={() => setSide("air")} title={`${airLabel}: ${air.title || "Sem título"} · ${air.index + 1}/${air.slides.length}`} aria-label={`${airLabel}: ${air.title || "Sem título"}, slide ${air.index + 1} de ${air.slides.length}`}>
                        <span className="slides-dot is-air" aria-hidden="true" /><span className="slides-tab-w" aria-hidden="true">{airLabel}</span><ClipTitle className="slides-tab-t" text={air.title || "Sem título"} /><span className="slides-tab-n">{air.index + 1}/{air.slides.length}</span>
                    </button>
                    <button type="button" role="tab" aria-selected={!showAir} tabIndex={showAir ? -1 : 0} className={`dock-tab ${showAir ? "" : "is-on"}`} onClick={() => setSide("prev")} title={`Na prévia: ${prev.title || "Sem título"}`} aria-label={`Na prévia: ${prev.title || "Sem título"}`}>
                        <Icon name="prev" className="slides-prev-i" /><span className="slides-tab-w" aria-hidden="true">Prévia</span><ClipTitle className="slides-tab-t" text={prev.title || "Sem título"} />
                    </button>
                </div>
            )}
            {!slides.length && <Empty icon="list" title="Nenhum item em mãos">Clique num item da Setlist ou da Biblioteca.</Empty>}
            <div ref={listRef} className="kx-cards" style={{ overflow: "auto", flex: 1 }}>
                {slides.map((sl, i) => {
                    let cls = "";
                    if (hand) cls = [i === index && "is-prev", i === airIndex && airWord].filter(Boolean).join(" ");
                    else if (gone) cls = i === index ? "is-stopped" : "";
                    else cls = i === index ? airWord : i === index + 1 ? "is-next" : "";
                    const onAir = cls.includes(airWord);
                    return (
                        <button type="button" key={i} className={`kx-slide kx-t ${cls}`} aria-current={onAir ? "true" : undefined} onClick={() => pick(i)} onDoubleClick={!dblSends() ? undefined : () => go(i)}
                            onKeyDown={(e) => { if (e.key === "F2" && songId && onSongSaved) { e.preventDefault(); editAt(i, e.currentTarget); } }}
                            onContextMenu={(e) => { const el = e.currentTarget; menu(e, { title: `Slide ${i + 1}`, items: [
                                ...(songId && onSongSaved ? [menuItem("editarSlide", { disabled: !String(sl.text || "").trim(), onSelect: () => editAt(i, el) })] : []),
                                menuItem("porNaPrevia", { disabled: !hand && !gone && i === index, onSelect: () => pick(i) }),
                                menuItem("enviarAoAr", { air: true, onSelect: () => go(i) }),
                            ] }); }} title={`${onAir ? airLabel : `${gone && i === index ? "Parou aqui · " : ""}Pôr na prévia${dblWord(" · 2 cliques enviam")}`}\n\n${sl.text || sl.label || ""}`}>
                            <span className="kx-slide-n">{i + 1}</span><SrState cls={cls} />
                            {onAir ? <AirSlideText slide={sl} live={cur} /> : <SlideText slide={sl} stopped={gone && i === index} />}
                            <StateTag cls={cls} />
                        </button>
                    );
                })}
            </div>
            {editing && <SlideEditPop c={c} edit={editing} onClose={() => setEditing(null)} onSongSaved={onSongSaved} onOpenSong={onOpenSong} />}
            {/* The footer's arrows always move what is on air (←/→). Under the
                Prévia's slides they say so — "No ar", the air's own n/m — apart
                from the column's "prévia n/m", and go away with nothing on air
                (the design audit, C-06): a click meant for the prepared item
                must not read as stepping it. ↑/↓ walk the Prévia. */}
            <div className="slidesnav">
                {hand ? airPos && (
                    <span className="slidesnav-air" role="group" aria-label="Slide no ar">
                        <span className="slidesnav-lab"><span className="slides-dot is-air" aria-hidden="true" />{airLabel}</span>
                        <IconBtn name="skip-back" className="kx-btn-live" onClick={() => c.moveSlide(-1)} title="Slide anterior no ar · ←" />
                        <IconBtn name="skip-fwd" className="kx-btn-live" onClick={() => c.moveSlide(1)} title="Próximo slide no ar · →" />
                        <span className="kx-meta" title={`Slide ${air.index + 1} de ${air.slides.length} no ar`}>{airPos}</span>
                    </span>
                ) : gone ? (
                    // They move the "parou aqui", nothing on the screens: named so
                    // (UX-020, owner 2026-12-27), the glyphs of the air's arrows left
                    // out, and both fit beside "parou 10/12" at the 300 px minimum.
                    <>
                        <Btn disabled={index <= 0} onClick={() => c.moveLast(-1)} title="Marcar o slide anterior">Marcar anterior</Btn>
                        <Btn disabled={index >= slides.length - 1} onClick={() => c.moveLast(1)} title="Marcar o próximo slide">Marcar próximo</Btn>
                    </>
                ) : (
                    <>
                        <Btn className="kx-btn-live" disabled={!airPos} onClick={() => c.moveSlide(-1)} title="Slide anterior no ar · ←"><Icon name="skip-back" />Anterior</Btn>
                        <Btn className="kx-btn-live" disabled={!airPos} onClick={() => c.moveSlide(1)} title="Próximo slide no ar · →">Próximo<Icon name="skip-fwd" /></Btn>
                    </>
                )}
                <span style={{ flex: 1 }} />
                <span className="kx-meta">{pos}</span>
            </div>
        </>
    );
}

// A slide's label and its lines as the editor made them: each line stays one
// line and ends in "…" when the column is too narrow (owner 2026-10-14; the
// whole text is in the card's tooltip and in the Prévia).
// stopped: the slide where an item that left the air stopped ("parou aqui").
// times: how many times still ("3x"), beside the part's name.
export function SlideText({ slide, stopped = false, times = "" }) {
    const label = slide.label || (slide.is_chorus ? "Refrão" : "");
    const stop = stopped && <span className="kx-slide-stop">parou aqui</span>;
    // A presentation's page (Rodada F3): its picture and its name.
    if (!slide.text && slide.image_url) {
        return (
            <span className="kx-slide-body is-page">
                <img className="kx-slide-page" src={slide.image_url} alt="" loading="lazy" draggable={false} />
                {(label || stop) && <span className="kx-slide-lab">{label}{label && stop && " · "}{stop}</span>}
            </span>
        );
    }
    // A blank slide, a part with no lyrics: its name and "em branco" (owner 2026-12-26).
    if (!slide.text && label) {
        return (
            <span className="kx-slide-body is-silent">
                <span className="kx-slide-lab">{label}{stop && " · "}{stop}</span>
                <span className="kx-ln kx-ln-silent">em branco</span>
            </span>
        );
    }
    return (
        <span className="kx-slide-body">
            {(label || stop || times) && <span className="kx-slide-lab">{[label, times].filter(Boolean).join(" · ")}{label && stop && " · "}{stop}</span>}
            {String(slide.text || "").split("\n").map((line, i) => <span key={i} className="kx-ln">{line || " "}</span>)}
        </span>
    );
}

// The slide on air, here and in No ar: one that repeats (//5x) says how many
// times still while the playback leads, as the Palco does (owner 2026-12-26).
export function AirSlideText({ slide, live }) {
    const now = useLiveNow(250, Boolean(slide.again));
    const left = timesLeft(live, now);
    return <SlideText slide={slide} times={left?.counts ? timesWord(left.n) : ""} />;
}

// The title the Slides module shows in its header.
export function handTitle(c) {
    return handIsPrev(c.prev) ? c.prev.title : c.cur?.content?.title || c.last?.title || "";
}
