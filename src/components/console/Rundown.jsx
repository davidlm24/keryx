import { playbackSummary, syncedSongsForMedia } from "@/lib/console/videoSound";
import React, { useMemo, useRef } from "react";
import { dblSends } from "./dblSend";
import { keryx } from "@/api/keryxClient";
import { getDragStage, getDragStages, clearDragStage } from "@/lib/console/dragStage";
import { Row, Btn, IconBtn, Empty, SelBar, RowMark, SingerTag, TakeTag } from "./kx";
import { itemTakes, takeLabel, takeChoice } from "@/lib/console/mediaTakes";
import { singerOf, PEDIDO_MAX } from "@/lib/console/pedidos";

// Who sings, at most the phone's pedido length (the contract's).
const SINGER_MAX = PEDIDO_MAX.singer;
import { useMultiSelect } from "./useMultiSelect";
import { pickedOf, selectionCount } from "@/lib/console/multiSelect";
import { takeOutManyQuestion, takenOutSay } from "@/lib/console/bulkDelete";
import { keyHint } from "@/lib/console/keys";
import { useContextMenu } from "./ContextMenu";
import useKeepInView, { useStaysInView } from "./useKeepInView";
import { useConfirm } from "./ConfirmDialog";
import { takeOut, takeOutQuestion, takeOutMany } from "./setlistActions";
import Icon from "./Icon";
import { plan, clockAt, span, total, isSection, typeIcon, typeLabel } from "@/lib/console/setlist";
import { moveTo, moveManyTo } from "@/lib/console/dropOrder";
import { placesOf, savePlaces } from "@/lib/console/setlistOrder";
import useSortable from "./useSortable";
import useRowStep from "./useRowStep";
import { menuItem } from "@/lib/console/menuLabels";
import { useLiveNow } from "@/hooks/useLiveState";
import { usePrefs } from "@/hooks/useUser";
import { useShowForecast } from "./useConsoleData";
import { END_ACTIONS, END_LABEL, END_ICON, END_TIP, endChoice, NO_DURATION, gapOf, gapLabel, pauseWord, GAPS, heldSay } from "@/lib/console/autoplay";
import { isYouTubeRow } from "@/lib/youtubeLinks";
import { itemWarn } from "@/lib/console/cultoFiles";
import { downloadToMedia } from "@/hooks/useYouTubeJobs";
import { editsInWindow } from "@/lib/console/mediaEdit";

// Setlist automática (owner 2026-10-20, Rodada N2): "Avançar sozinho" in the
// Setlist's header, the culto's switch (Service.autoplay; it syncs with the
// culto). 24 px like every header control; its word goes first when the
// header is narrow (console.css, the setlist-h container), the switch stays.
// Rodada O3 (owner 2026-10-21): the small switch (kx-switch-sm) and the one
// word "Autoplay" — English by the owner's choice, the exception to the
// pt-BR rule; the whole sentence stays in the tooltip.
export function AutoplaySwitch({ on, onChange, disabled }) {
    const tip = disabled ? "Avançar sozinho: escolha ou comece um culto primeiro" : on ? "Avançar sozinho ligado: quando o item no ar termina, o próximo vai ao ar" : "Avançar sozinho: quando o item no ar terminar, o próximo vai ao ar sozinho";
    return (
        <button type="button" className="rund-auto" role="switch" aria-checked={Boolean(on)} aria-label="Autoplay: avançar sozinho" title={tip} disabled={disabled} onClick={() => onChange(!on)}>
            <span className={`sw2 kx-switch kx-switch-sm ${on ? "is-on" : ""}`} aria-hidden="true" /><span className="rund-auto-l">Autoplay</span>
        </button>
    );
}

