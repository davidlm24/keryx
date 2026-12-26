// The theme half of the Editor de temas e telas (a page of THE window):
// the ONE place a ProjectionTheme is edited (Configurações › Temas is just
// the list that opens this window; Camadas adjusts what is on air and only
// captures a theme with "Salvar como novo"). Every field of the look — the
// classics, the extras Camadas had to itself (opacity, line height, case)
// and, new, where the text sits on the screen: the lyrics box is dragged on
// the canvas (src/lib/console/themeBox.js maps it to text_align /
// text_position / text_max_width / text_nudge, "" = factory), with the 3×3
// zones as guides while dragging. Since 2026-12-20 (mockup "Editor de temas
// · arrastar a letra", T1–T4 = A) the drag moves the text itself, the guides
// are the lines it snaps to, a label says what the theme will keep, and the
// focused box takes the arrows (themeBox.js snapGuides, boxReadout, stepText).
import React, { useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { unsavedQuestion } from "@/lib/console/confirm";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { keryx } from "@/api/keryxClient";
import { Panel, Btn, Seg, Empty, WinBar, useUnsaved, settleNumBox } from "../console/kx";
import { Switch, CfgGroup } from "../console/settings/parts";
import ScreenRenderer from "@/components/screen/ScreenRenderer";
import BgChip from "../console/library/BgChip";
import { useLibraryPicker, ALL_KINDS } from "../console/library/libraryContext";
import { applyOp, emptyState } from "@shared/live-state.mjs";
import Icon from "../console/Icon";
import { IconBtn } from "../console/kx";
import { TEXT_SIZES, themeStyle, themeBackgroundArgs, defaultTheme, defaultChanges, themeName, boxOpacity, boxSummary, placeSummary, fundoSummary, transitionSummary, demoExitMs } from "@/lib/console/themes";
import { SIZE_RANGE, sizeCqw, sizePreset, sizeValue } from "@/lib/textSize";
import FontPicker, { fontNote } from "./FontPicker";
import TextBar from "./TextBar";
import { useBackgroundPrefs, useChurchFonts } from "../console/useConsoleData";
import { themeBoxRect, rectToTheme, resizeWidth, placeText, snapGuides, boxReadout, stepText, stepColumn, PLACE_DEFAULT, MIN_WIDTH, NUDGE_STEP, safeArea, marginOf, marginFromEdge, MARGIN_PRESETS } from "@/lib/console/themeBox";
import { TRANSITIONS, TRANSITION_MS, NATURAL_MS } from "@/lib/console/look";
import { transitionMs } from "@/lib/slideText";
import { bgSpec, bgFields } from "@/lib/console/backgroundSpec";
import { bgInForce, withBackgroundDefaults } from "@/lib/console/backgroundPrefs";
import { themeScreens, themeSavedSay, saveThemeTip } from "@/lib/console/lookExplain";
import { useOutputPrefRows } from "@/hooks/useOutputPref";
import { ConfirmContext } from "../console/ConfirmDialog";
import { deleteSeveral } from "../console/bulkActions";
import { useRowFollow } from "../console/useRowFollow";
import { useDraftQuestion } from "../console/useDraftRecovery";
import { songRevision } from "@/lib/console/songRevision";
import { saveRow, draftOver, movedQuestion, goneQuestion } from "@/lib/console/rowSave";
import { useWinCol } from "@/components/console/winLayout";
import useDraftHistory from "@/hooks/useDraftHistory";
import { historyKey, hasOwnUndo } from "@/lib/editorHistory";
import UndoRedo from "./UndoRedo";
const calmComputer = () => { try { return window.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch { return false; } };
// The samples the canvas dresses (as ThemeStudio had them, folded in here
// 2026-10-13): what the theme looks like on a song, a passage and a text,
// with their own slides.
const SAMPLES = {
    lyrics: { label: "Música", args: { kind: "lyrics", title: "Grande é o Senhor", slides: [{ text: "Grande é o Senhor\ne mui digno de louvor" }, { text: "Na cidade do nosso Deus\nno seu santo monte", is_chorus: true }] } },
    // Two slides: a verse, and two together (long), so the fit shows (F1 = A).
    bible: { label: "Bíblia", args: { kind: "bible", title: "João 3:16 · NVI", ref: { reference: "João 3:16" }, slides: [{ text: "Porque Deus amou o mundo de tal maneira que deu o seu Filho unigênito, para que todo aquele que nele crê não pereça, mas tenha a vida eterna.", ref: "João 3:16 · NVI" }, { text: "16 Porque Deus amou o mundo de tal maneira que deu o seu Filho unigênito, para que todo aquele que nele crê não pereça, mas tenha a vida eterna. 17 Pois Deus enviou o seu Filho ao mundo, não para condenar o mundo, mas para que este fosse salvo por meio dele.", ref: "João 3:16-17 · NVI" }] } },
    text: { label: "Texto", args: { kind: "text", title: "Avisos", slides: [{ text: "Culto de oração\nquarta-feira às 20h" }] } },
};

// "outline" draws hollow letters: it is "Vazado" since the Rodada HF2, when the
// Contorno became its own row (a width and a colour, with any effect).
const EFFECTS = [["shadow", "Sombra"], ["double-shadow", "Sombra dupla"], ["glow", "Brilho"], ["3d", "3D"], ["neon", "Neon"], ["outline", "Vazado"], ["none", "Nenhum"]];
const BOXES = [["", "Sem"], ["band", "Faixa"], ["block", "Bloco"]];
const V_POS = [["top", "Alto"], ["", "Meio"], ["bottom", "Baixo"]];
// Quando não cabe (owner 2026-10-29, F3 = A): the screens always fit the
// slide whole; "split" first cuts a Bíblia or Texto slide that holds more
// than the theme can (textBudget.js). Songs keep their slides and shrink.
const OVERFLOW = [["", "Diminuir a letra"], ["split", "Dividir em mais slides"]];
// show_item_title is the theme's since the Rodada B 2026-10-14 (it was the
// church's, Aparência): a new theme starts with it on; a theme from before
// the field opens as on and saves the choice — prefs v3 already filled the
// existing themes with the church's value, so this only meets a backup
// restored from an older KERYX.
const BLANK = {
    name: "", font_family: "sans", font_size: "large", text_effect: "shadow", text_color: "#ffffff", text_color_2: "",
    text_opacity: "", text_max_width: "", line_height: "", text_case: "", text_nudge: "", text_margin: "", text_align: "", text_position: "", text_decoration: "", text_justify: "", overflow: "",
    font_weight: "", font_style: "", letter_spacing: "", text_outline_px: "", text_outline_color: "", note: "",
    text_box: "", text_box_color: "", text_box_opacity: "", transition: "", transition_ms: "", show_item_title: true,
    background_image: "", background_fit: "", background_dim: "", background_blur: "",
};
const FIELDS = Object.keys(BLANK);
// Saved together (rowSave.js): half of a background is another background.
const GROUPS = [Object.keys(bgFields(null)), ["text_position", "text_nudge"]];
const sameJson = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const pick = (row) => { const out = { ...BLANK }; for (const k of FIELDS) if (row?.[k] != null) out[k] = row[k]; return { ...out, ...bgFields(bgSpec(row)) }; };

// `hosted`: a page of THE window (Rodada C, fase d) — the editor draws its
// own WinBar (the Trocar de tema select as the bar's tool; Excluir,
// Cancelar and Salvar tema as its actions; ⧉ Destacar from the window, or
// onDetach) and no footer. Both hosts — the console's window and a detached
// /Janela — mount it hosted; unhosted it keeps the panel header and footer.
export default function ThemeEditor({ say, themeId, onClose, onSaved, onSwitch, onDeleted = null, escRef = null, leaveRef = null, active = true, hosted = false, onDetach = null }) {
    // The columns a splitter resizes, kept per page on this computer (Rodada D3).
    const colAjustes = useWinCol("theme.ajustes", { name: "Ajustes", def: 400, min: 340, max: 720 });
    const client = useQueryClient();
    const themes = useQuery({ queryKey: ["editor", "themes"], queryFn: () => keryx.entities.ProjectionTheme.list("name") }).data || [];
    useEffect(() => keryx.entities.ProjectionTheme.subscribe(() => client.invalidateQueries({ queryKey: ["editor", "themes"] })), [client]);
    const isNew = themeId === "new";
    const [draft, setDraft] = useState(() => (isNew ? { ...BLANK } : null));
    const [saved, setSaved] = useState(null);
    // Desfazer / Refazer over the theme (audit C-33): a load and Salvar
    // empty it; another theme remounts the editor.
    const history = useDraftHistory(draft, setDraft);
    const resetHistory = history.reset; // one identity for the editor's life
    const [error, setError] = useState("");
    const [confirm, setConfirm] = useState(null); // "delete" | "discard" (detached only)
    // Both windows (the console's, a detached /Janela) provide the
    // one-question guard; a host without one (null) gets the two-step toast.
    const askCtx = useContext(ConfirmContext);
    const churchFonts = useChurchFonts();
    const [busy, setBusy] = useState(false);
    const saving = useRef(false);
    // What is being dragged: "move" (the box), "width" (its handles),
    // "margin" (the safe area's corners), or false.
    const [dragging, setDragging] = useState(false);
    const [dragPatch, setDragPatch] = useState(null);
    // The text asked past what the screen allows (the dashed area lights up):
    // the place where that happened, so any other change puts the light out.
    const [atLimit, setAtLimit] = useState(false);
    const placeKey = (d) => `${d?.text_position || ""}|${d?.text_nudge || ""}`;
    // The box has the focus: the arrows move it and its label shows.
    const [boxFocus, setBoxFocus] = useState(false);
    const boxRef = useRef(null);
    // Which sample the canvas dresses, and its slide.
    const [sample, setSample] = useState("lyrics");
    const [slide, setSlide] = useState(0);
    // The transition shown on the canvas (owner 2026-10-30, T = A): for a
    // moment the canvas moves like an output — the next slide comes in with
    // the theme's transition, then it is a still again. A single-slide
    // example comes in again instead. A song's words leave first with nothing
    // after them (`out`, owner 2026-12-26), as at an [Instrumental] or at Esc.
    const [demo, setDemo] = useState({ n: 0, on: false, out: false });
    const showTransition = useCallback(() => setDemo((d) => ({ n: d.n + 1, on: true })), []);
    // Another example or slide chosen by hand: the canvas is a still again and
    // the demonstration's timers never move it (n 0 clears them).
    const stopDemo = () => setDemo({ n: 0, on: false, out: false });
    const loaded = useRef(false);
    const rowRef = useRef(null); // the row as it was read
    const adopt = (row) => { rowRef.current = row; const start = pick(row); setDraft(start); setSaved(start); resetHistory(start); };
    const screenRef = useRef(null);
    const drag = useRef(null);
    const dragFrame = useRef(0);
    useEffect(() => () => { if (dragFrame.current) cancelAnimationFrame(dragFrame.current); }, []);

    useEffect(() => {
        if (isNew || loaded.current) return undefined;
        let alive = true;
        keryx.entities.ProjectionTheme.get(themeId)
            .then((row) => { if (!alive) return; loaded.current = true; adopt(row); })
            .catch((err) => { if (alive) setError(err?.message || "Tema não encontrado."); });
        return () => { alive = false; };
    }, [themeId, isNew, resetHistory]); // eslint-disable-line react-hooks/exhaustive-deps

    const savedId = useRef(isNew ? "" : themeId);
    const dirty = useMemo(() => draft && !sameJson(draft, saved ?? { ...BLANK }), [draft, saved]);
    const latest = useRef(draft);
    latest.current = draft;
    useRowFollow("ProjectionTheme", !dirty && !busy && !dragging ? rowRef.current : null, (row) => { if (sameJson(pick(row), saved)) rowRef.current = row; else adopt(row); });
    // Kept on this computer while it is being made (DEZ-361).
    const kept = useMemo(() => ({ saved, draft }), [saved, draft]);
    const stamp = useMemo(() => (saved ? songRevision(saved) : "new"), [saved]);
    const forget = useDraftQuestion(draft && `theme:${saved ? savedId.current : "new"}`, stamp, Boolean(dirty), kept, (d) => {
        setSaved(d.saved);
        setDraft(d.draft);
    }, { ask: askCtx, active, what: saved ? `O tema "${(saved.name || "").trim() || "sem nome"}"` : "O novo tema", older: "O tema mudou depois." });
    const set = (patch) => { setConfirm(null); setDraft((d) => ({ ...d, ...patch })); };
    const bg = bgSpec(draft || {});
    const setBg = (patch) => set(bgFields(patch && bg ? { ...bg, ...patch } : patch));
    // The picture's own settings (the background library) fill what the theme
    // does not say, here as at send (DEZ-108): the controls show what is in
    // force, and a choice is always written, Cobrir, Centro and Sem included,
    // or the picture's would win on air (DEZ-434).
    const bgPrefs = useBackgroundPrefs();
    const bgLook = bgInForce(bg, bgPrefs);
    // A theme is saved with a background from the library (owner 2026-10-14,
    // themeHasBackground): Salvar waits for one, an old theme without one
    // included; Ctrl+S without one opens the library.
    const pickLibrary = useLibraryPicker();
    // A screen with this theme as its own changes when it is saved (DEZ-115).
    const prefRows = useOutputPrefRows();
    const NEEDS_BG = "Escolha um fundo da biblioteca para salvar o tema.";
    const chooseBg = async () => {
        const r = await pickLibrary({ accept: ALL_KINDS, value: bg, title: "Fundo do tema" });
        if (r?.spec) set(bgFields(r.spec));
    };

    const save = async () => {
        // No name, no name: never a made-up date (owner 2026-10-14).
        const name = (draft.name || "").trim();
        const data = { ...draft, name };
        if (!bgSpec(data)) { say(NEEDS_BG); chooseBg(); return null; }
        // One save at a time: a held Ctrl+S made a new theme twice.
        if (saving.current) return null;
        saving.current = true;
        setBusy(true);
        try {
            const rows = keryx.entities.ProjectionTheme;
            const ask = (q) => (askCtx ? askCtx(q) : (say(`${q.title}.`), false));
            const row = isNew && !saved ? await rows.create(data) : await saveRow({
                was: saved, draft, fields: pick, groups: GROUPS, finish: (d) => ({ ...d, name: (d.name || "").trim() }),
                read: () => rows.get(savedId.current),
                update: (patch) => rows.update(savedId.current, patch),
                create: (all) => rows.create(all),
                overwrite: () => ask(movedQuestion("O tema", themeName(saved))),
                recreate: () => ask(goneQuestion("O tema", themeName(saved), "Os cultos que usavam o tema excluído continuam sem ele.")),
            });
            if (!row) return null;
            forget();
            savedId.current = row.id;
            rowRef.current = row;
            loaded.current = true;
            const fresh = pick(row);
            setSaved(fresh);
            // What was changed while it was being saved stays, not saved yet.
            const next = draftOver(draft, latest.current, fresh, GROUPS);
            setDraft(next);
            history.reset(next);
            say(themeSavedSay(themeScreens(row.id, prefRows)));
            onSaved?.(row);
            return row;
        } catch (err) { say(err?.message || "Não foi possível salvar o tema."); return null; }
        finally { saving.current = false; setBusy(false); }
    };
    // The guard is the one question (Rodada C, ConfirmDialog), in the
    // console's window and in a detached /Janela alike; with no provider the
    // two-step toast (owner 2026-10-13).
    const askDiscard = async () => {
        if (!dirty) return true;
        if (askCtx) return askCtx({ title: "Descartar as mudanças?", text: `O tema "${(draft?.name || "").trim() || "sem nome"}" tem mudanças não salvas.`, ok: "Descartar" });
        return false;
    };
    const removeTheme = async () => {
        if (!askCtx && confirm !== "delete") { setConfirm("delete"); say(`Clique de novo para excluir "${draft.name || "o tema"}".`); return; }
        try {
            const [gone] = await deleteSeveral({ confirm: askCtx || (async () => true), say, entity: "ProjectionTheme", kind: "theme", rows: [{ id: savedId.current, name: draft.name }], nameOf: (t) => themeName(t) });
            if (!gone) return;
            forget();
            onDeleted?.(gone.id);
            (onSwitch || onClose)("new");
        } catch (err) { say(err?.message || "Não foi possível excluir."); }
    };
    const leave = async (all = false) => {
        if (dirty && !askCtx && confirm !== "discard") { setConfirm("discard"); say("Há mudanças não salvas · clique de novo (ou Esc) para descartar."); return; }
        if (askCtx && dirty) {
            const a = await askCtx(unsavedQuestion(`O tema "${(draft?.name || "").trim() || "sem nome"}" tem mudanças não salvas.`));
            if (!a || (a === "save" && !(await save()))) return;
        }
        forget();
        onClose(all);
    };
    const switchTo = async (id) => {
        if (id === (savedId.current || themeId)) return;
        if (dirty && !askCtx && confirm !== "discard") { setConfirm("discard"); say("Há mudanças não salvas · escolha de novo para descartar."); return; }
        if (askCtx && !(await askDiscard())) return;
        forget();
        onSwitch?.(id);
    };
    useUnsaved(dirty);
    useEffect(() => {
        if (!dirty) return undefined;
        const guard = (e) => { e.preventDefault(); e.returnValue = ""; };
        window.addEventListener("beforeunload", guard);
        return () => window.removeEventListener("beforeunload", guard);
    }, [dirty]);

    // Keys: Ctrl+S saves; Ctrl+Z undoes and Ctrl+Y / Ctrl+Shift+Z redo (a
    // text field keeps its own while it has the focus, audit C-33); Esc
    // leaves a field, then the window (asking).
    // Hosted in the console's window (escRef set), Esc comes routed from
    // the console instead (keys.js ESC_ORDER "window") and the dirty guard
    // still asks; the (x) ("all") leaves the whole stack the same way.
    // leaveRef is the detached footer's guarded Fechar. Anything over the
    // editor (the library, a confirm) takes the keys first.
    // Esc on the focused box only takes the focus off it (the arrows stop).
    if (escRef) escRef.current = (mode) => { if (drag.current) endDrag(true); else if (mode === "esc" && document.activeElement === boxRef.current) boxRef.current.blur(); else return leave(mode === "all"); return undefined; };
    if (leaveRef) leaveRef.current = () => leave();
    // With the number just typed in it (settleNumBox draws again first).
    const saveNow = useRef(null);
    saveNow.current = save;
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
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") { e.preventDefault(); e.stopPropagation(); if (draft) { settleNumBox({ keep: true }); saveNow.current(); } return; }
        // The focused box (T4 = A): ↑/↓ move the text 0,5 % (Shift 2,5 %),
        // ←/→ change its column; a run of presses is one step of Desfazer.
        if (draft && !typing && document.activeElement === boxRef.current && !drag.current && !e.ctrlKey && !e.metaKey && !e.altKey) {
            const up = e.key === "ArrowUp", down = e.key === "ArrowDown";
            const side = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
            if (up || down) {
                e.preventDefault(); e.stopPropagation();
                const h = measured?.h ?? themeBoxRect(themeStyle(draft)).h;
                const r = stepText(draft, h, marginOf(draft), (up ? -1 : 1) * (e.shiftKey ? 5 : 1) * NUDGE_STEP);
                history.mark("theme-box-key", 1200);
                setAtLimit(r.limit ? placeKey(r) : false);
                set({ text_position: r.text_position, text_nudge: r.text_nudge });
                return;
            }
            if (side && draft.text_box !== "band") {
                e.preventDefault(); e.stopPropagation();
                history.mark("theme-box-key", 1200);
                setAtLimit(false);
                set({ text_align: stepColumn(draft, side) });
                return;
            }
        }
        const hk = draft ? historyKey(e, hasOwnUndo(e.target)) : null;
        if (hk) { e.preventDefault(); e.stopPropagation(); setConfirm(null); history[hk](); return; }
        if (e.key === "Escape") {
            if (drag.current) { e.preventDefault(); e.stopPropagation(); endDrag(true); return; }
            if (!escRef && document.activeElement === boxRef.current) { e.preventDefault(); e.stopPropagation(); boxRef.current.blur(); return; }
            if (escRef) return; // the console routes it
            e.preventDefault(); e.stopPropagation();
            if (typing) { e.target.blur(); return; }
            leave();
        }
    };
    useEffect(() => {
        const onKey = (e) => keysRef.current(e);
        window.addEventListener("keydown", onKey, true);
        return () => window.removeEventListener("keydown", onKey, true);
    }, []);

    // The sample the canvas dresses with the draft (the real renderer on
    // real ops, as the old Configurações editor did).
    const madeAt = useRef(keryx.live.now());
    const viewDraft = useMemo(() => dragPatch && draft ? { ...draft, ...dragPatch } : draft, [draft, dragPatch]);
    const doc = useMemo(() => {
        if (!draft) return null;
        try {
            let st = emptyState(madeAt.current);
            const b = withBackgroundDefaults("background.set", themeBackgroundArgs(viewDraft), bgPrefs);
            if (b) st = applyOp(st, "background.set", b, madeAt.current);
            const s = SAMPLES[sample].args;
            st = applyOp(st, "content.show", { ...s, style: { ...themeStyle(viewDraft), title: viewDraft.show_item_title !== false ? "show" : "hide" } }, madeAt.current);
            return slide && st.content.slides.length > slide ? { ...st, content: { ...st.content, index: slide } } : st;
        } catch { return null; }
    }, [viewDraft, sample, slide, bgPrefs]);
    const slides = SAMPLES[sample].args.slides.length;
    const demoExit = demoExitMs(draft, SAMPLES[sample].args.kind, calmComputer());
    const shown = useMemo(() => (doc && demo.out ? { ...doc, content: { ...doc.content, slides: [...doc.content.slides, { text: "" }], index: doc.content.slides.length } } : doc), [doc, demo.out]);
    useEffect(() => {
        if (!demo.n) return undefined;
        const ms = transitionMs(draft);
        const next = () => { setDemo((d) => ({ ...d, out: false })); if (slides > 1) setSlide((s) => (s === 0 ? 1 : 0)); };
        if (demoExit) setDemo((d) => ({ ...d, out: true })); else next();
        const timers = [demoExit && setTimeout(next, demoExit), setTimeout(() => setDemo((d) => ({ ...d, on: false })), demoExit + ms + 500)];
        return () => timers.forEach(clearTimeout);
    }, [demo.n]); // eslint-disable-line react-hooks/exhaustive-deps

    // ---- The lyrics box on the canvas (themeBox.js) ----
    const rect = viewDraft ? themeBoxRect(themeStyle(viewDraft)) : null;
    // The gold box hugs the text as it is drawn (owner 2026-11-12, P3 = A):
    // its top and height follow the rendered slide — so changing the size
    // visibly moves the box — while the width stays the theme largura the
    // handles edit. Dragging too (owner 2026-12-20: it jumped to the model's
    // third when a drag began): the drag moves the TEXT (placeText) and the
    // box keeps hugging it. Before the first measure (fonts still coming) the
    // model box stands in whole.
    const [measured, setMeasured] = useState(null);
    useLayoutEffect(() => {
        const screen = screenRef.current;
        if (!screen) return undefined;
        let raf = 0;
        const measure = () => {
            const box = screen.getBoundingClientRect();
            const parts = screen.querySelectorAll(".ks-content .ks-text, .ks-content .ks-chorus, .ks-content .ks-ref");
            if (!box.height || !parts.length) { setMeasured(null); return; }
            let top = Infinity, bottom = -Infinity;
            parts.forEach((el) => { const b = el.getBoundingClientRect(); if (!b.height) return; top = Math.min(top, b.top); bottom = Math.max(bottom, b.bottom); });
            if (!(bottom > top)) { setMeasured(null); return; }
            const y = ((top - box.top) / box.height) * 100, h = ((bottom - top) / box.height) * 100;
            setMeasured((m) => (m && Math.abs(m.y - y) < 0.2 && Math.abs(m.h - h) < 0.2 ? m : { y: Math.round(y * 10) / 10, h: Math.round(h * 10) / 10 }));
        };
        const later = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(measure); };
        later();
        const ro = typeof ResizeObserver === "function" ? new ResizeObserver(later) : null;
        ro?.observe(screen);
        document.fonts?.addEventListener?.("loadingdone", later);
        return () => { cancelAnimationFrame(raf); ro?.disconnect(); document.fonts?.removeEventListener?.("loadingdone", later); };
    }, [doc, sample, slide]);
    const shownRect = rect && measured ? { ...rect, y: measured.y, h: measured.h } : rect;
    const limitOn = Boolean(atLimit) && viewDraft && atLimit === placeKey(viewDraft);
    // The theme's Margem (owner 2026-10-30, M = A): the dashed safe area.
    const margin = viewDraft ? marginOf(viewDraft) : 8;
    const SAFE = safeArea(margin);
    const pct = (e) => {
        const r = screenRef.current?.getBoundingClientRect();
        if (!r || !r.width) return { x: 0, y: 0 };
        return { x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100 };
    };
    // A press starts nothing until the pointer has moved 3 px (a click on the
    // box is not a step of the history). The text's top and height as drawn
    // are where the move starts from (shownRect: what the operator grabbed).
    const startDrag = (e, handle = null) => {
        e.preventDefault(); e.stopPropagation();
        e.currentTarget.setPointerCapture?.(e.pointerId);
        // The box (or its handles) takes the focus: the arrows go on from there.
        if (handle !== "m") boxRef.current?.focus({ preventScroll: true });
        setAtLimit(false);
        drag.current = { handle, from: pct(e), px: { x: e.clientX, y: e.clientY }, started: false, rect0: rect, text0: shownRect ? { top: shownRect.y, h: shownRect.h } : null, pending: null, margin };
    };
    const onMove = (e) => {
        const d = drag.current;
        if (!d) return;
        if (!d.started) {
            if (Math.hypot(e.clientX - d.px.x, e.clientY - d.px.y) < 3) return;
            d.started = true;
            history.begin(`drag:${Date.now()}`); // the whole drag is one step
            setDragging(d.handle === "m" ? "margin" : d.handle ? "width" : "move");
        }
        const p = pct(e);
        const dx = p.x - d.from.x, dy = p.y - d.from.y;
        // A corner of the safe area: the Margem follows the pointer.
        if (d.handle === "m") { d.pending = { text_margin: marginFromEdge(p.x) }; }
        // A side handle: the width alone (themeBox.js resizeWidth).
        else if (d.handle) { d.pending = resizeWidth(draft, d.handle, dx, d.margin); }
        else {
        d.pending = rectToTheme({ ...d.rect0, x: d.rect0.x + dx, y: d.rect0.y + dy }, { box: draft.text_box, margin: d.margin });
        // Moving: the column from the box, the height from the text itself,
        // so the text lands where the pointer puts it (themeBox.js placeText).
        if (d.text0) {
            const { text_position, text_nudge, limit } = placeText(d.text0.top + dy, d.text0.h, d.margin);
            d.pending = { ...d.pending, text_position, text_nudge };
            d.limit = limit;
        }
        }
        if (!dragFrame.current) dragFrame.current = requestAnimationFrame(() => {
            dragFrame.current = 0;
            if (drag.current?.pending) { setDragPatch(drag.current.pending); setAtLimit(drag.current.limit ? placeKey(drag.current.pending) : false); }
        });
    };
    const endDrag = (cancel = false) => {
        const current = drag.current;
        if (!current) return;
        if (dragFrame.current) cancelAnimationFrame(dragFrame.current);
        dragFrame.current = 0;
        drag.current = null;
        if (!current.started) return; // a click: nothing moved
        setDragPatch(null);
        if (!cancel && current.pending) set(current.pending);
        history.end();
        setDragging(false);
        setAtLimit(false);
    };

    const wrap = (inner) => (hosted ? <><WinBar title="Editor de temas" sub="" detach={onDetach} /><div className="win-body is-ed">{inner}</div></> : inner);
    if (error) return wrap(<div className="col center"><Panel noHead={hosted} title="Editor de tema"><Empty icon="warn" title="Não foi possível abrir">{error}</Empty><div className="pl-pad"><Btn onClick={() => onClose()}>Fechar</Btn></div></Panel></div>);
    if (!draft) return wrap(<div className="col center"><Panel noHead={hosted} title="Editor de tema"><Empty title="Abrindo…" /></Panel></div>);

    const others = [...themes].sort((a, b) => String(a.name || "").localeCompare(String(b.name || ""), "pt-BR"));
    const band = draft.text_box === "band";
    // A saved theme with no name has no caption ("Tema sem nome" is for menus and selects).
    const themeTitle = draft.name || (savedId.current ? "" : "Novo tema");
    const caption = [themeTitle, dirty && "não salvo"].filter(Boolean).join(" · ");
    const pickTheme = (
        <select className="pl-input le-use" value={savedId.current || ""} onChange={(e) => switchTo(e.target.value || "new")} aria-label="Trocar de tema" title="Editar outro tema">
            {savedId.current ? <option value="new">Novo tema</option> : <option value="">{themeTitle}</option>}
            {others.map((t) => <option key={t.id} value={t.id}>{themeName(t)}</option>)}
        </select>
    );
    const deleteBtn = Boolean(savedId.current) && <Btn small kind={confirm === "delete" ? "air" : ""} onClick={removeTheme}>{confirm === "delete" ? "Excluir mesmo" : "Excluir…"}</Btn>;

    const body = (
        <>
            <div className="col nv-l" style={colAjustes.style}>
                <Panel title={hosted ? "Tema" : <>Tema {caption && <span className="kx-count">· {caption}</span>}</>} actions={<>{pickTheme}{deleteBtn}</>} bodyStyle={{ display: "flex", flexDirection: "column" }}>
                    {/* The text bar (Rodada P, P8-1 = A): everything about
                        the text, in one place (owner 2026-10-22: no group
                        below repeats it) — the font (its origin in the
                        tooltip), the size and its PP…GGG, N I S, Aa, the
                        alignment, Cor (with the gradient and the opacity),
                        Contorno, Efeito and Espaçamento. */}
                    <TextBar value={draft} onChange={set}
                        font={<span title={fontNote(draft.font_family, churchFonts.families)}><FontPicker value={draft.font_family} onChange={(v) => set({ font_family: v })} say={say} style={{ width: 168 }} /></span>}
                        size={{ value: sizeCqw(draft.font_size), min: SIZE_RANGE[0], max: SIZE_RANGE[1], step: 0.1, unit: "%", onChange: (n) => set({ font_size: sizeValue(n) }) }}
                        presets={{ options: TEXT_SIZES, value: sizePreset(draft.font_size), onPick: (k) => set({ font_size: sizeValue(k) }) }}
                        effects={EFFECTS} colorMore spacing />
                    <div className="nv-scroll">
                        <CfgGroup id="tema.nome" k="tema.nome" title="Nome e padrão" summary={""} fold={false}>
                            <div className="frm nv-frm">
                            <span className="k">Nome</span><input className="pl-input" value={draft.name} placeholder="Nome do tema" maxLength={60} onChange={(e) => set({ name: e.target.value })} aria-label="Nome do tema" />
                            {/* Tornar padrão lives in the form (Rodada C, fase d;
                                it was the footer's): one transaction, never two
                                defaults. */}
                            {Boolean(savedId.current) && <>
                                <span className="k">Tema padrão</span>
                                {defaultTheme(themes)?.id === savedId.current
                                    ? <span className="kx-meta" style={{ display: "inline-flex", alignItems: "center", gap: 4 }}><Icon name="star" size={12} />é o tema padrão da igreja</span>
                                    : <span className="nv-inline"><Btn small onClick={async () => { try { await keryx.entities.ProjectionTheme.bulkUpdate(defaultChanges(themes, savedId.current)); say(`${draft.name || "O tema"} é o tema padrão.`); } catch (err) { say(err?.message || "Não foi possível."); } }}><Icon name="star" />Tornar padrão</Btn></span>}
                            </>}
                            {/* The theme's comment (Rodada HF2): what it is
                                for, for whoever picks it; never on air, it
                                is the theme's tooltip in Temas. */}
                            <span className="k">Comentário</span>
                            <input className="pl-input" value={draft.note || ""} placeholder="Para que serve este tema (não vai ao ar)" maxLength={500} onChange={(e) => set({ note: e.target.value })} aria-label="Comentário do tema" />
                            {/* The item's title over the slide is the theme's
                                choice (Rodada B 2026-10-14); Camadas › Texto
                                principal › Título still decides per item on
                                air. */}
                            <span className="k">Título do item</span>
                            <span className="nv-inline">
                                <Switch on={draft.show_item_title !== false} onChange={(on) => set({ show_item_title: on })} label="Mostrar o título do item sobre o slide" />
                                <span className="kx-meta">o nome da música ou do texto, no alto do slide</span>
                            </span>
                            </div>
                        </CfgGroup>
                        <CfgGroup id="tema.caixa" k="tema.caixa" title="Caixa do texto" summary={boxSummary(draft)} defaultOpen={false}>
                            <div className="frm nv-frm">
                            <span className="k">Caixa do texto</span>
                            <span className="nv-inline">
                                <Seg small label="Caixa do texto" value={draft.text_box || ""} options={BOXES} onChange={(v) => set({ text_box: v, ...(v ? { text_box_color: draft.text_box_color || "#000000", text_box_opacity: boxOpacity(draft) } : { text_box_color: "", text_box_opacity: "" }) })} />
                                {draft.text_box && <input type="color" className="ed-color" value={draft.text_box_color || "#000000"} onChange={(e) => set({ text_box_color: e.target.value })} aria-label="Cor da caixa" title="Cor da caixa" />}
                            </span>
                            {/* The box's opacity was fixed at 55% with no
                                control (Rodada C, fase d); the renderer always
                                took 0–90%. */}
                            {draft.text_box && <>
                                <span className="k">Opacidade da caixa</span>
                                <span className="nv-inline">
                                    <input type="range" className="le-range" min={0} max={90} step={1} value={Math.round(boxOpacity(draft) * 100)} onChange={(e) => set({ text_box_opacity: Number(e.target.value) / 100 })} aria-label="Opacidade da caixa" />
                                    <span className="kx-meta">{Math.round(boxOpacity(draft) * 100)}%</span>
                                </span>
                            </>}
                            </div>
                        </CfgGroup>
                        <CfgGroup id="tema.posicao" k="tema.posicao" title="Posição" summary={placeSummary(draft)} defaultOpen={false}>
                            <div className="frm nv-frm">
                            <span className="k">Posição</span>
                            <Seg small label="Posição" value={draft.text_position || ""} options={V_POS} onChange={(v) => set({ text_position: v, text_nudge: "" })} />
                            <span className="k">Largura</span>
                            <span className="nv-inline">
                                <input type="range" className="le-range" min={MIN_WIDTH} max={100} step={1} value={band ? 100 : Number(draft.text_max_width) || 100} disabled={band} onChange={(e) => set({ text_max_width: Number(e.target.value) >= 100 ? "" : Number(e.target.value) })} aria-label="Largura do texto" />
                                <span className="kx-meta">{band ? "a faixa vai de borda a borda" : `${Number(draft.text_max_width) || 100}%`}</span>
                            </span>
                            <span className="k">Ajuste fino</span>
                            <span className="nv-inline">
                                <input type="range" className="le-range" min={-20} max={20} step={NUDGE_STEP} value={Number(draft.text_nudge) || 0} onChange={(e) => set({ text_nudge: Number(e.target.value) === 0 ? "" : Number(e.target.value) })} aria-label="Ajuste fino vertical" />
                                <span className="kx-meta">{String(Number(draft.text_nudge) || 0).replace(".", ",")} %</span>
                            </span>
                            <span className="k">Margem</span>
                            <span className="nv-inline">
                                <Seg small label="Margem" value={String(margin)} options={MARGIN_PRESETS} onChange={(v) => set({ text_margin: Number(v) === 8 ? "" : Number(v) })} />
                                <span className="kx-meta">{margin} % · ou arraste os cantos do tracejado</span>
                            </span>
                            <span className="k">Quando não cabe</span>
                            <span className="nv-inline">
                                <Seg small label="Quando não cabe" value={draft.overflow === "split" ? "split" : ""} options={OVERFLOW} onChange={(v) => set({ overflow: v })} />
                            </span>
                            <span className="k" />
                            <span className="kx-meta">{draft.overflow === "split" ? "Bíblia e Texto viram mais slides; a música diminui a letra." : "A letra diminui até o slide caber inteiro na tela."}</span>
                            </div>
                        </CfgGroup>
                        <CfgGroup id="tema.fundo" k="tema.fundo" title="Fundo" summary={fundoSummary(draft, bgPrefs)}>
                            <div className="frm nv-frm">
                            <span className="k">Fundo</span>
                            <span className="nv-inline">
                                <BgChip value={bg} title="Fundo do tema" empty="falta escolher" className={bg ? "" : "is-missing"} onPick={(spec) => spec && set(bgFields(spec))} />
                                <span className={`kx-meta${bg ? "" : " is-warn"}`}>{bg ? "vai para a camada Fundo quando um item com este tema vai ao ar" : "obrigatório · imagem, vídeo, gerado ou cor"}</span>
                            </span>
                            {bg && bg.kind !== "color" && bg.kind !== "generator" && <>
                                <span className="k">Ajuste do fundo</span>
                                <Seg small label="Ajuste do fundo" value={bgLook.fit} options={[["cover", "Cobrir"], ["contain", "Conter"]]} onChange={(v) => setBg({ fit: v })} />
                                {/* Which part of the picture stays on screen
                                    (the spec always carried it; no UI until
                                    Rodada C, fase d). */}
                                <span className="k">Posição do fundo</span>
                                <Seg small label="Posição do fundo" value={bgLook.position} options={[["top", "Alto"], ["center", "Meio"], ["bottom", "Baixo"]]} onChange={(v) => setBg({ position: v })} />
                            </>}
                            {bg && bg.kind !== "color" && <>
                                <span className="k">Escurecer</span>
                                <span className="nv-inline">
                                    <input type="range" className="le-range" min={0} max={90} step={1} value={Math.round(bgLook.dim * 100)} onChange={(e) => setBg({ dim: Number(e.target.value) / 100 })} aria-label="Escurecer o fundo" />
                                    <span className="kx-meta">{Math.round(bgLook.dim * 100)}%</span>
                                </span>
                                {bg.kind !== "generator" && <>
                                    <span className="k">Desfoque</span>
                                    <span className="nv-inline">
                                        <input type="range" className="le-range" min={0} max={20} step={1} value={bgLook.blur} onChange={(e) => setBg({ blur: Number(e.target.value) })} aria-label="Desfoque do fundo" />
                                        <span className="kx-meta">{bgLook.blur ? `${bgLook.blur} px` : "Sem"}</span>
                                    </span>
                                </>}
                            </>}
                            </div>
                        </CfgGroup>
                        <CfgGroup id="tema.transicao" k="tema.transicao" title="Transição" summary={transitionSummary(draft)} defaultOpen={false}>
                            <div className="frm nv-frm">
                            <span className="k">Transição</span>
                            <span className="nv-inline">
                                <select className="pl-input" aria-label="Transição" value={draft.transition || ""} onChange={(e) => { const v = e.target.value; set({ transition: v, ...(v ? {} : { transition_ms: "" }) }); showTransition(); }}>
                                    {[["", `Padrão (Esmaecer · ${NATURAL_MS.fade} ms)`], ...TRANSITIONS].map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                                </select>
                                {draft.transition && draft.transition !== "cut" && <><input type="range" className="le-range" min={TRANSITION_MS[0]} max={TRANSITION_MS[1]} step={20} value={Number(draft.transition_ms) || NATURAL_MS[draft.transition] || 400} onChange={(e) => set({ transition_ms: Number(e.target.value) })} onPointerUp={showTransition} onKeyUp={showTransition} aria-label="Duração da transição do tema" /><span className="kx-meta">{Number(draft.transition_ms) || NATURAL_MS[draft.transition] || 400} ms</span></>}
                            </span>
                            <span className="k" />
                            <span className="nv-inline"><Btn small onClick={showTransition} title={demoExit ? "Na tela ao lado, a letra sai e o próximo slide entra com esta transição" : "A tela ao lado passa ao próximo slide com esta transição"}><Icon name="play" size={12} />Ver de novo</Btn></span>
                            </div>
                        </CfgGroup>
                    </div>
                    {!hosted && (
                        <div className="nv-foot">
                            {!bg && <span className="kx-meta is-warn nv-hint" style={{ marginRight: "auto" }}><Icon name="warn" size={12} />{NEEDS_BG}</span>}
                            <Btn onClick={() => leave()}>{confirm === "discard" ? "Descartar mudanças" : "Cancelar"}</Btn>
                            <Btn kind="brand" disabled={busy || !bg} onClick={save} title={bg ? saveThemeTip(themeScreens(savedId.current, prefRows)) : NEEDS_BG}>Salvar tema</Btn>
                        </div>
                    )}
                </Panel>
            </div>
            {colAjustes.split}
            <div className="col center">
                <Panel title={<>Tela <span className="kx-count">· 16:9</span></>} actions={<>
                    {/* The sample: a song, a passage or a text, with its slides. */}
                    <Seg small label="Exemplo" value={sample} options={Object.entries(SAMPLES).map(([k, s]) => [k, s.label])} onChange={(v) => { stopDemo(); setSample(v); setSlide(0); }} />
                    {slides > 1 && <>
                        <IconBtn name="chevron-left" small title="Slide anterior do exemplo" disabled={slide === 0} onClick={() => { stopDemo(); setSlide((n) => Math.max(0, n - 1)); }} />
                        <span className="kx-meta">{slide + 1}/{slides}</span>
                        <IconBtn name="chevron-right" small title="Próximo slide do exemplo" disabled={slide >= slides - 1} onClick={() => { stopDemo(); setSlide((n) => Math.min(slides - 1, n + 1)); }} />
                    </>}
                    {/* How the canvas works, behind a "?" (audit 2026-12-08, L13: it was a fixed paragraph under the canvas). */}
                    <IconBtn name="help" small aria-label="Como usar a tela" title="Como usar: a caixa abraça a letra como ela está, dentro da área segura (tracejada): mudou o tamanho, ela acompanha · arraste a letra para onde quiser: perto de Alto, Meio e Baixo ela encaixa · com a caixa em foco, ↑ ↓ ajustam 0,5 % (Shift 2,5 %) e ← → trocam a coluna · dois cliques voltam ao Meio · as alças mudam a largura e os cantos do tracejado, a margem · um slide que não cabe diminui até caber." />
                </>} bodyStyle={{ display: "flex", flexDirection: "column" }}>
                    <div className="le-stage">
                        <div ref={screenRef} className="le-screen">
                            {doc && <ScreenRenderer key={slides > 1 ? "canvas" : `demo-${demo.n}`} fill state={shown} now={madeAt.current} preview motion={demo.on} audio={false} />}
                            <div className="le-over" onPointerMove={onMove} onPointerUp={() => endDrag()} onPointerCancel={() => endDrag(true)} onLostPointerCapture={() => endDrag(true)}>
                                {/* The safe area the slide always fits (owner 2026-10-29, F2 = A),
                                    lit when the text is pushed past what the screen allows (T2 = A). */}
                                <i className={`le-safe ${limitOn ? "is-limit" : ""}`} style={{ left: `${SAFE.x}%`, top: `${SAFE.y}%`, width: `${SAFE.w}%`, height: `${SAFE.h}%` }} aria-hidden="true" />
                                {/* Its corners move the Margem (M = A); the box keeps its own side handles. */}
                                {[[SAFE.x, SAFE.y], [SAFE.x + SAFE.w, SAFE.y], [SAFE.x, SAFE.y + SAFE.h], [SAFE.x + SAFE.w, SAFE.y + SAFE.h]].map(([x, y], i) => (
                                    <i key={i} className="le-h le-safe-h" style={{ left: `${x}%`, top: `${y}%` }} title={`Margem ${margin} % · arraste para mudar`} onPointerDown={(e) => startDrag(e, "m")} />
                                ))}
                                {/* While the text moves: the lines it snaps to, lit where it sits, and
                                    the third and the column it is in (T1 = A, T3 = A; snapGuides). */}
                                {dragging === "move" && (() => {
                                    const g = snapGuides(viewDraft, margin);
                                    return <>
                                        <i className="le-zone" style={{ left: `${g.zone.x}%`, top: `${g.zone.y}%`, width: `${g.zone.w}%`, height: `${g.zone.h}%` }} />
                                        {g.column && <i className="le-zone" style={{ left: `${g.column.x}%`, top: `${g.column.y}%`, width: `${g.column.w}%`, height: `${g.column.h}%` }} />}
                                        {g.rows.map((r) => <React.Fragment key={r.label}><i className={`le-snap y ${r.on ? "is-on" : ""}`} style={{ top: `${r.y}%` }} /><span className={`le-snap-l ${r.on ? "is-on" : ""}`} style={{ top: `${r.y}%` }}>{r.label}</span></React.Fragment>)}
                                        {g.cols.map((c) => <i key={c.x} className={`le-snap x ${c.on ? "is-on" : ""}`} style={{ left: `${c.x}%` }} />)}
                                    </>;
                                })()}
                                {shownRect && (
                                    <div ref={boxRef} className="le-hit is-sel tb-box" style={{ left: `${shownRect.x}%`, top: `${shownRect.y}%`, width: `${shownRect.w}%`, height: `${shownRect.h}%` }}
                                        tabIndex={0} role="group" aria-label={`Caixa da letra: ${boxReadout(viewDraft)}`}
                                        title="A caixa da letra · arraste para mover; em foco, ↑ ↓ ← → · dois cliques: de volta ao Meio, Centro"
                                        onFocus={() => setBoxFocus(true)} onBlur={() => { setBoxFocus(false); setAtLimit(false); }}
                                        onDoubleClick={() => { if (["text_align", "text_position", "text_nudge"].some((k) => draft[k])) set(PLACE_DEFAULT); }}
                                        onPointerDown={(e) => startDrag(e)}>
                                        {!band && <><i className="le-h e" onPointerDown={(e) => startDrag(e, "e")} /><i className="le-h w" onPointerDown={(e) => startDrag(e, "w")} /></>}
                                    </div>
                                )}
                                {/* What the theme will keep (T2 = A): the place while it moves
                                    or has the focus, the width on its handles, the Margem on the
                                    dashed area's corners — below the box, above it near the foot. */}
                                {shownRect && dragging === "margin" && (
                                    <span className="le-measure is-corner" style={{ left: `${SAFE.x + SAFE.w}%`, top: `${SAFE.y + SAFE.h}%` }}>{boxReadout(viewDraft, "margin")}</span>
                                )}
                                {shownRect && (dragging === "move" || dragging === "width" || (!dragging && boxFocus)) && (() => {
                                    const above = shownRect.y + shownRect.h > 88;
                                    return <span className={`le-measure ${above ? "is-above" : ""}`} style={{ left: `${shownRect.x}%`, top: `${above ? shownRect.y : shownRect.y + shownRect.h}%` }} role="status">{boxReadout(viewDraft, dragging === "width" ? "width" : "move", { limit: limitOn })}</span>;
                                })()}
                            </div>
                        </div>
                    </div>
                </Panel>
            </div>
        </>
    );

    if (!hosted) return body;
    return (
        <>
            <WinBar title="Editor de temas" sub={caption}
                actions={<>
                    <UndoRedo history={history} />
                    <Btn small onClick={() => leave()}>Cancelar</Btn>
                    <Btn small kind="brand" disabled={busy || !bg} onClick={save} title={bg ? saveThemeTip(themeScreens(savedId.current, prefRows)) : NEEDS_BG}>Salvar tema</Btn>
                </>}
                detach={onDetach} />
            <div className="win-body is-ed">{body}</div>
        </>
    );
}
