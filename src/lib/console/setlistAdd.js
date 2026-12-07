// Where a new item enters the Setlist, and what the toast says about it
// (vistoria de UX 2026-12-07, Fase B, owner's pick A; every door went its own
// way before): right after the Setlist item in the Prévia, else at the end.
// Pure, tested (setlistAdd.test.mjs). Console only: setlist.js rides in the
// phone's chunk, this does not.
import { addedSay, typeLabel } from "./setlist.js";

// `afterId`: the Setlist item in the Prévia. `index`: a drop's own place.
// -> the index the first new row takes.
export function addSlot(items = [], { afterId = null, index = null } = {}) {
    const n = items.length;
    if (Number.isInteger(index)) return Math.max(0, Math.min(n, index));
    const i = afterId ? items.findIndex((x) => x.id === afterId) : -1;
    return i >= 0 ? i + 1 : n;
}

// The toast with the place: `where` = { items, at, list } — the list as it
// was, the slot the rows took and the culto's name ("" = the shared
// Setlist). "X na setlist, depois de Y.", "X no fim da setlist.",
// "X em “Culto de domingo”, depois de Y.". Nothing went in: addedSay's words.
export function addedAt(added, left = 0, where = null) {
    if (!added.length || !where) return addedSay(added, left);
    const what = added.length === 1 ? added[0] : `${added.length} itens`;
    const tail = left ? ` · ${left} ${left === 1 ? "não entra" : "não entram"}` : "";
    const items = where.items || [];
    const at = Math.max(0, Math.min(items.length, where.at ?? items.length));
    const list = where.list ? `“${where.list}”` : "";
    let head;
    if (!items.length) head = list ? `${what} em ${list}` : `${what} na setlist`;
    else if (at >= items.length) head = list ? `${what} no fim de ${list}` : `${what} no fim da setlist`;
    else if (at === 0) head = list ? `${what} no começo de ${list}` : `${what} no começo da setlist`;
    else head = `${what} ${list ? `em ${list}` : "na setlist"}, depois de ${items[at - 1].title || typeLabel(items[at - 1].type)}`;
    return `${head}${tail}.`;
}
