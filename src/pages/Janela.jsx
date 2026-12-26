import { chooseSongVersion } from "@/components/console/chooseSongVersion";
// A page of THE window, DETACHED (Rodada F5, owner 2026-10-16: "Destacar em
// janela" on every page): Configurações, Planejar o culto, the Mídia, the
// Editor de música (and Sincronizar), the Editor de aviso, the Escola
// bíblica (and its Material), Relatórios and the two editors, in a window
// of their own for whoever works watching another monitor. The console's ⧉
// opens it (Console.jsx, nav.js detachSpec) after the page's own guard said
// it may leave; /Editor (the old detached Editor de temas e telas) lands
// here too.
//
// It is the console's window frame without the console: the same pages
// (WinPages.jsx), a stack of its own with Voltar, the confirm, prompt, menu
// and background library a page awaits, one toast, and Esc routed to the
// top page's request. It reads the store and the live state like any
// window; what goes to the Prévia or on air goes to the console instead
// (src/lib/janelaRelay.js), so the Prévia, what was on air and the
// service's log stay the console's. useConsole is never mounted here (its
// letra automática ticker and the Fundo's follow-ups run once, there): the
// page gets a light `c` (useJanelaConsole).
//
// A dock PANEL of the console comes here too (owner 2026-11-09, "Painéis em
// janela": the Biblioteca, the Setlist or the Ferramentas panel, ?page=panel&module=<id>,
// PanelPage.jsx), its own window per panel (keryx-janela-panel-<id>); the
// console reopens it when it opens and takes the panel back when it closes.
//
// Desktop only: never in NETWORK_SCREENS (electron/lan.cjs). One window per
// kind of page (keryx-janela-<page>): detaching it again navigates that one,
// and a page with unsaved changes asks before its window goes
// (useUnloadGuard; on the desktop electron/closeGuard.cjs).
import React, { useCallback, useEffect, useRef, useState } from "react";
import "@ds/tokens.css";
import "@ds/components/bundle.css";
import "@/components/console/console.css";
import { WinCtx, useLiveRegion } from "@/components/console/kx";
import { winPage } from "@/components/console/WinPages";
import { useStamp, useToast, useLiveOps, THEME_IN_USE_KEY } from "@/components/console/useConsole";
import { useLibrary } from "@/components/console/useConsoleData";
import { useLiveState } from "@/hooks/useLiveState";
import { useChurchLogo } from "@/hooks/useChurchLogo";
import { useWindowTitle } from "@/hooks/useChurch";
import { ContextMenuProvider, ContextMenuLayer, menuRequest } from "@/components/console/ContextMenu";
import BackgroundLibrary from "@/components/console/library/BackgroundLibrary";
import { LibraryContext } from "@/components/console/library/libraryContext";
import ConfirmDialog, { ConfirmContext } from "@/components/console/ConfirmDialog";
import FileDrop from "@/components/console/FileDrop";
import PromptDialog from "@/components/console/PromptDialog";
import ReportDialog, { ReportContext } from "@/components/console/ReportDialog";
import Toast from "@/components/console/Toast";
import { useWinPageFocus } from "@/components/console/useDialogFocus";
import { setEditorHost } from "@/lib/editorWindow";
import { relaySend, relayListen } from "@/lib/janelaRelay";
import { setRelayedProgress, relayPagesRetry } from "@/hooks/usePagesBackfill";
import { PAGE_TITLES, pageTitle, openStack, push as winPush, pop as winPop, top as winTopOf, replaceTop as winReplaceTop, stackFromParams, detachSpec, createLeaving } from "@/lib/console/nav";
import { resolveSection } from "@/lib/console/settings";
import { liveAction, focusKind, slideKey, escapeTarget, overConsole, liveKeyPasses, escEndsAir, allowsLiveActionRepeat } from "@/lib/console/keys";
import { preparedSay } from "@/lib/console/sendBlock";
import { usePendingMedia } from "@/hooks/usePendingMedia";
import { openLayers } from "@/lib/console/layerStore";
import { selections } from "@/lib/console/selectionStore";
import { usePackageHost } from "@/components/console/PackageDialogs";
import { PackageContext } from "@/components/console/packages";
import { useFocusReturn } from "@/components/console/Menu";
import { usePrefs } from "@/hooks/useUser";
import "@/hooks/useMigratePrefs"; // before the profile's row is read, the preferences are as in the console
import { blurSelectsAfterPick } from "@/lib/console/selectPick";
import { setVideoFiles } from "@/lib/videoFiles";
import { copyingNow } from "@/lib/mediaImport";
import { keryx } from "@/api/keryxClient";
import { TRAINING_SAY } from "@/lib/console/training";

