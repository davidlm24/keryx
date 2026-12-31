import { useCallback, useEffect, useRef, useState } from "react";
import { keryx } from "@/api/keryxClient";
import { remoteCall } from "@/lib/console/remoteClient";
import { STALE_MS, STATE_EVERY_MS, UNDO_MS } from "@/lib/network/remoteView";
import { startAwake } from "@/lib/network/keepAwake";

const signIn = () => { window.location.href = "/lan/remote-code"; };

// How long the wake-ups of one return from the background are gathered.
const WAKE_MS = 300;

// What only the console knows (the Setlist, the next item, the timers, the
// Bíblia's edition…): `state`, asked on mount, when the phone comes back on
// screen or online, when the link drops, when what is on air changes, and
// every 20 s while it is on screen — never pushed (shared/remoteProtocol.json,
// notes.split).
// gate: "off" (the remote was turned off) | "closed" (no console) | null.
export function usePhoneState(live) {
    const [state, setState] = useState(null);
    const [gate, setGate] = useState(null);
    const app = useRef(null);
    const read = useCallback(async () => {
        const r = await remoteCall("state");
        if (r.signedOut) return signIn();
        if (r.off) return setGate("off");
        if (r.closed) return setGate("closed");
        // Even `state` refused: a phone with no role, so no page (roleOf).
        if (r.code === "forbidden") return setState({});
        if (!r.ok || !r.result) return;
        setGate(null);
        // A new KERYX on the computer: this page may be old.
        if (app.current && r.result.app && r.result.app !== app.current) return window.location.reload();
        app.current = r.result.app || app.current;
        setState((prev) => (prev && r.result.rev != null && prev.rev === r.result.rev ? prev : r.result));
    }, []);
    // Coming back from the background fires visibilitychange, pageshow and
    // online together, and the event stream's reconnect changes airKey: each
    // read at once filled the phone's 4 waiting calls (lan.cjs
    // createRemoteGate) and the pedidos stuck (31/10). They become one read.
    const timer = useRef(null);
    const readSoon = useCallback(() => {
        clearTimeout(timer.current);
        timer.current = setTimeout(read, WAKE_MS);
    }, [read]);
    const airKey = `${live?.session?.itemId || ""}|${live?.screen || ""}|${live?.locked ? 1 : 0}|${live?.content?.startedAt || ""}`;
    const mounted = useRef(false);
    useEffect(() => {
        if (mounted.current) return readSoon();
        mounted.current = true;
        read();
        return undefined;
    }, [airKey, read, readSoon]);
    useEffect(() => {
        const visible = () => document.visibilityState === "visible";
        const wake = () => { if (visible()) readSoon(); };
        const id = setInterval(wake, STATE_EVERY_MS);
        document.addEventListener("visibilitychange", wake);
        window.addEventListener("pageshow", wake);
        window.addEventListener("online", wake);
        // The link just dropped. A phone signed out by the computer (a new code,
        // the door closed) is refused its stream, which never opens to say so.
        const unlink = keryx.connection.subscribe((c) => { if (c.phase === "reconnecting" && c.attempt === 1) wake(); });
        return () => {
            unlink();
            clearTimeout(timer.current);
            clearInterval(id);
            document.removeEventListener("visibilitychange", wake);
            window.removeEventListener("pageshow", wake);
            window.removeEventListener("online", wake);
        };
    }, [read]);
    return { state, gate, setGate, refresh: read };
}

// No frame from the computer for 25 s (live changes and the hb every 10 s):
// the link is dead even when the socket says otherwise.
export function useStale() {
    const [stale, setStale] = useState(false);
    useEffect(() => {
        const check = () => {
            const at = keryx.connection.lastEventAt();
            setStale(at > 0 && Date.now() - at > STALE_MS);
        };
        const id = setInterval(check, 2000);
        return () => clearInterval(id);
    }, []);
    return stale;
}

// One command at a time per control: the control pressed is busy (and a
// second tap on it is ignored) until its answer; every other control stays
// as it was. Only a refusal shows in a toast (and Encerrar's): what went
// well shows on the page itself (owner's vistoria 2026-11-07: "Próximo
// slide." was noise over the controls). Nothing is ever sent again by itself.
export function useCommands({ setGate, refresh }) {
    const inflight = useRef(new Set());
    const [busy, setBusy] = useState(() => new Set());
    const [toast, setToast] = useState(null);
    const [unknown, setUnknown] = useState(false);
    // The phone's last Encerrar tudo: its Desfazer stays on the button (M5).
    const [ended, setEnded] = useState(null);
    const timer = useRef(null);
    const say = useCallback((text, { bad = false, undo = false } = {}) => {
        clearTimeout(timer.current);
        setToast({ id: Date.now(), text, bad, undo });
        timer.current = setTimeout(() => setToast(null), undo ? UNDO_MS : bad ? 4500 : 3200);
    }, []);
    useEffect(() => () => clearTimeout(timer.current), []);
    const run = useCallback(async (key, action, args = {}) => {
        if (inflight.current.has(key)) return null;
        inflight.current.add(key);
        setBusy(new Set(inflight.current));
        let r;
        try {
            // A slide moved is of the item on this page now (DEZ-412).
            const of = /^(next|prev|goto)$/.test(action) && keryx.live.current()?.content?.startedAt;
            r = await remoteCall(action, of ? { ...args, of } : args);
        } finally {
            inflight.current.delete(key);
            setBusy(new Set(inflight.current));
        }
        if (r.signedOut) { signIn(); return r; }
        if (r.off) { setGate("off"); return r; }
        if (r.closed) { setGate("closed"); return r; }
        setUnknown(Boolean(r.unknown));
        // What was tapped is gone from the computer: the Setlist drawn here is old.
        if (r.code === "not_found") refresh();
        // Only after a real tap: before one, Chrome blocks the call and logs it.
        if (navigator.vibrate && navigator.userActivation?.hasBeenActive !== false) try { navigator.vibrate(r.ok ? 15 : [30, 40, 30]); } catch { /* no vibration */ }
        // An unknown outcome is the banner's ("Não sei se foi"), not a toast too.
        if (!r.ok) { if (!r.unknown) say(r.message, { bad: true }); else setToast(null); }
        else if (action === "end") { say("Projeção encerrada."); setEnded({ at: Date.now(), undo: Boolean(r.result?.undo) }); }
        if (r.ok && action !== "end") setEnded(null);
        return r;
    }, [say, setGate, refresh]);
    return { busy, run, say, toast, closeToast: () => setToast(null), unknown, clearUnknown: () => setUnknown(false), ended };
}

// "Manter a tela ligada" (owner's pick: opt-in): the silent loop or the
// Wake Lock of src/lib/network/keepAwake.js, started by the tap that turns
// it on, as phones ask.
export function useKeepAwake() {
    const [on, setOn] = useState(false);
    const release = useRef(null);
    const stop = useCallback(() => {
        setOn(false);
        release.current?.();
        release.current = null;
    }, []);
    const start = useCallback(() => {
        setOn(true);
        release.current?.();
        release.current = startAwake();
    }, []);
    useEffect(() => stop, [stop]);
    return { on, start, stop };
}
