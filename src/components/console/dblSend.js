import { getPrefs } from "@/hooks/useUser";

// Duplo clique numa linha (vistoria 2026-12-07, V6 = A; User.double_click):
// "send" (the default) sends on air; "prepare" leaves it to the two clicks,
// which only prepare. Read at render (the console re-renders with the prefs).
export const dblSends = () => getPrefs().double_click !== "prepare";
// A tooltip's words about it, only while it sends.
export const dblWord = (yes, no = "") => (dblSends() ? yes : no);
