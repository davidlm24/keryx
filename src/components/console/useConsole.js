import { chooseSongVersion } from "@/components/console/chooseSongVersion";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { keryx } from "@/api/keryxClient";
import { useLiveState } from "@/hooks/useLiveState";
import { stageOp } from "@/lib/console/stage";
import { undoEndOps, undoneSay, undoVideoLeft } from "@/lib/console/restore";
import { lastFromEnd, lastStays, airKey, airSlideStale, standsIn, behindPrev, prevAfterSend, holdsRestored, restoredSay } from "@/lib/console/lastOnAir";
import { createAsks, sendOps } from "@/lib/console/sendChain";
import { emptyToasts, pushToast, nextToast, dropToast, dropAirUndo, createAirUndo, createToastClock, waitsToBeSeen, replaysWave } from "@/lib/console/toastQueue";
import { lookDefaults, withLookDefaults } from "@/lib/console/lookDefaults";
import { withBackgroundDefaults, backgroundDefaults, backgroundLook, followLook } from "@/lib/console/backgroundPrefs";
import { useBackgroundSettings, useMediaRows, useSongRows, useThemes } from "./useConsoleData";
import { useNoticeMusic } from "./useNoticeMusic";
import { themeForKind, withThemeDefaults, themeBackgroundArgs, themeName, themeFit, themeStyle } from "@/lib/console/themes";
import { styleMetrics } from "@/lib/console/fontMetrics";
import { layerLocked, followIndex, applyOp } from "@shared/live-state.mjs";
import { BATCH, withBatch } from "@shared/live-batch.mjs";
import { coveredStep, stepArgs } from "@/lib/console/airActions";
import { slideJump } from "@/lib/console/slideJump";
import { withManualIntro } from "@/lib/console/content";
import { HAND, noteOpened, noteStayed, STAYS_MS } from "@/lib/console/errorExit";
import { endDue, endArgs, END_SAY, endBefore, endKey, endMissed } from "@/lib/console/songEnd";
import { awakeLook } from "@/lib/console/awake";
import { videoLeaves, videoLeftSay } from "@/lib/console/videoSound";
import { playedOut } from "@/lib/console/player";
import { startLookup } from "@/lib/console/mediaEnd";
import { withTransitions } from "@/lib/console/transitions";
import { givenTo, owedSettings, settingsMark, trainingAfterReload } from "@/lib/console/training";
import { churchAlertLook, sentAlertLook } from "@/lib/outputPrefs";
import { useOutputPref } from "@/hooks/useOutputPref";
import { pagesProgressOf, wantPages } from "@/hooks/usePagesBackfill";
import { useUser, usePrefs, getPrefs } from "@/hooks/useUser";
import { liveIdleLook } from "@shared/idleLook.mjs";
import { usePendingMedia } from "@/hooks/usePendingMedia";
import { pendingUrls, PENDING_SAY } from "@/lib/pendingMedia";
import { LOCKED_SAY, PENDING_SKIP, preparedSay, sendBlock } from "@/lib/console/sendBlock";
import { withItsSound } from "@/lib/console/songBack";
import { sequenceSay } from "@/lib/console/noticeList";
import { noPlaybackSay } from "@/lib/console/songStage";

// The console's own state around the live state. One console, always live:
// every operation goes to the live state (shared/live-state.mjs).
//
// Rehearsing is "Travar telas" (Saídas): with the screens locked (live.locked)
// the console still prepares and browses, nothing new reaches the screens,
// and anything can still come off (Tela preta, Logo, Limpar, Esc). The lock
// is enforced where the document changes (applyOp, in the main process), so
// it holds for every sender; the console only says so first.
//
// The Prévia is a stage, never sent until the operator sends it (a double
// click, Enter, or "Enviar ao ar"). Every other change of what is on screen
// goes through callOp.
// The theme in use, on this computer (localStorage, like the arrangement).
export const THEME_IN_USE_KEY = "keryx.themeInUse";
// The Prévia's stage, for a reload of this window (useConsole; both keys are errorExit.js's).
const [PREV_KEY, LAST_KEY] = HAND;
const readPrev = () => { try { const s = JSON.parse(sessionStorage.getItem(PREV_KEY) || "null"); return s && typeof s === "object" ? s : null; } catch { return null; } };
const writePrev = (stage, key = PREV_KEY) => { try { if (stage) sessionStorage.setItem(key, JSON.stringify(stage)); else sessionStorage.removeItem(key); } catch { /* not remembered */ } };
// The item the Slides column keeps after Esc (src/lib/console/lastOnAir.js),
// kept for a reload like the Prévia (LAST_KEY).
const readLast = () => { try { const s = JSON.parse(sessionStorage.getItem(LAST_KEY) || "null"); return s && typeof s === "object" && Array.isArray(s.slides) ? s : null; } catch { return null; } };
// The modo treino's mark (training.js settingsMark), there while it is on: a
// page that opens again with it lost a training (DEZ-358).
const TRAINING_KEY = "keryx.console.training";
const readTraining = () => { try { return sessionStorage.getItem(TRAINING_KEY); } catch { return null; } };
// The checks before a send (src/lib/console/sendBlock.js, pure).
export { LOCKED_SAY };

