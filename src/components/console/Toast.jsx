import React, { useEffect, useRef, useState } from "react";
import { noticeParts, countOf } from "@/lib/console/toastQueue";

// The console's toast (useToast in useConsole.js), in the console and in a
// detached page (/Janela). It sits just below the top bar and drops in; when
// it goes it stays mounted for the exit (`is-leaving`: fades and rises), so
// the entrance and the exit are both seen. Each new toast is a new element
// (key = its id) and replays the entrance. An important one (a new pedido or chat message)
// wears two gold waves that leave its border (CSS draws them), started when
// someone is at the console to see them (c.toastWave counts the starts:
// useToast waits for the focus, the mouse or a key, owner 2026-11-07); each
// start is a new key on the rings, so the animation runs again.
// Its time stands still while the pointer or the focus is on it (design audit
// C-13), so Desfazer can be reached; Ctrl+Z runs an undo action too (keys.js
// "undo"). Its words are said by the page's live region (useLiveRegion,
// C-25), so it has no role="status".
// Two places in the console (toastPlace, owner 2026-12-22, mark 37 = A): a new
// pedido or chat message shows in the top bar (`bar`), over the search while
// it lasts — only its Ver is a button, so a click meant for the search opens
// nothing else, and the search under it keeps its focus and its key —; the
// others float here. Each place draws what is its own (`mine`) and plays the
// exit of what left it. In the bar only a hand that moves holds its time: the
// pointer rests on the search after a click there, and a notice that came
// under it would keep the search covered. A place it left (a window opened
// over the bar) lets go of the time it held: its element goes with no mouse
// leaving it and no blur.
const EXIT_MS = 180;

export default function Toast({ c, mine = true, bar = false }) {
    const holding = useRef(false);
    const hold = (on) => { holding.current = on; c.holdToast?.(on); };
    const act = c.toastAction;
    const toast = mine ? c.toast : null;
    // The last toast shown, kept for the exit after `toast` turns null.
    const [last, setLast] = useState(null);
    const [leaving, setLeaving] = useState(false);
    useEffect(() => {
        if (toast) { setLast({ id: c.toastId, text: toast, important: c.toastImportant, tail: c.toastTail, act }); setLeaving(false); return undefined; }
        if (holding.current) hold(false);
        setLeaving(true);
        const t = setTimeout(() => setLast(null), EXIT_MS);
        return () => clearTimeout(t);
    }, [toast, c.toastId]); // eslint-disable-line react-hooks/exhaustive-deps
    const shown = toast ? { id: c.toastId, text: toast, important: c.toastImportant, tail: c.toastTail, act } : last;
    if (!shown) return null;
    const a = shown.act;
    const gone = !toast && leaving;
    const waves = shown.important && toast && c.toastWave > 0;
    const held = { [bar ? "onMouseMove" : "onMouseEnter"]: () => hold(true), onMouseLeave: () => hold(false), onFocus: () => hold(true), onBlur: (e) => { if (!e.currentTarget.contains(e.relatedTarget)) hold(false); } };
    if (bar) {
        const [head, tail] = noticeParts(shown.text, shown.tail);
        const more = countOf(tail);
        return (
            <div key={shown.id} className={`tb-notice${gone ? " is-leaving" : ""}`} {...held}>
                {waves && <React.Fragment key={c.toastWave}><i className="tb-notice-wave" aria-hidden="true" /><i className="tb-notice-wave is-2" aria-hidden="true" /></React.Fragment>}
                <span className="tb-notice-t" title={shown.text}><span>{head}</span>{tail && <span className={`tb-notice-w${more ? " is-count" : ""}`}>{more ? <><i>{tail}</i><i className="tb-notice-more" aria-hidden="true">{` +${more}`}</i></> : tail}</span>}</span>
                {a && !gone && <button type="button" className="kx-btn kx-btn-brand kx-t tb-notice-act" onClick={() => a.run()}>{a.label}</button>}
            </div>
        );
    }
    return (
        <div key={shown.id} className={`toast kx-toast${shown.important ? " is-important" : ""}${gone ? " is-leaving" : ""}`} {...held}>
            {waves && <React.Fragment key={c.toastWave}><span className="kx-toast-wave" aria-hidden="true" /><span className="kx-toast-wave is-2" aria-hidden="true" /></React.Fragment>}
            <span className="toast-t kx-toast-t">{shown.text}</span>
            {a && !gone && <button type="button" className="kx-btn kx-t toast-act kx-toast-act" title={a.undo ? `${a.label} · Ctrl+Z` : undefined} onClick={() => a.run()}>{a.label}</button>}
        </div>
    );
}
