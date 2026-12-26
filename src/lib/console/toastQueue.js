// The console's toast (useToast in useConsole.js): one line at a time. A
// toast with an action — Desfazer after Esc or Encerrar — is the one way
// back, so (design audit C-13, WCAG 2.2.1) a plain toast said meanwhile
// waits behind it instead of replacing it, and its time stands still while
// the pointer or the focus is on it (the hook pauses the timer).
//   state: { cur: { id, text, action, ms } | null, queue: [toast…] }

// How long one shows: 3 s; 6 s for a long one (how to send a PowerPoint
// as PDF); 8 s with an action, so there is time to reach it.
export const toastMs = (text, action, important) => {
    const ms = action ? 8000 : String(text).length > 80 ? 6000 : 3000;
    return important ? Math.max(ms, IMPORTANT_MS) : ms;
};
// An important toast (a new pedido or chat message) shows at least this long.
export const IMPORTANT_MS = 6000;
// An important toast waits to be seen (owner 2026-11-07: the wave played
// while the operator was on the phone and was over before they looked):
// its time only starts at the first sign of someone at the console after
// it arrived (focus, the window shown again, the mouse or a key), and its
// wave plays then, again if it already played out unseen.
export const waitsToBeSeen = (toast) => Boolean(toast?.important);
// How long the wave runs: three rings of 9 × --dur-fold (180 ms), the
// second 2 × --dur-fold behind (bundle.css, kx-toast-wave; the bar's is
// tb-notice-wave in console.css).
export const WAVE_MS = 3 * 9 * 180 + 2 * 180;
// At that first sign: a wave that never played, or played out, plays again.
export const replaysWave = (playedAt, now) => !playedAt || now - playedAt >= WAVE_MS;
// Where a toast shows (owner 2026-12-22, mark 37 = A): an important one in the
// top bar, over the search, for just below it covered the top of the
// Programa; the others where they were. `barFree`: nothing covers the bar
// (THE window, a question, the background library), so its Ver can be reached.
export const toastPlace = (toast, barFree) => (toast?.important && barFree ? "bar" : "float");
// In the bar the louvor or the message gives way first, with its "…"; the
// end the toast was given as its `tail` (another culto's name, "e mais 2",
// usePedidos) stays. Told apart by the sender, never read from the words: a
// message may have any " · " of its own. One line: a name typed with a line
// break in it is not two.  -> [head, tail]
const oneLine = (text) => String(text || "").replace(/\s+/g, " ");
export const noticeParts = (text, tail = "") => { const [t, end] = [oneLine(text), oneLine(tail)]; return end && t.length > end.length && t.endsWith(end) ? [t.slice(0, -end.length), end] : [t, ""]; };
// An ending that is only the count ("· e mais 2"): never cut, and "+2" in a
// narrow bar, where the message has the room. -> how many, or 0.
export const countOf = (tail) => Number(/^\s*· e mais (\d+)$/.exec(tail || "")?.[1] || 0);
// Plain toasts waiting behind an action: the last few, the oldest dropped.
export const TOAST_QUEUE = 3;

export const emptyToasts = { cur: null, queue: [] };

// A new toast. A plain one over an action toast queues; anything else takes
// the place (the newest action wins: Esc twice keeps the latest Desfazer),
// and so does one marked `replace` (the answer to that action's question).
// A Desfazer is never taken by anything but another Desfazer (audit
// 2026-11-26, UX-005: a pedido arriving in the 8 s after Esc took the toast
// and Ctrl+Z with it): an important one (a pedido, a chat message) waits
// first in line, any other behind.
export function pushToast(state, toast) {
    const s = state || emptyToasts;
    const t = { ...toast, ms: toast.ms ?? toastMs(toast.text, toast.action, toast.important) };
    if (s.cur?.action?.undo && !t.action?.undo && !t.replace) {
        return { cur: s.cur, queue: t.important ? [t, ...s.queue].slice(0, TOAST_QUEUE) : [...s.queue, t].slice(-TOAST_QUEUE) };
    }
    // An important toast is kept like an action one: a plain toast never
    // swallows it (a plain one queues behind it).
    const keeps = s.cur?.action || s.cur?.important;
    if (keeps && !t.action && !t.important && !t.replace) return { cur: s.cur, queue: [...s.queue, t].slice(-TOAST_QUEUE) };
    return { cur: t, queue: s.queue };
}

