import React, { useMemo, useRef, useState } from "react";
import { keryx } from "@/api/keryxClient";
import Icon from "./Icon";
import { Monitor, Panel, PanelGuard } from "./kx";
import PlayerBar from "./PlayerBar";
import MultiView from "./MultiView";
import { previewDoc } from "@/lib/console/previewDoc";
import { getDragStage, getDragStages, clearDragStage } from "@/lib/console/dragStage";
import { captionParts, pillState, TEXT_HIDDEN } from "@/lib/console/caption";
import { sequenceNow } from "@/lib/console/noticeList";
import { OUTPUT_VIEWS, nextItems, hasItems, previewSession } from "@/lib/network/views";
import LayoutRenderer from "@/components/screen/LayoutRenderer";
import { clipOver } from "@/lib/clipOver";
import { useScreenDesign } from "@/hooks/useLayout";
import { useChurch } from "@/hooks/useChurch";
import { prefState, prefVars, prefClass, alertOf, designProps } from "@/lib/outputPrefs";
import { outputsNotShowing } from "@/lib/console/airScreens";
import { useOutputPref, useOutputPrefRows } from "@/hooks/useOutputPref";
import "@/components/screen/output-prefs.css";
import { usePendingMedia } from "@/hooks/usePendingMedia";
import { pendingUrls } from "@/lib/pendingMedia";
import { keyHint } from "@/lib/console/keys";
import { airTip, endTip, alertCovered } from "@/lib/console/airActions";
import { usePrefs } from "@/hooks/useUser";
import ClipTitle from "./ClipTitle";
import { retryPages, usePagesProgress } from "@/hooks/usePagesBackfill";
import { presentationPreviewStatus } from "@/lib/presentation";
import { teacherNotes } from "@/lib/console/school";
import { sendBlock, LOCKED_SAY } from "@/lib/console/sendBlock";
import { noPlaybackLine, noPlaybackSay } from "@/lib/console/songStage";

export { captionParts, previewDoc };

// The same as one line: "Programa · Canto · 2/6" (Escola bíblica, Saídas).
export const captionOf = (doc, word) => {
    if (!doc) return word;
    const { title, pos } = captionParts(doc);
    return `${word} · ${title}${pos ? ` · ${pos}` : ""}`;
};

// An Escola bíblica material's notes for the teacher: the Prévia's, else
// what is on air (teacherNotes in school.js). Only in the console and on the
// stage screen, never on the projector.
export function TeacherNotes({ prev, cur }) {
    const n = teacherNotes(prev, cur);
    if (!n) return null;
    return (
        <div className="tnotes">
            <span className="kx-section">Notas do professor <span className="kx-count">· {n.title} · só no console e no palco</span></span>
            {n.slide && <p><b>{n.slide.label}:</b> {n.slide.text}</p>}
            {n.notes && <p>{n.notes}</p>}
        </div>
    );
}

// A glyph button of the pills (24 px; the name is its aria-label and tooltip).
const btn = ({ className = "", ...props }, icon) => <button type="button" className={`kx-btn kx-btn-icon kx-t ${className}`} {...props}><Icon name={icon} /></button>;
// The same with its word beside the glyph where the screen is wide enough
// (console.css shows `.pp-w` by a container query); the button's name is
// still its aria-label.
const wordBtn = ({ className = "", ...props }, icon, word) => <button type="button" className={`kx-btn kx-btn-icon kx-t pp-wbtn ${className}`} {...props}><Icon name={icon} /><span className="pp-w" aria-hidden="true">{word}</span></button>;

