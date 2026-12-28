import React, { useContext, useMemo } from "react";
import Icon from "./Icon";
import { PanelGuard, Seg, TrainingContext } from "./kx";
import ScreenRenderer from "@/components/screen/ScreenRenderer";
import LayoutRenderer from "@/components/screen/LayoutRenderer";
import { PREF_OUTPUTS, prefState, prefVars, prefClass, ruleOf, ruleLabel, ruleSummary, designProps } from "@/lib/outputPrefs";
import { leftOutNow } from "@/lib/console/airScreens";
import { useOutputPref, useRailViews } from "@/hooks/useOutputPref";
import { clipOver, noClip } from "@/lib/clipOver";
import { useScreenDesign } from "@/hooks/useLayout";
import { useChurch } from "@/hooks/useChurch";
import { useLiveNow } from "@/hooks/useLiveState";
import { SCREEN_PAGES, nextItems, hasItems } from "@/lib/network/views";
import { textHidden } from "@/lib/console/caption";
import { tileStatus, motionTile, MV_COUNTS } from "@/lib/console/multiview";
import "@/components/screen/output-prefs.css";

// One quadrant: what is on air as `page` shows it, with that output's own
// settings, by the same rules as its page (OutputScreen; StageView and
// PastorView draw their own layout unless a Conteúdo choice turns them into
// a renderer view; an output with a layout, Ajustes › Layout, is drawn by
// LayoutRenderer like its page). Its label says which output and where it
// is on screen.
function Tile({ page, index, live, now, logoUrl, items, motion, look, statusOf, onPick, onRule, church }) {
    const { pref, theme } = useOutputPref(page);
    const { layout: drawing, own: saved } = useScreenDesign(page, pref);
    // A Conteúdo choice leaves the Palco's factory drawing out, as its page does.
    const layout = pref.content && !saved ? null : drawing;
    const own = !pref.content && SCREEN_PAGES.some((p) => p.key === page) ? page : null;
    const seen = useMemo(() => (own ? null : prefState(page, live, pref, theme)), [own, page, live, pref, theme]);
    const doc = useMemo(() => (PREF_OUTPUTS.includes(page) ? seen : noClip(seen)), [page, seen]);
    const vars = own ? null : prefVars(pref);
    // The text hidden in Camadas leaves this quadrant with the Fundo alone; the
    // Palco and the Pastor, drawn by their own design, still have it.
    const status = statusOf(page, Boolean(doc && textHidden(doc)));
    // What this output receives (O que esta tela recebe): the quadrant says
    // it; the Palco and the Pastor draw their own design.
    const rule = own ? null : ruleOf(pref, page);
    // What is on air that this output leaves out by its rule: the quadrant
    // says why it shows the papel de parede (owner 2026-10-27, P3 = A).
    const left = rule ? leftOutNow(page, rule, live) : null;
    const upcoming = useMemo(() => (layout ? nextItems(items, live?.session || null, 10) : []), [layout, items, live?.session]);
    let body;
    // A clip covers the screen's own drawing whole, as its page does (TabletVideoReceiver).
    if (layout && (own || (doc && !clipOver(doc).box))) body = <LayoutRenderer teacher={SCREEN_PAGES.some((p) => p.key === page)} layout={layout} live={live} screenState={own ? undefined : doc} {...designProps(page, live, pref, doc)} nowMs={now} logoUrl={logoUrl} upcoming={upcoming} hasService={hasItems(items)} church={church} scale={own ? pref.scale : 1} embed motion={motion} />;
    else if (doc) body = <ScreenRenderer plain={SCREEN_PAGES.some((p) => p.key === page)} state={doc} now={now} logoUrl={logoUrl} preview motion={motion} />;
    else body = <div className="kx-screen-empty">Nada no ar nesta saída</div>;
    return (
        <div className={`mx-tile ${vars ? prefClass(pref) : ""}`} style={vars || undefined} data-page={page}>
            {/* Each output keeps its 16:9 inside its quadrant, black bars where the
                quadrant is another shape (2 and 6 outputs): never cut at the sides. */}
            <div className="mx-fit"><PanelGuard name={`o quadro de ${look.name}`} resetOn={[live, pref, layout]}>{body}</PanelGuard></div>
            {left && <div className="mx-left" role="status" title={`${look.name} não recebe ${left.label} · mostra ${left.instead}`}><Icon name="warn" size={12} /><span>Não recebe {left.label} · {left.instead.replace(/^(o|a) /, "")}</span></div>}
            <div className={`mx-lbl ${status.state ? `is-${status.state}` : ""}`}>
                <button type="button" className="mx-pick kx-t" onClick={(e) => onPick(e, index)} title="Escolher a saída deste quadro" aria-label={`Quadro ${index + 1}: ${look.name} · escolher a saída`}>
                    <Icon name={look.icon} size={13} /><span className="mx-name">{look.name}</span>
                </button>
                {/* What it receives, changed right here (S2 = A). */}
                {rule && (onRule
                    ? <button type="button" className="mx-rule kx-t" aria-haspopup="menu" title={`${look.name} recebe: ${ruleSummary(rule)} · clique para mudar`} onClick={(e) => onRule(e, page, look.name)}>{ruleLabel(rule)}<Icon name="chevron-down" size={10} /></button>
                    : <span className="mx-rule" title={`${look.name} recebe: ${ruleSummary(rule)}`}>{ruleLabel(rule)}</span>)}
                <span className="mx-st">{status.text}</span>
            </div>
        </div>
    );
}

// The Programa as four outputs at once (src/lib/console/multiview.js;
// Programa › Multiview): in the Programa's place and size, a drop target and
// a right-click menu like it. `rows` are the output health rows (Saídas).
// Its clocks tick on its own clock (useLiveNow), never the console's; a
// given `now` is a still frame.
export default function MultiView({ live, now: givenNow, logoUrl, tiles, rows = [], items = [], state, className = "", onPick, onRule = null, onCount = null, dropProps, children, still = false }) {
    const ownNow = useLiveNow(1000, givenNow === undefined);
    const now = givenNow ?? ownNow;
    const looks = useRailViews();
    const church = useChurch();
    const moving = motionTile(tiles);
    const training = useContext(TrainingContext);
    return (
        <div className={`kx-mon prog mx ${state ? `is-${state}` : ""} ${className}`} {...dropProps}>
            <div className={`kx-mon-screen mx-grid is-n${tiles.length}`} role="group" aria-label="Multiview: as saídas com o que está no ar">
                {tiles.map((page, i) => (
                    <PanelGuard key={page} name={`o quadro de ${page}`} resetOn={[live]} frame={(body) => <div className="mx-tile" data-page={page}>{body}</div>}>
                        <Tile page={page} index={i} live={live} now={now} logoUrl={logoUrl} items={items} motion={!still && i === moving}
                            look={looks.find((l) => l.key === page) || { name: page, icon: "monitor" }} statusOf={(p, hidden) => tileStatus(p, rows, training, hidden)} onPick={onPick} onRule={onRule} church={church} />
                    </PanelGuard>
                ))}
                {/* Quantas telas (P4 = A): inside the screen, its top-right corner
                    (a tile's "Não recebe" warning is top-left), shown while the
                    mouse is over the monitor. It sat outside the screen before
                    and landed on the page's corner, never on the monitor. */}
                {onCount && (
                    <div className="mx-count">
                        <Seg small label="Quantas saídas o Multiview mostra" value={String(tiles.length)} options={MV_COUNTS.map((n) => [String(n), String(n)])} onChange={(v) => onCount(Number(v))} />
                    </div>
                )}
                {children}
            </div>
        </div>
    );
}
