import { useCallback, useSyncExternalStore } from "react";
import { createDrafts } from "@/lib/console/drafts";

// A field whose text outlives it (src/lib/console/drafts.js): the same key in
// two places is one text. `sent(value)` clears it once what was sent is what
// is still there; `drop()` clears it (Cancelar).
const drafts = createDrafts();

export function useDraft(key, none = "") {
    const value = useSyncExternalStore(useCallback((cb) => drafts.subscribe(key, cb), [key]), () => drafts.get(key, none));
    const set = useCallback((v) => drafts.set(key, typeof v === "function" ? v(drafts.get(key, none)) : v), [key, none]);
    const sent = useCallback((v) => drafts.sent(key, v), [key]);
    const drop = useCallback(() => drafts.drop(key), [key]);
    return [value, set, { sent, drop }];
}