// The Programa has no header (owner 2026-10-16, Rodada E1): its caption and
// controls are one pill in the screen's bottom-right corner, so the screen's
// top lines up with the panels beside it. The state as a word in its colour
// (owner 2026-11-30, quadro 4 = B; `pillState` in caption.js: green No ar,
// amber Nenhuma tela, blue Travado, grey Nada no ar, Tela preta / Logo with
// the item under it), the title — only when the player does
// not name it already (owner's pick A, Rodada F1: a video or a sound playing
// there has its name in the player; `airInPlayer`) —, the slide (2/6), on
// how many screens (`where`: outputHealth's onAir), then Voltar ao anterior,
// the Camadas drawer (`camadas`, only while Camadas is in the tray),
// Multiview and the screen actions (owner's pick B: Tela preta, Logo,
// Limpar, Encerrar left the top bar for here; and again on 2026-12-22, mark
// 8 = A). On a small screen it folds once (container queries on the screen,
// console.css): first "2 telas" goes, then every button but Multiview goes
// into a "…" that opens the Programa's menu (`onMore`, the same as its right
// click), never beside the buttons it holds.
export function ProgramaPill({ c, projectorDown, where, alertLeft = "", alertUnseen = false, camadas, histOpen, onHist, multiviewOn, onMultiview, onMore, onEnd }) {
    const { cur, locked, training } = c;
    // An output that leaves the item out (where.filtered), one failing or none
    // open: amber, the count says how many show it (owner 2026-10-27, P2 = A).
    // In training it says Treino (nothing reaches a screen).
    const st = pillState({ doc: cur, locked, projectorDown, where, training });
    // "Tocar todos" of the avisos on the screens (December 2026, mark 18 = A):
    // "Avisos ‹ 2/4 ›". Locked, nothing on them changes by hand.
    const seq = sequenceNow(cur);
    const seqBtn = (d, icon, name) => btn({ className: "pp-step", "aria-label": name, "aria-disabled": locked || undefined, title: locked ? LOCKED_SAY : name, onClick: () => { if (!locked) c.liveOps(seq.step(d)).catch(() => {}); } }, icon);
    return (
        <div className={`prog-pill kx-pill is-${st.state}${st.word === TEXT_HIDDEN ? " is-hid" : ""}`} role="group" aria-label="Programa">
            <span className={`kx-prog-cap prog-cap is-${st.state}`} aria-label={`Programa · ${st.said}`}>
                {/* Nothing on air: the word is the caption (the smoke reads it as one). */}
                <span className={`pp-word is-${st.state}${st.idle ? " kx-mon-t" : ""}`}>{st.word}</span>
                {st.title && <span className="kx-mon-t pp-title kx-pill-title" title={seq ? `Avisos em sequência · ${seq.name}` : st.title}><ClipTitle text={seq ? seq.title : st.title} /></span>}
                {st.pos && <span className="kx-meta pp-pos">{st.pos}</span>}
            </span>
            {seq && <span className="pp-seq" role="group" aria-label="Avisos em sequência">{seqBtn(-1, "chevron-left", "Aviso anterior")}<span className="kx-meta pp-pos">{seq.pos}</span>{seqBtn(1, "chevron-right", "Próximo aviso")}</span>}
            {/* An Aviso rápido on air (owner 2026-11-09, A5 = A): Esc and Limpar
                leave it, so it stays in sight here, and a click takes it off
                (it works locked). Never folded into the "…". Its tooltip says when
                Tela preta covers it (alertCovered) and names the open
                screens that leave it out by their rule (`alertLeft`); with no screen of the
                church showing it (`alertUnseen`) the button says so (DEZ-298). */}
            {cur?.alert && <button type="button" className={`kx-t pp-alert ${alertUnseen ? "is-unseen" : ""}`} title={`Aviso rápido no ar: “${cur.alert.message}”${alertCovered(cur) ? ` · aparece ${alertCovered(cur).when}` : ""} · clique para tirar${alertLeft ? `\n${alertLeft}` : ""}`} aria-label={`Tirar o Aviso rápido${alertUnseen ? " · nenhuma tela mostra" : ""}`} onClick={() => c.callOp("alert.clear").catch(() => {})}>Aviso rápido{alertUnseen && <span className="pp-unseen">&nbsp;· nenhuma tela</span>}<Icon name="x" size={12} /></button>}
            {st.saysWhere && <span className={`kx-meta prog-where ${where.warn ? "kx-warn" : ""}`} title={where.why?.length ? [`O Programa está ${where.text} agora`, ...where.why, "Mude em Saídas › Recebe"].join("\n") : `O Programa está ${where.text} agora · detalhes em Saídas`}>{where.short}</span>}
            <span className="pp-sep kx-pill-sep pp-full" aria-hidden="true" />
            <span className="pp-btns kx-pill-btns pp-full">
                {btn({ className: `pp-hist ${histOpen ? "is-on" : ""}`, onClick: onHist, "aria-label": "Voltar ao anterior", "aria-expanded": histOpen, title: "Voltar ao anterior · o que esteve no ar há pouco" }, "undo")}
                {camadas && wordBtn({ className: `pp-camadas ${camadas.open ? "is-on" : ""}`, onClick: camadas.onToggle, "aria-label": "Camadas", "aria-expanded": camadas.open, title: "Camadas: o fundo, o texto, o logo no canto e as sobreposições do que está no ar" }, "layers", "Camadas")}
            </span>
            {btn({ className: "pp-more", onClick: onMore, "aria-label": "Mais ações do Programa", "aria-haspopup": "menu", title: "Mais ações do Programa" }, "more")}
            {btn({ className: `mx-toggle ${multiviewOn ? "is-on" : ""}`, onClick: onMultiview, "aria-label": "Multiview", "aria-pressed": multiviewOn, title: multiviewOn ? "Voltar a ver só o Programa" : "Multiview: várias saídas ao mesmo tempo, com o que está no ar" }, "grid")}
            <span className="pp-sep kx-pill-sep pp-full" aria-hidden="true" />
            <ScreenActions c={c} onEnd={onEnd} className="pp-full" words />
        </div>
    );
}

