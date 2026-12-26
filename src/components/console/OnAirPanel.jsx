import React, { useEffect, useRef, useState } from "react";
import { dblSends, dblWord } from "./dblSend";
import { Empty, SrState } from "./kx";
import { useContextMenu } from "./ContextMenu";
import useKeepInView from "./useKeepInView";
import { AirSlideText, SlideText } from "./SlidesPanel";
import { stageAirSlide, liveStageId } from "@/lib/console/stage";
import { menuItem } from "@/lib/console/menuLabels";
import SlideEditPop, { songOnAir } from "./SlideEditPop";

// The No ar module (owner 2026-10-14, the strip under Holyrics' console):
// the slides of what is on air, whatever the Slides column holds, so the
// operator never loses the place while preparing the next item. A strip of
// cards when the module is wide and low (the band across the bottom of the
// window), a list in a column (console.css). It exists only while lyrics are
// on air: otherwise the dock folds it away (fitDock's gone, dock.js).
// A click prepares that slide (the Prévia), a double click puts it on air,
// as everywhere; ←/→ move it.
export default function OnAirPanel({ c, onSongSaved, onOpenSong }) {
    const menu = useContextMenu();
    const { cur, prev } = c;
    const air = cur?.content;
    const airId = liveStageId(cur);
    const slides = air?.slides || [];
    // The introduction (only the background until the first mark): no slide on air yet.
    const index = air && !air.intro ? air.index : -1;
    // A slide of this item waiting in the Prévia.
    const prevIndex = air && prev && (prev.airSlide || prev.id === airId) ? prev.index : -1;
    const listRef = useRef(null);
    // "Editar este slide…" (2026-11-12) on the song on air.
    const songId = songOnAir(air);
    const [editing, setEditing] = useState(null);
    useEffect(() => { setEditing(null); }, [songId]);
    const editAt = (i, el) => { if (songId && onSongSaved) setEditing({ songId, index: i, anchor: el }); };

    // The card on air and its neighbours stay in view, across or down
    // (0.2.18, useKeepInView): the strip moves at the next-to-last card.
    useKeepInView(listRef, ".is-air", [index, slides]);

    const pick = (i) => { if (air && i !== index) c.setPrev(stageAirSlide(air, i, airId)); };
    const go = (i) => { if (air) c.goTo(i); };

    if (!slides.length) return <Empty icon="list" title="Nenhum slide no ar">O que for ao ar aparece aqui, slide por slide.</Empty>;
    return (
        <div className="onair-b">
            <div ref={listRef} className="kx-cards onair-list">
                {slides.map((sl, i) => {
                    const cls = [i === index && "is-air", i === index + 1 && i !== prevIndex && "is-next", i === prevIndex && "is-prev"].filter(Boolean).join(" ");
                    return (
                        <button type="button" key={i} className={`onair-card kx-t ${cls}`} aria-current={i === index ? "true" : undefined} onClick={() => pick(i)} onDoubleClick={!dblSends() ? undefined : () => go(i)}
                            onKeyDown={(e) => { if (e.key === "F2" && songId && onSongSaved) { e.preventDefault(); editAt(i, e.currentTarget); } }}
                            onContextMenu={(e) => { const el = e.currentTarget; menu(e, { title: `Slide ${i + 1}`, items: [
                                ...(songId && onSongSaved ? [menuItem("editarSlide", { disabled: !String(sl.text || "").trim(), onSelect: () => editAt(i, el) })] : []),
                                menuItem("porNaPrevia", { disabled: i === index, onSelect: () => pick(i) }),
                                menuItem("enviarAoAr", { air: true, onSelect: () => go(i) }),
                            ] }); }} title={`${i === index ? (c.training ? "Treino" : "No ar") : `Pôr na prévia${dblWord(" · 2 cliques enviam")}`}\n\n${sl.text || sl.label || ""}`}>
                            <span className="kx-slide-n">{i + 1}</span><SrState cls={cls} />
                            {i === index ? <AirSlideText slide={sl} live={cur} /> : <SlideText slide={sl} />}
                        </button>
                    );
                })}
            </div>
            {editing && <SlideEditPop c={c} edit={editing} onClose={() => setEditing(null)} onSongSaved={onSongSaved} onOpenSong={onOpenSong} />}
        </div>
    );
}

// The module's header: the item on air and the slide it is at; minimized,
// also that slide's part (Estrofe, Refrão…), as Holyrics' folded strip.
export function onAirCount(c, min = false) {
    const air = c.cur?.content;
    if (!air?.slides?.length) return "";
    const sl = air.slides[air.index] || {};
    const label = min ? sl.label || (sl.is_chorus ? "Refrão" : "") : "";
    return `${air.title || "Sem título"} · ${air.index + 1}/${air.slides.length}${label ? ` · ${label}` : ""}`;
}
