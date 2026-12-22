import React, { useCallback, useEffect, useRef, useState } from "react";
import { Btn } from "./kx";
import { draftPrefix, pickDraft } from "@/lib/console/draftRecovery";

// A local checkpoint is never committed automatically. Keep each window's
// writes separate and only recover against the same saved revision (which
// draft is offered: draftRecovery.js). `older`: the words for one made on
// another revision, for a page that can take it (its Salvar asks first).
export function useDraftRecovery(id, stamp, dirty, snapshot, restore, { older = "" } = {}) {
    const prefix = id && draftPrefix(id);
    const [owner] = useState(() => crypto.randomUUID?.() || `${Date.now()}-${Math.random()}`);
    const [offer, setOffer] = useState(null);
    const current = useRef(null);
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
    const clear = useCallback(() => {
        try { if (key) localStorage.removeItem(key); } catch { /* best effort */ }
        current.current = null;
    }, [key]);
    useEffect(() => {
        if (!key) return;
        if (!dirty) { clear(); return; }
        try {
            const value = JSON.stringify({ stamp, data: snapshot });
            if (value === current.current) return;
            localStorage.setItem(key, JSON.stringify({ stamp, data: snapshot, at: Date.now() }));
            current.current = value;
        } catch { /* Saving to the library remains available. */ }
    }, [key, stamp, dirty, snapshot, clear]);
    const resolve = (take) => {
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
            <Btn small kind="outline" disabled={dirty} onClick={() => resolve(true)}>Recuperar rascunho</Btn>
            <Btn small onClick={() => resolve(false)}>Descartar rascunho</Btn>
        </div>
    );
    return { clear, banner };
}
