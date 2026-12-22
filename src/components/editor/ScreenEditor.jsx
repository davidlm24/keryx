import React, { useCallback, useContext, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from "react";
import { unsavedQuestion } from "@/lib/console/confirm";
import { keryx } from "@/api/keryxClient";
import { useFileCopies } from "../console/useFileCopies";
import { useDraftQuestion } from "../console/useDraftRecovery";
import { songRevision } from "@/lib/console/songRevision";
import { movedQuestion } from "@/lib/console/rowSave";
import Icon from "../console/Icon";
import { Panel, Btn, IconBtn, Field, Seg, Row, Empty, WinBar, Split, useUnsaved, NumInput } from "../console/kx";
import { MenuButton } from "../console/Menu";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import TextBar from "./TextBar";
import { Switch } from "../console/settings/parts";
import LayoutRenderer from "@/components/screen/LayoutRenderer";
import OutputAjustes from "../console/settings/ajustes/OutputAjustes";
import { emptyState } from "@shared/live-state.mjs";
import { onAirDoc } from "@/lib/console/caption";
import {
    ELEMENT_TYPES, ELEMENT_GROUPS, LOOK_TYPES, WHEN, FONTS, ALIGNS, VALIGNS, SIZE_RANGE, MAX_ELEMENTS, typeOf,
    normalizeLayout, newLayout, newElement, duplicateLayout, findLayout, layoutFields, snapRect, resizeRect, moveRect, FACTORY_LAYOUTS, seedLayoutId,
    layoutContext, elementState, designRow, NEXT_SHOWS, IMAGE_FITS, CORNERS, FILL_CLEAR,
} from "@/lib/layouts";
import {
    ELEMENT_HINTS, elementBar, barToElement, ALIGN_ACTIONS, alignElements, distributeElements, moveElements, gridRect, cleanGrid, GRID_STEPS,
    churchModels, modelFields, modelNameTaken, categoryLabel, fromOldDesign, drawsItself, resetWords, switchReason, followSwitches, COUNT_RANGE,
    OTHERS_MODES, cleanCanvas, targetSource, inOtherState, rowChip, elementNames, dragMeasure, stackAt, nextBelow, zoomStep, zoomWheel, NUDGE, whenLabel, ghostReason,
} from "@/lib/layoutEditor";
import { clickSelection, EMPTY_SELECTION } from "@/lib/console/multiSelect";
import { useOutputPrefRows } from "@/hooks/useOutputPref";
import { PREF_OUTPUTS, outputLook, normalizePref, screenDesign, pageDesign, stageOptions, pastorOptions, prefState, prefVars, prefClass, ruleOf, noticeOnly, alertOf, churchAlertLook, sentAlertLook } from "@/lib/outputPrefs";
import { usePrefs } from "@/hooks/useUser";
import { useBackgroundPrefs } from "../console/useConsoleData";
import { themeOnScreen } from "@/lib/console/backgroundPrefs";
import { useChurch } from "@/hooks/useChurch";
import { fold } from "@/lib/bibleSearch";
import { sampleLive, sampleNotice, sampleAlert, sampleTimer, sampleVideo, samplePdf, SAMPLE_ITEMS } from "../console/settings/sample";
import { ConfirmContext, deleteQuestion } from "../console/ConfirmDialog";
import useSortable from "../console/useSortable";
import { moveTo } from "@/lib/console/dropOrder";
import { useWinCol } from "@/components/console/winLayout";
import useDraftHistory from "@/hooks/useDraftHistory";
import { historyKey, hasOwnUndo } from "@/lib/editorHistory";
import UndoRedo from "./UndoRedo";
import ScreensMenu, { IDLE_SCREEN } from "./ScreensMenu";
import IdleEditor from "./IdleEditor";

const HANDLES = ["n", "s", "e", "w", "ne", "nw", "se", "sw"];
// Arrow presses this close together are one Desfazer step.
const NUDGE_WINDOW = 1000;
// What the canvas draws of the other states and the magnet (owner 2026-12-16,
// E1 = A, E5 = A): this computer's, as the grid.
const CANVAS_KEY = "keryx.editor.canvas";
const readCanvas = () => { try { return cleanCanvas(JSON.parse(localStorage.getItem(CANVAS_KEY) || "null")); } catch { return cleanCanvas(null); } };
// The properties' height under the list (E4 = A), this computer's.
const PROPS_KEY = "keryx.editor.props";
const PROPS_H = 280;
const readPropsH = () => { const n = Number(localStorage.getItem(PROPS_KEY)); return Number.isFinite(n) && n >= 120 ? n : PROPS_H; };
// The optional grid (Rodada P, P8-3): this computer's, never the design's.
const GRID_KEY = "keryx.editor.grid";
const readGrid = () => { try { return cleanGrid(JSON.parse(localStorage.getItem(GRID_KEY) || "null")); } catch { return cleanGrid(null); } };
// "Mostrar com" (Rodada G2): the states the canvas can draw the screen in,
// so an element shown only without anything on air or with a timer can be
// seen where it appears. "No ar" is the real live state (else the example).
// "PDF" (owner 2026-12-16, E2 = A): the Palco's Próxima página shows only with one on air.
const SOURCES = [["sample", "Exemplo (letra)"], ["idle", "Sem nada no ar"], ["tool", "Timer"], ["video", "Vídeo"], ["pdf", "PDF"], ["auto", "No ar"]];
// Cancelar on both tabs: the settings of Ajustes were saved as they changed (UX-102).
const CANCEL_TIP = "Descarta só o desenho; os ajustes já valem";
const sameJson = (a, b) => JSON.stringify(a) === JSON.stringify(b);
// The screens the Editor edits (every page with settings; Transmissão has
// no canvas, only its settings). Each starts from its page's ready design
// (seedLayoutId in layouts.js).
export const EDITOR_SCREENS = [...PREF_OUTPUTS, "/StageView", "/PastorView", "/StreamView"];
// What a design keeps on the row: the drawing alone (no name or category —
// the screen itself is the identity; owner 2026-10-13).
const designFields = (d) => { if (!d) return null; const f = layoutFields(normalizeLayout(d)); return { elements: f.elements, background: f.background }; };
const CATEGORY = { "/StageView": "palco", "/PastorView": "pastor" };
// The page's ready design, as a fresh draft for this screen: the Palco's is
// the drawing the screen shows itself, dressed by its switches (one drawing,
// owner 2026-11-12: pageDesign), its element ids kept.
const seedFor = (path, pref = null) => {
    const cat = CATEGORY[path] || "publico";
    const page = pageDesign(path, pref);
    if (page) return normalizeLayout({ ...page, id: "", name: "", category: cat, factory: false });
    const f = findLayout(seedLayoutId(path), []);
    return normalizeLayout(f ? { ...duplicateLayout(f), name: "", category: cat, factory: false } : newLayout(cat));
};

// The screens half of the Editor (a page of THE window;
// owner's decision 2026-10-13: each screen owns its design — the layout
// catalog died). A vertical menu switches between the screens; the 16:9
// canvas edits THIS screen's drawing (OutputPref.design) with the screen's
// real settings dressing the preview, and the screen's settings (its five
// blocks: Destino, Conteúdo, Aparência, Comportamento, Diagnóstico) live in
// the same window (OutputAjustes, Rodada H2). A screen with no design follows its page and
// opens straight into editing, the canvas seeded with that page's ready
// design (owner 2026-10-13): the seed is the baseline, so only real edits
// are "não salvo", and nothing is written until "Salvar a tela".
// `hosted`: a page of THE window (Rodada C, fase d2) — the editor draws its
// own WinBar (No ar | Exemplo as the bar's tool; Cancelar and Salvar a tela
// as its actions; ⧉ Destacar from the window, or onDetach) and no footer;
// the middle column splits into Desenho | Ajustes. Both hosts — the
// console's window and a detached /Janela — mount it hosted.
// The Editor de telas: the Tela ociosa (IdleEditor, owner 2026-10-19) or an
// output's drawing and settings; another component each, so switching remounts.
// Pointer updates only redraw the canvas. The inspector reads the saved draft.
function CanvasPreview({ previewRef, children }) {
    const [preview, setPreview] = useState(null);
    useImperativeHandle(previewRef, () => setPreview, []);
    return children(preview);
}

export default function ScreenEditor(props) {
    return props.screenPath === IDLE_SCREEN ? <IdleEditor {...props} screens={EDITOR_SCREENS} /> : <OutputScreenEditor {...props} />;
}

function OutputScreenEditor({ say, live: liveState, screenPath, media = [], themes = [], onClose, onSwitch, escRef = null, leaveRef = null, active = true, hosted = false, onDetach = null, askText = null }) {
    // The columns a splitter resizes, kept per page on this computer (Rodada D3).
    const colAjustes = useWinCol("screen.ajustes", { name: "Ajustes", def: 400, min: 340, max: 720 });
    const prefRows = useOutputPrefRows();
    const church = useChurch();
    const path = EDITOR_SCREENS.includes(screenPath) ? screenPath : "/Projection";
    const row = prefRows.find((r) => r.screen_path === path) || null;
    const pref = useMemo(() => normalizePref(row), [row]);
    const name = outputLook(path, row).name;
    const renderer = PREF_OUTPUTS.includes(path);
    const isStream = path === "/StreamView";

    const [draft, setDraftState] = useState(null);
    // The drawing as it is now, for what ends later (a copy, Salvar).
    const latest = useRef(null);
    const setDraft = useCallback((v) => { latest.current = typeof v === "function" ? v(latest.current) : v; setDraftState(latest.current); }, []);
    const copies = useFileCopies(say);
    const [saved, setSaved] = useState(null);
    // Desfazer / Refazer over the drawing (audit C-33): a load, Salvar and
    // Voltar à página padrão empty it; another screen remounts the editor.
    const history = useDraftHistory(draft, setDraft);
    const resetHistory = history.reset; // one identity for the editor's life
    const [own, setOwn] = useState(false); // the row has a design of its own
    // The elements marked (Rodada P, P8-3; multiSelect.js, the console's one
    // model): a click picks one, Ctrl + click adds or takes one, Shift + click
    // a range of the list. `sel` is the one the form edits (the last picked).
    const [ms, setMs] = useState(EMPTY_SELECTION);
    const sel = ms.lead !== null && ms.ids.includes(ms.lead) ? ms.lead : ms.ids[ms.ids.length - 1] ?? null;
    const marked = ms.ids;
    const many = marked.length > 1;
    const setSel = (id) => setMs(id ? { ids: [id], anchor: id, lead: id } : EMPTY_SELECTION);
    const [grid, setGridState] = useState(readGrid);
    const setGrid = (patch) => setGridState((g) => { const next = cleanGrid({ ...g, ...patch }); try { localStorage.setItem(GRID_KEY, JSON.stringify(next)); } catch { /* this computer only */ } return next; });
    const [adding, setAdding] = useState(false);
    const [elementSearch, setElementSearch] = useState("");
    const [zoom, setZoom] = useState(1);
    // The other states on the canvas (Contornos | Esconder) and the magnet
    // (owner 2026-12-16, E1 = A, E5 = A).
    const [canvas, setCanvasState] = useState(readCanvas);
    const setCanvas = (patch) => setCanvasState((c) => { const next = cleanCanvas({ ...c, ...patch }); try { localStorage.setItem(CANVAS_KEY, JSON.stringify(next)); } catch { /* this computer only */ } return next; });
    // The element under the pointer, in the list or on the canvas: marked on both (E3 = A).
    const [hover, setHover] = useState(null);
    const leaveHover = (id) => setHover((h) => (h === id ? null : h));
    const [othersOpen, setOthersOpen] = useState(false);
    // The properties under the list, their height this computer's (E4 = A).
    const [propsH, setPropsHState] = useState(readPropsH);
    const setPropsH = useCallback((n) => { setPropsHState(n); try { localStorage.setItem(PROPS_KEY, String(Math.round(n))); } catch { /* this computer only */ } }, []);
    const listScrollRef = useRef(null);
    const clampProps = useCallback((v) => Math.max(120, Math.min(v, (listScrollRef.current?.parentElement?.clientHeight || 720) - 160)), []);
    const previewRef = useRef(null);
    const [confirm, setConfirm] = useState(null); // "reset" | "discard" (detached only)
    // Both windows (the console's, a detached /Janela) provide the
    // one-question guard; a host without one (null) gets the two-step toast.
    const askCtx = useContext(ConfirmContext);
    const [busy, setBusy] = useState(false);
    const saving = useRef(false);
    const [source, setSource] = useState("auto"); // SOURCES: "sample" | "idle" | "tool" | "video" | "auto"
    const [pickImage, setPickImage] = useState(false);
    // The middle column's two halves (Rodada C, fase d2): the drawing, and
    // the output's settings (which save at once, outside the draft). It opens
    // on the settings (owner 2026-10-27, T1 = A: what the operator changes
    // each week); a click on the canvas goes to the drawing.
    const [tab, setTab] = useState("ajustes");
    const [starting, setStarting] = useState(null); // "model" | "copy": the pickers at the drawing's tail
    const [pickBgImage, setPickBgImage] = useState(false);
    const fileRef = useRef(null);
    const bgFileRef = useRef(null);
    const screenRef = useRef(null);
    const drag = useRef(null);
    const dragFrame = useRef(0);
    const loaded = useRef(false);
    // The design as the row had it: another window's is not replaced unasked.
    const stored = useRef(null);
    const pageRef = useRef(null); // the page's own drawing the switches gave last
    useEffect(() => () => { if (dragFrame.current) cancelAnimationFrame(dragFrame.current); }, []);

    // The screen's design (its own, or the old layout_id's — designOf),
    // fetched once per screen: editing never fights the subscription.
    useEffect(() => {
        if (isStream || loaded.current) return undefined;
        let alive = true;
        keryx.entities.OutputPref.filter({ screen_path: path }).then(async (rows) => {
            if (!alive) return;
            const r = rows?.[0] || null;
            stored.current = r?.design || null;
            const legacy = r && !r.design && r.layout_id ? await keryx.entities.ScreenLayout.list().catch(() => []) : [];
            const p = normalizePref(r);
            const { layout: base, own: mine } = screenDesign(path, p, legacy);
            loaded.current = true;
            pageRef.current = pageDesign(path, p);
            const start = base && mine ? normalizeLayout({ ...base, factory: false }) : seedFor(path, p);
            setDraft(start);
            setSaved(start);
            resetHistory(start);
            setOwn(Boolean(base && mine));
        }).catch(() => { if (!alive) return; loaded.current = true; const seed = seedFor(path); setDraft(seed); setSaved(seed); resetHistory(seed); });
        return () => { alive = false; };
    }, [path, isStream, resetHistory, setDraft]);

    const dirty = useMemo(() => !sameJson(designFields(draft), designFields(saved)), [draft, saved]);
    // The Palco's and the Pastor's default drawing follows its switches
    // (Ajustes › Conteúdo) while it is not its own, whatever was changed here
    // (DEZ-111: skipped, Salvar brought back the part turned off).
    const switches = path === "/StageView" ? JSON.stringify(stageOptions(pref)) : path === "/PastorView" ? JSON.stringify(pastorOptions(pref)) : "";
    useEffect(() => {
        const was = pageRef.current;
        const now = pageDesign(path, pref);
        pageRef.current = now;
        if (!loaded.current || own || !switches || !was) return;
        const follow = (d) => followSwitches(d, was, now);
        history.amend(follow);
        setSaved(follow);
    }, [switches]); // eslint-disable-line react-hooks/exhaustive-deps
    // Kept on this computer while it is being drawn (DEZ-361). The page's own
    // drawing is made again at each opening: one stamp for it.
    const kept = useMemo(() => ({ draft }), [draft]);
    const stamp = useMemo(() => (own ? songRevision(designFields(saved)) : "page"), [own, saved]);
    const forget = useDraftQuestion(draft && `screen:${path}`, stamp, dirty, kept, (d) => setDraft(d.draft), { ask: askCtx, active, what: `O desenho de ${name}`, older: "O desenho mudou depois." });
    const set = (patch) => { setConfirm(null); setDraft((d) => ({ ...d, ...patch })); };
    const setEl = (id, patch) => setDraft((d) => ({ ...d, elements: d.elements.map((e) => (e.id === id ? { ...e, ...patch } : e)) }));
    const setProp = (id, k, v) => setDraft((d) => ({ ...d, elements: d.elements.map((e) => (e.id === id ? { ...e, props: { ...e.props, [k]: v } } : e)) }));
    const selected = draft?.elements.find((e) => e.id === sel) || null;
    // The list's order (top first) is where a Shift range runs.
    const order = (draft?.elements || []).map((e) => e.id).reverse();
    const pickEl = (id, e) => setMs((s) => clickSelection(s, order, id, e || {}).sel);
    const markedEls = draft ? draft.elements.filter((e) => marked.includes(e.id)) : [];
    const palette = useMemo(() => {
        const query = fold(elementSearch).trim();
        const order = ["musica", "tempo", "setlist", "tela"];
        const groups = drawsItself(path) ? [...ELEMENT_GROUPS].sort(([a], [b]) => order.indexOf(a) - order.indexOf(b)) : ELEMENT_GROUPS;
        return groups.map(([group, label]) => ({
            group, label, types: ELEMENT_TYPES.filter((t) => t.group === group && fold(`${t.name} ${label}`).includes(query)),
        })).filter(({ types }) => types.length);
    }, [elementSearch, path]);
    // The text bar dresses every marked element that draws text.
    const lookEls = markedEls.filter((e) => LOOK_TYPES.has(e.type));
    const lookIds = lookEls.map((e) => e.id);
    const setLook = (patch) => { setConfirm(null); setDraft((d) => ({ ...d, elements: d.elements.map((e) => (lookIds.includes(e.id) ? { ...e, ...patch } : e)) })); };
    const onElements = (fn) => { setConfirm(null); setDraft((d) => ({ ...d, elements: fn(d.elements) })); };

    const add = (type, at = null) => {
        if (draft.elements.length >= MAX_ELEMENTS) { say(`Uma tela tem no máximo ${MAX_ELEMENTS} elementos.`); return; }
        const e = newElement(type, at);
        set({ elements: [...draft.elements, e] });
        setSel(e.id);
        setAdding(false);
    };
    const remove = (id) => { set({ elements: draft.elements.filter((e) => e.id !== id) }); if (marked.includes(id)) setMs((s) => ({ ids: s.ids.filter((x) => x !== id), anchor: null, lead: null })); };
    const removeMarked = () => { set({ elements: draft.elements.filter((e) => !marked.includes(e.id)) }); setSel(null); };
    const duplicateEl = (el) => {
        if (draft.elements.length >= MAX_ELEMENTS) return;
        const copy = newElement(el.type);
        const e = { ...el, id: copy.id, ...moveRect(el, 3, 3) };
        set({ elements: [...draft.elements, e] });
        setSel(e.id);
    };

    // Save: the design on THIS screen's OutputPref (layout_id cleared — the
    // old pointer migrates into the row the first time it is saved).
    const save = async () => {
        // Nothing changed: nothing written (opening the Editor never freezes a
        // copy). The drawing as it is now, not of the last render: a copy may
        // have ended while leaving was asking. One save at a time: a second
        // Ctrl+S while a file is copied made the screen's row twice.
        if (!draft || saving.current || (sameJson(designFields(latest.current), designFields(saved)) && !copies.running())) return null;
        saving.current = true;
        setBusy(true);
        try {
            if (!(await copies.settle("a tela é salva"))) return null;
            const drawn = latest.current;
            const fields = { design: designRow(drawn), layout_id: "" };
            const [had = null] = await keryx.entities.OutputPref.filter({ screen_path: path });
            if (askCtx && !sameJson(had?.design || null, stored.current) && !(await askCtx(movedQuestion("O desenho", name)))) return null;
            const next = had ? await keryx.entities.OutputPref.update(had.id, fields) : await keryx.entities.OutputPref.create({ screen_path: path, ...fields });
            stored.current = next.design || null;
            forget();
            setSaved(normalizeLayout({ ...drawn }));
            history.reset();
            setOwn(true);
            say(`${name} salva. A janela e as telas na rede já mudaram.`);
            return next;
        } catch (err) { say(err?.message || "Não foi possível salvar."); return null; }
        finally { saving.current = false; setBusy(false); }
    };
    // Voltar à página padrão: the design goes, the page draws itself again
    // and the canvas starts over from its ready design.
    const resetToPage = async () => {
        if (askCtx) { const w = resetWords(path, name); if (!(await askCtx({ title: w.title, text: w.text, ok: "Voltar ao padrão", danger: true }))) return; }
        else if (confirm !== "reset") { setConfirm("reset"); say(`Clique de novo: ${name} volta ao desenho padrão da página.`); return; }
        setConfirm(null);
        try {
            if (row && own) await keryx.entities.OutputPref.update(row.id, { design: null, layout_id: "" });
            stored.current = null;
            const seed = seedFor(path, pref);
            setDraft(seed); setSaved(seed); history.reset(seed); setSel(null); setOwn(false);
            say(`${name} voltou à página padrão.`);
        } catch (err) { say(err?.message || "Não foi possível."); }
    };
    const leaving = () => (copies.running() ? `Um arquivo do desenho de ${name} ainda está sendo copiado.` : `O desenho de ${name} tem mudanças não salvas. Os ajustes já valem.`);
    // The guard is the one question (Rodada C), in the console's window and
    // in a detached /Janela; with no provider, the two-step toast.
    const askDiscard = async () => {
        if (!dirty && !copies.running()) return true;
        if (askCtx) return askCtx({ title: "Descartar as mudanças?", text: leaving(), ok: "Descartar" });
        return false;
    };
    const leave = async (all = false) => {
        if (dirty && !askCtx && confirm !== "discard") { setConfirm("discard"); say("Há mudanças não salvas · clique de novo (ou Esc) para descartar."); return; }
        if (askCtx && (dirty || copies.running())) {
            const a = await askCtx(unsavedQuestion(leaving()));
            if (!a || (a === "save" && !(await save()))) return;
        }
        forget();
        onClose(all);
    };
    // The vertical menu: another screen, the dirty guard asking first.
    const switchTo = async (p) => {
        if (p === path) return;
        if (dirty && !askCtx && confirm !== "discard") { setConfirm("discard"); say("Há mudanças não salvas · escolha de novo para descartar."); return; }
        if (askCtx && !(await askDiscard())) return;
        forget();
        onSwitch?.(p);
    };
    const held = dirty || copies.copying;
    useUnsaved(held);
    useEffect(() => {
        if (!held) return undefined;
        const guard = (e) => { e.preventDefault(); e.returnValue = ""; };
        window.addEventListener("beforeunload", guard);
        return () => window.removeEventListener("beforeunload", guard);
    }, [held]);

    // ---- The canvas: pointer moves in % of the screen box ----
    const pct = (e) => {
        const r = screenRef.current?.getBoundingClientRect();
        if (!r || !r.width) return { x: 0, y: 0 };
        return { x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100 };
    };
    const startDrag = (e, el, handle = null) => {
        if (e.button !== 0 || drag.current) return;
        e.preventDefault();
        e.stopPropagation();
        setTab("desenho");
        if (!handle && (e.ctrlKey || e.metaKey || e.shiftKey)) { pickEl(el.id, e); return; }
        // Alt + clique: the element under it, and the next one down on another (E5 = A).
        if (!handle && e.altKey) { const id = nextBelow(stackAt(draft.elements, pct(e), (o) => stateOf(o) === "shown"), sel); if (id) setSel(id); return; }
        if (el.locked) { setSel(el.id); return; }
        const movingSelection = !handle && many && marked.includes(el.id);
        const ids = movingSelection
            ? draft.elements.filter((layer) => !layer.locked && marked.includes(layer.id)).map((layer) => layer.id)
            : [el.id];
        if (!movingSelection) setSel(el.id);
        const box = screenRef.current?.getBoundingClientRect();
        if (!box?.width || !box.height) return;
        e.currentTarget.setPointerCapture?.(e.pointerId);
        drag.current = {
            pointer: e.pointerId, target: e.currentTarget, id: el.id, handle, ids,
            start: { x: e.clientX, y: e.clientY }, box, rect: el, elements: draft.elements,
            others: draft.elements.filter((layer) => !ids.includes(layer.id)), event: null, preview: null,
            // What the drag measures its gaps against: what is drawn now.
            shown: draft.elements.filter((layer) => !ids.includes(layer.id) && stateOf(layer) === "shown"),
        };
    };
    const prepareDrag = (current) => {
        if (!current.event) return null;
        const { rect, box, start, event, handle, elements, ids } = current;
        const dx = (event.x - start.x) * 100 / box.width;
        const dy = (event.y - start.y) * 100 / box.height;
        if (!current.preview && Math.abs(dx) < 0.2 && Math.abs(dy) < 0.2) return null;
        const raw = handle ? resizeRect(rect, handle, dx, dy) : moveRect(rect, dx, dy);
        // Alt lets go of the grid and the magnet while dragging; the Ímã
        // button turns the magnet off for good (E5 = A).
        const snapped = event.alt ? { rect: raw, guides: [] }
            : grid.on ? { rect: gridRect(raw, grid.step, handle), guides: [] }
                : canvas.snap ? snapRect(raw, current.others, { resize: handle, margin: 5 }) : { rect: raw, guides: [] };
        const next = ids.length > 1
            ? moveElements(elements, ids, snapped.rect.x - rect.x, snapped.rect.y - rect.y)
            : elements.map((layer) => layer.id === current.id ? { ...layer, ...snapped.rect } : layer);
        // Where it is (or its size) in px, and the nearest gap on each side.
        const lead = next.find((layer) => layer.id === current.id);
        return { elements: next, guides: snapped.guides, measure: lead ? { rect: lead, ...dragMeasure(lead, current.shown, handle) } : null };
    };
    const onMove = (e) => {
        const current = drag.current;
        if (!current || current.pointer !== e.pointerId) return;
        current.event = { x: e.clientX, y: e.clientY, alt: e.altKey };
        if (dragFrame.current) return;
        dragFrame.current = requestAnimationFrame(() => {
            dragFrame.current = 0;
            if (drag.current !== current) return;
            current.preview = prepareDrag(current);
            if (current.preview) previewRef.current?.(current.preview);
        });
    };
    const endDrag = (cancel = false, event = null) => {
        const current = drag.current;
        if (!current || (event && current.pointer !== event.pointerId)) return;
        if (dragFrame.current) cancelAnimationFrame(dragFrame.current);
        dragFrame.current = 0;
        drag.current = null;
        if (current.target.hasPointerCapture?.(current.pointer)) current.target.releasePointerCapture(current.pointer);
        previewRef.current?.(null);
        if (cancel) return;
        if (event) current.event = { x: event.clientX, y: event.clientY, alt: event.altKey };
        const preview = prepareDrag(current);
        if (preview) set({ elements: preview.elements });
    };

    // Keys: arrows nudge, Delete removes (Backspace never does: on Windows
    // it is not a delete key, audit C-11), Ctrl+D duplicates, Ctrl+S saves,
    // Ctrl+Z undoes and Ctrl+Y / Ctrl+Shift+Z redo (a text field keeps its
    // own while it has the focus, audit C-33);
    // Esc steps out (field, picker, selection, then the window). Hosted in
    // the console's window (escRef set), Esc comes routed from the console
    // instead (keys.js ESC_ORDER "window"), stepping out the same way; the
    // (x) ("all") leaves the whole stack through the guard. leaveRef is
    // the detached footer's guarded Fechar.
    // Espaço held over the canvas: a drag moves the view (E5 = A).
    const spaceRef = useRef(false);
    const [spaceOn, setSpaceOn] = useState(false);
    const overStage = useRef(false);
    const pan = useRef(null);
    if (escRef) escRef.current = (mode) => { if (drag.current) endDrag(true); else if (mode !== "esc") return leave(mode === "all"); else if (adding) setAdding(false); else if (pickImage) setPickImage(false); else if (pickBgImage) setPickBgImage(false); else if (starting) setStarting(null); else if (sel) setSel(null); else leave(); return undefined; };
    if (leaveRef) leaveRef.current = () => leave();
    const keysRef = useRef(null);
    keysRef.current = (e) => {
        if (!active) return; // another page of the window covers this one
        // Only what opens OVER the editor takes the keys (the library, a
        // right-click menu, a confirm). In the detached window, Esc closes
        // the library itself (its scrim) — in the console's window the
        // console routes that (ESC_ORDER "library" before "window").
        const libScrim = document.querySelector(".console .lib-scrim");
        if (libScrim) { if (!escRef && e.key === "Escape") { e.preventDefault(); e.stopPropagation(); libScrim.click(); } return; }
        if (document.querySelector(".console .ctx-scrim, .console .confirm-scrim")) return;
        const typing = ["INPUT", "TEXTAREA", "SELECT"].includes(e.target?.tagName);
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") { e.preventDefault(); e.stopPropagation(); save(); return; }
        const hk = draft ? historyKey(e, hasOwnUndo(e.target)) : null;
        if (hk) { e.preventDefault(); e.stopPropagation(); setConfirm(null); history[hk](); return; }
        if (e.key === "Escape") {
            if (drag.current) { e.preventDefault(); e.stopPropagation(); endDrag(true); return; }
            if (escRef) return; // the console routes it
            e.preventDefault(); e.stopPropagation();
            if (typing) { e.target.blur(); return; }
            if (adding) { setAdding(false); return; }
            if (pickImage) { setPickImage(false); return; }
            if (sel) { setSel(null); return; }
            leave();
            return;
        }
        // Espaço + arrastar moves the view of a zoomed canvas (E5 = A).
        if (e.key === " " && !typing && overStage.current && !e.repeat) { e.preventDefault(); e.stopPropagation(); spaceRef.current = true; setSpaceOn(true); return; }
        if (e.key === " " && spaceRef.current) { e.preventDefault(); return; }
        if (typing || !selected || drag.current) return;
        const step = e.shiftKey ? NUDGE.big : NUDGE.step;
        const nudge = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
        if (nudge) { e.preventDefault(); e.stopPropagation(); setConfirm(null); history.mark(`nudge:${marked.join(",")}`, NUDGE_WINDOW); onElements((els) => moveElements(els, marked, nudge[0], nudge[1])); return; }
        if (e.key === "Delete") { e.preventDefault(); e.stopPropagation(); removeMarked(); return; }
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "d") { e.preventDefault(); e.stopPropagation(); duplicateEl(selected); }
    };
    useEffect(() => {
        const onKey = (e) => keysRef.current(e);
        const offSpace = (e) => { if ((!e || e.key === " ") && spaceRef.current) { spaceRef.current = false; setSpaceOn(false); } };
        window.addEventListener("keydown", onKey, true);
        window.addEventListener("keyup", offSpace, true);
        window.addEventListener("blur", offSpace);
        return () => { window.removeEventListener("keydown", onKey, true); window.removeEventListener("keyup", offSpace, true); window.removeEventListener("blur", offSpace); };
    }, []);
    // ---- The view: zoom to 400 % at the pointer, Espaço + arrastar (E5 = A) ----
    const [stageEl, setStageEl] = useState(null);
    const zoomAnchor = useRef(null);
    const zoomRef = useRef(zoom);
    zoomRef.current = zoom;
    // A new zoom keeps the point under the pointer (else the stage's middle) where it was.
    const zoomAt = useCallback((next, x = null, y = null) => {
        const z = stageEl?.querySelector(".le-zoom");
        if (z) {
            const r = z.getBoundingClientRect();
            const s = stageEl.getBoundingClientRect();
            const ax = x ?? s.left + s.width / 2, ay = y ?? s.top + s.height / 2;
            zoomAnchor.current = { fx: (ax - r.left) / (r.width || 1), fy: (ay - r.top) / (r.height || 1), x: ax, y: ay };
        }
        setZoom(next);
    }, [stageEl]);
    useLayoutEffect(() => {
        const a = zoomAnchor.current;
        zoomAnchor.current = null;
        const r = a && stageEl?.querySelector(".le-zoom")?.getBoundingClientRect();
        if (!r) return;
        stageEl.scrollLeft += r.left + a.fx * r.width - a.x;
        stageEl.scrollTop += r.top + a.fy * r.height - a.y;
    }, [zoom, stageEl]);
    useEffect(() => {
        if (!stageEl) return undefined;
        const onWheel = (e) => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); zoomAt(zoomWheel(zoomRef.current, e.deltaY), e.clientX, e.clientY); };
        stageEl.addEventListener("wheel", onWheel, { passive: false });
        return () => stageEl.removeEventListener("wheel", onWheel);
    }, [stageEl, zoomAt]);

    // What the canvas shows ("Mostrar com", Rodada G2): a sample song 42
    // minutes into a service with a Setlist, nothing on air, a timer on air,
    // or what is on air when something is (else the sample song) — so every
    // element can be seen in the state its Aparece rule shows it.
    const madeAt = useRef(keryx.live.now());
    const sampleDoc = useMemo(() => {
        const session = { startedAt: madeAt.current - 42 * 60000 };
        return { sample: { ...sampleLive(madeAt.current), session }, idle: { ...emptyState(madeAt.current), session }, video: { ...sampleVideo(madeAt.current), session }, pdf: { ...samplePdf(madeAt.current), session } };
    }, []);
    // The timer starts again each time "Timer" is picked, so it never sits
    // at 00:00:00 in an editor left open.
    const [toolAt, setToolAt] = useState(() => keryx.live.now());
    const toolDoc = useMemo(() => ({ ...sampleTimer(toolAt), session: sampleDoc.idle.session }), [toolAt, sampleDoc]);
    const pickSource = (v) => { if (v === "tool") setToolAt(keryx.live.now()); setSource(v); };
    const liveOn = onAirDoc(liveState);
    const shown = source === "tool" ? toolDoc : source === "idle" ? sampleDoc.idle : source === "video" ? sampleDoc.video : source === "pdf" ? sampleDoc.pdf : source === "sample" || !liveOn ? sampleDoc.sample : { ...liveOn, session: liveOn.session || sampleDoc.sample.session };
    // A screen that shows only avisos (Comunicação) gets an example aviso
    // when none is on air, as Telas e saídas' still does: a song would
    // leave it on the idle look. "Sem nada no ar" and "Timer" mean just that.
    const noticeDoc = useMemo(() => sampleNotice(madeAt.current), []);
    const avisos = renderer && noticeOnly(ruleOf(pref, path)) && !shown.communication && (source === "sample" || source === "auto") ? { ...shown, communication: noticeDoc.communication } : shown;
    // Ajustes › Aviso rápido › Ver exemplo (Rodada E3): an example bar on
    // the canvas while the settings half is open, unless one is on air.
    const [alertSample, setAlertSample] = useState(null);
    const live = alertSample && tab === "ajustes" && !avisos.alert ? { ...avisos, alert: alertSample } : avisos;
    // On: the example shows (a fresh one when asked, so its entrance plays).
    // The sample wears the church's look (Configurações › Telas e saídas › Avisos), as alert.show does.
    const churchPrefs = usePrefs();
    const projRow = prefRows.find((r) => r.screen_path === "/Projection");
    const sampleLook = sentAlertLook(churchAlertLook(churchPrefs.alert_look, projRow?.options));
    const showAlertSample = (on, fresh = false) => setAlertSample((cur) => (on ? (cur && !fresh ? cur : { ...sampleAlert(Date.now()), ...(sampleLook ? { look: sampleLook } : {}) }) : null));
    // The preview is always THIS screen, with its real settings: prefState +
    // the kp-out vars (renderer pages), the Escala alone (Palco e Pastor).
    const bgPrefs = useBackgroundPrefs();
    const ctxTheme = renderer && pref.themeId ? themeOnScreen(themes.find((t) => t.id === pref.themeId) || null, bgPrefs) : null;
    const screenState = renderer ? prefState(path, live, pref, ctxTheme) : undefined;
    // The Aviso rápido over the whole drawing, in this screen's look, as the
    // page draws it (OutputScreen, StageView); the Pastor's draws none.
    const canvasAlert = renderer ? screenState?.alert ?? null : path === "/StageView" ? (live.content ? alertOf(live, pref, path) : null) : undefined;
    // Why each element is drawn or faint in this state (elementState: the
    // eye, the Aparece rule, nothing to say), as the canvas computes it.
    // The rules read no clock: the time now is enough (the canvas ticks its own).
    const elCtx = layoutContext({ live, now: keryx.live.now(), upcoming: SAMPLE_ITEMS, hasService: true, church, elements: draft?.elements || [], teacher: !renderer });
    const stateOf = (el) => elementState(el, elCtx, { logoUrl: church.logo, elements: draft?.elements || [] });
    // A part of the Palco's default drawing switched off in its Ajustes says so.
    const reasonOf = (el, st) => switchReason(el, path, own) || ghostReason(el, st);
    const selState = selected ? stateOf(selected) : "shown";
    // The names by role (E3 = A: "Faixa de cima", "Hora grande"…).
    const names = useMemo(() => elementNames(draft?.elements || []), [draft?.elements]);
    const nameOfEl = (el) => names.get(el.id) || typeOf(el.type)?.name || "";
    // The list in two groups (E3 = A): what this state draws (its eye off
    // included), and what only another state does, folded.
    const listEls = draft ? draft.elements.slice().reverse() : [];
    const otherIds = new Set(listEls.filter((el) => inOtherState(el, stateOf(el), source)).map((el) => el.id));
    const hereEls = listEls.filter((el) => !otherIds.has(el.id));
    const otherEls = listEls.filter((el) => otherIds.has(el.id));
    const hereIds = useRef([]);
    hereIds.current = hereEls.map((el) => el.id);
    // Dragging a row of this state's group changes who draws on top among
    // them (top first); the other states' keep their places.
    const elSort = useSortable({
        keys: hereEls.map((el) => el.id),
        onDrop: (from, over) => setDraft((d) => {
            const ids = hereIds.current;
            const top = d.elements.slice().reverse();
            const moved = moveTo(top.filter((e) => ids.includes(e.id)), from, over);
            let k = 0;
            return { ...d, elements: top.map((e) => (ids.includes(e.id) ? moved[k++] : e)).reverse() };
        }),
    });
    // A pick of an element another state draws takes "Mostrar com" there (E2 = A).
    const showStateOf = (el, e) => { if (e?.ctrlKey || e?.metaKey || e?.shiftKey) return; const to = targetSource(el, stateOf(el), source); if (to) pickSource(to); };
    const pickRow = (el, e) => { showStateOf(el, e); pickEl(el.id, e); };
    const pickGhost = (el, e) => {
        if (e.button !== 0) return;
        e.preventDefault(); e.stopPropagation();
        setTab("desenho");
        if (e.ctrlKey || e.metaKey || e.shiftKey) { pickEl(el.id, e); return; }
        showStateOf(el, e);
        setSel(el.id);
    };
    // A pick on the canvas brings its row into view (E4 = A), opening its group.
    useEffect(() => {
        if (!sel || tab !== "desenho") return undefined;
        if (otherIds.has(sel)) setOthersOpen(true);
        const frame = requestAnimationFrame(() => listScrollRef.current?.querySelector(`[data-el-row="${CSS.escape(sel)}"]`)?.scrollIntoView({ block: "nearest" }));
        return () => cancelAnimationFrame(frame);
    }, [sel, tab, source]); // eslint-disable-line react-hooks/exhaustive-deps

    const pictures = media.filter((m) => (m.type === "image" || m.type === "gif") && !m.missing);
    const nameOf = (url) => media.find((m) => m.file_url === url)?.title || decodeURIComponent(String(url).split("/").pop() || "imagem");

    const type = selected ? typeOf(selected.type) : null;
    const cLike = { say, live: liveState };
    // The element the text bar shows: the one the form edits, else the first marked that draws text.
    const barEl = lookEls.find((e) => e.id === sel) || lookEls[0] || null;

    const screensMenu = <ScreensMenu path={path} screens={EDITOR_SCREENS} onPick={switchTo} />;

    // A ready drawing in place of the current one: a factory model, or
    // another screen's own design (Rodada C, fase d2 — the catalog's one
    // useful door, without the catalog).
    const applyDesign = async (label, layout) => {
        if (dirty && askCtx && !(await askCtx({ title: "Substituir o desenho?", text: `O desenho atual de ${name} dá lugar a ${label}; nada é salvo sem "Salvar a tela".`, ok: "Substituir", danger: true }))) return;
        setDraft(normalizeLayout({ ...duplicateLayout(layout), name: "", factory: false }));
        setSel(null);
        setStarting(null);
    };
    const copySources = EDITOR_SCREENS.filter((p) => p !== path && p !== "/StreamView").map((p) => {
        const r = prefRows.find((x) => x.screen_path === p) || null;
        const d = screenDesign(p, normalizePref(r), []);
        return { path: p, name: outputLook(p, r).name, design: d.own ? d.layout : null };
    }).filter((s) => s.design);
    // The church's models (Rodada P, P8-3; layoutEditor.js): ScreenLayout
    // rows, synced between the church's computers, listed beside the
    // factory ones; "Salvar como modelo" names one and never overwrites.
    const client = useQueryClient();
    const modelRows = useQuery({ queryKey: ["editor", "screenModels"], queryFn: () => keryx.entities.ScreenLayout.list() }).data;
    useEffect(() => keryx.entities.ScreenLayout.subscribe(() => client.invalidateQueries({ queryKey: ["editor", "screenModels"] })), [client]);
    const models = useMemo(() => churchModels(modelRows), [modelRows]);
    const saveModel = async () => {
        if (!draft?.elements.length) { say("Ponha ao menos um elemento na tela antes de salvar como modelo."); return; }
        const typed = askText ? await askText({ title: "Salvar como modelo", placeholder: "Nome do modelo", ok: "Salvar modelo", hint: "Fica em “Começar de um modelo…”, para esta e as outras telas, em todos os computadores da igreja." }) : `${name} · modelo`;
        const label = (typed || "").trim().slice(0, 60);
        if (!label) return;
        if (modelNameTaken(models, label)) { say(`Já existe um modelo "${label}". Escolha outro nome.`); return; }
        try { await keryx.entities.ScreenLayout.create(modelFields(draft, label, path)); say(`Modelo "${label}" salvo. Está em “Começar de um modelo…”.`); } catch (err) { say(err?.message || "Não foi possível salvar o modelo."); }
    };
    const deleteModel = async (m) => {
        if (askCtx && !(await askCtx(deleteQuestion("o modelo", m.name)))) return;
        try { await keryx.entities.ScreenLayout.delete(m.id); say(`Modelo "${m.name}" excluído. As telas que começaram dele não mudam.`); } catch (err) { say(err?.message || "Não foi possível excluir o modelo."); }
    };
    // A row of the element list: its name by role, its rule as a chip only
    // where it is not the common one (another state's always says where it
    // shows), and the lock, the eye and Tirar. `di`: its place among this
    // state's rows (they drag), null for another state's.
    const elRow = (el, di, other) => {
        const t = typeOf(el.type);
        const st = stateOf(el);
        const nm = nameOfEl(el);
        const chip = el.hidden && switchReason(el, path, own) ? "Desligado em Ajustes" : rowChip(el, other);
        return (
            <Row key={el.id} single icon={t.icon} title={nm}
                className={`${marked.includes(el.id) ? (many ? "is-marked" : "is-selected") : ""} ${st !== "shown" ? "is-dim" : ""} ${hover === el.id ? "is-hover" : ""}`}
                onClick={(e) => pickRow(el, e)} onMouseEnter={() => setHover(el.id)} onMouseLeave={() => leaveHover(el.id)}
                dragProps={di === null ? { "data-el-row": el.id } : { ...elSort.rowProps(di, { label: nm, icon: t.icon }), style: elSort.rowStyle(di), "data-el-row": el.id }}
                actions={<>
                    <IconBtn name={el.locked ? "lock" : "unlock"} small title={el.locked ? "Desbloquear posição" : "Bloquear posição"} aria-label={`${el.locked ? "Desbloquear" : "Bloquear"} posição de ${nm}`} onClick={(e) => { e.stopPropagation(); setEl(el.id, { locked: !el.locked }); }} />
                    <IconBtn name={el.hidden ? "eye-off" : "eye"} small className={st === "rule" || st === "empty" ? "le-eye-ghost" : ""} title={el.hidden ? "Mostrar o elemento" : st === "shown" ? "Esconder o elemento (ele fica no lugar)" : `${reasonOf(el, st)} O olho esconde o elemento.`} aria-label={`${el.hidden ? "Mostrar" : "Esconder"} ${nm}`} onClick={(e) => { e.stopPropagation(); setEl(el.id, { hidden: !el.hidden }); }} />
                    <IconBtn name="x" small title="Tirar da tela" aria-label={`Tirar ${nm} da tela`} onClick={(e) => { e.stopPropagation(); remove(el.id); }} />
                </>}>
                {chip && <span className={`le-rule ${other ? "is-out" : ""}`} title={other ? `Aparece ${chip.toLowerCase()} · um clique mostra a tela nesse estado` : `Aparece: ${chip}`}>{chip}</span>}
                {di !== null && <span className="kx-glyph" title="Arraste para mudar quem desenha por cima"><Icon name="grip" /></span>}
            </Row>
        );
    };
    const tabs = isStream ? null : <Seg small value={tab} onChange={setTab} label="Editar tela" options={[["desenho", "Composição"], ["ajustes", "Ajustes"]]} />;

    // The colour and transparency of a Faixa or a Caixa (owner 2026-12-16, E6 =
    // A); a Faixa coloured before keeps its old colour, solid, until changed.
    const fillRows = (el, kind, of) => {
        const base = el.fill || (kind === "band" ? el.color : "");
        const clear = el.fill_clear !== "" ? Number(el.fill_clear) : kind === "band" && !el.fill && el.color ? 0 : FILL_CLEAR[kind];
        const pct = Math.round(clear * 100);
        return <>
            <span className="k">Cor</span>
            <span className="nv-inline">
                <input type="color" className="ed-color" value={base || "#171716"} onChange={(e) => setEl(el.id, { fill: e.target.value })} aria-label={`Cor ${of}`} title={`Cor ${of}`} />
                {base && <Btn small onClick={() => setEl(el.id, { fill: "", ...(kind === "band" ? { color: "" } : {}) })}>Cor padrão</Btn>}
            </span>
            <span className="k">Transparência</span>
            <span className="nv-inline">
                <input type="range" className="le-range" min={0} max={90} step={1} value={pct} onChange={(e) => setEl(el.id, { fill_clear: Number(e.target.value) / 100 })} aria-label={`Transparência ${of}`} />
                <span className="kx-meta">{pct} %</span>
            </span>
        </>;
    };
    // A drawn element's box on the canvas: it takes the click, drags, and wears the handles when picked.
    const hitOf = (el) => (
        <div key={el.id} data-element-id={el.id} className={`le-hit ${marked.includes(el.id) ? "is-sel" : ""} ${stateOf(el) !== "shown" ? "is-out" : ""} ${hover === el.id ? "is-hover" : ""}`} style={{ left: `${el.x}%`, top: `${el.y}%`, width: `${el.w}%`, height: `${el.h}%` }}
            title={[nameOfEl(el), reasonOf(el, stateOf(el))].filter(Boolean).join(" · ")} onPointerDown={(e) => startDrag(e, el)} onDoubleClick={() => setSel(el.id)}
            onPointerEnter={() => setHover(el.id)} onPointerLeave={() => leaveHover(el.id)}>
            {!el.locked && !many && sel === el.id && HANDLES.map((h) => <i key={h} className={`le-h ${h}`} onPointerDown={(e) => startDrag(e, el, h)} />)}
        </div>
    );
    const body = (
        <>
            {screensMenu}
            <div className="col nv-l" style={colAjustes.style}>
                <Panel caption={isStream ? "Ajustes" : tabs} actions={!isStream && !hosted && <span className="kx-count">{name}{dirty ? " · não salvo" : ""}</span>} bodyStyle={{ display: "flex", flexDirection: "column" }}>
                    <input ref={fileRef} type="file" hidden accept="image/*" onChange={(e) => { const el = selected; copies.copy(e.target.files?.[0], (url) => { if (el) setProp(el.id, "url", url); setPickImage(false); }); e.target.value = ""; }} />
                    <input ref={bgFileRef} type="file" hidden accept="image/*" onChange={(e) => { copies.copy(e.target.files?.[0], (url) => { setDraft((d) => ({ ...d, background: { ...d.background, image: url } })); setPickBgImage(false); }); e.target.value = ""; }} />
                    {/* The text bar (Rodada P, P8-3 = A), fixed over the
                        column while an element that draws text is marked;
                        with several marked it dresses them all. */}
                    {!isStream && tab === "desenho" && barEl && (
                        <TextBar value={elementBar(barEl)} onChange={(p) => setLook(barToElement(p))} center="center" colorReset="Cor padrão" spacing
                            font={<select className="pl-input" style={{ width: "auto" }} value={barEl.font} onChange={(e) => setLook({ font: e.target.value })} aria-label="Fonte">{FONTS.map(([k, label]) => <option key={k} value={k}>{label}</option>)}</select>}
                            size={{ value: barEl.size, min: SIZE_RANGE[0], max: SIZE_RANGE[1], step: 0.1, unit: "% da altura", onChange: (n) => setLook({ size: n }) }} />
                    )}
                    <div className="nv-scroll cfg">
                        {isStream && <div className="listhead"><span className="kx-meta">A Transmissão é uma legenda sobre a transmissão ao vivo, sem canvas: só os ajustes abaixo.</span></div>}
                        {!isStream && tab === "desenho" && draft && <>
                        <div className="listhead"><span className="kx-meta">As mudanças da composição entram na tela ao salvar.</span></div>
                        <div className="frm nv-frm">
                            <span className="k">Fundo</span>
                            <span className="nv-inline">
                                <input type="color" className="ed-color" value={draft.background.color || "#101014"} onChange={(e) => set({ background: { ...draft.background, color: e.target.value } })} aria-label="Cor de fundo" title="Cor de fundo" />
                                {draft.background.color && <Btn small onClick={() => set({ background: { ...draft.background, color: "" } })}>Cor padrão</Btn>}
                                <Switch on={draft.background.song_image} onChange={(on) => set({ background: { ...draft.background, song_image: on } })} label="Imagem da música no fundo" />
                            </span>
                            {/* A picture of its own behind everything — the
                                renderer always drew background.image; no UI
                                until Rodada C, fase d2. The song's picture
                                wins while one is on air. */}
                            <span className="k">Imagem no fundo</span>
                            <span className="nv-inline">
                                {draft.background.image ? <span className="nv-chip" style={{ flex: 1 }}><Icon name="image" /><span>{nameOf(draft.background.image)}</span><IconBtn name="x" small title="Tirar a imagem do fundo" onClick={() => set({ background: { ...draft.background, image: "" } })} /></span> : null}
                                <Btn small on={pickBgImage} onClick={() => setPickBgImage(!pickBgImage)}><Icon name="image" />{draft.background.image ? "Trocar…" : "Escolher…"}</Btn>
                            </span>
                            {pickBgImage && (
                                <>
                                    <span className="k" />
                                    <div className="nv-pick">
                                        <div className="listhead"><span className="kx-section">Imagem do fundo</span><span style={{ flex: 1 }} /><Btn small onClick={() => bgFileRef.current?.click()}><Icon name="folder" />Do computador…</Btn></div>
                                        {!pictures.length && <div className="listhead"><span className="kx-meta">Nada na Mídia ainda · use Do computador…</span></div>}
                                        {pictures.slice(0, 40).map((m) => <Row key={m.id} single icon="image" title={m.title} onClick={() => { set({ background: { ...draft.background, image: m.file_url } }); setPickBgImage(false); }} />)}
                                    </div>
                                </>
                            )}
                            {(draft.background.song_image || draft.background.image) && <>
                                <span className="k">Escurecer</span>
                                <span className="nv-inline">
                                    <input type="range" className="le-range" min={0} max={95} step={1} value={Math.round(draft.background.dim * 100)} onChange={(e) => set({ background: { ...draft.background, dim: Number(e.target.value) / 100 } })} aria-label="Escurecer a imagem do fundo" />
                                    <span className="kx-meta">{Math.round(draft.background.dim * 100)}%</span>
                                </span>
                            </>}
                        </div>

                        <div className="listhead"><span className="kx-section">Elementos <span className="kx-count">· {draft.elements.length}</span></span><span style={{ flex: 1 }} /><Btn small on={adding} onClick={() => setAdding(!adding)}><Icon name="plus" />Adicionar</Btn></div>
                        {adding && (
                            <div className="nv-pick le-types">
                                <input className="pl-input" value={elementSearch} onChange={(e) => setElementSearch(e.target.value)}
                                    placeholder="Buscar elemento" aria-label="Buscar elemento" />
                                {!palette.length && <span className="kx-meta" role="status">Nenhum elemento encontrado.</span>}
                                {palette.map(({ group, label, types }) => (
                                    <React.Fragment key={group}>
                                        <div className="kx-menu-h"><span className="kx-section">{label}</span></div>
                                        {types.map((t) => <Row key={t.id} icon={t.icon} title={t.name} meta={ELEMENT_HINTS[t.id]} onClick={() => add(t.id)}
                                            dragProps={{ draggable: true, onDragStart: (e) => e.dataTransfer.setData("application/x-keryx-element", t.id) }} />)}
                                    </React.Fragment>
                                ))}
                            </div>
                        )}
                        {!draft.elements.length && !adding && <div className="listhead"><span className="kx-meta">Use Adicionar para inserir o primeiro elemento.</span></div>}
                        {/* Two groups (owner 2026-12-16, E3 = A): what this state draws, topmost
                            first — dragging a row changes who draws on top (dropOrder.js moveTo) —
                            and, folded, what only another state draws; a pick there shows that
                            state. The eye hides an element without losing its place. */}
                        <div ref={listScrollRef} className="le-list">
                        {otherEls.length > 0 && <div className="listhead le-group"><span className="kx-section">Neste estado <span className="kx-count">· {hereEls.length}</span></span></div>}
                        <div className={`le-els ${elSort.sorting ? "is-sorting" : ""}`} role="list" aria-label="Elementos deste estado" {...elSort.listProps}>
                            {hereEls.map((el, di) => elRow(el, di, false))}
                        </div>
                        {otherEls.length > 0 && <>
                            <button type="button" className="listhead le-group is-fold" aria-expanded={othersOpen} onClick={() => setOthersOpen(!othersOpen)}>
                                <Icon name={othersOpen ? "chevron-down" : "chevron-right"} size={12} />
                                <span className="kx-section">Em outros estados <span className="kx-count">· {otherEls.length}</span></span>
                            </button>
                            {othersOpen && <div className="le-els" role="list" aria-label="Elementos de outros estados">{otherEls.map((el) => elRow(el, null, true))}</div>}
                        </>}
                        </div>

                        {/* The drawing's tail: ready starting points and the
                            way back (Rodada C, fase d2 — the factory models
                            had no door since the catalog died). */}
                        <div className="listhead le-starts">
                            <Btn small on={starting === "model"} onClick={() => setStarting(starting === "model" ? null : "model")}>Começar de um modelo…</Btn>
                            {copySources.length > 0 && <Btn small on={starting === "copy"} onClick={() => setStarting(starting === "copy" ? null : "copy")}>Copiar de outra tela…</Btn>}
                            <Btn small disabled={!draft?.elements.length} onClick={saveModel} title="Guarda este desenho como um modelo da igreja, para começar outras telas dele">Salvar como modelo…</Btn>
                            <span style={{ flex: 1 }} />
                            {draft && (own || dirty) && <Btn small kind={confirm === "reset" ? "air" : ""} onClick={resetToPage}>{confirm === "reset" ? "Voltar mesmo" : "Voltar ao padrão…"}</Btn>}
                        </div>
                        {starting === "model" && (
                            <div className="nv-pick">
                                <div className="kx-menu-h"><span className="kx-section">De fábrica</span></div>
                                {FACTORY_LAYOUTS.map((l) => <Row key={l.id} single icon="layers" title={l.name} onClick={() => applyDesign(`o modelo "${l.name}"`, l)} />)}
                                <div className="kx-menu-h"><span className="kx-section">Da igreja</span></div>
                                {!models.length && <div className="listhead"><span className="kx-meta">Nenhum ainda · “Salvar como modelo…” guarda o desenho de uma tela aqui.</span></div>}
                                {models.map((m) => <Row key={m.id} single icon="layers" title={m.name} meta={categoryLabel(m.category)} onClick={() => applyDesign(`o modelo "${m.name}"`, m)}
                                    actions={<IconBtn name="trash" small title="Excluir o modelo…" aria-label={`Excluir o modelo ${m.name}`} onClick={(e) => { e.stopPropagation(); deleteModel(m); }} />} />)}
                            </div>
                        )}
                        {starting === "copy" && (
                            <div className="nv-pick">
                                {copySources.map((s) => <Row key={s.path} single icon="monitor" title={s.name} meta="o desenho salvo dessa tela" onClick={() => applyDesign(`o desenho de ${s.name}`, s.design)} />)}
                            </div>
                        )}
                        </>}
                        {/* The output's visual settings (content, Mostrar,
                            theme, margins…): they save at once, outside the
                            drawing's draft — their own half since Rodada C. */}
                        {(isStream || tab === "ajustes") && <><div className="listhead"><span className="kx-meta">Os ajustes da saída são aplicados ao alterar.</span></div><OutputAjustes output={{ key: path, label: name }} row={row} themes={themes} c={cLike} alertSample={Boolean(alertSample)} onAlertSample={showAlertSample} /></>}
                    </div>
                    {/* The properties under the list, each half scrolling on its own
                        (owner 2026-12-16, E4 = A); the splitter between them is this computer's. */}
                    {!isStream && tab === "desenho" && draft && !many && !selected && <div className="listhead le-props-none"><span className="kx-meta">Escolha um elemento na lista ou na tela.</span></div>}
                    {!isStream && tab === "desenho" && draft && (many || selected) && <>
                        <Split horizontal size={propsH} onSize={setPropsH} sign={-1} clamp={clampProps} onReset={() => setPropsH(PROPS_H)} name="Altura das propriedades" />
                        <div className="nv-scroll cfg le-props" style={{ flex: `0 0 ${propsH}px` }}>
                            {many && (
                                <>
                                    <div className="listhead"><span className="kx-section">{marked.length} elementos marcados</span><span style={{ flex: 1 }} /><Btn small onClick={removeMarked} title="Delete"><Icon name="x" />Tirar da tela</Btn></div>
                                    <div className="frm nv-frm">
                                        <span className="k">Alinhar</span>
                                        <span className="nv-inline">
                                            <MenuButton label="Alinhar os elementos marcados" flip={false} trigger={(open, toggle) => <Btn small on={open} aria-haspopup="menu" aria-expanded={open} onClick={toggle}>Alinhar<Icon name="chevron-down" size={12} /></Btn>}
                                                items={ALIGN_ACTIONS.map(([how, label]) => ({ label, onSelect: () => onElements((els) => alignElements(els, marked, how)) }))} />
                                            <span className="kx-meta">pela caixa em volta deles</span>
                                        </span>
                                        <span className="k">Distribuir</span>
                                        <span className="nv-inline">
                                            <Btn small disabled={marked.length < 3} title={marked.length < 3 ? "Marque três ou mais" : "Espaços iguais entre eles, da esquerda para a direita"} onClick={() => onElements((els) => distributeElements(els, marked, "x"))}>Na horizontal</Btn>
                                            <Btn small disabled={marked.length < 3} title={marked.length < 3 ? "Marque três ou mais" : "Espaços iguais entre eles, de cima para baixo"} onClick={() => onElements((els) => distributeElements(els, marked, "y"))}>Na vertical</Btn>
                                        </span>
                                        <span className="k" />
                                        <span className="kx-meta">Arraste ou use as setas para mover o grupo.</span>
                                    </div>
                                </>
                            )}
                            {!many && selected && type && (
                                <>
                                    <div className="listhead"><span className="kx-section">{nameOfEl(selected)}</span><span style={{ flex: 1 }} />
                                        <MenuButton label="Alinhar na tela" flip={false} trigger={(open, toggle) => <Btn small on={open} aria-haspopup="menu" aria-expanded={open} title="Alinhar este elemento na tela · Ctrl + clique marca outros para alinhar entre eles" onClick={toggle}>Alinhar<Icon name="chevron-down" size={12} /></Btn>}
                                            items={ALIGN_ACTIONS.map(([how, label]) => ({ label, onSelect: () => onElements((els) => alignElements(els, [selected.id], how)) }))} />
                                        <Btn small onClick={() => duplicateEl(selected)} title="Ctrl+D"><Icon name="copy" />Duplicar</Btn></div>
                                    <div className="frm nv-frm">
                                        <span className="kx-section le-prop-heading">Posição</span>
                                        <span className="k">Posição bloqueada</span>
                                        <Switch on={Boolean(selected.locked)} onChange={(on) => setEl(selected.id, { locked: on })} label="Bloquear posição e tamanho" />
                                        <span className="k">Posição</span>
                                        <span className="nv-inline le-nums" inert={selected.locked ? "" : undefined}>
                                            <label>X<NumInput className="pl-input le-num" min={0} max={100 - selected.w} step={NUDGE.step} value={selected.x} onChange={(n) => setEl(selected.id, { x: n })} /></label>
                                            <label>Y<NumInput className="pl-input le-num" min={0} max={100 - selected.h} step={NUDGE.step} value={selected.y} onChange={(n) => setEl(selected.id, { y: n })} /></label>
                                            <span className="kx-meta">% da tela</span>
                                        </span>
                                        <span className="k">Tamanho</span>
                                        <span className="nv-inline le-nums" inert={selected.locked ? "" : undefined}>
                                            <label>L<NumInput className="pl-input le-num" min={2} max={100 - selected.x} step={NUDGE.step} value={selected.w} onChange={(n) => setEl(selected.id, { w: n })} /></label>
                                            <label>A<NumInput className="pl-input le-num" min={2} max={100 - selected.y} step={NUDGE.step} value={selected.h} onChange={(n) => setEl(selected.id, { h: n })} /></label>
                                        </span>
                                        <span className="kx-section le-prop-heading">Visibilidade</span>
                                        <span className="k">Aparece</span>
                                        <select className="pl-input" value={selected.when} onChange={(e) => setEl(selected.id, { when: e.target.value })} aria-label="Quando aparece">
                                            {WHEN.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
                                        </select>
                                        {/* Every element takes these (the renderer
                                            always drew the label; Rodada C d2). */}
                                        <span className="kx-section le-prop-heading">Aparência</span>
                                        {/* A Faixa draws no label (owner 2026-12-16, E6 = A). */}
                                        {selected.type !== "band" && <><span className="k">Rótulo</span><Field label="Rótulo" icon={null} value={selected.label} onChange={(v) => setEl(selected.id, { label: v.slice(0, 24) })} placeholder="Ex.: Próximo (opcional)" /></>}
                                        <span className="k">Opacidade</span>
                                        <span className="nv-inline">
                                            <input type="range" className="le-range" min={10} max={100} step={1} value={Math.round((Number(selected.opacity) || 1) * 100)} onChange={(e) => setEl(selected.id, { opacity: Number(e.target.value) / 100 })} aria-label="Opacidade do elemento" />
                                            <span className="kx-meta">{Math.round((Number(selected.opacity) || 1) * 100)}%</span>
                                        </span>
                                        {/* A Faixa's colour and transparency (owner 2026-12-16, E6 = A). */}
                                        {selected.type === "band" && fillRows(selected, "band", "da faixa")}
                                        {/* The Caixa behind an element that draws text: on or off, and
                                            its colour, transparency, corners and border (E6 = A). */}
                                        {LOOK_TYPES.has(selected.type) && <>
                                            <span className="kx-section le-prop-heading">Caixa</span>
                                            <span className="k">Caixa</span>
                                            <Switch on={selected.box} onChange={(on) => setEl(selected.id, { box: on })} label="Caixa atrás do elemento" />
                                            {selected.box && <>
                                                {fillRows(selected, "box", "da caixa")}
                                                <span className="k">Cantos</span><Seg small label="Cantos da caixa" value={selected.corners || "m"} options={CORNERS} onChange={(v) => setEl(selected.id, { corners: v === "m" ? "" : v })} />
                                                <span className="k">Borda</span><Switch on={selected.border !== false} onChange={(on) => setEl(selected.id, { border: on })} label="Borda da caixa" />
                                            </>}
                                        </>}
                                        {/* The font, size, N I S, Aa, alignment, colour,
                                            outline and spacing are the text bar's, over
                                            the column (Rodada P, P8-3). */}
                                        {LOOK_TYPES.has(selected.type) && <details className="le-advanced">
                                            <summary>Opções avançadas</summary>
                                            <div className="frm nv-frm">
                                                <span className="k">Vertical</span><Seg small label="Vertical" value={selected.valign} options={VALIGNS} onChange={(v) => setEl(selected.id, { valign: v })} />
                                                <span className="k">Rótulo ao lado</span>
                                                <Switch on={selected.inline} onChange={(on) => setEl(selected.id, { inline: on })} label="Rótulo ao lado do valor" />
                                                <span className="k">Ocupa o lugar vazio</span>
                                                <Switch on={selected.grow} onChange={(on) => setEl(selected.id, { grow: on })} label="Ocupa o lugar vazio" />
                                            </div>
                                        </details>}
                                        {selected.type === "next" && <><span className="k">Mostra</span><Seg small label="O que o Próximo mostra" value={selected.props.show || "both"} options={NEXT_SHOWS} onChange={(v) => setProp(selected.id, "show", v)} /></>}
                                        {(selected.type === "monitor" || selected.type === "logo" || selected.type === "image") && <>
                                            <span className="k">Alinhar</span><Seg small label="Alinhar" value={selected.align} options={ALIGNS} onChange={(v) => setEl(selected.id, { align: v })} />
                                            <span className="k">Vertical</span><Seg small label="Vertical" value={selected.valign} options={VALIGNS} onChange={(v) => setEl(selected.id, { valign: v })} />
                                        </>}
                                        {selected.type === "clock" && <><span className="k">Segundos</span><Switch on={selected.props.seconds} onChange={(on) => setProp(selected.id, "seconds", on)} label="Mostrar os segundos" /></>}
                                        {selected.type === "progress" && <><span className="k">Linha</span><span className="nv-inline"><Switch on={selected.props.line} onChange={(on) => setProp(selected.id, "line", on)} label="Linha no topo do elemento" /><span className="kx-meta">os segmentos na borda de cima e o tempo que falta à direita</span></span></>}
                                        {selected.type === "title" && <><span className="k">Artista</span><Switch on={selected.props.artist} onChange={(on) => setProp(selected.id, "artist", on)} label="Mostrar o artista" /></>}
                                        {selected.type === "current" && <><span className="k">Cifra</span><span className="nv-inline"><Switch on={selected.props.chords} onChange={(on) => setProp(selected.id, "chords", on)} label="Cifra sobre a letra" /><span className="kx-meta">os acordes sobre as sílabas, quando a letra os tem</span></span>
                                        <span className="k">Anotações</span><span className="nv-inline"><Switch on={selected.props.annotations !== false} onChange={(on) => setProp(selected.id, "annotations", on)} label="Anotações dos músicos" /><span className="kx-meta">as anotações da letra para a banda</span></span></>}
                                    {/* The Monitor's own switches (owner 2026-12-16, E6 = A): before, only the Pastor's Ajustes set them. */}
                                    {selected.type === "monitor" && <>
                                        <span className="kx-section le-prop-heading">O que mostra</span>
                                        <span className="k">Cifra</span><Switch on={selected.props.chords} onChange={(on) => setProp(selected.id, "chords", on)} label="Cifra no monitor" />
                                        <span className="k">Nome da parte</span><Switch on={selected.props.labels} onChange={(on) => setProp(selected.id, "labels", on)} label="Nome da parte no monitor" />
                                        <span className="k">Anotações</span><Switch on={selected.props.annotations} onChange={(on) => setProp(selected.id, "annotations", on)} label="Anotações no monitor" />
                                        <span className="k">Vídeo tocando</span><span className="nv-inline"><Switch on={selected.props.video} onChange={(on) => setProp(selected.id, "video", on)} label="Vídeo tocando no monitor" /><span className="kx-meta">mudo; parado, é a imagem</span></span>
                                    </>}
                                        {selected.type === "next_items" && <><span className="k">Quantos</span><span className="nv-inline le-nums"><NumInput key={selected.id} className="pl-input le-num" min={COUNT_RANGE[0]} max={COUNT_RANGE[1]} step={1} value={selected.props.count || COUNT_RANGE[0]} onChange={(n) => setProp(selected.id, "count", Math.round(n))} aria-label="Quantos itens" /><span className="kx-meta">{COUNT_RANGE[0]} a {COUNT_RANGE[1]} itens</span></span></>}
                                        {selected.type === "text" && <><span className="k">Texto</span><textarea className="ed-text nv-sub" rows={2} value={selected.props.text} onChange={(e) => setProp(selected.id, "text", e.target.value.slice(0, 400))} aria-label="Texto fixo" /></>}
                                        {selected.type === "image" && <>
                                            <span className="k">Imagem</span>
                                            <span className="nv-inline">
                                                {selected.props.url ? <span className="nv-chip" style={{ flex: 1 }}><Icon name="image" /><span>{nameOf(selected.props.url)}</span><IconBtn name="x" small title="Tirar a imagem" onClick={() => setProp(selected.id, "url", "")} /></span> : null}
                                                <Btn small on={pickImage} onClick={() => setPickImage(!pickImage)}><Icon name="image" />Escolher…</Btn>
                                            </span>
                                            <span className="k">Ajuste</span><span className="nv-inline"><Seg small label="Como a imagem enche a caixa" value={selected.props.fit || "cover"} options={IMAGE_FITS} onChange={(v) => setProp(selected.id, "fit", v)} /><span className="kx-meta">{selected.props.fit === "contain" ? "a imagem inteira" : "cobre a caixa e corta as bordas"}</span></span>
                                        </>}
                                    </div>
                                    {pickImage && selected.type === "image" && (
                                        <div className="nv-pick">
                                            <div className="listhead"><span className="kx-section">Imagem</span><span style={{ flex: 1 }} /><Btn small onClick={() => fileRef.current?.click()}><Icon name="folder" />Do computador…</Btn></div>
                                            {!pictures.length && <div className="listhead"><span className="kx-meta">Nada na Mídia ainda · use Do computador…</span></div>}
                                            {pictures.slice(0, 40).map((m) => <Row key={m.id} single icon="image" title={m.title} onClick={() => { setProp(selected.id, "url", m.file_url); setPickImage(false); }} />)}
                                        </div>
                                    )}
                                </>
                            )}
                        </div>
                    </>}
                    {draft && !isStream && !hosted && (
                        <div className="nv-foot">
                            <Btn onClick={() => leave()} title={CANCEL_TIP}>{confirm === "discard" ? "Descartar mudanças" : "Cancelar"}</Btn>
                            <Btn kind="brand" disabled={busy || !dirty} onClick={save} title={dirty ? "Ctrl+S" : "Nada mudou"}>Salvar a tela</Btn>
                        </div>
                    )}
                </Panel>
            </div>
            {colAjustes.split}
            <div className="col center">
                <Panel className="is-head-wrap" title={<>Tela <span className="kx-count">· 16:9</span></>} actions={!isStream && <>
                    {/* The optional grid (Rodada P, P8-3): moves and resizes land on it. */}
                    <Btn small on={grid.on} aria-pressed={grid.on} title="Grade: mover e redimensionar caem nas linhas (Alt solta durante o arraste)" onClick={() => setGrid({ on: !grid.on })}>Grade</Btn>
                    {grid.on && <Seg small label="Passo da grade" value={String(grid.step)} options={GRID_STEPS} onChange={(v) => setGrid({ step: Number(v) })} />}
                    {/* The magnet as a switch (owner 2026-12-16, E5 = A): Alt still lets go while dragging. */}
                    {!grid.on && <Btn small on={canvas.snap} aria-pressed={canvas.snap} title="Ímã: mover e redimensionar encostam nas bordas, no meio e nos outros elementos (Alt solta durante o arraste)" onClick={() => setCanvas({ snap: !canvas.snap })}>Ímã</Btn>}
                    {/* Zoom to 400 % (E5 = A): − and +, Ctrl + the wheel at the pointer, Espaço + arrastar moves the view. */}
                    <span className="nv-inline le-zoomer">
                        <IconBtn name="minus" small disabled={zoom <= 1} aria-label="Diminuir o zoom" title="Diminuir o zoom (Ctrl + roda)" onClick={() => zoomAt(zoomStep(zoom, -1))} />
                        <span className="kx-meta le-zoom-n" aria-live="polite">{Math.round(zoom * 100)} %</span>
                        <IconBtn name="plus" small disabled={zoom >= 4} aria-label="Aumentar o zoom" title="Aumentar o zoom (Ctrl + roda)" onClick={() => zoomAt(zoomStep(zoom, 1))} />
                    </span>
                    <Btn small disabled={zoom === 1} onClick={() => zoomAt(1)} title="A tela inteira à vista">Ajustar</Btn>
                    <Seg small label="Mostrar com" value={source} options={SOURCES} onChange={pickSource} />
                    {/* What the canvas draws of the other states (owner 2026-12-16, E1 = A): their outlines with the name, or nothing. */}
                    <Seg small label="Outros estados" value={canvas.others} options={OTHERS_MODES} onChange={(v) => setCanvas({ others: v })} />
                    {/* How the canvas works, behind a "?" (audit 2026-12-08, L13: it was a fixed paragraph under the canvas). */}
                    {draft && !isStream && <IconBtn name="help" small aria-label="Como usar a tela" title={`Como usar: arraste para mover, alças para redimensionar · setas ajustam 0,1 % (Shift 1 %) · Alt solta o ímã e a grade durante o arraste · Alt + clique pega o elemento de baixo · Ctrl + roda dá zoom, Espaço + arrastar move a vista · Ctrl ou Shift + clique marca vários · Delete tira o elemento · Ctrl+Z desfaz. A tela desenha só o estado de Mostrar com; o que aparece em outros estados é um contorno com o nome (pontilhado: desligado pelo olho ou em Ajustes), e um clique nele mostra a tela nesse estado.${path === "/VideoProjection" ? " Com um vídeo tocando, a saída Vídeo mostra só o vídeo, sem o desenho." : ""}`} />}
                </>} bodyStyle={{ display: "flex", flexDirection: "column" }}>
                    {isStream || !draft ? (
                        <Empty icon={isStream ? "text" : "monitor"} title={isStream ? "Sem canvas" : "Abrindo a tela…"}>
                            {isStream ? "A legenda da Transmissão segue os ajustes ao lado." : null}
                        </Empty>
                    ) : (
                        <CanvasPreview previewRef={previewRef}>{(preview) => (
                        <div ref={setStageEl} className={`le-stage ${spaceOn ? "is-pan" : ""}`} style={{ overflow: "auto" }}
                            onPointerEnter={() => { overStage.current = true; }} onPointerLeave={() => { overStage.current = false; }}
                            onPointerDownCapture={(e) => {
                                if (!spaceRef.current || e.button !== 0) return;
                                e.preventDefault(); e.stopPropagation();
                                pan.current = { id: e.pointerId, x: e.clientX, y: e.clientY, l: e.currentTarget.scrollLeft, t: e.currentTarget.scrollTop };
                                e.currentTarget.setPointerCapture?.(e.pointerId);
                            }}
                            onPointerMove={(e) => { const p = pan.current; if (!p || p.id !== e.pointerId) return; e.currentTarget.scrollLeft = p.l - (e.clientX - p.x); e.currentTarget.scrollTop = p.t - (e.clientY - p.y); }}
                            onPointerUp={(e) => { if (pan.current?.id === e.pointerId) pan.current = null; }}>
                          <div className="le-zoom" style={{ "--le-zoom": zoom }}>
                            <div ref={screenRef} className="le-screen" style={{ width: "100%" }} onPointerDown={() => setSel(null)}
                                onDragOver={(e) => { if (e.dataTransfer.types.includes("application/x-keryx-element")) e.preventDefault(); }}
                                onDrop={(e) => { const type = e.dataTransfer.getData("application/x-keryx-element"); if (typeOf(type)) { e.preventDefault(); add(type, pct(e)); } }}>
                                <div className={`le-fill ${renderer ? prefClass(pref) : ""}`} style={renderer ? prefVars(pref) || undefined : undefined}>
                                    <LayoutRenderer teacher={!renderer} layout={preview ? { ...draft, elements: preview.elements } : draft} live={live} screenState={screenState} alert={canvasAlert} logoUrl={church.logo} upcoming={SAMPLE_ITEMS} hasService church={church} scale={!renderer ? pref.scale : undefined} embed ghost />
                                </div>
                                <div className={`le-over ${grid.on ? "has-grid" : ""}`} style={grid.on ? { "--le-grid": `${grid.step}%` } : undefined} onPointerMove={onMove} onPointerUp={(e) => endDrag(false, e)} onPointerCancel={(e) => endDrag(true, e)} onLostPointerCapture={(e) => endDrag(true, e)}>
                                    {preview && <i className="le-safe" style={{ left: "5%", top: "5%", width: "90%", height: "90%", pointerEvents: "none" }} aria-hidden="true" />}
                                    {preview?.guides.map((g, i) => <i key={i} className={`le-guide ${g.axis}`} style={g.axis === "x" ? { left: `${g.at}%` } : { top: `${g.at}%` }} />)}
                                    {/* What this state draws takes the click; one picked in the list from
                                        another state keeps its handles, outlined. The outlines' edges and
                                        names lie over them: only those take another state's click. */}
                                    {(preview?.elements || draft.elements).filter((el) => marked.includes(el.id) || stateOf(el) === "shown").map(hitOf)}
                                    {/* What only another state draws (owner 2026-12-16, E1 = A): an outline
                                        with its name, dotted when its eye or Ajustes turn it off; it takes the
                                        click only on its edge and its name, and a click shows that state and
                                        picks it (E2 = A). "Esconder" draws none but the one under the pointer. */}
                                    {(preview?.elements || draft.elements).map((el, i, all) => {
                                        const st = stateOf(el);
                                        if (st === "shown" || marked.includes(el.id) || (canvas.others === "esconder" && hover !== el.id)) return null;
                                        const off = st === "off";
                                        // Its name moves off what is drawn at the same corner (the Cifra's
                                        // label, the notes) and off another outline's name there.
                                        const at = (o) => o.id !== el.id && Math.abs(o.x - el.x) < 2 && Math.abs(o.y - el.y) < 2;
                                        const twins = (all.some((o) => at(o) && stateOf(o) === "shown") ? 2 : 0) + all.slice(0, i).filter((o) => at(o) && stateOf(o) !== "shown").length;
                                        const nm = nameOfEl(el);
                                        const tip = [nm, reasonOf(el, st)].filter(Boolean).join(" · ");
                                        const over = { onPointerDown: (e) => pickGhost(el, e), onPointerEnter: () => setHover(el.id), onPointerLeave: () => leaveHover(el.id), title: tip };
                                        return (
                                            <div key={`o-${el.id}`} className={`le-ghost ${off ? "is-off" : ""} ${hover === el.id ? "is-hover" : ""}`} style={{ left: `${el.x}%`, top: `${el.y}%`, width: `${el.w}%`, height: `${el.h}%` }}>
                                                {["t", "b", "l", "r"].map((side) => <i key={side} className={`le-ghost-e ${side}`} {...over} />)}
                                                {/* A band holds other outlines: its name only under the pointer. */}
                                                {(el.type !== "band" || hover === el.id) && <span className={`le-ghost-tag ${twins === 1 ? "is-r" : twins > 1 ? "is-b" : ""}`} {...over}>{off && switchReason(el, path, own) ? `${nm} · desligado` : nm}</span>}
                                            </div>
                                        );
                                    })}
                                    {/* While dragging: where it is (or its size) in px of 1920 × 1080 and the gap to its nearest neighbours (E5 = A). */}
                                    {preview?.measure && <>
                                        {preview.measure.gaps.map((g) => (
                                            <i key={g.axis} className={`le-gap ${g.axis}`} style={g.axis === "x" ? { left: `${g.from}%`, width: `${g.to - g.from}%`, top: `${g.at}%` } : { top: `${g.from}%`, height: `${g.to - g.from}%`, left: `${g.at}%` }}><b>{g.px} px</b></i>
                                        ))}
                                        <span className={`le-measure ${preview.measure.rect.y + preview.measure.rect.h > 90 ? "is-above" : ""}`} style={{ left: `${preview.measure.rect.x}%`, top: `${preview.measure.rect.y + preview.measure.rect.h > 90 ? preview.measure.rect.y : preview.measure.rect.y + preview.measure.rect.h}%` }}>{preview.measure.label}</span>
                                    </>}
                                </div>
                            </div>
                          </div>
                        </div>
                        )}</CanvasPreview>
                    )}
                    {draft && !isStream && drawsItself(path) && (fromOldDesign(path, own ? saved : null) || !own) && (
                        <div className={`listhead nv-note le-one ${fromOldDesign(path, own ? saved : null) ? "is-old" : ""}`}>
                            {fromOldDesign(path, own ? saved : null)
                                ? <><span className="kx-meta"><b>Este desenho é anterior ao {path === "/PastorView" ? "Pastor" : "Palco"} novo.</b> Volte ao padrão para usar a faixa {path === "/PastorView" ? "e a lista do Próximo" : "e o Próximo embaixo"}.</span><Btn small onClick={resetToPage}>Voltar ao padrão</Btn></>
                                : <span className="kx-meta">Desenho padrão · escolha as partes visíveis em Ajustes › Conteúdo.</span>}
                        </div>
                    )}
                    {draft && !isStream && (!selected || selState !== "shown" || selected.when) && (
                        <div className="listhead nv-note">
                            {/* The selected element's state in words (the G2 mockup's line). */}
                            <span className="kx-meta le-why" aria-live="polite">
                                {!selected ? "Clique num elemento da lista ou da tela." : selState !== "shown"
                                    ? <><b>{nameOfEl(selected)}</b> está {reasonOf(selected, selState).replace(/^./, (c) => c.toLowerCase())}</>
                                    : <><b>{nameOfEl(selected)}</b> aparece agora ({(whenLabel(selected.when) || "Sempre").toLowerCase()}).</>}
                            </span>
                        </div>
                    )}
                </Panel>
            </div>
        </>
    );

    if (!hosted) return body;
    return (
        <>
            <WinBar title="Editor da tela" sub={`${name}${dirty ? " · não salvo" : ""}`}
                actions={!isStream && <>
                    <UndoRedo history={history} />
                    <Btn small onClick={() => leave()} title={CANCEL_TIP}>Cancelar</Btn>
                    <Btn small kind="brand" disabled={busy || !draft || !dirty} onClick={save} title={dirty ? "Ctrl+S" : "Nada mudou"}>Salvar a tela</Btn>
                </>}
                detach={onDetach} />
            <div className="win-body is-ed">{body}</div>
        </>
    );
}
