import { chooseSongVersion } from "@/components/console/chooseSongVersion";
import { createWanted, onePerStage } from "@/lib/console/sendChain";
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
// The window title strip says the version beside KERYX (owner 2026-11-10): the
// same number app.getVersion() reads (electron-builder takes package.json).
import { version as appVersion } from "../../package.json";
import { RELEASE_STAGE } from "@/lib/appStage";
import { useSetlistWrites } from "@/components/console/useSetlistWrites";
import { useBuildStage } from "@/components/console/useBuildStage";
import { materialSavedOnAir } from "@/lib/console/materialSave";
import { readySay, refreshedPreview, songSavedOnAir, songSavedPreview, withCutOf } from "@/lib/console/mediaPreview";
import { mediaOfFile } from "@/lib/console/mediaTakes";
import { setlistHeadItems, setlistAddItems, setlistCountOf, SetlistTitle } from "@/components/console/setlistMenus";
import { QuickAlert } from "@/components/console/QuickTools";
import { StageCueBox } from "@/components/console/AvisosTab";
import { camadasAddItems } from "@/components/console/camadasMenu";
import { canDetach, isDetached, detachedList, detachModule, attachModule, trayed, panelTitle, panelQuery, panelWindowName, PANEL_WINDOW_FEATURES } from "@/lib/console/detach";
import "@ds/tokens.css";
import "@ds/components/bundle.css";
import "@/components/console/console.css";
import { keryx } from "@/api/keryxClient";
import { useChurchLogo } from "@/hooks/useChurchLogo";
import { usePosterBackfill } from "@/hooks/usePosterBackfill";
import { useCodecBackfill } from "@/hooks/useCodecBackfill";
import { setVideoFiles } from "@/lib/videoFiles";
import { useAirHold } from "@/hooks/useAirHold";
import { usePagesBackfill, useWantedPages, pagesProgressAll, subscribePagesProgress, retryPages } from "@/hooks/usePagesBackfill";
import { canGroup } from "@/lib/console/libraryFolders";
import { useUser, userRead, usePrefs, getPrefs, updateUser } from "@/hooks/useUser";
import { useMigratePrefs } from "@/hooks/useMigratePrefs";
import { defaultFundo, defaultFundoArgs, fundoGone, fundoOpNow, fundoWaits, padraoAtOpen } from "@/lib/console/defaultFundo";
import { givenTo, LOST_TRAINING, relayHeld } from "@/lib/console/training";
import { serviceTheme } from "@/lib/console/serviceLook";
import { themeInUseSeed, defaultTheme, themeName } from "@/lib/console/themes";
import { hiddenList, hiddenMap } from "@/lib/prefs/schema";
import { chooseDestination } from "@/lib/console/placement";
import { useConsole, LOCKED_SAY } from "@/components/console/useConsole";
import { useRemote } from "@/components/console/useRemote";
import { useMediaEnds } from "@/components/console/useMediaEnds";
import { useRealAir } from "@/components/console/useRealAir";
import { withBackgroundDefaults } from "@/lib/console/backgroundPrefs";
import { useAudioFeed } from "@/components/console/useAudioFeed";
import { useLibrary, useCultoLooks, useRundown, useOutputs, useShowForecast, useServiceMessages } from "@/components/console/useConsoleData";
import { useActiveService, useActiveServiceNews } from "@/components/console/useActiveService";
import { consoleSetlistRow, mergePlan, cultosOf } from "@/lib/console/consoleSetlist";
import { createSetlistJoiner } from "@/lib/console/joinSetlists";
import { Panel, PanelGuard, IconBtn, Measure, TrainingContext, WinCtx, useLiveRegion, SelectManyBtn } from "@/components/console/kx";
import { airAnnouncement, coverNow } from "@/lib/console/caption";
import { toastPlace } from "@/lib/console/toastQueue";
import TopBar from "@/components/console/TopBar";
import { MenuBarPop, MenusPop } from "@/components/console/MenuBar";
import { buildMenus, songInHand } from "@/lib/console/menuBar";
import { menuItem } from "@/lib/console/menuLabels";
import Icon from "@/components/console/Icon";
import { ImportSongsContext, SONG_FILE, SONG_ACCEPT } from "@/components/console/importSongs";
import ImportSongsDialog from "@/components/console/ImportSongsDialog";
import { usePackageHost } from "@/components/console/PackageDialogs";
import { PackageContext } from "@/components/console/packages";
import { PACKAGE_FILE } from "@/lib/keryxPackage";
import { exportServiceToPdf } from "@/utils/servicePdfExport";
import { useChurch } from "@/hooks/useChurch";
import Library from "@/components/console/Library";
import SlidesPanel, { handTitle, handIsPrev } from "@/components/console/SlidesPanel";
import OnAirPanel, { onAirCount } from "@/components/console/OnAirPanel";
import CenterPanel, { PreviaPanel, PlayerSlot, captionOf, ProgramaPill } from "@/components/console/CenterPanel";
import { outputHealth, localId } from "@/lib/console/outputs";
import { alertCards } from "@/lib/console/alerts";
import { useSoundStopped } from "@/components/console/useSoundStopped";
import Rundown, { plannedTimes, SetlistFooter, AutoplayTag } from "@/components/console/Rundown";
import { useSetlistAutoplay } from "@/components/console/useSetlistAutoplay";
import { useSetlistPlace } from "@/components/console/useSetlistPlace";
import { itemEndsAlone, AUTOPLAY_SAY } from "@/lib/console/autoplay";
import Layers from "@/components/console/Layers";
import { useExportVideo, useExportWatch } from "@/components/console/ExportVideoDialog";
import PromptDialog from "@/components/console/PromptDialog";
import ReportDialog, { ReportContext, DIAGNOSTIC_SAVED } from "@/components/console/ReportDialog";
import BibleSetupDialog from "@/components/console/BibleSetupDialog";
import { chooseBibleTheme } from "@/components/console/themeActions";
import { useBibleSetup } from "@/components/console/useBibleSetup";
import { setupAsks } from "@/lib/console/bibleSetup";
import { timerChoices, minutesLabel } from "@/lib/console/timerPresets";
import ThemeStrip from "@/components/console/ThemeStrip";
import BibleEnv, { bibleVersionWanted } from "@/components/console/BibleEnv";
import BibleQuickJump from "@/components/console/BibleQuickJump";
import VerifyView from "@/components/console/VerifyView";
import LyricsSearch from "@/components/console/LyricsSearch";
import { winPage } from "@/components/console/WinPages";
import { MEDIA_DOOR_TIP } from "@/lib/console/copy";
import { airDoes, passageSeen } from "@/lib/console/airActions";
import { openEditor, setEditorHost } from "@/lib/editorWindow";
import { relaySend, relayListen } from "@/lib/janelaRelay";
import { airedAt } from "@shared/live-state.mjs";
import OUTPUT_NAMES from "@shared/outputNames.json";
import SimulateMenu from "@/components/console/SimulateMenu";
import { WinEdges, useWinState, setWinState } from "@/components/console/winLayout";
import { withSize } from "@/lib/console/winLayout";
import { PAGE_TITLES, winSize, openStack, push as winPush, pop as winPop, top as winTopOf, replaceTop as winReplaceTop, stackFromParams, detachSpec, janelaName, createLeaving, configFromOutside } from "@/lib/console/nav";
import { frontModules, reachable, revealPanel } from "@/lib/console/panelFront";
import { teamFit, openTeamLayout, areaOf, teamHost, awaySay, openingTab } from "@/lib/console/teamPane";
import { openPedidos } from "@/lib/console/pedidos";
import { layoutUndo } from "@/lib/console/layoutUndo";
import { resolveSection, SECTIONS } from "@/lib/console/settings";
import { commandRows } from "@/lib/console/paletteSearch";
import { useSyncStatusSelect, syncNow, currentSyncStatus } from "@/hooks/useSyncStatus";
import { useSyncJoinNote, signInWithGoogle } from "@/hooks/useGoogleSync";
import { useGerar } from "@/hooks/useGerar";
import { useGerarChat } from "@/hooks/useGerarChat";
import { useGerarImport } from "@/components/console/useGerarImport";
import { syncsHere, cloudView, googlePage } from "@/lib/console/syncView";
import SyncPop from "@/components/console/SyncPop";
import ReadyPop from "@/components/console/ReadyPop";
import { readiness, opensByItself } from "@/lib/console/readiness";
import { installedVersions } from "@/lib/bibleText";
import { duplicateSongs } from "@shared/syncDuplicates.mjs";
import { newServiceDefaults, itemDuration } from "@/lib/console/serviceDefaults";
import { ContextMenuProvider, ContextMenuLayer, menuRequest } from "@/components/console/ContextMenu";
import { useFocusReturn } from "@/components/console/Menu";
import BackgroundLibrary from "@/components/console/library/BackgroundLibrary";
import { LibraryContext } from "@/components/console/library/libraryContext";
import ConfirmDialog, { ConfirmContext } from "@/components/console/ConfirmDialog";
import FileDrop from "@/components/console/FileDrop";
import { Menu, FirstSteps, Shortcuts, Outputs, History, EndDialog, Palette, UpdateDialog, Notifications, WhatsNew, TabsMenu } from "@/components/console/Popovers";
import TabsPanel, { TabsPlus } from "@/components/console/TabsPanel";
import TeamPane from "@/components/console/TeamPane";
import SetlistColumn from "@/components/console/SetlistColumn";
import { usePedidos } from "@/components/console/usePedidos";
import { useYouTubeRefused } from "@/components/console/useYouTubeRefused";
import { useFileRefused } from "@/components/console/useFileRefused";
import { DEFAULT_TABS, shownTabs, activeTab, toggleTab, showTab } from "@/lib/console/panelTabs";
import { useUpdates } from "@/components/console/useUpdates";
import { shouldOpenOnLaunch, launchMemory, screensUsed, hasUpdate } from "@/lib/console/updates";
import { copyingNow } from "@/lib/mediaImport";
import { onPopoverDismiss } from "@/lib/console/whatsNew";
import { layersSummary } from "@/lib/console/layersSummary";
import { loadLayout, saveLayout, DEFAULT_LAYOUT, MODULES as VER_LIST, BIBLE_MODULES, tierFor, shownDensity, panelHead, restoreEnv, switchTier, toggleFolded, foldedList, layoutPatched } from "@/lib/console/layout";
import { MODULES as DOCK_MODULES, fromArrangement, fromBibleArrangement, defaultDock, normalizeDock, fitDock, goneModules, onAirHeight, moveModules, hideModule, returnModule, idlePlayerIn, bibleStepped, BIBLE_STEP_MODULES, isPinned, trayFlags, applyTrayFlags, canTray, leaves, pathOf , moveBand, dockMode, setDockMode, dockLocked, setDockLock, withLockOf, nodeAt, isSplit, setSplitWeights, presetsForSplit, weightsLabel, parseWeights, bibleLocks, bibleBooksRoom } from "@/lib/console/dock";
import { pickTile, MV_COUNTS } from "@/lib/console/multiview";
import { ruleWithKind } from "@/lib/outputPrefs";
import { outputsLeavingAir, pagesOfAir, outputsLeavingAlert, alertNowhere, alertLeftWords, alertTeller } from "@/lib/console/airScreens";
import useOutputRules from "@/components/console/useOutputRules";
import { useRailViews } from "@/hooks/useOutputPref";
import { useLayoutRows } from "@/hooks/useLayout";
import { EditBanner } from "@/components/console/Arrange";
import DockView, { useDockDrag, DockTray, DockPresetsBar, ZONE_LABEL } from "@/components/console/Dock";
import { addPreset, updatePreset, removePreset, presetOf, presetChanged, presetsFor, nameProblem } from "@/lib/console/dockPresets";
import { deleteQuestion } from "@/components/console/ConfirmDialog";
import Toast from "@/components/console/Toast";
import { useDialogFocus, useWinPageFocus } from "@/components/console/useDialogFocus";
import { backStage } from "@/lib/console/airBack";
import { liveAction, bibleKey, slideKey, envKey, escapeTarget, overConsole, liveKeyPasses, escEndsAir, keyHint, allowsLiveActionRepeat, escKey } from "@/lib/console/keys";
// Something the audience sees or hears, or a cover over it (what Encerrar would take off).
const airNowAny = (live) => Boolean(live && (live.content || live.media || live.video || live.audio || live.tool || live.communication || live.screen !== "show"));
import { focusKind } from "@/lib/console/liveKeys";
import { mayHandOffFocus } from "@/lib/console/focusHandoff";
import { selections } from "@/lib/console/selectionStore";
import { openLayers } from "@/lib/console/layerStore";
import { wheelZoomStep } from "@/lib/wheelZoom";
import { blurSelectsAfterPick } from "@/lib/console/selectPick";
import { playerLayer, playerLayers, playedOut, clockFollow } from "@/lib/console/player";
import { playerAct } from "@/lib/console/playerAct";
import { reportedDuration } from "@/components/console/meterStore";
import { stageFromVerses, stageFromSong, stageFromMedia, stageFromTool, stageAt, stageAirSlide, liveStageId } from "@/lib/console/stage";
import { withFileState } from "@/lib/console/songStage";
import { slideOnAirAfterEdit } from "@/lib/console/slideEdit";
import { plan, playableItems, neighbours, itemOnAir, noticeItem } from "@/lib/console/setlist";
import { serviceTiming, serviceClock } from "@/lib/console/timeline";
import { sessionStale } from "@/lib/console/liveSession";
import { referenceNums } from "@/lib/console/bibleVerses";
import { readReference, referencePassage } from "@/lib/console/biblePassage";
import { lookDefaults } from "@/lib/console/lookDefaults";
import { readChapter } from "@/lib/bibleText";
import { formatReference } from "@/lib/bibleBooks";

// The modules Ver (and Configurações › Console) show or hide: in the culto's
// dock, in or out of the tray, on this computer (owner 2026-10-13). The
// church's old preference (console_hidden_modules) only seeds a console
// whose arrangement was never changed.
const VER_MODULES = VER_LIST.map(([id]) => id);
const BIBLE_VER = BIBLE_MODULES.map(([id]) => id);

// Where a control keeps the focus after a mouse click: overlays that run
// their own keys (a question, the palette, the quick jump…).
// The header (+)'s "Nas letras" options → their layout keys (Rodada G1).
const SONG_LINE_KEYS = { artist: "libShowArtist", key: "libShowKey", length: "libShowLength" };
const KEEPS_FOCUS = ".dialog, .palette, .qj, .lyr, .addmenu, .sedit, .lib-dialog";

// This window's page has put the papel de parede on the screens (padraoAtOpen).
const FUNDO_KEY = "keryx.console.fundo";
const LOG_KEY = (serviceId) => `keryx.console.log.${serviceId}`;
const loadLog = (serviceId) => { try { return JSON.parse(localStorage.getItem(LOG_KEY(serviceId)) || "{}"); } catch { return {}; } };

