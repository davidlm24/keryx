// Closing the release notes by any route acknowledges the notice. Keeping
// this decision here makes the Escape and backdrop paths match "Entendi".
export function onPopoverDismiss(open, onSeen) {
    if (open === "novidades") onSeen?.();
}
