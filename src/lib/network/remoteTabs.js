// The phone's sections (Biblioteca, No ar, Bíblia, Setlist, the Equipe's):
// the rules only they need. Apart from remoteView.js, which is in the page's
// first load and its budget (scripts/bundle-budget.cjs); this loads with the
// first section. Pure, so node --test checks it.
import { setlistStrip } from "./remoteView.js";

// The strip's gold button: the item whose title it shows goes, by its id.
// `sendNext` left the choice to the console, so a second tap on a title a
// moment old sent the item after it (DEZ-058). Off once that item is the one
// sent (`live` says so before the phone's next `state`).
//   -> { next: { id, title, ok } | null, action, args, off }
export function nextCommand(state, live) {
    const { next } = setlistStrip(state);
    return { next, action: "sendItem", args: { itemId: next?.id || "" }, off: !next?.ok || live?.session?.itemId === next.id };
}