// The pause before the next item, beside the switch (owner 2026-11-10: it
// was only in Planejar o culto): "5s", the culto's (Service.autoplay_gap)
// else the church's (Configurações › Culto); a click lists 0s, 3s, 5s, 10s
// and "Padrão", which gives the culto's own back. Dimmed while Autoplay is
// off, still editable. gap: { service, onChange(seconds | null) }.
export function AutoplayGap({ on, disabled, gap }) {
    const prefs = usePrefs();
    const menu = useContextMenu();
    if (!gap?.onChange) return null;
    const now = gapOf(gap.service, prefs);
    const own = gap.service?.autoplay_gap != null && gap.service?.autoplay_gap !== "";
    const church = gapOf(null, prefs);
    const open = (e) => {
        const r = e.currentTarget.getBoundingClientRect();
        menu({ clientX: r.left, clientY: r.top, preventDefault() {}, stopPropagation() {} }, { title: "Pausa entre itens", items: [
            ...GAPS.map((g) => ({ label: g ? pauseWord(g) : `${pauseWord(0)} · sem pausa`, checked: own && now === g, onSelect: () => gap.onChange(g) })),
            "sep",
            { label: `Padrão · ${pauseWord(church)}`, checked: !own, title: "A pausa de Configurações › Culto", onSelect: () => gap.onChange(null) },
        ] });
    };
    return (
        <button type="button" className={`rund-gap kx-t ${on ? "" : "is-off"}`} disabled={disabled} onClick={open}
            title={`Pausa entre itens: ${gapLabel(now).toLowerCase()} · antes de o próximo ir ao ar${own ? "" : " (a padrão)"}`} aria-label={`Pausa entre itens: ${gapLabel(now)}`} aria-haspopup="menu">
            {pauseWord(now)}
        </button>
    );
}

// Autoplay on, in words: the footer's line and the header's tag (V2 = A).
export const AUTOPLAY_ON = "o próximo entra sozinho";
export function AutoplayTag({ on }) {
    if (!on) return null;
    return <span className="kx-auto-tag" title="Autoplay ligado: quando o item no ar termina, o próximo vai ao ar sozinho · desligue no rodapé da Setlist">Autoplay</span>;
}

// The Setlist's footer (Rodada Q, Q1; owner S1 = A): the culto's Autoplay
// switch and two icon-only buttons, Item anterior / Próximo item, the words
// in the tooltip and as screen-reader text. `prev`/`next` the neighbours of
// the item on air (neighbours() in setlist.js); a missing one disables its
// button and the tooltip says why.
// count: "6 itens · 22 min", moved here from the header (owner 2026-10-30, H1 = A).
export function SetlistFooter({ autoplay, prev, next, onStep, count = "" }) {
    const name = (it) => it.title || typeLabel(it.type);
    const btn = (it, glyph, word, none) => (
        <button type="button" className="kx-btn kx-btn-icon rund-step" disabled={!it} title={it ? `${word} · ${name(it)}` : none} onClick={() => onStep(it)}>
            <Icon name={glyph} /><span className="kx-act-l">{it ? `${word} · ${name(it)}` : word}</span>
        </button>
    );
    return (
        <div className="rund-foot" role="group" aria-label="Setlist: avançar">
            <AutoplaySwitch {...autoplay} />
            <AutoplayGap on={autoplay?.on} disabled={autoplay?.disabled} gap={autoplay?.gap} />
            {/* Autoplay on (vistoria 2026-12-07, V2 = A): the footer says what will happen; the count goes to its tooltip. */}
            {autoplay?.on
                ? <span className="rund-foot-n rund-foot-auto" title={count ? `${AUTOPLAY_ON} · ${count}` : AUTOPLAY_ON}>{AUTOPLAY_ON}</span>
                : count && <span className="rund-foot-n kx-meta" title={count}>{count}</span>}
            <span className="rund-foot-steps">
                {btn(prev, "skip-back", "Item anterior", "Não há item anterior")}
                {btn(next, "skip-fwd", "Próximo item", "Não há próximo item")}
            </span>
        </div>
    );
}

// "Próximo em 5 s · Cancelar" on the next row while the pause counts down;
// "Tela preta: o próximo espera" while the screens are covered (in a narrow
// Setlist the row's second line says it whole, `rund-held`); amber when
// the Setlist stopped instead (the projector window closed).
function NextChip({ pending, onCancel }) {
    const now = useLiveNow(250, pending.kind === "count");
    if (pending.kind === "held") return <span className="rund-cd is-held" title={`${heldSay(pending)}. A contagem recomeça quando as telas voltarem a mostrar`}>{heldSay(pending)}</span>;
    if (pending.kind !== "count") return <span className="rund-cd is-warn" title="A Setlist parou: a janela do projetor está fechada. Abra a Projeção em Saídas e envie este item">Parou<span className="rund-cd-w">: projetor fechado</span></span>;
    const left = Math.max(1, Math.ceil((pending.until - (now || keryx.live.now())) / 1000));
    return (
        <span className="rund-cd" role="timer" aria-live="off" title={`Próximo em ${left} s`}>
            <span><span className="rund-cd-w">Próximo em </span>{left} s</span>
            <button type="button" onClick={(e) => { e.stopPropagation(); onCancel(); }} onDoubleClick={(e) => e.stopPropagation()} title="Cancelar · Esc">Cancelar</button>
        </span>
    );
}