// The actions that change what the audience sees, as glyphs (names and keys
// in the tooltips; they act even with the screens locked): in the Programa's
// pill, and alone in a pill on the Bíblia's No ar monitor (Rodada E1: they
// left the top bar). Encerrar, the one that takes everything off, stands
// apart after a separator, in the air's red (Rodada DS1, d5_pilula).
// `words` (the Programa's pill only; owner 2026-12-08, mockup "Auditoria de
// layout 08/12", G2 = A): Tela preta, Logo and Limpar — the panic buttons —
// say their name beside the glyph while the screen is wide enough; the
// Bíblia's No ar keeps the glyphs alone (owner 2026-10-16). `bible`: that
// one, whose tooltips name no key that types a reference there (UX-011).
export function ScreenActions({ c, onEnd, className = "", words = false, bible = false }) {
    const { live } = c;
    // The keys as the church's "Teclas de uma letra" say (keys.js keyHint).
    const { letter_keys: letters, esc_key: esc } = usePrefs();
    // What each takes off and leaves: airActions.js (one source, tested).
    const tip = (id) => airTip(id, keyHint(id, letters, { bible }));
    const act = words ? wordBtn : btn;
    return (
        <span className={`pp-screens kx-pill-btns ${className}`} role="group" aria-label="Telas: ações que mudam o que o público vê">
            {act({ className: live?.screen === "black" ? "is-on" : "", "aria-pressed": live?.screen === "black", "aria-label": "Tela preta", title: tip("black"), onClick: () => c.toggleScreen("black") }, "black", "Tela preta")}
            {act({ className: live?.screen === "logo" ? "is-on" : "", "aria-pressed": live?.screen === "logo", "aria-label": "Mostrar logo", title: tip("logo"), onClick: () => c.toggleScreen("logo") }, "logo", "Logo")}
            {act({ "aria-label": "Limpar texto", title: tip("clear"), onClick: c.clearText }, "eraser", "Limpar")}
            {onEnd && <span className="pp-sep kx-pill-sep" aria-hidden="true" />}
            {onEnd && btn({ className: "pp-end kx-pill-end", "aria-label": "Encerrar a projeção", title: endTip(esc), onClick: onEnd }, "stop")}
        </span>
    );
}

// The player module (PlayerBar in its slot): always visible (owner's
// decision 2026-10-13; it drives what is on air). Idle it is a 28 px strip —
// its icon and the meters — and its two rows open when a media starts (owner
// 2026-12-08, G3 = A): the band under the Programa gives the room, the
// Programa's screen never changes size (dock.js fitDock `playerIdle`). It rides under the Programa unless
// the console's arrangement puts it somewhere else.
export function PlayerSlot({ c, picked, setPicked, projectorOpen }) {
    return (
        <div className="pslot">
            <PlayerBar c={c} picked={picked} setPicked={setPicked} projectorOpen={projectorOpen} />
        </div>
    );
}