// The time of the toast showing (useToast). It stands still while the pointer
// or the focus is on it, and an important one waits to be seen.
//   show({ ms, waits }) a new one shows (null: none does)
//   seen()              someone is at the console: a waiting one counts now
//   hold(on)            the pointer or the focus came on it, or left
export function createToastClock(done, { now = Date.now, later = setTimeout, drop = clearTimeout } = {}) {
    let timer = null;
    let showing = false;
    let held = false;
    let waits = false;
    let left = 0;
    let since = 0;
    const count = () => { since = now(); timer = later(done, left); };
    return {
        show(toast) {
            drop(timer);
            showing = Boolean(toast);
            // The hold was on the element before, which left with no blur and
            // no mouse leaving it (DEZ-022): the new one says its own.
            held = false;
            waits = Boolean(toast?.waits);
            if (!toast) return;
            left = toast.ms;
            if (!waits) count();
        },
        seen() {
            if (!waits) return;
            waits = false;
            if (showing && !held) count();
        },
        hold(on) {
            // With none showing it is on the one still fading out.
            if (!showing || Boolean(on) === held) return;
            held = Boolean(on);
            drop(timer);
            if (waits) return;
            if (held) left = Math.max(0, left - (now() - since));
            // Let go: what was left, never less than a moment to read it again.
            else { left = Math.max(left, 1500); count(); }
        },
        stop: () => drop(timer),
    };
}

// Something new went on air (FUNC-010): a Desfazer that would put back what
// Esc took off (`action.air`) is over — Ctrl+Z then put the old item back
// over the new one. It leaves the screen and the line.
// `training`: the modo treino began or ended, so this is another air: the
// Desfazer of a send goes too (`action.sent`, the video it took off the
// screens), else what was practised went on the church's screens after Sair
// do treino.
export function dropAirUndo(state, { training = false } = {}) {
    const s = state || emptyToasts;
    const over = (t) => Boolean(t?.action?.air || (training && t?.action?.sent));
    const queue = s.queue.filter((t) => !over(t));
    if (over(s.cur)) return nextToast({ cur: null, queue });
    return queue.length === s.queue.length ? s : { cur: s.cur, queue };
}

// The same way back for whoever asks from elsewhere: the phone's "Desfazer 8"
// and a panel in a window of its own. The toast showing may be another
// Desfazer by then (an output's Recebe took its place), so what the last
// Encerrar can put back is kept here (DEZ-068), for its toast's time and a
// little more (the phone counts from the answer, over the Wi-Fi).
//   run() -> whether there was one to run
const AIR_UNDO_MS = toastMs("", true) + 2000;
export function createAirUndo(now = Date.now) {
    let last = null;
    return {
        keep: (run) => { last = { run, at: now() }; },
        forget: () => { last = null; },
        run() {
            const it = last;
            last = null;
            if (!it || now() - it.at > AIR_UNDO_MS) return false;
            it.run();
            return true;
        },
    };
}

// The one that says `text` goes now, showing or still waiting in line (the
// Setlist automática's countdown, overtaken by a send; a search that
// arrived); anything else stays.
export function dropToast(state, text) {
    const s = state || emptyToasts;
    if (s.cur && s.cur.text === text) return nextToast(s);
    const queue = s.queue.filter((t) => t.text !== text);
    return queue.length === s.queue.length ? s : { cur: s.cur, queue };
}

// The one showing is done (its time is up, or its action ran): the next
// waiting one shows.
export function nextToast(state) {
    const s = state || emptyToasts;
    const [cur = null, ...queue] = s.queue;
    return { cur, queue };
}
