// A phone sheet's focus (Sheet in remote/parts.jsx): it takes the focus as it
// opens, never out of a field inside it (the keyboard closed on every change
// on air, DEZ-213), and gives it back to the button that opened it as it
// closes (never to a field: the phone's keyboard would open by itself).
export const sheetTakesFocus = (box, active) => Boolean(box) && !box.contains(active);
export const sheetGivesBack = (opener, active, body) => Boolean(opener?.isConnected) && opener !== body && opener.tagName !== "INPUT" && (!active || active === body);