// The Programa module: what is on air (or the Multiview: four outputs at
// once, { tiles, rows, onPick }) with its `pill` (ProgramaPill) inside the
// screen and, right under it, `player` (PlayerSlot) when the player rides
// with the Programa. Sized by console.css
// (.liveblock): as wide as its panel allows, limited by the 16:9 of its
// height. The Prévia is its own module (PreviaPanel); the dock places both.
export default function CenterPanel({ c, logoUrl, projectorDown, onDropStage, onProgMenu, items = [], multiview = null, player = null, idleSlot = false, pill = null, still = false }) {
    const { cur, locked } = c;
    const [dropOn, setDropOn] = useState(null);
    // Under a floating view (owner 2026-10-14) the monitor draws one still
    // frame: no video, no ticking clock (a new `now` each second replays the
    // slide's transition, as the Prévia found) — the air itself never pauses,
    // only this preview. The frame is the moment the view opened. Otherwise
    // no `now`: the monitor keeps its own clock (ScreenRenderer, MultiView).
    const frozen = useRef(null);
    if (still) { if (frozen.current == null) frozen.current = keryx.live.now(); } else frozen.current = null;
    const shownNow = still ? frozen.current : undefined;
    // Locked: the screens keep this image, blue (they are not following). On
    // air there is no frame: the red lives in the pill's dot and title and on
    // the on-air slide and item; only a failure (amber) or a lock (blue) frames it.
    const progState = projectorDown ? "warn" : locked ? "rh" : "";
    // The Programa draws the live state raw, but the Aviso rápido in the look
    // the Projeção chose (Editor › Ajustes › Aviso rápido; Rodada E3): only
    // the look, never its rule — the Programa still shows the aviso.
    const { pref: projPref } = useOutputPref(OUTPUT_VIEWS[0].key);
    const progDoc = useMemo(() => {
        const alert = alertOf(cur, projPref && { options: projPref.options });
        return alert === (cur?.alert ?? null) ? cur : { ...cur, alert };
    }, [cur, projPref]);
    // A drop from the Biblioteca on the Programa sends.
    const dropProps = {
        onDragOver: (e) => { if (getDragStage()) { e.preventDefault(); const n = getDragStages().length; if (dropOn !== n) setDropOn(n); } },
        onDragLeave: (e) => { if (!e.currentTarget.contains(e.relatedTarget)) setDropOn(null); },
        onDrop: (e) => { const st = getDragStage(); const n = getDragStages().length; setDropOn(null); if (!st) return; e.preventDefault(); clearDragStage(); onDropStage?.(st, "air", n); },
    };
    // Several marked rows (Rodada O2): only the first, and only to the Prévia.
    const dropHint = dropOn && (dropOn > 1 ? <div className="kx-drop-hint"><span>Só o primeiro vai para a prévia</span></div> : <div className="kx-drop-hint is-air"><span>Solte para enviar ao ar</span></div>);
    return (
        <div className={`mons ${player ? "" : "no-player"} ${player && idleSlot ? "is-idle-slot" : ""}`} data-live-keys="" tabIndex={-1}>
            <div className="liveblock">
                {multiview ? (
                    <MultiView live={cur} now={shownNow} logoUrl={logoUrl} tiles={multiview.tiles} rows={multiview.rows} items={items} onPick={multiview.onPick} onRule={multiview.onRule} onCount={multiview.onCount} still={still}
                        state={progState} dropProps={{ ...dropProps, onContextMenu: onProgMenu }}>
                        {pill}
                        {dropHint}
                    </MultiView>
                ) : (
                    <Monitor className="prog" state={progState} noCap live={progDoc} now={shownNow} logoUrl={logoUrl} motion={!still} dropProps={{ ...dropProps, onContextMenu: onProgMenu }}>
                        {pill}
                        {dropHint}
                    </Monitor>
                )}
                {player}
            </div>
        </div>
    );
}

// The Prévia's pill (owner 2026-10-20, Rodada N5: "dentro, com o mesmo
// style que a pílula na tela principal"): the Programa pill's look in the
// screen's bottom-right corner, a dot in the Prévia's green (blue locked,
// grey while it cannot go) and the one button that sends, the same `onSend`
// as Enter and the double click. A theme's example only uses the theme (its
// background, never the example text: useConsole's send), so there it says
// "Usar o tema". While it cannot go the button stays (aria-disabled, so its
// tooltip still says why) and does nothing. On a narrow Prévia only the
// glyph remains (console.css, prev-screen). A double click on it is not the
// screen's: one send, never two (the item behind a "slide no ar" comes back
// between the two clicks: the second is no order to send it, DEZ-407).
function PreviaPill({ prev, block, onSend }) {
    const letters = usePrefs().letter_keys;
    const key = keyHint("send", letters);
    const label = prev.theme ? "Usar o tema" : "Enviar ao ar";
    const tone = block?.code === "locked" ? "rh" : block ? "idle" : "prev";
    const why = block ? (block.code === "locked" ? "Telas travadas" : block.message) : `${label}${key ? ` · ${key}` : ""}${prev.theme ? " · o fundo do tema, sem o texto de exemplo" : ""}`;
    return (
        <div className={`prog-pill kx-pill prev-pill is-${tone}`} role="group" aria-label="Prévia" onDoubleClick={(e) => e.stopPropagation()}>
            <i className="pp-dot kx-pill-dot" aria-hidden="true" />
            <button type="button" className="kx-btn kx-t pv-send" aria-label={label} aria-disabled={block ? true : undefined} title={why} onClick={(e) => { if (!block && e.detail < 2) onSend?.(); }}>
                <Icon name="play" /><span className="pv-send-l">{label}</span>
            </button>
        </div>
    );
}