// Where a control keeps the focus after a mouse click: overlays that run
// their own keys (a question, the palette…).
const KEEPS_FOCUS = ".dialog, .palette, .lyr, .addmenu, .sedit, .lib-dialog";

// This window's name in the relay: what the console refuses is answered to
// the window that asked (console.refused, DEZ-182).
const HERE = globalThis.crypto?.randomUUID?.() || `j${Date.now()}`;

// The theme in use, as the console keeps it on this computer (localStorage):
// what a song or a material in this window is dressed with in its previews.
// Temas or Camadas in a window of their own change it (setThemeId): the
// same key, which the console follows through `storage` (useConsole).
function useThemeInUse() {
    const read = () => { try { return localStorage.getItem(THEME_IN_USE_KEY) || null; } catch { return null; } };
    const [id, setId] = useState(read);
    useEffect(() => {
        const on = (e) => { if (e.key === null || e.key === THEME_IN_USE_KEY) setId(read()); };
        window.addEventListener("storage", on);
        return () => window.removeEventListener("storage", on);
    }, []);
    const set = useCallback((next) => {
        setId(next || null);
        try { if (next) localStorage.setItem(THEME_IN_USE_KEY, next); else localStorage.removeItem(THEME_IN_USE_KEY); } catch { /* not remembered */ }
    }, []);
    return [id, set];
}

// What the pages need of a console, without the console: the live state,
// the stamp, a toast and the ops any window may run (useLiveOps); no ticking
// clock, as in useConsole (what shows the time keeps its own). The Prévia is
// the CONSOLE's — the page's "Pôr na prévia" goes there, and `prev` is what
// the console says it holds (console.prev).
function useJanelaConsole() {
    const live = useLiveState();
    const [themeId, setThemeId] = useThemeInUse();
    const { stamp, bgPrefs, fitFor } = useStamp(themeId);
    const { toast, toastId, toastAction, say, holdToast } = useToast();
    const ops = useLiveOps(live, say, bgPrefs);
    const pending = usePendingMedia();
    const [prev, setPrevMirror] = useState(null);
    const prevRef = useRef(prev);
    prevRef.current = prev;
    // The item Esc took off, as the console keeps it (a detached Slides
    // shows it, "parou aqui"); its arrows move it there (last.move).
    const [last, setLast] = useState(null);
    const moveLast = useCallback((d) => { relaySend("janela", "last.move", { d }); }, []);
    // The console in modo treino (DEZ-171): this window shows the real air,
    // so what would change it is refused, in the words the phones get; what
    // goes to the console (Pôr na prévia, Enviar ao ar) is practice there.
    const [held, setHeld] = useState("");
    useEffect(() => {
        const off = relayListen("janela", (m) => {
            if (m.type === "console.prev") setPrevMirror(m.stage);
            else if (m.type === "console.training") {
                const why = m.on ? TRAINING_SAY : "";
                keryx.live.hold(why);
                setHeld(why);
            }
            else if (m.type === "console.last") setLast(m.last);
            else if (m.type === "console.refused" && m.to === HERE) say(m.message);
            // The PDFs' pages are the console's work: their progress comes from
            // it, and Tentar de novo goes back to it (Rodada H, HB).
            else if (m.type === "pages.progress") setRelayedProgress(m.pages);
        });
        relayPagesRetry((id) => relaySend("janela", "pages.retry", { id }));
        relaySend("janela", "console.hello");
        return () => { off(); relayPagesRetry(null); };
    }, [say]);
    const setPrev = useCallback(async (stage) => {
        if (stage?.versions) { stage = await chooseSongVersion(stage); if (!stage) return; }
        const said = preparedSay(stage, pending, prevRef.current);
        if (said) say(said);
        // A PowerPoint, or a PDF whose pages are being made (presentation.js).
        else if (stage?.blocked) say(stage.blocked);
        if (relaySend("janela", "prev.set", { stage: stage || null })) setPrevMirror(stage || null);
        else say("Não foi possível pôr na Prévia do console.");
    }, [say, pending]);
    return { live, cur: live, bgPrefs, fitFor, themeId, setThemeId, prev, setPrev, last, moveLast, held, ...ops, stamp, toast, toastId, toastAction, say, holdToast, detached: true };
}