// The look every op is stamped with (withThemeDefaults, the Bíblia's
// display preferences, each background's own settings): the console and a
// detached page (src/pages/Janela.jsx) dress what they prepare the same way.
export function useStamp(themeId) {
    // The Bíblia's display preferences (Configurações › Bíblia e músicas,
    // on User), stamped into each passage that goes on air
    // (src/lib/console/lookDefaults.js). The transition is the theme's alone.
    const user = useUser();
    const look = useMemo(() => lookDefaults(user), [user]);
    // Each background's dim and blur (Aparência › Fundos), a starting point
    // for the items that use it. stamp() gives an op the church's defaults;
    // the Prévia renders through it too, so it shows what will go out.
    const { prefs: bgPrefs, read: bgPrefsRead, asked: bgPrefsAsked } = useBackgroundSettings();
    // The default theme (Configurações › Temas e fundos) dresses a song
    // or a passage that has no look of its own, at send time: what is on
    // air never changes by itself (themes.js, withThemeDefaults).
    // A Bible passage takes the Bíblia's own theme (Configurações › Bíblia
    // e músicas, or the Bíblia's Tema button); everything else the songs'.
    const themes = useThemes();
    // One default theme per kind (themes.js themeForKind): Música, Bíblia,
    // Texto and Timer (a tool.show).
    const prefs = usePrefs();
    const kindIds = useMemo(() => ({ bible: prefs.bible_theme_id, text: prefs.text_theme_id, tool: prefs.timer_theme_id }), [prefs.bible_theme_id, prefs.text_theme_id, prefs.timer_theme_id]);
    // A song passed by hand starts as the church chose (Telas e saídas ›
    // Transições, "Música enviada à mão começa com"; withManualIntro).
    // Read off the row (not a pref: the outputs' bundle carries the prefs).
    const manualIntro = ["title", "blank"].includes(user?.manual_intro) ? user.manual_intro : "";
    const stamp = useCallback((op, args) => withManualIntro(op, withBackgroundDefaults(op, withLookDefaults(op, withThemeDefaults(op, args, themeForKind(themes, op === "tool.show" ? "tool" : args?.kind, kindIds, themeId)), look), bgPrefs), manualIntro), [themes, kindIds, themeId, look, bgPrefs, manualIntro]);
    // How much one slide holds with the theme a kind goes out with
    // (themes.js themeFit): the Bíblia's Auto and the theme's "Quando não
    // cabe" cut by it (owner 2026-10-29, F3/F4 = A). pair: "side" | "stack".
    const fitFor = useCallback((kind, pair = null) => {
        const theme = themeForKind(themes, kind, kindIds, themeId);
        return themeFit(theme, { kind, pair, metrics: styleMetrics(themeStyle(theme)) });
    }, [themes, kindIds, themeId]);
    return { stamp, bgPrefs, bgPrefsRead, bgPrefsAsked, fitFor };
}

// A toast: one line, 3 s (6 s for a long one, such as how to send a
// PowerPoint as PDF); with an action ({ label, run, undo? }) a button and
// 8 s, so there is time to reach it. A plain toast said meanwhile waits
// behind an action toast instead of replacing it, and the time stands still
// while the pointer or the focus is on it (holdToast; design audit C-13,
// src/lib/console/toastQueue.js). Running the action closes its toast first.
// undo: Ctrl+Z runs it too (keys.js "undo").
export function useToast() {
    const [toasts, setToasts] = useState(emptyToasts);
    const ids = useRef(0);
    // opts: { ms } how long it shows, when not toastMs's (the Setlist
    // automática's countdown lasts its pause); { replace } a plain toast that
    // takes an action toast's place (its Cancelar answered another way);
    // { important } a new pedido or chat message: 6 s at least, a gold wave
    // round it, and a plain toast never takes its place; { tail } its end that
    // stays when the bar is short (noticeParts).
    const say = useCallback((text, action = null, opts = null) => setToasts((s) => pushToast(s, { id: ++ids.current, text, action, ...(opts?.ms ? { ms: opts.ms } : {}), ...(opts?.replace ? { replace: true } : {}), ...(opts?.important ? { important: true } : {}), ...(opts?.tail ? { tail: opts.tail } : {}) })), []);
    const done = useCallback(() => setToasts(nextToast), []);
    const [clock] = useState(() => createToastClock(done));
    // The toast showing goes now, if it is this one (a countdown overtaken).
    const unsay = useCallback((text) => setToasts((s) => dropToast(s, text)), []);
    // Something new went on air, or another air began (`training`): Esc's
    // Desfazer is over (toastQueue.js).
    const forgetAirUndo = useCallback((opts) => setToasts((s) => dropAirUndo(s, opts)), []);
    const cur = toasts.cur;
    // The important toast's wave: how many times it started (Toast.jsx
    // restarts the rings on each), and whether its time waits to be seen.
    const [wave, setWave] = useState(0);
    // Before the paint: the pointer already over the new one holds it after.
    useLayoutEffect(() => {
        clock.show(cur ? { ms: cur.ms, waits: waitsToBeSeen(cur) } : null);
        return clock.stop;
    }, [cur?.id]); // eslint-disable-line react-hooks/exhaustive-deps
    useEffect(() => {
        setWave(0);
        if (!waitsToBeSeen(cur)) return undefined;
        // Someone at the console when it arrives: the wave plays at once.
        let playedAt = 0;
        const here = () => document.visibilityState === "visible" && document.hasFocus();
        if (here()) { playedAt = Date.now(); setWave(1); }
        // Its time starts at the first sign of someone after it arrived;
        // the wave plays again then if it ran out unseen (toastQueue.js).
        const seen = () => {
            if (document.visibilityState !== "visible") return;
            off();
            if (replaysWave(playedAt, Date.now())) setWave((n) => n + 1);
            clock.seen();
        };
        const kinds = ["focus", "pointermove", "pointerdown", "keydown"];
        const off = () => { kinds.forEach((k) => window.removeEventListener(k, seen, true)); document.removeEventListener("visibilitychange", seen); };
        kinds.forEach((k) => window.addEventListener(k, seen, true));
        document.addEventListener("visibilitychange", seen);
        return off;
    }, [cur?.id]); // eslint-disable-line react-hooks/exhaustive-deps
    const holdToast = clock.hold;
    const toastAction = useMemo(() => (cur?.action ? { ...cur.action, run: () => { done(); cur.action.run(); } } : null), [cur, done]);
    return { toast: cur?.text || null, toastId: cur?.id ?? 0, toastImportant: Boolean(cur?.important), toastTail: cur?.tail || "", toastWave: wave, toastAction, say, unsay, holdToast, forgetAirUndo };
}