// The Prévia module: the prepared stage as Projeção will show it, the
// screen itself the box (no card, owner 2026-10-14) with its caption as a
// badge inside it; under it, what sending will do when it is not obvious and
// the teacher notes — unless the Notas tab is on screen (`notesInTab`).
// An Enviar ao ar pill inside the screen, bottom-right, in the Programa
// pill's style (owner 2026-10-20, Rodada N5; PreviaPill), plus Enter, a
// double click on it or its right-click menu send. Where it goes is the
// dock's (Dock.jsx).
export function PreviaPanel({ c, logoUrl, items = [], onSend, onDropStage, onPrevMenu, onShowKind = null, notesInTab = false, className = "" }) {
    // A file the sync has not brought yet: said over the Prévia, not drawn broken.
    const pending = usePendingMedia();
    const { cur, prev, locked, stamp } = c;
    const pagesProgress = usePagesProgress(prev?.args?.id);
    // Why the Prévia cannot go now (the same checks as send: locked, a file
    // still coming or missing, a PDF whose pages are being made), or null.
    const block = prev ? sendBlock(prev, { locked, pending, progress: pagesProgress }) : null;
    const blockedMessage = presentationPreviewStatus(prev, pagesProgress);
    // Built with a time fixed per prepared stage, never the ticking clock:
    // a new startedAt each second replayed the slide's transition (the
    // Prévia "pulsed"). A timer still counts (the renderer's own clock).
    const madeAt = useMemo(() => Date.now(), [prev]); // eslint-disable-line react-hooks/exhaustive-deps
    const pdoc = useMemo(() => previewDoc(prev, cur, madeAt, stamp), [prev, cur, madeAt, stamp]);
    const [dropOn, setDropOn] = useState(null);
    // The Prévia: the prepared stage as Projeção will show it, with that
    // output's own settings (Configurações › Telas e saídas: Mostrar, theme,
    // scale). The other outputs are the Multiview's.
    const railOut = OUTPUT_VIEWS[0].key;
    const { pref: railPref, theme: railTheme } = useOutputPref(railOut);
    const railDoc = useMemo(() => prefState(railOut, pdoc, railPref, railTheme), [railOut, pdoc, railPref, railTheme]);
    const railVars = prefVars(railPref);
    // A Projeção with a drawing of its own (Editor de telas) shows the stage in
    // it: the same here, by its page's rules (OutputScreen; a clip covers it
    // whole), a still frame as ever. Its Próximos follow the prepared item.
    const { layout } = useScreenDesign(railOut, railPref);
    const church = useChurch();
    const drawn = useMemo(() => (layout && railDoc && !clipOver(railDoc).box ? { ...pdoc, session: previewSession(cur?.session || null, prev?.args?.ref) } : null), [layout, railDoc, pdoc, cur?.session, prev]);
    const upcoming = useMemo(() => (drawn ? nextItems(items, drawn.session, 10) : []), [drawn, items]);
    // Every output that normally shows the prepared kind and, by what it
    // receives (Ajustes › O que esta tela recebe), will not: an amber band
    // each, with the fix (owner 2026-10-27, P1 = A; onShowKind adds the kind
    // to that output's rule, the toast offers Desfazer).
    const outputRows = useOutputPrefRows();
    const notShowing = useMemo(() => outputsNotShowing(prev, outputRows, pdoc), [prev, outputRows, pdoc]);
    // The caption is a badge in the screen's top-left corner.
    const capTitle = prev ? prev.title : "";
    const capPos = prev && prev.slides.length > 1 ? `${prev.index + 1}/${prev.slides.length}` : "";
    const prevCap = (
        <span className={`kx-mon-badge kx-prog-cap ${locked ? "is-rh" : prev ? "is-prevcap" : "is-idle"}`}>
            <Icon name="prev" className="kx-prev-glyph" />
            <span className="kx-live-cap">{locked ? "Prévia · travado" : "Prévia"}</span>
            <span className="kx-mon-t" title={capTitle}>{capTitle}</span>
            {prev?.kind === "lyrics" && (prev.playback || prev.video) && <span className="kx-meta">{prev.video ? "Vídeo e letra" : prev.playbackKind === "video" ? "Só o som" : "Áudio e letra"}</span>}
            {capPos && <span className="kx-meta">{capPos}</span>}
        </span>
    );
    // A drop from the Biblioteca on the Prévia prepares.
    const dropProps = {
        onDragOver: (e) => { if (getDragStage()) { e.preventDefault(); const n = getDragStages().length; if (dropOn !== n) setDropOn(n); } },
        onDragLeave: (e) => { if (!e.currentTarget.contains(e.relatedTarget)) setDropOn(null); },
        onDrop: (e) => { const st = getDragStage(); const n = getDragStages().length; setDropOn(null); if (!st) return; e.preventDefault(); clearDragStage(); onDropStage?.(st, "prev", n); },
    };
    return (
        <Panel bare className={`prev-panel ${className}`}>
            <Monitor className={railVars ? prefClass(railPref) : ""} style={railVars || undefined} state={locked ? "rh" : prev ? "prev" : ""} noCap live={drawn ? null : railDoc} logoUrl={logoUrl} dropProps={{ ...dropProps, onContextMenu: onPrevMenu, onDoubleClick: () => { if (prev && !locked) onSend?.(); } }}>
                {drawn && <PanelGuard name="a Prévia" resetOn={[drawn, layout]}><LayoutRenderer layout={layout} live={drawn} screenState={railDoc} {...designProps(railOut, pdoc, railPref, railDoc)} logoUrl={logoUrl} upcoming={upcoming} hasService={hasItems(items)} church={church} embed /></PanelGuard>}
                {prevCap}
                {dropOn && <div className="kx-drop-hint"><span>{dropOn > 1 ? "Só o primeiro vai para a prévia" : "Solte para preparar"}</span></div>}
                {!prev && <div className="kx-screen-empty">Nada na prévia</div>}
                {prev && (
                    <div className="prev-foot">
                        {(notShowing.length > 0 || prev.noPlayback) && (
                            <div className="kx-prev-warn" role="status">
                                {prev.noPlayback && <span className="kx-prev-warn-l"><Icon name="warn" size={12} /><span className="kx-prev-warn-t kx-warn" title={noPlaybackSay(prev)}>{noPlaybackLine(prev)}</span></span>}
                                {notShowing.map((o) => (
                                    <span key={o.page} className="kx-prev-warn-l">
                                        <Icon name="warn" size={12} />
                                        <span className="kx-prev-warn-t" title={`${o.name} não vai mostrar ${o.kind} · fica ${o.instead}`}><b>{o.name}</b> não vai mostrar {o.kind} · fica {o.instead}</span>
                                        {onShowKind && <button type="button" className="kx-prev-fix kx-t" onClick={() => onShowKind(o.page, o.kindId)} title={`${o.name} passa a receber ${o.kind} · o aviso oferece Desfazer`} aria-label={`Mostrar ${o.kind} em ${o.name} também`}>Mostrar<span className="kx-prev-fix-k"> {o.kind}</span> também</button>}
                                    </span>
                                ))}
                            </div>
                        )}
                        <PreviaPill prev={prev} block={block} onSend={onSend} />
                    </div>
                )}
                {prev?.kind === "audio" && <div className="kx-screen-empty"><Icon name="volume" /> Áudio · {prev.title || "sem título"}</div>}
                {prev?.blocked
                    ? <div className="kx-screen-hatch kx-pdf-wait"><div>{blockedMessage}<small>{prev.title}</small>{pagesProgress?.error?.retryable && <button type="button" onClick={() => retryPages(prev.args?.id)}>Tentar de novo</button>}</div></div>
                    : prev && pendingUrls(prev, pending, { skip: ["poster", "thumbnail_url"] }).length > 0
                    ? <div className="kx-screen-hatch"><div>Baixando…<small>{prev.title} · da sincronização</small></div></div>
                    : prev?.missing && <div className="kx-screen-hatch is-gone"><div>Arquivo não encontrado<small>{prev.title}</small></div></div>}
            </Monitor>
            {!notesInTab && <TeacherNotes prev={prev} cur={cur} />}
        </Panel>
    );
}
