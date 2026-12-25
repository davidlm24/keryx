import { useCallback, useEffect, useRef, useState } from "react";
import { keryx } from "@/api/keryxClient";
import { dropsCountdown } from "@/lib/console/training";
import { goneNote, lostBetween } from "@/lib/console/cultoFiles";
import { reportedDuration } from "./meterStore";
import { watchStep, FRESH_MS, endActionOf, nextPlayable, shouldAdvance, hasSound, gapOf, countdownSay, listsOn, waitStep, waitOver, onClock, itemSong, coverOn, putOver, noted, takenOff, AUTOPLAY_SAY } from "@/lib/console/autoplay";
import { awakeLook } from "@/lib/console/awake";

// Setlist automática (owner 2026-10-20, Rodada N2; src/lib/console/autoplay.js):
// while the culto's switch is on (Service.autoplay) and an item of this
// Setlist is on air, the console checks every 250 ms whether it ended just
// now (watchStep) and does what the item says (end_action): "next" counts the
// pause down on the next row and in a toast with Cancelar, then sends it as
// the console's own send (the operator's Prévia stays); "loop" sends the
// same item again; "stop" waits. Only the console runs it (never /Janela),
// like the letra automática; locked, it refuses and says so; with the
// projector window closed and something to hear, it stops with an amber
// note. Under the Tela preta or the Logo it is held, and the pause starts
// again when the cover comes off (never after an Esc or a Limpar, on an output's
// window too: takenOff); with
// something put over the item it waits for a send (putOver, mark 20).
// Cancelled by Esc (escapeTarget "countdown"), the row's or the
// toast's Cancelar, anything sent meanwhile, and the switch going off.
// An item taken out of the list during its wait gives way to the one after
// it, and the one on air is watched from its place also after it left
// (`kept`: the list with it, useSetlistPlace.js; DEZ-272).
// `ready`: the songs and the media were read (a song not here yet looks like
// one with no playback, which ends by its duration).
// -> { pending: { kind: "count", nextId, until } | { kind: "paused", nextId, why } | { kind: "held", nextId, cover } | null, cancel }
export function useSetlistAutoplay({ c, service, items, kept = items, ready = true, songs, media, prefs, projectorOpen, buildStage, sendStage }) {
    const [pending, setPending] = useState(null);
    const on = Boolean(service?.autoplay);
    const latest = useRef(null);
    latest.current = { c, service, items, kept, songs, media, prefs, projectorOpen, buildStage, sendStage, pending };
    const songOf = (item) => itemSong(item, { ...latest.current, live: keryx.live.current() || latest.current.c.cur });

    const cancel = useCallback(() => {
        if (!latest.current.pending) return;
        setPending(null);
        latest.current.c.say(AUTOPLAY_SAY.cancel, null, { replace: true });
    }, []);

    // O modo treino began or ended: a wait is of the air it began on.
    const training = Boolean(c.training);
    const trained = useRef(training);
    useEffect(() => {
        const was = trained.current;
        trained.current = training;
        if (!dropsCountdown(latest.current.pending, was, training)) return;
        const { said } = latest.current.pending;
        setPending(null);
        if (said) latest.current.c.unsay?.(said);
    }, [training]);

    // Sends an item as the console's own send, without taking the Prévia.
    const go = useCallback(async (item) => {
        const d = latest.current;
        const asked = d.c.ask?.();
        try {
            const stage = await d.buildStage(item, d.items.indexOf(item), { interactive: false });
            let why = null;
            const went = await d.sendStage(stage, { keepPrev: true, asked, why: (b) => { why = b; } });
            if (!went && why) d.c.say(why.status === 423 ? AUTOPLAY_SAY.locked : why.message);
        } catch (err) { d.c.say(err?.message || "Não foi possível abrir o item."); }
    }, []);

    const watch = useRef(null);
    // May it move on now, from `item` to `next`? Says why not.
    const allowed = (item, next) => {
        const d = latest.current;
        const live = keryx.live.current() || d.c.cur;
        const check = shouldAdvance({ locked: Boolean(live?.locked), over: Boolean(putOver(live, item, watch.current)), covered: Boolean(coverOn(live)), projectorOpen: d.projectorOpen, hasSound: hasSound(item, songOf(item)) || hasSound(next, songOf(next)) });
        if (check.ok) return true;
        const wait = { nextId: next.id, fromId: item.id, since: keryx.live.now(), clockMoved: live?.clockMoved || 0, lists: listsOn(live) };
        if (check.why === "covered") { setPending({ kind: "held", ...wait, cover: coverOn(live), ...noted(live), asked: d.c.ask?.() }); return false; }
        d.c.say(AUTOPLAY_SAY[check.why]);
        if (check.why === "projector") setPending({ kind: "paused", why: "projector", ...wait });
        return false;
    };

    // The item on air ended: what it says it does.
    const ended = useCallback((item) => {
        const d = latest.current;
        const action = endActionOf(item, d.service);
        if (action === "stop") return;
        if (action === "loop") { if (allowed(item, item)) go(item); return; }
        const next = nextPlayable(d.kept, item.id);
        // What was skipped because its song or file is gone, said with it.
        const lost = goneNote(lostBetween(d.kept, item.id, next?.id));
        if (!next) { d.c.say(`${AUTOPLAY_SAY.last}${lost}`); return; }
        if (!allowed(item, next)) return;
        const gap = gapOf(d.service, d.prefs);
        if (!gap) { if (lost) d.c.say(lost.trim()); go(next); return; }
        const said = `${countdownSay(next.title || "o próximo item", gap)}${lost && `.${lost}`}`;
        const now = keryx.live.now();
        const live = keryx.live.current() || d.c.cur;
        setPending({ kind: "count", nextId: next.id, fromId: item.id, until: now + gap * 1000, since: now, clockMoved: live?.clockMoved || 0, lists: listsOn(live), said });
        d.c.say(said, { label: "Cancelar", run: () => cancel() }, { ms: gap * 1000 });
    }, [go, cancel]); // eslint-disable-line react-hooks/exhaustive-deps

    // The watcher (watchStep, autoplay.js): only an end that happens while it
    // looks moves the Setlist, once per item sent, so a refusal is said once
    // and a loop starts a new watch. It begins again when the switch goes on
    // or the list comes back; a countdown only rests it.
    const airItemId = c.cur?.session?.itemId || null;
    const watching = on && ready && Boolean(airItemId) && kept.some((x) => x.id === airItemId);
    const resting = Boolean(pending);
    const opened = useRef(Date.now());
    useEffect(() => {
        if (!watching) { watch.current = null; return undefined; }
        if (resting) return undefined;
        const awake = awakeLook();
        const tick = () => {
            if (!awake()) return;
            const d = latest.current;
            const live = keryx.live.current() || d.c.cur;
            const item = live?.session ? d.kept.find((x) => x.id === live.session.itemId) : null;
            if (!item) return;
            const step = watchStep(watch.current, { live, item, now: keryx.live.now(), reported: reportedDuration, song: songOf(item), fresh: Date.now() - opened.current < 2 * FRESH_MS, training: Boolean(keryx.live.training?.()) });
            watch.current = step.watch;
            if (step.act) ended(item);
            // Past its end before the watch began: it waits, and says so (after the switch's own toast).
            else if (step.late && endActionOf(item, d.service) !== "stop") setTimeout(() => latest.current.c.say(AUTOPLAY_SAY.late), 300);
        };
        tick();
        const id = setInterval(tick, 250);
        return () => clearInterval(id);
    }, [watching, resting, ended]);

    // The computer's clock was put right (electron/liveClock.cjs): the wait with it.
    useEffect(() => { setPending((p) => onClock(p, keryx.live.current() || c.cur)); }, [c.cur?.clockMoved]); // eslint-disable-line react-hooks/exhaustive-deps

    // The countdown: at its end, checked again (locked meanwhile, the
    // projector closed), then the next one goes — never one that ran out
    // while the PC slept.
    useEffect(() => {
        if (pending?.kind !== "count") return undefined;
        const id = setTimeout(() => {
            const d = latest.current;
            const next = d.items.find((x) => x.id === pending.nextId);
            const from = d.kept.find((x) => x.id === pending.fromId) || next;
            setPending(null);
            if (waitOver(pending, keryx.live.current() || d.c.cur, keryx.live.now())) { d.c.say(AUTOPLAY_SAY.late); return; }
            if (next && allowed(from, next)) go(next);
        }, Math.max(0, pending.until - keryx.live.now()));
        return () => clearTimeout(id);
    }, [pending]); // eslint-disable-line react-hooks/exhaustive-deps

    // The cover put over the countdown holds it; taken off, the item ends
    // again: its pause from the start. Something else went on air (a send by
    // hand, the phone, another window) or the switch went off: the wait ends.
    // The next item left the Setlist: the one after it, its pause from the
    // start (none: it says so).
    useEffect(() => {
        if (!pending) return;
        const step = waitStep(pending, { live: c.cur, on, items, kept });
        if (step.keep) {
            const cover = coverOn(c.cur);
            if (pending.kind === "count" && cover) {
                if (pending.said) c.unsay?.(pending.said);
                setPending({ ...pending, kind: "held", cover, ...noted(c.cur), asked: c.ask?.() });
            }
            if (pending.kind !== "held") return;
            const now = noted(c.cur);
            if ((c.mayGo && !c.mayGo(pending.asked)) || takenOff(pending, c.cur)) setPending(null);
            else if (cover && (cover !== pending.cover || now.endedAt !== pending.endedAt || now.up.join() !== pending.up.join())) setPending({ ...pending, cover, ...now });
            else if (!cover) { setPending(null); const from = kept.find((x) => x.id === pending.fromId); if (from) ended(from); }
            return;
        }
        setPending(null);
        if (pending.said) c.unsay?.(pending.said);
        if (step.from) ended(step.from);
    }, [on, c.cur, items, kept, pending]); // eslint-disable-line react-hooks/exhaustive-deps

    return { pending, cancel };
}