// The operator console, driving the live state (shared/live-state.mjs)
// through useConsole: one console, always ready, as in Holyrics. Two
// environments (KERYX: projection, Bíblia); rehearsing is "Travar telas" (Saídas).
// Preparing is safe while live — a click or a drag only fills the Prévia;
// only Enter, a double click or "Enviar ao ar" change the screens. The
// readiness check (VerifyView) opens on demand from the Saídas popover.
// docs/design-system.md is the look; docs/desktop-architecture.md the plumbing.
export default function Console() {
    const core = useConsole();
    // Simular numa janela (owner 2026-12-16, "uma janela só"): the output's
    // own page in a window, as "Sempre numa janela" draws it, with
    // ?treino=1 — it reads this window's practice copy over the relay
    // (src/api/trainingLive.js), never main's, so no real output sees it.
    // One window per output; leaving the training closes them all.
    const simulations = useRef(new Map());
    const openSimulation = (path = "/Projection") => {
        if (!OUTPUT_NAMES[path]) return;
        if (!core.training && !core.startTraining()) return;
        let win = simulations.current.get(path);
        if (!win || win.closed) {
            win = window.open(`${path}?treino=1`, `keryx-treino-${path.slice(1)}`, "width=640,height=360");
            if (win) simulations.current.set(path, win);
        }
        if (!win) core.say("A janela não abriu. O console continua em treino.");
        else win.focus();
    };
    const c = { ...core, openSimulation };
    const publishSimulation = () => {
        const open = [...simulations.current.values()].some((w) => w && !w.closed);
        const raw = keryx.live.trainingRaw?.();
        if (core.training && open && raw) {
            if (!relaySend("console", "simulation.state", { live: raw, now: keryx.live.now() })) core.say("Não foi possível atualizar a simulação.");
        }
    };
    const closeSimulations = () => {
        for (const w of simulations.current.values()) w?.close();
        simulations.current.clear();
    };
    useEffect(() => {
        if (core.training) publishSimulation();
        else closeSimulations();
    }, [core.training, core.live]);
    useEffect(() => closeSimulations, []);
    // What a screen reader hears (C-25): one polite region, always mounted —
    // the toasts, and what is on air when it really changes (a new item, a
    // new slide, Tela preta, Esc), never the clock; the screens locked too.
    const [liveRegion, announce] = useLiveRegion();
    useEffect(() => { if (c.toast) announce(c.toast); }, [c.toast, announce]);
    const airSaid = airAnnouncement(c.cur);
    const heardAir = useRef(airSaid);
    useEffect(() => { if (heardAir.current !== airSaid) { heardAir.current = airSaid; announce(airSaid); } }, [airSaid, announce]);
    const heardLock = useRef(c.locked);
    useEffect(() => { if (heardLock.current !== c.locked) { heardLock.current = c.locked; announce(c.locked ? "Telas travadas" : "Telas destravadas"); } }, [c.locked, announce]);
    const logoUrl = useChurchLogo();
    const data = useLibrary();
    c.library.current = data;
    // "Termina em" (owner 2026-12-05, mediaEnd.js): a Mídia file with an end of its own leaves the air there.
    // The church's own air: c.live outside the modo treino; in it main's
    // document, which goes on moving meanwhile (useRealAir, DEZ-010).
    const realAir = useRealAir(c, useMediaEnds(c, data));
    // A generated background following the sound: the console feeds the level.
    useAudioFeed(c.live, realAir);
    // Every video's still (Media.thumbnail_url), the background library's too.
    const allMedia = useMemo(() => [...data.media, ...data.backgroundMedia], [data.media, data.backgroundMedia]);
    // None of it while something is on air (PERF-008), but the PDFs needed now.
    const airHold = useAirHold(realAir);
    usePosterBackfill(allMedia, airHold);
    // The previews draw a video background's still instead of playing it
    // (videoFiles.js), and each video's codec is read (videoCodec.js).
    useEffect(() => { setVideoFiles(allMedia); }, [allMedia]);
    useCodecBackfill(allMedia, airHold);
    // Every PDF's pages as pictures (Media.pages): a presentation on air.
    usePagesBackfill(data.media, airHold);
    // A PDF put in the Prévia before its pages were ready (stage.blocked):
    // when they arrive the Prévia becomes the presentation, so Enter sends it
    // without picking it again (a setlist item keeps its ref).
    // A file still coming by the sync is rebuilt the same way once it arrives
    // (audit 2026-11-28, HEUR-017), and so are a song or a file whose row
    // changed while it waited there: a new Início, the download, a lyric
    // corrected on another computer (mediaPreview.js), and a song prepared
    // without its playback (songStage.js) takes it back, on the same slide. A
    // moment later: a song saved here has filled the Prévia by then
    // (songSaved), so nothing is said.
    const { prev: cPrev, setPrev: cSetPrev, say: cSay } = c;
    useEffect(() => {
        const again = () => refreshedPreview(cPrev, { songs: data.songs, media: data.media, themes: data.themes, pieces: data.pieces, materials: data.materials, materialMedia: data.materialMedia });
        const now = again();
        if (!now) return undefined;
        const put = ({ stage, ready, lyric }) => {
            cSetPrev(stage);
            if (ready) cSay(readySay(cPrev, stage));
            else if (lyric) cSay(`A letra de "${stage.title}" mudou · a Prévia já está com a nova.`);
        };
        if (!now.lyric) { put(now); return undefined; }
        const id = setTimeout(() => put(now), 400);
        return () => clearTimeout(id);
    }, [cPrev, cSetPrev, cSay, data.media, data.songs, data.themes, data.pieces, data.materials, data.materialMedia]);
    const [profile, setProfile] = useState("");
    const [quick, setQuick] = useState(null);
    // The layer the player controls when several play (null: the newest).
    const [playerPick, setPlayerPick] = useState(null);
    // The Bible environment's selection, as a stage: what Enter sends there.
    const bibleStageRef = useRef(null);
    // Camadas' + (its panel header): adds a NEW text overlay, up to
    // OVERLAY_LIMIT (Layers.jsx; owner 2026-10-14).
    const addOverlayRef = useRef(null);
    // Temas' + and library (its panel header): the strip's own menu (ThemeStrip.jsx).
    const themeMenuRef = useRef(null);
    // The Bible environment's selection cursor (↑/↓ from the console's keys).
    const bibleApiRef = useRef(null);
    // ?env=biblia (the old /Bible page on desktop) opens the Bíblia environment.
    const [env, setEnvState] = useState(() => {
        try { return new URLSearchParams(window.location.search).get("env") === "biblia" ? "biblia" : "culto"; } catch { return "culto"; }
    });
    // THE window (Rodada C, owner 2026-10-14: "uma janela, com Voltar"):
    // Configurações, the six views and the two editors are pages of one
    // floating window, stacked by src/lib/console/nav.js. Opening from
    // inside pushes a level ("← de onde veio"); Esc, the Voltar chip and
    // the scrim pop one level (the first closes); the (x) closes the whole
    // stack. Every exit goes through the TOP page's registered request
    // (its escRef below), so an unsaved guard can ask instead of leaving.
    // The old pages land here on desktop: /Settings ?config=telas, /Home
    // ?song=new, /Services ?planner=<id>, /Media ?media=1, /Communication
    // ?lib=avisos, /BibleSchool ?school=1, /Analytics ?reports=1.
    const [win, setWin] = useState(() => {
        try { return stackFromParams(new URLSearchParams(window.location.search)) || []; } catch { return []; }
    });
    const winStateRef = useRef(win);
    winStateRef.current = win;
    const winTop = winTopOf(win);
    const winOpen = win.length > 0;
    // The window stretches by its edges and corners (owner 2026-10-15,
    // Rodada D3): one size per kind (Padrão, Editor) kept on this computer
    // (winLayout.js); where it was dragged to holds until the kind changes,
    // the window closes or the console is resized. A double click on the
    // bar's empty area brings the default size back.
    const winKind = winOpen ? winSize(win) : null;
    const winDialogRef = useRef(null);
    // The focus goes into the window and stays there (design audit C-12):
    // Tab walks only its page on top, the console behind is inert (below),
    // the page shown takes the focus when it changes, and closing gives the
    // focus back to what opened it after a keyboard open.
    useDialogFocus(winDialogRef, winOpen, { frame: true });
    useWinPageFocus(winDialogRef, win);
    const [winRect, setWinRect] = useState(null);
    useEffect(() => { setWinRect(null); }, [winKind]);
    useEffect(() => {
        const off = () => setWinRect(null);
        window.addEventListener("resize", off);
        return () => window.removeEventListener("resize", off);
    }, []);
    const winSaved = useWinState().sizes[winKind];
    const winStyle = winRect ? { left: winRect.x, top: winRect.y, width: winRect.w, height: winRect.h, transform: "none" }
        : winSaved ? { "--win-w": `${winSaved.w}px`, "--win-h": `${winSaved.h}px` } : undefined;
    const resetWinSize = () => { setWinRect(null); setWinState((st) => withSize(st, winKind, null)); };
    // One escRef per stack entry: pages under the top stay mounted (Voltar
    // finds them as they were), so each keeps its own request.
    const winRefs = useRef(new Map());
    const winRef = (k) => { if (!winRefs.current.has(k)) winRefs.current.set(k, { current: null }); return winRefs.current.get(k); };
    useEffect(() => {
        const keys = new Set(win.map((e) => e.key));
        for (const k of [...winRefs.current.keys()]) if (!keys.has(k)) winRefs.current.delete(k);
    }, [win]);
    // Levels leaving through their own guards (nav.js createLeaving), top
    // first: ⧉ Destacar em janela (Rodada F5, owner 2026-10-16: every page),
    // the (x) over several pages, what a toast or a detached window asks for
    // while a page is open. A "Continuar" anywhere drops it.
    const askLevel = useRef(null);
    // The page on top as its Salvar last retitled it: { key, props } (replaceTop).
    const retitled = useRef(null);
    const [winLeaving] = useState(() => createLeaving((key) => askLevel.current?.(key)));
    // What a page's guard calls once leaving is allowed: pop (or close, at
    // the first level); all = the (x), the whole stack.
    const leaveTop = useCallback((all = false) => setWin((s) => (all || s.length <= 1 ? [] : winPop(s))), []);
    // Esc, the scrim, the Voltar chip and the (x) all go through the top
    // page's request; a page that registered none just leaves.
    const winEsc = useCallback((mode = "esc") => {
        const t = winTopOf(winStateRef.current);
        if (!t) return;
        // The pages under the top one may hold changes too: each is asked.
        if (mode === "all" && winStateRef.current.length > 1) { winLeaving.start(winStateRef.current.map((e) => e.key)); return; }
        winLeaving.drop();
        const fn = winRefs.current.get(t.key)?.current;
        if (fn) fn(mode); else leaveTop(mode === "all");
    }, [leaveTop, winLeaving]);
    // Something that needs the console, or another page in the window's
    // place, asked while pages are open: they leave first, then `run` —
    // never setWin over a draft (DEZ-174).
    const leaveWin = useCallback((run) => winLeaving.start(winStateRef.current.map((e) => e.key), { run }), [winLeaving]);
    const setEnv = useCallback((v) => { setWin([]); setEnvState(typeof v === "function" ? v(env) : v); }, [env]);
    // Configurações: a window over whatever is on screen (the console or a
    // view), with its section (and Aparência's tab); ?config=<section> opens
    // it at launch. Old ids still work (resolveSection).
    const [cfgAt, setCfgAt] = useState(() => {
        try {
            const s = new URLSearchParams(window.location.search).get("config");
            return s ? resolveSection(s) : null;
        } catch { return null; }
    });
    const cfg = cfgAt?.id || null;
    const setCfg = useCallback((id, tab) => setCfgAt(id ? resolveSection(tab ? `${id}/${tab}` : id) : null), []);
    // The section only lives while the window holds the Configurações page.
    useEffect(() => { if (!win.some((e) => e.page === "config")) setCfgAt(null); }, [win]);
    // The background library (library/BackgroundLibrary.jsx): one window
    // that every background or theme picker opens and awaits.
    const [libReq, setLibReq] = useState(null);
    const pickFromLibrary = useCallback((opts = {}) => new Promise((resolve) => {
        setLibReq((prev) => { prev?.resolve(null); return { ...opts, resolve }; });
    }), []);
    const closeLibrary = useCallback((result = null) => setLibReq((prev) => { prev?.resolve(result); return null; }), []);
    // Esc asks the library first: it clears its marks before it closes (multiSelect.js).
    const libEsc = useRef(null);
    // "Excluir…" asks first (ConfirmDialog.jsx): one question at a time.
    const [confirmReq, setConfirmReq] = useState(null);
    // A text question from a panel's + menu (PromptDialog): the text, or null.
    const [ask, setAsk] = useState(null);
    const askText = useCallback((spec) => new Promise((resolve) => setAsk({ ...spec, resolve })), []);
    const answerAsk = useCallback((value) => setAsk((prev) => { prev?.resolve(value ?? null); return null; }), []);
    // Ajuda › Relatar um problema (ReportDialog): open or not.
    const [reporting, setReporting] = useState(false);
    // Bíblias neste computador (BibleSetupDialog; owner 2026-10-27): asked
    // once by itself, on a computer never asked with no edition installed;
    // the downloads it starts are the main process's (electron/bibleSetup.cjs).
    const bibleSetup = useBibleSetup({ say: c.say });
    const [bibleAsk, setBibleAsk] = useState(false);
    const bibleAsked = useRef(false);
    useEffect(() => {
        if (bibleAsked.current || !setupAsks(bibleSetup.state)) return;
        bibleAsked.current = true;
        setBibleAsk("first");
    }, [bibleSetup.state]);
    // Importar músicas (ImportSongsDialog): { files, busy } while it is open.
    const [importReq, setImportReq] = useState(null);
    // The KERYX package (PackageDialogs.jsx): Exportar… and Abrir pacote do
    // KERYX…; a .keryx picked for Importar músicas opens there instead.
    const pkg = usePackageHost(c.say);
    const openPackage = pkg.value.openPackage;
    const openImport = useCallback((files) => {
        const list = [...files];
        const box = list.find((f) => PACKAGE_FILE.test(f.name));
        if (box) { setImportReq(null); openPackage(box); } else setImportReq({ files: list, busy: false });
    }, [openPackage]);
    const closeImport = useCallback(() => setImportReq((r) => (r?.busy ? r : null)), []);
    // With { subject, body }: Configurações' queue tried the e-mail and no program opened.
    const openReport = useCallback((mail) => setReporting(mail?.subject ? mail : true), []);
    const askConfirm = useCallback((opts) => new Promise((resolve) => setConfirmReq((prev) => { prev?.resolve(false); return { ...opts, resolve }; })), []);
    const answerConfirm = useCallback((yes) => {
        // "Continuar" to an unsaved guard: what was leaving stays here.
        if (!yes) winLeaving.drop();
        setConfirmReq((prev) => { prev?.resolve(yes === "save" ? "save" : Boolean(yes)); return null; });
    }, [winLeaving]);
    // The right-click menu open now (ContextMenu.jsx), first in the Esc order.
    const [ctxMenu, setCtxMenu] = useState(null);
    // Opened and closed from the keyboard, its row takes the focus back (DEZ-216).
    useFocusReturn(Boolean(ctxMenu));
    const openMenu = useCallback((e, spec) => { e.preventDefault(); e.stopPropagation(); setCtxMenu(menuRequest(e, spec)); }, []);
    const closeMenu = useCallback(() => setCtxMenu(null), []);
    const openSettings = useCallback((section = "telas") => {
        setOpen(null);
        setCfg(section);
        setWin((s) => (winTopOf(s)?.page === "config" ? s : openStack({ page: "config" })));
    }, [setCfg]);
    const openSong = useCallback((id, more = {}) => {
        const song = more.sync && data.songs.find((entry) => entry.id === id);
        const media = song?.audio_url && data.media.find((entry) => entry.file_url === song.audio_url && (entry.type === "video" || entry.type === "audio"));
        setOpen(null);
        setWin(openStack(media ? { page: "mediaedit", props: { id: media.id, song: id } } : { page: "song", props: { id, ...more } }));
    }, [data.songs, data.media]);
    const openMedia = useCallback((intent = null) => { setOpen(null); setWin(openStack({ page: "media", props: intent ? { intent } : {} })); }, []);
    // Editar vídeo (owner 2026-12-07): a video or an audio of the Mídia, its one window.
    const openMediaEdit = useCallback((id) => { setOpen(null); setWin(openStack({ page: "mediaedit", props: { id } })); }, []);
    // In a browser (the preview) opening the same address again would reload the
    // panel's window, which says it closed: an open one only comes forward.
    const panelWins = useRef({});
    const openPanelWindow = useCallback((id) => {
        const there = panelWins.current[id];
        if (there && !there.closed && !window.keryxDesktop?.janela) { try { there.focus(); } catch { /* another window may refuse focus */ } return true; }
        const w = window.open(`${window.location.origin}/Janela?${panelQuery(id)}`, panelWindowName(id), PANEL_WINDOW_FEATURES);
        if (w) { panelWins.current[id] = w; try { w.focus(); } catch { /* another window may refuse focus */ } return true; }
        // The desktop (its main relays the windows: keryxDesktop.janela; the
        // preview bridge has none) answers an open panel's window by bringing it forward.
        if (!window.keryxDesktop?.janela) c.say("O navegador bloqueou a janela: permita pop-ups para destacar o painel.");
        return Boolean(window.keryxDesktop?.janela);
    }, [c]);
    // addTo: "setlist" when Novo aviso came from the Setlist's + (WinPages addNoticeTo).
    const openNotice = useCallback((id, addTo = null) => { setOpen(null); setWin(openStack({ page: "notice", props: { id: id || "new", ...(addTo ? { addTo } : {}) } })); }, []);
    // The Editor de temas e telas: every openEditor call lands in the
    // window — with `from` (the title of the page it came from) it pushes
    // a level IN the window on screen ("← Temas", "← Telas e saídas"), and
    // without one it opens as a window of its own. "Destacar em janela"
    // goes back through openEditor with detached: true. Each screen owns
    // its design (2026-10-13), so the Editor opens on a screen, never a
    // catalog layout.
    const openScreen = useCallback((path) => {
        const r = openEditor({ screen: path || "/Projection", from: "Telas e saídas" });
        if (r?.error) c.say(r.error);
    }, [c]);
    useEffect(() => setEditorHost(({ theme, screen, from }) => {
        const spec = theme ? { page: "theme", props: { id: theme } } : { page: "screen", props: { path: screen || "/Projection" } };
        setOpen(null);
        closeLibrary(null);
        if (from) setWin((s) => (s.length ? winPush(s, spec, from) : openStack(spec)));
        else leaveWin(() => setWin(openStack(spec)));
        return true;
    }), [closeLibrary, leaveWin]);
    // The Escola bíblica sends through the KERYX environment's Prévia.
    const openSchool = useCallback(() => { setOpen(null); setEnvState("culto"); setWin(openStack({ page: "school" })); }, []);
    const openReports = useCallback(() => { setOpen(null); setWin(openStack({ page: "reports" })); }, []);
    const [plannerFocus, setPlannerFocus] = useState(null);
    const [open, setOpen] = useState(null);
    // Pronto para o culto opened by itself (below), until it closes.
    const [readyAuto, setReadyAuto] = useState(false);
    useEffect(() => { if (open !== "pronto") setReadyAuto(false); }, [open]);
    const readyByItself = readyAuto && open === "pronto";
    // A popover or menu opened from the keyboard gives the focus back to
    // what opened it; opened with the mouse, to nothing (Menu.jsx; C-14).
    // One that opened by itself never had it, so it touches none.
    useFocusReturn(Boolean(open) && !readyByItself);
    // "Selecionar vários" in the Biblioteca (its button is the header's; the
    // selection itself is Library.jsx's, useMultiSelect).
    const [libPicking, setLibPicking] = useState(false);
    // The header slot the Biblioteca's + is drawn into (Library, a portal; I2 = A).
    const [libAddSlot, setLibAddSlot] = useState(null);
    const [setlistPicking, setSetlistPicking] = useState(false);
    const [libTab, setLibTab] = useState("letras");
    // The tab in front of the panel beside the Prévia (its tabs: layout.tabs);
    // the old /Communication link (?lib=avisos) opens it on Avisos.
    const [panelTab, setPanelTab] = useState(() => {
        try { return new URLSearchParams(window.location.search).get("lib") === "avisos" ? "avisos" : "notas"; } catch { return "notas"; }
    });
    // Procurar a letra… from a pedido (the Pedidos tab): the search opens with its song.
    const [lyricsQ, setLyricsQ] = useState("");
    useEffect(() => { if (open !== "lyrics") setLyricsQ(""); }, [open]);
    const [drawer, setDrawer] = useState(false);
    // Ver › Editar layout: moving the columns and stacked cards (arrange.js).
    // A window page (the planner, an editor, ...) covers the grid: editing ends.
    const [editing, setEditing] = useState(false);
    const togglePanelEditing = () => { setOpen(null); setEditing((value) => !value); };
    // The layout: sizes, collapsed cards and the arrangement are this
    // computer's (localStorage, per profile); which modules show and the
    // density are the church's preferences, in the database (usePrefs), so
    // they ride backups and another computer.
    const [localLayout, setLayoutState] = useState(() => loadLayout(""));
    // The operator's own layout has loaded (auth.me): the panels in a window
    // of their own open only then (Painéis em janela).
    const [layoutReady, setLayoutReady] = useState(false);
    const prefs = usePrefs();
    useMigratePrefs();
    // The sync (Configurações › Sincronização): the songs that look repeated,
    // only on a computer that syncs. Only the folder is read here, so the
    // poll's answers never re-render the console; the top bar's cloud reads
    // the rest itself (SyncCloud in TopBar.jsx). After an entry with the
    // Google account, one toast says how many songs came and went (G1 = A).
    const syncing = useSyncStatusSelect(syncsHere);
    const dupIds = useMemo(() => (syncing
        ? new Set(duplicateSongs(data.songs, prefs.song_duplicates_kept).flatMap((g) => g.songs.map((s) => s.id)))
        : null), [syncing, data.songs, prefs.song_duplicates_kept]);
    useSyncJoinNote(c.say, data.songs.length);
    const layout = useMemo(() => ({ ...localLayout, density: prefs.console_density, hidden: hiddenMap(prefs.console_hidden_modules) }),
        [localLayout, prefs.console_density, prefs.console_hidden_modules]);
    const [log, setLog] = useState({});
    const [bibleRequest, setBibleRequest] = useState(null);
    const [tries, setTries] = useState(1);
    // The width tier of the console's grid (src/lib/console/layout.js): wide,
    // medium or narrow. Measured on .main, so banners and the window frame
    // count, not the window.
    const mainRef = useRef(null);
    // The grid's size too: the dock (Editar painéis) fits the culto
    // environment's modules into it.
    const [mainSize, setMainSize] = useState(() => ({ w: window.innerWidth - 12, h: window.innerHeight - 64 }));
    const tier = tierFor(mainSize.w);

    useEffect(() => {
        keryx.auth.me().then((u) => { const p = u?.email || u?.full_name || ""; setProfile(p); setLayoutState(loadLayout(p)); }).catch(() => {}).finally(() => setLayoutReady(true));
    }, []);
    useEffect(() => {
        const el = mainRef.current;
        if (!el) return undefined;
        const measure = (w, h) => setMainSize((s) => (Math.abs(s.w - w) < 1 && Math.abs(s.h - h) < 1 ? s : { w, h }));
        measure(el.clientWidth, el.clientHeight);
        if (typeof ResizeObserver === "undefined") return undefined;
        const ro = new ResizeObserver(([entry]) => measure(entry.contentRect.width, entry.contentRect.height));
        ro.observe(el);
        return () => ro.disconnect();
    }, []);
    const say = c.say;
    const setLayout = useCallback((next) => {
        setLayoutState(next);
        saveLayout(profile, next);
        const patch = {};
        if (next.density !== prefs.console_density) patch.console_density = next.density;
        const hidden = hiddenList(next.hidden);
        if (hidden.join() !== hiddenList(hiddenMap(prefs.console_hidden_modules)).join()) patch.console_hidden_modules = hidden;
        if (Object.keys(patch).length) updateUser(patch).catch(() => say("Não foi possível salvar os painéis."));
    }, [profile, prefs.console_density, prefs.console_hidden_modules, say]);
    // Everything back to the console's own (the density too; every module on
    // screen), but the named arrangements stay and the church's old hidden
    // modules are not rewritten.
    // One culto arrangement per width tier (switchTier): a new tier brings
    // its own back, the one on screen is kept for when the screen grows again.
    useEffect(() => {
        // A locked culto keeps its lock on the tier that comes in (Rodada P4-1).
        const next = switchTier(layout, tier, (t) => fromArrangement(layout.trayFromChurch === false ? { ...layout, hidden: {} } : layout, { ...dockOpts, tier: t }));
        if (next !== layout) setLayout(next);
    }, [tier, layout.dockTier]); // eslint-disable-line react-hooks/exhaustive-deps
    // What the Biblioteca's songs show under their title (the header's (+)).
    const songLine = { artist: layout.libShowArtist, key: layout.libShowKey, length: layout.libShowLength };
    // The Biblioteca in folders (Rodada R, R4b = B: each tab its own mode;
    // libraryFolders.js), the search row's folder button and the eye's item.
    const setLibGroup = (tab, on) => { const { [tab]: _was, ...rest } = layout.libGroup || {}; setLayout({ ...layout, libGroup: on ? { ...rest, [tab]: true } : rest }); };
    const libFolders = {
        group: layout.libGroup, open: layout.libFoldersOpen, categories: prefs.media_categories, onGroup: setLibGroup,
        onOpen: (tab, key, on) => setLayout({ ...layout, libFoldersOpen: { ...layout.libFoldersOpen, [tab]: { ...layout.libFoldersOpen?.[tab], [key]: on } } }),
    };
    // One click that replaces panels arranged by hand has Desfazer in its
    // toast (layoutUndo.js, DEZ-367) — never Ctrl+Z's `undo`, which is the air's.
    const replaceLayout = (next, words, undoable = true) => {
        const back = undoable ? layoutUndo(layout, next) : null;
        setLayout(next);
        c.say(words, back ? { label: "Desfazer", run: () => { const now = dockNow.current; now.setLayout(back(now.layout)); } } : null);
    };
    const restoreLayout = () => replaceLayout({ ...DEFAULT_LAYOUT, hidden: layout.hidden, trayFromChurch: false, dockPresets: layout.dockPresets || [] }, "Painéis restaurados.");
    // The trimmable tab rows (panelTabs.js): what each shows, the (+) list.
    const tabLists = layout.tabs || DEFAULT_TABS;
    const setTabList = (row, list) => setLayout({ ...layout, tabs: { ...tabLists, [row]: list } });
    const toggleTabIn = (row, id) => {
        const next = toggleTab(row, tabLists[row], id);
        if (next.length === tabLists[row].length && next.every((x, i) => x === tabLists[row][i])) { c.say("Pelo menos uma aba fica à vista."); return; }
        setTabList(row, next);
    };
    const libTabNow = activeTab("lib", tabLists.lib, libTab);
    const panelTabNow = activeTab("panel", tabLists.panel, panelTab);

    // The Setlist every console shows (owner 2026-10-29, U1–U5 = A;
    // consoleSetlist.js): the church's active culto, else the shared Setlist.
    // No computer chooses its own culto any more.
    const active = useActiveService(c.say, askConfirm);
    const { services, view, items, loaded: rundownLoaded } = useRundown(active.activeId, data);
    useWantedPages(c.prev, items);
    const service = view.service;
    const serviceId = service?.id || null;
    useActiveServiceNews(active.activeId, services, c.say);
    // Two computers that made the shared Setlist before they synced: what the
    // newer rows hold goes into the oldest (joinSetlists.js), and so does
    // what another computer still adds to them until it hears of it.
    const joinSetlists = useRef(null);
    joinSetlists.current ||= createSetlistJoiner(keryx.entities);
    useEffect(() => {
        const plan = mergePlan(services);
        if (!plan) return undefined;
        const join = () => { joinSetlists.current().catch(() => {}); };
        const late = (change) => { if (plan.drop.includes(change?.data?.serviceId)) join(); };
        join();
        const offs = [keryx.entities.ServiceItem.subscribe(late), keryx.entities.ServiceMessage.subscribe(late)];
        return () => offs.forEach((off) => off());
    }, [services]);
    useEffect(() => { if (serviceId) setLog(loadLog(serviceId)); }, [serviceId]);
    // KERYX opens, or the culto changes, hours after the last thing sent: the
    // Pastor's "Culto há" and "Próximos" are not last week's (liveSession.js).
    // In the modo treino that ends the copy's: leaving, the church's own.
    const liveIsHere = Boolean(c.live);
    useEffect(() => { if (liveIsHere && sessionStale(keryx.live.current(), keryx.live.now())) keryx.live.call("session.end").catch(() => {}); }, [serviceId, liveIsHere, c.training]);
    // Papel de parede (owner's decisions 2026-10-12/14, src/lib/console/defaultFundo.js):
    // the service's background, else the church's ("Qualquer outro culto").
    // The live state keeps it (background.default) so Esc puts it back, whoever sends;
    // and when it changes (KERYX opens, a service is chosen, the church edits
    // it) with nothing on air (under Tela preta too) it goes on the Fundo now —
    // never past Travar telas or the padlock (fundoGoesOnNow).
    // The theme in use (owner's review 2026-10-14): choosing a culto with a
    // theme of its own (Service.theme_id, Planejar o culto or "Usar neste
    // culto") makes that one the theme in use, and so does changing it; a
    // culto with none leaves the one the operator clicked (themeInUseSeed) —
    // it used to fall back to the default when the services loaded, and the
    // song went out over the Fundo do culto. The culto KERYX opens on is not
    // a choice: the theme last clicked on this computer stays (owner
    // 2026-10-14, "the last click wins").
    const cultoTheme = serviceTheme(service);
    const openingCulto = useRef(undefined);
    useEffect(() => {
        if (!serviceId) return;
        const reopening = openingCulto.current === undefined;
        if (reopening) openingCulto.current = serviceId;
        const seed = themeInUseSeed(cultoTheme, { reopening, inUse: c.themeId });
        if (seed !== undefined) c.setThemeId(seed);
    }, [serviceId, cultoTheme]); // eslint-disable-line react-hooks/exhaustive-deps
    const churchRow = useUser();
    // The papel de parede with its own look from the library (dim, blur, fit,
    // position): the settings load after the console, so the look is part of
    // the key — when they arrive or change, Esc's copy follows (0.2.18: Esc
    // used to bring it back at the renderer's 45 % fallback).
    // One whose file is not here gives way: the church's, then the Tela ociosa.
    const lookIds = useMemo(() => ({ bible: churchRow?.bible_theme_id, text: churchRow?.text_theme_id, tool: churchRow?.timer_theme_id }), [churchRow?.bible_theme_id, churchRow?.text_theme_id, churchRow?.timer_theme_id]);
    const cultoFiles = useCultoLooks({ items, service, user: churchRow, ids: lookIds, themeId: c.themeId, library: data });
    const fundoPadrao = useMemo(() => withBackgroundDefaults("background.set", defaultFundoArgs(defaultFundo({ service, user: churchRow, gone: cultoFiles.gone })), c.bgPrefs), [service, churchRow, c.bgPrefs, cultoFiles]);
    const padraoKey = JSON.stringify(fundoPadrao);
    const padraoGiven = useRef(null);
    // One the sync is still bringing: the one before stays meanwhile, when
    // there is one the screens can draw (fundoWaits).
    const padraoWaits = fundoWaits(c.live, { service, user: churchRow, ...cultoFiles });
    const liveReady = Boolean(c.live);
    // One found gone while something was on air, or the telas travadas, goes as soon as it can.
    const fundoIsGone = fundoGone(c.live, cultoFiles.gone);
    // The first one waits for the culto, the profile and the settings to be
    // read, or the church's went up before the culto's (DEZ-357).
    const padraoRead = rundownLoaded && userRead() && c.bgPrefsAsked;
    useEffect(() => {
        if (!liveReady || padraoWaits || (!padraoGiven.current && !padraoRead)) return;
        if (!padraoGiven.current) {
            // This window's page already ran: it opened again, not KERYX.
            let again = false;
            try { again = sessionStorage.getItem(FUNDO_KEY) === "1"; sessionStorage.setItem(FUNDO_KEY, "1"); } catch { /* as when KERYX opens */ }
            padraoGiven.current = padraoAtOpen(keryx.live.current() || c.live, fundoPadrao, again);
        }
        // In the modo treino it goes to the practice; leaving, one chosen
        // meanwhile goes to the church's screens too (DEZ-011).
        const { was, given } = givenTo(padraoGiven.current, padraoKey, c.training);
        padraoGiven.current = given;
        if (was === padraoKey && !fundoIsGone) return;
        c.liveOp("background.default", { background: fundoPadrao }).catch(() => {});
        const now = fundoOpNow(keryx.live.current() || c.live, fundoPadrao, cultoFiles.gone);
        if (now) c.liveOp(...now).catch(() => {});
    }, [liveReady, padraoRead, padraoKey, padraoWaits, fundoIsGone, c.training]); // eslint-disable-line react-hooks/exhaustive-deps
    // This page opened again in the middle of a training (a crash, a reload):
    // the air is the church's again, the practised item still in the Prévia.
    // It asks as soon as the air is read, and no key sends before the answer
    // (onKey below); leaving the training empties the Prévia (DEZ-358).
    useEffect(() => {
        if (!liveReady || !c.lostTraining) return;
        askConfirm(LOST_TRAINING).then((leave) => {
            if (!leave && c.startTraining()) return;
            c.stopTraining();
            c.setPrev(null);
        });
    }, [liveReady, Boolean(c.lostTraining)]); // eslint-disable-line react-hooks/exhaustive-deps
    const { displays: monitors, outputs, network, seen, forgetOutput, refresh: refreshOutputs, netScreens, showOnScreen } = useOutputs();
    // Outputs: the projector window missing its display, or closed, is the warning.
    const projector = outputs.find((o) => o.key === "/Projection");
    // Where the sound comes out: the sound engine on the desktop, always
    // (electron/soundEngine.cjs); the browser preview has none, and its
    // Projeção tab plays the sound as the projector did before.
    const soundOut = keryx.isPreview ? Boolean(projector?.open) : true;
    const [soundStopped, restartSound] = useSoundStopped(c.say);
    // Identificar telas (owner 2026-11-09, one for all: the Saídas popover,
    // Verificar and Configurações): every monitor its number and the
    // outputs on it, as the console calls them (identifyPlan, outputs.cjs).
    const identifyScreens = () => {
        if (keryx.isPreview) { c.say("Na prévia as telas não se identificam: só no aplicativo."); return; }
        const names = Object.fromEntries(outputs.map((o) => [o.key, o.label]));
        Promise.resolve(window.keryxDesktop?.displays.identify(names)).then((res) => {
            if (res?.error) c.say(res.error.message);
        }).catch(() => c.say("Não foi possível mostrar os números nas telas."));
    };

    // The live state says where the service is; the Prévia says what is next in hand.
    // The session's item, and whether the screens still show it (after Esc it
    // is only the last one sent: "último" in the Setlist, never red; C-08).
    const airItemId = c.cur?.session?.itemId || null;
    const airNow = itemOnAir(c.cur, items);
    const prevItemId = c.prev?.args?.ref?.serviceItemId || null;
    // Item anterior / Próximo item: around the item on air, also once it left
    // the list (kept: useSetlistPlace.js, DEZ-268).
    const kept = useSetlistPlace(serviceId, items, c.cur?.session);
    const stepNb = useMemo(() => neighbours(kept, airItemId), [kept, airItemId]);
    // Sections (Pré-culto, Culto…) are headers and disabled items are
    // skipped: never prepared, never next (neighbours; the phone's "Próximo" too).
    const playable = useMemo(() => playableItems(items), [items]);
    const nextItem = stepNb.next;
    const showForecast = useShowForecast();
    const setPlan = useMemo(() => plan(service, items, showForecast), [service, items, showForecast]);

    // A rundown item as a stage: the row it points at, with the item's id in ref.
    // The library's rows, decorated with missing/syncing, so a Setlist item
    // whose file is gone is refused like the Biblioteca's (FLOW-003), and a
    // song goes without the playback that is not here (songStage.js).
    const buildStage = useBuildStage({ serviceId, loaded: data.loaded, themes: data.themes, fitFor: c.fitFor, songs: data.songs, media: data.media, pieces: data.pieces, materialMedia: data.materialMedia });

    // A song saved in the editor: the Prévia and the screens take its new
    // slides at once (the split chosen there, everywhere), each where it was.
    const songSaved = useCallback(async (row) => {
        if (!row?.id) return;
        // Its file's cut, saved with it (withCutOf); then what is in hand and
        // on air by now.
        const held = mediaOfFile(data.media, row.audio_url);
        const media = withCutOf(data.media, held && await keryx.entities.Media.get(held.id).catch(() => null));
        // Its playback may still not be here (songStage.js).
        row = withFileState(row, data.songs, media);
        const { prev, live } = c.inHand();
        // Each with the version of the playback it plays (mediaPreview.js).
        if (prev?.id === `song:${row.id}` && !prev.airSlide) c.setPrev(songSavedPreview(prev, row, { media, themes: data.themes }));
        const on = live?.content;
        if (on?.kind !== "lyrics" || on.ref?.songId !== row.id) return;
        if (live.locked) { c.say("Telas travadas · a música no ar muda quando for enviada de novo."); return; }
        const s = songSavedOnAir(live, row, { media, themes: data.themes });
        // Its Fim too (owner 2026-11-12): marked, moved or taken off while the
        // song is on air, the watcher (songEnd.js) follows at once.
        // The slide on screen stays the same words, wherever the edit moved
        // them (FUNC-001); in the introduction nothing moves.
        const index = on.intro ? undefined : slideOnAirAfterEdit(on.slides, on.index, s.args.slides);
        try { await c.callOp("content.update", { slides: s.args.slides, stage: s.args.stage, follow: s.args.follow ?? null, ends: s.args.ends ?? null, starts: s.args.starts ?? null, ...(index !== undefined ? { index } : {}) }); } catch { return; /* callOp said why */ }
        // A slide of it waiting in the Prévia stays on the same words too
        // (never over an item prepared meanwhile).
        if (prev?.airSlide && prev.id === `song:${row.id}` && c.inHand().prev === prev) c.setPrev({ ...prev, slides: s.args.slides, index: slideOnAirAfterEdit(prev.slides, prev.index, s.args.slides) });
    }, [c, data.media, data.songs, data.themes]);
    // A material of the Escola saved while it is on air: the same, on the
    // question it was, with what was revealed (materialSave.js); the Prévia,
    // where the editor just put it, waits on that question too.
    const materialSaved = async (row, restyled) => {
        const { prev, live } = c.inHand();
        const change = materialSavedOnAir(live, row, { stamp: c.stamp, restyled });
        if (!change) return;
        if (prev?.id === `material:${row.id}`) c.setPrev({ ...prev, index: change.index });
        if (live.locked) { c.say("Telas travadas · o material no ar muda quando for enviado de novo."); return; }
        try { await c.liveOps(change.ops); } catch { /* liveOps said why */ }
    };

    // After a click prepares or sends, the focus leaves what the mouse
    // pressed, so Enter and the arrows are the console's again; never after
    // the keyboard (focusHandoff.js; owner 2026-11-30, the audit's card).
    const inputAt = useRef({ pointerAt: 0, keyAt: 0 });
    useEffect(() => {
        const pointer = () => { inputAt.current.pointerAt = performance.now(); };
        const key = () => { inputAt.current.keyAt = performance.now(); };
        window.addEventListener("pointerdown", pointer, true);
        window.addEventListener("keydown", key, true);
        return () => { window.removeEventListener("pointerdown", pointer, true); window.removeEventListener("keydown", key, true); };
    }, []);
    const handoffToLiveKeys = useCallback(() => {
        const active = document.activeElement;
        if (!active || active === document.body || !document.querySelector(".console")?.contains(active)) return;
        if (mayHandOffFocus({ ...inputAt.current, now: performance.now(), kind: focusKind(active) })) active.blur?.();
    }, []);

    const prepareItem = useCallback(async (item, index) => {
        try { c.setPrev(await buildStage(item, index)); handoffToLiveKeys(); } catch (err) { c.say(err?.message || "Não foi possível abrir o item."); }
    }, [buildStage, c, handoffToLiveKeys]);

    // Sending records when the item went on air (for the timeline), in live mode only.
    // With no stage given: the Bible selection in the Bible environment, else the Prévia.
    // opts ({ keepPrev, why, asked }, useConsole's send): keepPrev, the
    // controle remoto, the footer and the Autoplay; asked, the ticket of a
    // send that had something to read first (c.ask). The same item asked for
    // again while it is going is one send (onePerStage).
    const [oneSend] = useState(onePerStage);
    const deliver = useCallback(async (given, opts) => {
        const stage = given || (env === "biblia" && bibleStageRef.current) || undefined;
        if (!stage && env === "biblia") { c.say(bibleApiRef.current?.why || "Selecione versículos ou digite a referência."); return; }
        // The projector is the main output: sending live (re)opens it if the
        // window is closed, without taking the keyboard from the console. The
        // outputs poll can be seconds old, so ask now (beside the send, which
        // never waits for it).
        // (The browser preview opens outputs as tabs only when asked, from
        // Saídas: a send must not take the tab away from the console.)
        // In training nothing reaches a screen: no window opens for it.
        const displays = window.keryxDesktop?.displays;
        if (!c.locked && !c.training && projector && displays && !keryx.isPreview) {
            displays.list().then((r) => {
                const p = r?.data?.outputs?.find((o) => o.key === "/Projection") || projector;
                if (!p.open) return displays.open("/Projection");
                return null;
            }).catch(() => {});
        }
        const sent = stage || c.prev;
        const went = await c.send(stage, { ...opts, serviceId });
        if (!went) return false;
        // A send from the console's own hand (not the phone's, keepPrev).
        if (!opts?.keepPrev) handoffToLiveKeys();
        // What is practised never counts: no Histórico, no times of the culto.
        if (c.training) return true;
        // A song on air counts for Histórico, Estatísticas and the CCLI report:
        // one SongHistory row, never a write on the Song (songCounters.test.mjs).
        if (sent?.kind === "lyrics" && String(sent.id || "").startsWith("song:") && !sent.airSlide) {
            const songId = sent.id.slice(5);
            const song = data.songs.find((x) => x.id === songId);
            keryx.entities.SongHistory.create({ song_id: songId, song_title: sent.title, song_artist: song?.artist || "", played_at: new Date().toISOString(), ...(service ? { service_id: service.id, service_title: service.title } : {}) }).catch(() => {});
        }
        // The item sent, never the one waiting in the Prévia.
        const itemId = sent?.args?.ref?.serviceItemId;
        if (!itemId || !serviceId) return true;
        const now = Date.now();
        setLog((prev) => {
            const next = { ...prev };
            for (const [id, entry] of Object.entries(next)) if (!entry.end && id !== itemId) next[id] = { ...entry, end: now };
            next[itemId] = { start: now, end: null };
            try { localStorage.setItem(LOG_KEY(serviceId), JSON.stringify(next)); } catch { /* not remembered */ }
            return next;
        });
        return true;
    }, [c, serviceId, env, projector, data.songs, service, handoffToLiveKeys]);
    const sendStage = useCallback(async (given, opts) => {
        if (given?.versions) { given = await chooseSongVersion(given); if (!given) return false; }
        return oneSend(given || (env === "biblia" && bibleStageRef.current) || c.prev, () => deliver(given, opts));
    }, [oneSend, deliver, env, c.prev]);
    // Straight to the screens: the Prévia keeps the item prepared next (a
    // double click's first click prepared this one, and the send clears it).
    const goItem = useCallback(async (item, index) => {
        const asked = c.ask();
        try { await sendStage(await buildStage(item, index), { asked }); } catch (err) { c.say(err?.message || "Não foi possível abrir o item."); }
    }, [buildStage, c, sendStage]);

    // Voltar ao anterior's first row: back on air at once (airBack.js).
    const goBack = async (row) => {
        const stage = backStage(row, c.live, data, keryx.live.now());
        if (stage) { sendStage(stage); return; }
        if (c.locked) { c.say(LOCKED_SAY); return; }
        try { await c.liveOps(row.ops); } catch { /* liveOps said why */ }
    };

    // The Setlist's footer (Rodada Q, Q1): Item anterior / Próximo item send
    // as the autoplay does, the operator's Prévia untouched.
    const stepSetlist = useCallback(async (item) => {
        const asked = c.ask();
        try {
            const stage = await buildStage(item, items.indexOf(item));
            let why = null;
            const went = await sendStage(stage, { keepPrev: true, asked, why: (b) => { why = b; } });
            if (!went && why) c.say(why.status === 423 ? AUTOPLAY_SAY.locked : why.message);
        } catch (err) { c.say(err?.message || "Não foi possível abrir o item."); }
    }, [buildStage, sendStage, items, c]);

    // Setlist automática (Rodada N2, useSetlistAutoplay.js): with the culto's
    // switch on, the item on air that ends sends the next one (after the
    // pause, its countdown on the next row). Only this console runs it.
    const autoplay = useSetlistAutoplay({ c, service, items, kept, ready: data.loaded.songs && data.loaded.media, songs: data.songs, media: data.media, prefs, projectorOpen: soundOut, buildStage, sendStage });
    const endsAlone = useCallback((it) => itemEndsAlone(it, { songs: data.songs, media: data.media }), [data.songs, data.media]);

    // What changes the list and its rows (useSetlistWrites.js, shared with a
    // Setlist, Ferramentas or Biblioteca in a window of its own).
    // Exportar vídeo com a letra (Música › Letra no tempo; owner 2026-11-11).
    const exportVideo = useExportVideo({ themeInUse: c.themeId, say: c.say });
    const exporting = useExportWatch(c.say);
    const { ensureService, setAutoplay, setAutoplayGap, pickServiceFundo, saveOperatorNotes, addStageToSetlist, addMaterial, addSong, writeMessage, addRowToSetlist: addRowAt, insertRow, saidAdded, saveToCulto } = useSetlistWrites({ say: c.say, serviceId, service, services, items, pickFromLibrary, afterId: prevItemId });

    // A library row dropped on the Prévia prepares it, on the Programa sends
    // it. Several marked rows (Rodada O2, the mockup's words): only the first,
    // and only to the Prévia — a group is never sent blind.
    const dropStage = (s, where, n = 1) => {
        if (where === "air" && n <= 1) { sendStage(s); return; }
        c.setPrev(s);
        if (n > 1) c.say("Só o primeiro vai para a prévia.");
    };
    const projectorDown = Boolean(projector && projector.placement.missing);
    const [lastOkAt, setLastOkAt] = useState(null);
    useEffect(() => { if (projector && !projector.placement.missing) setLastOkAt(Date.now()); }, [projector]);
    useEffect(() => { if (!projectorDown) { setTries(1); return undefined; } const id = setInterval(() => setTries((t) => t + 1), 5000); return () => clearInterval(id); }, [projectorDown]);
    // Output health (src/lib/console/outputs.js): the status in the top bar,
    // the rows of Saídas, "em N telas" beside the Programa and the banner.
    // Of the church's screens, never the practice's (DEZ-300).
    const airWords = captionOf(realAir, "No ar").replace(/^No ar · /, "");
    // What each output receives, changed from here (Saídas, the Multiview,
    // the Prévia's fix; owner 2026-10-27), and the outputs whose rule leaves
    // out what is on air now: the Programa says "em 1 de 2 telas" (P2 = A).
    const outputRules = useOutputRules(c);
    const leaving = useMemo(() => outputsLeavingAir(realAir, outputRules.rows), [realAir, outputRules.rows]);
    const layoutRows = useLayoutRows();
    const screens = useMemo(() => pagesOfAir(realAir, outputRules.rows, layoutRows), [realAir, outputRules.rows, layoutRows]);
    const health = useMemo(() => outputHealth({ outputs, displays: monitors, seen, locked: c.locked, air: airWords, tries, leaving, screens }), [outputs, monitors, seen, c.locked, airWords, tries, leaving, screens]);
    // The open screens whose rule leaves the Aviso rápido out (DEZ-298): said
    // when one goes on air, from wherever it was sent (once: alertTeller), and
    // on its chip.
    const alertLeft = useMemo(() => alertLeftWords(outputsLeavingAlert(realAir, outputRules.rows, health.rows)), [realAir, outputRules.rows, health.rows]);
    const alertUnseen = useMemo(() => alertNowhere(realAir, outputRules.rows, health.rows), [realAir, outputRules.rows, health.rows]);
    const [tellAlert] = useState(alertTeller);
    const alertAt = realAir?.alert?.since || 0;
    useEffect(() => {
        const text = alertAt ? tellAlert.console(alertLeft, keryx.live.now() - airedAt(realAir.alert)) : "";
        if (text) c.say(text);
    }, [alertAt]); // eslint-disable-line react-hooks/exhaustive-deps
    // For a line that names them itself (a phone's; the box's under Tela
    // preta): the console's own toast goes, already said or not yet.
    const alertLeftInLine = () => {
        if (c.training) return "";
        if (alertLeft) c.unsay(`${alertLeft}.`);
        return tellAlert.inLine(alertLeft);
    };
    // Under the button that asked (a keyboard press has no pointer).
    const ruleMenu = (e, page, name) => {
        const r = e.currentTarget.getBoundingClientRect();
        openMenu({ preventDefault: () => e.preventDefault(), stopPropagation: () => e.stopPropagation(), clientX: r.left, clientY: r.bottom + 2 }, { title: `O que ${name} recebe`, items: outputRules.receivesItems(page) });
    };

    // Updates (electron/updater.cjs): with Atualizar automaticamente a version
    // found right after opening shows its popup by itself, once; later it only
    // rings the bell. "Atualizar agora" (menu, bell) opens it any time.
    // What it remembers outlives a reload of the page (launchMemory, DEZ-355);
    // the screens are the church's, whatever is being practised (realAir).
    const upd = useUpdates();
    const launch = useRef(null);
    if (!launch.current) { let store = null; try { store = window.sessionStorage; } catch { /* this page only */ } launch.current = launchMemory(store); }
    const screensOpen = outputs.some((o) => o.open) || network.some((n) => n.online);
    useEffect(() => { if (screensUsed(realAir, screensOpen)) launch.current.use(); }, [realAir, screensOpen]);
    const lastOpen = useRef(open);
    useEffect(() => {
        if (lastOpen.current === "update" && open !== "update") launch.current.dismiss(upd.update?.version);
        lastOpen.current = open;
    }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
    useEffect(() => {
        const opens = (busy) => shouldOpenOnLaunch({ update: upd.update, dismissed: launch.current.dismissed(), used: launch.current.used(), busy });
        if (open || winOpen || !opens(false)) return undefined;
        // Not while the operator types or has something going: it looks again,
        // until the first minutes are over.
        const look = () => { if (opens(busyNow.current() || copyingNow().length > 0 || exporting())) setOpen("update"); else if (!opens(false)) clearInterval(id); };
        const id = setInterval(look, 2000);
        look();
        return () => clearInterval(id);
    }, [upd.update, open, winOpen, exporting]);
    const updateNow = useCallback(() => {
        const u = upd.update;
        if (!hasUpdate(u)) return;
        if (u.status === "available" || u.status === "error") upd.call("updateDownload").catch((err) => c.say(err.message));
        setOpen("update");
    }, [upd.update, upd.call, c]); // eslint-disable-line react-hooks/exhaustive-deps
    // Opening the bell reads what is in it.
    const { unread: updUnread, call: updCall } = upd;
    useEffect(() => {
        if (open !== "notifs" || !updUnread) return undefined;
        const id = setTimeout(() => updCall("notificationsRead").catch(() => {}), 800);
        return () => clearTimeout(id);
    }, [open, updUnread, updCall]);
    // Novidades: once after an update (every version since), and from the
    // menu or the bell (every version up to this one).
    const [whatsNew, setWhatsNew] = useState(null);
    const sysRef = useRef(window.keryxDesktop?.system || null);
    useEffect(() => {
        sysRef.current?.call("whatsNew").then((res) => {
            const d = res?.data;
            if (!d) return;
            if (d.pending?.to) { setWhatsNew({ ...d.pending, seen: false }); setOpen((o) => o || "novidades"); }
            else setWhatsNew({ from: null, to: d.version, all: true, seen: true });
        }).catch(() => {});
    }, []);
    const openWhatsNew = useCallback(() => {
        setWhatsNew((w) => (w?.from && !w.seen ? w : { from: null, to: w?.to || null, all: true, seen: true }));
        setOpen("novidades");
    }, []);
    const whatsNewSeen = () => {
        if (whatsNew && !whatsNew.seen) sysRef.current?.call("whatsNewSeen").catch(() => {});
        setWhatsNew((w) => (w ? { from: null, to: w.to, all: true, seen: true } : w));
    };
    // Closing Novidades by Esc or the scrim counts as seen, as Entendi does (HEUR-013).
    const dismissPopover = () => { onPopoverDismiss(open, whatsNewSeen); setOpen(null); };
    const noteAction = (action) => {
        if (action === "update") updateNow();
        else if (action === "whatsnew") openWhatsNew();
        else if (action.startsWith("settings:")) openSettings(action.slice("settings:".length));
        // A pedido (painel:pedidos), a note from before 2026-12-26: its tab.
        else if (action.startsWith("painel:")) openTeam(action.slice("painel:".length));
        // A YouTube download (media:<id>): the Mídia, on that file.
        else if (action.startsWith("media:")) openMedia(`select:${action.slice("media:".length)}`);
    };
    const openOutput = (key) => window.keryxDesktop?.displays.open(key, true)
        .then((res) => { if (res?.error) c.say(res.error.message); })
        .catch((err) => c.say(err?.message || "Não foi possível abrir a saída.")).then(refreshOutputs);
    // Closed here on purpose: forgotten, so it is not reported as a problem.
    const closeOutput = (key) => window.keryxDesktop?.displays.close(key).then(() => forgetOutput(localId(key))).catch(() => {}).then(refreshOutputs);
    // Adicionar saída (the Saídas popover): back on the list with the same
    // screen, "Abrir ao iniciar" and Ajustes it had.
    // Saídas' Destino: where an output opens; the main process moves a window
    // that is open, and the popover reads the row again when it is done.
    const placeOutput = (key, target) => chooseDestination(window.keryxDesktop.displays, key, target)
        .then((res) => { if (res?.error) c.say(res.error.message); })
        .catch((err) => c.say(err?.message || "Não foi possível mudar a tela da saída."))
        .then(refreshOutputs);
    const restoreOutput = (key) => window.keryxDesktop?.displays.set(key, { removed: false }).catch((err) => c.say(err?.message || "Não foi possível adicionar a saída."));
    const removedOutputs = useMemo(() => outputs.filter((o) => o.removed), [outputs]);

    // ↑/↓ in the KERYX environment: the selection walks the slides of the
    // item in hand, as the Slides column shows it (the Prévia's own, even a
    // single slide, else the ones on air); Enter sends it.
    const selectSlide = useCallback((d) => {
        const p = c.prev;
        const air = c.cur?.content;
        if (handIsPrev(p) && !p.airSlide) { c.setPrev(stageAt(p, p.index + d)); return; }
        if (air && air.slides.length) {
            const from = p?.airSlide ? p.index : air.index;
            c.setPrev(stageAirSlide(air, Math.max(0, Math.min(air.slides.length - 1, from + d)), liveStageId(c.cur)));
        }
    }, [c]);

    // The planner, on the tab of the culto in hand (or a given one; "new"
    // creates one, in a tab of its own). Its tabs are for planning (Rodada
    // O, O9 = A): opening one never changes the console's culto — only its
    // "Usar no console" does.
    const openPlanner = useCallback(async (id, itemId = null) => {
        setOpen(null);
        let tab = id && id !== true ? id : null;
        if (id === "new") {
            try {
                const row = await keryx.entities.Service.create({ ...newServiceDefaults(getPrefs()), status: "DRAFT", service_type: "culto" });
                tab = row.id;
                c.say("Novo culto criado.");
            } catch (err) { c.say(err?.message || "Não foi possível criar o culto."); return; }
        }
        setPlannerFocus(itemId);
        setWin(openStack({ page: "planner", props: tab ? { serviceId: tab } : {} }));
    }, [c]);

    const openReference = (ref) => { setBibleRequest({ ...ref, at: Date.now() }); setOpen(null); setEnv("biblia"); };
    // A reference from the palette, without leaving the console, in the
    // version chosen in the Bíblia (readChapter: online when not installed,
    // an installed one when that fails; said so: `note`, biblePassage.js).
    // The controle remoto may ask for another edition. pairMs: how long the
    // 2ª versão is waited for (the phone, which gives up).
    const referenceVerses = async (ref, edition = null, { pairMs = 0 } = {}) => {
        const got = await readReference(ref, { wanted: edition || bibleVersionWanted(), second: getPrefs().bible_version_2, pairMs }, readChapter);
        if (got.note) c.say(got.note);
        return got;
    };
    // Its verses as a stage (one verse: its chapter from there, as in the
    // Bíblia), null when it cannot be read (said so). The palette puts it
    // in the Prévia, or on air with Ctrl+Enter (owner 2026-11-09, P5 = A).
    const referenceStage = async (ref) => {
        try {
            const { version, verses, pair } = await referenceVerses(ref);
            // What is on air by now: reading it may have taken seconds.
            const onAir = passageSeen(c.inHand().live, c.projPref);
            const look = lookDefaults(prefs).bible;
            const st = stageFromVerses({ verses, nums: referenceNums(ref), how: prefs.bible_verses_per_slide, version, book: ref.book, chapter: ref.chapter, onAir, pair, look, fit: c.fitFor("bible", pair ? look.pair || "side" : null) });
            if (!st) c.say(`${formatReference(ref)} não existe na ${version}.`);
            return st;
        } catch (err) { c.say(err?.message || "Não foi possível abrir a passagem."); return null; }
    };
    // Read from the internet it takes seconds: said while it is read, and
    // left out, said too, when something else took its place meanwhile
    // (createWanted; DEZ-021).
    const [wantReference] = useState(createWanted);
    const withReference = async (ref, to, then) => {
        const name = formatReference(ref);
        const asked = c.ask();
        const wanted = wantReference(c.inHand());
        const searching = `Buscando ${name}…`;
        const slow = setTimeout(() => c.say(searching), 400);
        const st = await referenceStage(ref);
        clearTimeout(slow);
        c.unsay(searching);
        if (!st) return;
        if (wanted.stands(c.inHand(), to) && (to === "prev" || c.mayGo(asked))) then(st, asked);
        else c.say(`${name} demorou e ficou de fora.`);
    };
    const prepareReference = (ref) => withReference(ref, "prev", (st) => c.setPrev(st));
    const sendReference = (ref) => withReference(ref, "air", (st, asked) => sendStage(st, { asked }));
    // Or as a passage at the end of the Setlist (never the whole chapter).
    // The verses already read -> { title } | null (no such verses); the
    // controle remoto's setlist.add goes through here too.
    // The passage takes the slot every door uses (Fase B); `end`: at the end
    // (the controle remoto). -> { title, at }
    const addPassage = async ({ ref, version, verses, pair, end = false }) => {
        const passage = referencePassage({ ref, version, verses, pair, prefs, fitFor: c.fitFor });
        if (!passage) return null;
        const row = await keryx.entities.BiblePassage.create(passage);
        const title = `${ref.book} ${ref.chapter}:${passage.verses}`;
        const { at } = await insertRow({ type: "BIBLE", title, contentId: row.id, duration: itemDuration("BIBLE", 0, getPrefs()) }, { end, silent: true });
        return { title, at };
    };
    const addReference = async (ref) => {
        try {
            const { version, verses, pair, note } = await referenceVerses(ref);
            const added = await addPassage({ ref, version, verses, pair });
            // One toast: the next one would cover the note.
            c.say(added ? [saidAdded(added.title, added.at), note].filter(Boolean).join(" ") : `${formatReference(ref)} não existe na ${version}.`);
        } catch (err) { c.say(err?.message || "Não foi possível adicionar."); }
    };
    // Controle remoto (a phone, electron/lan.cjs): useRemote.js runs each
    // command as the console's own key or palette would; the Equipe's
    // messages are the culto's ServiceMessage rows (Rodada Q).
    const messages = useServiceMessages(serviceId);
    // What the GERAR sends: written here, in the culto on screen (wave 2).
    useGerarImport({ ensureService });
    useRemote({ c, data, service, items, kept, rows: setPlan.rows, prefs, playerPick, sendStage, buildStage, referenceVerses, messages, ensureService, addPassage: (a) => addPassage({ ...a, end: true }), addToSetlist: (stage) => addStageToSetlist(stage, undefined, { silent: true, end: true }), alertLeft: alertLeftInLine });

    // Ctrl+= / Ctrl+− / Ctrl+0 zoom the console (main process,
    // electron/consoleZoom.cjs): say where it stands. Ctrl+wheel (and a
    // touchpad's pinch) steps the same zoom (audit C-91; src/main.jsx keeps
    // Chromium's own wheel zoom off).
    useEffect(() => {
        const sys = window.keryxDesktop?.system;
        if (!sys?.onZoom) return undefined;
        const off = sys.onZoom((z) => c.say(`Zoom do console: ${Math.round(z * 100)} %${z === 1 ? "" : " · Ctrl+0 volta a 100 %"}`));
        let acc = 0;
        let idle = null;
        const onWheel = (e) => {
            if (!e.ctrlKey) return;
            clearTimeout(idle);
            idle = setTimeout(() => { acc = 0; }, 300);
            const step = wheelZoomStep(acc, e.deltaMode === 1 ? e.deltaY * 40 : e.deltaY);
            acc = step.acc;
            if (step.dir) sys.call("zoomStep", { dir: step.dir }).catch(() => {});
        };
        window.addEventListener("wheel", onWheel, { passive: true });
        return () => { off(); clearTimeout(idle); window.removeEventListener("wheel", onWheel); };
    }, []); // eslint-disable-line react-hooks/exhaustive-deps

    const searchBibleFor = (text) => { setBibleRequest({ search: text, at: Date.now() }); setOpen(null); setEnv("biblia"); };

    // The church's "Teclas de uma letra" (B, L, C, / and ?: ligadas, com
    // Shift or desligadas; keys.js LETTER_KEYS).
    const letters = prefs.letter_keys;
    const escMode = escKey(prefs.esc_key);
    // What is open, as the key handler must see it at once (audit 2026-11-26,
    // UX-022): the handler below is the one of the last render, so after "/"
    // the keys typed before the search's render still saw nothing open and
    // B, L or C reached the screens. "/" writes it here before React does.
    const openRef = useRef(open);
    openRef.current = open;
    // What the operator has in hands, read when it would open: typing, anything
    // open over the console, or the lost training's question still to come.
    const busyNow = useRef(null);
    busyNow.current = () => Boolean(openRef.current || winOpen || ctxMenu || confirmReq || ask || reporting || importReq || pkg.open || bibleAsk || libReq || editing || quick !== null || c.lostTraining)
        || openLayers.any() || focusKind(document.activeElement) === "text" || Boolean(document.querySelector("dialog[open]"));
    // The same with the update's popup on screen, which is a popover and a
    // layer of its own: its countdown waits for what is over it (DEZ-403).
    const updBusy = () => Boolean(ctxMenu || confirmReq || ask || reporting || importReq || pkg.open || bibleAsk || libReq || copyingNow().length || exporting())
        || focusKind(document.activeElement) === "text" || Boolean(document.querySelector("dialog[open]"));
    // When Esc last only left a text field (UX-004, escEndsAir).
    const leftFieldAt = useRef(null);
    // The last held ←/→ step (allowsLiveActionRepeat: a held key never strobes).
    const heldStepAt = useRef(-Infinity);
    // A player button from Space, the menu or the palette: what the bar's
    // does (playerAct.js). Whether there was something to do.
    const playerDo = useRef(null);
    playerDo.current = (layer, action) => {
        const op = playerAct({ live: c.cur, layer, action, now: keryx.live.now(), reported: reportedDuration(layer, c.cur?.[layer]?.url), rows: data.media, songs: data.songs });
        if (op) c.callOp(op[0], op[1]).catch(() => {});
        return Boolean(op);
    };
    // Keys (src/lib/console/keys.js). A mouse click never leaves focus on a
    // control (see onMouseClick), so after clicking a song Enter sends it, as
    // in Holyrics; a control focused with Tab keeps its own Enter/Space.
    // Arrows move the slide or verse on air; B/L/C the screen; Esc takes the
    // projection down at once (after closing whatever is open; in a text field
    // it first leaves the field); / searches; ? lists the keys. In the Bible
    // environment a letter or digit opens the quick jump.
    useEffect(() => {
        const onKey = (e) => {
            // A training lost to a reload: only its question answers (Esc here,
            // Enter and Tab its own buttons), Tela preta and Logo included.
            if (c.lostTraining && !(e.key === "Escape" && confirmReq)) return;
            // "Escolher letra sincronizada" (chooseSongVersion.js) is a native
            // dialog with keys of its own, wherever the focus is: Tela preta
            // and Logo still pass, as over every question (DEZ-404).
            const asking = document.querySelector("dialog[open]");
            if (asking && !liveKeyPasses(liveAction(e, letters), { dialog: asking })) return;
            const isOpen = openRef.current;
            // What is open over the console: one list for the quick jump, Esc
            // and the live keys below (keys.js, DEZ-399). A dialog a panel or
            // a page drew itself is in layerStore.js.
            // Pronto para o culto, opened by itself, is only beside: Esc closes
            // it, the other keys go on as if it were not there (DEZ-212).
            const over = { menu: ctxMenu, confirm: confirmReq || ask || reporting || importReq || pkg.open || bibleAsk, library: libReq, popover: isOpen && !(readyByItself && isOpen === "pronto"), dialog: openLayers.any() || asking };
            // Rows marked and the focus nowhere (a click never leaves it on
            // one): Delete and Ctrl+A are that list's (selectionStore.js).
            if (!e.repeat && !overConsole(over) && focusKind(e.target) !== "text" && selections.keyDown(e)) return;
            // Never over a menu, a question or a dialog: the letter belongs to it.
            // Nor is it the Logo's there (bibleKey).
            if (env === "biblia" && !winOpen) {
                const ref = bibleKey(e, letters, quick !== null || overConsole(over));
                if (ref?.jump) { e.preventDefault(); setQuick(ref.jump); }
                if (ref) return;
            }
            // Ctrl+B: the Bíblia and back, with nothing open over the console.
            if (envKey(e) && !e.repeat && liveKeyPasses("env", { ...over, window: winOpen })) { e.preventDefault(); setEnv((v) => (v === "biblia" ? "culto" : "biblia")); return; }
            // 1–9 and R: the song on air, never in the Bíblia (bibleKey above).
            const jump = env === "biblia" ? null : slideKey(e, letters);
            if (jump && !e.repeat && liveKeyPasses("slide", { ...over, window: winOpen && winTop?.page !== "school" })) c.jumpTo(jump);
            const action = liveAction(e, letters);
            if (!action) return;
            const keyAt = performance.now();
            if (!allowsLiveActionRepeat(e, action, heldStepAt.current, keyAt)) return;
            if (action === "next" || action === "prev") heldStepAt.current = keyAt;
            if (action === "blur") { if (e.key === "Escape") leftFieldAt.current = performance.now(); e.target.blur?.(); return; }
            // Esc closes the topmost thing open (src/lib/console/keys.js,
            // escapeTarget); only with nothing open does it end the projection.
            if (action === "end") {
                // "window": Esc goes to the TOP page's registered request
                // (nav.js), which pops one level — "← Voltar" — or, at the
                // first, closes; an unsaved guard may ask instead.
                const top = escapeTarget({ ...over, popover: isOpen, window: winOpen, countdown: autoplay.pending?.kind === "count", drawer, selection: selections.any(), edit: editing });
                if (top !== "end") {
                    e.preventDefault();
                    if (top === "menu") setCtxMenu(null);
                    else if (top === "confirm") { if (ask) answerAsk(null); else if (confirmReq) answerConfirm(false); else if (importReq) closeImport(); else if (pkg.open) pkg.close(); else if (bibleAsk) setBibleAsk(false); else setReporting(false); }
                    else if (top === "library") { if (!libEsc.current?.()) closeLibrary(null); }
                    else if (top === "popover") dismissPopover();
                    // One with no way to close here: its page has it, else Esc stops at it.
                    else if (top === "dialog") { if (!openLayers.closeTop() && winOpen) winEsc("esc"); }
                    else if (top === "window") winEsc("esc");
                    else if (top === "countdown") autoplay.cancel();
                    else if (top === "drawer") setDrawer(false);
                    else if (top === "selection") selections.clearTop();
                    else if (top === "edit") setEditing(false);
                    return;
                }
            }
            // With a menu or a popover open only Tela preta and Logo reach the
            // screens (audit 2026-11-26, UX-003: with Saídas, the bell or
            // Voltar ao anterior open they did nothing; Encerrar's own text
            // says to press B). A popover with a field keeps its letters: a
            // field is typing (liveAction). The search is all typing from the
            // moment "/" opens it, before its field is there (UX-022: "/b…"
            // typed fast put the Tela preta on).
            if (isOpen === "palette") return;
            // The library, the questions and the dialogs the same: they are over
            // everything.
            // Behind the window only the emergency keys (Tela preta, Logo)
            // act; a page's own keys (Mídia's Enter and Delete, the editors'
            // Ctrl+S, Space while marking timings) are its own listeners.
            // The Escola bíblica is the projecting page: every live key
            // works there.
            if (!liveKeyPasses(action, { ...over, window: winOpen && winTop?.page !== "school" })) return;
            if (action === "send") { e.preventDefault(); sendStage(); }
            else if (action === "next") { e.preventDefault(); c.moveSlide(1); }
            else if (action === "prev") { e.preventDefault(); c.moveSlide(-1); }
            else if (action === "selUp" || action === "selDown") {
                e.preventDefault();
                const d = action === "selDown" ? 1 : -1;
                if (env === "biblia") bibleApiRef.current?.move(d);
                else selectSlide(d);
            }
            // B, L and C prevent their default: a select focused with Tab
            // would also jump to its option starting with that letter.
            else if (action === "black") { e.preventDefault(); c.toggleScreen("black"); }
            else if (action === "logo") { e.preventDefault(); c.toggleScreen("logo"); }
            else if (action === "clear") { e.preventDefault(); c.clearText(); }
            else if (action === "undo") {
                // Ctrl+Z: the toast's Desfazer after Esc / Encerrar (C-13).
                if (c.toastAction?.undo) { e.preventDefault(); c.toastAction.run(); }
            }
            else if (action === "end") {
                e.preventDefault();
                // Right after an Esc that only left a field: nothing ends (UX-004).
                if (!escEndsAir(leftFieldAt.current, performance.now())) return;
                // The church's choice (User.esc_key): at once, ask first, or never.
                if (escMode === "off") return;
                if (escMode === "ask") { if (airNowAny(c.cur)) setOpen("encerrar"); return; }
                c.end(); // nothing open (escapeTarget above); its toast offers Desfazer
            }
            else if (action === "search") { e.preventDefault(); openRef.current = "palette"; setOpen("palette"); }
            else if (action === "help") setOpen("atalhos");
            else if (action === "play") {
                // Space: the player's Tocar/Pausar, for the layer it shows.
                if (playerDo.current(playerLayer(c.cur, playerPick), "toggle")) e.preventDefault();
            }
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [c, ctxMenu, open, drawer, editing, sendStage, env, setEnv, quick, playerPick, selectSlide, winOpen, winTop, winEsc, libReq, closeLibrary, confirmReq, answerConfirm, reporting, importReq, closeImport, pkg, letters, escMode, autoplay, bibleAsk, ask, readyByItself]);
    useEffect(() => { if (winOpen) setEditing(false); }, [winOpen]);

    // A mouse click must not leave focus on the control it hit: the live keys
    // would then belong to that control (the "keys don't work" bug). Keyboard
    // activation (detail 0) keeps focus, so Tab navigation still works. A
    // slider too: one left focused kept PageUp/PageDown, so a presentation
    // clicker moved the player's volume instead of the page. A select gives
    // it back after a mouse pick, on its change (selectPick.js, audit C-03).
    const onMouseClick = (e) => {
        if (e.detail === 0) return;
        const t = e.target.closest?.("button, [role='button'], [role='tab'], [role='radio'], [role='menuitem'], [role='listitem'][tabindex], a[href], input[type='range']");
        if (t && !t.closest(KEEPS_FOCUS)) setTimeout(() => t.blur?.(), 0);
    };
    useEffect(() => blurSelectsAfterPick(window, { skip: KEEPS_FOCUS }), []);

    // Where the culto environment's modules go (Ver › Editar painéis;
    // src/lib/console/dock.js): the operator's tree, or, until they change
    // it, the one the old columns make (fromArrangement; the modules the
    // church's old preference hid start in the tray).
    // Until then it follows the width, as the console's tiers did (wide,
    // medium, narrow: fromArrangement).
    const dockOpts = { width: mainSize.w, height: mainSize.h, tier, onairSpan: layout.onairSpan };
    const dock = useMemo(() => (layout.dock ? normalizeDock(layout.dock) : fromArrangement(layout.trayFromChurch === false ? { ...layout, hidden: {} } : layout, dockOpts)),
        [layout.dock, layout.order, layout.stacks, layout.libW, layout.slidesW, layout.rightW, layout.camadasH, layout.prevPct, layout.hidden, layout.trayFromChurch, layout.onairSpan, mainSize.w, mainSize.h]); // eslint-disable-line react-hooks/exhaustive-deps
    // Editar painéis › No ar: the strip's band (dock.js moveBand); a dock
    // never edited follows through fromArrangement.
    const setOnairSpan = (v) => setLayout({ ...layout, onairSpan: v, dock: layout.dock ? moveBand(layout.dock, v) : null });
    // The No ar strip only while lyrics are on air (owner 2026-10-14): it folds
    // away otherwise, wherever it is placed alone; while editing it stays, to be moved.
    const gone = editing ? "" : goneModules(c.cur).join();
    // Heights the console decides, never a splitter (owner 2026-10-14): the
    // No ar strip as tall as the slide on air with the most lines (the song's
    // editor decides them), Camadas as tall as what it holds (Measure).
    // The density on screen (Automática: Compacta on a short grid) and the
    // panel header it gives (28 or 32 px).
    const density = shownDensity(layout, mainSize.h);
    const PANEL_HEAD = panelHead(density);
    const onAirH = onAirHeight(c.cur?.content?.slides, PANEL_HEAD);
    const [camadasFitH, setCamadasFitH] = useState(0);
    const [temasFitH, setTemasFitH] = useState(0);
    // The panels folded with their header's chevron (owner 2026-10-16,
    // Rodada F4; layout.folded, this computer's): down a column a header,
    // across a row a strip (fitDock's `folded`, the fold winning over the
    // heights above). While editing the arrangement every panel is open.
    const folded = editing ? "" : foldedList(layout.folded).join();
    const onFold = (id) => {
        setLayout({ ...layout, folded: toggleFolded(layout.folded, id) });
        if (id === "setlist" && !layout.folded?.setlist) closeTeam(); // Pedidos e chat closes with it
    };
    // The panels in a window of their own (Painéis em janela, detach.js):
    // each keeps its place in the dock and takes no room (fitDock's away);
    // while editing they show there, "· em janela", to be arranged.
    const detachedNow = detachedList(layout).join();
    const away = editing ? "" : detachedNow;
    // The player idle is a 28 px strip (G3 = A): the Programa's column gives
    // the other 36 px of its slot to the band under it (fitDock's playerIdle).
    const playerIdle = playerLayers(c.cur).length === 0 && !clockFollow(c.cur?.content?.follow);
    const fitFolded = (shut, out = away) => fitDock(dock, mainSize.w, mainSize.h, {
        playerIdle,
        gone: gone ? gone.split(",") : [],
        locked: { onair: onAirH, ...(camadasFitH ? { camadas: PANEL_HEAD + camadasFitH } : {}), ...(temasFitH ? { temas: PANEL_HEAD + temasFitH } : {}) },
        folded: shut ? shut.split(",") : [], head: PANEL_HEAD,
        away: out ? out.split(",") : [],
    });
    const dockFrame = useMemo(() => fitFolded(folded), [dock, mainSize.w, mainSize.h, gone, onAirH, camadasFitH, temasFitH, folded, PANEL_HEAD, away, playerIdle]); // eslint-disable-line react-hooks/exhaustive-deps
    const idleSlot = idlePlayerIn(dockFrame);
    // The tab in front of a group the window's size joined (DockView), and
    // the layout, dock and frame as they are when a late answer comes.
    const [dockShown, setDockShown] = useState({});
    const dockNow = useRef(null);
    dockNow.current = { layout, setLayout, dock, frame: dockFrame, fit: (l) => fitFolded(editing ? "" : foldedList(l.folded).join()), density,
        // The dock as it is once Editar painéis is over (openTeam ends it).
        fitDone: (l) => fitFolded(foldedList(l.folded).join(), detachedList(l).join()) };
    const onScreen = (id) => Boolean(pathOf(dock.tree, id));
    // The menus that lead to a tab of the Ferramentas panel (Avisos).
    const showPanelTabs = (ids) => {
        const next = ids.reduce((list, id) => showTab("panel", list, id), tabLists.panel);
        if (next.length !== tabLists.panel.length) setTabList("panel", next);
    };
    // On screen for the operator: not folded, nor behind another tab, nor
    // under THE window — a pedido there is not read and has its toast (DEZ-364).
    const panelVisible = env === "culto" && !winOpen && !isDetached(layout, "abas") && frontModules(dockFrame, dockShown).includes("abas");
    const panelReachable = reachable(layout, dock, "abas");
    const focusPanelTab = (id) => {
        setOpen(null); setPanelTab(id);
        // The Ferramentas panel in a window of its own: that window, on the tab.
        if (isDetached(layout, "abas")) { showPanelTabs([id]); openPanelWindow("abas"); relaySend("console", "panel.focus", { module: "abas", tab: id }); return; }
        // Whatever hides it: THE window's pages leave (each may ask), then
        // the fold, the tab, the group's tab in one layout (DEZ-365).
        leaveWin(() => {
            setEnvState("culto");
            const now = dockNow.current;
            const to = revealPanel(now.layout, { dock: now.dock, frame: now.frame, fit: now.fit, id: "abas", row: "panel", tab: id });
            if (to.layout !== now.layout) now.setLayout(to.layout);
            if (to.shown) setDockShown((was) => ({ ...was, ...to.shown }));
        });
    };
    // The menu Ferramentas › Avisos (owner 2026-11-09, A3 = A): the panel's tab, shown
    // again if it was unchecked; with the Ferramentas panel in the tray the toast says
    // where (S9 = B: the dock never moves by itself).
    const openNotices = () => {
        focusPanelTab("avisos");
        if (!panelReachable) c.say("Avisos: veja em Ver › Ferramentas.");
    };
    // A YouTube link the player refused on air (live.refused): say why, offer the download.
    useYouTubeRefused({ c, media: data.media, askText });
    // A file that would not play on air: say why, open the Mídia on it.
    // Its toast shows over THE window too: a page open there leaves first.
    useFileRefused({ c, media: data.media, openMedia: (intent) => leaveWin(() => openMedia(intent)) });
    const playerDocked = !onScreen("player");
    // Every change of the culto's dock: what goes to the tray closes its window.
    const setDock = (next) => setLayout({ ...trayed(layout, dock, next), dock: next });
    // Ver's and Configurações' module switches: the culto's tray on this
    // computer. They see the layout with the tray as `hidden`; a switch
    // moves the module out (to the tray) or back (to its default place).
    const uiLayout = { ...layout, hidden: trayFlags(dock, VER_MODULES) };
    const setUiLayout = (given) => {
        const d = applyTrayFlags(dock, given.hidden, VER_MODULES, dockOpts);
        setLayout({ ...trayed(given, dock, d), hidden: layout.hidden, dock: d === dock ? given.dock : d });
    };
    // The Bíblia's own dock (BibleEnv.jsx draws its modules), the same way.
    const bibleDock = useMemo(() => (layout.bibleDock ? normalizeDock({ ...layout.bibleDock, env: "biblia" }) : fromBibleArrangement(layout)),
        [layout.bibleDock, layout.order, layout.stacks, layout.bibleSelW, layout.bibleAirW]); // eslint-disable-line react-hooks/exhaustive-deps
    // Capítulos as tall as its cells (owner 2026-10-16), like Camadas, up
    // to 40 % of the column: past it (Salmos' 150) it scrolls.
    const [chaptersFitH, setChaptersFitH] = useState(0);
    // Livros and Versículos the same way (Rodada P, P4-3 = A); Versículos
    // up to 40 % too, Livros whole (mockup R6); when all three lock down a
    // column, the last one takes the rest (fitDock), so Versículos fills it.
    const [booksFitH, setBooksFitH] = useState(0);
    const [versesFitH, setVersesFitH] = useState(0);
    // In one column, Capítulos gives way before the column would
    // overflow (bibleLocks, dock.js): they never join as tabs.
    const { books: booksH, chapters: chaptersH, verses: versesH } = bibleLocks(bibleDock, { books: booksFitH, chapters: chaptersFitH, verses: versesFitH }, mainSize.h, PANEL_HEAD);
    // The room the 66 books may take (owner 2026-10-29, mockup R6): BibleEnv
    // steps the cells down until they fit it (bibleFit.js).
    const booksRoom = bibleBooksRoom(bibleDock, mainSize.h, PANEL_HEAD);
    // A short column shows the three grids as ONE, in steps, inside Livros
    // (audit 2026-12-08, H1 = A; bibleStepped): Capítulos and Versículos take
    // no room and nothing is locked. While editing the arrangement the three
    // panels are there, to be moved.
    const bibleSteps = !editing && bibleStepped(bibleDock, mainSize.h);
    const fitBible = (steps) => fitDock(bibleDock, mainSize.w, mainSize.h, {
        locked: steps ? {} : { ...(chaptersH ? { chapters: chaptersH } : {}), ...(booksH ? { books: booksH } : {}), ...(versesH ? { verses: versesH } : {}) },
        merged: steps ? BIBLE_STEP_MODULES : [],
        folded: folded ? folded.split(",") : [], head: PANEL_HEAD,
    });
    const bibleFrame = useMemo(() => fitBible(bibleSteps), [bibleDock, mainSize.w, mainSize.h, folded, PANEL_HEAD, chaptersH, booksH, versesH, bibleSteps]); // eslint-disable-line react-hooks/exhaustive-deps
    const gerarChat = useGerarChat(messages);
    // Pedidos e chat (owner 2026-12-26, request 6; TeamPane, teamPane.js): under
    // the Setlist, in the Bíblia under the Texto (`teamPlace`), and in the
    // Setlist's window while it has one, whose pane is its own (PanelPage.jsx).
    // `readAway`: the tab being read in that window, and in a Ferramentas in one of
    // its own. Open or not, its tab and its Novo
    // pedido form are this window's memory, the same in both environments;
    // `ask` counts openTeam, which puts a list the operator had scrolled up back
    // at its newest row. Drawn only where its host is really on screen; read (no
    // toast, no number) only when no window is over it either.
    const [team, setTeam] = useState({ open: false, tab: "pedidos", noting: false, ask: 0, placed: false });
    const [readAway, setReadAway] = useState({ setlist: null, abas: null });
    const [bibleShown, setBibleShown] = useState({});
    const setlistAway = isDetached(layout, "setlist");
    const toolsAway = isDetached(layout, "abas");
    const teamPlace = teamHost({ env, detached: setlistAway });
    const teamFront = !editing && ((teamPlace === "setlist" && frontModules(dockFrame, dockShown).includes("setlist")) || (teamPlace === "reading" && frontModules(bibleFrame, bibleShown).includes("reading")));
    const teamOn = team.open && teamFront;
    const inFront = (id) => (teamOn && !winOpen && team.tab === id && !team.noting) || (setlistAway && readAway.setlist === id) || (toolsAway && readAway.abas === id) || (panelVisible && panelTabNow === id);
    const { unread: teamUnread } = usePedidos({ c, messages, gerar: gerarChat, open: { pedidos: inFront("pedidos"), chat: inFront("chat") }, focus: (id) => openTeam(id) });
    // The Setlist in front, whatever hides it, and a short area folds Camadas,
    // then Temas, as their own chevron does.
    const placeTeam = () => {
        const now = dockNow.current;
        const to = openTeamLayout(now.layout, { dock: now.dock, density: now.density, fit: now.fitDone });
        if (to.layout !== now.layout) now.setLayout(to.layout);
        if (to.shown) setDockShown((was) => ({ ...was, ...to.shown }));
    };
    // In the Bíblia: only the Texto's tab, when something shares its place.
    const bibleNow = useRef(null);
    bibleNow.current = { env, dock: bibleDock, frameDone: () => fitBible(bibleStepped(bibleDock, mainSize.h)) };
    const placeTeamInBible = () => {
        const { layout: l, setLayout: put } = dockNow.current;
        const to = revealPanel(l, { dock: bibleNow.current.dock, frame: bibleNow.current.frameDone(), id: "reading", at: "bibleDock" });
        if (to.layout !== l) put(to.layout);
        if (to.shown) setBibleShown((was) => ({ ...was, ...to.shown }));
    };
    // The Setlist's window told to open its pane; again if it says hello within
    // seconds (KERYX just opened: it was not listening yet).
    const teamAsked = useRef(null);
    const tellTeam = () => relaySend("console", "team.open", teamAsked.current?.tab ? { tab: teamAsked.current.tab } : {});
    // The balloon, Ver in the notice, Culto › Pedidos/Chat da equipe and an old
    // note of the bell: the pane where the operator is, on the tab asked for
    // (else the one with news). It never takes the keyboard, nor him out of the
    // Bíblia. THE window's pages leave first (each may ask).
    const openTeam = (ask = null) => {
        setOpen(null);
        if (isDetached(dockNow.current.layout, "setlist")) {
            teamAsked.current = { tab: ask, at: Date.now() };
            openPanelWindow("setlist");
            tellTeam();
            return;
        }
        leaveWin(() => {
            setEditing(false);
            const inBible = bibleNow.current.env === "biblia";
            if (inBible) placeTeamInBible(); else placeTeam();
            setTeam((was) => ({ open: true, tab: openingTab({ ask, last: was.tab, unread: teamUnread }), noting: false, ask: was.ask + 1, placed: !inBible }));
        });
    };
    const closeTeam = () => setTeam((was) => ({ ...was, open: false, noting: false }));
    // Opened in the Bíblia, the Console makes its room the first time it shows it.
    useLayoutEffect(() => {
        if (!team.open || team.placed || env !== "culto" || editing || setlistAway) return;
        placeTeam();
        setTeam((was) => ({ ...was, placed: true }));
    }, [team.open, team.placed, env, editing, setlistAway]);
    // The Setlist left for a window of its own, or came back: the pane opens by
    // a click only.
    useEffect(() => { if (setlistAway) setTeam((was) => (was.open ? { ...was, open: false, noting: false } : was)); else setReadAway((was) => ({ ...was, setlist: null })); }, [setlistAway]);
    useEffect(() => { if (!toolsAway) setReadAway((was) => ({ ...was, abas: null })); }, [toolsAway]);
    const teamArea = teamOn ? areaOf(teamPlace === "reading" ? bibleFrame : dockFrame, teamPlace) : null;
    const teamBox = teamArea ? teamFit({ w: teamArea.w, h: teamArea.h, density, teamH: layout.teamH, teamW: layout.teamW }) : null;
    const setBibleDock = (next) => setLayout({ ...layout, bibleDock: next });
    // Ver in the Bíblia: its own three pickers, in or out of its tray (the
    // same switches as the culto's, over the Bíblia's dock).
    const bibleUiLayout = { ...layout, hidden: trayFlags(bibleDock, BIBLE_VER) };
    const setBibleUiLayout = (given) => {
        const d = applyTrayFlags(bibleDock, given.hidden, BIBLE_VER);
        setLayout({ ...given, hidden: layout.hidden, bibleDock: d === bibleDock ? given.bibleDock : d });
    };
    // Editing moves the modules of the environment on screen.
    const envDock = env === "biblia" ? bibleDock : dock;
    const setEnvDock = env === "biblia" ? setBibleDock : setDock;
    const dockDrag = useDockDrag({ dock: envDock, onDock: setEnvDock });
    // Editar painéis › Tamanhos: Livre | Por % | Exato (dock.js
    // setDockMode), the environment on screen; what is drawn stays as it is.
    const envFrame = env === "biblia" ? bibleFrame : dockFrame;
    const setEnvMode = (m) => setEnvDock(setDockMode(envDock, m, mainSize.w, mainSize.h, envFrame));
    // Travar fora da edição (Rodada P4-1): the environment on screen's switch.
    const envLocked = dockLocked(envDock);
    const setEnvLock = (on) => { setEnvDock(setDockLock(envDock, on)); c.say(on ? "Painéis travados: os divisores só mudam em Editar painéis." : "Painéis destravados."); };
    // Exato's one-click splits act on the split whose splitter was touched
    // last while editing (each environment its own), else the outer one.
    const [editSplit, setEditSplit] = useState({});
    const pickSplit = (path) => setEditSplit((was) => ({ ...was, [env]: path }));
    const splitPath = isSplit(nodeAt(envDock.tree, editSplit[env])) ? editSplit[env] : [];
    const splitNode = dockMode(envDock) === "exact" ? nodeAt(envDock.tree, splitPath) : null;
    const splitNames = isSplit(splitNode) ? splitNode.children.map((ch) => leaves(ch).map((id) => DOCK_MODULES[id].name).join(" + ")) : [];
    const setWeights = (list) => setEnvDock(setSplitWeights(envDock, splitPath, list));
    const typeWeights = async () => {
        if (!isSplit(splitNode)) return;
        const n = splitNode.children.length;
        const t = await askText({ title: `Divisão exata · ${splitNames.join(" · ")}`, placeholder: n === 2 ? "50 50" : "33 33 34", initial: weightsLabel(splitNode.weights), ok: "Aplicar", hint: `Um número para cada um dos ${n}, em %` });
        if (t === null || t === undefined) return;
        const xs = parseWeights(t, n);
        if (xs) setWeights(xs);
        else c.say(`Digite ${n} números, um para cada painel (ex.: ${n === 2 ? "50 50" : "33 33 34"}).`);
    };
    // Named arrangements (Ver › Painéis salvos; src/lib/console/dockPresets.js),
    // each environment its own: the list, the one in use, Padrão.
    const allPresets = layout.dockPresets || [];
    const presetKey = env === "biblia" ? "bibleDockPreset" : "dockPreset";
    const dockKey = env === "biblia" ? "bibleDock" : "dock";
    const presets = presetsFor(allPresets, env);
    const preset = presetOf(presets, layout[presetKey]);
    // Changed: from its preset, or (Padrão) from the environment's own.
    const padraoDock = useMemo(() => defaultDock(dockOpts), [mainSize.w, mainSize.h, tier, layout.onairSpan]); // eslint-disable-line react-hooks/exhaustive-deps
    const biblePadrao = useMemo(() => defaultDock({ env: "biblia" }), []);
    const presetDirty = presetChanged(preset || { dock: env === "biblia" ? biblePadrao : padraoDock }, envDock);
    // The environment on screen back to its own (Padrão, Restaurar posições):
    // the culto follows the width again, with every module it has there.
    // Travar fora da edição stays as it is (the Padrão dock takes it).
    const restoreHere = () => {
        const next = restoreEnv(layout, env);
        return envLocked ? { ...next, [dockKey]: setDockLock(env === "biblia" ? biblePadrao : padraoDock, true) } : next;
    };
    const pickPreset = (id) => {
        const p = presetOf(presets, id);
        if (!p) { replaceLayout(restoreHere(), "Painéis no padrão."); return; }
        replaceLayout({ ...trayed(layout, envDock, p.dock), [dockKey]: withLockOf(p.dock, envDock), [presetKey]: p.id }, `Painéis “${p.name}”.`, presetDirty);
    };
    const savePresetAs = (name) => {
        const id = globalThis.crypto?.randomUUID?.() || `d${Date.now()}`;
        const r = addPreset(allPresets, name, envDock, id);
        if (!r.id) return;
        setLayout({ ...layout, [dockKey]: envDock, dockPresets: r.list, [presetKey]: r.id });
        c.say(`Painéis “${r.list.at(-1).name}” salvos. Troque em Ver.`);
    };
    const savePreset = () => {
        if (!preset) return;
        setLayout({ ...layout, dockPresets: updatePreset(allPresets, preset.id, envDock) });
        c.say(`“${preset.name}” salva.`);
    };
    const deletePreset = async () => {
        if (!preset || !(await askConfirm(deleteQuestion("os painéis", preset.name, "O console fica como está agora.")))) return;
        setLayout({ ...layout, [dockKey]: envDock, dockPresets: removePreset(allPresets, preset.id), [presetKey]: null });
    };
    // "Mover para…" (a click on a module's name while editing, or on it in
    // the tray): which module to go beside, then on which side or as a tab.
    const moveMenu = (e, id) => {
        const r = e.currentTarget?.getBoundingClientRect?.();
        const at = { clientX: e.clientX || r?.left || 0, clientY: e.clientY || r?.bottom || 0, preventDefault() {}, stopPropagation() {} };
        const name = DOCK_MODULES[id].name;
        const d = envDock;
        // The No ar strip never moves (dock.js `pinned`): only the tray and back.
        if (isPinned(id)) {
            openMenu(e, { title: `${name} · fica sempre embaixo`, items: [pathOf(d.tree, id)
                ? { label: "Tirar para a bandeja", icon: "x", onSelect: () => setEnvDock(hideModule(d, id)) }
                : { label: "Voltar para a faixa embaixo", icon: "undo", onSelect: () => setEnvDock(returnModule(d, id, dockOpts)) }] });
            return;
        }
        const others = leaves(d.tree).filter((m) => m !== id && !isPinned(m));
        const besideOf = (other) => openMenu(at, { title: `${name} · em relação a ${DOCK_MODULES[other].name}`, items: Object.entries(ZONE_LABEL).map(([zone, label]) => ({
            label, icon: zone === "center" ? "layers" : "grip",
            onSelect: () => setEnvDock(moveModules(d, [id], { kind: "group", path: pathOf(d.tree, other), zone })),
        })) });
        openMenu(e, { title: `Mover ${name} para perto de…`, items: [
            ...others.map((other) => ({ label: DOCK_MODULES[other].name, onSelect: () => besideOf(other) })),
            ...(id === "player" && !playerDocked ? ["sep", { label: "Voltar para baixo do Programa", icon: "undo", onSelect: () => setEnvDock(moveModules(d, ["player"], { kind: "home" })) }] : []),
            ...(canTray(id) && pathOf(d.tree, id) ? ["sep", { label: "Tirar para a bandeja", icon: "x", onSelect: () => setEnvDock(hideModule(d, id)) }] : []),
            ...(env === "culto" && canDetach(id) && pathOf(d.tree, id) ? [isDetached(layout, id)
                ? { label: "Voltar ao console", icon: "undo", title: "Fecha a janela própria do painel; ele fica aqui", onSelect: () => setLayout(attachModule(layout, id)) }
                : { label: "Para uma janela própria", icon: "external", title: "Destacar em janela: este painel numa janela própria, para usar vendo outra tela", onSelect: () => setLayout(detachModule(layout, id)) }] : []),
        ] });
    };
    // The Programa's box on screen: the Camadas drawer opens beside it,
    // wherever the dock puts it.
    const programaBox = () => mainRef.current?.querySelector('[data-dock-mods~="programa"]')?.getBoundingClientRect() || null;
    // "Voltar ao anterior" opens above the Programa's pill (its button, or
    // the "…" when the pill is folded), its right edge on the pill's.
    const histAnchor = open === "hist" ? mainRef.current?.querySelector(".prog-pill")?.getBoundingClientRect() || null : null;
    const camadasOn = onScreen("camadas");
    // Camadas on screen: no drawer left open behind it (Esc would close that first).
    useEffect(() => { if (camadasOn) setDrawer(false); }, [camadasOn]);
    // Tela preta or the Logo over what is on air (audit C-46): the working
    // lists (Slides, No ar, the Setlist) dim their on-air state and say so
    // in their header while it lasts — a tag of its own on the right, so a
    // long title's "…" never cuts it; the Programa's pill is not the only
    // place that tells.
    const cover = coverNow(c.cur);
    const coverCls = cover ? "is-covered" : "";
    const coverTag = cover ? <span className="kx-covered" title={cover.title}>{cover.word}</span> : null;
    // The Setlist: its header (title, count, Planejar, +) and the whole
    // rundown, scrolled to the item in hand (Rundown).
    // The Setlist's + (setlistMenus.jsx): the palette first, then a section,
    // a text, a timer, right under the item in the Prévia (at the end with none).
    const addRowToSetlist = (row) => addRowAt(row, prevItemId);
    const setlistMenu = (e) => openMenu(e, { title: "Adicionar à setlist", items: setlistAddItems({ e, openMenu, askText, addRow: addRowToSetlist, timerPresets: data.timerPresets, palette: { kbd: keyHint("search", letters), onSelect: () => setOpen("palette") }, pieces: data.pieces || [], onNewNotice: () => openNotice("new", "setlist") }) });
    const setlistHeadMenu = (e) => openMenu(e, { title: "Setlist", items: setlistHeadItems({ view, service, services, active, items, saveToCulto, onPlan: () => openPlanner(view.active ? serviceId : null) }) });
    const setlistCount = setlistCountOf(setPlan);
    const setlistHead = <SetlistTitle view={view} service={service} onClick={setlistHeadMenu} />;
    const setlistCard = (
        // The title is what every console shows (U2 = A): "Setlist", or the
        // active culto's name; a click opens the menu that switches it.
        <Panel title="Setlist" caption={setlistHead} className={`setlist-panel ${coverCls}`}
            actions={<><AutoplayTag on={Boolean(service?.autoplay)} />{coverTag}{setlistPicking && <SelectManyBtn on onToggle={setSetlistPicking} />}<IconBtn name="planner" title="Planejar o culto" small onClick={() => openPlanner(view.active ? serviceId : null)} /><IconBtn name="plus" title="Adicionar à setlist: buscar, seção, aviso, timer" small onClick={setlistMenu} /></>}>
            <Rundown onEditSong={openSong} songs={data.songs} coverWord={cover?.word} service={service} items={items} media={data.media} askText={askText} onOpenMedia={openMedia} onEditMedia={openMediaEdit} loaded={rundownLoaded} airItemId={airItemId} airNow={airNow} prevItemId={prevItemId} onPrepare={prepareItem} onGo={goItem} onAddStage={addStageToSetlist} onPlan={view.active ? (it) => openPlanner(serviceId, it?.id || null) : null} onSay={c.say}
                autoplay={{ on: Boolean(service?.autoplay), pending: autoplay.pending, cancel: autoplay.cancel, endsAlone }} picking={setlistPicking} setPicking={setSetlistPicking} />
            <SetlistFooter count={setlistCount} autoplay={{ on: Boolean(service?.autoplay), onChange: setAutoplay, gap: { service, onChange: setAutoplayGap } }} prev={stepNb.prev} next={stepNb.next} onStep={stepSetlist} />
        </Panel>
    );
    // Temas: its own module under Camadas (owner 2026-10-14); a click makes
    // one the theme in use, named in the header. With the module off screen
    // (the tray) the themes ride at the end of Camadas, card or drawer, so
    // they are never out of reach.
    const themeInUse = data.themes.find((t) => t.id === c.themeId) || defaultTheme(data.themes);
    const themeInUseName = themeInUse ? themeName(themeInUse, "") : "";
    const themeStrip = <ThemeStrip c={c} themes={data.themes} songs={data.songs} service={service} ensureService={ensureService} menuRef={themeMenuRef} view={{ thumb: layout.temasThumb, names: layout.temasNames }} setView={(v) => setLayout({ ...layout, ...v })} onSettings={openSettings} />;
    // The header: the library (where the 9 slots are pinned) and the + menu
    // (owner 2026-10-14: the body is only the thumbnails); as tall as its
    // slots (Measure → locked.temas), like Camadas.
    const temasBtns = <><IconBtn name="palette" title="Biblioteca de temas… · o clique direito fixa um tema no console" small onClick={() => themeMenuRef.current?.library()} /><IconBtn name="plus" title="Temas: novo, configurações, visualização" small onClick={(e) => themeMenuRef.current?.menu(e)} /></>;
    // The theme in use is the marked slot (and the header's tooltip), not a subtitle (H1 = A).
    const temasPanel = <Panel title="Temas" tip={themeInUseName ? `Em uso: ${themeInUseName}` : ""} className="temas-panel" actions={temasBtns}><Measure onHeight={setTemasFitH}>{themeStrip}</Measure></Panel>;
    const temasOn = onScreen("temas");
    const layers = (
        <>
            <Layers c={c} themes={data.themes} onSettings={openSettings} onFundo={pickServiceFundo} addRef={addOverlayRef} />
            {!temasOn && <div className="layer-temas"><div className="listhead"><span className="kx-section" title={themeInUseName ? `Em uso: ${themeInUseName}` : undefined}>Temas</span>{temasBtns}</div>{themeStrip}</div>}
        </>
    );
    // Camadas' + (owner 2026-10-14, "Frente 2 = A"): only what goes over the
    // projection and is in no theme, the text overlay and the logo. Clock,
    // stopwatch, timer, free text and Aviso rápido live in the tabs panel
    // (Relógio, Timers, Aviso rápido) and the Setlist's +.
    const camadasMenu = (e) => openMenu(e, { title: "Adicionar camada", items: camadasAddItems(c, () => addOverlayRef.current?.()) });
    const camadasPanel = (
        <Panel title="Camadas" count={!editing && layout.folded?.camadas === true ? layersSummary(c.cur) : undefined} actions={<IconBtn name="plus" title="Adicionar: sobreposição de texto, logo no canto" small onClick={camadasMenu} />}>
            <Measure onHeight={setCamadasFitH}>{layers}</Measure>
        </Panel>
    );
    // The tabs panel: the tabs the operator checked in its (+) (Notas, Aviso
    // rápido, Timers, Pedidos, Chat, Relógio, Esteve no ar); Pedidos and
    // Chat each with its dot.
    const panelTabsShown = shownTabs("panel", tabLists.panel).map((t) => (teamUnread[t.id] ? { ...t, dot: "novos" } : t));
    const panelOnScreen = onScreen("abas");
    const prepare = (s) => c.setPrev(s);
    // What Pedidos and Chat do, the same in Ferramentas and under the Setlist.
    const teamDoes = {
        onPrepare: prepare, onAddSong: addSong, onAddStage: (s) => addStageToSetlist(s),
        onAddMedia: (m, extra) => addStageToSetlist(stageFromMedia(m, { songs: data.songs, themes: data.themes }), undefined, { extra }),
        onLyricsSearch: (q) => { setLyricsQ(q); setOpen("lyrics"); }, onSettings: openSettings,
    };
    // No Prévia nor Setlist in sight in the Bíblia: the toast says where it went,
    // and the cards do not drag.
    const prepareFromBible = async (s) => { const said = awaySay(await c.setPrev(s)); if (said) c.say(said); };
    const teamSize = (beside, v) => setLayout({ ...layout, [beside ? "teamW" : "teamH"]: v === null ? null : Math.round(v) });
    const teamPane = (
        <TeamPane c={c} data={data} messages={messages} tab={team.tab} ask={team.ask} onTab={(tab) => setTeam((was) => ({ ...was, open: true, tab, noting: false }))} noting={team.noting} onNoting={(on) => setTeam((was) => ({ ...was, tab: on ? "pedidos" : was.tab, noting: on }))} onClose={closeTeam}
            unread={teamUnread} resetOn={[messages, data.songs, data.media, items]} onWrite={writeMessage} {...teamDoes} {...(env === "biblia" ? { onPrepare: prepareFromBible, drags: false } : {})} />
    );
    const setlistPanel = <SetlistColumn panel={setlistCard} fit={teamBox} onSize={teamSize} pane={teamPane} />;
    // A double click, the menu's Enviar ao ar: on air, without passing by the
    // Prévia, which keeps the item prepared next.
    const goStage = (s) => sendStage(s);
    const tabsPanel = (
        <TabsPanel c={c} data={data} tabs={panelTabsShown} active={panelTabNow} setActive={setPanelTab} onMenu={() => setOpen(open === "tabs:panel" ? null : "tabs:panel")} menuOpen={open === "tabs:panel"}
            items={items} prevItemId={prevItemId} airItemId={airNow ? airItemId : null} service={service} onSaveNotes={saveOperatorNotes} onGo={goStage}
            messages={messages} {...teamDoes} onWriteMessage={writeMessage} onEditNotice={openNotice} alertLeft={alertLeftInLine} chatNew={teamUnread.cultos} />
    );
    const libraryPanel = (
        // Its row on air takes the covered look too (no tag: the header is full).
        <Panel title="Biblioteca" className={coverCls} actions={<>
            {/* The header holds the doors (owner's pick, Rodada H, H1): the
                media library, a page of its own, one click away on every tab,
                then the + (the Library's menu, through this slot) and the
                chooser of what shows here (the eye) — every header's order:
                its own actions, +, eye, fold (owner 2026-10-28, I2 = A).
                "Selecionar vários" shows only while it is on (I3 = A). */}
            {libPicking && <SelectManyBtn on onToggle={setLibPicking} />}
            <IconBtn name="media" small title={MEDIA_DOOR_TIP} aria-label="Abrir a Mídia" onClick={() => openMedia()} />
            <span className="lib-add-slot" ref={setLibAddSlot} />
            <TabsPlus row="lib" onMenu={() => setOpen(open === "tabs:lib" ? null : "tabs:lib")} menuOpen={open === "tabs:lib"} />
        </>} bodyStyle={{ display: "flex", flexDirection: "column", overflow: "hidden" }}>
            <Library c={c} data={data} askText={askText} tab={libTabNow} setTab={setLibTab} tabs={shownTabs("lib", tabLists.lib)}
                onPrepare={prepare} onGo={goStage} onAddSong={addSong} onLyricsWeb={() => setOpen("lyrics")} onEditSong={openSong} onEditMedia={openMediaEdit} onAddStage={(st) => addStageToSetlist(st)} onOpenMedia={openMedia}
                dupIds={dupIds} onDuplicates={() => openSettings("sincronizacao")} songLine={songLine} picking={libPicking} setPicking={setLibPicking} addSlot={libAddSlot} folders={libFolders} />
        </Panel>
    );
    const slidesPanel = (
        <Panel title="Slides" className={coverCls} count={handTitle(c) || ""} actions={coverTag} bodyStyle={{ display: "flex", flexDirection: "column", overflow: "hidden" }}>
            <SlidesPanel c={c} onGo={(s) => sendStage(s)} airTabs={!onScreen("onair")} onSongSaved={songSaved} onOpenSong={openSong} />
        </Panel>
    );
    // What is on air, slide by slide, whatever the Slides column holds.
    const onAirPanel = (
        <Panel title={c.training ? "Treino" : "No ar"} count={onAirCount(c, Boolean(layout.folded?.onair)) || ""} actions={coverTag} className={`onair-panel ${coverCls}`} bodyStyle={{ display: "flex", flexDirection: "column", overflow: "hidden" }}>
            <OnAirPanel c={c} onSongSaved={songSaved} onOpenSong={openSong} />
        </Panel>
    );

    // Multiview (Programa › Multiview; src/lib/console/multiview.js): the
    // Programa as 1, 2, 4 or 6 outputs at once; a quadrant's label picks its
    // output, the count Seg on the grid how many show (P4 = A).
    const railViews = useRailViews();
    const toggleMultiview = () => setLayout({ ...layout, multiview: !layout.multiview });
    const pickQuadrant = (e, index) => openMenu(e, { title: `Quadro ${index + 1} · mostrar a saída`, items: [
        ...railViews.map((v) => ({ label: v.name, icon: layout.mvTiles[index] === v.key ? "check" : v.icon, onSelect: () => setLayout({ ...layout, mvTiles: pickTile(layout.mvTiles, index, v.key) }) })),
        "sep",
        { label: "Telas e saídas", icon: "sliders", title: "Configurações › Telas e saídas", onSelect: () => openSettings("telas") },
    ] });
    const multiview = layout.multiview ? { tiles: layout.mvTiles.slice(0, layout.mvCount), rows: health.rows, onPick: pickQuadrant, onRule: ruleMenu, onCount: (n) => setLayout({ ...layout, mvCount: n }) } : null;

    // The player (always visible): under the Programa until the dock places it.
    const playerSlot = (
        <PlayerSlot c={c} picked={playerPick} setPicked={setPlayerPick} projectorOpen={soundOut} />
    );
    // The Programa's menu: its right click and the pill's "…" (which holds
    // what a folded pill leaves out, Camadas included while in the tray).
    const progMenu = (e) => openMenu(e, { title: "Programa", items: [
        { label: c.cur?.screen === "black" ? "Tirar a tela preta" : "Tela preta", title: airDoes("black"), icon: "black", kbd: keyHint("black", letters), onSelect: () => c.toggleScreen("black") },
        { label: c.cur?.screen === "logo" ? "Tirar o logo" : "Mostrar logo", title: airDoes("logo"), icon: "logo", kbd: keyHint("logo", letters), onSelect: () => c.toggleScreen("logo") },
        { label: "Limpar texto", title: airDoes("clear"), icon: "eraser", kbd: keyHint("clear", letters), onSelect: c.clearText },
        { label: "Voltar ao anterior…", icon: "undo", onSelect: () => setOpen("hist") },
        !camadasOn && { label: drawer ? "Fechar Camadas" : "Camadas", icon: "layers", onSelect: () => setDrawer((d) => !d) },
        { label: layout.multiview ? "Ver só o Programa" : "Multiview: várias saídas", icon: "grid", onSelect: toggleMultiview },
        layout.multiview && { label: "Saídas no Multiview", icon: "grid", sub: MV_COUNTS.map((n) => ({ label: n === 1 ? "1 saída" : `${n} saídas`, checked: layout.mvCount === n, onSelect: () => setLayout({ ...layout, mvCount: n }) })) },
        "sep",
        menuItem("encerrar", { air: true, onSelect: () => setOpen("encerrar"), ...(escMode === "off" ? { kbd: undefined } : {}) }, letters),
    ] });
    // The Programa has no header (Rodada E1): the screen's top lines up with
    // the panels beside it, and its caption and controls are the pill inside
    // the screen (ProgramaPill). The papel de parede's one live door is
    // Camadas' Fundo pencil (Rodada B 2026-10-14); with Camadas in the tray
    // the pill's Camadas button opens the drawer that keeps it a click away.
    const programaPill = (
        <ProgramaPill c={c} projectorDown={projectorDown} where={health.onAir} alertLeft={c.training ? "" : alertLeft} alertUnseen={!c.training && alertUnseen}
            camadas={camadasOn ? null : { open: drawer, onToggle: () => setDrawer((d) => !d) }}
            histOpen={open === "hist"} onHist={() => setOpen(open === "hist" ? null : "hist")}
            multiviewOn={Boolean(layout.multiview)} onMultiview={toggleMultiview} onMore={progMenu} onEnd={() => setOpen("encerrar")} />
    );
    const livePanel = (
        <Panel bare className="prog-panel" bodyStyle={{ display: "flex", flexDirection: "column", overflow: "hidden" }}>
            <CenterPanel c={c} logoUrl={logoUrl} projectorDown={projectorDown} player={playerDocked ? playerSlot : null} idleSlot={idleSlot}
                items={kept} multiview={multiview} still={winOpen} pill={programaPill}
                onDropStage={dropStage}
                onProgMenu={progMenu} />
        </Panel>
    );
    // The Prévia: its screen, then the teacher notes (unless the Notas tab
    // is on screen). Enter, a double click or its menu send it.
    const previaPanel = (
        <PreviaPanel c={c} logoUrl={logoUrl} items={kept} notesInTab={panelOnScreen && tabLists.panel.includes("notas")}
            onSend={() => sendStage()} onDropStage={dropStage}
            onShowKind={(page, kind) => outputRules.setRule(page, (r) => ruleWithKind(r, kind))}
            onPrevMenu={(e) => openMenu(e, { title: "Prévia", items: [
                { label: "Limpar a prévia", icon: "x", disabled: !c.prev, onSelect: () => c.setPrev(null, { back: true }) },
                menuItem("enviarAoAr", { air: true, disabled: !c.prev || c.locked, onSelect: () => sendStage() }, letters),
            ] })} />
    );
    // Every module of the culto environment, each built apart from where it
    // goes (the ids are src/lib/console/dock.js's MODULES); the dock places
    // them. The player rides inside the Programa until it is placed.
    const modulePanels = {
        lib: libraryPanel, slides: slidesPanel, programa: livePanel, previa: previaPanel, abas: tabsPanel, setlist: setlistPanel, camadas: camadasPanel, temas: temasPanel, onair: onAirPanel,
        player: <Panel title="Player" className="player-panel">{playerSlot}</Panel>,
    };
    // What the modules draw: a change of it draws again one that failed (Dock.jsx).
    const drawnFrom = [c.live, c.prev, data.songs, data.media, data.pieces, data.themes, items, service, messages];
    const renderModule = (id, fold) => (modulePanels[id] ? React.cloneElement(modulePanels[id], { key: id, fold }) : null);

    // The service clock in the top bar, and how late the item on air runs, at
    // the time the bar's own clock gives (TopBar's Clocks ticks, never the
    // console).
    const playAirIdx = playable.findIndex((i) => i.id === airItemId);
    const svcTimes = service ? plannedTimes(service, playable, showForecast) : null;
    const svcStart = playAirIdx >= 0 ? log[airItemId]?.start : null;
    // Pronto para o culto (owner 2026-11-30, quadro 2 = C; readiness.js): the
    // list under the service clock that checks itself; it opens by itself
    // once, from 30 min before the culto's time, when something needs fixing.
    const [bibles, setBibles] = useState([]);
    useEffect(() => {
        let alive = true;
        installedVersions({ refresh: true }).then((v) => { if (alive) setBibles(Object.keys(v || {}).filter((k) => v[k] > 0)); }).catch(() => {});
        return () => { alive = false; };
    }, [bibleSetup.state, open === "pronto"]); // eslint-disable-line react-hooks/exhaustive-deps
    // The culto every door of Planejar o culto opens (vistoria 2026-12-07,
    // Fase D): the active one; on the shared Setlist, none (the planner's
    // chooser), as the Setlist's own button always did.
    const planId = view.active ? serviceId : null;
    const ready = useMemo(() => readiness({ outputs, service, shared: !view.active, items, media: cultoFiles.media, songs: data.songs, pieces: data.pieces, materials: data.materials, read: data.read, looks: cultoFiles.looks, bibles }), [outputs, service, view.active, items, data.songs, data.pieces, data.materials, data.read.songs, data.read.media, data.read.pieces, data.read.materials, cultoFiles, bibles]); // eslint-disable-line react-hooks/exhaustive-deps
    const readyAt = view.active && service?.date && (service.startTime || service.time) ? new Date(`${service.date}T${service.startTime || service.time}`).getTime() : NaN;
    useEffect(() => {
        if (!Number.isFinite(readyAt) || !ready.problems) return undefined;
        const key = `keryx.ready.shown.${service?.id}.${service?.date}`;
        const check = () => {
            let shown = false;
            try { shown = sessionStorage.getItem(key) === "1"; } catch { /* asked once per page */ }
            if (!opensByItself({ startAt: readyAt, now: Date.now(), problems: ready.problems, shown, busy: busyNow.current() })) return;
            try { sessionStorage.setItem(key, "1"); } catch { /* the page's own flag */ }
            setReadyAuto(true);
            setOpen("pronto");
            announce(`Pronto para o culto: ${ready.problems === 1 ? "1 pendência" : `${ready.problems} pendências`}`);
        };
        check();
        const id = setInterval(check, 30_000);
        return () => clearInterval(id);
    }, [readyAt, ready.problems, service?.id, service?.date, announce]);
    const readyAction = (a) => {
        setOpen(null);
        if (a.kind === "open") openOutput(a.key);
        else if (a.kind === "planner") openPlanner(planId);
        else if (a.kind === "media") openMedia(`select:${a.id}`);
        else if (a.kind === "song") openSong(a.id, { sync: true });
        else if (a.kind === "bibles") setBibleAsk("menu");
        else if (a.kind === "settings") openSettings(a.id);
        else if (a.kind === "notice") openNotice(a.id);
    };
    const svcAt = (now) => {
        const late = service ? serviceTiming({ items: playable, times: svcTimes, airIdx: playAirIdx, startedAt: svcStart, now }).late : 0;
        return serviceClock({ service, seconds: setPlan.seconds, late, now, forecast: showForecast, compact: true });
    };

    // The palette opens centred (owner decision 2026-10-11); the dimmed scrim
    // keeps the console readable behind it.

    const hhmm = (t) => (t ? new Date(t).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "—");

    // The menu bar (owner 2026-10-15, Rodada D4, "Menus novos" = A;
    // src/lib/console/menuBar.js): Culto, Música, Mídia, Ferramentas after
    // KERYX | Bíblia (Ver is the eye, Ajuda the logo's menu: O topo; no Telas
    // menu, Rodada E0); every item is something the console already does.
    // Música › Importar músicas… and Importar uma pasta… use these hidden pickers.
    const church = useChurch();
    const folderRef = useRef(null);
    const filesRef = useRef(null);
    // Ferramentas › Conexões' sync item (menuBar.js syncItem): only what the
    // cloud offers now (cloudView's act), so the poll wakes the console only
    // when that changes.
    const syncAct = useSyncStatusSelect((st) => cloudView(st).act);
    const syncSigning = useSyncStatusSelect((st) => googlePage(st) === "signing");
    const [syncRunning, setSyncRunning] = useState(false);
    // Música › Bíblia › Tema da Bíblia…: the console as it is once the library closes.
    const cNow = useRef(c);
    cNow.current = c;
    const barLayer = playerLayer(c.cur);
    // Ajuda's support items need the desktop app (the browser preview has no data folder or updater).
    const desktopApp = useRef(!keryx.isPreview && Boolean(window.keryxDesktop?.system)).current;
    const helpCall = (op, done) => upd.call(op).then((r) => { const m = done?.(r); if (m) c.say(m); }).catch((err) => c.say(err?.message || "Não foi possível."));
    // Ferramentas › Conexões › GERAR: its red dot while it needs you (D4 = A).
    const gerar = useGerar().status;
    const menus = buildMenus({
        desktop: desktopApp, helpKey: keyHint("help", letters), update: upd.update,
        services: cultosOf(services), serviceId, activeId: active.activeId, itemsCount: items.length, locked: c.locked, training: c.training,
        songId: songInHand(c.prev, c.cur), follow: c.cur?.content?.follow || null, songOnAir: c.cur?.content?.kind === "lyrics" && c.cur.content.ref?.songId,
        playerOn: Boolean(barLayer), playing: Boolean(barLayer && !c.cur[barLayer]?.playback?.paused && !playedOut(c.cur, barLayer)),
        timers: timerChoices(data.timerPresets).map((t) => ({ minutes: t.minutes, label: minutesLabel(t.minutes) })),
        teamUnread, sync: { act: syncAct, running: syncRunning, signing: syncSigning }, gerar,
        act: {
            activate: (id) => active.activate(id ? services.find((s) => s.id === id) || null : null),
            endService: () => active.endService(view.active ? service : null),
            planner: (id) => openPlanner(id),
            settings: (section) => openSettings(section),
            exportPdf: () => { if (service) exportServiceToPdf(view.active ? service : { ...service, date: consoleSetlistRow().date }, items, church, showForecast).then(() => c.say("PDF gerado.")).catch((err) => c.say(err?.message || "Não foi possível gerar o PDF.")); },
            newSong: () => openSong("new"),
            lyricsSearch: () => setOpen("lyrics"),
            importFiles: () => filesRef.current?.click(),
            importFolder: () => folderRef.current?.click(),
            openPackage: () => openPackage(),
            bibleTheme: () => chooseBibleTheme({ getC: () => cNow.current, pick: pickFromLibrary, themes: data.themes }),
            bibleSetup: () => setBibleAsk("menu"),
            teamTab: (id) => openTeam(id),
            syncNow: () => { setSyncRunning(true); syncNow(c.say).catch(() => c.say("Não foi possível sincronizar agora.")).finally(() => setSyncRunning(false)); },
            // As the cloud's popover: Sincronização shows "Termine a entrada no navegador".
            syncSignIn: () => { openSettings("sincronizacao"); signInWithGoogle({ say: c.say, songsHere: data.songs.length, status: currentSyncStatus() }); },
            syncSong: (id) => openSong(id, { sync: true }),
            exportVideo: (id) => exportVideo.open((data.songs || []).find((s) => s.id === id)),
            follow: (action) => c.callOp("content.follow", { action }).catch(() => {}),
            media: (intent) => openMedia(intent),
            backgrounds: () => pickFromLibrary({ manage: true, title: "Fundos" }),
            playerToggle: () => { playerDo.current(barLayer, "toggle"); },
            notices: () => openNotices(),
            newNotice: () => openNotice("new"),
            // The same Aviso rápido box as Ferramentas › Avisos (2026-11-09, A3 = A):
            // the field, the mensagens prontas and Tirar while one is on air.
            quickAlert: () => setOpen("quickalert"),
            stageCue: () => setOpen("stagecue"),
            training: (on) => (on ? c.startTraining() : c.stopTraining()),
            timer: (minutes) => { c.setPrev(stageFromTool("timer", { minutes })); handoffToLiveKeys(); c.say(`Timer de ${minutesLabel(minutes)} na Prévia · Enter envia.`); },
            school: () => openSchool(),
            reports: () => openReports(),
            firstSteps: () => setOpen("passos"),
            shortcuts: () => setOpen("atalhos"),
            whatsNew: () => openWhatsNew(),
            verify: () => setOpen("verificar"),
            diagnostics: () => helpCall("diagnostics", (r) => (r?.file ? DIAGNOSTIC_SAVED : "")),
            report: () => openReport(),
            dataDir: () => helpCall("openDataDir"),
            updateCheck: () => helpCall("updateCheck", (r) => r?.update?.message || ""),
            updateNow: () => updateNow(),
        },
    });
    // The palette's commands (owner 2026-11-09, P4 = A): the screen actions,
    // everything the menu bar holds (its model, so nothing is left out) and
    // Configurações' sections. Only built while the palette is open.
    // The player's ±10 s from the keyboard (HEUR-109): the palette's commands.
    const skipPlayer = (direction) => playerDo.current(barLayer, direction);
    const paletteCommands = open === "palette" ? commandRows(menus, {
        screen: [
            { label: c.cur?.screen === "black" ? "Tirar a tela preta" : "Tela preta", title: airDoes("black"), icon: "black", kbd: keyHint("black", letters), onSelect: () => c.toggleScreen("black") },
            { label: c.cur?.screen === "logo" ? "Tirar o logo" : "Mostrar logo", title: airDoes("logo"), icon: "logo", kbd: keyHint("logo", letters, { bible: env === "biblia" }), onSelect: () => c.toggleScreen("logo") },
            { label: "Limpar texto", title: airDoes("clear"), icon: "eraser", kbd: keyHint("clear", letters, { bible: env === "biblia" }), onSelect: c.clearText },
            menuItem("encerrar", { onSelect: () => setOpen("encerrar"), ...(escMode === "off" ? { kbd: undefined } : {}) }, letters),
            { label: c.locked ? "Destravar telas" : "Travar telas", icon: c.locked ? "unlock" : "lock", onSelect: () => c.setLocked(!c.locked) },
            { label: "Voltar ao anterior…", icon: "undo", onSelect: () => setOpen("hist") },
            { label: layout.multiview ? "Ver só o Programa" : "Multiview: várias saídas", icon: "grid", onSelect: toggleMultiview },
            { label: "Saídas", icon: "monitor", onSelect: () => setOpen("outs") },
            ...(barLayer ? [
                { label: "Voltar 10 segundos", icon: "skip-back", onSelect: () => skipPlayer("back") },
                { label: "Avançar 10 segundos", icon: "skip-fwd", onSelect: () => skipPlayer("forward") },
            ] : []),
            ...(c.cur?.alert ? [{ label: "Tirar o Aviso rápido", icon: "x", onSelect: () => c.callOp("alert.clear").catch(() => {}) }] : []),
        ],
        sections: SECTIONS, onSection: (id) => openSettings(id),
    }) : [];

    // What the window's pages get from the console (WinPages.jsx): the same
    // props a detached page's window gives them, through the relay there.
    const winHost = {
        c, data, logoUrl, askText,
        push: (spec, from) => setWin((s) => winPush(s, spec, from)),
        replaceTop: (props, opts) => { retitled.current = { key: winTopOf(winStateRef.current)?.key, props }; setWin((s) => winReplaceTop(s, props, opts)); },
        sendNow: goStage,
        sendStage: goStage,
        songSaved, materialSaved, addMaterial, noticeToSetlist: (row) => addRowToSetlist(noticeItem(row)),
        addMediaToSetlist: (row) => addStageToSetlist([row].flat().map((file) => stageFromMedia(file, { songs: data.songs, themes: data.themes }))),
        cfg, setCfg, uiLayout, openPanels: () => leaveWin(() => setOpen("ver")), openScreen, openWhatsNew,
        plannerFocus,
    };
    // A page's guard calls this once leaving is allowed: a step of what was
    // leaving (the level goes and the next one is asked), else the page itself.
    const winCloser = (entry) => (all = false) => { if (!winLeaving.left(entry.key, () => leaveTop(false))) leaveTop(Boolean(all)); };
    // One level asked to leave (mode "detach": the page's guard asks, then
    // calls its onClose, winCloser above).
    askLevel.current = (key) => {
        const fn = winRefs.current.get(key)?.current;
        if (fn) return fn("detach");
        const e = win.find((x) => x.key === key);
        if (e) winCloser(e)(false);
        return undefined;
    };
    // After the last level, the page opens in its own window (/Janela) — only
    // after every guard said yes, so "Descartar as mudanças?" comes first (it
    // used to detach the editors without asking).
    const detachTop = () => {
        const pop = detachSpec(win, { section: cfg })?.pop;
        if (!pop) return;
        winLeaving.start(win.slice(-pop).map((e) => e.key), { run: () => {
            // After its guard: Salvar made a new page a row (retitled, DEZ-180).
            const spec = detachSpec(win, { section: cfg, saved: retitled.current });
            const w = window.open(`${window.location.origin}/Janela?${spec.query}`, janelaName(spec.page), "width=1280,height=820");
            if (!w) { c.say("O navegador bloqueou a janela: permita pop-ups para destacar a página."); return; }
            try { w.focus(); } catch { /* another window may refuse focus */ }
        } });
    };
    // Configurações asked from a detached window (console.open).
    const settingsFromOutside = (section) => {
        const { leave, stack } = configFromOutside(winStateRef.current);
        winLeaving.start(leave, { run: () => { setOpen(null); setCfg(section); if (!leave.length) setWin(stack); } });
    };

    // The detached pages (Rodada F5, src/lib/janelaRelay.js): what they put
    // in the Prévia or on air runs here, through the console's own Prévia,
    // sendStage (the history, the log) and songSaved; read through a ref,
    // the latest state. They hear what the Prévia holds now.
    // What a detached window sends: refused, the reason is said here and in
    // that window, where the hand is (console.refused, DEZ-182).
    const refuseTo = (by, message) => { if (by) relaySend("console", "console.refused", { to: by, message }); };
    const sendFor = async (by, stage, opts) => {
        let why = null;
        if (!stage) why = { message: "Nada na prévia." };
        else if (await sendStage(stage, { ...opts, why: (b) => { why = b; } })) return;
        if (!why?.message) return;
        c.say(why.message);
        refuseTo(by, why.message);
    };
    const relayRun = (m) => {
        // A training lost to a reload: its question first (onKey does the same).
        if (relayHeld(m.type, c.lostTraining)) refuseTo(m.by, "O console pergunta se volta ao treino: responda lá primeiro.");
        if (relayHeld(m.type, c.lostTraining)) return;
        switch (m.type) {
            case "prev.set": c.setPrev(m.stage); break;
            // keepPrev (a detached Setlist's Item anterior / Próximo item): the Prévia stays.
            case "stage.send": sendFor(m.by, m.stage, m.keepPrev ? { keepPrev: true } : undefined); break;
            case "prev.send": sendFor(m.by, c.prev); break;
            case "prev.step": selectSlide(m.d); break;
            case "song.saved": songSaved(m.song); break;
            case "material.saved": materialSaved(m.material, m.restyled); break;
            case "setlist.media": {
                const files = new Map(data.media.map((row) => [row.id, row]));
                const stages = (m.mediaIds || [m.mediaId]).map((id) => files.get(id)).filter(Boolean)
                    .map((file) => stageFromMedia(file, { songs: data.songs, themes: data.themes }));
                if (stages.length) addStageToSetlist(stages);
                else c.say("Arquivo não encontrado na Mídia.");
                break;
            }
            case "setlist.material": addMaterial(m.material); break;
            case "setlist.notice": addRowToSetlist(noticeItem(m.notice)); break;
            case "console.open": if (m.what === "novidades") openWhatsNew(); else settingsFromOutside(m.section || "console"); break;
            case "simulation.open": openSimulation(m.path); break;
            case "simulation.ready": publishSimulation(); break;
            // What a training window itself changes (its screen keys, a video's
            // end, an aviso's advance): the practice copy only, never main's.
            case "simulation.op": if (keryx.live.training()) keryx.live.call(m.op, m.args).catch(() => {}); break;
            case "console.hello": tellTraining(); tellPrev(c.prev); tellPages(); relaySend("console", "console.autoplay", { pending: autoplay.pending || null }); relaySend("console", "console.last", { last: c.last || null }); relaySend("console", "console.panels", { placed: placedPanels });
                if (teamAsked.current && setlistAway && Date.now() - teamAsked.current.at < 10000) tellTeam();
                break;
            // A dock panel in a window of its own (Painéis em janela).
            case "layout.patch": setLayout(layoutPatched(layout, m.patch)); break;
            // Pedidos e chat in a window of its own: the tab being read there.
            case "team.reading": if (m.tab && m.module === "setlist") teamAsked.current = null; setReadAway((was) => ({ ...was, [m.module]: m.tab })); break;
            // A page there has changes not saved: its window comes forward to
            // ask, and the panel stays in it when the answer is Continuar.
            case "panel.keep":
                if (m.asking) { if (window.keryxDesktop?.janela) openPanelWindow(m.module); break; }
                openedPanels.current.add(m.module);
                if (!isDetached(layout, m.module)) setLayout(detachModule(layout, m.module));
                c.say(`${panelTitle(m.module)} continua na janela: a página aberta lá tem mudanças não salvas.`);
                break;
            case "panel.closed": openedPanels.current.delete(m.module); if (isDetached(layout, m.module)) setLayout(attachModule(layout, m.module)); break;
            case "autoplay.cancel": autoplay.cancel(); break;
            // Esc in a panel's window with nothing open there (D4 = A): this
            // console ends the air, as its own Esc does; its Desfazer, or the
            // window's (air.undo), puts it back.
            case "air.end": Promise.resolve(c.end()).then((undo) => relaySend("console", "console.ended", { undo: Boolean(undo) })); break;
            case "air.undo": if (!c.undoAir()) c.say("Nada para desfazer."); break;
            case "last.move": c.moveLast(m.d); break;
            case "pages.retry": retryPages(m.id); break;
            default: break;
        }
    };
    const relayRef = useRef(relayRun);
    relayRef.current = relayRun;
    useEffect(() => relayListen("console", (m) => relayRef.current(m)), []);
    // A Prévia the list cannot carry (a theme's example) reads as empty there.
    const tellPrev = (stage) => { if (!relaySend("console", "console.prev", { stage: stage || null })) relaySend("console", "console.prev", { stage: null }); };
    useEffect(() => { tellPrev(c.prev); }, [c.prev]);
    // O modo treino (DEZ-171): the detached windows, which show the real air,
    // stop changing it; said when this page opens too, so a reload lets go
    // (once its question about the lost training is answered).
    const tellTraining = () => { relaySend("console", "console.training", { on: c.training || Boolean(c.lostTraining) }); };
    useEffect(() => { tellTraining(); }, [c.training, Boolean(c.lostTraining)]); // eslint-disable-line react-hooks/exhaustive-deps
    // The Autoplay's countdown, to a Setlist in a window of its own; the item
    // Esc took off, to a Slides there; the modules placed, to Camadas and
    // the Slides there (the themes, the No ar · Prévia tabs).
    useEffect(() => { relaySend("console", "console.autoplay", { pending: autoplay.pending || null }); }, [autoplay.pending]);
    useEffect(() => { relaySend("console", "console.last", { last: c.last || null }); }, [c.last]);
    const placedPanels = leaves(dock.tree);
    const placedKey = placedPanels.join();
    useEffect(() => { relaySend("console", "console.panels", { placed: placedKey ? placedKey.split(",") : [] }); }, [placedKey]);

    // The panels in a window of their own (Painéis em janela, detach.js):
    // the console opens a window for each — when one is detached and when
    // KERYX opens with some (the desktop only: a browser blocks a window it
    // did not open from a click, so there they come back to the console) —
    // and closes it when the panel comes back (Ver, Restaurar, Voltar ao
    // console). Its window closing brings it back: panel.closed above.
    const openedPanels = useRef(new Set());
    const panelsLaunched = useRef(false);
    useEffect(() => {
        if (!layoutReady) return;
        const now = detachedNow ? detachedNow.split(",") : [];
        if (!panelsLaunched.current) {
            panelsLaunched.current = true;
            if (now.length && !window.keryxDesktop?.janela) { setLayout(now.reduce((l, id) => attachModule(l, id), layout)); return; }
        }
        for (const id of now) if (!openedPanels.current.has(id)) { openedPanels.current.add(id); openPanelWindow(id); }
        for (const id of [...openedPanels.current]) {
            if (now.includes(id)) continue;
            openedPanels.current.delete(id);
            relaySend("console", "panel.close", { module: id });
        }
    }, [layoutReady, detachedNow]); // eslint-disable-line react-hooks/exhaustive-deps
    // How far each PDF's pages are: only this window makes them, so a
    // detached Mídia reads the progress from here (Rodada H, HB).
    const tellPages = () => relaySend("console", "pages.progress", { pages: pagesProgressAll() });
    useEffect(() => subscribePagesProgress(() => relaySend("console", "pages.progress", { pages: pagesProgressAll() })), []);

    // THE window, a question or a dialog of its own dims the top bar: a new
    // pedido then floats over it, as before, so its Ver works (toastPlace). A
    // popover's scrim (`open`, the search's included) goes under the notice.
    const barCovered = winOpen || Boolean(confirmReq || ask || reporting || importReq || pkg.open || libReq || bibleAsk);
    const toastAt = toastPlace({ important: c.toastImportant }, !barCovered && (Boolean(open) || !openLayers.any()));
    return (
        <ContextMenuProvider value={openMenu}>
        <LibraryContext.Provider value={pickFromLibrary}>
        <ConfirmContext.Provider value={askConfirm}>
        <ReportContext.Provider value={openReport}>
        <ImportSongsContext.Provider value={openImport}>
        <PackageContext.Provider value={pkg.value}>
        <TrainingContext.Provider value={c.training}>
        <div className={`kx console is-${tier} is-${density} ${c.locked ? "is-locked" : ""} ${editing ? "is-editing" : ""}`} onClick={onMouseClick}>
            <div className="winbar" aria-hidden="true">KERYX<span className="winbar-v">· v{appVersion}</span>{RELEASE_STAGE && <span className="kx-beta">{RELEASE_STAGE}</span>}</div>
            <TopBar editing={editing} onEditLayout={togglePanelEditing} inert={winOpen} menus={menus} env={env} setEnv={setEnv} open={open} setOpen={setOpen} outsLabel={health.status.label} outsCompact={health.status.compact} outsState={health.status.state} logoUrl={logoUrl} unread={upd.unread} team={{ on: teamOn, count: teamUnread.count, open: openPedidos(messages), wave: c.toastImportant && c.toast ? c.toastWave : 0, onToggle: () => (teamOn ? closeTeam() : openTeam()) }} svcAt={svcAt} readyProblems={ready.problems} onPlanner={() => setOpen(open === "pronto" ? null : "pronto")}
                menuKeysOff={barCovered || Boolean(ctxMenu)} notice={<Toast c={c} bar mine={toastAt === "bar"} />}
                // A failing output and Travar telas are the top bar's alerts, in the outputs status's place (owner 2026-12-02, mockup "Alertas das telas · onde mostrar", A: the floating cards covered the Setlist's header). One output alert at a time (outputHealth picks it).
                alerts={alertCards({ banner: health.banner, tries, lastOkAt, hhmm, locked: c.locked, sound: soundStopped })} openMenu={openMenu}
                onAlert={(act) => {
                    if (act === "black" || act === "logo") c.toggleScreen(act);
                    else if (act === "outs") setOpen("outs");
                    else if (act === "reopen" && health.banner) openOutput(health.banner.row.key);
                    else if (act === "forget" && health.banner) forgetOutput(health.banner.row.id);
                    else if (act === "close" && health.banner) closeOutput(health.banner.row.key);
                    else if (act === "unlock") c.setLocked(false);
                    else if (act === "sound") restartSound();
                }} />
            {/* O modo treino (quadro 1 = C): a mode, in the flow like Editar painéis. */}
            {c.training && (
                <div className="kx-banner is-warn train-banner" role="status">
                    <Icon name="play" className="kx-banner-i" />
                    <b className="train-tag">TREINO</b>
                    <span className="kx-sub">as telas da igreja e os celulares não recebem nada</span>
                    {window.keryxDesktop && <SimulateMenu small onPick={openSimulation} />}
                    <span className="kx-spacer" />
                    <button type="button" className="kx-btn kx-banner-main kx-t" onClick={c.stopTraining}>Sair do treino</button>
                </div>
            )}
            {editing && (
                <EditBanner onRestore={() => replaceLayout(restoreHere(), env === "biblia" ? "A Bíblia voltou aos painéis padrão." : "Posições e larguras padrão restauradas.")} onDone={() => setEditing(false)}>
                    {!winOpen && <DockTray dock={envDock} dnd={dockDrag} onChipMenu={moveMenu} />}
                    {!winOpen && (
                        <button type="button" className="kx-btn kx-t dock-preset-btn" aria-haspopup="menu" title="Tamanhos, a faixa No ar e Travar fora da edição"
                            onClick={(e) => openMenu(e, { title: "Opções dos painéis", items: [
                                { head: "Tamanhos" },
                                ...[["free", "Livre"], ["pct", "Por %"], ["exact", "Exato"]].map(([v, label]) => ({ label, checked: dockMode(envDock) === v, onSelect: () => setEnvMode(v) })),
                                ...(env === "culto" ? [{ head: "Faixa No ar" }, ...[["columns", "Sob as colunas"], ["window", "Na janela toda"]].map(([v, label]) => ({ label, checked: layout.onairSpan === v, onSelect: () => setOnairSpan(v) }))] : []),
                                "sep",
                                { label: "Travar fora da edição", checked: envLocked, onSelect: () => setEnvLock(!envLocked) },
                            ] })}>
                            Opções<Icon name="chevron-down" />
                        </button>
                    )}
                    {/* The one-click splits live in a menu, not inline (A4 = A, 2026-11-14: one tighter line). */}
                    {!winOpen && splitNames.length > 0 && (
                        <button type="button" className="kx-btn kx-t dock-preset-btn" aria-haspopup="menu" title={`A divisão do último divisor que você tocou: ${splitNames.join(" · ")}`}
                            onClick={(e) => openMenu(e, { title: `Divisão: ${splitNames.join(" · ")}`, items: [
                                ...presetsForSplit(splitNames.length).map((w) => ({ label: `${weightsLabel(w)} %`, checked: weightsLabel(splitNode.weights) === weightsLabel(w), onSelect: () => setWeights(w) })),
                                { label: "Digitar…", title: "Digitar a porcentagem de cada painel", onSelect: typeWeights },
                            ] })}>
                            <span className="kx-meta">Divisão:</span> <b className="dock-preset-name">{weightsLabel(splitNode.weights)}</b><Icon name="chevron-down" />
                        </button>
                    )}
                    {!winOpen && <DockPresetsBar preset={preset} changed={presetDirty} onSave={savePreset} onSaveAs={savePresetAs} onDelete={deletePreset} problemOf={(name) => nameProblem(presets, name)} openMenu={openMenu} />}
                </EditBanner>
            )}
            {/* Behind THE window nothing takes the focus (C-12); its keys still listen on window. */}
            <main className="main" ref={mainRef} inert={winOpen ? "" : undefined}>
                {env === "biblia" && <PanelGuard name="a Bíblia" resetOn={drawnFrom} frame={(body) => <Panel title="Bíblia" style={{ flex: 1 }}>{body}</Panel>}><BibleEnv onQuickRef={() => setQuick("")} onAddRow={addRowAt} c={c} media={data.media} logoUrl={logoUrl} request={bibleRequest} stageRef={bibleStageRef} apiRef={bibleApiRef} serviceId={serviceId} itemsCount={items.length} ensureService={ensureService} onSend={(s) => sendStage(s)} onEnd={() => setOpen("encerrar")}
                    grid={layout.bibleGrid} setGrid={(v) => setLayout({ ...layout, bibleGrid: v })} onChaptersH={setChaptersFitH} onBooksH={setBooksFitH} onVersesH={setVersesFitH} booksRoom={booksRoom} steps={bibleSteps}
                    readSize={layout.bibleRead} setReadSize={(v) => setLayout({ ...layout, bibleRead: v })} onSettings={openSettings}
                    team={{ fit: teamPlace === "reading" ? teamBox : null, pane: teamPane, onSize: teamSize }}
                    dockProps={{ shown: bibleShown, onShown: setBibleShown, frame: bibleFrame, dock: bibleDock, onDock: setBibleDock, editing, dnd: dockDrag, onChipMenu: moveMenu, onFold, onPickSplit: pickSplit, resetOn: drawnFrom }} /></PanelGuard>}
                {env === "culto" && <DockView frame={dockFrame} dock={dock} dockOpts={dockOpts} onDock={setDock} render={renderModule} editing={editing} dnd={dockDrag} onChipMenu={moveMenu} playerDocked={playerDocked} onFold={onFold} onPickSplit={pickSplit} away={detachedNow ? detachedNow.split(",") : []}
                    onDetach={(id) => setLayout(detachModule(layout, id))} onAttach={(id) => setLayout(attachModule(layout, id))} shown={dockShown} onShown={setDockShown} resetOn={drawnFrom} />}
            </main>

            {/* THE window (Rodada C): one dialog, its pages stacked by
                nav.js — all mounted, only the top shown, so Voltar finds
                the page below as it was. The scrim click asks the top page
                to leave, exactly as Esc does; the bar's (x) closes all. */}
            {winOpen && <div className="scrim is-dim win-scrim" onClick={() => winEsc("esc")} />}
            {winOpen && (
                <div ref={winDialogRef} style={winStyle} className={`win-dialog kx-win ${winKind === "editor" ? "is-editor" : ""} ${winRect ? "is-sized" : ""}`} role="dialog" aria-modal="true" aria-label={PAGE_TITLES[winTop.page]}>
                    <WinEdges dialogRef={winDialogRef} onRect={setWinRect} onDone={(r) => setWinState((st) => withSize(st, winKind, { w: r.w, h: r.h }))} />
                    {win.map((entry, i) => {
                        const active = i === win.length - 1;
                        const page = winPage(entry, { active, escRef: winRef(entry.key), onClose: winCloser(entry) }, winHost);
                        // ⧉ Destacar em janela: on the page on top, when it can stand alone (nav.js detachSpec).
                        const canDetach = active && Boolean(detachSpec(win, { section: cfg }));
                        return (
                            <WinCtx.Provider key={entry.key} value={{ back: entry.back, onBack: () => winEsc("back"), onCloseAll: () => winEsc("all"), onResetSize: resetWinSize, onDetach: canDetach ? detachTop : null }}>
                                <div className="win-page kx-win-page" hidden={!active}>{page}</div>
                            </WinCtx.Provider>
                        );
                    })}
                </div>
            )}
            {libReq && <BackgroundLibrary c={c} request={libReq} onDone={closeLibrary} escRef={libEsc} />}
            {confirmReq && <ConfirmDialog request={confirmReq} onAnswer={answerConfirm} />}
            {open && !readyByItself && <div className={`scrim ${winOpen ? "over-win" : ""} ${open === "palette" || open === "atalhos" || open === "passos" || open === "encerrar" || open === "verificar" || open === "lyrics" || open === "update" || open === "novidades" ? "is-dim" : ""}`} onClick={dismissPopover} />}
            {open === "lyrics" && <LyricsSearch c={c} initial={lyricsQ} onClose={() => setOpen(null)} onImported={(song) => { c.setPrev(stageFromSong(song, {}, data.themes)); openSong(song.id); }} />}
            {open === "quickalert" && (
                <div className="kx-pop qa-pop" role="dialog" aria-label="Aviso rápido">
                    <div className="listhead"><span className="kx-section">Aviso rápido <span className="kx-count">· vai direto às telas</span></span></div>
                    <QuickAlert c={c} data={data} alertLeft={alertLeftInLine} autoFocus />
                </div>
            )}
            {open === "stagecue" && (
                <div className="kx-pop qa-pop" role="dialog" aria-label="Mensagem ao palco">
                    <div className="listhead"><span className="kx-section">Mensagem ao palco <span className="kx-count">· só o Palco, o Pastor e o Púlpito veem</span></span></div>
                    <StageCueBox c={c} autoFocus />
                </div>
            )}
            {open === "verificar" && (
                <div className="verif-overlay">
                    <VerifyView c={c} items={playable} data={data} media={cultoFiles.media} looks={cultoFiles.looks} outputs={health.rows.filter((r) => r.local)} network={network}
                        onIdentify={identifyScreens}
                        onOpenOutput={openOutput} onClose={() => setOpen(null)} onSettings={openSettings} onOpenMedia={openMedia} onAction={readyAction} />
                </div>
            )}
            <MenuBarPop menus={menus} open={open} setOpen={setOpen} />
            <MenusPop menus={menus} open={open} setOpen={setOpen} onAllServices={() => openPlanner(planId)} />
            <input ref={filesRef} type="file" multiple hidden accept={SONG_ACCEPT}
                onChange={(e) => { const files = [...(e.target.files || [])]; e.target.value = ""; if (files.length) openImport(files); }} />
            <input ref={folderRef} type="file" multiple hidden webkitdirectory="" accept={SONG_ACCEPT}
                onChange={(e) => { const files = [...(e.target.files || [])].filter((f) => SONG_FILE.test(f.name)); e.target.value = ""; if (files.length) openImport(files); else c.say("Nenhum arquivo de letra nessa pasta."); }} />
            <Menu open={open} setOpen={setOpen} layout={env === "biblia" ? bibleUiLayout : uiLayout} setLayout={env === "biblia" ? setBibleUiLayout : setUiLayout} modules={env === "biblia" ? BIBLE_MODULES : undefined} envName={env === "biblia" ? "Bíblia" : ""} restoreLayout={restoreLayout} presets={presets} presetId={preset?.id || null} presetDirty={presetDirty} onPickPreset={(id) => { pickPreset(id); setOpen(null); }} editing={editing} onEditLayout={togglePanelEditing} dockLocked={envLocked} onDockLock={setEnvLock} onSettings={openSettings} update={upd.update} onUpdateNow={updateNow} />
            <FirstSteps open={open} setOpen={setOpen} onGo={(id) => { if (id === "planner") openPlanner(planId); else if (id === "search") setOpen("palette"); else if (id === "verify") setOpen("verificar"); else if (id === "outs") setOpen("outs"); }} />
            <WhatsNew open={open} setOpen={setOpen} range={whatsNew} onSeen={whatsNewSeen} />
            <UpdateDialog open={open} setOpen={setOpen} update={upd.update} live={realAir} screens={screensOpen} training={c.training} isBusy={updBusy} announce={announce} call={upd.call} />
            <ReadyPop open={open} ready={ready} byItself={readyByItself} onClose={() => setOpen(null)} onAction={readyAction} onPlanner={() => { setOpen(null); openPlanner(planId); }} onVerify={() => setOpen("verificar")} />
            <SyncPop open={open} setOpen={setOpen} onSettings={openSettings} say={c.say} songsHere={data.songs.length} />
            <Notifications open={open} setOpen={setOpen} notes={upd.notes} update={upd.update} onAction={noteAction} onDismiss={(id) => upd.call("notificationDismiss", { id }).catch(() => {})} onClear={() => upd.call("notificationsClear").catch(() => {})} />
            <Shortcuts open={open} setOpen={setOpen} />
            <Outputs onSimulate={window.keryxDesktop ? openSimulation : null} training={c.training} open={open} setOpen={setOpen} health={health} locked={c.locked} onLock={c.setLocked} onOpen={openOutput} onClose={closeOutput} onForget={forgetOutput} removed={removedOutputs} onRestore={restoreOutput} onIdentify={window.keryxDesktop ? identifyScreens : null} onSettings={openSettings} ruleOf={outputRules.ruleFor} onRule={ruleMenu} displays={monitors} outputs={outputs} onPlace={window.keryxDesktop ? placeOutput : null} netScreens={netScreens} onNetShow={async (id, path, name) => { const err = await showOnScreen(id, path); c.say(err || `${name} vai mostrar ${path === "/" ? "a página inicial" : netScreens.find((s) => s.path === path)?.label || path}.`); }} />
            <TabsMenu open={open} list={tabLists[open?.slice(5)]} onToggle={toggleTabIn} onRestore={(row) => setTabList(row, DEFAULT_TABS[row])} onClose={() => setOpen(null)}
                songLine={songLine} onSongLine={(k, v) => setLayout({ ...layout, [SONG_LINE_KEYS[k]]: v })}
                group={canGroup(libTabNow) ? layout.libGroup?.[libTabNow] === true : null} onGroup={(on) => setLibGroup(libTabNow, on)} />
            <History open={open} setOpen={setOpen} live={c.live} media={data.media} onPick={(s) => c.setPrev(s)} onBack={goBack} anchor={histAnchor} />
            <EndDialog open={open} setOpen={setOpen} onEnd={c.end} />
            <PromptDialog ask={ask} onAnswer={answerAsk} />
            {exportVideo.dialog}
            <ImportSongsDialog request={importReq} onClose={closeImport} onBusy={(busy) => setImportReq((r) => (r ? { ...r, busy } : r))} say={c.say} />
            {pkg.element}
            <ReportDialog open={Boolean(reporting)} mail={reporting?.subject ? reporting : null} onClose={() => setReporting(false)} say={c.say} />
            <BibleSetupDialog open={Boolean(bibleAsk)} first={bibleAsk === "first"} setup={bibleSetup} say={c.say} onClose={() => setBibleAsk(false)} />
            <Palette open={open} setOpen={setOpen} data={data} items={playable} env={env} history={c.live?.history || []} airItemId={airItemId} nextItemId={nextItem?.id || null} bibleVersion={open === "palette" ? bibleVersionWanted() : ""} commands={paletteCommands}
                onPrepare={(s) => (s?.op ? c.setPrev(s) : prepareItem(s, items.indexOf(s)))} onSend={(s) => (s?.op ? sendStage(s) : goItem(s, items.indexOf(s)))}
                onAddSong={addSong} onAddStage={(st) => addStageToSetlist(st)} openReference={openReference} onPrepareReference={prepareReference} onSendReference={sendReference} onAddReference={addReference} onBibleSearch={searchBibleFor} />
            {drawer && !camadasOn && !winOpen && env === "culto" && (() => {
                // Never over the Programa: on the side of it with more room
                // (the dock can put it anywhere), up to its edge.
                const r = programaBox();
                const roomL = r ? r.left - 12 : 360;
                const roomR = r ? window.innerWidth - r.right - 12 : 0;
                const right = roomR > roomL;
                return (
                <div className={`drawer ${right ? "is-right" : ""}`} style={{ width: Math.max(240, Math.min(360, right ? roomR : roomL)) }}>
                    <Panel title="Camadas" actions={<><IconBtn name="plus" title="Adicionar: sobreposição de texto, logo no canto" small onClick={camadasMenu} /><IconBtn name="x" title="Fechar · Esc" small onClick={() => setDrawer(false)} /></>}>
                        <PanelGuard name="o painel Camadas" resetOn={drawnFrom}>{layers}</PanelGuard>
                    </Panel>
                </div>
                );
            })()}
            {quick !== null && env === "biblia" && (
                <BibleQuickJump initial={quick} onCancel={() => setQuick(null)}
                    onPick={(r) => { setQuick(null); setBibleRequest({ book: r.book.name, chapter: r.chapter, verseStart: r.verseStart, verseEnd: r.verseEnd ?? r.verseStart, verses: r.verses, at: Date.now() }); }} />
            )}
            {/* Files dragged from Windows only enter the Mídia (owner 2026-12-19, D1 = A). */}
            <FileDrop media={data.media} confirm={askConfirm} say={c.say} />
            <Toast c={c} mine={toastAt === "float"} />
            {liveRegion}
            <ContextMenuLayer menu={ctxMenu} onClose={closeMenu} />
        </div>
        </TrainingContext.Provider>
        </PackageContext.Provider>
        </ImportSongsContext.Provider>
        </ReportContext.Provider>
        </ConfirmContext.Provider>
        </LibraryContext.Provider>
        </ContextMenuProvider>
    );
}
