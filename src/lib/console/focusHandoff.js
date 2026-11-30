// After a click prepares or sends (owner 2026-11-30, the audit's card =
// Trazer), the focus leaves the button or row the mouse pressed, so Enter
// and the arrows are the console's again (a focused row would take Enter and
// prepare itself once more). Only after the mouse: someone working with Tab
// keeps their place, and a text field is never left.
export const HANDOFF_MS = 1500;

export function mayHandOffFocus({ pointerAt = 0, keyAt = 0, now = 0, kind = "" } = {}) {
    if (kind === "text") return false;
    if (!pointerAt || pointerAt < keyAt) return false;
    return now - pointerAt <= HANDOFF_MS;
}
