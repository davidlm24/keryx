import React, { useCallback, useEffect, useRef, useState } from "react";
import { Btn } from "./kx";
import { draftPrefix, draftStep, draftWriter, pickDraft, draftQuestion } from "@/lib/console/draftRecovery";

// A local checkpoint is never committed automatically. Keep each window's
// writes separate and only recover against the same saved revision (which
// draft is offered: draftRecovery.js). `older`: the words for one made on
// another revision, for a page that can take it (its Salvar asks first).
// `hold`: the draft stays as it is meanwhile (draftStep).
export function useDraftRecovery(id, stamp, dirty, snapshot, restore, { older = "", hold = false } = {}) {
    const prefix = id && draftPrefix(id);
    const [owner] = useState(() => crypto.randomUUID?.() || `${Date.now()}-${Math.random()}`);
    const [offer, setOffer] = useState(null);
    // Written a moment after the change, not on every key (draftWriter).
    const [drafts] = useState(() => draftWriter({ setItem: (k, v) => localStorage.setItem(k, v), removeItem: (k) => localStorage.removeItem(k) }));
    const key = prefix && prefix + owner;
    useEffect(() => {
        if (!prefix) return;
        let latest = null;
        try {
            const entries = Object.keys(localStorage).map((name) => [name, localStorage.getItem(name)]);
            const { offer: found, drop } = pickDraft(entries, { prefix, own: key, stamp, now: Date.now(), older: Boolean(older) });
            latest = found;
            for (const name of drop) localStorage.removeItem(name);
        } catch { /* Local storage may be unavailable. */ }
        setOffer(latest);
    }, [prefix, stamp, key, older]);
    const clear = useCallback(() => { if (key) drafts.clear(key); }, [key, drafts]);
    const step = draftStep({ dirty, hold });
    useEffect(() => {
        if (!key || step === "keep") return;
        if (step === "clear") { clear(); return; }
        drafts.put(key, stamp, snapshot);
    }, [key, stamp, step, snapshot, clear, drafts]);
    useEffect(() => {
        window.addEventListener("pagehide", drafts.flush);
        return () => { window.removeEventListener("pagehide", drafts.flush); drafts.flush(); };
    }, [drafts]);
    const resolve = (take) => {
        if (!offer) return; // the window that was writing it saved it meanwhile
        if (take && restore(offer.data, offer) === false) return;
        try {
            // Another window may still be editing this draft.
            if (JSON.parse(localStorage.getItem(offer.name))?.at === offer.at) localStorage.removeItem(offer.name);
        } catch { /* best effort */ }
        setOffer(null);
    };
    const banner = offer && (older || offer.stamp === stamp) && offer.name.startsWith(prefix) && (
        <div className="draft-recovery" role="status">
            <span className="kx-meta">Rascunho local de {new Date(offer.at).toLocaleString("pt-BR")}{offer.stamp === stamp ? "" : ` · ${older}`}</span>
            <Btn small kind="outline" disabled={dirty} title={dirty ? "Há mudanças não salvas aqui, e o rascunho entraria no lugar delas" : undefined} onClick={() => resolve(true)}>Recuperar rascunho</Btn>
            <Btn small onClick={() => resolve(false)}>Descartar rascunho</Btn>
        </div>
    );
    return { clear, banner, offer, resolve };
}

// The same draft for an editor with no band of its own (the aviso, the
// material, the theme, a screen's drawing): asked once, as the page opens on
// that row — after a Salvar the revision is another one, and a draft another
// window is writing now is nobody's question. `what`: its name in the question.
export function useDraftQuestion(id, stamp, dirty, snapshot, restore, { older = "", what = "", ask = null, active = true } = {}) {
    const { clear, offer, resolve } = useDraftRecovery(id, stamp, dirty, snapshot, restore, { older });
    const opened = useRef(null);
    if (id && opened.current === null) opened.current = stamp;
    const asked = useRef(false);
    const now = useRef(null);
    now.current = resolve;
    useEffect(() => {
        if (!offer || !ask || !active || dirty || asked.current || stamp !== opened.current) return;
        asked.current = true;
        ask(draftQuestion(what, offer, older)).then((a) => { if (a) now.current(a === "save"); });
    }, [offer, ask, active, dirty, stamp]); // eslint-disable-line react-hooks/exhaustive-deps
    return clear;
}