// The operations on what is on air that need nothing of the console's own
// state (no Prévia, no history): any window may run them — the console, and
// a detached page (the Escola bíblica walks its slides, Configurações
// changes the idle screen). Travar telas holds in applyOp, whoever sends.
// `heard`: told of every operation asked for here, before it leaves
// (sendChain.js createAsks).
export function useLiveOps(live, say, bgPrefs, heard = null) {
    const locked = Boolean(live?.locked);
    // The church's Transições (Rodada F2), for every window that sends.
    const prefs = usePrefs();
    // The Aviso rápido's look, the church's (owner 2026-11-09, A4 = A):
    // stamped on every alert.show sent here (the Ferramentas panel, the menu, the
    // controle remoto); before it was set, the Projeção's own (churchAlertLook).
    const { pref: projPref } = useOutputPref("/Projection");
    const alertLook = useMemo(() => sentAlertLook(churchAlertLook(prefs.alert_look, projPref?.options)), [prefs.alert_look, projPref]);

    // A background (an item's, an aviso's, the idle wallpaper) brings
    // the dim and blur Aparência › Fundos gave it; already there: kept.
    // A sound that starts, Esc, Limpar, Tela preta and Logo bring the
    // church's Transições (transitions.js): every sender through here
    // (keys, the controle remoto, Tocar todos, a song's playback).
    const dressed = useCallback((op, args) => {
        const sent = op === "alert.show" && args.look === undefined && alertLook ? { ...args, look: alertLook } : args;
        return withTransitions(op, withBackgroundDefaults(op, sent, bgPrefs), prefs);
    }, [bgPrefs, prefs, alertLook]);
    const asked = useCallback(async (op, args) => {
        try { return await keryx.live.call(op, args); } catch (err) {
            say(err?.message || "Não foi possível projetar.");
            throw err;
        }
    }, [say]);
    // One operation on the live state. Resolves with the new document; errors
    // (a refused op while locked, a bad argument) become a toast.
    const liveOp = useCallback((op, args = {}) => { heard?.(op, args); return asked(op, dressed(op, args)); }, [heard, asked, dressed]);
    const callOp = liveOp;
    // Several as ONE change (shared/live-batch.mjs): all of it or nothing, and
    // an Esc is wholly before or wholly after. ops: [{ op, args, optional? }]
    // or [op, args, { ago?, than?, as?, follow?, since? }?].
    const liveOps = useCallback((ops) => {
        const list = ops.map((it) => (Array.isArray(it) ? { op: it[0], args: it[1], ...it[2] } : it));
        return asked(BATCH, { ops: list.map((it) => ({ ...it, args: dressed(it.op, it.args || {}) })) });
    }, [asked, dressed]);

    const moveSlide = useCallback((d) => {
        if (!live?.content) { say("Nada com slides no ar."); return; }
        if (locked) { say(LOCKED_SAY); return; }
        // Under an aviso, a timer or a video nobody would see it move.
        const covered = coveredStep(live, projPref);
        if (covered) { say(covered); return; }
        // `of`: this item, never one that went on air meanwhile (DEZ-412).
        callOp(d > 0 ? "content.next" : "content.prev", stepArgs(live, live.content.startedAt)).catch(() => {});
    }, [live, locked, callOp, say, projPref]);

    const goTo = useCallback((index) => {
        if (locked) { say(LOCKED_SAY); return Promise.resolve(); }
        return callOp("content.goTo", { index, of: live?.content?.startedAt }).catch(() => {});
    }, [live, locked, callOp, say]);

    // 1 to 9 and R (keys.js slideKey): on the song on air, refused as the arrows are.
    const jumpTo = useCallback((to) => {
        const at = slideJump(live?.content, to);
        if (!at) return;
        const no = locked ? LOCKED_SAY : coveredStep(live, projPref) || at.say;
        if (no) say(no); else goTo(at.index);
    }, [live, locked, goTo, say, projPref]);

    // Tela preta / Mostrar logo: emergency actions, they work locked too.
    const toggleScreen = useCallback((which) => {
        const next = live?.screen === which ? "show" : which;
        liveOp("screen.set", { mode: next }).catch(() => {});
    }, [live, liveOp]);

    // Limpar texto: the text layers go (one change, one fade: text.clear);
    // background, logo and media stay.
    const clearText = useCallback(() => callOp("text.clear").catch(() => {}), [callOp]);

    return { projPref, locked, liveOp, callOp, liveOps, moveSlide, goTo, jumpTo, toggleScreen, clearText };
}