// The stack this window opens with: its params (nav.js stackFromParams), or,
// as the old /Editor did with none, the Editor da tela on the Projeção.
const firstStack = () => {
    try { return stackFromParams(new URLSearchParams(window.location.search)) || openStack({ page: "screen", props: { path: "/Projection" } }); } catch { return openStack({ page: "screen", props: { path: "/Projection" } }); }
};

export default function Janela() {
    return <DetachedPage />;
}

function DetachedPage() {
    const c = useJanelaConsole();
    // The toasts, said by one polite region that is always there (C-25).
    const [liveRegion, announce] = useLiveRegion();
    useEffect(() => { if (c.toast) announce(c.toast); }, [c.toast, announce]);
    const data = useLibrary();
    // The videos' stills, for the previews that do not play them (videoFiles.js).
    useEffect(() => { setVideoFiles([...data.media, ...data.backgroundMedia]); }, [data.media, data.backgroundMedia]);
    const logoUrl = useChurchLogo();
    const [stack, setStack] = useState(firstStack);
    const stackRef = useRef(stack);
    stackRef.current = stack;
    const winTop = winTopOf(stack);
    // The focus moves into the page shown when it changes (C-12), as in the console.
    const boxRef = useRef(null);
    useWinPageFocus(boxRef, stack);
    useWindowTitle(winTop ? pageTitle(winTop) : "");

    // Configurações' section, and the console's culto (Planejar o culto's
    // green dot: the console says it; its tabs are the planner's own, O9).
    const [cfgAt, setCfgAt] = useState(() => resolveSection(stack[0]?.page === "config" && stack[0].props.section ? stack[0].props.section : "igreja"));
    const cfg = cfgAt?.id || null;
    const setCfg = useCallback((id, tab) => setCfgAt(id ? resolveSection(tab ? `${id}/${tab}` : id) : null), []);

    // The URL follows the first page, so a reload (F5) reopens it.
    useEffect(() => {
        const spec = stack.length ? detachSpec([stack[0]], { section: cfg }) : null;
        if (!spec) return;
        try { window.history.replaceState(null, "", `${window.location.pathname}?${spec.query}`); } catch { /* the URL is cosmetic */ }
    }, [stack, cfg]);

    // The last level left (its guard said yes): the pages unmount first —
    // their unsaved-changes holds go with them — then the window closes.
    // window.close works: the console opened this window. Opened by a typed
    // URL it may be refused; then the toast says what to do.
    const say = c.say;
    useEffect(() => {
        if (stack.length) return undefined;
        window.close();
        const t = setTimeout(() => say("Feche esta janela quando terminar."), 150);
        return () => clearTimeout(t);
    }, [stack.length, say]);

    // The dialogs a page awaits, as the console has them.
    const [libReq, setLibReq] = useState(null);
    const pickFromLibrary = useCallback((opts = {}) => new Promise((resolve) => {
        setLibReq((prev) => { prev?.resolve(null); return { ...opts, resolve }; });
    }), []);
    const closeLibrary = useCallback((result = null) => setLibReq((prev) => { prev?.resolve(result); return null; }), []);
    // Esc asks the library first: it clears its marks before it closes (multiSelect.js).
    const libEsc = useRef(null);
    const [confirmReq, setConfirmReq] = useState(null);
    const askConfirm = useCallback((opts) => new Promise((resolve) => setConfirmReq((prev) => { prev?.resolve(false); return { ...opts, resolve }; })), []);
    // Pages leaving one by one, each through its own guard (nav.js
    // createLeaving), as in the console: the (x) over several, the panel
    // called back. "Continuar" drops it.
    const askLevel = useRef(null);
    const [winLeaving] = useState(() => createLeaving((key) => askLevel.current?.(key)));
    const answerConfirm = useCallback((yes) => {
        if (!yes) winLeaving.drop();
        setConfirmReq((prev) => { prev?.resolve(yes === "save" ? "save" : Boolean(yes)); return null; });
    }, [winLeaving]);
    const [ask, setAsk] = useState(null);
    const askText = useCallback((spec) => new Promise((resolve) => setAsk({ ...spec, resolve })), []);
    const answerAsk = useCallback((value) => setAsk((prev) => { prev?.resolve(value ?? null); return null; }), []);
    // Configurações › Dados › Suporte › Relatar um problema (ReportDialog).
    const [reporting, setReporting] = useState(false);
    // With { subject, body }: Configurações' queue tried the e-mail and no program opened.
    const openReport = useCallback((mail) => setReporting(mail?.subject ? mail : true), []);
    // The KERYX package (a detached Mídia's Exportar…).
    const pkg = usePackageHost(say);
    const [ctxMenu, setCtxMenu] = useState(null);
    // Opened and closed from the keyboard, its row takes the focus back (DEZ-216).
    useFocusReturn(Boolean(ctxMenu));
    const openMenu = useCallback((e, spec) => { e.preventDefault(); e.stopPropagation(); setCtxMenu(menuRequest(e, spec)); }, []);

    // The stack (nav.js), as the console's: Esc, Voltar and the (x) go
    // through the top page's request; a page that registered none just leaves.
    const winRefs = useRef(new Map());
    const winRef = (k) => { if (!winRefs.current.has(k)) winRefs.current.set(k, { current: null }); return winRefs.current.get(k); };
    useEffect(() => {
        const keys = new Set(stack.map((e) => e.key));
        for (const k of [...winRefs.current.keys()]) if (!keys.has(k)) winRefs.current.delete(k);
    }, [stack]);
    const leaveTop = useCallback((all = false) => setStack((s) => (all || s.length <= 1 ? [] : winPop(s))), []);
    const winEsc = useCallback((mode = "esc") => {
        const t = winTopOf(stackRef.current);
        if (!t) return;
        if (mode === "all" && stackRef.current.length > 1) { winLeaving.start(stackRef.current.map((e) => e.key)); return; }
        winLeaving.drop();
        const fn = winRefs.current.get(t.key)?.current;
        if (fn) fn(mode); else leaveTop(mode === "all");
    }, [leaveTop, winLeaving]);
    const closerOf = (key) => (all = false) => { if (!winLeaving.left(key, () => leaveTop(false))) leaveTop(Boolean(all)); };
    askLevel.current = (key) => {
        const fn = winRefs.current.get(key)?.current;
        if (fn) return fn("detach");
        closerOf(key)(false);
        return undefined;
    };

    // openEditor (Configurações › Temas, Telas e saídas, Editar tema) lands
    // in this window, a level up — as it does in the console's.
    useEffect(() => setEditorHost(({ theme, screen, from }) => {
        const spec = theme ? { page: "theme", props: { id: theme } } : { page: "screen", props: { path: screen || "/Projection" } };
        closeLibrary(null);
        setStack((s) => (s.length ? winPush(s, spec, from || PAGE_TITLES[winTopOf(s)?.page]) : openStack(spec)));
        return true;
    }), [closeLibrary]);

    // What only the console does goes there (janelaRelay.js).
    const toConsole = (type, payload, said) => {
        if (relaySend("janela", type, payload)) { if (said) say(said); return true; }
        say("O console não recebeu: ele está aberto?");
        return false;
    };
    // keepPrev: a detached Setlist's Item anterior / Próximo item.
    const sendChosen = async (stage, { keepPrev = false } = {}) => {
        const chosen = stage?.versions ? await chooseSongVersion(stage) : stage;
        if (!chosen) return false;
        if (chosen.blocked) { say(chosen.blocked); return false; }
        return toConsole("stage.send", { stage: chosen, by: HERE, ...(keepPrev ? { keepPrev: true } : {}) });
    };
    const host = {
        c, data, logoUrl, askText,
        push: (spec, from) => setStack((s) => winPush(s, spec, from)),
        replaceTop: (props, opts) => setStack((s) => winReplaceTop(s, props, opts)),
        // Said here too: the console refuses it, but its toast is over there (console.refused).
        sendNow: sendChosen,
        // No stage (the Escola's Enviar ao ar button): what the console's
        // Prévia holds goes, as Enter does — `stage: undefined` is no message.
        sendStage: (s) => (!s ? toConsole("prev.send", { by: HERE }) : sendChosen(s)),
        songSaved: (row) => { if (row?.id) relaySend("janela", "song.saved", { song: row }); },
        materialSaved: (row, restyled) => { if (row?.id) relaySend("janela", "material.saved", { material: row, restyled: Boolean(restyled) }); },
        addMediaToSetlist: (m) => toConsole("setlist.media", Array.isArray(m) ? { mediaIds: m.map((file) => file.id) } : { mediaId: m.id }),
        addMaterial: (m) => toConsole("setlist.material", { material: { id: m.id, title: m.title || "Material" } }),
        noticeToSetlist: (row) => toConsole("setlist.notice", { notice: { id: row.id, type: row.type, title: row.title || row.text || "Aviso", duration: Number(row.duration) || 0 } }),
        cfg, setCfg, uiLayout: null, setUiLayout: () => {}, restoreLayout: () => {},
        openScreen: (path) => setStack((s) => winPush(s, { page: "screen", props: { path: path || "/Projection" } }, "Telas e saídas")),
        openWhatsNew: () => toConsole("console.open", { what: "novidades" }, "As novidades abriram no console."),
        openSettings: (section) => toConsole("console.open", { what: "settings", ...(section ? { section } : {}) }, "Configurações abriu no console."),
        plannerFocus: null,
        // Every page of the window leaves, each through its guard (PanelPage's
        // panel.close); `stay` when one of them stays.
        stackNow: () => stackRef.current,
        // The pages over the first one leave, each through its guard, then `run`.
        leaveOver: (run) => winLeaving.start(stackRef.current.slice(1).map((e) => e.key), { run }),
        leaveAll: (asks) => winLeaving.start(stackRef.current.map((e) => e.key), asks),
    };

    // Keys: Esc closes what is on top (a menu, a question, the library, then
    // one level of the stack — the first closes the window). Tela preta and
    // Logo work on every page, as behind the console's window; the Escola
    // bíblica is the projecting page, so there every live key works — Enter
    // sends the console's Prévia, ↑/↓ walk it, ←/→ move what is on air, C clears
    // — and so is a dock panel in a window of its own (Painéis em janela).
    const letters = usePrefs().letter_keys;
    const keysRef = useRef(null);
    const heldStepAt = useRef(-Infinity);
    // When Esc last only left a text field: a dock panel's next Esc within a
    // second never ends the air (UX-004, escEndsAir).
    const leftFieldAt = useRef(null);
    keysRef.current = (e) => {
        const action = liveAction(e, letters);
        // The native version question keeps its keys; only the emergency ones pass (DEZ-404).
        const asking = document.querySelector("dialog[open]");
        if (asking && !liveKeyPasses(action, { dialog: asking })) return;
        // What is open over the page: one list for Esc and the live keys, as in the console (DEZ-399).
        const over = { menu: ctxMenu, confirm: confirmReq || ask || reporting || pkg.open, library: libReq, dialog: openLayers.any() };
        // Rows marked and the focus nowhere: Delete and Ctrl+A are that list's (UX-017).
        if (!e.repeat && !overConsole(over) && focusKind(e.target) !== "text" && selections.keyDown(e)) return;
        // 1–9 and R: the song on air, where the console's live keys are.
        const jump = winTop?.page === "school" || winTop?.page === "panel" ? slideKey(e, letters) : null;
        if (jump && !e.repeat && liveKeyPasses("slide", over)) c.jumpTo(jump);
        if (!action) return;
        const keyAt = performance.now();
        if (!allowsLiveActionRepeat(e, action, heldStepAt.current, keyAt)) return;
        if (action === "next" || action === "prev") heldStepAt.current = keyAt;
        if (action === "blur") { if (e.key === "Escape") leftFieldAt.current = performance.now(); e.target.blur?.(); return; }
        if (action === "end") {
            const top = escapeTarget({ ...over, window: stack.length > 0 });
            e.preventDefault();
            if (top === "window" && winTop?.page === "panel" && !escEndsAir(leftFieldAt.current, performance.now())) return;
            if (top === "menu") setCtxMenu(null);
            else if (top === "confirm") { if (ask) answerAsk(null); else if (confirmReq) answerConfirm(false); else if (pkg.open) pkg.close(); else setReporting(false); }
            else if (top === "library") { if (!libEsc.current?.()) closeLibrary(null); }
            // One with no way to close here: its page has it; a panel's Esc
            // would end the air, so there it stops at the dialog.
            else if (top === "dialog") { if (!openLayers.closeTop() && winTop?.page !== "panel") winEsc("esc"); }
            else if (top === "window") winEsc("esc");
            return;
        }
        if (!liveKeyPasses(action, over)) return;
        // Prevented: a select focused with Tab would also jump to its option.
        if (action === "black") { e.preventDefault(); c.toggleScreen("black"); }
        else if (action === "logo") { e.preventDefault(); c.toggleScreen("logo"); }
        else if (winTop?.page !== "school" && winTop?.page !== "panel") return;
        else if (action === "send") { e.preventDefault(); toConsole("prev.send", { by: HERE }); }
        else if (action === "next" || action === "prev") { e.preventDefault(); c.moveSlide(action === "next" ? 1 : -1); }
        else if (action === "selUp" || action === "selDown") { e.preventDefault(); toConsole("prev.step", { d: action === "selDown" ? 1 : -1 }); }
        else if (action === "clear") { e.preventDefault(); c.clearText(); }
        else if (action === "undo" && c.toastAction?.undo) { e.preventDefault(); c.toastAction.run(); }
    };
    useEffect(() => {
        const onKey = (e) => keysRef.current(e);
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, []);

    // What the operator has in hands here: the update's countdown is the
    // console's, and asks before it restarts KERYX (closeGuard.cjs, DEZ-403).
    const busyNow = useRef(null);
    busyNow.current = () => Boolean(ctxMenu || confirmReq || ask || reporting || pkg.open || libReq || copyingNow().length)
        || openLayers.any() || focusKind(document.activeElement) === "text" || Boolean(document.querySelector("dialog[open]"));
    useEffect(() => { window.keryxBusy = () => busyNow.current(); return () => { delete window.keryxBusy; }; }, []);

    // A mouse click must not leave focus on the control it hit (the keys
    // would then be that control's), as in the console; a select gives it
    // back after a mouse pick (selectPick.js, audit C-03).
    const onMouseClick = (e) => {
        if (e.detail === 0) return;
        const t = e.target.closest?.("button, [role='button'], [role='tab'], [role='radio'], [role='menuitem'], [role='listitem'][tabindex], a[href]");
        if (t && !t.closest(KEEPS_FOCUS)) setTimeout(() => t.blur?.(), 0);
    };
    useEffect(() => blurSelectsAfterPick(window, { skip: KEEPS_FOCUS }), []);

    // On the desktop (Windows) the system draws its buttons over the page
    // (main.cjs titleBarOverlay): the WinBar is then the title bar and its
    // own × would be a second close button.
    const systemFrame = typeof navigator !== "undefined" && Boolean(navigator.windowControlsOverlay?.visible);

    return (
        <ContextMenuProvider value={openMenu}>
        <LibraryContext.Provider value={pickFromLibrary}>
        <ConfirmContext.Provider value={askConfirm}>
        <ReportContext.Provider value={openReport}>
        <PackageContext.Provider value={pkg.value}>
        <div className="kx console janela" onClick={onMouseClick}>
            {stack.length > 0 && (
                <div ref={boxRef} className="win-dialog kx-win is-detached" role="main" aria-label={pageTitle(winTop)}>
                    {stack.map((entry, i) => {
                        const active = i === stack.length - 1;
                        const page = winPage(entry, { active, escRef: winRef(entry.key), onClose: closerOf(entry.key) }, host);
                        return (
                            <WinCtx.Provider key={entry.key} value={{ back: entry.back, onBack: () => winEsc("back"), onCloseAll: () => winEsc("all"), onResetSize: null, onDetach: null, detached: true, systemFrame, training: c.held }}>
                                <div className="win-page kx-win-page" hidden={!active}>{page}</div>
                            </WinCtx.Provider>
                        );
                    })}
                </div>
            )}
            {libReq && <BackgroundLibrary c={c} request={libReq} onDone={closeLibrary} escRef={libEsc} />}
            {confirmReq && <ConfirmDialog request={confirmReq} onAnswer={answerConfirm} />}
            <PromptDialog ask={ask} onAnswer={answerAsk} />
            <ReportDialog open={Boolean(reporting)} mail={reporting?.subject ? reporting : null} onClose={() => setReporting(false)} say={c.say} />
            {pkg.element}
            {/* Files dragged from Windows only enter the Mídia (owner 2026-12-19, D1 = A). */}
            <FileDrop media={data.media} confirm={askConfirm} say={c.say} />
            <Toast c={c} />
            {liveRegion}
            <ContextMenuLayer menu={ctxMenu} onClose={() => setCtxMenu(null)} />
        </div>
        </PackageContext.Provider>
        </ReportContext.Provider>
        </ConfirmContext.Provider>
        </LibraryContext.Provider>
        </ContextMenuProvider>
    );
}