// The planned clock time of each item ("HH:MM"; "" for a section, and for
// all of them when the plan has no hours): the service's start plus the
// durations before it (src/lib/console/setlist.js).
export const plannedTimes = (service, items, forecast) => plan(service, items, forecast).rows.map((r) => (r.at === null ? "" : clockAt(r.at)));

// The service's items in order: click (or Enter on the row) prepares; the
// "Ir" button prepares and sends — the only send here. Drag reorders
// (ServiceItem.order), as Cultos does; so do the row's menu (Subir,
// Descer) and Alt+↑ / Alt+↓ on a focused row (C-16, useRowStep).
// autoplay (the Setlist automática, Rodada N2): { on, pending, cancel,
// endsAlone(item) } — the mark on the row on air, the countdown on the next
// one, and each item's "Ao terminar" in its menu.
export default function Rundown({ service, items, loaded = true, airItemId, airNow = true, prevItemId, onPrepare, onGo, onAddStage, onPlan, onSay, canReorder = true, autoplay = null, picking, setPicking, media = [], songs = [], askText = null, onOpenMedia = null, onEditMedia = null, onEditSong = null, coveredBy = "" }) {
    // A YouTube link the player refused (or the check found blocked) says so
    // on its row, with Baixar para a Mídia in its menu (owner 2026-10-27).
    const mediaById = useMemo(() => new Map((media || []).map((m) => [m.id, m])), [media]);
    const menu = useContextMenu();
    const ask = useConfirm();
    // "Tirar da setlist…" (owner 2026-10-16, 0.2.18): asks, then the item
    // leaves this culto's setlist; the song stays in the KERYX.
    const askTakeOut = async (it) => {
        if (!(await ask(takeOutQuestion(it)))) return;
        try { await takeOut(it); onSay?.(isSection(it) ? "Seção tirada da setlist." : "Item tirado da setlist."); } catch (err) { onSay?.(err?.message || "Não foi possível tirar o item."); }
    };
    // Selecting several items (multiSelect.js, owner 2026-10-21): Ctrl/Shift +
    // click and "Selecionar vários" (the panel header's button, Console.jsx)
    // mark; a plain click still prepares (M1 = A). Sections are headers: not
    // marked. "Tirar n da setlist…" takes them out at once, the culto
    // numbered again once (takeOutMany).
    const order = useMemo(() => items.filter((it) => !isSection(it)).map((it) => it.id), [items]);
    const allIds = useMemo(() => items.map((it) => it.id), [items]);
    const ms = useMultiSelect({ order, existing: allIds, mode: "air", picking, onPicking: setPicking, autoPick: true });
    const picked = pickedOf(ms.sel, items);
    const takeOutPicked = async () => {
        const rows = picked;
        if (!rows.length) return;
        if (rows.length === 1) { await askTakeOut(rows[0]); return; }
        if (!(await ask(takeOutManyQuestion(rows.map((it) => it.title || typeLabel(it.type)))))) return;
        try {
            const failed = await takeOutMany(rows);
            if (!failed) ms.clear();
            onSay?.(takenOutSay(rows.length, failed));
        } catch (err) { onSay?.(err?.message || "Não foi possível tirar os itens."); }
    };
    // Quem canta (owner 2026-11-10): who sings an item is the item's own
    // (ServiceItem.requested_by, the gold tag on the row; the Equipe's
    // Setlist shows it too), set from its right click — one row, or every
    // row marked at once; "Tirar quem canta" clears it. It replaced the
    // Ferramentas panel's Novo pedido: whoever is at the console already has the song.
    const writeSinger = async (rows, name) => {
        try {
            await Promise.all(rows.map((it) => keryx.entities.ServiceItem.update(it.id, { requested_by: name })));
            const what = rows.length === 1 ? rows[0].title || typeLabel(rows[0].type) : `${rows.length} itens`;
            onSay?.(name ? `${name} canta ${what}.` : `Quem canta tirado de ${what}.`);
        } catch (err) { onSay?.(err?.message || "Não foi possível salvar quem canta."); }
    };
    const askSinger = async (rows) => {
        if (!askText || !rows.length) return;
        const now = rows.length === 1 ? singerOf(rows[0]) : "";
        const name = await askText({
            title: rows.length === 1 ? `Quem canta · ${rows[0].title || typeLabel(rows[0].type)}` : `Quem canta · ${rows.length} itens`,
            placeholder: "Nome de quem canta", ok: "Salvar", initial: now,
            hint: "Aparece no item, no planejador e na Setlist da equipe.",
        });
        const clean = String(name || "").replace(/\s+/g, " ").trim().slice(0, SINGER_MAX);
        if (clean && clean !== now) writeSinger(rows, clean);
    };
    const singerItems = (rows) => {
        const sung = rows.filter((it) => singerOf(it));
        return [
            askText && { label: "Quem canta…", icon: "user", onSelect: () => askSinger(rows) },
            sung.length > 0 && { label: rows.length > 1 ? "Tirar quem canta" : `Tirar quem canta · ${singerOf(rows[0])}`, icon: "x", onSelect: () => writeSinger(sung, "") },
        ].filter(Boolean);
    };
    const showForecast = useShowForecast();
    const p = plan(service, items, showForecast);
    const airIdx = items.findIndex((i) => i.id === airItemId);
    // Dragging (owner 2026-10-15, Rodada D; lit slot, Rodada E2): a gold
    // slot shows where the item lands and the rows around it make room — a
    // Setlist row moved, or a song from the Biblioteca (a stage, taken at
    // the drop) added there (useSortable; dropOrder.js, tested).
    const renumber = (next) => savePlaces(keryx.entities.ServiceItem, placesOf(next)).catch((err) => onSay?.(err?.message || "Não foi possível salvar a ordem."));
    const reorder = (from, over) => renumber(moveTo(items, from, over));
    // Rodada O2: a marked row grabbed with others marked takes them all, in
    // the list's order (a section never goes with them: it is not marked).
    const markedIdxs = (k) => (picked.length > 1 && !isSection(items[k]) && ms.has(items[k]?.id) ? items.flatMap((it, i) => (ms.has(it.id) && !isSection(it) ? [i] : [])) : null);
    const sort = useSortable({
        disabled: !canReorder,
        keys: items.map((it) => it.id),
        group: markedIdxs,
        accepts: () => Boolean(getDragStage()),
        carry: () => { const stages = getDragStages(); clearDragStage(); return stages; },
        onDrop: (from, over, stages, group) => {
            if (group) { renumber(moveManyTo(items, group, over)); return; }
            if (from >= 0) { reorder(from, over); return; }
            if (stages?.length) onAddStage?.(stages, over);
        },
    });
    // The list follows the service when what is on air changes, the row
    // counting down (the Setlist automática) with it. A click that only
    // prepares a row never moves the list (audit 2026-11-28, HEUR-008): it
    // scrolled the on-air row back under the pointer, so the second click of
    // a double click landed on another row. With nothing on air the prepared
    // row is the anchor, never within a press of the list. When the box
    // changes its size (Pedidos e chat opened under it), what was in view stays.
    const listRef = sort.listProps.ref;
    const listPointerAt = useRef(null);
    const follows = ".is-air, .is-last, .has-cd";
    useKeepInView(listRef, follows, [airItemId, airNow, autoplay?.pending?.nextId], { enabled: Boolean(airItemId) });
    useKeepInView(listRef, ".is-prev", [airItemId, prevItemId], { enabled: !airItemId, pointerAt: listPointerAt });
    useStaysInView(listRef, airItemId ? [follows, ".is-prev"] : [".is-prev"]);
    const step = useRowStep({ ids: items.map((it) => it.id), listRef, onMove: reorder, disabled: !canReorder });
    // Ao terminar (the item's end_action): Ir para o próximo · Repetir · Parar.
    const setEnd = async (it, action) => {
        try {
            await keryx.entities.ServiceItem.update(it.id, { end_action: action });
            onSay?.(`${it.title || typeLabel(it.type)} · ao terminar: ${END_LABEL[action].toLowerCase()}.`);
        } catch (err) { onSay?.(err?.message || "Não foi possível salvar."); }
    };
    // The version of its playback this item plays ("" = the row's default). An
    // item on air keeps playing what it started with: it counts from the next send.
    const setTake = (it, vers, t) => keryx.entities.ServiceItem.update(it.id, { take_id: t.id === vers.def.id ? "" : t.id })
        .then(() => onSay?.(`${it.title || "Item"}: ${t.id === vers.def.id ? "versão padrão" : `versão ${takeLabel(t) || "trocada"}`}${it.id === airItemId ? " · vale no próximo envio" : ""}.`))
        .catch((err) => onSay?.(err?.message || "Não foi possível."));
    const endItems = (it) => {
        const choice = endChoice(it);
        const alone = autoplay?.endsAlone ? autoplay.endsAlone(it) : true;
        return [
            "sep",
            { head: "Ao terminar", minor: true },
            // A choice: the check in the glyph's place, as the culto of the day in Culto.
            ...END_ACTIONS.map((a) => ({ label: END_LABEL[a], checked: choice === a, onSelect: () => setEnd(it, a) })),
            ...(alone ? [] : [
                { node: <div className="rund-menu-note" role="note">{NO_DURATION}: fica no ar até você mandar o próximo</div> },
                { label: "Definir duração…", icon: "clock", onSelect: () => onPlan?.(it), disabled: !onPlan },
            ]),
        ];
    };


    return (
        <div className="rund-scroll">
        <div className={`rund kx-acts-list ${sort.sorting ? "is-sorting" : ""}`} role="list" aria-label="Setlist" {...sort.listProps} onPointerDownCapture={() => { listPointerAt.current = performance.now(); }} onKeyDown={ms.keysFor(listRef, (e) => ms.keyDown(e, { onDelete: takeOutPicked }))}>
            {!items.length && loaded && (
                <Empty icon="list" title="Setlist vazia">
                    Arraste um item da Biblioteca ou use +.
                </Empty>
            )}
            {onPlan && !items.length && loaded && <div className="rund-plan"><Btn small onClick={() => onPlan(null)}><Icon name="planner" />Planejar o culto</Btn></div>}
            {items.map((it, i) => {
                if (isSection(it)) {
                    const sec = p.sections[i] || { count: 0, seconds: 0 };
                    return (
                        <div key={it.id} className="listhead rund-sec" role="listitem" {...sort.rowProps(i, { label: it.title, icon: "list", time: sec.seconds ? total(sec.seconds) : "" })} {...step.rowAttrs(i)} style={sort.rowStyle(i)}
                            tabIndex={canReorder ? 0 : undefined} aria-label={canReorder ? `Seção ${it.title} · Alt+↑ ou Alt+↓ muda de lugar` : undefined} onKeyDown={step.onKey(i)}
                            onContextMenu={(e) => menu(e, { title: it.title, items: [
                                onPlan && menuItem("editarNoPlanejador", { onSelect: () => onPlan(it) }),
                                menuItem("tirar", { label: "Tirar a seção…", onSelect: () => askTakeOut(it) }),
                                ...step.menuItems(i),
                            ] })}>
                            <span className="kx-section">{it.title}</span><span className="kx-count"> · {sec.count} · {total(sec.seconds)}</span>
                        </div>
                    );
                }
                // Green only while it is on air (grey stripes when covered, with
                // "coberto · Tela preta" for its type: owner 2026-11-30); after Esc the
                // session's item is the "último", a quiet mark (C-08).
                const last = it.id === airItemId && !airNow;
                const state = it.id === airItemId && airNow ? "is-air" : [it.id === prevItemId && "is-prev", last && "is-last"].filter(Boolean).join(" ") || (airIdx >= 0 && i < airIdx ? "is-done" : "");
                const dragProps = { ...sort.rowProps(i, { label: it.title || typeLabel(it.type), icon: typeIcon(it.type), time: it.duration ? span(it.duration) : "" }), ...step.rowAttrs(i), style: sort.rowStyle(i) };
                const timeCell = <>{p.ends !== null && <>{p.rows[i]?.at != null ? clockAt(p.rows[i].at) : ""}<br /></>}{it.duration ? span(it.duration) : ""}</>;
                // The item on air says what it does at its end; the next one counts down.
                const end = autoplay?.on && it.id === airItemId && airNow ? endChoice(it) : null;
                const chip = autoplay?.pending?.nextId === it.id ? <NextChip pending={autoplay.pending} onCancel={autoplay.cancel} /> : null;
                const held = chip && autoplay.pending.kind === "held" ? heldSay(autoplay.pending) : "";
                const linked = it.contentId ? mediaById.get(it.contentId) : null;
                const versions = syncedSongsForMedia(linked, songs);
                const song = it.type === "SONG" ? songs.find((s) => s.id === it.contentId) : versions.length === 1 ? versions[0] : null;
                const summary = versions.length > 1 ? "Escolher letra" : playbackSummary(song);
                const warn = itemWarn(it, linked);
                // The versions of its playback (V3 = A): the tag only off the default, the choice in its menu.
                const vers = itemTakes(it, { songs, media });
                const under = warn || [last && "último", state === "is-air" && coveredBy ? `coberto · ${coveredBy}` : summary || typeLabel(it.type), it.id === prevItemId && "Na prévia", it.notes].filter(Boolean).join(" · ");
                return (
                    <Row
                        key={it.id}
                        className={chip ? "has-cd" : ""}
                        icon={typeIcon(it.type)}
                        title={it.title || typeLabel(it.type)}
                        meta={held ? <><span className="rund-held">{held}</span><span className="rund-under">{under}</span></> : under}
                        metaClass={warn ? "kx-warn" : ""}
                        state={`${state} ${ms.has(it.id) ? "is-marked" : ""}`}
                        lead={ms.picking ? <RowMark /> : null}
                        onClick={(e) => { if (!ms.click(it.id, e)) onPrepare(it, i); }}
                        onDoubleClick={!dblSends() ? undefined : () => { if (!ms.picking) onGo(it, i); }}
                        onContextMenu={(e) => (picked.length > 1 && ms.has(it.id) ? menu(e, { title: selectionCount(picked.length), items: [
                            ...singerItems(picked),
                            "sep",
                            menuItem("tirar", { label: `Tirar ${picked.length} da setlist…`, kbd: keyHint("delete"), onSelect: takeOutPicked }),
                            { label: "Limpar a seleção", icon: "x", onSelect: ms.clear },
                        ] }) : menu(e, { title: it.title || typeLabel(it.type), items: [
                            menuItem("porNaPrevia", { onSelect: () => onPrepare(it, i) }),
                            onPlan && menuItem("editarNoPlanejador", { onSelect: () => onPlan(it) }),
                            song && onEditSong && menuItem("editarLetra", { onSelect: () => onEditSong(song.id) }),
                            song && onEditSong && menuItem("marcarTempos", { onSelect: () => onEditSong(song.id, { sync: true }) }),
                            // A file of the Mídia: a video or an audio opens Editar vídeo (name, cut,
                            // lyric; owner 2026-12-07); a picture or a PDF, the Mídia with it chosen.
                            linked && onEditMedia && editsInWindow(linked) ? menuItem("editar", { onSelect: () => onEditMedia(linked.id) })
                                : linked && onOpenMedia && menuItem("editar", { onSelect: () => onOpenMedia(`select:${linked.id}`) }),
                            menuItem("enviarAoAr", { air: true, onSelect: () => onGo(it, i) }),
                            ...singerItems([it]),
                            vers && { label: "Versão", icon: "layers", sub: vers.takes.map((t) => ({ label: takeChoice(t, t.id === vers.def.id), checked: t.id === vers.cur.id, onSelect: () => setTake(it, vers, t) })) },
                            isYouTubeRow(linked) && menuItem("baixarParaMidia", { onSelect: () => downloadToMedia(linked, { askText, say: onSay }) }),
                            ...endItems(it),
                            menuItem("selecionarVarios", { onSelect: () => ms.pickFrom(it.id) }),
                            "sep",
                            menuItem("tirar", { label: "Tirar da setlist…", onSelect: () => askTakeOut(it) }),
                            ...step.menuItems(i),
                        ] }))}
                        onKey={step.onKey(i)}
                        dragProps={dragProps}
                        time={chip ? null : timeCell}
                        actions={<><Btn onClick={(e) => { e.stopPropagation(); onGo(it, i); }} title="Enviar ao ar" aria-label={`Enviar ao ar · ${it.title || typeLabel(it.type)}`}><span className="kx-act-i"><Icon name="play" /></span><span className="kx-act-l">Enviar ao ar</span></Btn>{onPlan && <IconBtn name="edit" title="Editar no planejador" aria-label={`Editar ${it.title || typeLabel(it.type)} no planejador`} onClick={(e) => { e.stopPropagation(); onPlan(it); }} />}</>}
                    >
                        <TakeTag label={vers?.own ? takeLabel(vers.cur) || "outra versão" : ""} />
                        <SingerTag name={singerOf(it)} />
                        {end && <span className="rund-end" title={END_TIP[end]} aria-label={END_TIP[end]}><Icon name={END_ICON[end]} /></span>}
                        {chip}
                    </Row>
                );
            })}
            {sort.slot}
            {canReorder && <div className="rund-tail" data-sort-tail="" aria-hidden="true" />}
        </div>
        <SelBar count={picked.length} total={order.length} onAll={ms.all} onClear={ms.clear}>
            <Btn small onClick={takeOutPicked} title={`Tirar da setlist · ${keyHint("delete")}`}>Tirar da setlist…</Btn>
        </SelBar>
        </div>
    );
}