export function useConsole() {
    // No ticking clock here: a `now` in `c` re-rendered the whole console
    // every second of the service. What shows the time keeps its own
    // (useLiveNow: the top bar's clocks, the timers, the player, the
    // monitors' ScreenRenderer); a one-off read is keryx.live.now().
    const live = useLiveState();
    // The Prévia survives the console's reload after a crash (sessionStorage
    // lives as long as this window: a reopened KERYX starts empty), but not
    // two falls in a row soon after opening (errorExit.js).
    const [prev, setPrevState] = useState(() => { noteOpened(); return readPrev(); });
    useEffect(() => { const t = setTimeout(noteStayed, STAYS_MS); return () => clearTimeout(t); }, []);
    useEffect(() => { writePrev(prev); }, [prev]);
    // The item a "slide no ar" took the Prévia from (audit 2026-11-26,
    // UX-002): jumping to the chorus of the song on air (a click or double
    // click in No ar, ↑/↓) lost the song prepared next. It comes back when
    // that slide has done its job (sent, or the air moved on).
    const behind = useRef(null);
    // The Prévia now, also between a change and the render that shows it.
    const prevRef = useRef(prev);
    prevRef.current = prev;
    const putPrev = useCallback((stage) => { prevRef.current = stage; setPrevState(stage); }, []);
    // The stage being sent, and the item that came back by itself: the Enter
    // meant for the slide in front of it must not send it (holdsRestored).
    const sending = useRef(null);
    const restored = useRef(null);
    // Only over a "slide no ar": the send and the air's echo may both ask,
    // and the second must not clear the item the first brought back.
    const restoreBehind = useCallback((back, by) => {
        behind.current = null;
        restored.current = back ? { id: back.id, at: Date.now(), by } : null;
        putPrev(back);
    }, [putPrev]);
    // Media files the sync between the church's computers has not brought
    // yet: an item that needs one is not sent (src/lib/pendingMedia.js).
    const pending = usePendingMedia();
    // The theme in use (owner's decisions 2026-10-13/14): the one last
    // clicked in Camadas › Temas. It dresses everything sent until someone
    // changes it (Música in themeForKind); choosing a culto with a theme of
    // its own replaces it (Console.jsx, themeInUseSeed). Kept on this
    // computer: lost when KERYX reopened, the next song went out over the
    // Fundo do culto (review 2026-10-14). null = the default theme.
    const [themeId, setThemeIdState] = useState(() => { try { return localStorage.getItem(THEME_IN_USE_KEY) || null; } catch { return null; } });
    const setThemeId = useCallback((id) => {
        setThemeIdState(id || null);
        try { if (id) localStorage.setItem(THEME_IN_USE_KEY, id); else localStorage.removeItem(THEME_IN_USE_KEY); } catch { /* not remembered */ }
    }, []);
    // Temas or Camadas in a window of their own (Painéis em janela) write it
    // there: this console follows.
    useEffect(() => {
        const on = (e) => { if (e.key === null || e.key === THEME_IN_USE_KEY) { try { setThemeIdState(localStorage.getItem(THEME_IN_USE_KEY) || null); } catch { /* keeps its own */ } } };
        window.addEventListener("storage", on);
        return () => window.removeEventListener("storage", on);
    }, []);
    const { stamp, bgPrefs, bgPrefsRead, bgPrefsAsked, fitFor } = useStamp(themeId);
    const { toast, toastId, toastImportant, toastTail, toastWave, toastAction, say, unsay, holdToast, forgetAirUndo: dropAirToast } = useToast();
    // What the last Encerrar can put back (the phone and a panel in its own
    // window ask for it by undoAir; the toast's Desfazer is the same).
    const [airUndo] = useState(() => createAirUndo());
    const forgetAirUndo = useCallback((opts) => { airUndo.forget(); dropAirToast(opts); }, [airUndo, dropAirToast]);
    const undoAir = useCallback(() => { const ran = airUndo.run(); if (ran) dropAirToast(); return ran; }, [airUndo, dropAirToast]);
    // What was asked for, in order (sendChain.js): a send that waited for
    // something first does not go after an Esc or over a newer one.
    const [asks] = useState(createAsks);
    const { projPref, locked, liveOp, callOp, liveOps, moveSlide, goTo, jumpTo, toggleScreen } = useLiveOps(live, say, bgPrefs, asks.heard);
    // The player's music waits while an aviso plays its own.
    useNoticeMusic(live, liveOps);

    // Esc takes the song off the screens, not out of the Slides column
    // (owner 2026-10-23, Rodada Q7): the item whose slides were on air is
    // kept as `last` until something new goes on air or the Prévia holds an
    // item (lastStays). Only the key of what is on air is watched: reading
    // `last` there would drop it in the moment before the live state shows
    // the change that made it.
    const [last, setLastState] = useState(readLast);
    useEffect(() => { writePrev(last, LAST_KEY); }, [last]);
    const key = airKey(live);
    useEffect(() => { if (live) setLastState((l) => (l && l.key !== key ? null : l)); }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
    const handHeld = Boolean(prev && !prev.theme && prev.slides?.length);
    useEffect(() => { if (handHeld) setLastState(null); }, [handHeld]);
    const keepLast = useCallback((before, after) => { const l = lastFromEnd(before, after); if (l) setLastState(l); }, []);
    // Anterior / Próximo under the kept item move the slide marked "parou aqui".
    const moveLast = useCallback((d) => setLastState((l) => {
        if (!l) return l;
        const i = Math.max(0, Math.min(l.slides.length - 1, l.stopped + d));
        return { ...l, stopped: i, index: i };
    }), []);
    // Limpar texto (C) keeps the item the same way when it took text slides
    // off (the same rule: slides were on air).
    const clearText = useCallback(() => {
        const before = live;
        return callOp("text.clear").then((after) => keepLast(before, after)).catch(() => {});
    }, [live, callOp, keepLast]);

    // The idle wallpaper follows its settings: editing its dim or blur in
    // Fundos (or the settings loading after it was applied) updates the
    // screens that show it. Never by a list not read yet.
    useEffect(() => {
        if (!bgPrefsRead || live?.idle !== "background" || !live.idleUrl) return;
        const { dim, blur } = backgroundDefaults(bgPrefs, live.idleUrl);
        if (dim === (live.idleDim ?? null) && blur === (live.idleBlur ?? null)) return;
        keryx.live.call("idle.set", { mode: "background", url: live.idleUrl, dim, blur }).catch(() => {});
    }, [live?.idle, live?.idleUrl, live?.idleDim, live?.idleBlur, bgPrefs, bgPrefsRead]);

    // The Tela ociosa's look follows the church's (Editor de telas › Tela
    // ociosa saves User.idle_look, which also syncs between computers): this
    // console puts it on the screens, with the church's name written in for
    // "Nome da igreja", so a rename, an edit from a detached window or from
    // another computer reaches the screens. Not before the profile is read,
    // nor while the sync still brings its picture: a screen that asked for the
    // file too early would not ask again (the look before stays until then).
    const idleUser = useUser();
    const idleWanted = idleUser ? JSON.stringify(liveIdleLook(idleUser.idle_look, idleUser.church_name || "")) : null;
    const idleOnAir = JSON.stringify(live?.idleLook ?? null);
    const idleComing = pendingUrls(idleUser?.idle_look, pending).length > 0;
    useEffect(() => {
        if (idleWanted === null || !live || idleComing || idleWanted === idleOnAir) return;
        keryx.live.call("idle.look", { look: JSON.parse(idleWanted) }).catch(() => {});
    }, [idleWanted, idleOnAir, idleComing, Boolean(live)]); // eslint-disable-line react-hooks/exhaustive-deps

    // The Fundo on air follows its picture's settings (the library is the one
    // place to set dim, blur, fit and position, 2026-10-13): when they change,
    // the Fundo showing that picture takes them at once. Only on a change of
    // the settings — a theme that brought its own dim keeps it until then
    // (followLook: that one alone) — and never past Camadas' padlock.
    const liveRef = useRef(live);
    liveRef.current = live;
    // O modo treino (startTraining, below).
    const [training, setTraining] = useState(() => Boolean(keryx.live.training?.()));
    // Letra automática (owner 2026-10-15, Rodada D4): while the song on air
    // follows its video, its playback or the live clock, the console moves
    // the slide when the source passes a mark (content.goTo auto: the
    // follower's own move never re-syncs). Only this window does it; locked,
    // the screens keep their slide.
    const follow = live?.content?.follow;
    const following = Boolean(follow && !follow.paused) && !live?.locked;
    useEffect(() => {
        if (!following) return undefined;
        let asked = null;
        const awake = awakeLook();
        const tick = () => {
            if (!awake()) return;
            const cur = liveRef.current;
            const i = followIndex(cur, keryx.live.now());
            // -1: the introduction (only the background until the first mark).
            const at = cur?.content?.intro ? -1 : cur?.content?.index;
            if (i === null || i === at) { asked = null; return; }
            if (i === asked) return;
            asked = i;
            const of = cur.content.startedAt;
            keryx.live.call("content.goTo", i < 0 ? { index: 0, auto: true, intro: true, of } : { index: i, auto: true, of }).catch(() => {});
        };
        tick();
        const id = setInterval(tick, 150);
        return () => clearInterval(id);
    }, [following, follow]);
    const seenPrefs = useRef({});
    useEffect(() => {
        // The first list read is not a change (DEZ-281).
        if (!bgPrefsRead) return;
        // Changed while training: the church's Fundo takes it on leaving (DEZ-011).
        const { was: prev, given } = givenTo(seenPrefs.current, bgPrefs, training);
        seenPrefs.current = given;
        if (!prev || prev === bgPrefs) return;
        const cur = keryx.live.current() || liveRef.current;
        const bg = cur?.background;
        if (!bg || layerLocked(cur, "background")) return;
        const next = followLook(bg, backgroundLook(prev, bg.value), backgroundLook(bgPrefs, bg.value));
        if (next) keryx.live.call("background.set", next).catch(() => {});
    }, [bgPrefs, bgPrefsRead, training]);

    // back: clearing a stand-in (null) gives back the item behind it. -> what
    // was put and what it said; nothing when the versions' question was left.
    // `library`: the songs and the Mídia as the lists have them (Console.jsx
    // fills it): a song brought back finds its sound there (songBack.js).
    const library = useRef({});
    const setPrev = useCallback(async (stage, { back = false } = {}) => {
        if (stage?.versions) { stage = await chooseSongVersion(stage); if (!stage) return; }
        stage = withItsSound(stage, library.current);
        const said = preparedSay(stage, pending, prevRef.current);
        if (said) say(said);
        // A PowerPoint, or a PDF whose pages are being made (or could not
        // be): no toast, the Prévia says it over its screen and keeps saying
        // it until the pages are ready (presentationPreviewStatus; Rodada H).
        // A slide of the air, or a theme's example, over a prepared item keeps
        // that item behind it.
        const was = prevRef.current;
        const kept = behindPrev(stage, was, behind.current);
        if (!stage && back && standsIn(was)) stage = behind.current;
        behind.current = kept;
        restored.current = null;
        putPrev(stage);
        return { stage, said };
    }, [say, pending, putPrev]);

    // A "slide no ar" whose item left the air, or whose slide is on air now,
    // goes, and the item behind it comes back (UX-001, UX-002).
    const airContent = live?.content || null;
    useEffect(() => {
        if (!airSlideStale(prev, airContent) || !prevRef.current?.airSlide) return;
        // Its own send may be what the air echoes; the item just sent from a
        // list never comes back.
        const back = behind.current && behind.current.id !== sending.current?.id ? behind.current : null;
        restoreBehind(back, sending.current?.airSlide ? "sent" : "air");
    }, [prev, airContent?.startedAt, airContent?.index, Boolean(airContent), restoreBehind]); // eslint-disable-line react-hooks/exhaustive-deps

    // Desfazer of what was sent over a video (send, videoSound.js): its picture
    // back on the screens at the second it is, what was sent off (restore.js).
    const startRows = useRef([]);
    startRows.current = [useMediaRows(), useSongRows()];
    const undoVideo = useCallback(async (before, after) => {
        const live = keryx.live.current() || liveRef.current;
        if (live?.locked) { say(LOCKED_SAY); return; }
        try {
            await liveOps(undoVideoLeft(live, { before, after, now: keryx.live.now(), startOf: startLookup(...startRows.current) }));
        } catch { /* liveOps said why */ }
    }, [liveOps, say]);

    // Send: the Prévia (or the stage given) goes to the screens. Resolves
    // true when it went. The Prévia goes only when it is what was sent (audit
    // 2026-11-26, UX-023: a verse sent from the search, or anything sent from
    // elsewhere — the controle remoto, the Setlist's footer, the Autoplay —,
    // took away the song prepared next); a "slide no ar" sent gives it back to
    // the item behind it. why: told why it did not go ({ status, code,
    // message }) instead of the toast. (keepPrev, still passed by some
    // senders, is now how every send behaves.) asked: the ticket of a send
    // that waited for something first (`ask`); dropped when it may no longer
    // go. serviceId: the culto the console shows (the session it is sent in,
    // liveSession.js). Everything it does is ONE change (sendOps, liveOps).
    const { ask, may: mayGo } = asks;
    // What is in the operator's hands this instant (a passage that took
    // seconds to read asks what changed: sendChain.js createWanted).
    const inHand = useCallback(() => ({ prev: prevRef.current, live: keryx.live.current() || liveRef.current }), []);
    const send = useCallback(async (stage = prev, { why = null, asked = null, serviceId = null } = {}) => {
        const refused = (b) => { if (why) why(b); else say(b.message); return false; };
        const ticket = asked || asks.ask();
        if (!asks.may(ticket)) return false;
        const live = keryx.live.current() || liveRef.current;
        const locked = Boolean(live?.locked);
        const block = sendBlock(stage, { locked, pending, progress: pagesProgressOf(stage?.args?.id) });
        if (block?.code === "blocked") wantPages(`send ${stage.args?.id}`, [stage.args?.id]);
        if (block) return refused(block);
        // A slide of an item no longer on air (it goes from the Prévia by itself).
        if (stage.airSlide && stage.airAt && stage.airAt !== live?.content?.startedAt) return refused({ status: 409, message: "O item no ar mudou." });
        const was = prevRef.current;
        // From the Prévia itself (Enter, its button), never a send that names
        // its item: the one that came back by itself waits for another press.
        if ((stage === prev || stage === was) && holdsRestored(restored.current, stage, Date.now())) {
            if (restored.current.by === "air") restored.current = null;
            return refused({ status: 409, message: restoredSay(stage) });
        }
        const sent = stage;
        const clearPrev = () => {
            const now = prevRef.current;
            const next = prevAfterSend(now, { sent, was, behind: behind.current });
            if (next !== now) { if (standsIn(now)) restoreBehind(next, "sent"); else { restored.current = null; putPrev(next); } }
            else if (behind.current?.id === sent.id) behind.current = null;
        };
        // A theme's example (Camadas › Temas, nothing on air): sending it uses
        // the theme — its background on the Fundo (not past the padlock) —
        // never the example text.
        if (stage.theme) {
            const bg = themeBackgroundArgs(stage.theme);
            try { if (bg && !layerLocked(live, "background")) await callOp("background.set", bg); } catch { return false; }
            setThemeId(stage.theme.id);
            clearPrev();
            say(themeName(stage.theme, "") ? `Tema ${themeName(stage.theme)} em uso.` : "Tema em uso.");
            return true;
        }
        stage = withItsSound(stage, library.current);
        const [op, stageArgs] = stageOp(stage);
        const args = stamp(op, stageArgs);
        // The theme that dresses it may bring a background still coming.
        if (pendingUrls(args, pending, PENDING_SKIP).length) return refused({ status: 409, code: "syncing", message: PENDING_SAY });
        // What it does to a video on the screens (videoSound.js): sound only,
        // as the player's eye does, or off (sendOps does it, first).
        const left = videoLeaves(op, stage, live);
        let shown = null;
        try {
            const ops = sendOps(stage, { op, args, live, serviceId, now: keryx.live.now() });
            const cover = asks.cover(ticket);
            if (cover) ops.push({ op: "screen.set", args: { mode: cover } });
            asks.went(ticket);
            sending.current = sent;
            shown = await liveOps(ops);
        } catch (err) {
            // liveOps said why on the console; the sender hears it too.
            why?.({ status: err?.status || 409, code: err?.status === 423 ? "locked" : undefined, message: err?.message || "Não foi para o ar." });
            return false;
        } finally { if (sending.current === sent) sending.current = null; }
        clearPrev();
        forgetAirUndo();
        const gone = videoLeftSay(left, stage, live);
        if (gone) say(gone, { label: "Desfazer", undo: true, sent: true, run: () => undoVideo(live, shown) });
        // A song whose playback is not here went with its lyrics alone (songStage.js).
        // An aviso that never ends stayed out of the sequence (noticeList.js).
        const told = noPlaybackSay(stage, { sent: true }) || sequenceSay(stage);
        if (told) say(told);
        return true;
    }, [prev, asks, callOp, liveOps, say, stamp, setThemeId, pending, undoVideo, forgetAirUndo, restoreBehind, putPrev]);

    // Desfazer (the toast after Esc / Encerrar): what the screens showed goes
    // straight back, and the player's music at the second Esc stopped it
    // (`endedAt`, src/lib/console/restore.js). Not while locked: putting
    // something on air is what the lock refuses. `kept`: what a song's Fim
    // left on air (undoEndOps).
    const undoEnd = useCallback(async (before, endedAt, kept = null) => {
        if (locked) { say(LOCKED_SAY); return; }
        try {
            await liveOps(undoEndOps(before, endedAt, kept, startLookup(...startRows.current), keryx.live.current() || liveRef.current));
            say(undoneSay(before, kept));
        } catch { /* liveOps said why */ }
    }, [locked, liveOps, say]);

    // Encerrar (Esc, at once; the button, after asking): everything on the
    // main projector and the video screens goes, and the player's music
    // (owner 2026-10-17, Rodada G3); background, logo, overlays and the alert
    // have their own controls. The toast offers Desfazer (owner's decision
    // 2026-10-10). `by`: who asked, when not this console ("Celular"); then a
    // refusal is thrown back to it. Resolves whether Desfazer is offered.
    // `ended` (the song reached its Fim, songEnd.js): the same end, its sound
    // fading over the song's own fade, marked as an end for the Autoplay.
    const end = useCallback(async ({ by, ended = false } = {}) => {
        const before = liveRef.current || live;
        let after;
        try { after = await callOp("clear", ended ? endArgs(before) : undefined); } catch (err) { if (by) throw err; return; }
        // A Fim that arrived late (something else is on air already) ended nothing.
        if (ended && after?.content) return;
        keepLast(before, after);
        // A fundo musical plays on through Esc (owner 2026-12-01): the toast
        // says so, unless it had already played out.
        const plays = before?.audio?.bed && !playedOut(before, "audio");
        const what = plays ? "projeção encerrada; o fundo musical continua." : before?.audio && !before.audio.bed ? "projeção encerrada e música parada." : "projeção encerrada.";
        const message = ended ? END_SAY : by ? `${by}: ${what}` : what[0].toUpperCase() + what.slice(1);
        const endedAt = after?.updatedAt;
        const kept = ended ? after : null;
        const undo = undoEndOps(before, endedAt, kept).length > 0;
        if (undo) {
            const run = () => { airUndo.forget(); undoEnd(before, endedAt, kept); };
            airUndo.keep(run);
            say(message, { label: "Desfazer", undo: true, air: true, run });
        } else say(message);
        // Whether Desfazer can put it back (the controle remoto says so).
        return undo;
    }, [live, callOp, say, undoEnd, keepLast, airUndo]);

    // The song's Fim (owner 2026-11-12): while its media plays, the console
    // ends it when it CROSSES the mark (seen before it, then at or past it),
    // once per song sent and per Fim (endKey) — whether the letra automática
    // runs or not, locked or not (an end works locked). Put back at or past
    // the Fim (Desfazer of that end, a seek past it), the song plays on. A
    // page that has just opened (its first live state) also ends one that
    // crossed it meanwhile (endMissed).
    const fim = endKey(live);
    const endRef = useRef(end);
    endRef.current = end;
    const opened = useRef(false);
    useEffect(() => {
        if (!fim) return undefined;
        let done = false;
        let armed = !opened.current && endMissed(liveRef.current, keryx.live.now());
        const awake = awakeLook();
        const tick = () => {
            if (done || !awake()) return;
            const at = keryx.live.now();
            if (endBefore(liveRef.current, at)) { armed = true; return; }
            if (!armed || !endDue(liveRef.current, at)) return;
            done = true;
            endRef.current({ ended: true });
        };
        tick();
        const id = setInterval(tick, 150);
        return () => clearInterval(id);
    }, [fim]);
    useEffect(() => { if (live) opened.current = true; }, [live]);

    // O modo treino (owner 2026-11-30, quadro 1 = C): the whole console works
    // on a copy of the air (keryx.live.train, liveClient.js) that never
    // reaches the screens or the phones; leaving drops it. Only in this
    // window, only in memory: a reload ends it too. Desfazer of what was on
    // the other side never crosses over, nor does a send still waiting.
    // A training this page lost by opening again (Console.jsx asks; no key
    // sends until answered), and the church's settings as it found them
    // (owedSettings).
    const [lostTraining, setLostTraining] = useState(() => trainingAfterReload({ flag: readTraining(), training }));
    const trainingFrom = useRef(lostTraining?.from || null);
    const startTraining = useCallback(() => {
        if (!keryx.live.train?.(withBatch(applyOp))) { say("O treino começa quando o console terminar de abrir."); return false; }
        asks.drop();
        forgetAirUndo({ training: true });
        trainingFrom.current ||= settingsMark(getPrefs());
        writePrev(trainingFrom.current, TRAINING_KEY);
        setLostTraining(null);
        setTraining(true);
        say("Treino: use o console à vontade. As telas da igreja e os celulares continuam no que estava.");
        return true;
    }, [say, forgetAirUndo, asks]);
    const stopTraining = useCallback(() => {
        keryx.live.untrain?.();
        asks.drop();
        forgetAirUndo({ training: true });
        setTraining(false);
        say("Treino encerrado: nada dele ficou nas telas.");
        for (const [op, args] of owedSettings(trainingFrom.current, getPrefs())) liveOp(op, args).catch(() => {});
        trainingFrom.current = null;
        writePrev(null, TRAINING_KEY);
        setLostTraining(null);
    }, [say, forgetAirUndo, liveOp, asks]);

    // Travar telas / Destravar (Saídas, the banner).
    const setLocked = useCallback((on) => {
        liveOp("screens.lock", { locked: Boolean(on) })
            .then(() => say(on ? "Telas travadas: prepare à vontade, nada novo vai às telas." : "Telas destravadas: enviar volta a mudar as telas."))
            .catch(() => {});
    }, [liveOp, say]);

    return { live, cur: live, bgPrefs, bgPrefsAsked, fitFor, themeId, setThemeId, projPref, locked, setLocked, training, startTraining, stopTraining, lostTraining, prev, setPrev, library, last: lastStays(last, live, handHeld) ? last : null, moveLast, send, ask, mayGo, inHand, moveSlide, goTo, jumpTo, toggleScreen, clearText, end, undoEnd, undoAir, callOp, liveOp, liveOps, stamp, toast, toastId, toastImportant, toastTail, toastWave, toastAction, say, unsay, holdToast };
}
